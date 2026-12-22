// "What's happening now" for a guided test season: what changed and why, in plain words, and everything an admin can steer.

import { many, maybe, one, type Db } from '../db.js';
import { fantasyStandingsRows, teamWeekPoints } from './fantasy.js';
import { playsAllGames } from './matches.js';
import { currentWeek } from './season.js';
import { setting } from './settings.js';
import { STYLES, styleOf, type Run } from './testOwners.js';

export interface Entry { kind: string; text: string; why?: string; href?: string; forced?: boolean }
type Seen = Map<string, string>;

/** The state of everything that can change, to compare before and after. */
export async function snapshot(db: Db, seasonId: string): Promise<Seen> {
  const rows = await many(db, `
    select 'season:' || id k, phase v from seasons where id = $1
    union all select 'week:' || week_number, (finalized_at is not null)::text from season_weeks where season_id = $1
    union all select 'league:' || id, status from leagues where season_id = $1
    union all select 'pick:' || p.id, coalesce(p.fighter_id::text, '') from draft_picks p join leagues l on l.id = p.league_id where l.season_id = $1
    union all select 'window:' || id, case when status = 'open' then 'open' else 'closed' end from vote_windows where season_id = $1
    union all select 'item:' || q.id, coalesce(q.result->>'outcome', 'proposed') from vote_questions q join vote_windows w on w.id = q.window_id where w.season_id = $1 and q.type = 'item_roster' and (q.params->>'primary')::boolean
    union all select 'set:' || id, status || ' ' || (home_games_won + away_games_won) || ' ' || scheduled_at from sets where season_id = $1 and kind <> 'exhibition'
    union all select 'trade:' || o.id, o.status from owner_trades o join leagues l on l.id = o.league_id where l.season_id = $1
    union all select 'claim:' || c.id, c.status from waiver_claims c join leagues l on l.id = c.league_id where l.season_id = $1
    union all select 'cpu_trade:' || id, status from cpu_trades where season_id = $1
    union all select 'swap:' || id, status from blind_swap_rounds where season_id = $1`, [seasonId]);
  return new Map(rows.map(r => [r.k, r.v]));
}

const list = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);
const n = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const pts = (x: number) => x.toFixed(1);
const ORDER = ['phase', 'draft', 'pick', 'drafted', 'votes_open', 'vote', 'lock', 'game', 'match', 'trade', 'claim', 'cpu_trade', 'item', 'swap', 'week', 'matchup', 'champion'];

/** How one vote came out. */
export function outcome(type: string, result: any, options: Array<{ id: string; label: string }>) {
  if (!result?.optionId) return { won: null, text: 'nobody voted', why: ({ stage_ban: 'With no votes, no stage is banned.', stage_protect: 'With no votes, no stage is protected.', item_frequency: 'With no votes, items appear as often as the season’s rules say.', smash_ball: 'With no votes, Smash Balls stay on.', blind_swap_entry: 'With no votes, both fighters stay put.', rival: 'With no votes, the team names no rival.', stage_music: 'With no votes, the game picks the song.' } as Record<string, string>)[type] ?? 'With no votes, the proposal fails.' };
  const score = options.map(o => ({ ...o, votes: Number(result.totals[o.id] ?? 0) })).sort((a, b) => b.votes - a.votes), top = result.totals[result.optionId], level = score.filter(o => o.votes === top).length;
  const split = score.filter(o => o.votes).map(o => `${o.label} ${Math.round(o.votes / result.votes * 100)}%`);
  if (type === 'stage_music') return { won: result.label as string, text: split.join(', '), why: 'Each song plays as often as its share of the votes, from next week until the votes change.' };
  const text = `${result.label} won with ${n(top, 'share')} of ${result.votes}`;
  return { won: result.label as string, text, why: level > 1 ? `${level} choices tied on ${n(top, 'share')}, so one was picked at random.` : `The most shares win. ${score.filter(o => o.votes).map(o => `${o.label}: ${o.votes}`).join(', ')}.` };
}

