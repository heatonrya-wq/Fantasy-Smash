// The How to Play guide. Match rules come from the season's settings; scoring and league sizes from the API's own rules,
// so those can't drift. Everything else is written by hand: update it when a rule changes.
import Link from 'next/link';
import { seasonAtOnce } from '../../api/src/domain/teamSize';
import type { ReactNode } from 'react';
import { mondayOf } from '../../api/src/domain/seasonRules';
import { leagueDefaults } from '../../api/src/domain/leagueRules';
import { bracketShape, cutFor, hasChemistry, overallSeedOrder, playoffSeeds, TIEBREAKS, type Row } from '../../api/src/domain/cpuLeague';
import { V1_SET_WIN_BONUS, V1_WEIGHTS, type Weights } from '../../api/src/domain/scoring';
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

interface Game { name: string; teams: number; size: number; stages: number; nights: Array<[string, number]>; smashBalls?: boolean }
const NIGHTS: Game['nights'] = [['Wednesday and Thursday', 2], ['Friday to Sunday', 3]];
const TRIOS = { teams: 13, size: 3, stages: 3, nights: NIGHTS } as const;
/** What differs between games' seasons. The guide describes the season you are looking at. */
const GAMES: Record<string, Game> = {
  melee: { name: 'Melee', teams: 13, size: 2, stages: 2, nights: NIGHTS },
  ssb64: { name: 'Smash 64', teams: 6, size: 2, stages: 1, nights: NIGHTS },
  'smash-remix': { name: 'Smash Remix', ...TRIOS },
  brawl: { name: 'Brawl', ...TRIOS, smashBalls: true },
  'project-m': { name: 'Project M', ...TRIOS, smashBalls: true },
  smash4: { name: 'Smash 4 for Wii U', ...TRIOS, smashBalls: true },
  'smash4-3ds': { name: 'Smash 4 for 3DS', ...TRIOS, stages: 2, smashBalls: true },
  ultimate: { name: 'Ultimate', teams: 32, size: 3, stages: 3, nights: [['Every night', 4], ['Four nights a week', 5]], smashBalls: true },
};
interface Own { matchDays?: number[]; managerPlan?: { teamSwaps?: number }; managerDraft?: { earlyRounds?: number; earlySeconds?: number; laterSeconds?: number }; matchesPerWeek?: number; lineup?: { together?: boolean; who?: string; playAll?: boolean }; playoffs?: { bracket?: string }; standings?: { tiebreak?: string }; fantasy?: { waivers?: string; waiverHour?: number; waiverOrder?: string; tradeDeadlineWeek?: number; vetoHours?: number; vetoes?: number | null; sizes?: Record<string, { rosterSize?: number; starters?: number; playoffTeams?: number }> } }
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
    game: { ...usual, teams, size, stages: shape?.stages || usual.stages, nights },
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
    </ul>
  </>;
}

const signed = (n: number) => (n > 0 ? `+${n}` : `−${-n}`);

