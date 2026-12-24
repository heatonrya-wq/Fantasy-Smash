// How to Play for a manager season, where a few owners run every team (docs/manager-mode.md). Pages that are the same in both modes come from guide.tsx.

import Link from 'next/link';
import { conferenceOf, divisionOf, MIN_STAGES } from '../../api/src/domain/managerRules';
import { ANY_NEGATIVE, cheapMain, GETTING_OLD, isOff, FINAL, POINTS } from '../../api/src/domain/traitPoints';
import { HITS } from '../../api/src/domain/traitTypes';
import { inWords } from '../lib/seeds';
import { summonsOf } from '../lib/summons';
import { and, Ask, capital, GUIDE, Note, Table, To, type GuideRules, type GuideSection, whoPlays } from './guide';

const grid = (r: GuideRules) => r.season!.config.manager!;
const count = (n: number, what: string) => `${inWords(n)} ${what}${n === 1 ? '' : 's'}`;
/** Items and, in seasons that have them, Pokémon and Assist Trophies. */
const things = (r: GuideRules) => ['items', ...summonsOf(r.season).map(o => (o.kind === 'pokemon' ? 'Pokémon' : 'Assist Trophies'))];
const before = (r: GuideRules) => `${r.gameDayVote.closesMinutesBefore} minutes before it starts`;
const deadline = (r: GuideRules) => r.fantasy?.tradeDeadlineWeek ?? Math.max(1, r.weeks - 2);

const spirits = (r: GuideRules) => r.season?.game_id === 'ultimate' && r.season.config.spirits?.on !== false;

