// Run against a local production build. Every identity and database row is disposable.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {openMarketingFixture} from './marketing-browser-fixture.mjs';

const [phase,base,sourceRoot=process.cwd()] = process.argv.slice(2);
assert.ok(['before','after'].includes(phase));
const qa = await openMarketingFixture({base,sourceRoot});
const out = resolve('docs/performance/evidence');
await mkdir(out,{recursive:true});
const samples = [];
const apiSamples = [];
try {
  const {team,campaign,content}=await qa.seed();
  // Long-lived campaign with 600 immutable, realistically sized caption snapshots.
  await qa.db.query(`insert into marketing_revisions (team_id,campaign_id,entity_type,entity_id,version,action,actor_id,snapshot)
    select $1,$2,'content',$3,n,'update_content',$4,jsonb_build_object('title','Bài truyền thông '||n,'caption',repeat(md5(n::text),38)) from generate_series(2,601) n`,
    [team.id,campaign.id,content.id,qa.actors[0].id]);
  const scenario = phase==='before'?'':'?view=workspace';
  for(let i=0;i<12;i++){
    const request=new Request(base+'/api/marketing'+scenario,{headers:{Authorization:'Bearer '+qa.tokenFor(qa.actors[0])}});
    const start=performance.now();
    const response=await qa.api.GET(request);
    const buffer=await response.arrayBuffer();
    assert.equal(response.status,200);
    const parsed=JSON.parse(Buffer.from(buffer).toString());
    assert.equal(parsed.campaigns.length,1);
    apiSamples.push({ms:performance.now()-start,bytes:buffer.byteLength});
  }
  for(const [width,height] of [[1366,768],[1440,900],[1920,1080],[390,844]]){
    for(let trial=0;trial<4;trial++){
      const {ctx,page,top}=await qa.context(qa.actors[0],{width,height},{reducedMotion:'no-preference'});
      try {
        await ctx.addInitScript(()=>{
          window.clmMeasurements={lcp:0,cls:0,longTasks:[],interaction:0};
          const observe=(type,callback,options={})=>new PerformanceObserver(list=>{for(const e of list.getEntries())callback(e);}).observe({type,buffered:true,...options});
          observe('largest-contentful-paint',e=>window.clmMeasurements.lcp=e.startTime);
          observe('layout-shift',e=>{if(!e.hadRecentInput)window.clmMeasurements.cls+=e.value;});
          observe('longtask',e=>window.clmMeasurements.longTasks.push(Math.round(e.duration)));
          observe('event',e=>{if(e.interactionId)window.clmMeasurements.interaction=Math.max(window.clmMeasurements.interaction,e.duration);},{durationThreshold:16});
        });
        for(const visit of ['new-context','reload']){
          const start=performance.now();
          await top.goto(base+'/marketing',{waitUntil:'commit'});
          await page.getByRole('heading',{name:'Marketing Overview',exact:true}).waitFor();
          await page.getByLabel('Campaign hiện tại').selectOption({label:'Ngày hội thiết kế'});
          const usableMs=performance.now()-start;
          const browserMetrics=await top.evaluate(()=>{
            const nav=performance.getEntriesByType('navigation')[0];
            const rs=performance.getEntriesByType('resource');
            return {ttfb:nav.responseStart,jsBytes:rs.filter(e=>new URL(e.name).pathname.endsWith('.js')).reduce((n,e)=>n+e.decodedBodySize,0),
              transfer:rs.reduce((n,e)=>n+e.transferSize,nav.transferSize),...window.clmMeasurements};
          });
          const frameMetrics=await page.evaluate(()=>({...window.clmMeasurements,resources:performance.getEntriesByType('resource').length}));
          const navSamples=[];
          if(width>=1024){
            for(const name of ['Campaigns','Marketing Overview','Campaigns']){
              const link=page.getByRole('link',{name,exact:true}).first();
              const t=performance.now();
              await link.click();
              await page.getByRole('heading',{name,exact:true}).waitFor();
              navSamples.push(Math.round(performance.now()-t));
            }
          }
          let disclosureMs=null;
          let interactionMs=null;
          if(width>=1024){
            const toggle=page.getByRole('button',{name:'Marketing',exact:true});
            await toggle.focus();
            const start=performance.now();
            const expected=(await toggle.getAttribute('aria-expanded'))==='true'?'false':'true';
            await toggle.press('Enter');
            assert.equal(await toggle.getAttribute('aria-expanded'),expected);
            disclosureMs=Math.round(performance.now()-start);
            // Event Timing is delivered asynchronously. This sampling pause is outside all journey timers.
            await top.waitForTimeout(120);
            interactionMs=await page.evaluate(()=>window.clmMeasurements.interaction || null);
          }
          samples.push({width,height,trial,visit,disclosureMs,interactionMs,usableMs:Math.round(usableMs),navSamples,browserMetrics,frameMetrics});
        }
      } finally {await ctx.close();}
    }
  }
  if(phase==='after'){
    // The same RLS-backed history reader serves Studio and KPI drill-down.
    const history = async (actor, before) => {
      const url = new URL('/api/marketing',base);
      url.search = new URLSearchParams({view:'history',kind:'content',id:content.id,...(before?{before:String(before)}:{})});
      const response = await qa.api.GET(new Request(url,{headers:{Authorization:'Bearer '+qa.tokenFor(actor)}}));
      assert.equal(response.status,200);
      assert.match(response.headers.get('cache-control'),/private, no-store/);
      return response.json();
    };
    const reader = qa.actors[1];
    const first = await history(reader);
    assert.equal(first.rows.length,25);
    assert.equal(first.count,601);
    const second = await history(reader,first.nextBefore);
    assert.ok(second.rows[0].version < first.rows.at(-1).version);
    await qa.db.query('delete from marketing_team_memberships where team_id=$1 and user_id=$2',[team.id,reader.id]);
    assert.deepEqual((await history(reader)).rows,[]);
  }
  assert.deepEqual(qa.report.errors,[]);
  await writeFile(resolve(out,'marketing-'+phase+'.json'),JSON.stringify({browser:qa.browser.version(),samples,apiSamples,fixture:{extraRevisions:600},network:'loopback, intercepted APIs & synthetic session, Playwright routing disables HTTP cache; router stays mounted on SPA navigation'},null,2)+'\n');
}finally{await qa.close();}
