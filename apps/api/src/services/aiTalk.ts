// What AI owners say in offers and league chat (docs/ai-owners.md, step M.11). Computers say written lines, picked without looking at
// their plan. A Claude owner's own words are checked first. Talk must never hold up a match, a trade or a week.

import { createHash, randomInt } from 'node:crypto';
import { HttpError, many, maybe, one, type Db } from '../db.js';
import { CHARACTERS } from '../domain/aiCharacters.js';
import { fill, lineProblem, LONGEST, pickLine, type Hidden, type Occasion, type Slots } from '../domain/aiLines.js';
import { rng } from '../domain/odds.js';
import { inTrouble, toneOf, type Tone } from '../domain/regard.js';
import { nowIs, SPIRITS, traitName } from '../domain/spirits.js';
import { record, type Change, type Editor } from './admin.js';
import { saveSay, sayOf, secretsOf } from './managerWeek.js';
import { setting } from './settings.js';
import { spending } from './claudeCall.js';

export type Place = 'offer' | 'chat' | 'show' | 'draft';
const SWITCH: Record<Place, string> = { offer: 'aiTalk.offers', chat: 'aiTalk.chat', show: 'aiTalk.show', draft: 'aiTalk.draft' };
export const A_DAY = { computer: 1, claude: 5 };
/** How often a computer answers its name, in a real hour: a test season's day can last for weeks. */
export const ANSWERS_AN_HOUR = 20;
/** Days of the league's chat are days in New York, like the season's. */
const DAY = `(%s at time zone 'America/New_York')::date`, dayOf = (sql: string) => DAY.replace('%s', sql);

export const speaker = (db: Db, ownerId: string) => maybe(db, `select a.fantasy_team_id id, a.league_id league, a.kind, a.character, a.silenced, t.name, t.user_id "userId", t.seat, s.id season, s.config from ai_owners a
  join fantasy_teams t on t.id = a.fantasy_team_id join leagues l on l.id = a.league_id join seasons s on s.id = l.season_id where a.fantasy_team_id = $1`, [ownerId]);
export const maySpeak = (a: any, place: Place) => !a.silenced && setting(a.config, SWITCH[place]) === true;