/** Turns what changed since `before` into entries. */
export async function describe(db: Db, seasonId: string, run: Run, before: Seen, after: Seen): Promise<Entry[]> {
  const out: Entry[] = [], season = await one(db, 'select * from seasons where id = $1', [seasonId]);
  const changed = (kind: string) => [...after].filter(([k, v]) => k.startsWith(`${kind}:`) && before.get(k) !== v).map(([k, v]) => ({ id: k.slice(kind.length + 1), was: before.get(k), is: v }));
  const add = (kind: string, text: string, why?: string, href?: string, forced = false) => out.push({ kind, text, ...(why ? { why } : {}), ...(href ? { href } : {}), forced });
  const names = new Map<string, string>(), levels = new Map<string, number>();
  for (const f of await many(db, 'select f.id, f.level, coalesce(f.nickname, c.name) name from fighters f join characters c on c.id = f.character_id where f.season_id = $1', [seasonId])) { names.set(f.id, f.name); levels.set(f.id, f.level); }
  const fighter = (id: string) => `${names.get(id)} (level ${levels.get(id)})`;

  for (const p of changed('season')) {
    if (p.is === 'regular') add('phase', 'The season started', 'Drafts are over, and every week from now on has matches, votes and fantasy matchups.');
    if (p.is === 'playoffs') add('phase', 'The CPU teams’ playoffs started', 'Every division winner gets in, plus the best of the rest in each conference. A loss knocks a team out.', '/playoffs');
    if (p.is === 'complete') {
      const f = await maybe(db, `select t.name, s.id from sets s join cpu_teams t on t.id = s.winner_team_id where s.season_id = $1 and s.kind = 'playoff' and s.status = 'complete' order by s.playoff_round desc, s.completed_at desc limit 1`, [seasonId]);
      add('champion', `${f?.name ?? 'Nobody'} won the championship`, 'They won the last match of the playoffs, so the season is over.', f ? `/sets/${f.id}` : undefined);
    }
  }
  for (const l of changed('league')) {
    const row = await one(db, 'select * from leagues where id = $1', [l.id]);
    if (l.is === 'drafting') add('draft', `The draft started in ${row.name}`, `Each team picks ${n(row.roster_size, 'fighter')} and starts ${row.starters} a week. The order turns around every round.`, `/leagues/${l.id}`);
    if (l.is === 'active' && l.was !== 'active') add('drafted', `The draft finished in ${row.name}`, `Fighters nobody picked are free agents, who can be claimed every week. ${row.trade_veto ? 'Trades can be vetoed by the rest of the league.' : 'A league this small has no trade vetoes.'}`, `/leagues/${l.id}`);
    if (l.is === 'playoffs') add('matchup', `${row.name}: the fantasy playoffs are set`, `The best ${row.playoff_teams} teams after week ${row.regular_weeks} got in.`, `/leagues/${l.id}`);
    if (l.is === 'complete') {
      const final = await maybe(db, `select t.name from fantasy_matchups m join fantasy_teams t on t.id = coalesce(m.winner_id, m.home_team_id) where m.league_id = $1 and m.kind = 'playoff' order by m.week_number desc limit 1`, [l.id]);
      const first = final ?? await one(db, 'select name from fantasy_teams where id = $1', [(await fantasyStandingsRows(db, l.id, row.regular_weeks))[0]!.id]);
      add('champion', `${first.name} won ${row.name}`, final ? 'They won the last fantasy playoff matchup.' : 'This league has no playoffs, so the best record wins.', `/leagues/${l.id}`);
    }
  }
  const picks = changed('pick').filter(p => p.is);
  if (picks.length) {
    for (const p of await many(db, `select p.pick_number, p.round, p.fighter_id, p.autopicked, p.league_id, t.name team, l.name league from draft_picks p join fantasy_teams t on t.id = p.fantasy_team_id join leagues l on l.id = p.league_id where p.id = any($1) order by p.made_at, p.pick_number`, [picks.map(p => p.id)]))
      add('pick', `${p.league}, pick ${p.pick_number}: ${p.team} took ${fighter(p.fighter_id)}`, p.autopicked ? 'Their time ran out, so they got the best fighter from their queue, or the highest level left.' : undefined, `/leagues/${p.league_id}`);
  }

  // Votes
  const opened = changed('window').filter(w => w.is === 'open' && !w.was).map(w => w.id), closed = changed('window').filter(w => w.is === 'closed').map(w => w.id);
  const windows = opened.length || closed.length ? await many(db, `select w.id, w.cadence, w.set_id, w.cpu_team_id, t.name team, h.name home, a.name away, s.home_team_id, (select coalesce(sum(shares), 0)::int from vote_eligibility e where e.window_id = w.id) shares, (select count(*)::int from vote_eligibility e where e.window_id = w.id) voters
    from vote_windows w join cpu_teams t on t.id = w.cpu_team_id left join sets s on s.id = w.set_id left join cpu_teams h on h.id = s.home_team_id left join cpu_teams a on a.id = s.away_team_id where w.id = any($1) order by t.name`, [[...opened, ...closed]]) : [];
  const weekly = windows.filter(w => opened.includes(w.id) && w.cadence === 'weekly');
  if (weekly.length) add('votes_open', `Weekly votes opened for ${n(weekly.length, 'team')}`, 'Owners vote for the CPU teams their fighters play on, with one share for each of those fighters. A fighter they own in two leagues still counts once. They can throw a fighter into the blind swap, name a rival, pick the songs of home stages, and propose trades.', '/votes');
  for (const set of new Set(windows.filter(w => opened.includes(w.id) && w.set_id).map(w => w.set_id))) {
    const two = windows.filter(w => w.set_id === set), home = two.find(w => w.cpu_team_id === w.home_team_id), away = two.find(w => w.cpu_team_id !== w.home_team_id), side = (w: any) => (w ? `${w.team} has ${n(w.shares, 'share')} from ${n(w.voters, 'owner')}` : '');
    add('votes_open', `Votes opened for ${two[0].away} at ${two[0].home}`, `${away ? 'The home side protects a stage and picks how often items appear. The visitors ban a stage.' : 'The home side picks how often items appear.'} ${[side(home), side(away)].filter(Boolean).join(', and ')}.`, `/sets/${set}`);
  }
  if (closed.length) {
    const qs = await many(db, `select q.*, (select json_agg(json_build_object('id', o.id, 'label', o.label) order by o.position) from vote_options o where o.question_id = q.id) options from vote_questions q where q.window_id = any($1) order by q.type`, [closed]);
    const quiet: string[] = [];
    for (const q of qs) {
      const w = windows.find(x => x.id === q.window_id)!, r = outcome(q.type, q.result, q.options ?? []), forced = !!run.votes[q.id] || !!run.shares[w.id];
      if (w.cadence === 'weekly' && !forced && (!r.won || ['blind_swap_entry', 'rival'].includes(q.type) && r.won === q.options[0].label)) { quiet.push(w.team); continue; }
      add('vote', `${w.team}, ${({ stage_ban: 'stage to ban', stage_protect: 'stage to protect', item_frequency: 'how often items appear', smash_ball: 'Smash Balls on or off', blind_swap_entry: 'blind swap', rival: 'rival', stage_music: `song on ${q.prompt.replace(/^Which song should play on |\?$/g, '')}` } as Record<string, string>)[q.type] ?? q.prompt}: ${r.text}`, r.why, w.set_id ? `/sets/${w.set_id}` : '/votes', forced);
    }
    if (quiet.length) add('vote', `${n(quiet.length, 'other weekly vote')} changed nothing`, 'Nobody voted, or the choice that changes nothing won.', '/votes');
  }

  // Matches
  const sets = changed('set');
  if (sets.length) {
    const rows = new Map((await many(db, `select s.*, h.name home, a.name away, l.stage_pool, l.item_frequency, l.item_owners, l.home_handicap, l.fighter_mods, l.home_fighters, l.away_fighters, l.lineup from sets s join cpu_teams h on h.id = s.home_team_id join cpu_teams a on a.id = s.away_team_id left join set_locked_settings l on l.set_id = s.id where s.id = any($1)`, [sets.map(s => s.id)])).map(s => [s.id, s]));
    const stages = new Map((await many(db, 'select id, name from stages')).map(s => [s.id, s.name]));
    for (const c of sets) {
      const s = rows.get(c.id)!, href = `/sets/${s.id}`, [was, games, ...at] = (c.was ?? 'new 0').split(' ');
      if (!c.was) { add('match', `${s.away} at ${s.home} was added`, s.kind === 'playoff' ? 'The better seed plays at home.' : undefined, href); continue; }
      const [, , ...then] = c.is.split(' ');
      if (then.join(' ') !== at.join(' ') && s.status !== 'complete') add('match', `${s.away} at ${s.home} was moved`, 'An admin gave it another time.', href, true);
      if (['scheduled', 'voting'].includes(was!) && !['scheduled', 'voting', 'void', 'postponed'].includes(s.status)) {
        const form = Object.values<any>(s.fighter_mods).map(f => f.chemistry), chem = list([form.includes('full') && 'a pair with full chemistry', form.includes('half') && 'a pair with half chemistry', form.includes('penalty') && 'a new pair playing below its level'].filter(Boolean) as string[]);
        add('lock', `${s.away} at ${s.home} is locked in`, `Game 1 is on ${list((s.stage_pool.games['1'] as string[]).map(x => stages.get(x)!))}${s.stage_pool.games['1'].length > 1 ? ', drawn at random' : ''}. Items: ${s.item_frequency.replace('_', ' ')}, from ${n(Object.keys(s.item_owners).length, 'item')} the two teams own. The home side gets ${s.home_handicap} of a handicap step extra.${chem ? ` There is ${chem}.` : ''}`, href);
      }
      const total = s.home_games_won + s.away_games_won;
      if (total > +games!) {
        const forced = !!run.matches[s.id], over = s.status === 'complete', won = s.home_games_won > s.away_games_won ? s.home : s.away, lost = won === s.home ? s.away : s.home, score = [s.home_games_won, s.away_games_won].sort((a, b) => b - a).join('–');
        const rule = s.home_fighters && playsAllGames(s.kind, s.home_fighters, s.away_fighters, s.lineup) ? `All ${n(s.best_of, 'game')} are played, and the most wins takes the match.` : `First to ${n(Math.ceil(s.best_of / 2), 'win')} takes the match.`;
        if (over) {
          const [best] = await many(db, 'select fighter_id, total from fighter_set_points where set_id = $1 order by total desc limit 1', [s.id]);
          add('match', `${won} beat ${lost} ${score}`, `${best ? `${names.get(best.fighter_id)} scored the most: ${pts(best.total)} points, for every fantasy team that started them. ` : ''}${rule}`, href, forced);
        } else {
          const last = await one(db, `select g.game_number, t.name from match_games g join cpu_teams t on t.id = g.winner_team_id where g.set_id = $1 order by g.game_number desc limit 1`, [s.id]);
          add('game', `Game ${last.game_number}: ${last.name} won`, `${s.home} ${s.home_games_won}, ${s.away} ${s.away_games_won}. ${rule}`, href, forced);
        }
      }
      if (s.status === 'void' && was !== 'void') add('match', `${s.away} at ${s.home} was cancelled`, 'It counts for nobody.', href, true);
    }
  }

  // Fantasy moves
  for (const c of changed('trade')) {
    const t = await one(db, `select o.*, p.name "from", q.name "to", l.name league, l.trade_veto, (select count(*)::int from fantasy_teams where league_id = o.league_id) teams, (select count(*)::int from owner_trade_vetoes where trade_id = o.id) vetoes,
      array(select fighter_id::text from owner_trade_items where trade_id = o.id and from_team_id = o.proposer_id) give, array(select fighter_id::text from owner_trade_items where trade_id = o.id and from_team_id = o.counterparty_id) get
      from owner_trades o join fantasy_teams p on p.id = o.proposer_id join fantasy_teams q on q.id = o.counterparty_id join leagues l on l.id = o.league_id where o.id = $1`, [c.id]);
    const deal = `${list(t.give.map(fighter))} for ${list(t.get.map(fighter))}`, needed = Math.floor((t.teams - 2) / 2) + 1, href = `/leagues/${t.league_id}/roster`;
    if (!c.was) add('trade', `${t.league}: ${t.from} offered ${t.to} ${deal}`, 'The other owner can accept or reject it.', href);
    if (c.is === 'accepted') add('trade', `${t.league}: ${t.to} accepted ${t.from}’s offer, ${deal}`, `The other ${n(t.teams - 2, 'owner')} can veto it. It takes ${needed}.`, href);
    if (c.is === 'rejected') add('trade', `${t.league}: ${t.to} turned down ${t.from}’s offer, ${deal}`, undefined, href);
    if (c.is === 'vetoed') add('trade', `${t.league}: the trade between ${t.from} and ${t.to} was vetoed`, `${t.vetoes} of ${t.teams - 2} voted against it, and it takes ${needed}.`, href);
    if (c.is === 'completed') add('trade', `${t.league}: ${t.from} and ${t.to} swapped ${deal}`, `${t.trade_veto ? `${n(t.vetoes, 'veto').replace('vetos', 'vetoes')}, and it takes ${needed} to stop it. ` : 'A league this small has no vetoes. '}Their votes for CPU teams move with the fighters, from the next vote that opens.`, href);
    if (c.is === 'expired') add('trade', `${t.league}: the trade between ${t.from} and ${t.to} fell through`, 'One of them no longer had a fighter in it.', href);
    if (c.is === 'cancelled') add('trade', `${t.league}: ${t.from} took back an offer to ${t.to}`, undefined, href);
  }
  for (const c of changed('claim')) {
    const t = await one(db, 'select c.*, t.name team, l.name league from waiver_claims c join fantasy_teams t on t.id = c.fantasy_team_id join leagues l on l.id = c.league_id where c.id = $1', [c.id]);
    const move = `${fighter(t.add_fighter_id)}${t.drop_fighter_id ? ` and drop ${fighter(t.drop_fighter_id)}` : ''}`, href = `/leagues/${t.league_id}/roster`;
    if (c.is === 'pending') add('claim', `${t.league}: ${t.team} wants to claim ${move}`, 'Claims are settled when the week ends.', href);
    if (c.is === 'won') add('claim', `${t.league}: ${t.team} claimed ${fighter(t.add_fighter_id)}`, setting(season.config, 'fantasy.waiverOrder') === 'standings' ? 'The worst record goes first.' : 'They were first in line of everyone who asked, and now go to the back.', href);
    if (c.is === 'lost') add('claim', `${t.league}: ${t.team} didn’t get ${names.get(t.add_fighter_id)}`, 'Someone ahead of them in line claimed the same fighter.', href);
    if (c.is === 'invalid') add('claim', `${t.league}: ${t.team}’s claim for ${names.get(t.add_fighter_id)} couldn’t go through`, 'The fighter they meant to drop had already left their team.', href);
  }
  for (const c of changed('cpu_trade')) {
    const t = await one(db, `select t.*, a.name "from", b.name "to", qa.result ra, qb.result rb from cpu_trades t join cpu_teams a on a.id = t.team_a_id join cpu_teams b on b.id = t.team_b_id join vote_questions qa on qa.id = t.approval_a_question_id join vote_questions qb on qb.id = t.approval_b_question_id where t.id = $1`, [c.id]);
    const deal = `${fighter(t.fighter_a_id)} for ${fighter(t.fighter_b_id)}`, yes = (r: any) => !!r?.value?.approve, forced = !!run.votes[t.approval_a_question_id] || !!run.votes[t.approval_b_question_id];
    if (c.is === 'proposed') add('cpu_trade', `${t.from} could trade ${deal} with ${t.to}`, 'An owner proposed it. Both teams’ owners vote until the week ends, and both have to say yes.', '/votes');
    if (c.is === 'completed') add('cpu_trade', `${t.from} traded ${deal} with ${t.to}`, `Both teams’ owners approved it. From week ${t.effective_week}, both new pairs play below their level until they have had ${n(season.config.chemistry.penaltySets, 'match').replace('matchs', 'matches')} together.`, `/teams/${t.team_a_id}`, forced);
    if (c.is === 'rejected') add('cpu_trade', `${t.from} and ${t.to} didn’t trade ${deal}`, yes(t.ra) && yes(t.rb) ? 'Both sides approved it, but one of those fighters had already moved this week.' : `${list([!yes(t.ra) && t.from, !yes(t.rb) && t.to].filter(Boolean) as string[])} didn’t approve it.`, '/votes', forced);
  }
  for (const c of changed('item')) {
    const q = await one(db, 'select q.*, t.name team, w.cpu_team_id from vote_questions q join vote_windows w on w.id = q.window_id join cpu_teams t on t.id = w.cpu_team_id where q.id = $1', [c.id]);
    const what = q.prompt.replace(/^Exchange /, '').replace(/\?$/, '');
    if (c.is === 'proposed') add('item', `${q.team} could exchange ${what}`, q.params.other ? 'Both teams’ owners vote until the week ends.' : 'Only this team’s owners vote, because nobody owns the other item.', '/votes');
    else add('item', c.is === 'completed' ? `${q.team} exchanged ${what}` : `${q.team} didn’t exchange ${what}`, ({ completed: 'It was approved, and it takes effect next week.', rejected: 'It wasn’t approved.', 'item already taken': 'Another exchange took one of those items first.', 'roster changed': 'One of those items had already moved.' } as Record<string, string>)[c.is], `/teams/${q.cpu_team_id}`, !!run.votes[c.id]);
  }
  for (const c of changed('swap')) {
    const rows = await many(db, 'select e.*, t.name team from blind_swap_entries e join cpu_teams t on t.id = e.cpu_team_id where e.round_id = $1 order by t.name', [c.id]);
    if (c.is === 'executed') add('swap', `Blind swap: ${rows.map(r => `${r.team} sent ${names.get(r.fighter_id)} and got ${names.get(r.received_fighter_id)}`).join('. ')}`, 'Fighters thrown in are dealt out at random, and nobody gets their own back.', '/standings');
    else if (c.is === 'cancelled') add('swap', rows.length ? `${rows[0].team} threw ${names.get(rows[0].fighter_id)} into the blind swap alone, so they stay` : 'No blind swap this week', 'It takes at least two teams.');
  }

  // Weeks
  for (const w of changed('week').filter(x => x.is === 'true')) {
    const week = +w.id, regular = week <= season.regular_weeks;
    add('week', regular ? `Week ${week} is final` : `Playoff round ${week - season.regular_weeks} is final`, regular ? 'Points are final, claims are settled, and what owners voted for takes effect next week.' : 'The winners go on.', '/standings');
    for (const l of await many(db, `select l.id, l.name, json_agg(json_build_object('home', h.name, 'away', a.name, 'hp', m.home_points, 'ap', m.away_points, 'winner', m.winner_id = m.home_team_id, 'kind', m.kind) order by h.name) games from fantasy_matchups m join leagues l on l.id = m.league_id join fantasy_teams h on h.id = m.home_team_id join fantasy_teams a on a.id = m.away_team_id
      where l.season_id = $1 and m.week_number = $2 and m.home_points is not null group by l.id order by l.draft_at, l.name`, [seasonId, week])) {
      add('matchup', `${l.name}: ${l.games.map((g: any) => (g.winner === null ? `${g.home} tied ${g.away} at ${pts(g.hp)}` : g.winner ? `${g.home} beat ${g.away} ${pts(g.hp)} to ${pts(g.ap)}` : `${g.away} beat ${g.home} ${pts(g.ap)} to ${pts(g.hp)}`)).join('. ')}`, 'Only each team’s starters count.', `/leagues/${l.id}`);
    }
  }
  return out.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}

