import { etDay, etTime } from './format';
import { SUMMON_KINDS, SUMMONS } from './summons';
import type { Editor, LeagueChange, ScheduledSet } from './types';

const FIELDS: Record<string, string> = {
  name: 'name', shortName: 'short name', color: 'color', logoUrl: 'logo', divisionId: 'division', homeTeamId: 'home team', awayTeamId: 'away team', scheduledAt: 'time',
  stocks: 'stocks', timerMinutes: 'timer', teamAttack: 'team attack', itemFrequencyDefault: 'items', baseHandicap: 'handicap', homeHandicap: 'home handicap',
  nickname: 'nickname', pictureUrl: 'picture', startsOn: 'first week', regularWeeks: 'weeks', matchDays: 'match days', slotTimesEt: 'match times', matchesPerWeek: 'matches a week',
  visibility: 'visibility', maxTeams: 'teams', draftAt: 'draft', rosterSize: 'roster size', starters: 'starters', playoffTeams: 'playoff teams', tradeVeto: 'vetoes', tradeDeadlineWeek: 'trade deadline', commissioner: 'commissioner',
  owner: 'owner', waiverPriority: 'waiver place', overrides: 'own rules', bestOfRegular: 'regular season best of', bestOfPlayoff: 'playoff best of', halfAtSets: 'half chemistry', fullAtSets: 'full chemistry', penaltySets: 'new pair matches',
};

function summonChange(before: any, after: any) {
  const said = SUMMON_KINDS.flatMap(k => {
    const a = before?.[k], b = after?.[k], { many } = SUMMONS[k];
    if (!!a?.on !== !!b?.on) return [`${many} ${b?.on ? 'on' : 'off'}`];
    if (!b?.on) return [];
    return [...(a.each !== b.each ? [`${b.each} ${many} each`] : []), ...(String(a.leftOut) !== String(b.leftOut) ? [`${b.leftOut.length} ${many} left out`] : [])];
  });
  return said.join(', ') || 'Pokémon and Assist Trophies dealt again';
}

