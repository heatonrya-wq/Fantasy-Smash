import { randomUUID } from 'node:crypto';
import { HttpError, many, maybe, one, type Db } from '../db.js';
import { computeStandings } from './matches.js';
import { canHold } from './summons.js';

/** Everything teams can exchange: items, and Pokémon and Assist Trophies in a season where teams have their own. */
export async function exchangeable(db: Db, season: string) {
  const rows = await many(db, `select i.id, i.name, i.slug, i.kind, s.config, o.cpu_team_id owner, t.name team, o.id ownership, o.from_week
    from seasons s join items i on i.game_id = s.game_id
    left join item_ownerships o on o.item_id = i.id and o.season_id = s.id and o.to_week is null
    left join cpu_teams t on t.id = o.cpu_team_id where s.id = $1 order by i.name`, [season]);
  return rows.filter(i => canHold(i.config, i as any));
}

async function windows(db: Db, team: string, user: string, now: Date, lock = false) {
  return many(db, `select w.id, w.cpu_team_id team, w.season_id, w.closes_at, sw.week_number week,
      (select shares from vote_eligibility where window_id = w.id and user_id = $2) shares
    from vote_windows w join season_weeks sw on sw.season_id = w.season_id and w.opens_at between sw.starts_at and sw.ends_at
    join seasons s on s.id = w.season_id
    where w.season_id = (select season_id from cpu_teams where id = $1) and w.cadence = 'weekly'
      and (s.config #>> '{votes,trades}') is distinct from 'false'
      and w.status = 'open' and w.opens_at <= $3 and w.closes_at > $3
    order by w.id ${lock ? 'for update of w' : ''}`, [team, user, now]);
}

export async function itemBoard(db: Db, team: string, user: string, now: Date) {
  const { season_id } = await one(db, 'select season_id from cpu_teams where id = $1', [team]);
  const w = (await windows(db, team, user, now)).find(x => x.team === team);
  const items = await exchangeable(db, season_id);
  const questions = w?.shares ? await many(db, `select q.id, q.prompt, b.option_id choice,
    (select json_agg(json_build_object('id',id,'label',label) order by position) from vote_options where question_id=q.id) options
    from vote_questions q left join ballots b on b.question_id=q.id and b.user_id=$2
    where q.window_id=$1 and q.type='item_roster' order by q.prompt`, [w.id, user]) : [];
  const history = await many(db, `select q.prompt, q.params->>'week' week, q.result->>'outcome' outcome
    from vote_questions q join vote_windows w on w.id=q.window_id
    where w.cpu_team_id=$1 and q.type='item_roster' and w.status='applied'
    order by w.opens_at desc, q.prompt limit 12`, [team]);
  return { items: items.map(({ id, name, kind, owner, team }) => ({ id, name, kind, owner, team })),
    shares: w?.shares ?? 0, closes: w?.closes_at ?? null, questions, history };
}