export async function tell(db: Db, seasonId: string, at: Date, entries: Entry[]) {
  for (const e of entries) await db.query('insert into test_log (season_id, at, kind, text, why, href, forced) values ($1,$2,$3,$4,$5,$6,$7)', [seasonId, at, e.kind, e.text, e.why ?? null, e.href ?? null, e.forced ?? false]);
}

/** What the next step does, for each kind of event. */
const NEXT: Record<string, string> = {
  draft: 'Owners take turns picking fighters. You can pick for your own team on the league’s page.', pick: 'One pick is made. Nobody else can have that fighter in this league.',
  season_start: 'Week 1 starts, and the weekly votes open.', weekly_votes_open: 'Owners can vote on blind swaps and rivals, and propose trades between CPU teams.', weekly_votes_close: 'The weekly votes are counted. They take effect when the week ends.',
  votes_open: 'Owners of the fighters in this match can vote.', votes_in: 'Some of the owners vote.', votes_last: 'The other owners vote, just before time runs out. This is your last chance to change the result.', votes_close: 'The votes are counted, and the match’s settings are locked in.',
  match: 'One game is played, with a made-up result.', trade: 'If enough owners vetoed the trade, it’s off.', week_end: 'Points and standings become final, claims are settled, and the weekly votes take effect.',
  lineups: 'Owners set their lineups and propose moves for CPU teams.', deals: 'Owners offer each other trades and claim free agents.', answer: 'The owner accepts the offer or turns it down.', vetoes: 'Other owners decide whether to veto the trade.',
};