async function keep(db: Db, a: any, place: Place, on: string, body: string, line: string | null, about: { trade?: string; set?: string }, now: Date) {
  const { id } = await one(db, `insert into ai_lines (league_id, fantasy_team_id, place, occasion, trade_id, set_id, line, body, said_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
    [a.league, a.id, place, on, about.trade ?? null, about.set ?? null, line, body, now]);
  if (place === 'chat') await db.query(`insert into league_messages (league_id, user_id, kind, body, created_at, ai_line_id) values ($1,$2,'chat',$3,clock_timestamp(),$4)`, [a.league, a.userId, body, id]);
  return id as string;
}
const saidToday = async (db: Db, ownerId: string, now: Date): Promise<number> => (await one(db, `select count(*)::int n from ai_lines where fantasy_team_id = $1 and place = 'chat' and occasion <> 'named' and ${dayOf('said_at')} = ${dayOf('$2::timestamptz')}`, [ownerId, now])).n;

const answersLately = async (db: Db, ownerId: string): Promise<number> => (await one(db, `select count(*)::int n from ai_lines x join league_messages m on m.ai_line_id = x.id where x.fantasy_team_id = $1 and x.place = 'chat' and x.occasion = 'named' and m.created_at > clock_timestamp() - interval '1 hour'`, [ownerId])).n;

/** A computer says one of its written lines. Nothing that goes wrong here stops what it was said about. */
async function say(db: Db, ownerId: string, place: Place, on: Occasion, slots: Slots, about: { trade?: string; set?: string }, now: Date, again = false) {
  await db.query('savepoint talk');
  try {
    const a = await speaker(db, ownerId);
    if (a?.kind === 'computer' && maySpeak(a, place) && (place !== 'chat' || (on === 'named' ? await answersLately(db, ownerId) < ANSWERS_AN_HOUR : await saidToday(db, ownerId, now) < A_DAY.computer))) {
      const used = (await many(db, 'select line from ai_lines where league_id = $1 and fantasy_team_id = $2 and line is not null order by said_at, id', [a.league, ownerId])).map(l => l.line);
      const l = pickLine(a.character, on, slots, used, rng(randomInt(2 ** 31)), again);
      if (l) await keep(db, a, place, on, l.text, l.id, about, now);
    }
    await db.query('release savepoint talk');
  } catch (e: any) {
    await db.query('rollback to savepoint talk');
    console.error(`AI talk, ${on}: ${e?.message}`);
  }
}

// Offers -----------------------------------------------------------------------------

/** The names of fighters, things and traits by id. */
export async function namesOf(db: Db, ids: string[]): Promise<Map<string, string>> {
  const rows = await many(db, `select f.id::text, coalesce(f.nickname, c.name) name from fighters f join characters c on c.id = f.character_id where f.id::text = any($1)
    union all select id::text, name from items where id::text = any($1) union all select id::text, spirit::text from spirit_copies where id::text = any($1)`, [ids]);
  return new Map(rows.map(r => [r.id, SPIRITS.get(nowIs(Number(r.name)))?.trait ?? r.name]));
}
const ownerName = async (db: Db, id: string): Promise<string> => (await one(db, 'select name from fantasy_teams where id = $1', [id])).name;

/** A computer's line with its own offer, or about what became of it. `{thing}` is what it wants, or what it is asked for. */
export async function sayInTrade(db: Db, t: { id: string; from_id: string; to_id: string; gives: string[]; gets: string[] }, on: 'offering' | 'accepting' | 'refusing' | 'refused' | 'unanswered', now: Date) {
  const by = on === 'accepting' || on === 'refusing' ? t.to_id : t.from_id, other = by === t.from_id ? t.to_id : t.from_id, thing = (on === 'accepting' ? t.gives : t.gets)[0];
  await say(db, by, 'offer', on, { opponent: await ownerName(db, other), ...(thing ? { thing: (await namesOf(db, [thing])).get(thing) } : {}) }, { trade: t.id }, now);
}
/** Offers of a league's computers that ran out without an answer. */
export async function sayUnanswered(db: Db, leagueId: string, now: Date) {
  for (const t of await many(db, `select t.* from manager_trades t join ai_owners a on a.fantasy_team_id = t.from_id and a.kind = 'computer' where t.league_id = $1 and t.status = 'offered' and t.until <= $2
    and not exists (select 1 from ai_lines x where x.trade_id = t.id and x.occasion = 'unanswered')`, [leagueId, now])) await sayInTrade(db, t as any, 'unanswered', now);
}

// A Claude owner's own words --------------------------------------------------------------

export async function hiddenOf(db: Db, a: any, now: Date): Promise<Hidden> {
  const { things, stages, fighters, spirits, paying } = await secretsOf(db, a.id, now), name = await namesOf(db, [...things, ...fighters, ...paying]);
  return { things: [...things.flatMap(x => name.get(x) ?? []), ...spirits.flatMap(x => traitName(x) ?? []), ...(await many(db, 'select name from stages where id = any($1)', [stages])).map(s => s.name)],
    fighters: fighters.flatMap(x => name.get(x) ?? []), paying: paying.flatMap(x => name.get(x) ?? []), teams: (await many(db, 'select name from cpu_teams where season_id = $1 and seat = $2', [a.season, a.seat])).map(t => t.name) };
}
/** The slots for chat: the owner's newest match. */
async function lastMatch(db: Db, a: any): Promise<Slots> {
  const s = await maybe(db, `${MATCHES} and s.season_id = $1 and mine.seat = $2 order by s.completed_at desc limit 1`, [a.season, a.seat]);
  return s ? { opponent: s.opponent, team: s.team, score: s.score, week: s.week } : {};
}
const MATCHES = `select s.id, s.completed_at, w.week_number week, mine.name team, mine.seat, o.id other, o.name opponent, s.winner_team_id = mine.id won,
    case when s.home_team_id = mine.id then s.home_games_won || '–' || s.away_games_won else s.away_games_won || '–' || s.home_games_won end score
  from sets s join season_weeks w on w.id = s.week_id join cpu_teams mine on mine.id in (s.home_team_id, s.away_team_id) join cpu_teams theirs on theirs.id in (s.home_team_id, s.away_team_id) and theirs.id <> mine.id
  join leagues l on l.season_id = s.season_id and l.manager join fantasy_teams o on o.league_id = l.id and o.seat = theirs.seat where s.status = 'complete' and s.kind <> 'exhibition' and mine.seat <> theirs.seat`;

/** Adds a Claude owner's `say` to its offer or answer. Gives back why it was refused: the trade itself stands. */
export async function sayOwn(db: Db, ownerId: string, tradeId: string, text: unknown, now: Date): Promise<string | null> {
  if (text === undefined || text === null) return null;
  const a = await speaker(db, ownerId);
  if (a?.kind !== 'claude' || !maySpeak(a, 'offer')) return 'talk_off';
  const t = await one(db, 'select * from manager_trades where id = $1', [tradeId]), name = await namesOf(db, [...t.gives, ...t.gets]), other = t.from_id === a.id ? t.to_id : t.from_id, wanted = (t.from_id === a.id ? t.gets : t.gives)[0];
  const slots: Slots = { opponent: await ownerName(db, other), ...(wanted ? { thing: name.get(wanted) } : {}) }, wrong = lineProblem(text, 'offer', await hiddenOf(db, a, now), slots, [...name.values()]);
  if (wrong) return wrong;
  await keep(db, a, 'offer', t.from_id === a.id ? 'offering' : t.status === 'accepted' ? 'accepting' : 'refusing', fill((text as string).trim(), slots), null, { trade: t.id }, now);
  return null;
}
export async function sayInChat(db: Db, ownerId: string, text: unknown, now: Date) {
  const a = await speaker(db, ownerId);
  if (a?.kind !== 'claude') throw new HttpError(403, 'claude_owners_only');
  if (!maySpeak(a, 'chat')) throw new HttpError(409, 'talk_off');
  await db.query('select 1 from ai_owners where fantasy_team_id = $1 for update', [a.id]);
  if (await saidToday(db, a.id, now) >= A_DAY.claude) throw new HttpError(409, 'enough_for_today');
  const slots = await lastMatch(db, a), wrong = lineProblem(text, 'chat', await hiddenOf(db, a, now), slots);
  if (wrong) throw new HttpError(400, wrong);
  const body = fill((text as string).trim(), slots);
  return { id: await keep(db, a, 'chat', 'own', body, null, {}, now), text: body };
}
/** The league's chat for a Claude owner: what others wrote, clearly as something they said. */
export const chatFor = async (db: Db, leagueId: string) => (await many(db, `select m.created_at at, coalesce(t.name, u.handle) by, m.body said from league_messages m join users u on u.id = m.user_id left join fantasy_teams t on t.league_id = m.league_id and t.user_id = m.user_id
  where m.league_id = $1 and m.kind = 'chat' order by m.created_at desc, m.id desc limit 30`, [leagueId])).reverse();

// League chat ---------------------------------------------------------------------------

/** After their matches computers may say something, once a day. Whether they do is fixed for each match, so a tick that runs again changes nothing. */
export async function talkAfterMatches(db: Db, leagueId: string, now: Date) {
  for (const m of await many(db, `${MATCHES} and l.id = $1 and ${dayOf('s.completed_at')} = ${dayOf('$2::timestamptz')} and s.completed_at <= $2
      and exists (select 1 from ai_owners a join fantasy_teams t on t.id = a.fantasy_team_id where a.league_id = l.id and a.kind = 'computer' and not a.silenced and t.seat = mine.seat) order by s.completed_at desc`, [leagueId, now])) {
    const a = await one(db, 'select a.fantasy_team_id id, a.character from ai_owners a join fantasy_teams t on t.id = a.fantasy_team_id where a.league_id = $1 and t.seat = $2', [leagueId, m.seat]);
    const chance = createHash('sha256').update(`${m.id}${a.id}`).digest().readUInt32BE(0) / 2 ** 32;
    if (chance >= (CHARACTERS.find(c => c.slug === a.character)?.talk ?? 0)) continue;
    // "Again" is only true when the same thing has happened between them before.
    const { n } = await one(db, `select count(*)::int n from (${MATCHES} and l.id = $1 and mine.seat = $2) x where x.other = $3 and x.won = $4 and x.completed_at < $5`, [leagueId, m.seat, m.other, m.won, m.completed_at]);
    await say(db, a.id, 'chat', m.won ? 'won' : 'lost', { opponent: m.opponent, team: m.team, score: m.score }, { set: m.id }, now, n > 0);
  }
}

/** Computers notice their name in what a person wrote. They don't understand the rest. */
export async function answerNamed(db: Db, leagueId: string, userId: string, messageId: string, text: string, now: Date) {
  // While the draft is on, the AI owners follow its chat themselves (draftTalk.ts).
  const named = await namedIn(db, leagueId, text), by = await maybe(db, 'select id, name from fantasy_teams where league_id = $1 and user_id = $2', [leagueId, userId]);
  if (!by || await maybe(db, `select 1 from drafts where league_id = $1 and status = 'live'`, [leagueId])) return;
  await heard(db, messageId, by.id, named.map(a => a.id), toneOf(text), null, now);
  if (inTrouble(text)) return;
  for (const a of named) if (a.kind === 'computer') await say(db, a.id, 'chat', 'named', { opponent: by.name }, {}, now);
}
/** Keeps how a person spoke to these AI owners. */
export async function heard(db: Db, messageId: string, byId: string, to: string[], tone: Tone, pick: number | null, now: Date) {
  for (const id of to) await db.query(`insert into ai_remarks (message_id, fantasy_team_id, by_id, tone, pick, at) values ($1,$2,$3,$4,$5,$6) on conflict (message_id, fantasy_team_id) do update set tone = excluded.tone`, [messageId, id, byId, tone, pick, now]);
}
/** The AI owners whose name is in a message. */
export async function namedIn(db: Db, leagueId: string, text: string): Promise<Array<{ id: string; name: string; kind: string }>> {
  const words = ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')} `, all = await many(db, `select a.fantasy_team_id id, t.name, a.kind from ai_owners a join fantasy_teams t on t.id = a.fantasy_team_id where a.league_id = $1 order by t.seat`, [leagueId]);
  return all.filter(a => (a.name as string).toLowerCase().split(/[^\p{L}\p{N}]+/u).some(w => w.length > 3 && !TITLES.has(w) && words.includes(` ${w} `)));
}
const TITLES = new Set(['professor', 'captain', 'inspector', 'applause']);

// The show --------------------------------------------------------------------------------

const AHEAD = ['before', 'gameWon', 'gameLost', 'won', 'lost'];
/** Checks and keeps what a Claude owner will say around a match. Gives back the lines that can't be used, and why. */
export async function sayAhead(db: Db, ownerId: string, setId: string, say: any, now: Date, team?: unknown) {
  const a = await speaker(db, ownerId);
  if (a?.kind !== 'claude') throw new HttpError(400, 'claude_owners_only');
  if (say === null) say = {};
  if (typeof say !== 'object' || Array.isArray(say) || Object.keys(say).some(k => !AHEAD.includes(k))) throw new HttpError(400, 'bad_say');
  const m = await one(db, `select w.week_number week, mine.name team, o.name opponent from sets s join season_weeks w on w.id = s.week_id join cpu_teams mine on mine.id in (s.home_team_id, s.away_team_id) and mine.seat = $2 and ($3::text is null or mine.id::text = $3)
    join cpu_teams theirs on theirs.id in (s.home_team_id, s.away_team_id) and theirs.id <> mine.id join fantasy_teams o on o.league_id = $4 and o.seat = theirs.seat where s.id = $1 limit 1`, [setId, a.seat, typeof team === 'string' ? team : null, a.league]).catch(() => { throw new HttpError(400, 'not_your_match'); });
  const hidden = await hiddenOf(db, a, now), good: Record<string, string> = {}, refused: object[] = [];
  for (const [when, text] of Object.entries(say)) {
    if (text === null) continue;
    const why = lineProblem(text, 'show', hidden, { opponent: m.opponent, team: m.team, week: m.week, ...(when === 'before' ? {} : { score: '0–0' }) });
    if (why) refused.push({ match: setId, when, why }); else good[when] = (text as string).trim();
  }
  await saveSay(db, ownerId, setId, good, now, team);
  return refused;
}

export interface Said { side: 'home' | 'away'; by: string; text: string }
/** What the AI owners of a match say on one of the show's screens. Chosen when the screen first appears and then kept. Before a match it waits for the lock. */
export async function showLines(db: Db, setId: string, screen: string, games: number, now: Date): Promise<Said[]> {
  const part = screen === 'pregame' ? 'before' : screen === 'break' ? `game ${games}` : screen === 'postgame' ? 'result' : null;
  if (!part) return [];
  const s = await maybe(db, `select s.*, w.week_number week, se.config, l.id league, h.seat hs, h.name hn, v.seat vs, v.name vn from sets s join seasons se on se.id = s.season_id join leagues l on l.season_id = se.id and l.manager join season_weeks w on w.id = s.week_id
    join cpu_teams h on h.id = s.home_team_id join cpu_teams v on v.id = s.away_team_id where s.id = $1 and s.kind <> 'exhibition'`, [setId]);
  if (!s || s.hs === s.vs || setting(s.config, SWITCH.show) !== true || (part === 'before' && s.status !== 'locked' && s.status !== 'live')) return [];
  const played = await many(db, 'select winner_team_id = $2 home from match_games where set_id = $1 order by game_number limit $3', [setId, s.home_team_id, games]), last = played.at(-1), h = played.filter(g => g.home).length;
  const owners = await many(db, 'select t.id, t.name, t.seat, a.kind, a.character, a.silenced from fantasy_teams t left join ai_owners a on a.fantasy_team_id = t.id where t.league_id = $1 and t.seat = any($2)', [s.league, [s.hs, s.vs]]);
  const kept = async () => many(db, 'select fantasy_team_id by, body, hidden_at from ai_lines where set_id = $1 and part = $2', [setId, part]);
  const have = await kept();
  let added = false;
  for (const home of [true, false]) {
    const a = owners.find(o => o.seat === (home ? s.hs : s.vs)), other = owners.find(o => o.seat === (home ? s.vs : s.hs));
    if (!a?.kind || !other || a.silenced || have.some(l => l.by === a.id) || (part !== 'before' && !last)) continue;
    const won = part === 'result' ? (s.winner_team_id === s.home_team_id) === home : last?.home === home, on = part === 'before' ? 'before' : part === 'result' ? (won ? 'won' : 'lost') : won ? 'gameWon' : 'gameLost';
    const slots: Slots = { opponent: other.name, team: home ? s.hn : s.vn, week: s.week, ...(part === 'before' ? {} : { score: home ? `${h}–${played.length - h}` : `${played.length - h}–${h}` }) };
    let line: { id: string | null; text: string } | null = null;
    if (a.kind === 'claude') {
      const own = (await sayOf(db, setId, home ? s.home_team_id : s.away_team_id))[on];
      if (own) line = { id: null, text: fill(own, slots) };
    } else {
      // "Again" needs an earlier match that ended the same way. Before a match it is about having lost to them.
      const { n } = await one(db, `select count(*)::int n from (${MATCHES} and l.id = $1 and mine.seat = $2) x where x.other = $3 and x.won = $4 and x.id <> $5 and x.completed_at < $6`, [s.league, a.seat, other.id, on === 'won', setId, now]);
      const used = (await many(db, 'select line from ai_lines where league_id = $1 and fantasy_team_id = $2 and line is not null order by said_at, id', [s.league, a.id])).map(l => l.line);
      line = pickLine(a.character, on === 'before' && s.kind === 'playoff' ? 'playoffs' : on, slots, used, rng(randomInt(2 ** 31)), n > 0, LONGEST.show);
    }
    if (!line) continue;
    await db.query(`insert into ai_lines (league_id, fantasy_team_id, place, occasion, set_id, part, line, body, said_at) values ($1,$2,'show',$3,$4,$5,$6,$7,$8) on conflict do nothing`, [s.league, a.id, on, setId, part, line.id, line.text, now]);
    added = true;
  }
  const lines = added ? await kept() : have;
  return [true, false].flatMap(home => {
    const a = owners.find(o => o.seat === (home ? s.hs : s.vs)), l = lines.find(x => x.by === a?.id && !x.hidden_at);
    return a && l && !a.silenced ? [{ side: home ? 'home' as const : 'away' as const, by: a.name, text: l.body }] : [];
  });
}

// Admins ----------------------------------------------------------------------------------

/** A league's AI owners and what they said. An open offer is its two owners' business, so only that there is a line. */
export async function talkView(db: Db, leagueId: string) {
  const { config } = await one(db, 'select s.config from leagues l join seasons s on s.id = l.season_id where l.id = $1', [leagueId]);
  return {
    spent: { ...await spending(db, leagueId), key: !!process.env.ANTHROPIC_API_KEY, draftLimit: setting(config, 'aiVoice.draftDollars'), monthLimit: setting(config, 'aiVoice.monthDollars') },
    owners: await many(db, `select a.fantasy_team_id id, t.name, a.kind, a.character, a.silenced from ai_owners a join fantasy_teams t on t.id = a.fantasy_team_id where a.league_id = $1 order by t.seat`, [leagueId]),
    characters: CHARACTERS.map(c => ({ id: c.slug, name: c.name })),
    lines: await many(db, `select x.id, t.name by, x.place, x.said_at at, case when m.status = 'offered' then null else x.body end body from ai_lines x join fantasy_teams t on t.id = x.fantasy_team_id left join manager_trades m on m.id = x.trade_id
      where x.league_id = $1 and x.hidden_at is null order by x.said_at desc, x.id limit 100`, [leagueId]),
  };
}
/** Hides a line everywhere. */
export async function hideLine(db: Db, by: Editor, lineId: string): Promise<Change> {
  const x = await maybe(db, 'select x.*, l.season_id, t.name from ai_lines x join leagues l on l.id = x.league_id join fantasy_teams t on t.id = x.fantasy_team_id where x.id::text = $1 for update of x', [lineId]);
  if (!x) throw new HttpError(404, 'not_found');
  if (x.hidden_at) return { id: null };
  await db.query('update ai_lines set hidden_at = $2, hidden_by = $3 where id = $1', [x.id, by.now, by.id]);
  await db.query('delete from league_messages where ai_line_id = $1', [x.id]);
  return record(db, by, x.season_id, 'league.ai_line', 'ai_lines', x.id, { by: x.name }, { hidden: true });
}
