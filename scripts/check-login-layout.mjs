import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const [phase,base] = process.argv.slice(2);
assert.match(base,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
assert.ok(['before','after'].includes(phase));
const root = resolve('docs/performance/evidence/login',phase);
await mkdir(root,{recursive:true});
const {chromium} = createRequire(process.env.CLM_QA_RUNTIME||'/Users/chandung/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/package.json')('playwright');
const axe = process.env.CLM_AXE_PATH || '/private/tmp/clm-marketing-db-runtime/node_modules/axe-core/axe.min.js';
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
  const page=await browser.newPage({reducedMotion:'reduce'});
  await page.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
  await page.goto(base);
  const button=page.getByRole('button',{name:'Đăng nhập',exact:true});
  await button.waitFor();
  await page.addScriptTag({path:axe});
  const results=[];
  for(const [width,height] of [[320,600],[360,700],[375,768],[390,844],[430,900],[768,1024],[820,1180],[1024,600],[1280,700],[1366,768],[1440,900],[1536,900],[1920,1080],[2560,1080],[844,390]]){
    await page.setViewportSize({width,height});
    await page.evaluate(()=>window.scrollTo(0,0));
    const geometry=await page.evaluate(()=>({pageWidth:document.documentElement.scrollWidth,pageHeight:document.documentElement.scrollHeight,submitBottom:Math.round(document.querySelector('.submit-btn').getBoundingClientRect().bottom)}));
    const row={width,height,...geometry};
    if([390,768,1280,1366,1440,1920].includes(width)){
      row.image=width+'x'+height+'.png';
      await page.screenshot({path:resolve(root,row.image),animations:'disabled'});
    }
    if([390,1440].includes(width)){
      const audit=await page.evaluate(()=>window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}}));
      row.violations=audit.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target)}));
    }
    results.push(row);
  }
  await page.locator('#email').focus();
  await page.keyboard.press('Tab');
  assert.equal(await page.locator('#password').evaluate(e=>e===document.activeElement),true);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#password').getAttribute('type'),'text');
  await writeFile(resolve(root,'results.json'),JSON.stringify(results,null,2)+'\n');
  if(phase==='after'){
    assert.ok(results.every(r=>r.pageWidth<=r.width));
    assert.ok(results.every(r=>!r.violations?.length));
  }
}finally{await browser.close();}
