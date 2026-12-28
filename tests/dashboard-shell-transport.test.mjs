import test from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { packDashboardShell } from '../lib/dashboardShellTransport.ts';

test('packed shell preserves Unicode, inline scripts and per-user bootstrap losslessly', async () => {
  const source = '<!doctype html><html lang="vi"><script>window.profile={name:"Tiếng Việt",id:"user-A"};</script></html>';
  const packed = await packDashboardShell(source);
  const payload = packed.match(/atob\('([A-Za-z0-9+/=]+)'\)/)[1];
  assert.equal(gunzipSync(Buffer.from(payload, 'base64')).toString(), source);
  assert.doesNotThrow(() => new Function(packed.match(/<script>([\s\S]*?)<\/script>/)[1]));
  const other = await packDashboardShell(source.replace('user-A', 'user-B'));
  assert.notEqual(other, packed);
});