export async function guide(db: Db, seasonId: string, userId: string | null, next: { at: Date; kind: string; text: string } | null) {
  const s = await one(db, 'select * from seasons where id = $1', [seasonId]), now: Date = s.test_now, run: Run = s.test_run, week = await currentWeek(db, seasonId, now), playing = ['regular', 'playoffs'].includes(s.phase);
  const log = (await many(db, 'select id, at, kind, text, why, href, forced from test_log where season_id = $1 order by id desc limit 200', [seasonId])).reverse();
  const leagues = await many(db, `select l.id, l.name, l.status, l.max_teams "maxTeams", l.starters, l.roster_size "rosterSize", l.playoff_teams "playoffTeams", l.regular_weeks "regularWeeks", l.draft_at "draftAt", d.current_pick "pick", (select count(*)::int from draft_picks p where p.league_id = l.id) picks,
    (select t.name from draft_picks p join fantasy_teams t on t.id = p.fantasy_team_id where p.league_id = l.id and p.pick_number = d.current_pick and d.status = 'live') "onTheClock" from leagues l left join drafts d on d.league_id = l.id where l.season_id = $1 order by l.draft_at, l.name`, [seasonId]);
  const owners = await many(db, `select t.id "teamId", t.name team, t.league_id "leagueId", u.id, u.display_name name, u.auth_subject like 'test:%' test, (select json_agg(coalesce(f.nickname, c.name) || ' ' || f.level order by f.level desc) from roster_entries r join fighters f on f.id = r.fighter_id join characters c on c.id = f.character_id where r.fantasy_team_id = t.id and r.released_at is null) fighters
    from fantasy_teams t join leagues l on l.id = t.league_id join users u on u.id = t.user_id where l.season_id = $1 order by t.name`, [seasonId]);
  const table = [];
  for (const l of leagues) {
    const rows = await fantasyStandingsRows(db, l.id, l.regularWeeks), through = s.phase === 'complete' || l.status === 'complete' ? l.regularWeeks : week.week_number;
    const games = playing && l.status !== 'complete' ? await many(db, 'select * from fantasy_matchups where league_id = $1 and week_number = $2', [l.id, through]) : [], scores = [];
    for (const m of games) scores.push({ home: m.home_team_id, away: m.away_team_id, homePoints: m.home_points ?? (await teamWeekPoints(db, m.home_team_id, through)).total, awayPoints: m.away_points ?? (await teamWeekPoints(db, m.away_team_id, through)).total });
    table.push({ ...l, teams: rows.map(r => { const o = owners.find(x => x.teamId === r.id)!; return { id: r.id, name: o.team, owner: o.name, you: o.id === userId, fighters: o.fighters ?? [], wins: r.wins, losses: r.losses, ties: r.ties, points: Math.round(r.pointsFor * 100) / 100 }; }), games: scores });
  }
  const votes = await many(db, `select w.id, w.cadence, w.set_id "setId", w.closes_at "closesAt", t.name team, h.name home, a.name away,
      (select json_agg(json_build_object('id', u.id, 'name', u.display_name, 'shares', e.shares, 'test', u.auth_subject like 'test:%', 'you', coalesce(u.id = $2, false)) order by e.shares desc, u.display_name) from vote_eligibility e join users u on u.id = e.user_id where e.window_id = w.id and e.shares > 0) owners,
      (select json_agg(json_build_object('id', q.id, 'type', q.type, 'prompt', q.prompt, 'options', (select json_agg(json_build_object('id', o.id, 'label', o.label,
          'votes', (select coalesce(sum(b.weight), 0)::int from ballots b where b.option_id = o.id and b.question_id = q.id), 'by', (select json_agg(u.display_name order by u.display_name) from ballots b join users u on u.id = b.user_id where b.option_id = o.id and b.question_id = q.id)) order by o.position) from vote_options o where o.question_id = q.id)) order by q.type, q.prompt)
        from vote_questions q where q.window_id = w.id) questions
    from vote_windows w join cpu_teams t on t.id = w.cpu_team_id left join sets s on s.id = w.set_id left join cpu_teams h on h.id = s.home_team_id left join cpu_teams a on a.id = s.away_team_id
    where w.season_id = $1 and w.status = 'open' order by w.cadence, w.closes_at, t.name`, [seasonId, userId]);
  const matches = await many(db, `select s.id, s.scheduled_at "scheduledAt", s.status, s.kind, s.best_of "bestOf", s.home_games_won "homeGames", s.away_games_won "awayGames", h.name home, a.name away,
      (select round(avg(f.level), 1) from cpu_team_memberships m join fighters f on f.id = m.fighter_id where m.cpu_team_id = h.id and m.to_week is null) "homeLevel", (select round(avg(f.level), 1) from cpu_team_memberships m join fighters f on f.id = m.fighter_id where m.cpu_team_id = a.id and m.to_week is null) "awayLevel"
    from sets s join cpu_teams h on h.id = s.home_team_id join cpu_teams a on a.id = s.away_team_id where s.season_id = $1 and s.kind <> 'exhibition' and s.status not in ('complete','void') order by s.scheduled_at limit 6`, [seasonId]);
  const trades = await many(db, `select o.id, o.status, o.veto_deadline "vetoDeadline", l.id "leagueId", l.name league, p.name "from", q.name "to", q.user_id = $2 "toYou", (select count(*)::int from owner_trade_vetoes where trade_id = o.id) vetoes, (l.trade_veto and o.status = 'accepted' and o.veto_deadline > $3 and p.user_id <> $2 and q.user_id <> $2
      and exists (select 1 from fantasy_teams t where t.league_id = l.id and t.user_id = $2) and not exists (select 1 from owner_trade_vetoes v join fantasy_teams t on t.id = v.fantasy_team_id where v.trade_id = o.id and t.user_id = $2)) "canVeto"
    from owner_trades o join leagues l on l.id = o.league_id join fantasy_teams p on p.id = o.proposer_id join fantasy_teams q on q.id = o.counterparty_id where l.season_id = $1 and o.status in ('proposed','accepted') order by o.proposed_at`, [seasonId, userId, now]);
  const { played, left } = await one(db, `select count(*) filter (where status = 'complete')::int played, count(*) filter (where status not in ('complete','void'))::int as left from sets where season_id = $1 and kind <> 'exhibition'`, [seasonId]);
  const you = {
    pick: (await maybe(db, `select l.id, l.name from drafts d join leagues l on l.id = d.league_id join draft_picks p on p.league_id = l.id and p.pick_number = d.current_pick join fantasy_teams t on t.id = p.fantasy_team_id where l.season_id = $1 and d.status = 'live' and t.user_id = $2 limit 1`, [seasonId, userId])) as { id: string; name: string } | null,
    votes: (await one(db, `select count(*)::int n from vote_windows w join vote_eligibility e on e.window_id = w.id and e.user_id = $2 and e.shares > 0 join vote_questions q on q.window_id = w.id where w.season_id = $1 and w.status = 'open' and not exists (select 1 from ballots b where b.question_id = q.id and b.user_id = $2)`, [seasonId, userId])).n as number,
    offers: trades.filter(t => t.toYou && t.status === 'proposed').length, vetoes: trades.filter(t => t.canVeto).length,
  };
  return {
    now, phase: s.phase as string, paused: !!s.paused_at, week: week.week_number as number, regularWeeks: s.regular_weeks as number, weeks: s.regular_weeks + s.playoff_rounds as number, played, left,
    next: next && { at: next.at, kind: next.kind, text: next.text, what: NEXT[next.kind] ?? '' }, you, log, leagues: table,
    votes: votes.map(v => ({ ...v, owners: v.owners ?? [], steered: !!run.shares[v.id], questions: (v.questions ?? []).map((q: any) => ({ ...q, steered: !!run.votes[q.id] })) })),
    matches: matches.map(m => ({ ...m, steer: run.matches[m.id] ?? null })), trades,
    owners: [...new Map(owners.filter(o => o.test).map(o => [o.id, { id: o.id, name: o.name, style: styleOf(run, o), teams: owners.filter(x => x.id === o.id).map(x => ({ id: x.teamId, league: leagues.find(l => l.id === x.leagueId)!.name, leagueId: x.leagueId })) }])).values()],
    styles: Object.entries(STYLES).map(([id, v]) => ({ id, label: v.label })),
  };
}
