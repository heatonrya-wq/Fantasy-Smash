// Hover cards: teams, fantasy teams, fighters, points, rule words and why a control is locked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { scoredCounts, setPoints, type StatLine } from '../../api/src/domain/scoring';
import { FantasyCard, FighterCard, MatchPointsCard, TeamCard, Tip, WeekPointsCard, Why, Word } from '../components/tip';
import { GUIDE, guideRules } from '../components/guide';
import { GLOSSARY, TERMS } from '../lib/terms';
import { fantasyTip, fighterTip, teamTip } from '../lib/tips';
import type { FantasyTeam, Fighter, FighterRow, League, MatchPoints, Standing, Team } from '../lib/types';

const standing = (id: string, name: string, wins: number, losses: number): Standing => ({
  id, name, short_name: name, colors: { primary: '#f00' }, division: 'East 1', conference: 'East', wins, losses, gamesWon: 0, gamesLost: 0, divisionRank: 1, conferenceRank: 1,
});
const rows = [standing('t1', 'Corneria Kings', 6, 2), standing('t2', 'Hyrule Guard', 3, 5)];
const fighterRow = (id: string, name: string, team: string | null, points: number): FighterRow => ({ id, name, slug: name.toLowerCase(), level: 7, picture_url: null, cpu_team_id: team, season_points: points, projection: null });
const fighters = [fighterRow('fox', 'Fox', 't1', 96.5), fighterRow('falco', 'Falco', 't1', 80), fighterRow('marth', 'Marth', 't2', 70), fighterRow('puff', 'Jigglypuff', null, 0)];

test('a CPU team card lists both fighters with levels and points, then chemistry, stages, items and rivals', () => {
  const team = {
    id: 't1', season_id: 's', name: 'Corneria Kings', short_name: 'CK', colors: { primary: '#f00' }, division: 'East 1', conference: 'East', week: 3, logo_url: null, schedule: [],
    fighters: [{ id: 'fox', name: 'Fox', slug: 'fox', level: 8, chemistry: { state: 'penalty', effectiveLevel: 7, handicapMod: 0 } }, { id: 'falco', name: 'Falco', slug: 'falco', level: 7, chemistry: { state: 'penalty', effectiveLevel: 6, handicapMod: 0 } }],
    homePool: [{ id: 'a', name: 'Battlefield', has_hazards: false, source_fighter_id: null }], items: [{ id: 'i', name: 'Ray Gun' }, { id: 'j', name: 'Fan' }],
    rivals: [{ rival_team_id: 't2', name: 'Hyrule Guard', declared_week: 4 }],
  } as Team;
  const d = teamTip(team, rows, fighters);
  assert.equal(d.record, '6–2');
  assert.deepEqual(d.fighters.map(f => [f.name, f.level, f.playsAt, f.points]), [['Fox', 8, 7, 96.5], ['Falco', 7, 6, 80]]);
  const html = renderToStaticMarkup(<TeamCard d={d} />);
  for (const words of ['Corneria Kings', 'East 1 · 6–2 · No. 1 in division', 'Fox', 'L8', 'plays at L7', '96.5 pts', 'New partner: level penalty', 'Battlefield', 'Ray Gun · Fan', 'Hyrule Guard']) assert.ok(html.includes(words), words);
});

test('a fantasy team card shows the owner, record, starters with their CPU teams, and the bench', () => {
  const team = { id: 'ft', user_id: 'u', league_id: 'l', season_id: 's', name: 'FD Crew', handle: 'sam', week: 7, weekPoints: 0, roster: [
    { fighter_id: 'fox', level: 8, name: 'Fox', starter: true, locked: false, weekPoints: null, weekSets: [] },
    { fighter_id: 'marth', level: 7, name: 'Marth', starter: true, locked: false, weekPoints: null, weekSets: [] },
    { fighter_id: 'puff', level: 3, name: 'Jigglypuff', starter: false, locked: false, weekPoints: null, weekSets: [] },
  ] } as FantasyTeam;
  const league = { standings: [{ id: 'ft', wins: 5, losses: 2, ties: 1, pointsFor: 412.25, pointsAgainst: 0 }] } as League;
  const d = fantasyTip(team, league, fighters, rows);
  assert.deepEqual(d.starters.map(f => f.team), ['Corneria Kings', 'Hyrule Guard']);
  assert.deepEqual(d.bench.map(f => [f.name, f.team]), [['Jigglypuff', null]]);
  const html = renderToStaticMarkup(<FantasyCard d={d} />);
  for (const words of ['FD Crew', 'sam · 5–2–1 · 412.3 pts', 'Starting in week 7', 'Bench', 'No team']) assert.ok(html.includes(words), words);
  assert.match(renderToStaticMarkup(<FantasyCard d={{ ...d, starters: [], bench: [] }} />), /Hasn’t drafted yet/);
});

