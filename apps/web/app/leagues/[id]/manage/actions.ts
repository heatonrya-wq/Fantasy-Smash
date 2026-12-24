'use server';
import { revalidatePath } from 'next/cache';
import { ownerPath, send } from '../../../../lib/api';

// An owner's changes. The API decides who may make them; these say what went wrong in plain words.
export interface As { owner: string; stepIn: boolean }
export interface Done { ok?: boolean; error?: string }
const SAID: Record<string, string> = {
  no_points: 'A fighter’s traits cost more points than it has.', same_trait_twice: 'A fighter can’t have the same extra trait twice.', nothing_to_catch: 'No teammate can catch anything from your contagious fighter.', traits_clash: 'Two traits of a fighter can’t go together.', no_attack_left: 'A fighter needs at least one way to attack.', cant_hurt: 'A negative trait can’t hurt its fighter this week.', too_many_traits: 'A fighter has too many extra traits.', too_many_items: 'Too many of a fighter’s traits bring an item.', bad_trait: 'That trait isn’t in this season.', bad_payment: 'A fighter can’t give up that much.', needs_a_main: 'Extra traits need a main trait.', used_twice: 'Something is used twice. Each fighter, item and main trait can only be in one place.',
  changed_since: 'This was changed somewhere else. Reload the page to see it.', week_locked: 'This week has locked.', match_locked: 'This match has locked.', fighters_locked: 'Fighters are locked for the rest of the season.',
  changed_hands: 'Something in it has changed hands.', uneven_trade: 'Trade the same number of fighters both ways.', empty_trade: 'Choose something to trade.', not_shown_yet: 'A new trait can be traded after its first match locks.', not_on_roster: 'Something in it has changed owners. Reload the page.',
  out_of_playoffs: 'An owner with no team left in the playoffs can’t trade or claim.', too_many_swaps: 'That is more swaps between your teams than a week allows.', needs_a_home: 'A team keeps at least two home stages.',
  bad_until: 'Choose a time that hasn’t passed.', not_a_free_agent: 'Somebody owns that now. Reload the page.', drop_not_on_roster: 'You no longer own what you would give up. Reload the page.', claim_same_kind: 'Give up something of the same kind.',
  not_pending: 'This offer is already settled.', rosters_closed: 'Trades and claims are closed.', bad_name: 'Names use 1 to 40 characters.', too_many_keys: 'You can have 5 keys. Revoke one first.', not_your_team: 'This isn’t your team.',
};
async function change(...args: Parameters<typeof send>): Promise<Done> {
  const { error, code } = await send(...args);
  revalidatePath('/', 'layout'); // the match page has the choices too
  return error ? { error: SAID[code ?? ''] ?? error } : { ok: true };
}
const id = encodeURIComponent;

export const saveWeek = async (as: As, week: object) => change('PUT', ownerPath(as, 'week'), week);
export const offerTrade = async (as: As, offer: { to: string; gives: string[]; gets: string[]; until: string | null }) => change('POST', ownerPath(as, 'trades'), offer);
export const answerTrade = async (as: As, trade: string, answer: 'accept' | 'reject' | 'cancel') => change('POST', ownerPath(as, `trades/${id(trade)}/${answer}`), {});
export const saveClaims = async (as: As, claims: Array<{ get: string; drop: string }>) => change('PUT', ownerPath(as, 'claims'), { claims });
export const revokeKey = async (as: As, key: string) => change('DELETE', ownerPath(as, `keys/${id(key)}`));
/** The key comes back once, for its owner to copy. It is never saved or logged here. */
export async function makeKey(as: As, name: string): Promise<Done & { key?: string }> {
  const { data, error, code } = await send<{ key: string }>('POST', ownerPath(as, 'keys'), { name });
  revalidatePath('/leagues', 'layout');
  return data ? { ok: true, key: data.key } : { error: SAID[code ?? ''] ?? error };
}