/** One line saying what an admin changed, with the old and new values. */
export function describeChange(c: LeagueChange, data: Editor, schedule: ScheduledSet[], settings: Record<string, string>, leagues: Map<string, string>, summons: Array<{ id: string; name: string }> = []): string {
  const names = new Map([...data.characters, ...data.stages, ...data.items, ...summons, ...data.divisions, ...data.teams, ...data.fighters].map(x => [x.id, x.name]));
  const name = (id: unknown) => names.get(String(id)) ?? 'Unknown';
  const show = (k: string, v: any): string => v === null || v === undefined || v === '' ? 'none' : k === 'overrides' ? (Object.keys(v).length ? 'some' : 'none') : k === 'matchDays' ? v.map((d: number) => ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][d]).join(' ') : Array.isArray(v) ? v.join(', ') : ['scheduledAt', 'draftAt'].includes(k) ? `${etDay(v)}, ${etTime(v)}` : k.endsWith('Id') ? name(v)
    : typeof v === 'boolean' ? (v ? 'on' : 'off') : String(v).replace('_', ' ');
  const flat = (o: any) => { const { chemistry, ...rest } = o; return { ...rest, ...chemistry }; };
  const diff = () => { const a = flat(c.before), b = flat(c.after); return Object.keys(b).filter(k => a[k] !== b[k]).map(k => `${FIELDS[k] ?? settings[k] ?? k} from ${show(k, a[k])} to ${show(k, b[k])}`).join(', '); };
  const list = (a: string[], b: string[]) => `${a.filter(x => !b.includes(x)).map(name).join(', ') || 'nothing'} out, ${b.filter(x => !a.includes(x)).map(name).join(', ') || 'nothing'} in`;
  const s = schedule.find(x => x.id === c.entityId), match = s ? `${s.away_name} at ${s.home_name}` : 'A match';
  switch (c.action) {
    case 'week.headliner': {
      const pick = schedule.find(m => m.id === c.after.setId);
      return [`Week ${c.after.week} headliner`, pick ? `${pick.away_name} at ${pick.home_name}` : 'Automatic', c.after.title, c.after.holiday && 'Holiday special', c.after.primetimeAt && `Primetime ${etDay(c.after.primetimeAt)}, ${etTime(c.after.primetimeAt)}`].filter(Boolean).join(' · ');
    }
    case 'fighter.level': return `${name(c.entityId)}: level from ${c.before.level} to ${c.after.level}`;
    case 'fighter.character': return `${name(c.before.characterId)} and ${name(c.after.characterId)} swapped characters`;
    case 'fighter.swap': return `${name(c.entityId)} and ${name(c.after.with)} swapped teams, ${name(c.before.teamId)} and ${name(c.before.withTeamId)}`;
    case 'team.edit': return `${name(c.entityId)}: ${diff()}`;
    case 'team.stages': return `${name(c.entityId)} home stages: ${list(c.before.stageIds, c.after.stageIds)}`;
    case 'team.items': return `${name(c.entityId)} items: ${list(c.before.itemIds, c.after.itemIds)}`;
    case 'team.summons': return `${name(c.entityId)} Pokémon and Assist Trophies: ${list(c.before.itemIds, c.after.itemIds)}`;
    case 'season.summons': return summonChange(c.before.summons, c.after.summons);
    case 'team.order': return `${name(c.entityId)}: order is now ${c.after.fighterIds.map(name).join(', ')}`;
    case 'season.rules': return `Game rules: ${diff()}`;
    case 'set.edit': return `${match}: ${diff()}`;
    case 'set.add': return `${match}: added`;
    case 'set.cancel': return `${match}: cancelled`;
    case 'set.restore': return `${match}: put back`;
    case 'set.replay': return `${match}: replayed`;
    case 'set.relock': return `${match}: locked again with the latest settings`;
    case 'set.result': return `${match}: result corrected`;
    case 'season.settings': return `Settings: ${diff()}`;
    case 'season.name': return `Season renamed from ${c.before.name} to ${c.after.name}`;
    case 'season.calendar': return `Calendar: ${diff()}`;
    case 'season.divisions': return 'Divisions and conferences changed';
    case 'season.levels': return `New levels for ${Object.keys(c.after).length} fighters`;
    case 'season.items': return `Items moved: ${Object.keys(c.after).map(name).join(', ')}`;
    case 'season.pause': return c.after.paused ? 'League paused' : 'League continued';
    case 'season.create': return 'Season created';
    case 'season.open': return 'Season opened to everyone';
    case 'season.hide': return 'Season hidden again';
    case 'season.end': return 'Season ended early';
    case 'season.reopen': return 'Season reopened';
    case 'season.scoring': return `Fantasy points changed${c.after.wholeSeason ? ' for the whole season' : ''}`;
    case 'fighter.look': return `${name(c.entityId)}: ${diff()}`;
    case 'team.chemistry': return `${name(c.entityId)}: matches together from ${c.before.matches} to ${c.after.matches}`;
    case 'team.partners': return `${name(c.entityId)}: ${Object.keys(c.after).map(s => `${name(s)} is ${c.after[s] ? `${name(c.after[s])}’s` : 'both partners’'} home`).join(', ')}`;
    case 'league.edit': return `${leagues.get(c.entityId) ?? 'A league'}: ${diff()}`;
    case 'league.team': return `Fantasy team: ${diff()}`;
    case 'league.team_add': return `Fantasy team ${c.after.name} added for ${c.after.owner}`;
    case 'league.team_remove': return `Fantasy team ${c.before.name} removed`;
    case 'league.rosters': return `${leagues.get(c.entityId) ?? 'A league'}: rosters of ${Object.keys(c.after.rosters).length} teams changed`;
    case 'league.lineup': return `Week ${c.after.week} lineup: ${list(c.before.starters, c.after.starters)}`;
    case 'league.pick': return `Draft pick ${c.after.pick}: ${name(c.before.fighterId)} to ${name(c.after.fighterId)}`;
    case 'league.draft': return `${leagues.get(c.entityId) ?? 'A league'}: draft ${c.after.paused ? 'paused' : 'continued'}`;
    case 'league.matchup': return `Fantasy matchup in week ${c.after.week} changed`;
    case 'vote.decide': return `${c.after.team}, ${c.after.prompt}: ${c.after.decided ? 'an admin set the result' : 'the votes decide again'}`;
    case 'vote.time': return `${c.after.team}: vote ${c.after.status === 'closed' ? 'closed early' : `open until ${etDay(c.after.closesAt)}, ${etTime(c.after.closesAt)}`}`;
    case 'league.trade': return `Fantasy trade ${{ finish: 'approved', block: 'blocked', reverse: 'reversed' }[c.after.action as string] ?? 'changed'}`;
    case 'league.claim': return `Waiver claim ${c.after.status === 'won' ? 'approved' : 'cancelled'}`;
    case 'league.waivers': return `${leagues.get(c.entityId) ?? 'A league'}: waivers run early`;
    case 'league.points': return `${c.after.name}, week ${c.after.week}: extra points from ${c.before.points} to ${c.after.points}`;
    case 'league.draft_step': return `${leagues.get(c.entityId) ?? 'A league'}: ${{ start: 'draft started', restart: 'draft started over', clock: `pick clock set to ${c.after.seconds} seconds`, pick: `pick ${c.after.pick} made by an admin`, undo: `pick ${c.after.pick} taken back` }[c.after.action as string] ?? 'draft changed'}`;
    case 'league.create': return `League ${c.after.name} made for ${c.after.commissioner}`;
    case 'league.delete': return `League ${c.before.name} deleted`;
    case 'league.ask': return c.after.letIn ? `${c.after.owner} let in as ${c.after.name}` : `${c.after.owner} not let in`;
    case 'trade.undo': return c.after.from ? `Trade between ${c.after.from} and ${c.after.to} undone` : 'Trade undone';
    case 'league.invite': return `${leagues.get(c.entityId) ?? 'A league'}: new invite code`;
    case 'league.ai': return `${c.after.kind === 'claude' ? 'Gave a computer’s teams to Claude' : 'Let the server run a computer’s teams'}`;
    case 'league.ai_silence': return `${c.after.name} ${c.after.silenced ? 'silenced' : 'may talk again'}`;
    case 'league.ai_line': return `A line by ${c.before.by} hidden`;
    case 'league.ai_key': return 'Made a key for a Claude owner';
    case 'league.look_in': return `Opened the plan of ${c.after.owner}`;
    case 'league.step_in': return `Made choices for ${c.after.owner}`;
    case 'league.tell': return `Message sent to ${leagues.get(c.after.leagueId) ?? 'a league'}`;
    case 'league.message': return `Chat message by ${c.before.by} deleted`;
    default: return c.action;
  }
}
