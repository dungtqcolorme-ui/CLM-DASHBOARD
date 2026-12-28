// Run against a production build compiled with the loopback backend in DASHBOARD.md.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fixtureOrigin, session, startFixture } from './dashboard-performance-fixture.mjs';

const [origin, sourceDir, output, repetitions='5'] = process.argv.slice(2);
if (!origin || !sourceDir || !output || new URL(origin).hostname !== '127.0.0.1') {
  throw new Error('node scripts/benchmark-dashboard.mjs http://127.0.0.1:PORT BUILD_SOURCE OUTPUT.json [REPETITIONS]');
}
const { chromium } = createRequire(process.env.CLM_QA_RUNTIME || import.meta.url)('playwright');
const browser = await chromium.launch({ channel:'chrome', headless:true, args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'] });
const samples = [];
const budgets = () => {
  const results = [];
  for (const viewport of new Set(samples.map(s => s.viewport))) {
    for (const [scenario,metric,limitMs] of [['cold-session','ready',2000],['warm-reload','ready',2000],['warm-reload','backMs',300]]) {
      const values = samples.filter(s => s.viewport === viewport && s.scenario === scenario).map(s => s[metric]).sort((a,b)=>a-b);
      if (!values.length) continue;
      const p75=values[Math.ceil(.75*values.length)-1];
      results.push({viewport,scenario,metric,p75,limitMs,passed:p75<=limitMs});
    }
  }
  return results;
};
const apiPath = path => /^\/api\/(auth\/profile|dashboard\/(session|shell|state))$/.test(path);
function instrument({origin, signed, session}) {
  window.qa = { long:[], lcp:0, cls:0, ready:0, parseMs:0, eventMs:0 };
  if (signed && location.origin === origin && top === window) localStorage.setItem('sb-127-auth-token',JSON.stringify(session));
  const read = Storage.prototype.getItem;
  Storage.prototype.getItem = function(key) {
    if (key === 'sb-127-auth-token' && !window.qa.restore) window.qa.restore = performance.now();
    return read.call(this,key);
  };
  const parse = JSON.parse;
  JSON.parse = function(input, ...args) {
    if (typeof input !== 'string' || input.length < 100000) return parse.call(this,input,...args);
    const start = performance.now();
    const result = parse.call(this,input,...args);
    if (Array.isArray(result?.events)) window.qa.parseMs += performance.now()-start;
    return result;
  };
  for (const type of ['longtask','largest-contentful-paint','layout-shift','event']) {
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        if (type === 'longtask') window.qa.long.push({ start:entry.startTime,duration:entry.duration });
        if (type === 'largest-contentful-paint') window.qa.lcp = entry.startTime;
        if (type === 'layout-shift' && !entry.hadRecentInput) window.qa.cls += entry.value;
        if (type === 'event' && entry.interactionId) window.qa.eventMs = Math.max(window.qa.eventMs,entry.duration);
      }
    }).observe({type, buffered:true, ...(type==='event' ? {durationThreshold:16} : {})});
  }
  if (top === window) new MutationObserver(() => {
    if (!window.qa.ready && document.querySelector('.private-dashboard-frame.is-ready')?.contentDocument?.querySelector('.cos-overview')) window.qa.ready = performance.now();
  }).observe(document,{subtree:true,attributes:true,childList:true});
}
function collect() {
  const entries = [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')];
  return { ...window.qa, origin:performance.timeOrigin, render:window.__clmPerf?.lastFullRenderMs,
    resources:entries.map(e => ({path:new URL(e.name).pathname,start:e.startTime,first:e.responseStart,end:e.responseEnd,
      wire:e.transferSize, encoded:e.encodedBodySize, decoded:e.decodedBodySize, navigation:e.entryType==='navigation'})) };
}
async function tab(frame, label, selector) {
  let button = frame.getByRole('button',{name:label,exact:true}).first();
  if (await frame.locator('.menu-toggle').isVisible()) {
    await frame.locator('.menu-toggle').click();
    button = frame.locator('.sidebar').getByRole('button',{name:label,exact:true}).first();
  }
  await button.evaluate(node => node.addEventListener('click', () => {window.qa.tabStart=performance.now();}, {capture:true,once:true}));
  await button.click();
  await frame.locator(selector).waitFor();
  return frame.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now()-window.qa.tabStart)))));
}
async function run(page, scenario, viewport, fixture) {
  const login = scenario === 'fresh-login';
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setBlockedURLs',{urls:['https://*','wss://*']});
  await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:scenario==='slow-4g'?150:25,
    downloadThroughput:scenario==='slow-4g'?200000:2500000,uploadThroughput:scenario==='slow-4g'?93000:1000000});
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:2});
  let bytes = 0;
  cdp.on('Network.loadingFinished',e => { bytes += e.encodedDataLength; });
  fixture.calls.length=0;
  if (scenario==='warm-reload') await page.reload({waitUntil:'domcontentloaded'});
  else await page.goto(origin,{waitUntil:'domcontentloaded'});
  if (login) {
    await page.getByLabel('Email',{exact:true}).fill('qa@example.test');
    await page.getByLabel('Mật khẩu',{exact:true}).fill('qa-only-password');
    await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
  }
  try { await page.locator('.private-dashboard-frame.is-ready').waitFor({timeout:30000}); }
  catch (error) {
    const frames = await Promise.all(page.frames().map(f => f.evaluate(() => ({
      path:location.pathname,ready:document.readyState,error:document.documentElement.dataset.clmError,
      content:document.body?.textContent?.slice(0,120),
      api:performance.getEntriesByType('resource').filter(r=>r.name.includes('/api/')).map(r=>({path:new URL(r.name).pathname,status:r.responseStatus,encoded:r.encodedBodySize,decoded:r.decodedBodySize})),
    }))));
    throw new Error(JSON.stringify({frames,backend:fixture.calls.map(c=>c.path)}),{cause:error});
  }
  const frame = page.frames().find(f=>f.url().includes('/api/dashboard/shell'));
  await frame.locator('.cos-overview').waitFor();
  const parent = await page.evaluate(collect), child = await frame.evaluate(collect);
  const api = parent.resources.filter(r=>apiPath(r.path));
  const state = api.find(r=>r.path.endsWith('/state')), shell = child.resources[0];
  const sessionApi = api.find(r=>r.path.endsWith('/session')), profileApi = api.find(r=>r.path.endsWith('/profile'));
  assert.ok(parent.ready && state && sessionApi && shell.end);
  const primaryBytes = bytes, backend = fixture.calls.filter(r=>r.end).map(r=>({path:r.path,ms:r.end-r.start}));
  const tabMs = await tab(frame,'Truyền thông','.cw-media');
  const backMs = await tab(frame,'Đối ngoại','.cos-overview');
  const childEnd = await frame.evaluate(()=>window.qa);
  const initialResource = parent.resources.filter(r=>r.path.endsWith('.js'));
  samples.push({ scenario,viewport,ready:parent.ready,ttfb:parent.resources[0].first,lcp:parent.lcp,cls:parent.cls,
    frameLcp:child.lcp,frameCls:child.cls,eventMs:childEnd.eventMs,tabMs,backMs,bytes:primaryBytes,
    jsBytes:initialResource.reduce((total,r)=>total+r.decoded,0),restoreStart:parent.restore,
    restoreToApi:(profileApi||sessionApi).start-parent.restore,parseMs:child.parseMs,renderMs:child.render,
    frameStart:child.origin-parent.origin,frameInit:parent.ready-(child.origin-parent.origin+shell.end),
    stateDownload:state.end-state.first,stateWireBytes:state.encoded,stateDecodedBytes:state.decoded,
    shellDownload:shell.end-shell.first,shellWireBytes:shell.encoded,shellDecodedBytes:shell.decoded,
    parentTbt:parent.long.reduce((t,e)=>t+Math.max(e.duration-50,0),0),longTasks:parent.long.length,
    calls:api.map(r=>({path:r.path,start:r.start,ms:r.end-r.start,ttfb:r.first-r.start})), backend });
  await cdp.detach();
}
async function checkAuthenticatedFlow(fixture) {
  const context = await browser.newContext({viewport:{width:1366,height:768}});
  const results = [];
  try {
    const page = await context.newPage();
    const cdp=await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setBlockedURLs',{urls:['https://*','wss://*']});
    await context.addInitScript(instrument,{origin,signed:true,session});
    const statePath = '/storage/v1/object/clm-dashboard-state/main.json.gz';
    const reads = () => fixture.calls.filter(c=>c.path===statePath).length;

    fixture.failVisit=true;
    await page.goto(origin);
    await page.getByRole('button',{name:'Thử lại',exact:true}).waitFor();
    assert.equal(reads(),0);
    fixture.failVisit=false;
    await page.getByRole('button',{name:'Thử lại',exact:true}).click();
    await page.locator('.private-dashboard-frame.is-ready').waitFor();
    results.push({case:'Session service error followed by retry',authorizedDownloads:reads()});
    assert.equal(reads(),1);

    fixture.roles=['Admin','Viewer'];
    await page.reload();
    await page.getByRole('heading',{name:'Chọn vai trò đăng nhập'}).waitFor();
    assert.equal(await page.locator('iframe').count(),0);
    assert.equal(reads(),1);
    await page.locator('.role-grid button').filter({hasText:'Viewer'}).click();
    await page.locator('.private-dashboard-frame.is-ready').waitFor();
    const frame=page.frames().find(f=>f.url().includes('/api/dashboard/shell'));
    assert.equal(await frame.evaluate(()=>window.__CLM_BOOTSTRAP_PROFILE__.activeRole),'Viewer');
    results.push({case:'Multi-role chooser issues the selected role',role:'Viewer'});

    const beforeReload=reads();
    await Promise.all([frame.waitForNavigation({waitUntil:'domcontentloaded'}),frame.evaluate(()=>location.reload())]);
    await frame.locator('.cos-overview').waitFor();
    assert.equal(reads(),beforeReload+1);
    results.push({case:'Reloading the iframe authorizes and fetches state again',additionalReads:reads()-beforeReload});

    const beforeDenied=reads();
    const stateStatus=async headers=>page.evaluate(async headers=>(await fetch('/api/dashboard/state',{headers})).status,headers);
    assert.equal(await stateStatus({'x-clm-expected-user':'someone-else'}),403);
    assert.equal(await stateStatus({'x-clm-active-role':'Admin'}),403);
    fixture.roles=['Admin'];
    assert.equal(await stateStatus({}),403);
    fixture.status='locked';
    assert.equal(await stateStatus({}),403);
    assert.equal(reads(),beforeDenied);
    results.push({case:'Wrong actor, wrong role, revoked role, locked account',statuses:[403,403,403,403],additionalReads:0});
    return results;
  } finally { await context.close(); }
}
let fixture;
try {
  fixture=await startFixture(browser,pathToFileURL(resolve(sourceDir)+'/'));
  if (repetitions==='security') {
    const results=await checkAuthenticatedFlow(fixture);
    await mkdir(dirname(resolve(output)),{recursive:true});
    await writeFile(output,JSON.stringify({chrome:browser.version(),results},null,2));
    console.log(results);
  } else {
    const conditions = {chrome:browser.version(),rawBytes:fixture.rawBytes,gzipBytes:fixture.gzipBytes,fixtureOrigin,
      fixtureEvents:3015,stateSha256:fixture.sha256,decode:fixture.decode,cpuThrottle:2,normal:{latency:25,download:2500000},slow4g:{latency:150,download:200000},
      fixtureRpcMs:45,fixtureStorageMs:70,slowBackend:{rpc:180,storage:600},repetitions:Number(repetitions)};
    conditions.shellTransport = process.env.CLM_SHELL_TRANSPORT || 'packed';
    for (const [width,height] of [[1366,768],[1440,900],[1920,1080],[390,844]]) {
      if (process.env.CLM_PERF_SCENARIO && width !== 1440) continue;
      const types = width===1440 ? ['cold-session','fresh-login','slow-4g','slow-backend'] : ['cold-session'];
      for (const type of types) {
        if (process.env.CLM_PERF_SCENARIO && type !== process.env.CLM_PERF_SCENARIO) continue;
        fixture.delay=type==='slow-backend'?180:45; fixture.storageDelay=type==='slow-backend'?600:70;
        for(let i=0;i<Number(repetitions);i++) {
          const context=await browser.newContext({viewport:{width,height}});
          try {
            await context.addInitScript(instrument,{origin,signed:type!=='fresh-login',session});
            const page = await context.newPage();
            if (process.env.CLM_PERF_SCENARIO) await page.route('**/api/dashboard/shell?**', route => {
              const url = new URL(route.request().url());
              if (process.env.CLM_SHELL_TRANSPORT === 'raw') url.searchParams.delete('packed');
              return route.continue({url:url.href});
            });
            await run(page,type,width+'×'+height,fixture);
            if(type==='cold-session') await run(page,'warm-reload',width+'×'+height,fixture);
          } finally { await context.close(); }
        }
        await mkdir(dirname(resolve(output)),{recursive:true});
        await writeFile(output,JSON.stringify({conditions,samples,budgets:budgets()},null,2));
        console.log(width,type,samples.length);
      }
    }
    const misses=budgets().filter(b=>!b.passed);
    if (misses.length) {
      console.warn('Dashboard lab budgets exceeded',misses);
      if (process.env.CLM_ENFORCE_PERF_BUDGET==='1') process.exitCode=1;
    }
  }
} finally { await browser.close(); await fixture?.close(); }