test('a fighter card shows their team, season points, last match and matches won', () => {
  const f = { id: 'fox', season_id: 's', name: 'Fox', character: 'Fox', level: 8, slug: 'fox', picture_url: null, cpu_team_id: 't1', seasonPoints: 31.5, projection: null, career: { games: 0, kos: 0, sds: 0, team_kills: 0 },
    log: [{ set_id: 'a', week: 1, points: 20, avg_game_points: 15, set_win_bonus: 5, games: null }, { set_id: 'b', week: 2, points: 11.5, avg_game_points: 11.5, set_win_bonus: 0, games: null }] } as Fighter;
  const d = fighterTip(f, rows);
  assert.deepEqual([d.record, d.last, d.team?.name], ['1–1', { week: 2, points: 11.5 }, 'Corneria Kings']);
  const html = renderToStaticMarkup(<FighterCard d={d} />);
  for (const words of ['CPU level 8 · Corneria Kings', '31.5 pts', 'Last match, week 2', '11.5 pts', 'Matches won']) assert.ok(html.includes(words), words);
  assert.match(renderToStaticMarkup(<FighterCard d={fighterTip({ ...f, cpu_team_id: null, log: [] }, rows)} />), /no team/);
});

const line = (o: Partial<StatLine>): StatLine => ({ kos: 0, ko_assists: 0, stocks_lost: 0, sds: 0, team_kills: 0, stocks_remaining: 0, damage_dealt: 0, damage_to_partner: 0, spike_kos: 0, item_kos: 0, last_standing: false, game_win: false, ...o });
const games = [line({ kos: 2, sds: 1, stocks_remaining: 2, damage_dealt: 212.4, game_win: true }), line({ kos: 1, ko_assists: 1, damage_dealt: 96.1 })];
const scored = setPoints(games, true);
const match: MatchPoints = { fighter_id: 'fox', avg_game_points: scored.avg_game_points, set_win_bonus: scored.set_win_bonus, total: scored.total,
  games: scored.games.map((g, i) => ({ game: i + 1, total: g.total, items: Object.entries(g.breakdown).map(([key, points]) => ({ key, count: scoredCounts(games[i]!)[key] ?? null, points })) })) };

test('a points card says what every point was for, and the parts make the total', () => {
  const html = renderToStaticMarkup(<MatchPointsCard p={match} title="Fox" />);
  for (const words of ['3 KOs', '+6', '1 SD', '−2', 'win', 'All 2 games', 'Average per game', 'Won the match', `Match points</span><b>${match.total.toFixed(1)}</b>`]) assert.ok(html.includes(words), words);
  assert.doesNotMatch(html, /[a-z]+_[a-z_]+/, 'no raw scoring keys');
  const week = renderToStaticMarkup(<WeekPointsCard name="Fox" week={3} total={match.total + 4} sets={[
    { ...match, set_id: 'a', scheduled_at: '2026-11-18T00:30:00Z', home_name: 'Corneria Kings', away_name: 'Hyrule Guard', home: true },
    { ...match, total: 4, set_win_bonus: 0, set_id: 'b', scheduled_at: '2026-11-19T00:30:00Z', home_name: 'Sky Comets', away_name: 'Corneria Kings', home: false },
  ]} />);
  for (const words of ['Fox · week 3', 'vs Hyrule Guard', 'at Sky Comets', 'averaged over 2 games', '+5 for the win', `Week total</span><b>${(match.total + 4).toFixed(1)}</b>`]) assert.ok(week.includes(words), words);
});

