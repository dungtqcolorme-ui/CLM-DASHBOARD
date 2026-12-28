import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { session, startFixture } from './dashboard-performance-fixture.mjs';

const origin = process.argv[2];
assert.equal(new URL(origin).hostname, '127.0.0.1');
const { chromium } = createRequire(process.env.CLM_QA_RUNTIME || import.meta.url)('playwright');
const browser = await chromium.launch({channel:'chrome',headless:true});
let fixture;
try {
  fixture = await startFixture(browser, pathToFileURL(resolve('.') + '/'));
  for (const mode of ['packed', 'unsupported', 'corrupted']) {
    fixture.calls.length = 0;
    const context = await browser.newContext();
    try {
      await context.route(/^https:\/\//, route => route.abort());
      await context.addInitScript(({origin,session,mode}) => {
        if (location.origin === origin && top === window) localStorage.setItem('sb-127-auth-token', JSON.stringify(session));
        if (mode === 'unsupported' && top !== window) window.DecompressionStream = undefined;
      }, {origin,session,mode});
      const page = await context.newPage();
      const errors = [], requests = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('request', request => {
        if (new URL(request.url()).pathname === '/api/dashboard/shell') requests.push(request.url());
      });
      if (mode === 'corrupted') await page.route('**/api/dashboard/shell?**', async route => {
        if (!new URL(route.request().url()).searchParams.has('packed')) return route.continue();
        const response = await route.fetch();
        const body = (await response.text()).replace(/atob\('[A-Za-z0-9+/=]+'\)/, "atob('AAAA')");
        await route.fulfill({response,body});
      });
      await page.goto(origin);
      await page.locator('.private-dashboard-frame.is-ready').waitFor({timeout:30000});
      const frame = page.frames().find(frame => frame.url().includes('/api/dashboard/shell'));
      await frame.locator('.cos-overview').waitFor();
      assert.deepEqual(errors, []);
      assert.equal(requests.length, mode === 'packed' ? 1 : 2);
      assert.equal(new URL(requests.at(-1)).searchParams.has('packed'), mode === 'packed');
      assert.equal(fixture.calls.filter(call => call.path === '/storage/v1/object/clm-dashboard-state/main.json.gz').length, 1);
      console.log(`${mode}: dashboard ready, no JS errors, one state download`);
    } finally { await context.close(); }
  }
} finally { await browser.close(); await fixture?.close(); }
