import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { openMarketingFixture } from './marketing-browser-fixture.mjs';

const base = process.argv[2] || 'http://127.0.0.1:3572';
const fixture = await openMarketingFixture({base});
try {
  const {ctx,page,top} = await fixture.context(fixture.actors[0]);
  let fail = false;
  const requests = [];
  await ctx.route('**/api/marketing/meta/published-posts*', async route => {
    requests.push(route.request().url());
    const next = new URL(route.request().url()).searchParams.has('after');
    await route.fulfill(fail ? {status:502,json:{error:'Meta từ chối xác thực Page (HTTP 400, mã 190).'}} : {json:{
      page:{status:'verified',page_id:'103245086061688',page_name:'Color ME Partnership'},
      posts:[{id:next?'103245086061688_2':'103245086061688_1',excerpt:next?'Bài thứ hai':'Bài đầu tiên',created_at:'2026-12-07T02:11:57.000Z'}],
      next:next?null:'fixture-cursor',
    }});
  });
  await top.goto(base+'/marketing');
  await page.getByText('Đã kết nối đọc bài Meta',{exact:true}).waitFor();
  assert.equal(requests.length,1);
  await page.getByRole('button',{name:'Kiểm tra trạng thái',exact:true}).click();
  await page.getByText('Chưa đủ cấu hình để kiểm tra quyền đăng bài.',{exact:true}).waitFor();
  await page.getByText(/Đăng bài lên Meta · Chưa bật/).waitFor();
  assert.equal(requests.length,1);
  assert.equal(await page.getByText('Chưa kết nối Meta',{exact:true}).count(),0);
  await page.getByText('Bài đã đăng trên Meta (1)',{exact:true}).click();
  await page.getByText('Bài đầu tiên',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Trang bài kế tiếp',exact:true}).click();
  await page.getByText('Bài thứ hai',{exact:true}).waitFor();
  assert.match(requests.at(-1),/after=fixture-cursor/);
  fail = true;
  await page.getByRole('button',{name:'Kiểm tra và xem bài Meta',exact:true}).click();
  await page.getByText('Không thể kết nối đọc bài Meta',{exact:true}).waitFor();
  assert.equal(await page.getByText('Bài thứ hai',{exact:true}).count(),0);
  fail = false;
  await page.getByRole('button',{name:'Kiểm tra và xem bài Meta',exact:true}).click();
  await page.getByText('Đã kết nối đọc bài Meta',{exact:true}).waitFor();
  await mkdir('tmp/meta-connection',{recursive:true});
  for (const width of [1440,390]) {
    await top.setViewportSize({width,height:900});
    await page.getByRole('region',{name:'Kết nối Meta',exact:true}).scrollIntoViewIfNeeded();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await top.screenshot({path:`tmp/meta-connection/overview-${width}.png`,fullPage:true});
  }
  await ctx.close();
  const viewer = await fixture.context(fixture.actors[3]);
  let viewerReads = 0;
  await viewer.ctx.route('**/api/marketing/meta/published-posts*', route => {viewerReads++;return route.abort();});
  await viewer.top.goto(base+'/marketing');
  await viewer.page.getByRole('heading',{name:'Marketing Overview',exact:true}).waitFor();
  assert.equal(await viewer.page.getByRole('button',{name:'Kiểm tra và xem bài Meta',exact:true}).count(),0);
  assert.equal(viewerReads,0);
  assert.deepEqual(fixture.report.errors,[]);
  await viewer.ctx.close();
  console.log('PASS: automatic read, Page identity, pagination, error clears stale data, retry, 1440/390 layouts, Viewer isolation, no JS errors');
} finally { await fixture.close(); }
