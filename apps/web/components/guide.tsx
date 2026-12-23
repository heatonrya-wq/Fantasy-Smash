// The How to Play guide. Match rules come from the season's settings; scoring and league sizes from the API's own rules,
// so those can't drift. Everything else is written by hand: update it when a rule changes.
import Link from 'next/link';
import { seasonAtOnce } from '../../api/src/domain/teamSize';
import type { ReactNode } from 'react';
import { mondayOf } from '../../api/src/domain/seasonRules';
import { leagueDefaults } from '../../api/src/domain/leagueRules';
import { bracketShape, cutFor, hasChemistry, overallSeedOrder, playoffSeeds, TIEBREAKS, type Row } from '../../api/src/domain/cpuLeague';
import { gamePoints, setPoints, V1_SET_WIN_BONUS, V1_WEIGHTS, type StatLine, type Weights } from '../../api/src/domain/scoring';
import { hasFeature, missingFeatures } from '../lib/game-features';
import { SUMMONS, summonsOf } from '../lib/summons';
import { inWords, whoGetsIn } from '../lib/seeds';
import { GLOSSARY } from '../lib/terms';
import type { Season } from '../lib/types';

const RULES = {
  stocks: 4, timerMinutes: 8, teamAttack: true, bestOfRegular: 3, bestOfPlayoff: 5, levelRange: [5, 9], slotTimesEt: ['19:00', '19:30', '20:00'],
  gameDayVote: { opensMinutesBefore: 15, closesMinutesBefore: 2 }, itemFrequencyDefault: 'medium',
};
export const Table = ({ head, rows }: { head: string[]; rows: ReactNode[][] }) => (
  <div className="table-wrap guide-table" tabIndex={0} role="region" aria-label={head.join(', ')}><table>
    <thead><tr>{head.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
    <tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody>
  </table></div>
);
export const Note = ({ title, children }: { title: string; children: ReactNode }) => <div className="guide-callout"><b>{title}</b>{children}</div>;
export const Ask = ({ q, children }: { q: string; children: ReactNode }) => <details><summary>{q}</summary><p>{children}</p></details>;
export const To = ({ s, children }: { s: string; children: ReactNode }) => <Link href={`/about/${s}`}>{children}</Link>;

interface Game { name: string; fighters: string; teams: number; size: number; stages: number; nights: Array<[string, number]>; extra?: (r: GuideRules) => ReactNode }
const NIGHTS: Game['nights'] = [['Wednesday and Thursday', 2], ['Friday to Sunday', 3]];
const TRIOS = { teams: 13, size: 3, stages: 3, nights: NIGHTS } as const;
const smashBalls = (r: GuideRules) => `Any team can use Smash Balls. The home team${r.season?.config.manager ? '’s owner can' : '’s fans can vote to'} turn them off before each match.`;
/** What differs between games' seasons. The guide describes the season you are looking at. */
const GAMES: Record<string, Game> = {
  melee: { name: 'Melee', fighters: '26 fighters, one of each Melee character. Zelda and Sheik are separate, and Ice Climbers count as one fighter', teams: 13, size: 2, stages: 2, nights: NIGHTS },
  ssb64: { name: 'Smash 64', fighters: '12 fighters, one of each Smash 64 character', teams: 6, size: 2, stages: 1, nights: NIGHTS },
  'smash-remix': { name: 'Smash Remix', fighters: '39 fighters', ...TRIOS },
  brawl: { name: 'Brawl', fighters: '39 fighters', ...TRIOS, extra: r => <Note title="Brawl: Smash Balls, unless the home side says no"><p>{smashBalls(r)} Fighters keep their own form all match. Each of Pokémon Trainer’s three Pokémon is a fighter of its own.</p></Note> },
  'project-m': { name: 'Project M', fighters: '39 of its 41 fighters: Toon Link and Zero Suit Samus sit out', ...TRIOS, extra: r => <Note title="Project M"><p>This is version 3.6. {smashBalls(r)} Fighters keep their own form all match.</p></Note> },
  smash4: { name: 'Smash 4 for Wii U', fighters: '39 fighters', ...TRIOS, extra: r => <Note title="Smash 4: Smash Balls, unless the home side says no"><p>{smashBalls(r)} Stages are always in their normal form.</p></Note> },
  'smash4-3ds': { name: 'Smash 4 for 3DS', fighters: '39 fighters, the same ones as in the Wii U seasons', ...TRIOS, stages: 2, extra: r => <Note title="Smash 4 for 3DS"><p>{smashBalls(r)}</p></Note> },
  ultimate: { name: 'Ultimate', fighters: '96 fighters', teams: 32, size: 3, stages: 3, nights: [['Every night', 4], ['Four nights a week', 5]], extra: r => <Note title="Ultimate: Smash Balls and Mii Fighters"><p>{smashBalls(r)}</p>
    <p>Each Mii build is a fighter of its own: Knuckles, Bomberman and Shantae (Mii Brawler), Arthur, Dante and Dragonborn (Mii Swordfighter), and X, Sans, Cuphead and Doom Slayer (Mii Gunner). So are Pokémon Trainer’s three Pokémon, Pyra and Mythra.</p></Note> },
};
interface Own { matchDays?: number[]; managerDraft?: { earlyRounds?: number; earlySeconds?: number; laterSeconds?: number }; matchesPerWeek?: number; lineup?: { together?: boolean; who?: string; playAll?: boolean }; playoffs?: { bracket?: string }; standings?: { tiebreak?: string }; fantasy?: { waivers?: string; waiverHour?: number; waiverOrder?: string; tradeDeadlineWeek?: number; vetoHours?: number; vetoes?: number | null; sizes?: Record<string, { rosterSize?: number; starters?: number; playoffTeams?: number }> } }
export type GuideRules = typeof RULES & Own & { season: Season | null; game: Game; gameId: string; weeks: number; perWeek: number; days: number[]; items: number; conferences: number[][] };
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const USUAL: Record<string, number[][]> = { ultimate: [[4, 4, 4, 4], [4, 4, 4, 4]], ssb64: [[3], [3]] };
export const and = (words: string[]) => words.join(', ').replace(/, ([^,]*)$/, ' and $1');
export const guideRules = (season: Season | null): GuideRules => {
  const gameId = season && GAMES[season.game_id] ? season.game_id : 'melee';
  const usual = GAMES[gameId]!, own = (season?.config ?? {}) as Own & { slotTimesEt?: string[] }, shape = season?.shape;
  const teams = shape?.teams ?? usual.teams, size = shape?.size || usual.size, usualDays = gameId === 'ultimate' ? [0, 1, 2, 3, 4, 5, 6] : [2, 3, 4, 5, 6], days = own.matchDays ?? usualDays, perWeek = own.matchesPerWeek ?? 2;
  const slots = own.slotTimesEt?.length ?? (gameId === 'ultimate' ? 5 : 3), most = Math.min(slots, Math.ceil(teams * perWeek / 2 / days.length));
  // A season with its own teams or calendar says how many matches a night has at most. The others keep their usual nights.
  const nights: Game['nights'] = teams === usual.teams && perWeek === 2 && days.join() === usualDays.join() ? usual.nights : [[days.length === 7 ? 'Every night' : and(days.map(d => DAY_NAMES[d]!)), most]];
  return {
    ...RULES, ...season?.config, season, gameId, weeks: season?.regular_weeks ?? 12, perWeek, days, items: shape ? shape.items : 2, conferences: shape?.conferences ?? USUAL[gameId] ?? [[4, 3], [3, 3]],
    game: { ...usual, teams, size, stages: shape?.stages || usual.stages, nights, fighters: teams * size === usual.teams * usual.size ? usual.fighters : `${teams * size} fighters` },
  };
};

const day = (date: string) => new Date(`${date.slice(0, 10)}T00:00:00Z`)
  .toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' });
/** "19:00" as 7:00 PM. Times from 24:00 are after midnight. */
const clock = (time: string) => { const [h, m] = time.split(':'); return `${+h! % 12 || 12}:${m} ${+h! % 24 < 12 ? 'AM' : 'PM'}`; };
/** The first few match times of a night, or all of them. */
const times = (r: GuideRules, count = r.slotTimesEt.length) => r.slotTimesEt.slice(0, count).map(clock).join(', ').replace(/, ([^,]*)$/, ' and $1').replace(/ PM(?=.* PM)/g, '').replace(/ AM(?=.* AM)/g, '') + ' ET';
const daily = (r: GuideRules) => r.fantasy?.waivers === 'day' && `${clock(`${r.fantasy.waiverHour ?? 10}:00`)} ET`;
export const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** Teams' own Pokémon and Assist Trophies, in seasons that have them. */
function Summons({ r }: { r: GuideRules }) {
  const on = summonsOf(r.season);
  if (!on.length) return null;
  const names = on.map(o => SUMMONS[o.kind].many).join(' and '), dealt = on.map(o => `${inWords(o.each)} ${o.each === 1 ? SUMMONS[o.kind].one : SUMMONS[o.kind].many}`).join(' and ');
  return <>
    <h3>{names}</h3>
    <ul>
      <li>Each {side(r)} is dealt {dealt} at random before the season. No two {side(r)}s have the same one.</li>
      <li><b>When a fighter opens {on.map(o => SUMMONS[o.kind].from).join(' or ')}, one of {alone(r) ? 'its own' : 'its own team’s'} comes out.</b></li>
      <li>{on.map(o => (o.kind === 'pokemon' ? 'Poké Balls' : 'Assist Trophies')).join(' and ')} appear in every match, and either {side(r)} can open them.</li>
      <li>{alone(r) ? 'Fighters' : 'Teams'} swap them through <To s="voting">weekly votes</To>.</li>
    </ul>
  </>;
}

const signed = (n: number) => (n > 0 ? `+${n}` : `−${-n}`);

const STATS: Record<keyof Weights, [string, string]> = {
  game_win: ['Game win', 'Both partners get it'],
  ko: ['Knockout', 'For whoever landed the last hit on an opponent'],
  ko_assist: ['Assist', 'You damaged that stock, but your partner got the knockout'],
  stock_lost: ['Stock lost', 'However it happened'],
  sd: ['Self-destruct', 'No one else caused it. You lose the stock as well'],
  team_kill: ['Knocking out your partner', 'For the fighter who did it. The partner still loses the stock'],
  stock_remaining: ['Each stock you have left', 'Counted at the end of the game'],
  damage_per_100: ['Each 100% damage to opponents', 'Part of 100% counts for part of the points'],
  partner_damage_per_100: ['Each 100% damage to your partner', 'Part of 100% counts here too'],
  spike_ko: ['Spike or meteor knockout', 'Sends them down through the bottom. Extra, on top of the knockout'],
  item_ko: ['Item knockout', 'Extra, on top of the knockout'],
  shutout: ['Shutout', 'Your team wins without losing a stock. Both partners get it'],
  comeback: ['Comeback', 'Your team wins after being down to one stock between you while the opponents had two or more. Both partners get it'],
  last_standing: ['Last one standing', 'You are the only fighter left at the end'],
};
const SOLO: Partial<Record<keyof Weights, string>> = {
  game_win: 'For the fighter who wins it', shutout: 'You win without losing a stock', comeback: 'You win after being down to one stock while the opponent had two or more',
};
const SIZES: Array<[string, number]> = [['2', 2], ['3', 3], ['4', 4], ['5 or 6', 6], ['7 or 8', 8], ['9', 9], ['10 to 12', 12]];
const playoffText = (teams: number, w: number) => (({
  0: `None. The best record after week ${w} wins`, 2: `Top 2: one final in week ${w}`,
  3: `Top 3: weeks ${w - 1} and ${w}. First place skips to the final`, 4: `Top 4: weeks ${w - 1} and ${w}`,
}) as Record<number, string>)[teams];
/** League sizes, one row for those that share their rules. A season with its own sizes lists them all. */
const leagueSizes = (r: GuideRules) => (r.fantasy?.sizes ? Array.from({ length: 11 }, (_, i): [string, number] => [String(i + 2), i + 2]) : SIZES)
  .map(([label, n]) => ({ label, ...leagueDefaults(n, r.weeks, { ...leagueDefaults(n), ...r.fantasy?.sizes?.[n] }) }));
/** The playoffs of a season like this one: how many teams, rounds and byes. */
function finals(r: GuideRules) {
  const rows = r.conferences.flatMap((divisions, c) => divisions.flatMap((n, d) => Array.from({ length: n }, (_, i) => ({ id: `${c}.${d}.${i}`, conference: `${c}`, division: `${c}.${d}`, divisionRank: i + 1 })))) as unknown as Row[];
  const usual = r.gameId === 'ultimate' ? 0 : 1, cut = { ...cutFor(r.season?.config), wildcards: r.season?.config.wildcardsPerConference ?? usual }, teams = overallSeedOrder(rows, playoffSeeds(rows, cut), cut).length;
  return { cut, teams, ...bracketShape(teams), divisions: r.conferences.flat().length };
}
/** Who gets into the playoffs, how they are seeded and who skips the first round. */
export function whoPlays(r: GuideRules) {
  const { cut, teams, byes, divisions } = finals(r);
  return <>
    <li>These get in: {whoGetsIn(cut, divisions).replace(/^The/, 'the')}. {cut.seeding === 'record' ? 'Seeds go by record alone.' : cut.from === 'divisions' && !cut.wildcards ? 'Seeds go by record.' : 'Division winners get the best seeds, then the others by record.'}</li>
    {byes > 0 && <li>{byes === 1 ? 'Seed 1 skips' : byes === 2 ? 'Seeds 1 and 2 skip' : `Seeds 1 to ${byes} skip`} the first round. In it, {and(Array.from({ length: (teams - byes) / 2 }, (_, i) => `${byes + 1 + i} plays ${teams - i}`))}.</li>}
    <li>{r.playoffs?.bracket === 'fixed' ? `${alone(r) ? 'Fighters' : 'Teams'} stay in their part of the bracket.` : `In every round, the best ${side(r)} left plays the worst.`}</li>
  </>;
}

/** A season without teams: every fighter competes alone, one against one. */
const alone = (r: GuideRules) => r.game.size === 1;
/** Chemistry and blind swaps are only in seasons that turn them on. */
const chemistryOn = (r: GuideRules) => hasChemistry(r.season?.config.chemistry);
const blindSwaps = (r: GuideRules) => r.season?.config.votes?.blindSwap === true;
/** How many of a team are in a game together. */
const atOnce = (r: GuideRules) => Math.min(r.game.size, seasonAtOnce(r, r.gameId));
const against = (r: GuideRules) => `${inWords(atOnce(r))} against ${inWords(atOnce(r))}`;
const side = (r: GuideRules) => (alone(r) ? 'fighter' : 'team');
/** Points that need a teammate. */
const WITH_PARTNER = ['ko_assist', 'team_kill', 'partner_damage_per_100', 'last_standing'];
/** Whether teams send different fighters each game, and whether they then play every game of a match. */
const turns = (r: GuideRules) => r.game.size > atOnce(r) && r.lineup?.who !== 'first';
const playsAll = (r: GuideRules) => turns(r) && r.lineup?.playAll !== false;
const often = (r: GuideRules) => (r.perWeek === 2 ? 'twice' : `${inWords(r.perWeek)} times`);
/** With more than two on a team, a partner is a teammate. */
const mates = (r: GuideRules, text: string) => (r.game.size < 3 ? text : text.replace('Both partners get it', 'Every teammate in the game gets it').replace('your partner', 'a teammate').replace('The partner', 'The teammate'));
const TIES: Record<string, string> = { h2h: 'Results between the tied teams', diff: 'Games won minus games lost', won: 'Games won' };
const line = (o: Partial<StatLine>): StatLine => ({
  kos: 0, ko_assists: 0, stocks_lost: 0, sds: 0, team_kills: 0, stocks_remaining: 0, damage_dealt: 0, damage_to_partner: 0, spike_kos: 0, item_kos: 0,
  last_standing: false, game_win: false, ...o,
});
const GAME_1 = line({ game_win: true, kos: 3, ko_assists: 1, stocks_lost: 2, stocks_remaining: 2, damage_dealt: 240, damage_to_partner: 20, item_kos: 1 });
const GAME_2 = line({ game_win: true, kos: 1, ko_assists: 2, stocks_lost: 3, sds: 1, stocks_remaining: 1, damage_dealt: 180 });

export interface GuideSection { id: string; label: string; tag: string; title: string; body: (r: GuideRules) => ReactNode }

export const GUIDE: GuideSection[] = [
  {
    id: 'overview', label: 'Overview', tag: 'START HERE', title: 'How Fantasy Smash works',
    body: r => <>
      <div className="guide-pair">
        <section><span className="guide-label">THE FIGHTER LEAGUE</span><h3>{alone(r) ? 'One against one' : atOnce(r) > 2 ? 'Team matches' : 'Doubles matches'}</h3><p>In {r.season?.name ?? r.game.name}, {alone(r) ? `${r.game.teams} ${r.game.name} fighters compete, each on their own` : <>{r.game.teams * r.game.size} {r.game.name} fighters form {r.game.teams} {atOnce(r) > 2 ? '' : 'doubles '}teams{r.game.size > 2 && ` of ${inWords(r.game.size)}${turns(r) ? `, and a different ${inWords(atOnce(r))} play each game` : ''}`}</>}. CPUs control them in a {r.weeks}-week season.</p></section>
        <section><span className="guide-label">YOUR FANTASY LEAGUE</span><h3>Weekly matchups</h3><p>You face one other owner each week. Whoever scores more points wins the matchup.</p></section>
      </div>
      <h3>Your fighters give you votes</h3>
      <p>Every fighter on your roster makes you a shareholder in that fighter{!alone(r) && (r.game.size > 2 ? '’s team' : '’s doubles team')}. Shareholders from all fantasy leagues vote together on {alone(r) ? 'items, songs and rivals' : 'stages, items, trades and rivals'}. </p>
      <h3>The season in five steps</h3>
      <ol>
        <li><b>Join a league</b> or start one with friends. <To s="getting-started">How to start</To></li>
        <li><b>Draft your fighters</b> before the season starts.</li>
        <li><b>Set your lineup</b> every week. <To s="your-week">Your week</To></li>
        <li><b>Vote</b> for the {alone(r) ? 'fighters' : 'teams'} you hold shares in. <To s="voting">Voting</To></li>
        <li><b>Watch the matches</b> live, {r.days.length === 7 ? 'every night' : r.days.join() === '2,3,4,5,6' ? 'Wednesday to Sunday' : `on ${and(r.days.map(d => DAY_NAMES[d]!))}`}. <To s="watching">Match nights</To></li>
      </ol>
      {r.season?.phase === 'drafting' && <Note title={`${r.season.name} is next`}><p>The first match is on {day(r.season.starts_on)}. Create or join a league, and draft, before week 1 opens at midnight ET as {day(mondayOf(r.season.starts_on.slice(0, 10))!)} begins.</p></Note>}
    </>,
  },
  {
    id: 'getting-started', label: 'Leagues & the draft', tag: 'BEFORE THE SEASON', title: 'Joining a league and drafting fighters',
    body: r => <>
      <ol>
        <li><b>Create an account.</b> You need a verified email to vote.</li>
        <li><b>Join or create a league.</b> On <Link href="/leagues">Leagues</Link>, open a public league or enter an invite code. You can play in several leagues. A league has 2 to 12 owners, and each fighter belongs to one of them.</li>
        <li><b>Name your team.</b> You can leave a league until its draft starts.</li>
      </ol>
      <p>Leagues open before the season and close when week 1 begins{r.season?.phase === 'drafting' ? `, at midnight ET as ${day(mondayOf(r.season.starts_on.slice(0, 10))!)} begins` : ''}. Nobody can join after their league’s draft starts.</p>
      <h3>How the draft works</h3>
      <ul>
        <li>It starts at the time the commissioner set, or when they press Start. The league needs at least two teams.</li>
        <li>The order is drawn at random. It reverses each round.</li>
        <li>You normally have 90 seconds for each pick.</li>
        <li>If your time runs out, you get the first fighter left in your <b>queue</b>, or the highest level still available.</li>
      </ul>
      <h3>Roster sizes</h3>
      <Table head={['Owners', 'Roster', 'Starters', 'Fantasy playoffs']} rows={leagueSizes(r).map(d => [d.label, d.rosterSize, d.starters, playoffText(d.playoffTeams, r.weeks)])} />
      <p>The sizes follow the number of teams that actually draft.</p>
    </>,
  },
  {
    id: 'your-week', label: 'Your week', tag: 'PLAYING EACH WEEK', title: 'Weekly lineups and matchups',
    body: r => <>
      <h3>When things happen</h3>
      <Table head={['When (Eastern)', 'What happens']} rows={[
        ['Monday, 12:00 AM', 'The week starts. Weekly team votes open.'],
        ['Before your fighter’s first match', 'Your last chance to start or bench that fighter.'],
        ...r.game.nights.map(([when, count]) => [when, r.game.nights.length === 1 ? `Up to ${inWords(count)} matches: ${times(r, count)}.` : `${capital(inWords(count))} matches: ${times(r, count)}.`]),
        [`${r.gameDayVote.opensMinutesBefore} to ${r.gameDayVote.closesMinutesBefore} minutes before each match`, `Match votes are open for the two ${alone(r) ? 'fighters' : 'teams'} playing.`],
        ['Sunday, 11:59 PM', 'The week ends and weekly votes close. Once every match is played, matchups become final, waiver claims run, and what the weekly votes decided takes effect.'],
      ]} />
      <h3>Your lineup</h3>
      <ul>
        <li>Only starters score.</li>
        <li>Every {alone(r) ? 'fighter' : 'doubles team'} plays {often(r)} a week, on different days when there are enough, so each starter normally has {inWords(r.perWeek)} matches.</li>
        <li>A fighter <b>locks when their first match of the week starts</b>. After that you can’t start or bench them until next week.</li>
        <li>If you do nothing, last week’s starters play again. Empty places are filled from your bench, highest level first.</li>
        <li>You must start the full number of fighters.</li>
      </ul>
      <h3>Winning the week</h3>
      <p>The owner whose starters score more points that week wins the matchup. A tie counts as half a win. In a league with an odd number of owners, one owner has no opponent each week.</p>
      <p>League standings go by record first, then by total points scored.</p>
    </>,
  },
  {
    id: 'scoring', label: 'Scoring', tag: 'POINTS', title: 'How fighters score',
    body: r => {
      const solo = alone(r), without = (g: typeof GAME_1) => (solo ? { ...g, ko_assists: 0, damage_to_partner: 0 } : g), [one, two] = [without(GAME_1), without(GAME_2)], set = setPoints([one, two], true);
      return <>
        <div className="guide-formula">Match points = average points per game + {V1_SET_WIN_BONUS} if {solo ? 'you' : 'your team'} won the match</div>
        <Table head={['In each game', 'Points', 'Details']} rows={(Object.keys(V1_WEIGHTS) as Array<keyof Weights>).filter(k => V1_WEIGHTS[k] && !(solo && WITH_PARTNER.includes(k))).map(k => [mates(r, STATS[k][0]), <b key={k}>{signed(V1_WEIGHTS[k])}</b>, solo ? SOLO[k] ?? STATS[k][1] : mates(r, STATS[k][1])])} />
        <Note title={`A worked example: ${set.total} points`}>
          <p><b>Game 1, won:</b> 3 knockouts, one with an item, {!solo && '1 assist, '}2 stocks left{solo ? ' and' : ','} 240% damage to {solo ? 'the opponent' : `opponents and 20% to a ${r.game.size > 2 ? 'teammate' : 'partner'}`}. That is {gamePoints(one).total} points.</p>
          <p><b>Game 2, won:</b> 1 knockout, {!solo && '2 assists, '}1 self-destruct, 1 stock left and 180% damage. That is {gamePoints(two).total} points.</p>
          <p>The average is {set.avg_game_points}. Winning the match adds {V1_SET_WIN_BONUS}.</p>
        </Note>
        <h3>Who gets the knockout?</h3>
        <ul>
          <li>The last opponent to hit the fighter gets it, even if the fighter then falls on the way back.</li>
          <li>A fighter who recovers from a hit and later falls has self-destructed. So has one killed by the stage with no opponent to blame.</li>
          {!solo && <li>{r.game.size > 2 ? 'Two teammates' : 'Both partners'} can earn from one knockout: one gets the knockout, the other the assist.</li>}
        </ul>
        <p>Scores can go below zero.</p>
      </>;
    },
  },
  {
    id: 'roster-moves', label: 'Waivers & trades', tag: 'CHANGING YOUR ROSTER', title: 'Waiver claims and trades',
    body: r => <>
      <h3>Waivers: claiming a free fighter</h3>
      <ul>
        <li>Choose a free fighter, and who to release if your roster is full. Nobody sees your claims until one succeeds.</li>
        <li>{daily(r) ? `Claims run every day at ${daily(r)}, and when the week ends. If either fighter has played this week, the claim waits until it ends.` : 'Claims run once a week, after Sunday’s last match and before the next lineups lock.'}</li>
        {r.fantasy?.waiverOrder === 'standings' ? <li>If two owners want the same fighter, the one with the worst record gets them.</li> : <>
          <li>If two owners want the same fighter, the one higher in the waiver order gets them. The order starts as the draft order reversed.</li>
          <li>Each time you win a claim, you move to the back of the order.</li></>}
        <li>Your own claims are tried in the order you made them. A released fighter is free for the next claim.</li>
      </ul>
      <h3>Trades with other owners</h3>
      <ul>
        <li>Offer any of your fighters for <b>the same number</b> of theirs.</li>
        {r.fantasy?.vetoHours !== 0 && <li>After they accept, the other owners have {r.fantasy?.vetoHours ?? 24} hours to object. The trade is blocked if {r.fantasy?.vetoes ? inWords(r.fantasy.vetoes) : 'more than half'} of them do. Leagues of two or three owners skip this.</li>}
        <li>If a fighter in the trade has already played this week, the trade waits until the week is over. Points already earned stay where they were earned.</li>
        <li>A new fighter takes the lineup place of the one you gave up.</li>
        <li>The last week for trades is normally <b>week {r.fantasy?.tradeDeadlineWeek ?? 8}</b>. Waivers stay open until your league’s season ends.</li>
      </ul>
    </>,
  },
  {
    id: 'fighter-league', label: 'The fighter league', tag: 'THE SEASON', title: 'The fighter season',
    body: r => <>
      <Table head={['Match rule', r.season?.name ?? 'This season']} rows={[
        ['Fighters', alone(r) ? `${r.game.fighters}. There are no teams` : `${r.game.fighters}. They form ${r.game.teams} teams of ${inWords(r.game.size)}`],
        ['CPU levels', `Drawn at random from ${r.levelRange[0]} to ${r.levelRange[1]} before the season, then fixed`],
        ['Format', alone(r) ? 'One against one' : `${capital(against(r))}. Partners ${r.teamAttack ? 'can' : 'can’t'} hit each other`],
        ['Each game', `${r.stocks} stocks, ${r.timerMinutes} minutes`],
        ['Regular matches', `${playsAll(r) ? `All ${r.bestOfRegular} games are played` : `Best of ${r.bestOfRegular} games`}`],
        ['Playoff matches', `Best of ${r.bestOfPlayoff} games`],
        ['If time runs out', `The ${side(r)} with more stocks wins. If those are equal, the ${side(r)} with less damage wins`],
      ]} />
      {missingFeatures(r.gameId).length > 0 && <Note title={`Not in ${r.game.name} yet`}><ul>{missingFeatures(r.gameId).map(what => <li key={what}>{what}</li>)}</ul></Note>}
      {r.game.size > atOnce(r) && !turns(r) && <Note title={`Teams of ${inWords(r.game.size)}`}><p>Each game is {against(r)}, and each team’s first {inWords(atOnce(r))} fighters play every game. The others don’t play or score points unless the team’s order changes.</p></Note>}
      {turns(r) && <Note title={`Teams of ${inWords(r.game.size)}`}><p>Each game is {against(r)}, so teammates take turns, and over the season everyone plays equally often. {playsAll(r) ? <>A regular match always plays all {inWords(r.bestOfRegular)} games{r.game.size === 3 && r.bestOfRegular === 3 && ', so every fighter plays two of them'}, and the team that wins more games wins the match. </> : 'A match stops once a team has won enough games. '}Playoff matches stop once a team has won. A fighter’s match points are the average of the games they played.</p></Note>}
      {r.game.extra?.(r)}
      <h3>The schedule</h3>
      <p>The regular season is {r.weeks} weeks. Each {side(r)} plays {often(r)} a week: {r.weeks * r.perWeek} matches, half at home and half away. That makes {r.game.teams * r.perWeek / 2 * r.weeks} matches.</p>
      <h3>Conferences and divisions</h3>
      <p>{(() => {
        const all = r.conferences.flat(), few = Math.min(...all), many = Math.max(...all);
        return `There ${r.conferences.length === 1 ? 'is one conference' : `are ${inWords(r.conferences.length)} conferences`} with ${all.length === 1 ? 'one division' : `${inWords(all.length)} divisions in all`}. ${few === many ? `Each division has ${inWords(few)} ${side(r)}s` : `Divisions have ${inWords(few)} to ${inWords(many)} ${side(r)}s`}.`;
      })()}</p>
      <h3>How {side(r)}s are ranked</h3>
      <ol><li>Matches won</li>{r.season?.config.manager && <li>Fantasy points</li>}{(r.standings?.tiebreak ?? TIEBREAKS[0]!).split(',').map(k => <li key={k}>{TIES[k]}</li>)}</ol>
    </>,
  },
  {
    id: 'stages-items', label: 'Stages, items & home', tag: 'MATCH CONDITIONS', title: 'Stages, items and home advantage',
    body: r => <>
      <h3>Home stages</h3>
      <ul>
        {alone(r) ? <li>Every fighter has a home stage. Some share one.</li> : <><li>Every team has {inWords(r.game.stages)} home stage{r.game.stages !== 1 && 's'}, and no two teams share one.</li></>}
        <li>{alone(r) ? 'In the regular season every game is on the home fighter’s stage. One with several home stages plays on them at random.' : 'In the regular season every game is on one of the home team’s stages. Each game’s stage is drawn at random, so one can come up twice.'}</li>
        <li>{r.game.stages < 2 && 'With more than one home stage: '}Before the match, the visitors vote to ban a home stage and the home side votes to protect one. A protected stage can’t be banned.</li>
        <li>The stage stays secret until the game loads.</li>
        {!alone(r) && <li>Stages belong to the team. They stay when a fighter moves.</li>}
      </ul>
      <h3>The home boost</h3>
      <p>{(!hasFeature(r.gameId, 'boosts') || !hasFeature(r.gameId, 'teamItems')) && <>{r.game.name} doesn’t have all of this yet. See <To s="fighter-league">The fighter league</To>. </>}Home fighters send opponents a little farther and fly a little less far themselves. In the playoffs it goes to whichever {side(r)} is hosting that game.</p>
      <h3>Items</h3>
      <ul>
        <li>{r.items ? <>Each {side(r)} starts with {inWords(r.items)} item{r.items !== 1 && 's'}.</> : 'There aren’t enough items to go round, so nobody starts with one.'} Items nobody owns wait on waivers.</li>
        <li>Both {side(r)}s’ items appear in their match, {r.items === 2 ? 'so up to four kinds' : 'however many they own'}. {summonsOf(r.season).length ? '' : 'No others do.'}</li>
        <li><b>Only the {side(r)} that owns an item can pick it up and use it.</b>{!alone(r) && ' It can still hit anyone, teammates included.'}</li>
        <li>Home shareholders vote on how often items appear: low, medium or high. Without votes it is {r.itemFrequencyDefault.replace('_', ' ')}.</li>
        <li>{alone(r) ? 'Fighters' : 'Teams'} can swap items through <To s="voting">weekly votes</To>.</li>
      </ul>
      <Summons r={r} />
    </>,
  },
  {
    id: 'chemistry', label: 'Levels & chemistry', tag: 'TEAMWORK', title: 'Fighter levels and team chemistry',
    body: r => alone(r) || !chemistryOn(r) ? <>
      <h3>Levels</h3><p>A fighter’s CPU level runs from 1 to 9 and sets how well the computer plays. It doesn’t change during the season.</p>
      <h3>Chemistry</h3><p>There is none this season.</p>
    </> : <>
      <h3>Levels</h3><p>A fighter’s CPU level runs from 1 to 9 and sets how well the computer plays. It doesn’t change during the season, except while a new pair is settling in.</p>
      <h3>Chemistry</h3>
      <Table head={['Pair', 'Matches together', 'Effect on both partners']} rows={[
        ['Together since the start', 'First 4', 'None'],
        ['Together since the start', 'After 4 (2 weeks)', <><b>Half chemistry:</b> a small boost, about two thirds of the home boost</>],
        ['Together since the start', 'After 8 (4 weeks)', <><b>Full chemistry:</b> a little more than the home boost</>],
        ['New, after a trade or swap', 'First 4', <b>Each plays one level lower</b>],
        ['New, after a trade or swap', 'After 4 (2 weeks)', 'Back to normal'],
        ['New, after a trade or swap', 'After 8 (4 weeks)', 'Half chemistry'],
        ['New, after a trade or swap', 'After 12 (6 weeks)', 'Full chemistry'],
      ]} />
      <p>Chemistry adds to the home boost. When a fighter moves, both teams get a new pair.</p>
    </>,
  },
  {
    id: 'voting', label: 'Voting', tag: 'YOUR SAY', title: 'Who can vote and when',
    body: r => <>
      <h3>Your shares</h3>
      <ul>
        <li>Each fighter you own gives you one share in {alone(r) ? 'them' : r.game.size > 2 ? 'their team' : 'their doubles team'}, whether they start or sit on your bench.</li>
        <li>{!alone(r) && (r.game.size > 2 ? 'Own two teammates and you have two shares. ' : 'Own both partners and you have two shares. ')}Own the same fighter in three leagues and it is still one share.</li>
        <li>Your vote counts as many times as you have shares. Shares are counted when voting opens.</li>
        <li>You can change your vote on <Link href="/votes">My Votes</Link> until voting closes.</li>
        <li>You need a verified email address.</li>
      </ul>
      <h3>Before each match</h3>
      <p>Open from {r.gameDayVote.opensMinutesBefore} to {r.gameDayVote.closesMinutesBefore} minutes before the match.</p>
      <Table head={['Who votes', 'On what', 'If nobody votes']} rows={[
        ...(r.game.stages < 2 ? [] : [['Visitors', 'Which home stage to ban', 'Nothing is banned'], ['Home side', 'Which home stage to protect', 'Nothing is protected']]),
        ['Home side', 'How often items appear', r.itemFrequencyDefault[0]!.toUpperCase() + r.itemFrequencyDefault.slice(1).replace('_', ' ')],
      ]} />
      <p>The option with the most shares wins. A tie is settled at random.</p>
      <h3>Every week</h3>
      <p>Open Monday to Sunday during the regular season. Changes start the next week.</p>
      <Table head={['Vote', 'How it works']} rows={[
        ...(alone(r) ? [] : [[<b>Team trade</b>, 'Any shareholder can suggest swapping one of their team’s fighters for one of another team’s. Both teams must approve it.']]),
        ...(alone(r) || !blindSwaps(r) ? [] : [[<b>Blind swap</b>, 'Each team may throw in one fighter. If at least two teams do, the fighters are shuffled between those teams. Nobody gets their own back.']]),
        [<b>Item swap</b>, `Suggest one of your ${side(r)}’s items for another ${side(r)}’s, which both sides must approve, or for one on waivers, which only your side votes on. If two ${side(r)}s want the same waiver item, the lower-ranked one gets it.`],
        ...summonsOf(r.season).map(o => [<b>{SUMMONS[o.kind].one} swap</b>, `Works like an item swap, but only for ${o.kind === 'pokemon' ? 'another Pokémon' : 'another Assist Trophy'}.`]),
        [<b>Stage songs</b>, 'Pick a song for each home stage. A song with 60% of the votes plays about 60% of the time. Your vote stays until you change it.'],
        [<b>Rival</b>, 'Name a rival from your own division. It doesn’t change the match.'],
      ]} />
      {!alone(r) && <><p>A fighter can change teams once a week. {blindSwaps(r) ? 'Blind swaps go first, then the approved trade' : 'If two approved trades want the same fighter, the one'} with the most votes in favor{!blindSwaps(r) && ' goes through'}.</p>
      <Note title="Your fantasy roster doesn’t change"><p>If your Samus moves to another doubles team, she is still yours and scores for you there. Your share moves to her new team.</p></Note></>}
    </>,
  },
  {
    id: 'playoffs', label: 'Playoffs', tag: 'THE FINISH', title: 'Fighter and fantasy playoffs',
    body: r => <>
      <div className="guide-pair">
        <section><span className="guide-label">{r.weeks < 3 ? `WEEK ${r.weeks}` : `WEEKS ${r.weeks - 1} AND ${r.weeks}`}</span><h3>Your fantasy playoffs</h3><p>The best owners meet head to head.</p></section>
        <section><span className="guide-label">{finals(r).rounds === 1 ? `WEEK ${r.weeks + 1}` : `WEEKS ${r.weeks + 1} ${finals(r).rounds === 2 ? 'AND' : 'TO'} ${r.weeks + finals(r).rounds}`}</span><h3>The fighter playoffs</h3><p>{capital(inWords(finals(r).teams))} {alone(r) ? 'fighters' : 'doubles teams'} play for the season’s title. These matches don’t count for fantasy.</p></section>
      </div>
      <h3>Fantasy playoffs</h3>
      <Table head={['Owners', 'Who gets in']} rows={leagueSizes(r).map(d => [d.label, playoffText(d.playoffTeams, r.weeks)])} />
      <p>If a playoff matchup is tied, the higher seed goes through.</p>
      <h3>Fighter playoffs</h3>
      <ul>
        {whoPlays(r)}
        <li>Matches are best of {r.bestOfPlayoff}, starting on the Friday of each week. There {finals(r).rounds === 1 ? 'is one round' : `are ${inWords(finals(r).rounds)} rounds`}.</li>
        <li>Home field alternates. The higher seed hosts games 1, 3 and 5, with its stages and the home boost. The lower seed hosts games 2 and 4.</li>
        <li>Match votes continue, with the higher seed as the home side. Weekly votes stop after week {r.weeks}, and that week’s changes apply in the playoffs.</li>
      </ul>
    </>,
  },
  {
    id: 'watching', label: 'Match nights', tag: 'WATCH LIVE', title: 'When to watch',
    body: r => <>
      <Table head={['Part of the show', 'What you see']} rows={[
        ['Opening, 10 minutes before', 'A countdown, tonight’s matches and the standings.'],
        ['Before each match', `${alone(r) ? 'Fighters, levels' : chemistryOn(r) ? 'Teams, levels, chemistry' : 'Teams, levels'}, recent form and stories.${r.season?.config.manager ? '' : ' The last call for votes, then what won.'}`],
        ['Each game', 'Stocks, damage and fantasy points as they happen, with pop-ups for knockouts and bonuses.'],
        ['Between games', 'About a minute: the score and the best fighter so far.'],
        ['After each match', 'The winner, top scorers and what changed in the standings.'],
        ['End of the night', 'All results, the night’s best fighters and what comes next.'],
      ]} />
      <p>Matches are set for {times(r)}. {r.gameId === 'ultimate' ? 'Some nights don’t have the last one.' : 'Wednesday and Thursday have only the first two.'} A match can start late if the one before it runs long.</p>
      <h3>Primetime and holiday specials</h3><p>Some weeks one match gets a title and may move to a time of its own. It counts like any other.{!r.season?.config.manager && ' If it moves after voting has opened, those votes start again.'}</p>
      <h3>Live video</h3><p>The video on <Link href="/live">Live</Link> is for signed-in members of a league. Live scores are for everyone.</p>
      <h3>On your phone</h3>
      <ul>
        <li><b>Add it to your home screen.</b> On Android, open More and choose Install Fantasy Smash, or use Chrome’s menu. On an iPhone, use Safari’s Share menu and Add to Home Screen.</li>
        <li><b>League alerts.</b> Turn them on in your <Link href="/notifications">Inbox</Link>.</li>
        {!r.season?.config.manager && <li><b>Vote alerts.</b> Turn them on in <Link href="/votes">My Votes</Link>.</li>}
      </ul>
    </>,
  },
  {
    id: 'commissioners', label: 'Running a league', tag: 'FOR COMMISSIONERS', title: 'Commissioner duties',
    body: () => <>
      <ol>
        <li><b>Create it</b> on <Link href="/leagues">Leagues</Link> before the season starts.</li>
        <li><b>Invite people.</b> Anyone can join a public league. A private one needs the code, and only its members can see it.</li>
        <li><b>Set a draft time</b> before the season starts.</li>
        <li><b>Start the draft</b> yourself, or let it start on time. It waits if there is only one team.</li>
      </ol>
      <h3>Before the draft you can</h3>
      <ul><li>Change the name, size, draft time and who can join</li><li>Remove an owner</li><li>Start early, even if the league isn’t full</li></ul>
      <h3>After the draft</h3>
      <p>Settings and owners are fixed. You have no extra votes and no extra say over trades.</p>
    </>,
  },
  {
    id: 'faq', label: 'Questions & terms', tag: 'QUICK ANSWERS', title: 'Frequently asked questions',
    body: r => <>
      <Ask q="Do I play the matches myself?">No. CPUs play every match.</Ask>
      <Ask q="Does it cost anything, or can I win money?">It is free, and there are no cash prizes.</Ask>
      <Ask q="Can two people own the same fighter?">Not in the same league. In different leagues, yes, and you all vote together.</Ask>
      <Ask q="I missed the draft. What happens to my team?">The site picks for you, from your queue first and then by level.</Ask>
      <Ask q="I forgot my lineup.">Last week’s starters play again. You can still change any fighter whose first match hasn’t started.</Ask>
      <Ask q="Can I join after the season starts?">Not a fantasy league. You can still watch.</Ask>
      {!alone(r) && <><Ask q="My fighter changed doubles teams. Do I lose them?">No. They stay on your roster and score for you with their new team.</Ask>
      <Ask q="Why is my fighter playing one level lower?">They have a new partner. It lasts for the pair’s first four matches together.</Ask></>}
      <Ask q="Why can’t I vote?">You need {alone(r) ? 'that fighter' : 'a fighter from that team'} on your roster when voting opens, and a verified email address. Match votes are open for only {r.gameDayVote.opensMinutesBefore - r.gameDayVote.closesMinutesBefore} minutes.</Ask>
      <Ask q="Why did my live points change when the match ended?">The final score averages every game and adds the bonus for winning the match.</Ask>
      <Ask q="What if a match is late or a game crashes?">The week waits until every match is played. A crashed game is played again from its start, and finished games keep their results.</Ask>
      <Ask q="Are results decided ahead of time?">No. League matches are played live.</Ask>
      <Ask q="Which time zone is this?">Eastern Time, everywhere in this guide.</Ask>
      <h3>Words on the site</h3>
      <Table head={['Word', 'Meaning']} rows={Object.entries(GLOSSARY).filter(([k]) => !alone(r) || k !== 'tk').map(([, t]) => t).map(t => [t.word, t.meaning])} />
    </>,
  },
];
