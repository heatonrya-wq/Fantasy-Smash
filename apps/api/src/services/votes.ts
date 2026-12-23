import { resolveItems } from './itemVotes.js';
// Shareholder voting: windows, eligibility snapshots, ballots, tallies and applying results
// (stage bans/protects, item frequency, blind swaps, CPU trades, rivals).

import { isSingles } from '../domain/singles.js';
import { HttpError, many, maybe, one, type Db } from '../db.js';
import { blindSwap, pickWinners, tally } from '../domain/voting.js';

import { carryVotes, songsOf } from './music.js';
import { setting } from './settings.js';

async function snapshotEligibility(db: Db, windowId: string, teamId: string) {
  await db.query(`insert into vote_eligibility (window_id, user_id, shares)
    select $1, user_id, shares from user_team_shares where cpu_team_id = $2 and shares > 0`, [windowId, teamId]);
}

async function addQuestion(db: Db, windowId: string, type: string, prompt: string, options: Array<{ label: string; value: unknown }>, params: object = {}) {
  const q = await one(db, 'insert into vote_questions (window_id, type, prompt, params) values ($1,$2,$3,$4) returning *', [windowId, type, prompt, params]);
  await db.query('insert into vote_options (question_id, label, value, position) select $1, o.label, o.value, o.position from jsonb_to_recordset($2::jsonb) o(label text, value jsonb, position int)',
    [q.id, JSON.stringify(options.map((o, position) => ({ ...o, position })))]);
  return q;
}

async function poolOptions(db: Db, teamId: string, week: number) {
  return many(db, `select p.stage_id, s.name from home_stage_pool_entries p join stages s on s.id = p.stage_id
    where p.cpu_team_id = $1 and p.from_week <= $2 and (p.to_week is null or p.to_week >= $2) order by s.name`, [teamId, week]);
}

/** Game-day windows for both teams of a set. Home: protect a stage + item frequency, and in Brawl whether Smash Balls are on. Away: ban a home stage. */
export async function openGameDayWindows(db: Db, setId: string, now: Date) {
  const s = await one(db, `select s.*, w.week_number, se.config from sets s join season_weeks w on w.id = s.week_id join seasons se on se.id = s.season_id where s.id = $1`, [setId]);
  if (s.status !== 'scheduled') throw new HttpError(409, 'set_not_scheduled');
  if (s.config.manager) return []; // owners decide, nobody votes
  const closes = new Date(s.scheduled_at.getTime() - s.config.gameDayVote.closesMinutesBefore * 60000);
  const homePool = await poolOptions(db, s.home_team_id, s.week_number);
  // With a single home stage there is nothing to protect or ban.
  const on = (key: string) => (homePool.length < 2 && ['stageProtect', 'stageBan'].includes(key) ? false : setting(s.config, `votes.${key}`));
  const out = [];
  for (const [teamId, side] of [[s.home_team_id, 'home'], [s.away_team_id, 'away']] as const) {
    const smashBall = side === 'home' && (s.config.alwaysItems ?? []).includes('smash-ball') && setting(s.config, 'smashBalls') && on('smashBall');
    if (side === 'home' ? !on('stageProtect') && !on('itemFrequency') && !smashBall : !on('stageBan')) continue;
    const w = await one(db, `insert into vote_windows (season_id, cpu_team_id, set_id, cadence, opens_at, closes_at, status) values ($1,$2,$3,'game_day',$4,$5,'open') returning *`,
      [s.season_id, teamId, setId, now, closes]);
    await snapshotEligibility(db, w.id, teamId);
    if (side === 'home') {
      if (on('stageProtect')) await addQuestion(db, w.id, 'stage_protect', 'Protect a stage in your home pool', homePool.map(p => ({ label: p.name, value: { stageId: p.stage_id } })), { count: on('protects') });
      if (on('itemFrequency')) await addQuestion(db, w.id, 'item_frequency', 'Item frequency for this home set', ['low', 'medium', 'high'].map(f => ({ label: f[0].toUpperCase() + f.slice(1), value: { frequency: f } })));
      if (smashBall) await addQuestion(db, w.id, 'smash_ball', 'Smash Balls in this home set?', [{ label: 'On', value: { on: true } }, { label: 'Off', value: { on: false } }]);
    } else {
      await addQuestion(db, w.id, 'stage_ban', 'Ban a stage from the home pool', homePool.map(p => ({ label: p.name, value: { stageId: p.stage_id } })), { count: on('bans') });
    }
    out.push(w);
  }
  if (out.length) await db.query(`update sets set status = 'voting' where id = $1`, [setId]);
  return out;
}

