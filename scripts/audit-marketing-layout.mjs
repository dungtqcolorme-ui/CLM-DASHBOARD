/** Local UI fixture; real route handlers and disposable RLS database. */
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { openMarketingFixture } from "./marketing-browser-fixture.mjs";

const nativeZoom = process.argv.includes('--native-zoom');
const [phase,base,sourceRoot] = process.argv.slice(2).filter(arg=>arg!=='--native-zoom');
if (!['before','after'].includes(phase)) throw Error('Pass before/after, local origin and optional source root');
const out = resolve('docs/performance/evidence/marketing',phase);
await mkdir(out,{recursive:true});
const fixture = await openMarketingFixture({base,sourceRoot});
const widths = [320,360,375,390,430,768,820,1024,1280,1366,1440,1536,1920,2560];
const heights = [600,700,768,844,900,1024,1180,600,700,768,900,900,1080,1080];
const results = [], checks=[], axeReports={};
const captureWidths = new Set([390,768,1280,1366,1440,1920]);
try {
  const {team,campaign,content} = await fixture.seed();
  const client = fixture.clientFor(fixture.actors[0]);
  async function creative(command) {
    const {data,error}=await client.rpc('marketing_creative_command',{p_command:command});
    if (error) throw error;
    return data;
  }
  const bytes=await sharp({create:{width:600,height:400,channels:3,background:'#468258'}}).png().toBuffer();
  const asset=await creative({action:'reserve_asset',team_id:team.id,campaign_id:campaign.id,title:'Ảnh sự kiện',filename:'su-kien.png',mime_type:'image/png',byte_size:bytes.length,width:600,height:400,reported_sha256:createHash('sha256').update(bytes).digest('hex'),provenance:'Bản mẫu kiểm thử',author:'ColorME',tags:['sự kiện'],event:''});
  await client.storage.from('marketing-originals').upload(asset.storage_path,bytes,{contentType:'image/png',upsert:false});
  await creative({action:'complete_asset',id:asset.id,expected_version:asset.version});
  const textLayer={id:randomUUID(),x:70,y:65,width:940,height:240,opacity:1,rotation:0,locked:false,type:'text',font_size:74,font_family:'Arial',fill:'#242422',align:'left',text:'Ngày hội thiết kế'};
  const photo={id:randomUUID(),x:75,y:300,width:920,height:620,opacity:1,rotation:0,locked:false,type:'image',asset_id:asset.id,role:'photo',fit:'contain'};
  await creative({action:'create_design',content_id:content.id,title:'Ngày hội thiết kế',scene:{schema_version:1,width:1080,height:1350,format:'graphic_carousel',pages:[{id:randomUUID(),background:'#F5F3ED',layers:[textLayer,photo]},{id:randomUUID(),background:'#E7EEE5',layers:[{...textLayer,id:randomUUID(),text:'Chương trình'}]}]}});
  const {ctx,page:p,top}=await fixture.context(fixture.actors[0],{width:1366,height:768});
  const screens=[
    ['overview','/marketing'],['campaigns','/marketing/campaigns'],['agent','/marketing/agent'],['studio','/marketing/studio?content='+content.id],['calendar','/marketing/calendar'],['assets','/marketing/assets'],['reports','/marketing/intelligence'],['approvals','/marketing/approvals'],['campaign-detail','/marketing/campaigns/'+campaign.id],
  ];
  const axePath=process.env.CLM_AXE_PATH || '/private/tmp/clm-marketing-db-runtime/node_modules/axe-core/axe.min.js';
  async function capture(key){await top.screenshot({path:resolve(out,key+'.jpg'),type:'jpeg',quality:73,animations:'disabled'});}
  async function read(key,width,height,zoom) {
    await top.setViewportSize({width:Math.round(width/zoom),height:Math.round(height/zoom)});
    const m=await p.evaluate(async()=>{
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      const root=document.querySelector('.mk-root'),first=root.querySelector('.mk-table-wrap,.mk-k-grid,.cr-canvas,.mk-calendar-scroll,.mk-asset-grid,.mk-empty, .mk-panel');
      const scroller=document.scrollingElement;
      const boxes=Array.from(root.querySelectorAll('*')).filter(e=>e.clientHeight>0 && e.clientWidth>0);
      const nested=boxes.filter(e=>{const css=getComputedStyle(e);return (/auto|scroll/.test(css.overflowX)&&e.scrollWidth>e.clientWidth+1)||(/auto|scroll/.test(css.overflowY)&&e.scrollHeight>e.clientHeight+1);}).map(e=>e.className || e.tagName);
      const above=boxes.filter(e=>e.matches('button:not(:disabled),a[href],summary,input:not(:disabled),select:not(:disabled)') && e.getBoundingClientRect().y>=0 && e.getBoundingClientRect().bottom<=innerHeight);
      const canvas=root.querySelector('.cr-canvas'), library=root.querySelector('.mk-asset-grid,.mk-asset-preview,.mk-panel-body article'),table=root.querySelector('.mk-table-wrap'),calendar=root.querySelector('.mk-calendar-scroll');
      const location=e=>e?Math.round(e.getBoundingClientRect().top+scrollY):null;
      return {width:innerWidth,visibleHeight:innerHeight,nested,aboveFoldControls:above.slice(0,14).map(e=>(e.getAttribute('aria-label')||e.innerText||e.labels?.[0]?.innerText||'').trim().slice(0,90)),canvasY:location(canvas),libraryY:location(library),tableY:location(table),calendarY:location(calendar),documentWidth:scroller.scrollWidth,rootWidth:Math.round(root.getBoundingClientRect().width),height:scroller.scrollHeight,firstY:first?Math.round(first.getBoundingClientRect().top+scrollY):null,
        overflowing:scroller.scrollWidth>innerWidth+1?[...root.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>innerWidth+1&&!e.closest('.mk-table-wrap,.mk-calendar-scroll,.mk-tabs,.cr-strip')).slice(0,8).map(e=>e.className||e.tagName):[]};
    });
    results.push({key,screen:[width,height],zoom,...m});
  }
  async function axe(key) {
    const frame=await (await top.locator('iframe.private-dashboard-frame').elementHandle()).contentFrame();
    await frame.addScriptTag({path:axePath});
    axeReports[key]=await frame.evaluate(async()=> {
      const {violations}=await window.axe.run(document.querySelector('.mk-root'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']},resultTypes:['violations']});
      return violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary})).slice(0,12)}));
    });
  }
  if (nativeZoom) {
    // Chrome's own Settings changes page zoom and DPR in a throwaway browser profile.
    const persistent = await fixture.playwright.chromium.launchPersistentContext("", {
      channel:process.env.CLM_QA_BROWSER||'chrome',headless:true,viewport:{width:1440,height:900},reducedMotion:'reduce',
    });
    try {
      const settings=await persistent.newPage();
      await settings.goto('chrome://settings/appearance');
      const {page,top:nativeTop}=await fixture.context(fixture.actors[0],{width:1440,height:900},{},persistent);
      for (const factor of [1,1.25,1.5,2]) {
        await settings.evaluate(zoom=>chrome.settingsPrivate.setDefaultZoom(zoom),factor);
        for (const [key,path] of screens) {
          await nativeTop.goto(base+path);
          await page.locator('.mk-root h1').first().waitFor();
          await page.waitForFunction(zoom=>Math.abs(devicePixelRatio-zoom)<0.01,factor);
          const geometry=await page.evaluate(()=>({inner:innerWidth,dpr:devicePixelRatio,width:document.scrollingElement.scrollWidth,height:document.scrollingElement.scrollHeight}));
          results.push({key,factor,...geometry});
          if (geometry.width>geometry.inner+1) throw Error('Native zoom overflow '+JSON.stringify(results.at(-1)));
        }
        console.log(phase,'native zoom',factor);
      }
    } finally { await persistent.close(); }
  } else for(const [key,path] of screens){
    await top.setViewportSize({width:1366,height:768});await top.goto(base+path);
    await p.locator('.mk-root .mk-page-head h1').waitFor();
    if(key==='studio') await p.locator('.cr-canvas canvas').waitFor();
    await p.evaluate(()=>document.fonts.ready.then(()=>undefined));
    await capture(key+'-1366');await axe(key);
    for(let i=0;i<widths.length;i++) {await read(key,widths[i],heights[i],1);if(captureWidths.has(widths[i]))await capture(key+'-'+widths[i]);}
    for(const zoom of [1.25,1.5,2]) await read(key,1440,900,zoom);
    await read(key,640,1200,2);await read(key,844,390,1);await top.setViewportSize({width:1366,height:768});
    const nav=p.locator('.mk-tabs').first();
    if(await nav.count()){
      const labels=await nav.getByRole('button').allTextContents();
      for(const label of labels){
        await nav.getByRole('button',{name:label,exact:true}).click();
        await read(key+' / '+label,390,844,1);await top.setViewportSize({width:1366,height:768});
      }
    }
    if(key==='campaigns'){await p.getByRole('button',{name:'+ Tạo Campaign'}).click();await read('campaign-create',320,600,1);await capture('campaign-create-320');}
    if(key==='assets'){await nav.getByRole('button',{name:'Assets',exact:true}).click();const summary=p.locator('summary').filter({hasText:'Upload ảnh gốc'});if(await summary.count())await summary.click();await p.getByLabel('File ảnh',{exact:true}).waitFor();await read('asset-upload',320,600,1);}
    if(key==='studio'){
      await top.setViewportSize({width:1440,height:1000});
      const size=p.getByRole('combobox',{name:/^Kích thước canvas/});await size.selectOption('1920');
      const fit=await p.locator('.cr-canvas').evaluate(el=>({inner:[el.clientWidth,el.clientHeight],extent:[el.scrollWidth,el.scrollHeight],canvasHeight:el.querySelector('canvas').getBoundingClientRect().height}));
      checks.push({key:'portrait-fit-1080x1920',...fit});if(phase==='after'&&fit.extent[1]>fit.inner[1]+1)throw Error('Portrait Fit '+JSON.stringify(fit));
      await size.selectOption('1350');await top.setViewportSize({width:1366,height:768});
      await p.locator('.cr-canvas').scrollIntoViewIfNeeded();await capture('studio-canvas-1366');
      await p.getByRole('button',{name:'Trang 2',exact:true}).click();await p.getByRole('button',{name:'Trang 1',exact:true}).click();
      await top.setViewportSize({width:390,height:844});await p.locator('.cr-canvas').scrollIntoViewIfNeeded();await capture('studio-canvas-390');
      checks.push({key:'studio-readonly-controls',frame:await p.locator('.cr-canvas').evaluate(e=>[e.clientWidth,e.scrollWidth,e.clientHeight,e.scrollHeight])});
      await p.getByRole('button',{name:'Mở Video Studio',exact:true}).click();await read('video-timeline',390,844,1);
    }
    if(key==='calendar'){
      await p.getByRole('button',{name:'Tuần',exact:true}).click();await read('calendar-week',320,600,1);
      await p.getByRole('button',{name:'Danh sách',exact:true}).click();
      await p.getByRole('button',{name:content.title,exact:false}).first().click();await p.locator('dialog[open]').waitFor();await read('calendar-detail',320,600,1);await capture('calendar-detail-320');await p.getByRole('button',{name:'Đóng chi tiết'}).press('Escape');
      checks.push({key:'calendar-escape',closed:await p.locator('dialog[open]').count()===0});
    }
    console.log(phase,key,results.length);
  }
  await ctx.close();
}finally{
  if(nativeZoom) await writeFile(resolve(out,'native-zoom.json'),JSON.stringify(results,null,2));
  else await writeFile(resolve(out,'audit.json'),JSON.stringify({widths,heights,zoomMethod:'CSS viewport divided by desktop browser zoom factor; Chromium layout equivalent, physical browser zoom UI untested',results,checks,axeReports,errors:fixture.report.errors},null,2));
  await fixture.close();
}
