// The AI owners follow a live draft and say something about it. The draft itself never waits: this looks at what has happened since last time.

import { createHash } from 'node:crypto';
import type pg from 'pg';
import { many, maybe, tx } from '../db.js';
import { characterOf } from '../domain/aiCharacters.js';
import type { Occasion } from '../domain/aiLines.js';
import { CREWS, TASTES, type Why } from '../domain/draftTaste.js';
import { inTrouble, toneOf } from '../domain/regard.js';
import { heard, namedIn } from './aiTalk.js';
import { speak, type Moment } from './aiVoice.js';
import type { Caller } from './claudeCall.js';
import { setting } from './settings.js';

/** A chance that is always the same for the same thing. */
const chance = (...of: unknown[]) => createHash('sha256').update(of.join('|')).digest().readUInt32BE(0) / 2 ** 32;
/** A line about a pick is dropped when the draft is this many picks further. */
const STALE = 4;

const reason = (w: Why | null, name: (slug: string) => string): string | null => !w ? null : ({
  love: 'one of your favourites', best: 'the best one left, in your opinion', whim: 'you just felt like it', crew: `goes with your ${name(w.because ?? '')}`,
  snatch: `goes with the ${name(w.because ?? '')} somebody else just took, and they will want this one`, spite: `belongs with the ${name(w.because ?? '')} that was taken from you, and now they can’t have this one`,
})[w.kind];

export async function tickDraftTalk(pool: pg.Pool, now: Date, call: Caller | null, log: (m: string) => void = () => {}, only: string | null = null) {
  const drafts = await many(pool, `select d.league_id, s.test_now from drafts d join leagues l on l.id = d.league_id and l.manager join seasons s on s.id = l.season_id where s.paused_at is null and (case when $1::uuid is null then s.test_now is null or d.real_time else s.id = $1::uuid end)
    and (d.status = 'live' or d.completed_at > coalesce(s.test_now, $2::timestamptz) - interval '2 minutes') and (exists (select 1 from draft_picks p where p.league_id = d.league_id and p.fighter_id is not null and p.pick_number > d.talked_pick)
      or d.status = 'live' and exists (select 1 from league_messages m where m.league_id = d.league_id and m.kind = 'chat' and m.ai_line_id is null and m.created_at > d.talked_at))`, [only, now]);
  await Promise.all(drafts.map(d => follow(pool, d.league_id, d.test_now ?? now, call).catch(e => log(`draft talk in league ${d.league_id}: ${e.message}`))));
}

