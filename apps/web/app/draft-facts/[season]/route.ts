import { getFighterCards, getTeamSheets } from '../../../lib/api';
import { draftFacts } from '../../../lib/draft-facts';

/** The draft room's details for every fighter, loaded once. 404 while the API is older than the website. */
export async function GET(_: Request, { params }: { params: Promise<{ season: string }> }) {
  const { season } = await params;
  const [cards, sheets] = await Promise.all([getFighterCards(season).catch(() => null), getTeamSheets(season).catch(() => null)]);
  return cards ? Response.json(draftFacts(cards, sheets ?? []), { headers: { 'cache-control': 'no-store' } }) : Response.json({ error: 'not_found' }, { status: 404 });
}