const PAGES: GuideSection[] = [
  {
    id: 'overview', label: 'Overview', tag: 'START HERE', title: 'How a manager season works',
    body: r => <>
      <p>{capital(count(grid(r).owners, 'owner'))} each run {count(grid(r).squads, 'team')}{r.game.size > 1 ? ` of ${inWords(r.game.size)} fighters` : ' of one fighter'}. CPUs play the matches. The owner whose teams win the most has the best record.</p>
      <ol>
        <li><b>Draft your fighters.</b> <To s="getting-started">The draft</To></li>
        <li><b>Plan each week:</b> who and what goes on which team. <To s="your-week">Your week</To></li>
        <li><b>Choose for each match:</b> {r.game.size > MIN_STAGES && 'bans, protected stages, '}items and songs.</li>
        <li><b>Trade</b> with other owners, and claim what nobody owns. <To s="roster-moves">Trades and claims</To></li>
        <li><b>Win the playoffs</b> with your best team. <To s="playoffs">Playoffs</To></li>
      </ol>
      <Note title="What the others can see"><p>Everyone can see what you own. Nobody can see your plans and choices, admins included, until they are played.</p></Note>
    </>,
  },
  {
    id: 'getting-started', label: 'The draft', tag: 'BEFORE THE SEASON', title: 'Joining and drafting',
    body: r => <>
      <ul>
        <li>Ask to join from <Link href="/leagues">Leagues</Link>. An admin lets people in. When the draft starts, computers take the places nobody has.</li>
        <li>You draft fighters only. The order is drawn at random and reverses each round.</li>
        <li>You have {r.managerDraft?.earlySeconds ?? 45} seconds for each of the first {inWords(r.managerDraft?.earlyRounds ?? 3)} rounds, then {r.managerDraft?.laterSeconds ?? 20}.</li>
        <li>If your time runs out, you get the first fighter left on your list, or the highest level still free. With <b>Pick for me</b> that happens at once.</li>
        <li>Each fighter comes with a home stage, which stays with them wherever they go.</li>
        <li>After the draft, every owner is dealt the same number of {and(things(r))}, spread over the different kinds.</li>
      </ul>
    </>,
  },
  {
    id: 'your-week', label: 'Your week', tag: 'PLAYING EACH WEEK', title: 'Weekly plans and match choices',
    body: r => <>
      <h3>The plan</h3>
      <ul>
        <li>Choose which fighters and {and(things(r))} each of your teams has. Nothing can be on two teams.</li>
        {grid(r).squads > 1 && <li>You can make {count(r.managerPlan?.teamSwaps ?? 1, 'swap')} a week between your own teams. Two fighters changing places is one swap. Before the first week locks there is no limit, and fighters from a trade or claim don’t count.</li>}
        <li>A team’s home stages are its fighters’ homes. {r.game.size > MIN_STAGES && `You can leave some out, down to ${inWords(MIN_STAGES)}.`}</li>
        <li><b>It locks for every owner when the week’s first match locks</b>, {before(r)}, and stays the same all week.</li>
      </ul>
      {spirits(r) && <><h3>Traits</h3>
      <ul>
        <li>Each fighter can have one main trait and up to {POINTS.limit} extra ones, negative ones included, none of them twice.</li>
        <li>Positive traits cost points, the stronger ones more. Negative traits give points, but hurt the fighter{!ANY_NEGATIVE && ', and aren’t in matches yet'}. A fighter {POINTS.startPoints ? `begins with ${POINTS.startPoints} points and` : ''} can’t spend more than it has.{!FINAL && ' All points are test prices.'}</li>
        <li>A fighter also gets points for playing at a lower CPU level, with fewer stocks, starting every stock at up to {POINTS.pay.percent.max}%, or being launched up to {POINTS.pay.launched.max}% further. It only counts in that week’s matches. The team that gave up more stocks can’t get Comeback points.</li>
        {ANY_NEGATIVE && <li>A negative trait can’t go with one that already includes it, or with one that cancels it. A fighter always keeps a way to attack.</li>}
        {!isOff(GETTING_OLD) && <li>A fighter who is Getting Old stays so for the rest of the season, also after a trade.</li>}
        <li>At most {POINTS.itemTraits} of a fighter’s traits can bring an item.</li>
        <li>Any owner can use any trait. A new main trait starts at level 1 and gets {r.season!.config.spirits?.xp ?? 250} XP for every match its fighter plays, up to level 99.</li>
        <li>Main traits have a type. Attack hits grab harder, grab hits shield harder, and shield hits attack harder, by {HITS.harder}%. The other way round, hits are {HITS.weaker}% weaker. Neutral has no part in it, and trait levels don’t change it.</li>
        <li>A team with one attack, one shield and one grab is never ahead or behind on types.</li>
        <li>It stays yours, and keeps its level when you trade it. Extra traits have no level.</li>
        <li>A fighter without a choice gets traits at random, your own first, but no main trait that costs more than {cheapMain()} points.</li>
      </ul></>}
      <h3>Choices for each match</h3>
      <p>They stay open until that match locks.</p>
      <Table head={['Who', 'What']} rows={[
        ['Home team', `${r.game.size > MIN_STAGES ? 'A stage to protect, how' : 'How'} often items appear, and Smash Balls in games that have them`],
        ...(r.game.size > MIN_STAGES ? [['Visitors', 'Stages to ban, in order. The first one that is among the home team’s stages is gone, unless it is protected or the team has only two']] : []),
        ['Both', 'Songs for your stages, and a rival. A rival changes nothing in the match'],
      ]} />
      <h3>If you do nothing</h3>
      <p>Last week’s plan carries on, without what you no longer own. Empty places and things on no team are filled at random when the plan locks. To keep something out, leave it out on purpose.</p>
    </>,
  },
  {
    id: 'roster-moves', label: 'Trades & claims', tag: 'CHANGING YOUR TEAMS', title: 'Trades and claims',
    body: r => <>
      <h3>Trades</h3>
      <ul>
        <li>Fighters trade one for one. {capital(and([...things(r), ...(spirits(r) ? ['main traits'] : [])]))} trade in any amount.</li>
        <li>A trade is final when the other owner accepts. Nobody can veto it, but an admin can undo it. Weeks that have locked stay as they were.</li>
        <li>An owner whose teams can’t win the title any more can’t trade or claim. Claims they still had waiting are cancelled.</li>
        {spirits(r) && <li>AI owners give nothing for a trait.</li>}
        <li>Accepted before the week’s plans lock, it counts at once. Later, what you get plays for you from next week.</li>
        <li>An offer ends when anything in it changes hands. Only the two of you can see it.</li>
      </ul>
      {deadline(r) > 0 && <Note title={`Fighters are locked after week ${deadline(r)}`}><p>From then on, playoffs included, no fighter can be traded, claimed or moved to another team. Everything else still can.</p></Note>}
      <h3>Claims</h3>
      <ul>
        <li>Claim something nobody owns, and give up one of the same kind for it.</li>
        <li>Claims are settled when the week ends. The owner with the worst record goes first, and whoever gets something goes to the back.</li>
      </ul>
    </>,
  },
  {
    id: 'fighter-league', label: 'The season', tag: 'THE SEASON', title: 'Matches, divisions and standings',
    body: r => {
      const g = grid(r), divisions = divisionOf(g, g.owners * g.squads - 1) + 1, conferences = conferenceOf(g, divisions - 1) + 1;
      return <>
        {GUIDE.find(s => s.id === 'fighter-league')!.body(r)}
        <h3>The owner table</h3>
        <p>It adds up the wins of all your teams. Fantasy points break ties.</p>
        <h3>Who meets whom</h3>
        <p>Your own teams never play each other in the regular season{g.squads > 1 && ', and no two are in the same division'}. There {divisions === 1 ? 'is' : 'are'} {count(divisions, 'division')}{conferences > 1 && ` in ${count(conferences, 'conference')}`}. Teams in a division meet most.</p>
      </>;
    },
  },
  {
    id: 'stages-items', label: 'Stages & items', tag: 'MATCH CONDITIONS', title: 'Stages, items and home advantage',
    body: r => <>
      <ul>
        <li>In the regular season every game is on one of the home team’s stages, drawn at random. It stays secret until the game loads.</li>
        <li>Home fighters send opponents a little farther and fly a little less far themselves.</li>
        <li>Only what the two teams brought appears in their match.</li>
        <li><b>Only the team that brought an item can pick it up and use it.</b>{r.game.size > 1 && ' It can still hit anyone, teammates included.'}</li>
      </ul>
    </>,
  },
  {
    id: 'playoffs', label: 'Playoffs', tag: 'THE FINISH', title: 'Playoffs',
    body: r => <>
      <ul>
        {whoPlays(r)}
        {grid(r).squads > 1 && <li>An owner can have several teams in, and they can meet.</li>}
        {deadline(r) > 0 && <li>Teams go in as they are. Their fighters are fixed after week {deadline(r)}.</li>}
        <li>Matches are best of {r.bestOfPlayoff}. The higher seed hosts games 1, 3 and 5, the lower one games 2 and 4. {r.game.size > MIN_STAGES && 'Both can ban and protect.'}</li>
        <li>The champion is the owner whose team wins the final.</li>
      </ul>
    </>,
  },
  {
    id: 'faq', label: 'Questions', tag: 'QUICK ANSWERS', title: 'Frequently asked questions',
    body: () => <>
      <Ask q="Do I play the matches myself?">No. CPUs play every match.</Ask>
      <Ask q="Who are the AI owners?">Characters who run the teams of places nobody took. They see no more than you do. Each trades in its own way and remembers all season how you treated it. They talk during the draft, swear, and answer when you name them in the league’s chat. Be rude and they hold it against you, but only in what they say: it never changes a pick or a trade. What you write during the draft goes to Claude, the AI that writes their answers.</Ask>
      <Ask q="Can an AI run my teams?">Yes. Make a key for it. The key works only for your teams in this season, and you can revoke it at any time.</Ask>
      <Ask q="Why did my live points change when the match ended?">The final score averages every game and adds the bonus for winning the match.</Ask>
      <Ask q="What if a match is late or a game crashes?">The week waits until every match is played. A crashed game is played again from its start, and finished games keep their results.</Ask>
    </>,
  },
];
const SAME = ['scoring', 'chemistry', 'watching'], ORDER = ['overview', 'getting-started', 'your-week', 'roster-moves', 'playoffs', 'scoring', 'fighter-league', 'stages-items', 'chemistry', 'watching', 'faq'];

/** The guide's pages for a season. */
export const guideFor = (r: GuideRules): GuideSection[] => (r.season?.config.manager
  ? ORDER.map(id => (SAME.includes(id) ? GUIDE : PAGES).find(s => s.id === id)!).map(s => (s.id === 'chemistry' ? { ...s, label: 'Levels', title: 'Fighter levels' } : s)) : GUIDE);