/** Weekly window per team: blind swap entry, rival declaration and the songs of home stages that have more than one. CPU trade approvals are added when proposed. */
export async function openWeeklyWindows(db: Db, seasonId: string, week: number, opens: Date, closes: Date) {
  const { config } = await one(db, 'select config from seasons where id = $1', [seasonId]);
  if (config.manager) return [];
  const swaps = !isSingles(config) && setting(config, 'votes.blindSwap'), rivals = setting(config, 'votes.rivals'), music = setting(config, 'votes.music');
  if (!swaps && !rivals && !music && (isSingles(config) || !setting(config, 'votes.trades'))) return [];
  const teams = await many(db, `select t.id, t.division_id from cpu_teams t where t.season_id = $1 and not exists (select 1 from vote_windows w where w.cpu_team_id = t.id and w.cadence = 'weekly' and w.opens_at > $2 and w.opens_at < $3)`,
    [seasonId, new Date(+closes - 7 * 86_400_000), closes]);
  if (!teams.length) return [];
  const all = await many(db, 'select id, name, division_id from cpu_teams where season_id = $1', [seasonId]);
  const out = [];
  for (const t of teams) {
    const w = await one(db, `insert into vote_windows (season_id, cpu_team_id, cadence, opens_at, closes_at, status) values ($1,$2,'weekly',$3,$4,'open') returning *`,
      [seasonId, t.id, opens, closes]);
    await snapshotEligibility(db, w.id, t.id);
    const fighters = await many(db, `select m.fighter_id, c.name, f.level from cpu_team_memberships m join fighters f on f.id = m.fighter_id
      join characters c on c.id = f.character_id where m.cpu_team_id = $1 and m.to_week is null`, [t.id]);
    if (swaps) await addQuestion(db, w.id, 'blind_swap_entry', "Throw a fighter into this week's blind swap pool?",
      [{ label: 'Stay put', value: { fighterId: null } }, ...fighters.map(f => ({ label: `Throw in Lvl ${f.level} ${f.name}`, value: { fighterId: f.fighter_id } }))], { week });
    if (rivals) await addQuestion(db, w.id, 'rival', 'Declare a rival', [{ label: 'No rival', value: { teamId: null } },
      ...all.filter(x => x.division_id === t.division_id && x.id !== t.id).map(x => ({ label: x.name, value: { teamId: x.id } }))], { week });
    if (music) {
      const stages = await poolOptions(db, t.id, week), songs = await songsOf(db, stages.map(s => s.stage_id));
      for (const s of stages.filter(s => songs.has(s.stage_id))) {
        const q = await addQuestion(db, w.id, 'stage_music', `Which song should play on ${s.name}?`, songs.get(s.stage_id)!.map(x => ({ label: x.name, value: { songId: x.id } })), { week, stageId: s.stage_id });
        await carryVotes(db, q as any, t.id, s.stage_id, opens);
      }
    }
    out.push(w);
  }
  return out;
}

export async function castBallot(db: Db, userId: string, questionId: string, optionId: string, now: Date) {
  const q = await one(db, `select q.*, w.status, w.opens_at, w.closes_at from vote_questions q join vote_windows w on w.id = q.window_id where q.id = $1 for share of w`, [questionId]);
  if (q.status !== 'open' || now < q.opens_at || now >= q.closes_at) throw new HttpError(409, 'window_closed');
  const opt = await maybe(db, 'select id from vote_options where id = $1 and question_id = $2', [optionId, questionId]);
  if (!opt) throw new HttpError(400, 'bad_option');
  const el = await maybe(db, 'select shares from vote_eligibility where window_id = $1 and user_id = $2', [q.window_id, userId]);
  if (!el) throw new HttpError(403, 'not_a_shareholder', 'you hold no shares in this team (or your account is not verified)');
  await db.query(`insert into ballots (question_id, user_id, option_id, weight, cast_at) values ($1,$2,$3,$4,$5)
    on conflict (question_id, user_id) do update set option_id = excluded.option_id, cast_at = excluded.cast_at`, [questionId, userId, optionId, el.shares, now]);
  return { weight: el.shares };
}

export async function liveTally(db: Db, questionId: string) {
  const opts = await many(db, 'select id, label from vote_options where question_id = $1 order by position', [questionId]);
  const ballots = await many(db, 'select option_id "optionId", weight from ballots where question_id = $1', [questionId]);
  const t = tally(opts.map(o => o.id), ballots);
  return { ...t, options: opts.map(o => ({ ...o, votes: t.totals[o.id] })) };
}

/** What a vote decided. An admin's own choice (params.decided) comes before the ballots. */
export async function resultOf(db: Db, questionId: string, rand = Math.random) {
  const q = await one(db, 'select * from vote_questions where id = $1', [questionId]), t = await liveTally(db, q.id);
  // No votes: questions with a "do nothing" first option fall back to it; others record no result.
  // Stage votes can pick several. The most votes win, and a tie is settled at random. The saved result is final.
  const { winners, tied } = q.params.decided ? { winners: q.params.decided as string[], tied: false } : pickWinners(t.totals, q.params.count ?? 1, rand);
  const options = await many(db, 'select * from vote_options where question_id = $1', [q.id]), top = winners.map(id => options.find(o => o.id === id)!), opt = top[0];
  return opt ? { optionId: opt.id, label: opt.label, value: opt.value, ...(q.params.count > 1 ? { values: top.map(o => o.value) } : {}), ...(tied ? { tied } : {}), totals: t.totals, votes: t.votes } : { value: null, votes: 0 };
}

