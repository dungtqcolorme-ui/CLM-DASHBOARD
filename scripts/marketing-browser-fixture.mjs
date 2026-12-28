/** Browser → real Marketing API handlers → disposable PostgreSQL/RLS.
 * Identity provider is a synthetic fixture. All external requests are blocked.
 * Requires a local Next server (CLM_MARKETING_QA_URL, default :3104), existing
 * Playwright and test-only MARKETING_PGLITE_MODULE; never uses a remote database.
 */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {routeLoader} from '../tests/helpers/load-route.mjs';
import {MetaPageError,readMetaPagePosts} from '../lib/marketing/meta-page.mjs';
import {creativeOsFixture} from '../tests/fixtures/creative-os.mjs';
export async function openMarketingFixture({base, sourceRoot=process.cwd(), phase5Only=false}) {
assert.match(base,/^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const dashboardSource=await readFile(resolve(sourceRoot,'dashboard/clm-dashboard-private-34.html'),'utf8');
const {PGlite}=await import(pathToFileURL(process.env.MARKETING_PGLITE_MODULE||'/private/tmp/clm-marketing-db-runtime/node_modules/@electric-sql/pglite/dist/index.js').href);
const playwright=createRequire(process.env.CLM_QA_RUNTIME||'/Users/chandung/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/package.json')('playwright');
const db=new PGlite();
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;
create table public.profiles(id uuid primary key,email text,status text,full_name text);
create table public.user_roles(user_id uuid references public.profiles(id),role text,primary key(user_id,role));`);
// Minimal legacy Task schema slice. Task metadata is read through real SQL/RLS.
await db.exec(`create table public.tasks(id text primary key,title text not null,owner_id uuid references public.profiles(id),created_by uuid references public.profiles(id),deadline date,status text,deleted_at timestamptz,version bigint not null default 1);
alter table public.tasks enable row level security;grant select on public.tasks to authenticated;
create function public.current_user_active() returns boolean language sql security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and status='active')$$;
create policy task_fixture_read on public.tasks for select to authenticated using (deleted_at is null and public.current_user_active());`);

// Storage HTTP is simulated; SQL metadata and policies execute in PostgreSQL.
// This never connects to Supabase Storage and is not a staging acceptance test.
await db.exec(`create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,metadata jsonb,unique(bucket_id,name));alter table storage.objects enable row level security;grant usage on schema storage to authenticated;grant select,insert on storage.objects to authenticated;`);
await db.exec(await readFile('supabase/migrations/20261104000100_marketing_foundation.sql','utf8'));
await db.exec(await readFile('supabase/migrations/20261104000200_marketing_knowledge.sql','utf8'));
await db.exec(await readFile('supabase/migrations/20261104000300_marketing_creative.sql','utf8'));
await db.exec(await readFile('supabase/migrations/20261105000100_marketing_publishing.sql','utf8'));
await db.exec(await readFile('supabase/migrations/20261105000200_marketing_video_reports.sql','utf8'));
await db.exec(await readFile('supabase/migrations/20261106000100_marketing_hardening.sql','utf8'));
await db.exec(await readFile('supabase/migrations/20261106000200_marketing_kpi_revisions.sql','utf8'));
await db.exec(await readFile('supabase/migrations/20261108000100_marketing_task_links.sql','utf8'));
await db.exec(await readFile('supabase/migrations/20261108000200_marketing_calendar_thumbnails.sql','utf8'));
await db.exec(await readFile('supabase/migrations/20261109000100_marketing_notifications.sql','utf8'));
await db.exec(await readFile('supabase/migrations/20261110000100_marketing_codex_bridge.sql','utf8'));
const actors=['Admin','PR Representative','PR Leader','Viewer'].map((role,i)=>({id:`${i+1}1111111-1111-4111-8111-111111111111`,email:`qa-${i}@example.test`,fullName:`Kiểm thử ${role}`,status:'active',roles:[role],createdAt:'2026-11-04T00:00:00Z',updatedAt:'2026-11-04T00:00:00Z'}));
for(const actor of actors){await db.query('insert into profiles values($1,$2,$3,$4)',[actor.id,actor.email,actor.status,actor.fullName]);await db.query('insert into user_roles values($1,$2)',[actor.id,actor.roles[0]]);}
const expiresAt=Math.floor(Date.now()/1000)+86400;
const tokenFor=actor=>Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:actor.id,role:'authenticated',aud:'authenticated',exp:expiresAt})).toString('base64url')+'.fixture';
const tokens=new Map(actors.map(actor=>[tokenFor(actor),actor]));
const storedBytes=new Map();
const signedFootage=new Map();
const gatewayActions=[];
async function serviceCommand(command){gatewayActions.push(command.action);return db.transaction(async tx=>{await tx.exec('set local role service_role');await tx.query("select set_config('request.jwt.claim.sub','',true)");const result=await tx.query('select public.marketing_publishing_gateway_command($1::jsonb) as value',[JSON.stringify(command)]);return result.rows[0].value;});}
async function reportIngest(observation){return db.transaction(async tx=>{await tx.exec('set local role service_role');await tx.query("select set_config('request.jwt.claim.sub','',true)");const result=await tx.query('select public.marketing_report_ingest_command($1::jsonb) as value',[JSON.stringify(observation)]);return result.rows[0].value;});}
async function asActor(actor,sql,args=[]){return db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[actor.id]);return tx.query(sql,args);});}
function clientFor(actor){return {
 from(table){assert.ok(table==='tasks'||/^marketing_[a-z_]+$/.test(table));let columns='*',order=[],filters=[],start=0,end=499,one=false;const q={select(value){columns=value;return q;},lt(key,value){assert.match(key,/^[a-z_]+$/);filters.push([key,value,'lt']);return q;},eq(key,value){assert.match(key,/^[a-z_]+$/);filters.push([key,value]);return q;},is(key,value){assert.match(key,/^[a-z_]+$/);assert.equal(value,null);filters.push([key,null,'null']);return q;},in(key,value){assert.match(key,/^[a-z_]+$/);assert.ok(Array.isArray(value));filters.push([key,value,'in']);return q;},maybeSingle(){one=true;return q;},order(key,options){assert.match(key,/^[a-z_]+$/);order.push('"'+key+'" '+(options?.ascending===false?'desc':'asc'));return q;},range(from,to){start=from;end=to;return q;},then(resolve,reject){return (async()=>{try{assert.match(columns,/^[a-z_,*]+$/);const where=filters.length?' where '+filters.map(([key,,op],i)=>op==='null'?`"${key}" is not distinct from $${i+1}`:op==='lt'?`"${key}"<$${i+1}`:op==='in'?`"${key}"=any($${i+1})`:`"${key}"=$${i+1}`).join(' and '):'',values=filters.map(([,v])=>v);const result=await asActor(actor,`select to_jsonb(marketing_row) as value from (select ${columns} from public.${table}${where}${order.length?' order by '+order.join(','):''} limit $${values.length+1} offset $${values.length+2}) marketing_row`,[...values,end-start+1,start]);const count=await asActor(actor,`select count(*)::int as total from public.${table}${where}`,values);return {data:one?(result.rows[0]?.value??null):result.rows.map(row=>row.value),error:null,count:count.rows[0].total};}catch(error){return {data:null,error};}})().then(resolve,reject);}};return q;},
 storage:{from(bucket){assert.ok(['marketing-originals','marketing-footage'].includes(bucket));return {async upload(path,bytes,options){assert.equal(options.upsert,false);try{await asActor(actor,'insert into storage.objects(bucket_id,name,metadata) values($1,$2,$3::jsonb)',[bucket,path,JSON.stringify({size:bytes.length,mimetype:options.contentType})]);storedBytes.set(path,Buffer.from(bytes));return {data:{path},error:null};}catch(error){return {data:null,error};}},async createSignedUrl(path,ttl){assert.equal(ttl,60);assert.equal(bucket,'marketing-footage');try{const rows=await asActor(actor,'select name from storage.objects where bucket_id=$1 and name=$2',[bucket,path]);if(!rows.rows.length||!storedBytes.has(path))throw Error('Private footage unavailable');const token=randomUUID();signedFootage.set(token,{actor,path,expires:Date.now()+ttl*1000});return {data:{signedUrl:base+'/qa-footage/'+token},error:null};}catch(error){return {data:null,error};}},async download(path){try{const rows=await asActor(actor,'select name from storage.objects where bucket_id=$1 and name=$2',[bucket,path]);const bytes=rows.rows.length?storedBytes.get(path):null;if(!bytes)throw new Error('Private object unavailable');return {data:new Blob([bytes]),error:null};}catch(error){return {data:null,error};}}};}},
 async rpc(name,args){if(name==='marketing_codex_user_job'){try{const r=await asActor(actor,'select public.marketing_codex_user_job($1,$2,$3) as value',[args.p_action,args.p_id??null,args.p_prompt??null]);return {data:r.rows[0].value,error:null};}catch(error){return {data:null,error};}}if(name==='marketing_mark_notification_read'){try{const result=await asActor(actor,'select public.marketing_mark_notification_read($1::uuid) as value',[args.p_id]);return {data:result.rows[0].value,error:null};}catch(error){return {data:null,error};}}if(['marketing_readiness_probe','marketing_reserve_report_export','marketing_reserve_calendar_thumbnail'].includes(name)){try{const result=await asActor(actor,`select public.${name}() as value`);return {data:result.rows[0].value,error:null};}catch(error){return {data:null,error};}}assert.ok(['marketing_command','marketing_task_command','marketing_campaign_kpi_command','marketing_knowledge_command','marketing_creative_command','marketing_publishing_command','marketing_video_command','marketing_report_command'].includes(name));try{const result=await asActor(actor,`select public.${name}($1::jsonb) as value`,[JSON.stringify(args.p_command)]);return {data:result.rows[0].value,error:null};}catch(error){return {data:null,error};}}
};}
const load=routeLoader({'@/lib/marketing/meta-page.mjs':{inspectPublishScope:async()=> 'unconfigured'},'@/lib/supabaseAdmin':{getSupabaseAdmin:()=>({rpc:async(name,args)=>{
 assert.equal(name,'marketing_publishing_gateway_command');try{return {data:await serviceCommand(args.p_command),error:null};}catch(error){return {data:null,error};}}})},'@/lib/dashboardSession':{dashboardSupabaseUrl:()=>process.env.NEXT_PUBLIC_SUPABASE_URL,getDashboardRequestIdentity:async request=>{const actor=tokens.get(request.headers.get('authorization')?.replace(/^Bearer /,''));if(!actor)throw Object.assign(new Error('Fixture identity missing'),{status:401});return {profile:actor,client:clientFor(actor)};}}},sourceRoot);
const api=load('app/api/marketing/route.ts');
const studioCodexApi=load('app/api/marketing/studio-codex/route.ts');
const knowledgeApi=load('app/api/marketing/knowledge/route.ts');
const publishingApi=load('app/api/marketing/publishing/route.ts');
const creativeApis=Object.fromEntries(['creative','creative/upload','creative/file'].map(name=>['/api/marketing/'+name,load('app/api/marketing/'+name+'/route.ts')]));
const phase5Apis=Object.fromEntries(['video','video/source','reports','reports/export','readiness','calendar','calendar/media','tasks','notifications'].map(name=>['/api/marketing/'+name,load('app/api/marketing/'+name+'/route.ts')]));
const metaPageId='103245086061688';
const metaFixtureEnv={META_PAGE_ID:metaPageId,META_GRAPH_VERSION:'v24.0',META_PAGE_ACCESS_TOKEN:'fixture-meta-page-token'};
const metaApi=routeLoader({
 '@/lib/dashboardSession':{async getDashboardRequestIdentity(request){
  const actor=tokens.get(request.headers.get('authorization')?.replace(/^Bearer /,''));
  if(!actor)throw Object.assign(new Error('Fixture identity missing'),{status:401});
  return {profile:actor};
 }},
 '@/lib/marketing/meta-page.mjs':{MetaPageError,readMetaPagePosts:(_env,cursor)=>readMetaPagePosts(metaFixtureEnv,cursor,async(url)=>{
  if(url.pathname==='/v24.0/me')return Response.json({id:metaPageId,name:'Color ME Partnership'});
  assert.equal(url.pathname,`/v24.0/${metaPageId}/published_posts`);
  const second=url.searchParams.get('after')==='fixture-next';
  return Response.json({data:[{id:`${metaPageId}_${second?'2':'1'}`,created_time:'2026-11-08T10:30:00+0000',message:second?'Bài Meta trang thứ hai':'Bài Meta trang đầu'}],
   ...(second?{}:{paging:{next:'https://graph.facebook.com/ignored?access_token=fixture-meta-page-token',cursors:{after:'fixture-next'}}})});
 })},
})('app/api/marketing/meta/published-posts/route.ts');
phase5Apis['/api/marketing/meta/published-posts']=metaApi;
const env=await readFile('.env.local','utf8');const supabaseUrl=process.env.CLM_QA_SUPABASE_URL||env.match(/^NEXT_PUBLIC_SUPABASE_URL\s*=\s*["']?([^\s"']+)/m)?.[1];
assert.ok(supabaseUrl,'Public Supabase URL is required for the client SDK storage key');const storageKey=`sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;
const browser=await playwright.chromium.launch({headless:true,channel:process.env.CLM_QA_BROWSER||'chrome'});
const report={stageDurationsMs:{},scope:phase5Only?'phase5-focused':'all-phases',checks:[],screenshots:[],errors:[],externalBlocked:0,commands:[],gatewayActions,legacyShellLoads:0,storageFixture:'In-memory Storage HTTP simulation with actual browser File bytes and disposable PostgreSQL metadata/RLS. Chromium multipart File bytes forwarded locally for the fixture; hosted Storage untested.'};
const control = {lastPage:null, planGate:null};
function dashboardPage(page){
 const shell=page.frameLocator('iframe.private-dashboard-frame');
 const locate=new Set(['locator','getByRole','getByLabel','getByText','getByTestId']);
 return new Proxy(page,{get(target,property){
  if(locate.has(property))return shell[property].bind(shell);
  if(property==='evaluate'||property==='evaluateHandle'||property==='waitForFunction')return async (...args)=>{
   const frame=await (await target.locator('iframe.private-dashboard-frame').elementHandle()).contentFrame();
   await frame.locator('#cos-main').waitFor({state:'attached'});
   return frame[property](...args);
  };
  const value=target[property];return typeof value==='function'?value.bind(target):value;
 }});
}
async function context(actor,viewport={width:1440,height:1000},options={},existingContext){
 const ctx=existingContext ?? await browser.newContext({viewport,reducedMotion:'reduce',...options});
 // Chromium's intercepted multipart metadata omits the bytes of File parts.
 // Forward only the test SDK upload as a raw byte request to the local fixture.
 await ctx.addInitScript(({origin})=>{
  const nativeFetch=window.fetch.bind(window);
  const prefix='/storage/v1/object/marketing-footage/';
  window.fetch=async (input,init)=>{
   const url=new URL(input instanceof Request?input.url:String(input),location.origin);
   if(url.origin!==origin||!url.pathname.startsWith(prefix)||init?.method!=='POST')return nativeFetch(input,init);
   const body=init.body;
   const file=body instanceof FormData?[...body.values()].find(value=>value instanceof Blob):body;
   if(!(file instanceof Blob))throw Error('QA expected a Storage File payload');
   const headers=new Headers(init.headers);headers.set('content-type',file.type);
   return nativeFetch('/qa-storage-upload/'+url.pathname.slice(prefix.length),{...init,headers,body:new Uint8Array(await file.arrayBuffer())});
  };
 },{origin:new URL(supabaseUrl).origin});
 if(actor)await ctx.addInitScript(({key,token,actor})=>localStorage.setItem(key,JSON.stringify({access_token:token,refresh_token:'fixture-only',token_type:'bearer',expires_in:86400,expires_at:Math.floor(Date.now()/1000)+86400,user:{id:actor.id,email:actor.email,aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:actor.createdAt}})),{key:storageKey,token:tokenFor(actor),actor});
 await ctx.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin===base&&url.pathname.startsWith('/qa-storage-upload/')&&req.method()==='POST'){
   const uploader=tokens.get(req.headers().authorization?.replace(/^Bearer /,''));if(!uploader)return route.fulfill({status:401,json:{message:'Synthetic identity required'}});
   const path=decodeURIComponent(url.pathname.slice('/qa-storage-upload/'.length));
   try{
    assert.equal(req.headers()['x-upsert'],'false');
    const bytes=req.postDataBuffer(),mime=req.headers()['content-type'];assert.ok(bytes?.length);
    await asActor(uploader,'insert into storage.objects(bucket_id,name,metadata) values($1,$2,$3::jsonb)',['marketing-footage',path,JSON.stringify({size:bytes.length,mimetype:mime})]);storedBytes.set(path,bytes);return route.fulfill({status:200,json:{Key:'marketing-footage/'+path,Id:randomUUID()}});
   }catch(error){console.log('QA footage upload fixture denied:',error.message);return route.fulfill({status:403,json:{statusCode:'403',error:'Private fixture denied',message:'Fixture rejected upload'}});}
  }
  if(url.origin!==base){report.externalBlocked++;return route.abort();}
  if(url.pathname.startsWith('/qa-footage/')){
   const signed=signedFootage.get(url.pathname.slice('/qa-footage/'.length));if(!signed||signed.expires<=Date.now())return route.fulfill({status:403,body:'Expired private fixture'});
   const rows=await asActor(signed.actor,'select metadata from storage.objects where bucket_id=$1 and name=$2',['marketing-footage',signed.path]);const bytes=rows.rows.length?storedBytes.get(signed.path):null;if(!bytes)return route.fulfill({status:403,body:'Revoked private fixture'});
   const range=req.headers().range?.match(/^bytes=(\d+)-(\d*)$/),start=range?Number(range[1]):0,end=range&&range[2]?Math.min(Number(range[2]),bytes.length-1):bytes.length-1;
   return route.fulfill({status:range?206:200,headers:{'Content-Type':rows.rows[0].metadata.mimetype,'Accept-Ranges':'bytes','Cache-Control':'no-store',...(range?{'Content-Range':`bytes ${start}-${end}/${bytes.length}`}:{})},body:bytes.subarray(start,end+1)});
  }
  if(url.pathname==='/api/marketing/studio-codex'){
   const response=await studioCodexApi[req.method()](new Request(req.url(),{method:req.method(),headers:req.headers(),...(req.method()==='POST'?{body:req.postDataBuffer()}: {})}));
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  }
  if(url.pathname==='/api/marketing'||url.pathname==='/api/marketing/knowledge'||url.pathname==='/api/marketing/publishing'||creativeApis[url.pathname]||phase5Apis[url.pathname]){
   if(req.method()==='POST'&&!url.pathname.endsWith('/upload'))report.commands.push(JSON.parse(req.postData()||'{}').action);
   if(req.method()==='POST'&&control.planGate&&JSON.parse(req.postData()||'{}').action==='update_plan'){const gate=control.planGate;control.planGate=null;gate.started.resolve();await gate.release.promise;}
   const handler=creativeApis[url.pathname]||phase5Apis[url.pathname]||(url.pathname==='/api/marketing/publishing'?publishingApi:url.pathname==='/api/marketing'?api:knowledgeApi);
   const response=await handler[req.method()](new Request(req.url(),{method:req.method(),headers:req.headers(),...(req.method()==='POST'?{body:req.postDataBuffer()}: {})}));
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  }
  if(url.pathname==='/api/auth/profile')return route.fulfill({json:{profile:actor}});
  if(url.pathname==='/api/dashboard/session'){
   if(!actor) return route.fulfill({status:401,json:{error:'Fixture identity missing'}});
   const selected=req.headers()['x-clm-active-role'];
   const activeRole=actor.roles.includes(selected)?selected:actor.roles.length===1?actor.roles[0]:null;
   return route.fulfill({json:{ok:true,profile:actor,activeRole}});
  }
  if(url.pathname==='/api/dashboard/state')return route.fulfill({json:{events:[],notifications:[],users:[]}});
  if(url.pathname==='/api/dashboard/shell'){
   report.legacyShellLoads++;
   const role={Admin:'Admin','PR Leader':'Leader','PR Representative':'Staff',Viewer:'Viewer'}[actor.roles[0]];
   const fixture=creativeOsFixture+`
session.role=${JSON.stringify(role)}; session.ten=${JSON.stringify(actor.fullName)}; session.authRoles=${JSON.stringify(actor.roles)}; ui.collapsed=false; render();
document.documentElement.dataset.clmReady='1';
parent.postMessage({type:'clm-dashboard-ready'},location.origin);
`;
   return route.fulfill({contentType:'text/html',body:dashboardSource.replace(/\nclmBoot\(\);\s*\n/,()=>fixture)});
  }
  return route.continue();
 });
 const page=await ctx.newPage();control.lastPage=page;page.setDefaultTimeout(12000);page.setDefaultNavigationTimeout(45000);page.on('pageerror',error=>report.errors.push(error.message));return {ctx,page:actor?dashboardPage(page):page,top:page};
}

  async function seed() {
    const command = async payload => {
      const result = await clientFor(actors[0]).rpc('marketing_command',{p_command:payload});
      if(result.error) throw result.error;
      return result.data;
    };
    const team = await command({action:'create_team', name:'ColorME Partnership'});
    for(const actor of actors.slice(1)) await command({action:'set_member',team_id:team.id,user_id:actor.id,enabled:true});
    const draft = await command({action:'create_campaign',team_id:team.id,name:'Ngày hội thiết kế',kind:'always_on',objective:'Giao lưu thiết kế',audience:'Sinh viên',message:'',start_date:null,end_date:null});
    const pending = await command({action:'submit_activation',id:draft.id,expected_version:draft.version});
    const campaign = await command({action:'activate_campaign',id:draft.id,expected_version:pending.version});
    const content = await command({action:'create_content',campaign_id:campaign.id,title:'Gặp gỡ đội ngũ sáng tạo',caption:'Chuẩn bị cho ngày hội thiết kế.',content_line:'Sharing',assignee_id:null,production_status:'writing',production_due_at:null,review_due_at:null,proposed_publish_at:'2026-11-20T02:00:00Z'});
    return {team,campaign,content};
  }
  return {actors,api,asActor,browser,clientFor,context,control,creativeApis,db,phase5Apis,playwright,report,reportIngest,seed,serviceCommand,storedBytes,studioCodexApi,tokenFor,tokens,
    async close(){await browser.close();await db.close();}
  };
}
