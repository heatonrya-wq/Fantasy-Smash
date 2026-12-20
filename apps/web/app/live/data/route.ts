import { API_ADDRESS, getLive } from '../../../lib/api';

/** The scoreboard asks for this every few seconds. */
export async function GET(request: Request) {
  try {
    const ticket = request.headers.get('x-show-ticket');
    if (ticket !== null) {
      const r = await fetch(API_ADDRESS + '/v1/rehearsal', { headers: { 'x-show-ticket': ticket }, cache: 'no-store' });
      return Response.json(r.ok ? await r.json() : { state:'none', video:null }, { headers:{ 'cache-control':'private, no-store' } });
    }
    return Response.json(await getLive());
  } catch {
    return Response.json({ error: 'unavailable' }, { status: 503 });
  }
}
