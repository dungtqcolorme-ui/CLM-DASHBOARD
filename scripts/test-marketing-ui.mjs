/** Browser → real Marketing API handlers → disposable PostgreSQL/RLS.
 * Identity provider is a synthetic fixture. All external requests are blocked.
 * Requires a local Next server (CLM_MARKETING_QA_URL, default :3104), existing
 * Playwright and test-only MARKETING_PGLITE_MODULE; never uses a remote database.
 */
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {resolve,extname} from 'node:path';
import {creativeOsFixture} from '../tests/fixtures/creative-os.mjs';
import {testKnowledgeWorkflow} from './marketing-knowledge-ui-checks.mjs';
import {testCreativeWorkflow} from './marketing-creative-ui-checks.mjs';
import {testPublishingWorkflow} from './marketing-publishing-ui-checks.mjs';
import {testTaskLinksWorkflow} from './marketing-task-links-ui-checks.mjs';
import {testCalendarPublication} from './marketing-calendar-ui-checks.mjs';
import {testCalendarReschedule} from './marketing-calendar-schedule-ui-checks.mjs';
import {testStagingAcceptance} from './marketing-staging-fixture.mjs';
import {testMarketingNotifications} from './marketing-notification-ui-checks.mjs';
import {testKpiRevisionWorkflow} from './marketing-kpi-ui-checks.mjs';
import {testVideoReportsWorkflow} from './marketing-video-reports-ui-checks.mjs';

