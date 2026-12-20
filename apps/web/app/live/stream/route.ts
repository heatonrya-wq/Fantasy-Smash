import { openLiveStream } from '../../../lib/api';

/** Points and knockouts as they happen, passed straight on from the API. */
export async function GET(request: Request) {
  try {
    const live = await openLiveStream(request.signal);
    if (!live.ok || !live.body) throw new Error();
    return new Response(live.body, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' } });
  } catch {
    return Response.json({ error: 'unavailable' }, { status: 503 });
  }
}
