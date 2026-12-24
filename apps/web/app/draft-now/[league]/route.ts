import { unstable_rethrow } from 'next/navigation';
import { getDraftNow } from '../../../lib/api';

/** A live draft as it is now, for the page that has it open (components/draft-live.tsx). One request to the API. */
export async function GET(_: Request, { params }: { params: Promise<{ league: string }> }) {
  const headers = { 'cache-control': 'no-store' };
  try {
    const now = await getDraftNow((await params).league);
    return now ? Response.json(now, { headers }) : Response.json({ error: 'not_found' }, { status: 404, headers });
  } catch (e) {
    unstable_rethrow(e);
    return Response.json({ error: 'no_answer' }, { status: 503, headers });
  }
}
