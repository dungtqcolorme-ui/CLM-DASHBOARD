import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync, gunzipSync } from 'node:zlib';
import { routeLoader, databaseFixture } from './helpers/load-route.mjs';

const request = (encoding, extra = {}) => new Request('http://localhost/api/dashboard/state', {
  headers: {'X-CLM-State-Accept': encoding, ...extra},
});
const data = JSON.stringify({events:[{ma:'fixture-01',giaTri:0}],notes:['Tiếng Việt']});
const gz = gzipSync(data);
function fixtureState(legacy = false) {
  const downloads = [];
  const store = {download: async name => {
    downloads.push(name);
    return legacy && name === 'main.json.gz' ? {error: new Error('missing')} :
      {data:new Blob([legacy ? data : gz])};
  }};
  const identity = {activeRole:'Viewer', profile:{id:'fixture'}, client:{storage:{from:()=>store}}};
  const load = routeLoader({'@/lib/dashboardSession':{getDashboardSessionIdentity:async()=>identity}});
  return { get:load('app/api/dashboard/state/route.ts').GET, downloads };
}
test('authenticated compressed and identity representations match the same atomic JSON',async () => {
  for (const [encoding, compressed] of [['gzip',true],['identity',false],['',false]]) {
    const {get,downloads} = fixtureState();
    const response = await get(request(encoding));
    assert.equal(response.status,200);
    assert.match(response.headers.get('cache-control'),/private, no-store/);
    assert.equal(response.headers.get('vary'),'X-CLM-State-Accept');
    assert.equal(response.headers.get('x-clm-state-format'),compressed?'gzip':'json');
    const body = Buffer.from(await response.arrayBuffer());
    if (compressed) assert.deepEqual(body,gz);
    assert.equal((compressed?gunzipSync(body):body).toString(),data);
    assert.deepEqual(downloads,['main.json.gz']);
  }
});
test('legacy JSON object remains readable and private when the gzip object is missing',async () => {
  const {get,downloads} = fixtureState(true);
  const response = await get(request('gzip'));
  assert.equal(await response.text(),data);
  assert.equal(response.headers.get('content-encoding'),null);
  assert.deepEqual(downloads,['main.json.gz','main.json']);
});
test('mismatched tab scope denies state before any download',async () => {
  for (const scope of [{'x-clm-expected-user':'different'}, {'x-clm-active-role':'Admin'}]) {
    const {get,downloads}=fixtureState();
    assert.equal((await get(request('gzip',scope))).status,403);
    assert.equal(downloads.length,0);
  }
});
test('bootstrap discovers roles before setting credentials and revalidates explicit choices',async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL='http://localhost:9999';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY='fixture';
  const db=databaseFixture();
  db.roles.push({user_id:'viewer',role:'PR Representative'});
  const load=routeLoader({'@/lib/supabaseAdmin':{getSupabaseAdmin:()=>db.admin},'@supabase/supabase-js':{createClient:()=>db.admin}});
  const {POST}=load('app/api/dashboard/session/route.ts');
  const discover=(headers={}) => POST(new Request('http://localhost/api/dashboard/session',{
    method:'POST',headers:{'x-clm-bootstrap':'1',authorization:'Bearer viewer',...headers},
  }));
  for (const headers of [{}, {'x-clm-active-role':'Admin'}]) {
    const response=await discover(headers),body=await response.json();
    assert.equal(body.activeRole,null); assert.equal(body.profile.id,'viewer'); assert.equal(db.writes,0);
    assert.ok(response.cookies.getAll().every(c=>c.value===''));
  }
  const response=await discover({'x-clm-active-role':'Viewer'}),body=await response.json();
  assert.equal(body.activeRole,'Viewer'); assert.equal(body.profile.id,'viewer');
  assert.equal(response.cookies.get('clm-dashboard-role').value,'Viewer'); assert.equal(db.writes,1);
  db.profiles.find(p=>p.id==='viewer').status='locked';
  assert.equal((await discover({'x-clm-active-role':'Viewer'})).status,403);
});
test('authenticated shell rejects another tab actor and revoked cookie role before reading the shell',async () => {
  const load = routeLoader({'@/lib/dashboardSession':{getDashboardSessionIdentity:async()=>({activeRole:'Viewer',profile:{id:'fixture'}})}});
  const shell=load('app/api/dashboard/shell/route.ts');
  for(const scope of ['user=other','role=Admin','packed=1&user=other','packed=1&role=Admin']) {
    const response=await shell.GET(new Request('http://localhost/api/dashboard/shell?'+scope));
    assert.equal(response.status,403);
    assert.match(response.headers.get('cache-control'),/no-store/);
  }
  process.env.NEXT_PUBLIC_SUPABASE_URL='http://localhost:9999';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY='fixture';
  const db=databaseFixture();
  const cookie={'clm-dashboard-access':'viewer','clm-dashboard-role':'PR Representative'};
  const auth=routeLoader({'@supabase/supabase-js':{createClient:()=>db.admin},'next/headers':{cookies:async()=>({get:name=>({value:cookie[name]})})}})('lib/dashboardSession.ts');
  await assert.rejects(auth.getDashboardSessionIdentity(), {status:403});
});

test('packed shell remains private and decodes to the exact authenticated HTML', async () => {
  const identity = {activeRole:'Viewer',profile:{id:'fixture',fullName:'Người xem',email:'qa@example.test',roles:['Viewer'],status:'active'}};
  const load = routeLoader({'@/lib/dashboardSession':{getDashboardSessionIdentity:async()=>identity}});
  const {GET} = load('app/api/dashboard/shell/route.ts');
  const raw = await GET(new Request('http://localhost/api/dashboard/shell?user=fixture&role=Viewer'));
  const packed = await GET(new Request('http://localhost/api/dashboard/shell?user=fixture&role=Viewer&packed=1'));
  assert.equal(packed.status,200);
  assert.match(packed.headers.get('cache-control'),/private, no-store/);
  const body = await packed.text();
  const payload = body.match(/atob\('([A-Za-z0-9+/=]+)'\)/)[1];
  const html = await raw.text();
  assert.equal(gunzipSync(Buffer.from(payload,'base64')).toString(),html);
  assert.ok(Buffer.byteLength(body) < Buffer.byteLength(html) * .4);
});
