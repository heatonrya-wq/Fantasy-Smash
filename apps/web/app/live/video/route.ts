import { getVideo } from '../../../lib/api';

/** The video's ID, for people in a league. Asked for by the live page when there is a video. */
export async function GET() {
  try {
    return Response.json(await getVideo(), { headers: { 'cache-control': 'private, no-store' } });
  } catch {
    return Response.json({ error: 'unavailable' }, { status: 503 });
  }
}
