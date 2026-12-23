import { getFantasyTeam, getFighter, getFighterCard, getFighters, getLeague, getStandings, getTeam } from '../../../../lib/api';
import { traitTip } from '../../../../lib/trait-tip';
import { fantasyTip, fighterCardTip, fighterTip, teamTip, TIP_KINDS, type TipKind } from '../../../../lib/tips';

/** What a hover card shows, loaded the first time someone points at a name. Private leagues answer 404 like their pages. */
export async function GET(_: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params;
  if (!TIP_KINDS.includes(kind as TipKind)) return Response.json({ error: 'not_found' }, { status: 404 });
  try {
    let data: unknown;
    if (kind === 'trait') {
      // Only what the Traits page has, by the trait's number: nothing about who owns it or will use it.
      data = traitTip(Number(id));
      if (!data) throw new Error('not_found');
    } else if (kind === 'team') {
      const t = await getTeam(id);
      const [rows, fighters] = await Promise.all([getStandings(t.season_id), getFighters(t.season_id)]);
      data = teamTip(t, rows, fighters);
    } else if (kind === 'fantasy') {
      const t = await getFantasyTeam(id);
      const [league, fighters, rows] = await Promise.all([getLeague(t.league_id), getFighters(t.season_id), getStandings(t.season_id)]);
      data = fantasyTip(t, league, fighters, rows);
    } else {
      const card = await getFighterCard(id);
      if (card) data = fighterCardTip(card);
      else { const f = await getFighter(id); data = fighterTip(f, await getStandings(f.season_id)); } // an older API
    }
    // Private: fantasy teams in private leagues depend on who is asking.
    return Response.json(data, { headers: { 'cache-control': 'private, max-age=60' } });
  } catch {
    return Response.json({ error: 'not_found' }, { status: 404 });
  }
}