import {openMarketingFixture} from './marketing-browser-fixture.mjs';
const phase5Only=process.argv.includes('--phase5-only');
const base=process.env.CLM_MARKETING_QA_URL||'http://localhost:3104';
const root=process.cwd(), out=resolve(root,'tmp/marketing');await mkdir(out,{recursive:true});
const fixture=await openMarketingFixture({base,phase5Only});
const {actors,api,browser,clientFor,context,control,creativeApis,db,phase5Apis,playwright,report,reportIngest,serviceCommand,storedBytes,studioCodexApi,tokenFor,tokens}=fixture;
let stage='initializing';
let stageStarted=performance.now();
const checkpoint=value=>{report.stageDurationsMs[stage]=Math.round(performance.now()-stageStarted);stageStarted=performance.now();stage=value;console.log('QA:',value);};
const watchdog=setInterval(()=>console.log('QA pending:',stage),15000);watchdog.unref();
async function shot(page,name,resetScroll=true){const path=resolve(out,name+'.png');await page.evaluate(reset=>{if(reset)window.scrollTo(0,0);if(document.getElementById('mk-qa-label'))return;const label=document.createElement('div');label.id='mk-qa-label';label.textContent='DỮ LIỆU MINH HỌA · KIỂM THỬ LOCAL · KHÔNG KẾT NỐI PRODUCTION';label.style.cssText='position:fixed;bottom:8px;right:8px;z-index:2147483647;background:#242328;color:white;border-radius:5px;padding:7px 10px;font:10px Arial;max-width:90vw;pointer-events:none';document.body.append(label);},resetScroll);await page.screenshot({path,fullPage:true,animations:'disabled'});report.screenshots.push(path);}
async function cmd(page,actor,command,endpoint='/api/marketing'){const result=await page.evaluate(async ({token,command,endpoint})=>{const r=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(command)});return {status:r.status,body:await r.json()};},{token:tokenFor(actor),command,endpoint});assert.equal(result.status,200,JSON.stringify(result.body));return result.body.result;}
async function deadline(promise){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Deferred QA request did not arrive')),12000);})]);}finally{clearTimeout(timer);}}
let calendarPublishedId=null;
try{
 checkpoint('signed-out deep link');
 const signedOut=await context(null);await signedOut.page.goto(base+'/marketing/studio');await signedOut.page.getByRole('button',{name:'Đăng nhập',exact:true}).waitFor();assert.equal(await signedOut.page.locator('iframe.private-dashboard-frame').count(),0);report.checks.push('Marketing deep link uses the shared ColorME sign-in');await signedOut.ctx.close();
 const admin=await context(actors[0]),p=admin.page;
 checkpoint('team setup');
 await p.goto(base+'/marketing');await p.getByLabel('Tên team mới').fill('Partnership · dữ liệu kiểm thử');await p.getByRole('button',{name:'Tạo team',exact:true}).click();await p.getByText('Đã tạo team Marketing.').waitFor();
 const team=(await db.query('select id from marketing_teams')).rows[0];for(const actor of actors.slice(1))await cmd(p,actors[0],{action:'set_member',team_id:team.id,user_id:actor.id,enabled:true});
 report.checks.push('Admin creates real persisted team and memberships');
 let campaign;
 if(phase5Only){
  campaign=await cmd(p,actors[0],{action:'create_campaign',team_id:team.id,name:'Sharing · chiến dịch kiểm thử',kind:'always_on',objective:'Kiểm thử timeline và báo cáo',audience:'',message:'',start_date:null,end_date:null});
  campaign=await cmd(p,actors[0],{action:'submit_activation',id:campaign.id,expected_version:campaign.version});
  campaign=await cmd(p,actors[0],{action:'activate_campaign',id:campaign.id,expected_version:campaign.version});
 }else{
 checkpoint('create campaign');
 await p.getByRole('link',{name:'Campaigns',exact:true}).click();await p.getByRole('button',{name:'+ Tạo Campaign',exact:true}).click();await p.getByLabel('Tên Campaign',{exact:true}).fill('Sharing · chiến dịch kiểm thử');await p.getByLabel('Mục tiêu',{exact:true}).fill('Kiểm chứng luồng nội dung có lưu PostgreSQL');await p.getByRole('button',{name:'Lưu Campaign',exact:true}).click();await p.getByRole('heading',{name:'Sharing · chiến dịch kiểm thử',exact:true}).waitFor();
 campaign=(await db.query('select * from marketing_campaigns')).rows[0];
 await p.getByRole('button',{name:'Content Plan',exact:true}).click();await p.getByLabel('Kế hoạch chung').fill('Dữ liệu kiểm thử: kế hoạch có version.');await p.getByText(/^Đã lưu v\d+$/).waitFor();
 assert.equal((await db.query('select plan from marketing_campaigns')).rows[0].plan,'Dữ liệu kiểm thử: kế hoạch có version.');
 checkpoint('delayed autosave remount conflict');
 const gate={started:Promise.withResolvers(),release:Promise.withResolvers()};control.planGate=gate;
 await p.getByLabel('Kế hoạch chung').fill('Dữ liệu kiểm thử: lưu A');await deadline(gate.started.promise);
 await p.getByRole('button',{name:'Overview',exact:true}).click();await p.getByRole('button',{name:'Content Plan',exact:true}).click();
 await p.getByLabel('Kế hoạch chung').fill('Dữ liệu kiểm thử: giữ bản B mới');gate.release.resolve();
 await p.getByText('Phát hiện phiên bản mới. Thay đổi của bạn được giữ.',{exact:true}).waitFor();
 await p.getByRole('button',{name:'Overview',exact:true}).click();await p.getByRole('button',{name:'Content Plan',exact:true}).click();
 // The field mounts before the session draft is restored and its conflict is detected.
 await p.getByText('Phát hiện phiên bản mới. Thay đổi của bạn được giữ.',{exact:true}).waitFor();
 assert.equal(await p.getByLabel('Kế hoạch chung').inputValue(),'Dữ liệu kiểm thử: giữ bản B mới');await shot(p,'plan-conflict');
 await p.getByRole('button',{name:'Lấy phiên bản mới',exact:true}).click();await p.getByRole('button',{name:/Dùng phiên bản máy chủ v/}).click();
 report.checks.push('Delayed autosave across remount cannot delete newer draft; conflict recovery explicit');
 await p.getByRole('button',{name:'Overview',exact:true}).click();await p.getByRole('button',{name:'Gửi yêu cầu kích hoạt',exact:true}).click();await p.getByRole('button',{name:'Kích hoạt & xác nhận KPI',exact:true}).waitFor();await p.getByRole('button',{name:'Kích hoạt & xác nhận KPI',exact:true}).click();await p.getByRole('button',{name:'Tạm dừng',exact:true}).waitFor();
 report.checks.push('Campaign draft → pending → active; shared plan autosaves and versions');
 checkpoint('create caption');
 await p.getByRole('link',{name:'Creative Studio',exact:true}).click();await p.getByLabel('Tên nội dung',{exact:true}).fill('Caption kiểm thử PostgreSQL');await p.getByRole('textbox',{name:/^Caption/}).fill('Nội dung kiểm thử, không xuất bản.');
 await p.getByLabel('Giờ đăng đề xuất · giờ Việt Nam').fill('2026-11-04T00:30');await p.getByRole('button',{name:'Tạo bản nháp',exact:true}).click();await p.waitForURL(/content=/,{timeout:12000});await p.getByRole('button',{name:'Gửi duyệt',exact:true}).waitFor();
 const content=(await db.query('select * from marketing_content_items')).rows[0];assert.equal(new Date(content.proposed_publish_at).toISOString(),'2026-11-03T17:30:00.000Z');
 await p.getByRole('button',{name:'Gửi duyệt',exact:true}).click();await p.getByText('Đang chờ duyệt',{exact:true}).first().waitFor();report.checks.push('Caption persisted; UTC conversion; separate production/review state; no schedule');
 checkpoint('explicit Campaign context survives save refresh');
 const second=await cmd(p,actors[0],{action:'create_campaign',team_id:team.id,name:'Campaign B · dữ liệu kiểm thử',kind:'always_on',objective:'Kiểm thử context',audience:'',message:'',start_date:null,end_date:null});
 await p.goto(base+`/marketing/studio?new=1&campaign=${campaign.id}`);await p.getByLabel('Campaign hiện tại').selectOption(second.id);await p.waitForURL(new RegExp('campaign='+second.id));
 await p.getByLabel('Tên nội dung',{exact:true}).fill('Caption Campaign B');await p.getByRole('textbox',{name:/^Caption/}).fill('Bản nháp theo Campaign B, không xuất bản.');await p.getByRole('button',{name:'Tạo bản nháp',exact:true}).click();await p.waitForURL(/content=/);await p.getByRole('button',{name:'Gửi duyệt',exact:true}).waitFor();assert.equal(await p.getByLabel('Campaign hiện tại').inputValue(),second.id);
 await p.getByLabel('Campaign hiện tại').selectOption(campaign.id);await p.waitForURL(url=>url.searchParams.get('campaign')===campaign.id&&!url.searchParams.has('content'));await p.getByRole('button',{name:'Tạo bản nháp',exact:true}).waitFor();
 report.checks.push('Explicit Campaign switch survives refresh/create and clears incompatible open content');
 checkpoint('Phase2 knowledge, research, ideas and DNA');
 await testKnowledgeWorkflow({page:p,db,base,actors,team,campaign,shot,command:(page,actor,command)=>cmd(page,actor,command,'/api/marketing/knowledge'),report});
 checkpoint('Phase3 Creative workflow');
 await testCreativeWorkflow({page:p,db,base,actors,team,campaign,shot,studioCodexApi,tokenFor,command:(page,actor,command)=>cmd(page,actor,command,'/api/marketing/creative'),mainCommand:(page,actor,command)=>cmd(page,actor,command),report});
 checkpoint('Phase4 Publishing workflow');
 await testPublishingWorkflow({page:p,db,base,actors,team,campaign,shot,command:(page,actor,command)=>cmd(page,actor,command,'/api/marketing/publishing'),mainCommand:(page,actor,command)=>cmd(page,actor,command),serviceCommand,context,report});control.lastPage=p;
 }
 checkpoint('Phase5 Video Timeline and Reports');
 const footagePath=resolve(out,'qa-footage.mp4');
 execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=0x184857:s=320x180:r=24:d=3','-f','lavfi','-i','sine=frequency=440:duration=3','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-shortest','-movflags','+faststart','-y',footagePath]);
 await testVideoReportsWorkflow({page:p,db,base,actors,team,campaign,shot,commandVideo:(page,actor,command)=>cmd(page,actor,command,'/api/marketing/video'),commandReports:(page,actor,command)=>cmd(page,actor,command,'/api/marketing/reports'),mainCommand:cmd,serviceCommand,reportIngest,context,report,footagePath});control.lastPage=p;
 if(!phase5Only){
 checkpoint('KPI proposal and confirmation');
 await testKpiRevisionWorkflow({page:p,db,base,actors,team,cmd,context,shot,report});
 checkpoint('Calendar verified receipt projection');control.lastPage=p;
 calendarPublishedId=await testCalendarPublication({page:p,db,base,actors,team,campaign,shot,mainCommand:cmd,command:(page,actor,command)=>cmd(page,actor,command,'/api/marketing/publishing'),serviceCommand,report});
 checkpoint('Calendar proposed time changes');control.lastPage=p;
 await testCalendarReschedule({page:p,db,base,actors,campaign,context,mainCommand:cmd,report,shot});
 checkpoint('Optional Task links');control.lastPage=p;
 await testTaskLinksWorkflow({page:p,db,base,actors,team,campaign,mainCommand:cmd,context,shot,report});
 checkpoint('Recipient notifications');control.lastPage=p;
 await testMarketingNotifications({page:p,db,base,actors,campaign,mainCommand:cmd,context,tokenFor,shot,report});
 checkpoint('Staging acceptance runner');
 await testStagingAcceptance({db,team,actors,tokens,storedBytes,clientFor,routes:{'/api/marketing':api,...creativeApis,...phase5Apis},report});
 checkpoint('Phase6 Admin readiness');
 const realHttp=await playwright.request.newContext({baseURL:base});
 try{
  const denied=await realHttp.get('/api/marketing/reports/export');
  assert.equal(denied.status(),401);
  assert.equal((await denied.json()).code,'unauthorized');
  const calendarDenied=await realHttp.get('/api/marketing/calendar');
  assert.equal(calendarDenied.status(),401);
  assert.match(calendarDenied.headers()['cache-control'],/no-store/);
  assert.equal((await realHttp.get('/api/marketing/meta/published-posts')).status(),401);
 }finally{await realHttp.dispose();}
 await p.goto(base+'/marketing');
 await p.getByRole('button',{name:'Kiểm tra trạng thái',exact:true}).click();
 await p.getByText(/Đã nhận diện migration Marketing/).waitFor();
 await p.getByText(/Meta · Chưa có bộ kết nối đã xác minh/).waitFor();
 await shot(p,'marketing-readiness-phase6');
 report.checks.push('Admin readiness uses current SQL marker and reports unavailable integrations explicitly');
 await p.getByRole('button',{name:'Kiểm tra và xem bài Meta',exact:true}).click();
 await p.getByText('Bài đã đăng trên Meta (1)',{exact:true}).click();
 await p.getByText('Bài Meta trang đầu',{exact:true}).waitFor();
 await p.getByRole('button',{name:'Trang bài kế tiếp',exact:true}).click();
 await p.getByText('Bài Meta trang thứ hai',{exact:true}).waitFor();
 assert.equal(await p.getByRole('button',{name:'Trang bài kế tiếp',exact:true}).count(),0);
 assert.doesNotMatch(await p.getByRole('region',{name:'Kết nối Meta'}).innerText(),/fixture-meta-page-token/);
 await shot(p,'marketing-meta-page-preview');
 report.checks.push('Admin reads published Page posts with safe cursor pagination against a synthetic Meta Graph response');
 checkpoint('eight routes');
 const titles={overview:'Marketing Overview',campaigns:'Campaigns',agent:'AI Agent & Ideas',studio:'Creative Studio',calendar:'Content Calendar',assets:'Asset & Template Library',intelligence:'Intelligence & Reports',approvals:'Approval Inbox'};
 for(const [path,name] of [['','overview'],['/campaigns','campaigns'],['/agent','agent'],['/studio','studio'],['/calendar','calendar'],['/assets','assets'],['/intelligence','intelligence'],['/approvals','approvals']]){
  await p.goto(base+'/marketing'+path);await p.getByRole('heading',{name:titles[name],exact:true}).waitFor();await p.locator('[aria-current="page"]').first().waitFor();await shot(p,name+'-desktop');assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No desktop overflow '+name);
 }
 report.checks.push('All eight real routes/deep links/empty states load without fake metrics');
 await p.getByRole('link',{name:'Campaigns',exact:true}).click();await p.getByRole('heading',{name:'Campaigns',exact:true}).waitFor();await p.goBack();await p.getByRole('heading',{name:'Approval Inbox',exact:true}).waitFor();await p.goForward();await p.getByRole('heading',{name:'Campaigns',exact:true}).waitFor();assert.equal(await p.getByRole('link',{name:'Campaigns',exact:true}).getAttribute('aria-current'),'page');report.checks.push('Browser back/forward restores child route and active navigation');
 await p.getByRole('button',{name:'Marketing',exact:true}).click();assert.equal(await p.locator('#clm-marketing-children').isVisible(),false);await p.getByRole('button',{name:'Marketing',exact:true}).press('Enter');assert.equal(await p.locator('#clm-marketing-children').isVisible(),true);
 await p.setViewportSize({width:900,height:1000});await p.goto(base+'/marketing/studio');await p.getByRole('heading',{name:'Creative Studio',exact:true}).waitFor();assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No tablet overflow');await shot(p,'studio-tablet');
 await p.setViewportSize({width:390,height:844});for(const path of ['/marketing','/marketing/calendar','/marketing/studio','/marketing/approvals']){await p.goto(base+path);await p.getByRole('heading',{name:titles[path==='/marketing'?'overview':path.split('/').pop()],exact:true}).waitFor();assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No mobile overflow '+path);await shot(p,path.split('/').pop()+'-mobile');}
 await p.getByRole('button',{name:'Mở menu',exact:true}).click();
 await p.getByRole('navigation',{name:'Điều hướng chính',exact:true}).getByRole('link',{name:'Campaigns',exact:true}).click();
 await p.getByRole('heading',{name:'Campaigns',exact:true}).waitFor();
 assert.equal(await p.locator('.sidebar.mobile-open').count(),0);
 report.checks.push('Keyboard disclosure, reduced motion and desktop/tablet/mobile without page overflow');
 const viewer=await context(actors[3]);await viewer.page.goto(base+'/marketing/campaigns');await viewer.page.getByText('Chế độ chỉ xem · Quyền chỉnh sửa do vai trò và phạm vi team quyết định.').waitFor();assert.equal(await viewer.page.getByRole('button',{name:'+ Tạo Campaign'}).count(),0);assert.equal(await viewer.page.evaluate(async token=>(await fetch('/api/marketing/readiness',{headers:{Authorization:'Bearer '+token}})).status,tokenFor(actors[3])),403);await viewer.ctx.close();
 const rep=await context(actors[1]);await rep.page.goto(base+'/marketing/campaigns/'+campaign.id);await rep.page.locator('#marketing-main h1').waitFor();assert.equal(await rep.page.getByRole('button',{name:'Tạm dừng',exact:true}).count(),0);await rep.ctx.close();report.checks.push('Viewer write controls absent; Representative activation controls absent');
 checkpoint('one shared shell and Legacy Task roundtrip');
 const shellLoads=report.legacyShellLoads;
 const host=await context(actors[0]);const shell=host.page;await shell.goto(base+'/');
 const sidebar=shell.getByRole('navigation',{name:'Điều hướng chính',exact:true});
 await sidebar.getByRole('button',{name:'Marketing',exact:true}).waitFor();
 await shell.evaluate('render()');
 await shell.evaluate(()=>{document.getElementById('cos-main').insertAdjacentHTML('afterbegin','<input aria-label="Dữ liệu đang nhập">');});
 await shell.getByLabel('Dữ liệu đang nhập').fill('Giữ nguyên form chưa lưu');
 const sidebarWidth=(await shell.locator('.sidebar').boundingBox()).width;
 await sidebar.getByRole('button',{name:'Marketing',exact:true}).click();
 await sidebar.getByRole('link',{name:'Marketing Overview',exact:true}).click();
 await shell.getByRole('heading',{name:'Marketing Overview',exact:true}).waitFor();
 assert.equal(await host.top.locator('iframe.private-dashboard-frame').count(),1);
 assert.equal(await shell.locator('.sidebar').count(),1);assert.equal(await shell.locator('.header').count(),1);
 assert.equal((await shell.locator('.sidebar').boundingBox()).width,sidebarWidth);
 assert.equal(await shell.locator('#clm-marketing-content .mk-root').count(),1);
 assert.equal(await shell.locator('#cos-main').isVisible(),false);
 await shot(shell,'integration-marketing-desktop');
 await shell.goBack();await shell.getByLabel('Dữ liệu đang nhập').waitFor();
 assert.equal(await shell.getByLabel('Dữ liệu đang nhập').inputValue(),'Giữ nguyên form chưa lưu');
 await shell.goForward();await shell.getByRole('heading',{name:'Marketing Overview',exact:true}).waitFor();
 await shell.evaluate('renderPageInPlace()');
 await sidebar.getByRole('button',{name:'Đối ngoại',exact:true}).click();await shell.waitForURL(/legacy=doingoai/);
 assert.equal(await shell.getByLabel('Dữ liệu đang nhập').inputValue(),'Giữ nguyên form chưa lưu');
 await sidebar.getByRole('link',{name:'Marketing Overview',exact:true}).click();await shell.getByRole('heading',{name:'Marketing Overview',exact:true}).waitFor();
 await sidebar.getByRole('link',{name:'Campaigns',exact:true}).click();await shell.getByRole('heading',{name:'Campaigns',exact:true}).waitFor();
 await shell.getByLabel('Campaign hiện tại').selectOption(campaign.id);
 await sidebar.getByRole('link',{name:'Creative Studio',exact:true}).click();await shell.getByRole('heading',{name:'Creative Studio',exact:true}).waitFor();
 await shell.getByLabel('Tên nội dung',{exact:true}).fill('Nháp giữ qua Task hàng ngày');
 await sidebar.getByRole('link',{name:'Content Calendar',exact:true}).click();await shell.getByRole('heading',{name:'Content Calendar',exact:true}).waitFor();
 await sidebar.getByRole('button',{name:'Task hàng ngày',exact:true}).click();await shell.waitForURL(/legacy=phoihop/);
 await shell.getByRole('heading',{name:'Task hàng ngày',exact:true}).waitFor();
 await shell.evaluate(`modal('<label>Nháp trong hộp thoại Task<input></label>')`);
 await shell.getByLabel('Nháp trong hộp thoại Task').fill('Giữ nháp hộp thoại');
 await shell.goBack();await shell.getByRole('heading',{name:'Content Calendar',exact:true}).waitFor();
 assert.equal(await shell.getByLabel('Nháp trong hộp thoại Task').isVisible(),false);
 await shell.goForward();await shell.getByLabel('Nháp trong hộp thoại Task').waitFor();
 assert.equal(await shell.getByLabel('Nháp trong hộp thoại Task').inputValue(),'Giữ nháp hộp thoại');
 await shell.getByLabel('Nháp trong hộp thoại Task').press('Escape');
 await shell.evaluate(`(() => {
  const rpc=clmRpc;
  clmRpc=(action,payload)=>action==='save-work-item'
   ?new Promise(resolve=>{window.finishTaskSave=()=>resolve({version:1});})
   :rpc(action,payload);
  openUnifiedForm('personal');
 })()`);
 await shell.locator('#uw-title').fill('Task đang lưu khi chuyển module');
 await shell.locator('#uw-deadline').fill('2026-11-20');
 await shell.locator('#uw-save').click();
 await shell.waitForFunction(()=>typeof window.finishTaskSave==='function');
 await shell.goBack();await shell.getByRole('heading',{name:'Content Calendar',exact:true}).waitFor();
 await shell.evaluate(`modal('<h3>Hộp thoại mở trong Marketing</h3>'); window.finishTaskSave();`);
 await shell.getByText('Đã tạo công việc',{exact:true}).waitFor();
 assert.equal(await shell.getByRole('heading',{name:'Hộp thoại mở trong Marketing',exact:true}).isVisible(),true);
 await shell.locator('#modal-root .modal:visible').press('Escape');
 await shell.goForward();await shell.getByRole('heading',{name:'Task hàng ngày',exact:true}).waitFor();
 assert.equal(await shell.locator('#uw-save').count(),0);
 await sidebar.getByRole('link',{name:'Creative Studio',exact:true}).click();await shell.getByRole('heading',{name:'Creative Studio',exact:true}).waitFor();
 assert.equal(await shell.getByLabel('Campaign hiện tại').inputValue(),campaign.id);
 assert.equal(await shell.getByLabel('Tên nội dung',{exact:true}).inputValue(),'Nháp giữ qua Task hàng ngày');
 await shell.getByRole('button',{name:'Thu gọn sidebar',exact:true}).click();assert.equal(await shell.locator('.sidebar.collapsed').count(),1);
 await shell.getByRole('button',{name:'Mở rộng sidebar',exact:true}).click();assert.equal(await shell.locator('.sidebar.collapsed').count(),0);
 assert.equal(await shell.getByLabel('Tên nội dung',{exact:true}).inputValue(),'Nháp giữ qua Task hàng ngày');
 assert.equal(report.legacyShellLoads-shellLoads,1);
 await host.ctx.close();report.checks.push('One actual sidebar/header across Overview, Campaigns, Studio, Calendar and Task; history, drafts and delayed Task save are preserved');
 // Actual legacy document: disclosure integration, original module ordering and collapsed/mobile behavior.
 const legacyCtx=await browser.newContext({viewport:{width:1440,height:1000}}),legacy=await legacyCtx.newPage();
 const baseRevision=(await readFile('docs/marketing/BASE_REVISION','utf8')).trim();assert.match(baseRevision,/^[0-9a-f]{40}$/);
 let legacySource=execFileSync('git',['show',baseRevision+':dashboard/clm-dashboard-private-34.html'],{encoding:'utf8',maxBuffer:16*1024*1024});
 await legacyCtx.route('**/*',async route=>{const url=new URL(route.request().url());if(url.origin!=='http://marketing-legacy.test')return route.fulfill({body:''});if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:legacySource.replace(/\nclmBoot\(\);\s*\n/,'\n')});if(url.pathname.startsWith('/creative-os/')||url.pathname.startsWith('/marketing/')||url.pathname==='/colorme-logo.png'){const path=resolve(root,'public','.'+url.pathname);assert.ok(path.startsWith(resolve(root,'public')+'/'));return route.fulfill({contentType:{'.css':'text/css','.js':'text/javascript','.png':'image/png','.svg':'image/svg+xml'}[extname(path)],body:await readFile(path)});}return route.fulfill({json:{}});});
 await legacy.goto('http://marketing-legacy.test');await legacy.evaluate(creativeOsFixture);await shot(legacy,'legacy-sidebar-before');
 legacySource=await readFile('dashboard/clm-dashboard-private-34.html','utf8');await legacy.reload();await legacy.evaluate(creativeOsFixture);const toggle=legacy.getByRole('button',{name:'Marketing',exact:true});await toggle.waitFor();await toggle.press('Enter');assert.equal(await legacy.locator('.clm-marketing-link:visible').count(),8);assert.equal(await toggle.getAttribute('aria-expanded'),'true');await shot(legacy,'legacy-sidebar-after');await legacy.evaluate('ui.collapsed=true;render()');await legacy.getByRole('button',{name:'Marketing',exact:true}).click();assert.equal(await legacy.locator('.sidebar.collapsed').count(),0);assert.equal(await legacy.locator('.clm-marketing-link:visible').count(),8);await legacyCtx.close();report.checks.push('Actual legacy sidebar has one Marketing parent and eight keyboard/collapse-safe links');
 }
 assert.deepEqual(report.errors,[]);assert.deepEqual((await db.query("select id from marketing_content_items where publishing_status in ('approved','scheduled','published')")).rows.map(row=>row.id),calendarPublishedId?[calendarPublishedId]:[]);
 await admin.ctx.close();console.log(JSON.stringify(report,null,2));
}catch(error){report.failureUrl=control.lastPage?.url();report.errors.push(error.stack||String(error));console.error('Failure URL:',report.failureUrl,error);if(control.lastPage&&!control.lastPage.isClosed())await shot(control.lastPage,'failure').catch(()=>{});throw error;}finally{report.stageDurationsMs[stage]=Math.round(performance.now()-stageStarted);clearInterval(watchdog);await writeFile(resolve(out,'qa-report.json'),JSON.stringify(report,null,2));await fixture.close();}