async function follow(pool: pg.Pool, leagueId: string, now: Date, call: Caller | null) {
  const began = Date.now();
  // Whoever moves the marks on has these events for itself, so two servers never both talk about them.
  const news = await tx(pool, async c => {
    const d = await maybe(c, `select d.*, d.talked_at::text heard_to, s.config from drafts d join leagues l on l.id = d.league_id join seasons s on s.id = l.season_id where d.league_id = $1 for update of d skip locked`, [leagueId]);
    if (!d) return null;
    const picks = await many(c, `select p.id, p.pick_number n, p.autopicked, p.fantasy_team_id owner, t.name, t.computer, f.level, ch.slug, coalesce(f.nickname, ch.name) fighter, r.why from draft_picks p join fantasy_teams t on t.id = p.fantasy_team_id
      join fighters f on f.id = p.fighter_id join characters ch on ch.id = f.character_id left join ai_pick_reasons r on r.pick_id = p.id where p.league_id = $1 order by p.pick_number`, [leagueId]);
    // Once the draft is over, the league's chat answers for itself (answerNamed).
    const messages = d.status !== 'live' ? [] : await many(c, `select m.id, m.body, m.created_at, m.created_at::text stamp, t.id by_id, t.name from league_messages m join fantasy_teams t on t.league_id = m.league_id and t.user_id = m.user_id where m.league_id = $1 and m.kind = 'chat' and m.ai_line_id is null and m.created_at > $2::timestamptz order by m.created_at, m.id`, [leagueId, d.heard_to]);
    // The time is written and read as the database has it: a Date would lose its last digits and find the same message again at every pick.
    await c.query(`update drafts set talked_pick = $2, talked_at = coalesce($3::timestamptz, talked_at) where league_id = $1`, [leagueId, picks.at(-1)?.n ?? 0, messages.at(-1)?.stamp ?? null]);
    return { d, picks, messages };
  });
  if (!news || setting(news.d.config, 'aiTalk.draft') !== true) return;
  const { d, picks, messages } = news, ais = (await many(pool, `select a.fantasy_team_id id, a.character, t.name from ai_owners a join fantasy_teams t on t.id = a.fantasy_team_id where a.league_id = $1 and a.kind = 'computer' and not a.silenced order by t.seat`, [leagueId])) as Array<{ id: string; character: string; name: string }>;
  if (!ais.length) return;
  const at = picks.at(-1)?.n ?? 0, name = (slug: string) => picks.find(p => p.slug === slug)?.fighter ?? slug;
  const say = (m: Omit<Moment, 'place'>) => speak(pool, { ...m, place: 'draft' }, call, () => new Date(+now + Date.now() - began)); // Claude takes a few seconds, and a line counts from when it is there

  // What people wrote comes first. Everything said to a character is remembered; the newest three messages can get an answer.
  for (const [i, m] of messages.entries()) {
    const named = (await namedIn(pool, leagueId, m.body)).filter(a => ais.some(x => x.id === a.id)), tone = toneOf(m.body);
    // An insult or a thank you without a name is for whoever spoke last.
    const before = named.length || tone === 'plain' ? null : (await maybe(pool, `select x.fantasy_team_id id from league_messages m join ai_lines x on x.id = m.ai_line_id where m.league_id = $1 and m.created_at < $2::timestamptz order by m.created_at desc limit 1`, [leagueId, m.stamp]))?.id;
    const to = [...named.map(a => a.id), ...(before && ais.some(a => a.id === before) ? [before] : [])];
    await heard(pool, m.id, m.by_id, to, tone, at || null, now);
    if (messages.length - i > 3) continue;
    const trouble = inTrouble(m.body), answer = to.length ? to.slice(0, 2) : trouble || chance(m.id) < 0.35 ? [ais[Math.floor(chance(m.id, 'who') * ais.length)]!.id] : [];
    if (trouble && !call) continue;
    for (const ownerId of trouble ? answer.slice(0, 1) : answer) await say({ ownerId, occasion: tone === 'rude' ? 'insulted' : tone === 'nice' ? 'thanked' : tone === 'sorry' ? 'apology' : to.length ? 'named' : 'chatting', happened: `${m.name} wrote in the chat.`, slots: { opponent: m.name }, pick: at, message: { id: m.id, by: m.name, byId: m.by_id, text: m.body } });
  }

  const still = (n: number) => async () => !(await maybe(pool, 'select 1 from drafts where league_id = $1 and current_pick > $2', [leagueId, n + STALE]));
  for (const p of picks.filter(p => p.n > d.talked_pick).slice(-3)) {
    const by = ais.find(a => a.id === p.owner), out = p.autopicked && !p.computer, happened = `Pick ${p.n}: ${p.name} drafted ${p.fighter} (level ${p.level}).${out ? ` ${p.name} ran out of time or lets the site pick, so it was picked for them.` : ''}`;
    const others = ais.filter(a => a.id !== p.owner), loves = (a: { character: string }) => TASTES[a.character]?.loves.includes(p.slug);
    const pair = CREWS.find(c => c.includes(p.slug))?.find(s => s !== p.slug && picks.some(x => x.owner === p.owner && x.slug === s && x.n < p.n));
    const speakers: Array<{ id: string; on: Occasion; happened: string; why?: string | null }> = [];
    if (by && chance(p.id, 'own') < 0.45 + 0.4 * characterOf(by.character)!.talk) speakers.push({ id: by.id, on: p.why?.kind === 'love' ? 'gotFavourite' : 'drafted', happened: `Your own pick. ${happened}`, why: reason(p.why, name) });
    const hurt = others.find(a => loves(a) && chance(p.id, a.id) < 0.75), reef = pair && others.find(a => a.character === 'loyalist'), any = others[Math.floor(chance(p.id, 'who') * others.length)];
    if (hurt) speakers.push({ id: hurt.id, on: 'takenFromMe', happened: `${happened} You wanted ${p.fighter}.` });
    else if (reef && chance(p.id, 'pair') < 0.7) speakers.push({ id: reef.id, on: 'reunited', happened: `${happened} They already had ${name(pair)}, who belongs with ${p.fighter}.` });
    else if (any && chance(p.id, 'any') < (out ? 0.6 : p.computer ? 0.15 : 0.45)) speakers.push({ id: any.id, on: out ? 'pickedForThem' : 'sawPick', happened });
    for (const s of speakers) await say({ ownerId: s.id, occasion: s.on, happened: s.happened, why: s.why, slots: { opponent: p.name, thing: p.fighter }, pick: p.n, still: still(p.n) });
  }
}
