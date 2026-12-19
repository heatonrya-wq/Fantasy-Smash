// Loopback-only relay for a temporary preview of a seeded staging API.
import { createServer } from 'node:http';

const upstream = new URL(process.env.FS_STAGING_UPSTREAM ?? 'http://127.0.0.1:3301');
if (upstream.protocol !== 'http:' || upstream.hostname !== '127.0.0.1' || upstream.pathname !== '/' ||
    upstream.username || upstream.password || upstream.search || upstream.hash) {
  throw new Error('FS_STAGING_UPSTREAM must be a loopback HTTP origin');
}

const uuid = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const pages = new RegExp(`^/v1/(?:seasons(?:/${uuid}(?:/(?:standings|schedule|bracket|fighters))?)?|(?:cpu-teams|fighters|sets|fantasy-teams)/${uuid}|games/melee/items|leagues(?:/${uuid}(?:/(?:draft|matchups))?)?)$`, 'i');
const matchupPath = new RegExp(`^/v1/leagues/${uuid}/matchups$`, 'i');
const seasonParam = new RegExp(`^${uuid}$`, 'i');

function validQuery(url) {
  if (!url.search) return true;
  const params = [...url.searchParams];
  if (params.length !== 1) return false;
  const [[key, value]] = params;
  if (url.pathname === '/v1/leagues') return key === 'season' && seasonParam.test(value);
  return matchupPath.test(url.pathname) && key === 'week' && /^\d{1,2}$/.test(value);
}

createServer(async (request, response) => {
  if (request.method !== 'GET') {
    response.writeHead(405, { Allow: 'GET' }).end();
    return;
  }
  try {
    const url = new URL(request.url, upstream);
    if (url.origin !== upstream.origin || !pages.test(url.pathname) || !validQuery(url)) {
      response.writeHead(404).end();
      return;
    }
    // Do not forward caller headers, credentials, or upstream redirects.
    const result = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(6000) });
    const body = await result.json();
    response.writeHead(result.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify(body));
  } catch {
    response.writeHead(502).end();
  }
}).listen(Number(process.env.FS_STAGING_PORT ?? 3492), '127.0.0.1', () => {
  console.log('Fantasy Smash staging relay is ready');
});