const STATS: Record<keyof Weights, [string, string]> = {
  game_win: ['Game win', 'Both partners get it'],
  ko: ['Knockout', 'To the last opponent to hit them, even if they fall on the way back'],
  ko_assist: ['Assist', 'You damaged that stock, but your partner got the knockout'],
  stock_lost: ['Stock lost', ''],
  sd: ['Self-destruct', 'Nobody else to blame, or a fall after recovering from a hit. The lost stock counts too'],
  team_kill: ['Knocking out your partner', 'Your partner still loses the stock'],
  stock_remaining: ['Each stock you have left', ''],
  damage_per_100: ['Each 100% damage to opponents', 'Less counts in proportion'],
  partner_damage_per_100: ['Each 100% damage to your partner', 'Less counts in proportion'],
  spike_ko: ['Spike or meteor knockout', 'On top of the knockout'],
  item_ko: ['Item knockout', 'On top of the knockout'],
  shutout: ['Shutout', 'Your team wins without losing a stock. Both partners get it'],
  comeback: ['Comeback', 'Your team wins after being down to one stock between you while the opponents had two or more. Both partners get it'],
  last_standing: ['Last one standing', ''],
};
const SOLO: Partial<Record<keyof Weights, string>> = {
  game_win: '', shutout: 'You win without losing a stock', comeback: 'You win after being down to one stock while the opponent had two or more',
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
export interface GuideSection { id: string; label: string; tag: string; title: string; body: (r: GuideRules) => ReactNode }

export const GUIDE: GuideSection[] = [
  {
    id: 'overview', label: 'Overview', tag: 'START HERE', title: 'How Fantasy Smash works',
    body: r => <>
      <div className="guide-pair">
        <section><span className="guide-label">THE FIGHTER LEAGUE</span><h3>{alone(r) ? 'One against one' : atOnce(r) > 2 ? 'Team matches' : 'Doubles matches'}</h3><p>In {r.season?.name ?? r.game.name}, {alone(r) ? `${r.game.teams} ${r.game.name} fighters compete, each on their own` : <>{r.game.teams * r.game.size} {r.game.name} fighters form {r.game.teams} {atOnce(r) > 2 ? '' : 'doubles '}teams{r.game.size > 2 && ` of ${inWords(r.game.size)}${turns(r) ? `, and a different ${inWords(atOnce(r))} play each game` : ''}`}</>}. CPUs control them in a {r.weeks}-week season.</p></section>
        <section><span className="guide-label">YOUR FANTASY LEAGUE</span><h3>Weekly matchups</h3><p>You face one other owner each week. Whoever scores more points wins the matchup.</p></section>
      </div>
      <h3>The season in five steps</h3>
      <ol>
        <li><b>Join a league</b> or start one with friends. <To s="getting-started">How to start</To></li>
        <li><b>Draft your fighters</b> before the season starts.</li>
        <li><b>Set your lineup</b> every week. <To s="your-week">Your week</To></li>
        <li><b>Vote</b> for the {alone(r) ? 'fighters' : 'teams'} you hold shares in. <To s="voting">Voting</To></li>
        <li><b>Watch the matches</b> live, {r.days.length === 7 ? 'every night' : r.days.join() === '2,3,4,5,6' ? 'Wednesday to Sunday' : `on ${and(r.days.map(d => DAY_NAMES[d]!))}`}. <To s="watching">Match nights</To></li>
      </ol>
      {r.season?.phase === 'drafting' && <Note title={`${r.season.name} is next`}><p>The first match is on {day(r.season.starts_on)}. Leagues must draft before 12:00 AM ET on {day(mondayOf(r.season.starts_on.slice(0, 10))!)}.</p></Note>}
    </>,
  },
  {
    id: 'getting-started', label: 'Leagues & the draft', tag: 'BEFORE THE SEASON', title: 'Joining a league and drafting fighters',
    body: r => <>
      <ul>
        <li>A league has 2 to 12 owners, and each fighter belongs to one of them. You can play in several leagues.</li>
        <li>Nobody can join or leave once their league’s draft starts. All leagues close when week 1 begins{r.season?.phase === 'drafting' ? `, at midnight ET as ${day(mondayOf(r.season.starts_on.slice(0, 10))!)} begins` : ''}.</li>
      </ul>
      <h3>The draft</h3>
      <ul>
        <li>The order is drawn at random. It reverses each round.</li>
        <li>You normally have 90 seconds for each pick. If your time runs out, you get the first fighter left in your <b>queue</b>, or the highest level still available.</li>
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
        ...r.game.nights.map(([when, count]) => [when, r.game.nights.length === 1 ? `Up to ${inWords(count)} matches: ${times(r, count)}.` : `${capital(inWords(count))} matches: ${times(r, count)}.`]),
        [`${r.gameDayVote.opensMinutesBefore} to ${r.gameDayVote.closesMinutesBefore} minutes before each match`, `Match votes are open for the two ${alone(r) ? 'fighters' : 'teams'} playing.`],
        ['Sunday, 11:59 PM', 'Weekly votes close. Once every match is played, matchups become final, waiver claims run and weekly votes take effect.'],
      ]} />
      <h3>Your lineup</h3>
      <ul>
        <li>Only starters score.</li>
        <li>A fighter <b>locks when their first match of the week starts</b>. After that you can’t start or bench them until next week.</li>
        <li>If you do nothing, last week’s starters play again. Empty places are filled from your bench, highest level first.</li>
      </ul>
      <h3>Winning the week</h3>
      <p>A tie counts as half a win. With an odd number of owners, one has no opponent each week.</p>
      <p>League standings go by record first, then by total points scored.</p>
    </>,
  },
  {
    id: 'scoring', label: 'Scoring', tag: 'POINTS', title: 'How fighters score',
    body: r => {
      const solo = alone(r);
      return <>
        <div className="guide-formula">Match points = average points per game + {V1_SET_WIN_BONUS} if {solo ? 'you' : 'your team'} won the match</div>
        <Table head={['In each game', 'Points', 'Details']} rows={(Object.keys(V1_WEIGHTS) as Array<keyof Weights>).filter(k => V1_WEIGHTS[k] && !(solo && WITH_PARTNER.includes(k))).map(k => [mates(r, STATS[k][0]), <b key={k}>{signed(V1_WEIGHTS[k])}</b>, solo ? SOLO[k] ?? STATS[k][1] : mates(r, STATS[k][1])])} />
      </>;
    },
  },
  {
    id: 'roster-moves', label: 'Waivers & trades', tag: 'CHANGING YOUR ROSTER', title: 'Waiver claims and trades',
    body: r => <>
      <h3>Waivers: claiming a free fighter</h3>
      <ul>
        <li>Nobody sees your claims until one succeeds.</li>
        <li>{daily(r) ? `Claims run every day at ${daily(r)}, and when the week ends. If either fighter has played this week, the claim waits until it ends.` : 'Claims run once a week, after Sunday’s last match.'}</li>
        <li>{r.fantasy?.waiverOrder === 'standings' ? 'If two owners want the same fighter, the one with the worst record gets them.' : 'If two owners want the same fighter, the one higher in the waiver order gets them and moves to the back. The order starts as the draft order reversed.'}</li>
        <li>Your own claims are tried in the order you made them.</li>
      </ul>
      <h3>Trades with other owners</h3>
      <ul>
        <li>Offer any of your fighters for <b>the same number</b> of theirs.</li>
        {r.fantasy?.vetoHours !== 0 && <li>After they accept, the other owners have {r.fantasy?.vetoHours ?? 24} hours to object. The trade is blocked if {r.fantasy?.vetoes ? inWords(r.fantasy.vetoes) : 'more than half'} of them do. Leagues of two or three owners skip this.</li>}
        <li>If a fighter in the trade has already played this week, the trade waits until the week is over.</li>
        <li>A new fighter takes the lineup place of the one you gave up.</li>
        <li>The last week for trades is normally <b>week {r.fantasy?.tradeDeadlineWeek ?? 8}</b>. You can claim until your team is out of the playoffs. Claims still waiting then are cancelled.</li>
      </ul>
    </>,
  },
  {
    id: 'fighter-league', label: 'The fighter league', tag: 'THE SEASON', title: 'The fighter season',
    body: r => <>
      <Table head={['Match rule', r.season?.name ?? 'This season']} rows={[
        ['Fighters', alone(r) ? `${r.game.teams}, with no teams` : `${r.game.teams * r.game.size}, in ${r.game.teams} teams of ${inWords(r.game.size)}`],
        ['CPU levels', `Drawn at random from ${r.levelRange[0]} to ${r.levelRange[1]} before the season, then fixed`],
        ['Format', alone(r) ? 'One against one' : `${capital(against(r))}. ${turns(r) ? 'Teammates take turns. ' : r.game.size > atOnce(r) ? `Only each team’s first ${inWords(atOnce(r))} fighters ever play. ` : ''}Partners ${r.teamAttack ? 'can' : 'can’t'} hit each other`],
        ['Each game', `${r.stocks} stocks, ${r.timerMinutes} minutes`],
        ['Regular matches', `${playsAll(r) ? `All ${r.bestOfRegular} games are played` : `Best of ${r.bestOfRegular} games`}`],
        ['Playoff matches', `Best of ${r.bestOfPlayoff} games`],
        ['If time runs out', `The ${side(r)} with more stocks wins. If those are equal, the ${side(r)} with less damage wins`],
      ]} />
      {missingFeatures(r.gameId).length > 0 && <Note title={`Not in ${r.game.name} yet`}><ul>{missingFeatures(r.gameId).map(what => <li key={what}>{what}</li>)}</ul></Note>}
      <h3>The schedule</h3>
      <p>{r.weeks} weeks. Each {side(r)} plays {often(r)} a week: {r.weeks * r.perWeek} matches, half at home.</p>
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
        <li>{alone(r) ? 'In the regular season every game is on the home fighter’s stage.' : 'In the regular season every game is on one of the home team’s stages, drawn at random.'}</li>
        <li>{r.game.stages < 2 && 'With more than one home stage: '}Before the match, the visitors vote to ban a home stage and the home side votes to protect one. A protected stage can’t be banned.</li>
        {!alone(r) && <li>Stages belong to the team. They stay when a fighter moves.</li>}
      </ul>
      <h3>The home boost</h3>
      <p>{(!hasFeature(r.gameId, 'boosts') || !hasFeature(r.gameId, 'teamItems')) && <>{r.game.name} doesn’t have all of this yet. See <To s="fighter-league">The fighter league</To>. </>}Home fighters send opponents a little farther and fly a little less far themselves.</p>
      <h3>Items</h3>
      <ul>
        <li>{r.items ? <>Each {side(r)} starts with {inWords(r.items)} item{r.items !== 1 && 's'}.</> : 'There aren’t enough items to go round, so nobody starts with one.'} Items nobody owns wait on waivers.</li>
        <li>{summonsOf(r.season).length || r.game.smashBalls ? 'Both' : 'Only the two'} {side(r)}s’ items appear in their match.</li>
        <li><b>Only the {side(r)} that owns an item can pick it up and use it.</b>{!alone(r) && ' It can still hit anyone, teammates included.'}</li>
        {r.game.smashBalls && <li>Any team can use Smash Balls. {r.season?.config.manager ? 'The home team’s owner can' : 'The home team’s fans can vote to'} turn them off before each match.</li>}
      </ul>
      <Summons r={r} />
    </>,
  },
  {
    id: 'chemistry', label: 'Levels & chemistry', tag: 'TEAMWORK', title: 'Fighter levels and team chemistry',
    body: r => alone(r) || !chemistryOn(r) ? <>
      <h3>Levels</h3><p>A fighter’s CPU level runs from 1 to 9 and sets how well the computer plays.</p>
      <h3>Chemistry</h3><p>There is none this season.</p>
    </> : <>
      <h3>Levels</h3><p>A fighter’s CPU level runs from 1 to 9 and sets how well the computer plays.</p>
      <h3>Chemistry</h3>
      <Table head={['Matches together', 'Together since the start', 'New, after a trade or swap']} rows={[
        ['First 4', 'No effect', <b>Each plays one level lower</b>],
        ['After 4 (2 weeks)', <><b>Half chemistry:</b> about two thirds of the home boost</>, 'No effect'],
        ['After 8 (4 weeks)', <><b>Full chemistry:</b> a little more than the home boost</>, 'Half chemistry'],
        ['After 12 (6 weeks)', 'Full chemistry', 'Full chemistry'],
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
        <li>The same fighter in several leagues is still one share.</li>
        <li>Your vote counts as many times as you have shares. Shares are counted when voting opens.</li>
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
        [<b>Stage songs</b>, 'Pick a song for each home stage. A song with 60% of the votes plays about 60% of the time.'],
        [<b>Rival</b>, 'Name a rival from your own division. It doesn’t change the match.'],
      ]} />
      {!alone(r) && <><p>A fighter can change teams once a week. {blindSwaps(r) ? 'Blind swaps go first, then the approved trade' : 'If two approved trades want the same fighter, the one'} with the most votes in favor{!blindSwaps(r) && ' goes through'}.</p>
      <p>A fighter you own stays yours when they change teams. Your share moves with them.</p></>}
    </>,
  },
  {
    id: 'playoffs', label: 'Playoffs', tag: 'THE FINISH', title: 'Fighter and fantasy playoffs',
    body: r => <>
      <div className="guide-pair">
        <section><span className="guide-label">{r.weeks < 3 ? `WEEK ${r.weeks}` : `WEEKS ${r.weeks - 1} AND ${r.weeks}`}</span><h3>Your fantasy playoffs</h3><p>The best owners meet head to head. League sizes: <To s="getting-started">who gets in</To></p></section>
        <section><span className="guide-label">{finals(r).rounds === 1 ? `WEEK ${r.weeks + 1}` : `WEEKS ${r.weeks + 1} ${finals(r).rounds === 2 ? 'AND' : 'TO'} ${r.weeks + finals(r).rounds}`}</span><h3>The fighter playoffs</h3><p>{capital(inWords(finals(r).teams))} {alone(r) ? 'fighters' : atOnce(r) > 2 ? 'teams' : 'doubles teams'} play for the season’s title. These matches don’t count for fantasy.</p></section>
      </div>
      <h3>Fantasy playoffs</h3>
      <p>If a playoff matchup is tied, the higher seed goes through.</p>
      <h3>Fighter playoffs</h3>
      <ul>
        {whoPlays(r)}
        <li>Matches are best of {r.bestOfPlayoff}, starting on the Friday of each week.</li>
        <li>Home field alternates. The higher seed hosts games 1, 3 and 5, with its stages and the home boost. The lower seed hosts games 2 and 4.</li>
        <li>Match votes continue, with the higher seed as the home side. Weekly votes stop after week {r.weeks}.</li>
      </ul>
    </>,
  },
  {
    id: 'watching', label: 'Match nights', tag: 'WATCH LIVE', title: 'When to watch',
    body: r => <>
      <p>A match can start late if the one before it runs long.</p>
      <h3>Primetime and holiday specials</h3><p>Some weeks one match gets a title and may move to a time of its own. It counts like any other.{!r.season?.config.manager && ' If it moves after voting has opened, those votes start again.'}</p>
      <h3>Live video</h3><p>The video on <Link href="/live">Live</Link> is for signed-in members of a league. Live scores are for everyone.</p>
      <h3>On your phone</h3>
      <p><b>Add it to your home screen.</b> On Android, open More and choose Install Fantasy Smash, or use Chrome’s menu. On an iPhone, use Safari’s Share menu and Add to Home Screen.</p>
    </>,
  },
  {
    id: 'commissioners', label: 'Running a league', tag: 'FOR COMMISSIONERS', title: 'Commissioner duties',
    body: () => <>
      <ul>
        <li>Anyone can join a public league. A private one needs the code, and only its members can see it.</li>
        <li>Set the draft for a time before the season starts. It starts then or when you press Start, and waits if there is only one team.</li>
        <li>After the draft, settings and owners are fixed.</li>
        <li>You have no extra votes and no extra say over trades.</li>
      </ul>
    </>,
  },
  {
    id: 'faq', label: 'Questions & terms', tag: 'QUICK ANSWERS', title: 'Frequently asked questions',
    body: r => <>
      <Ask q="Does it cost anything, or can I win money?">It is free, and there are no cash prizes.</Ask>
      <Ask q="Why did my live points change when the match ended?">The final score averages every game and adds the bonus for winning the match.</Ask>
      <Ask q="What if a match is late or a game crashes?">The week waits until every match is played. A crashed game is played again from its start, and finished games keep their results.</Ask>
      <Ask q="Are results decided ahead of time?">No. League matches are played live.</Ask>
      <h3>Words on the site</h3>
      <Table head={['Word', 'Meaning']} rows={Object.entries(GLOSSARY).filter(([k]) => !alone(r) || k !== 'tk').map(([, t]) => t).map(t => [t.word, t.meaning])} />
    </>,
  },
];