export async function closeWindow(db: Db, windowId: string, rand = Math.random) {
  const w = await one(db, 'select * from vote_windows where id = $1 for update', [windowId]);
  if (w.status !== 'open') return w;
  const qs = await many(db, 'select * from vote_questions where window_id = $1', [windowId]);
  for (const q of qs) await db.query('update vote_questions set result = $2 where id = $1', [q.id, await resultOf(db, q.id, rand)]);
  await db.query(`update vote_windows set status = 'closed' where id = $1`, [windowId]);
  return one(db, 'select * from vote_windows where id = $1', [windowId]);
}

/**
 * Apply closed weekly windows for a week: blind swaps (execute only with 2+ entries), approved CPU trades, rivals.
 * Roster changes take effect from week + 1, with the chemistry penalty for every new pair.
 */
export async function applyWeekly(db: Db, seasonId: string, week: number, rand = Math.random) {
  const qs = await many(db, `select q.*, w.cpu_team_id from vote_questions q join vote_windows w on w.id = q.window_id
    where w.season_id = $1 and w.cadence = 'weekly' and w.status = 'closed' and (q.params->>'week')::int = $2`, [seasonId, week]);
  // An admin may have moved a fighter after the vote. Those results no longer fit the rosters, so they are dropped.
  const teamNow = new Map((await many(db, 'select m.fighter_id, m.cpu_team_id from cpu_team_memberships m join cpu_teams t on t.id = m.cpu_team_id where t.season_id = $1 and m.to_week is null', [seasonId])).map(m => [m.fighter_id, m.cpu_team_id]));
  const entries = qs.filter(q => q.type === 'blind_swap_entry' && q.result?.value?.fighterId && teamNow.get(q.result.value.fighterId) === q.cpu_team_id).map(q => ({ teamId: q.cpu_team_id, fighterId: q.result.value.fighterId, questionId: q.id }));
  const round = await one(db, `insert into blind_swap_rounds (season_id, week_number, status) values ($1,$2,'open')
    on conflict (season_id, week_number) do update set week_number = excluded.week_number returning *`, [seasonId, week]);
  const swap = blindSwap(entries, rand);
  for (const e of entries) {
    const m = swap.moves.find(x => x.teamId === e.teamId);
    await db.query(`insert into blind_swap_entries values ($1,$2,$3,$4,$5) on conflict do nothing`, [round.id, e.teamId, e.fighterId, e.questionId, m?.received ?? null]);
  }
  if (swap.executed) {
    for (const m of swap.moves) await moveFighter(db, m.received, m.teamId, week + 1, 'blind_swap');
    await db.query(`update blind_swap_rounds set status = 'executed', executed_at = now() where id = $1`, [round.id]);
  } else {
    await db.query(`update blind_swap_rounds set status = 'cancelled' where id = $1`, [round.id]);
  }
  for (const q of qs.filter(q => q.type === 'rival' && q.result?.value?.teamId)) {
    await db.query('insert into rivalries (season_id, cpu_team_id, rival_team_id, declared_week) values ($1,$2,$3,$4)', [seasonId, q.cpu_team_id, q.result.value.teamId, week]);
  }
  const trades = await many(db, `select * from cpu_trades where season_id = $1 and status = 'proposed'`, [seasonId]);
  const voted = [];
  for (const t of trades) {
    const a = await one(db, 'select result from vote_questions where id = $1', [t.approval_a_question_id]);
    const b = await one(db, 'select result from vote_questions where id = $1', [t.approval_b_question_id]);
    if (!a.result || !b.result) continue;
    const approvals = [a, b].reduce((n, q) => n + (q.result.value?.approve ? q.result.totals[q.result.optionId] : 0), 0);
    const inPlace = teamNow.get(t.fighter_a_id) === t.team_a_id && teamNow.get(t.fighter_b_id) === t.team_b_id;
    voted.push({ ...t, ok: inPlace && a.result.value?.approve && b.result.value?.approve, approvals });
  }
  // A fighter moves at most once a week: blind swaps first, then the approved trade with the most approval votes.
  voted.sort((x, y) => y.approvals - x.approvals || x.id.localeCompare(y.id));
  const moved = new Set<string>(swap.moves.map(m => m.sent));
  for (const { ok, ...t } of voted) {
    const busy = moved.has(t.fighter_a_id) || moved.has(t.fighter_b_id);
    if (ok && !busy) {
      await moveFighter(db, t.fighter_a_id, t.team_b_id, week + 1, 'trade');
      await moveFighter(db, t.fighter_b_id, t.team_a_id, week + 1, 'trade');
      moved.add(t.fighter_a_id).add(t.fighter_b_id);
    }
    await db.query('update cpu_trades set status = $2, effective_week = $3 where id = $1', [t.id, ok && !busy ? 'completed' : 'rejected', ok && !busy ? week + 1 : null]);
  }
  await resolveItems(db, seasonId, week, qs);
  await db.query(`update vote_windows w set status = 'applied' from season_weeks sw
    where sw.season_id=$1 and sw.week_number=$2 and w.season_id=sw.season_id and w.cadence='weekly'
      and w.status='closed' and w.opens_at between sw.starts_at and sw.ends_at`, [seasonId, week]);
  return { blindSwap: swap, entries: entries.length };
}

