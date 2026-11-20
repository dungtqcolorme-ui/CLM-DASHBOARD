// Isolated private shell fixture. Resolve every same-origin asset from the selected
// revision and intercept all other requests. Never load real sessions or records.
import {execFileSync} from 'node:child_process';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {extname,resolve} from 'node:path';
import {workspacesFixture} from '../tests/fixtures/workspaces.mjs';

const phase=process.argv[2]||'after';
if(!['before','after'].includes(phase))throw Error('Use before or after');
const revision=process.env.CLM_QA_BASE||'7454aac89ea4ebc00b8192e9d2ed5072e8f46601';
const directory=resolve('docs/performance/evidence/legacy',phase);
await mkdir(directory,{recursive:true});
const runtime=createRequire(process.env.CLM_QA_RUNTIME||'/Users/chandung/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/package.json');
let playwright;
try{playwright=await import('playwright');}catch{playwright=runtime('playwright');}
const {chromium}=playwright;
const profile=await mkdtemp(resolve(tmpdir(),'clm-legacy-qa-'));
const cache=new Map();
async function asset(name){
  if(!cache.has(name))cache.set(name,phase==='before'
    ?execFileSync('git',['show',revision+':'+name],{maxBuffer:16e6})
    :await readFile(name));
  return cache.get(name);
}
const routes=['doingoai','truyenthong','anpham','hocbong','baocao','phoihop','tailieu','taikhoan'];
const sizes=[[320,600],[360,700],[375,768],[390,844],[430,900],[768,1024],[820,1180],[844,390],[1024,768],[1280,700],[1366,768],[1440,900],[1536,900],[1920,1080],[2560,1080]];
const capture=new Set([390,768,1280,1366,1440,1920]);
const errors=[],interaction=[],rows=[],accessibility=[],flows=[];
const axeSource=process.env.CLM_AXE_PATH?await readFile(process.env.CLM_AXE_PATH,'utf8'):null;
const context=await chromium.launchPersistentContext(profile,{channel:process.env.CLM_QA_BROWSER||'chrome',headless:true,viewport:{width:1440,height:900},reducedMotion:'reduce',timezoneId:'Asia/Ho_Chi_Minh'});
const settings=await context.newPage();
const page=await context.newPage();
page.on('pageerror',error=>errors.push(error.message));
await page.route('**/*',async request=>{
  const u=new URL(request.request().url());
  if(u.origin!=='http://legacy.test')return request.fulfill({body:''});
  if(u.pathname==='/'){
    const shell=(await asset('dashboard/clm-dashboard-private-34.html')).toString();
    return request.fulfill({contentType:'text/html',body:shell.replace(/\nclmBoot\(\);\s*\n/,'\n')});
  }
  if(/^\/((?:creative-os|marketing)\/[\w./-]+|colorme-logo\.png)$/.test(u.pathname)){
    const type={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
    return request.fulfill({contentType:type[extname(u.pathname)],body:await asset('public'+u.pathname)});
  }
  return request.fulfill({contentType:'application/json',body:'{}'});
});
const frame=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
async function navigate(route){
  await page.evaluate(id=>window.go(id),route);
  await frame();
  await page.waitForFunction(()=>!!document.querySelector('#cos-main h2')&&!document.querySelector('#cos-main .sk'));
  await frame();
}
function measure(){
  const doc=document.documentElement,root=document.querySelector('#cos-main'),bounds=root.getBoundingClientRect();
  const name=e=>[e.tagName.toLowerCase(),...e.classList].slice(0,4).join('.');
  const elements=[...root.querySelectorAll('*')].filter(e=>e instanceof HTMLElement&&e.offsetHeight>0);
  const internal=elements.filter(e=>{const css=getComputedStyle(e);return (/(auto|scroll)/.test(css.overflowX)&&e.scrollWidth>e.clientWidth+2)||(/(auto|scroll)/.test(css.overflowY)&&e.scrollHeight>e.clientHeight+2);});
  const overflow=elements.filter(e=>e.getBoundingClientRect().right>innerWidth+2&&!internal.some(sc=>sc.contains(e))&&!e.closest('[hidden],.tip-box')).map(name);
  const actions=[...root.querySelectorAll('.account-page > .row > button,.page-actions button,.page-actions select,.page-hero-actions button,.performance-tabs-v6 button,.doc-v34-toolbar button')].filter(e=>e.offsetHeight).map(e=>({name:(e.getAttribute('aria-label')||e.textContent.trim().split('\n')[0]).slice(0,50),visible:e.getBoundingClientRect().bottom<=innerHeight}));
  const board=root.querySelector('.cw-calendar'),firstCard=root.querySelector('[data-record-id]');
  return {cssWidth:innerWidth,cssHeight:innerHeight,scrollHeight:doc.scrollHeight,visibleContent:Math.round(Math.max(0,Math.min(innerHeight,bounds.bottom)-Math.max(0,bounds.top))),overflow:doc.scrollWidth-doc.clientWidth,internal:internal.map(name),oversized:[...new Set(overflow)].slice(0,10),actions,boardTop:board?Math.round(board.getBoundingClientRect().top):null,boardWidth:board?.scrollWidth,calendarClient:board?.clientWidth,firstTaskTop:firstCard?Math.round(firstCard.getBoundingClientRect().top):null};
}
try{
  await page.clock.setFixedTime(new Date('2026-11-04T05:00:00Z'));
  await page.goto('http://legacy.test');
  await page.evaluate(workspacesFixture);
  await page.evaluate(`save=async()=>{};flushDBSave=async()=>{};clmAccountsRemote.attempted=true;clmDocumentsRemote.loaded=true;
    DB.docs=CLM_DOC_CATALOG.slice(0,3).map((group,i)=>({id:'doc-qa-'+i,name:'Hướng dẫn nghiệp vụ '+(i+1),mainCategory:group.main,subCategory:group.sub,type:'link',url:'https://example.test/guide'}));
    scoreState.attempted=true;scoreState.loaded=true;scoreState.data=[{ten:'K144',weeks:[1,2,3,4].map(n=>({tuan:n,people:[{ten:'Lê Minh An',diemLamViec:n*4,hieuSuat:2,nangLuc:3,kyLuat:4,soGio:8}]}))}];
    ui.collapsed=true;render();`);
  if(axeSource)await page.addScriptTag({content:axeSource});
  await settings.goto('chrome://settings/appearance');
  const nativeZoom=await settings.evaluate(()=>typeof chrome.settingsPrivate?.setDefaultZoom==='function');
  if(!nativeZoom)throw Error('Chrome settings zoom API unavailable');
  for(const [width,height,zoom=1] of [...sizes,...[1.25,1.5,2].map(z=>[1366,768,z])]){
    await settings.evaluate(z=>chrome.settingsPrivate.setDefaultZoom(z),zoom);
    await page.setViewportSize({width,height});await page.bringToFront();
    await frame();
    const cssWidth=await page.evaluate(()=>innerWidth);
    if(Math.abs(cssWidth-width/zoom)>2)throw Error('Chrome zoom mismatch '+JSON.stringify({width,zoom,cssWidth}));
    for(const route of routes){
      await navigate(route);
      const metrics=await page.evaluate(measure);
      const shot=zoom===1&&capture.has(width)?route+'-'+width+'x'+height+'.jpg':null;
      rows.push({route,width,height,zoom,...metrics,shot});
      if(axeSource&&zoom===1&&[390,1366].includes(width)){
        const violations=await page.evaluate(async()=>{const result=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return result.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}));});
        accessibility.push({route,width,violations});
      }
      if(shot)await page.screenshot({path:resolve(directory,shot),type:'jpeg',quality:76,animations:'disabled'});
    }
  }
  await settings.evaluate(()=>chrome.settingsPrivate.setDefaultZoom(1));
  await page.setViewportSize({width:390,height:844});
  await navigate('phoihop');
  const menu=page.locator('.header .menu-toggle');
  await menu.focus();await page.keyboard.press('Enter');await frame();
  const drawer=page.locator('.sidebar');
  interaction.push({check:'drawerFocusInside',pass:await drawer.evaluate(e=>e.contains(document.activeElement))});
  const disclosure=drawer.getByRole('button',{name:'Marketing',exact:true});
  await disclosure.focus();await page.keyboard.press('Enter');await frame();
  interaction.push({check:'marketingMobileDisclosure',pass:await disclosure.getAttribute('aria-expanded')==='true'&&await drawer.locator('.clm-marketing-link:visible').count()===8});
  interaction.push({check:'mobileDisclosurePreservesDesktopRail',pass:await page.evaluate('ui.collapsed===true')});
  await disclosure.focus();await page.keyboard.press('Enter');await frame();
  const last=drawer.getByRole('button',{name:'Đăng xuất',exact:true});await last.focus();await page.keyboard.press('Tab');
  interaction.push({check:'drawerTrapsTab',pass:await drawer.evaluate(e=>e.contains(document.activeElement))});
  await page.keyboard.press('Escape');await frame();
  interaction.push({check:'drawerRestoresFocus',pass:await menu.evaluate(e=>e===document.activeElement)});
  if(await drawer.evaluate(e=>e.classList.contains('mobile-open')))await page.evaluate(()=>window.toggleMobileNav());
  const create=page.getByRole('button',{name:'Tạo công việc',exact:true});
  await create.focus();await page.keyboard.press('Enter');await frame();
  const dialog=page.locator('[role=dialog]').last();
  const dialogName=await dialog.evaluate(e=>!!(e.getAttribute('aria-label')||document.getElementById(e.getAttribute('aria-labelledby'))?.textContent.trim()));
  interaction.push({check:'namedTaskDialog',pass:dialogName});
  const buttons=dialog.getByRole('button');await buttons.last().focus();await page.keyboard.press('Tab');
  interaction.push({check:'dialogTrapsTab',pass:await dialog.evaluate(e=>e.contains(document.activeElement))});
  await page.screenshot({path:resolve(directory,'task-dialog-390x844.jpg'),type:'jpeg',quality:78});
  await page.keyboard.press('Escape');await frame();
  interaction.push({check:'dialogRestoresFocus',pass:await create.evaluate(e=>e===document.activeElement)});
  const action=async(label,fn)=>{
    await fn();await frame();
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    flows.push({label,overflow});
    if(overflow>1)throw Error(label+' overflow '+overflow);
  };
  for(const width of [390,1366]){
    await page.setViewportSize({width,height:width===390?844:768});
    await navigate('truyenthong');
    await action('media course '+width,()=>page.getByLabel('Lọc theo khóa',{exact:true}).selectOption('K144'));
    await action('media reset '+width,()=>page.getByRole('button',{name:/Xóa lọc/}).click());
    await navigate('anpham');
    await action('inventory course '+width,()=>page.getByLabel('Lọc tồn kho ấn phẩm theo khóa').selectOption('K143'));
    await navigate('hocbong');
    await action('scholar search '+width,async()=>{
      const input=page.getByRole('textbox',{name:'Tìm học bổng theo tên, email hoặc số điện thoại'});
      await input.fill('Người nhận 03');await page.waitForTimeout(430);
      if(phase==='after'&&!await input.evaluate(el=>el===document.activeElement))throw Error('Scholar search lost focus');
    });
    await navigate('baocao');
    for(const label of ['So sánh nhân sự','Vinh danh','Điểm nhân sự']){
      await action('performance '+label+' '+width,()=>page.locator('.performance-tabs-v6').getByRole('button',{name:new RegExp(label)}).click());
    }
    await navigate('phoihop');
    if(width===390&&phase==='after'){
      const toggle=page.getByRole('button',{name:'Bộ lọc',exact:true});
      await action('expand mobile task filters',()=>toggle.click());
      await action('apply mobile task status',()=>page.locator('.hub-toolbar select').nth(1).selectOption('Đang thực hiện'));
      await action('reset mobile task status',()=>page.locator('.hub-toolbar select').nth(1).selectOption('all'));
      await action('collapse mobile task filters',()=>toggle.click());
    }
    for(const label of ['Tháng','Danh sách','Tuần']){
      await action('task view '+label+' '+width,()=>page.locator('.hub-view-switch').getByRole('button',{name:label,exact:true}).click());
    }
    for(const label of ['7 ngày sau','7 ngày trước']){
      await action('task week '+label+' '+width,()=>page.getByRole('button',{name:label,exact:true}).click());
    }
    await action('task detail '+width,()=>page.locator('[data-record-id="task-qa-0"]').first().click());
    await page.locator('#modal-root .modal').last().waitFor();await page.keyboard.press('Escape');
    await navigate('tailieu');
    await action('document category '+width,()=>page.locator('.doc-v34-main-head').first().click());
    await action('document form '+width,()=>page.getByRole('button',{name:'Thêm tài liệu',exact:true}).click());
    await page.locator('#modal-root .modal').last().waitFor();await page.keyboard.press('Escape');
    await navigate('taikhoan');
    await action('account requests '+width,()=>page.getByRole('button',{name:/Chờ phê duyệt/}).first().click());
    await action('account directory '+width,()=>page.getByRole('button',{name:'Danh sách tài khoản',exact:true}).first().click());
    await action('notifications '+width,()=>page.getByRole('button',{name:'Thông báo',exact:true}).first().click());
    await page.locator('#notif-pop').waitFor();await page.keyboard.press('Escape');
    await action('profile '+width,()=>page.locator('.cos-header-profile').click());
    await page.locator('#modal-root .modal').last().waitFor();await page.keyboard.press('Escape');
  }
  await page.evaluate("go('baocao');go('truyenthong');");
  await frame();
  interaction.push({check:'rapidNavigationShowsMedia',pass:await page.locator('.cw-media h2').count()===1});
  const report={revision:phase==='before'?revision:'working-tree',browser:context.browser().version(),reducedMotion:true,rows,interaction,accessibility,flows,errors};
  await writeFile(resolve(directory,'audit.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({phase,viewports:rows.length,screenshots:rows.filter(r=>r.shot).length,overflow:rows.filter(r=>r.overflow>1).length,interaction,flows:flows.length,axeNodes:accessibility.flatMap(check=>check.violations.flatMap(v=>v.nodes)).length,errors}));
  if(errors.length||(phase==='after'&&(rows.some(r=>r.overflow>1)||interaction.some(r=>!r.pass)||accessibility.some(r=>r.violations.length))))process.exitCode=1;
}finally{await context.close();await rm(profile,{recursive:true,force:true});}
