import { getPicture } from '../../../lib/api';

/** A picture an admin uploaded. Its address never gets another picture, so browsers keep it. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response(null, { status: 404 });
  const r = await getPicture(id);
  if (!r.ok) return new Response(null, { status: r.status === 404 ? 404 : 502 });
  return new Response(r.body, { headers: { 'content-type': r.headers.get('content-type') ?? 'application/octet-stream', 'cache-control': 'public, max-age=31536000, immutable' } });
}
