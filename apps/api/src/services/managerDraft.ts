// Before and after a manager season's draft: computers take the empty seats, and afterwards every owner is dealt items, Pokémon and
// Assist Trophies (docs/manager-mode.md, step M.2). The draft itself is the one fantasy leagues use.

import { randomInt } from 'node:crypto';
import { many, one, type Db } from '../db.js';
import { dealKinds } from '../domain/itemKinds.js';
import { rng } from '../domain/odds.js';
import { castCharacters } from './aiOwners.js';
import { holdable, SUMMON_KINDS } from './summons.js';

/** Accounts of computer owners. Nobody can sign in to one, and lists of people leave them out. */
export const CPU = `like 'cpu:%'`;

export async function fillSeats(db: Db, league: { id: string; max_teams: number }) {
  const taken = new Set((await many(db, 'select seat from fantasy_teams where league_id = $1', [league.id])).map(t => t.seat)), id = league.id.replaceAll('-', '').slice(0, 10);
  for (let seat = 1; seat <= league.max_teams; seat++) {
    if (taken.has(seat)) continue;
    const u = await one(db, `insert into users (auth_subject, handle, display_name) values ($1,$2,$3) on conflict (auth_subject) do update set display_name = excluded.display_name returning id`,
      [`cpu:${league.id}:${seat}`, `cpu_${id}_${seat}`, `Computer ${seat}`]);
    await db.query('insert into fantasy_teams (league_id, user_id, name, waiver_priority, seat, computer) values ($1,$2,$3,$4,$4,true)', [league.id, u.id, `Computer ${seat}`, seat]);
  }
  await castCharacters(db, league.id);
}

/** Takes back what a draft gave, so it can start over: computers leave their seats again. */
export async function emptySeats(db: Db, leagueId: string) {
  await db.query('delete from holdings where league_id = $1', [leagueId]);
  await db.query('delete from spirit_copies where league_id = $1', [leagueId]);
  await db.query('delete from fighter_ages where fighter_id in (select f.id from fighters f join leagues l on l.season_id = f.season_id where l.id = $1)', [leagueId]);
  for (const table of ['week_plans', 'manager_claims']) await db.query(`delete from ${table} where fantasy_team_id in (select id from fantasy_teams where league_id = $1)`, [leagueId]);
  const gone = (await many(db, 'delete from fantasy_teams where league_id = $1 and computer returning user_id', [leagueId])).map(t => t.user_id);
  await db.query(`delete from users where id = any($1) and auth_subject ${CPU}`, [gone]);
}

/** How many of each kind an owner is dealt: two for each of their teams, or fewer where that doesn't go round. */
export const dealSize = (things: number, owners: number, squads: number) => Math.min(2 * squads, Math.floor(things / owners));

/** Every owner gets the same number of items, Pokémon and Assist Trophies. What is left over is free to claim. */
export async function dealThings(db: Db, leagueId: string, now: Date, rand: () => number = rng(randomInt(2 ** 31))) {
  const season = await one(db, 'select s.* from seasons s join leagues l on l.season_id = s.id where l.id = $1', [leagueId]);
  const owners = (await many(db, 'select id from fantasy_teams where league_id = $1 order by draft_slot', [leagueId])).map(t => t.id as string), always = new Set(season.config.alwaysItems ?? []);
  const all = await holdable(db, season.game_id, season.config) as Array<{ id: string; slug: string; kind: string }>;
  for (const kind of ['item', ...SUMMON_KINDS]) {
    const things = all.filter(t => t.kind === kind && !always.has(t.slug)).map(t => ({ t, at: rand() })).sort((a, b) => a.at - b.at).map(x => x.t);
    for (const { owner, thing } of dealKinds(things, owners, dealSize(things.length, owners.length, season.config.manager.squads))) {
      await db.query(`insert into holdings (league_id, fantasy_team_id, item_id, acquired_via, acquired_at) values ($1,$2,$3,'deal',$4)`, [leagueId, owner, thing.id, now]);
    }
  }
}
