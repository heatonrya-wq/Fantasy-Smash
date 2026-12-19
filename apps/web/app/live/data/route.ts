import { getLive } from '../../../lib/api';

/** The scoreboard asks for this every few seconds. */
export async function GET() {
  try {
    return Response.json(await getLive());
  } catch {
    return Response.json({ error: 'unavailable' }, { status: 503 });
  }
}