test('a closed card shows only what it wraps, and a locked control can still be reached for its reason', () => {
  assert.equal(renderToStaticMarkup(<Tip card={<b>card</b>}><a href="/x">X</a></Tip>), '<span class="tip-host "><a href="/x">X</a></span>');
  assert.match(renderToStaticMarkup(<Word k="chemistry" />), /<button type="button" class="tip-btn" aria-expanded="false">Chemistry<\/button>/);
  const locked = renderToStaticMarkup(<Why reason="Trading closed after week 8."><button disabled>Accept</button></Why>);
  assert.match(locked, /tabindex="0" aria-label="Trading closed after week 8."/);
  assert.equal(renderToStaticMarkup(<Why reason={false}><button>Accept</button></Why>), '<button>Accept</button>');
});

test('every rule word points at a real How to Play page, and the guide lists the same words', () => {
  const pages = new Set(GUIDE.map(s => s.id));
  for (const t of [...Object.values(TERMS), ...Object.values(GLOSSARY)]) assert.ok(pages.has(t.page), `${t.word} → ${t.page}`);
  const faq = renderToStaticMarkup(<>{GUIDE.find(s => s.id === 'faq')!.body(guideRules(null))}</>);
  for (const t of Object.values(GLOSSARY)) assert.ok(faq.includes(t.meaning.replace(/’/g, '’')), t.word);
});

test('admin settings open the right rule word, and settings without one stay plain', async () => {
  const { settingTerm, term } = await import('../lib/terms');
  const want: Record<string, string> = {
    'playoffRules.homeHandicap': 'Home boost', 'playoffRules.baseHandicap': 'Handicap', 'chemistry.halfHandicap': 'Chemistry', 'votes.stageBan': 'Stage bans and protects',
    'votes.blindSwap': 'Blind swap', 'gameDayVote.opensMinutesBefore': 'Match votes', 'fantasy.waiverOrder': 'Waiver priority', 'fantasy.vetoHours': 'Veto',
    'fantasy.sizes.6.starters': 'Starter', 'fantasy.sizes.6.playoffTeams': 'Fantasy playoffs', 'standings.tiebreak': 'Tiebreakers', 'wildcardsPerConference': 'Wildcard', 'smashBalls': 'Smash Balls',
  };
  for (const [key, word] of Object.entries(want)) assert.equal(term(settingTerm(key)!).word, word, key);
  assert.equal(settingTerm('show.opening'), null);
});

test('a fighter’s card shows the team, partners with level, home stages, items, Pokémon and Assist Trophies', async () => {
  const { fighterCardTip } = await import('../lib/tips');
  const card = {
    id: 'f1', name: 'Roy', character: 'Roy', slug: 'roy', game: 'ultimate', level: 7, picture_url: null, season_points: 55.4, games: 4, games_won: 3,
    team: { id: 't1', name: 'Rocket Boys', short_name: 'RKT', color: '#c00', conference: 'Conference A', division: 'Division A2' },
    partners: [{ id: 'f2', name: 'Marth', slug: 'marth', game: 'ultimate', level: 9 }, { id: 'f3', name: 'Ike', slug: 'ike', game: 'ultimate', level: 6 }],
    home_stages: [{ id: 's1', name: 'Battlefield' }], items: [{ id: 'i1', name: 'Home-Run Bat' }],
    summons: [{ id: 'p1', name: 'Pikachu', kind: 'pokemon' as const }, { id: 'a1', name: 'Knuckle Joe', kind: 'assist' as const }],
  };
  const html = renderToStaticMarkup(<FighterCard d={fighterCardTip(card)} />);
  for (const want of ['Rocket Boys', 'Conference A · Division A2', 'Partners', 'Marth', 'L9', 'Ike', 'Battlefield', 'Home-Run Bat', 'Pokémon', 'Pikachu', 'Assist Trophies', 'Knuckle Joe', '13.9 pts', '3 of 4 games'])
    assert.ok(html.includes(want), want);
  const alone = renderToStaticMarkup(<FighterCard d={fighterCardTip({ ...card, partners: [], items: [], summons: [] })} />);
  assert.ok(!alone.includes('Partner') && !alone.includes('Team items') && !alone.includes('Pokémon'), 'a team of one leaves out what it lacks');
});
