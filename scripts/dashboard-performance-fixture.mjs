// Local HTTP boundary for the browser benchmark. Only synthetic identities and rows.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { setTimeout as delay } from 'node:timers/promises';
import { workspacesFixture } from '../tests/fixtures/workspaces.mjs';

const epoch = () => Math.floor(Date.now() / 1000);
const user = { id: 'qa', email: 'qa@example.test', aud: 'authenticated', role: 'authenticated',
  created_at: '2026-01-01T00:00:00Z', app_metadata: { provider: 'email' }, user_metadata: {} };
const profile = { id: user.id, email: user.email, full_name: 'Nhóm sáng tạo', status: 'active',
  created_at: user.created_at, updated_at: user.created_at, avatar_path: '' };
const token = ['{"alg":"HS256","typ":"JWT"}', JSON.stringify({ sub: user.id, role: 'authenticated', exp: epoch()+7200 })]
  .map(part => Buffer.from(part).toString('base64url')).concat('fixture-signature').join('.');
export const session = { access_token: token, refresh_token: 'fixture-refresh', expires_at: epoch()+7200,
  expires_in: 7200, token_type: 'bearer', user };
export const fixtureOrigin = 'http://127.0.0.1:3574';

export async function startFixture(browser, sourceRoot) {
  const source = await readFile(new URL('dashboard/clm-dashboard-private-34.html', sourceRoot), 'utf8');
  const fixture = { delay: 45, storageDelay: 70, calls: [], roles: ['Admin'], status: 'active' };
  let compressed;
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, fixtureOrigin).pathname;
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    const send = (body, type='application/json', code=200) => {
      res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      res.end(type.includes('json') ? JSON.stringify(body) : body);
    };
    if (req.method === 'OPTIONS') return send({});
    if (path === '/fixture') return send(source.replace(/\nclmBoot\(\);\s*\n/, '\n'), 'text/html');
    const isStorage = path.startsWith('/storage/v1/object/');
    const call = { path, start: performance.now() };
    fixture.calls.push(call);
    await delay(isStorage ? fixture.storageDelay : fixture.delay);
    call.end = performance.now();
    if (path === '/auth/v1/token') return send(session);
    if (path === '/auth/v1/user') return req.headers.authorization === 'Bearer '+token ? send(user) : send({}, 'application/json', 401);
    if (path === '/auth/v1/logout') return send({});
    if (path === '/rest/v1/profiles') return send(req.headers.accept?.includes('object') ? {...profile,status:fixture.status} : [{...profile,status:fixture.status}]);
    if (path === '/rest/v1/user_roles') return send(fixture.roles.map(role => ({role})));
    if (path === '/rest/v1/rpc/record_profile_app_load') {
      if (fixture.failVisit) return send({message:'Không thể tạo phiên dashboard.'}, 'application/json', 503);
      return send(new Date().toISOString());
    }
    if (isStorage && path.endsWith('/main.json.gz') && compressed) return send(compressed, 'application/gzip');
    if (path.startsWith('/rest/v1/')) return send([]);
    return send({}, 'application/json', 404);
  });
  await new Promise((resolve,reject) => server.once('error', reject).listen(3574,'127.0.0.1',resolve));
  try {
    const generation = await browser.newPage();
    await generation.route('**/*', route => new URL(route.request().url()).origin === fixtureOrigin ? route.continue() : route.abort());
    await generation.goto(fixtureOrigin+'/fixture');
    await generation.evaluate(workspacesFixture);
    const json = await generation.evaluate(() => {
      const examples = DB.events;
      DB.events = Array.from({length: 3015}, (_, i) => ({ ...structuredClone(examples[i % examples.length]),
        ma: 'QA-'+i, pr: 'qa', ten: 'Sự kiện kiểm thử '+i, schoolId: 'qa-school-'+i%14,
        status: i<421 ? 'Hoàn thành' : i<432 ? 'Đang xử lý' : 'Từ chối' }));
      return JSON.stringify(DB);
    });
    compressed = gzipSync(json); fixture.rawBytes = Buffer.byteLength(json); fixture.gzipBytes = compressed.length;
    fixture.sha256 = createHash('sha256').update(json).digest('hex');
    const cdp = await generation.context().newCDPSession(generation);
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:2});
    const decode = await generation.evaluate(async encoded => {
      const bytes = new Uint8Array(encoded), observations = [];
      for (let i=0;i<11;i++) {
        const start=performance.now();
        const text=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
        const decoded=performance.now();
        const parsed=JSON.parse(text), end=performance.now();
        if (parsed.events.length !== 3015) throw new Error('Invalid fixture');
        if (i) observations.push({browserGunzipAndTextMs:decoded-start,browserJsonParseMs:end-decoded});
      }
      return observations;
    },Array.from(compressed));
    fixture.decode=decode.map(entry => {
      const start=performance.now();
      gunzipSync(compressed).toString('utf8');
      return {...entry,serverGunzipAndTextMs:performance.now()-start};
    });
    await generation.close();
    return Object.assign(fixture, { close: () => new Promise(resolve => server.close(resolve)) });
  } catch (error) { server.close(); throw error; }
}