// Exchanges are one for one, so teams keep whatever number of items an admin gave them.
// Each side votes from its own perspective. Never trust a client-supplied owner.
export async function proposeItems(db: Db, team: string, user: string, give: string, get: string, now: Date) {
  const ws = await windows(db, team, user, now, true);
  const a = ws.find(x => x.team === team);
  if (!a) throw new HttpError(409, 'window_closed');
  if (!a.shares) throw new HttpError(403, 'not_a_shareholder');
  const items = await exchangeable(db, a.season_id);
  const from = items.find(i => i.id === give), to = items.find(i => i.id === get);
  if (!from || from.owner !== team || !to || to.owner === team) throw new HttpError(400, 'invalid_item_pair');
  if (from.kind !== to.kind) throw new HttpError(400, 'different_kind'); // a Pokémon for a Pokémon
  const b = ws.find(x => x.team === to.owner);
  if (to.owner && !b) throw new HttpError(409, 'window_closed');
  if (await maybe(db, `select id from vote_questions where type='item_roster' and window_id=$1
      and params->>'give'=$2 and params->>'get'=$3`, [a.id, give, get]))
    throw new HttpError(409, 'already_proposed');

  const proposal = randomUUID();
  async function ask(window: string, outgoing: typeof from, incoming: typeof to, primary: boolean) {
    const prompt = `Exchange ${outgoing.name} for ${incoming.name} ${incoming.team ? 'with ' + incoming.team : 'from waivers'}?`;
    const params = { week: a.week, proposal, primary, give: outgoing.id, get: incoming.id, other: incoming.owner,
      source: outgoing.ownership, target: incoming.ownership };
    const q = await one(db, `insert into vote_questions (window_id,type,prompt,params)
      values ($1,'item_roster',$2,$3) returning id`, [window, prompt, params]);
    await db.query(`insert into vote_options (question_id,label,value,position) values
      ($1,'Reject','{"approve":false}',0),($1,'Approve','{"approve":true}',1)`, [q.id]);
    return q.id;
  }
  const questionId = await ask(a.id, from, to, true);
  if (b) await ask(b.id, to, from, false);
  return { questionId };
}

export async function resolveItems(db: Db, season: string, week: number, questions: any[]) {
  const qs = questions.filter(q => q.type === 'item_roster');
  if (!qs.length) return;
  const priority = (await computeStandings(db, season, week)).reverse().map(t => t.id);
  const pairs = new Map(qs.filter(q => !q.params.primary).map(q => [q.params.proposal, q]));
  const approvals = (q: any) => q?.result?.value?.approve ? Number(q.result.totals[q.result.optionId]) : 0;
  const plans = qs.filter(q => q.params.primary).map(q => {
    const p = q.params, other = pairs.get(p.proposal);
    return { q, p, other, support: approvals(q) + approvals(other) };
  });
  // Bilateral deals first. Waivers use standings before vote weight.
  plans.sort((a, b) => Number(!!b.other) - Number(!!a.other) ||
    (!a.other ? priority.indexOf(a.q.cpu_team_id) - priority.indexOf(b.q.cpu_team_id) : 0) ||
    b.support - a.support || a.q.id.localeCompare(b.q.id));

  await db.query('select id from seasons where id=$1 for update', [season]);
  const owned = await many(db, `select * from item_ownerships where season_id=$1 and to_week is null
    order by item_id for update`, [season]);
  const moved = new Set<string>(), possible = new Set((await exchangeable(db, season)).map(i => i.id));
  for (const { q, p, other } of plans) {
    const team = q.cpu_team_id;
    const source = owned.find(i => i.item_id === p.give), target = owned.find(i => i.item_id === p.get);
    const current = source?.id === p.source && source.cpu_team_id === team && source.from_week <= week &&
      possible.has(p.get) && (p.other ? target?.id === p.target && target.cpu_team_id === p.other && target.from_week <= week : !target);
    let outcome = 'rejected';
    if (approvals(q) && (!p.other || (other?.cpu_team_id === p.other && approvals(other)))) {
      if (!current) outcome = 'roster changed';
      else if (moved.has(p.give) || moved.has(p.get)) outcome = 'item already taken';
      else {
        await db.query('update item_ownerships set to_week=$2 where id=any($1::uuid[])', [[p.source, p.target], week]);
        const assign = (item: string, owner: string) => db.query(`insert into item_ownerships
          (season_id,item_id,cpu_team_id,from_week) values ($1,$2,$3,$4)`, [season, item, owner, week + 1]);
        await assign(p.get, team);
        if (p.other) await assign(p.give, p.other);
        moved.add(p.give).add(p.get);
        outcome = 'completed';
      }
    }
    await db.query(`update vote_questions set result=result || jsonb_build_object('outcome',$2::text), applied_at=now()
      where id=any($1::uuid[])`, [[q.id, other?.id], outcome]);
  }
}
