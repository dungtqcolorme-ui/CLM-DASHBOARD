import { gzip } from 'node:zlib';
import { promisify } from 'node:util';

const compress = promisify(gzip);

// Keep this representation private: it contains the authenticated bootstrap.
// An HTML envelope survives hosts that remove Content-Encoding from handlers.
export async function packDashboardShell(html: string) {
  const payload = (await compress(html)).toString('base64');
  return `<!doctype html><html lang="vi"><meta charset="utf-8"><title>CLM Dashboard</title><body><script>
(async function () {
  function fallback() {
    const url = new URL(location.href);
    url.searchParams.delete('packed');
    location.replace(url.href);
  }
  if (typeof DecompressionStream !== 'function') return fallback();
  try {
    const bytes = Uint8Array.from(atob('${payload}'), character => character.charCodeAt(0));
    const html = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    document.open();
    document.write(html);
    document.close();
  } catch { fallback(); }
})();
</script></body></html>`;
}