async function moveFighter(db: Db, fighterId: string, toTeam: string, fromWeek: number, via: 'trade' | 'blind_swap') {
  await db.query('update cpu_team_memberships set to_week = $2 where fighter_id = $1 and to_week is null', [fighterId, fromWeek - 1]);
  await db.query('insert into cpu_team_memberships (cpu_team_id, fighter_id, from_week, joined_via) values ($1,$2,$3,$4)', [toTeam, fighterId, fromWeek, via]);
}

/** Shareholders of team A propose swapping one of their fighters for one of team B's. Both teams vote in the weekly window. */
export async function proposeCpuTrade(db: Db, userId: string, input: {
  seasonId: string; fromTeamId: string; toTeamId: string; give: string; get: string; week: number;
}, now: Date) {
  const { seasonId, fromTeamId, toTeamId, give, get, week } = input;
  if (!toTeamId || !give || !get || fromTeamId === toTeamId || give === get) throw new HttpError(400, 'bad_trade');
  const { config } = await one(db, 'select config from seasons where id=$1', [seasonId]);
  if (isSingles(config) || !setting(config, 'votes.trades')) throw new HttpError(409, 'trades_off');
  // Lock in stable order so reciprocal proposals cannot create duplicate ballots.
  const ws = await many(db, `select id,cpu_team_id from vote_windows where season_id=$1 and cadence='weekly'
    and status='open' and cpu_team_id=any($2) and opens_at<=$3 and closes_at>$3 order by id for update`,
    [seasonId, [fromTeamId, toTeamId], now]);
  const a = ws.find(w => w.cpu_team_id === fromTeamId), b = ws.find(w => w.cpu_team_id === toTeamId);
  if (!a || !b || ws.length !== 2) throw new HttpError(409, 'no_open_weekly_window');
  if (!await maybe(db, 'select 1 from vote_eligibility where window_id=$1 and user_id=$2 and shares>0', [a.id,userId]))
    throw new HttpError(403, 'not_a_shareholder');
  const roster = await many(db, `select m.cpu_team_id, f.id, coalesce(f.nickname,c.name) name, t.name team
    from cpu_team_memberships m join cpu_teams t on t.id=m.cpu_team_id join fighters f on f.id=m.fighter_id
    join characters c on c.id=f.character_id where t.season_id=$1 and m.from_week<=$2
    and (m.to_week is null or m.to_week>=$2) and m.fighter_id=any($3)`, [seasonId,week,[give,get]]);
  const x = roster.find(f => f.id === give && f.cpu_team_id === fromTeamId);
  const y = roster.find(f => f.id === get && f.cpu_team_id === toTeamId);
  if (!x || !y) throw new HttpError(400, 'fighter_not_on_team');
  if (await maybe(db, `select 1 from cpu_trades t join vote_questions q on q.id=t.approval_a_question_id
    where q.window_id=any($1) and t.fighter_a_id=any($2) and t.fighter_b_id=any($2)`, [[a.id,b.id],[give,get]]))
    throw new HttpError(409, 'already_proposed');
  const opts = [{ label: 'Reject', value: { approve: false } }, { label: 'Approve', value: { approve: true } }];
  const qa = await addQuestion(db, a.id, 'cpu_trade_approve', `Trade ${x.name} for ${y.name} with ${y.team}?`, opts, { week });
  const qb = await addQuestion(db, b.id, 'cpu_trade_approve', `Trade ${y.name} for ${x.name} with ${x.team}?`, opts, { week });
  return one(db, `insert into cpu_trades (season_id, kind, team_a_id, team_b_id, fighter_a_id, fighter_b_id, approval_a_question_id, approval_b_question_id, status)
    values ($1,'trade',$2,$3,$4,$5,$6,$7,'proposed') returning *`, [input.seasonId, input.fromTeamId, input.toTeamId, input.give, input.get, qa.id, qb.id]);
}
