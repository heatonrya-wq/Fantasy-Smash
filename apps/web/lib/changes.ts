import { etDay, etTime } from './format';
import type { Editor, LeagueChange, ScheduledSet } from './types';

const FIELDS: Record<string, string> = {
  name: 'name', shortName: 'short name', color: 'color', logoUrl: 'logo', divisionId: 'division', homeTeamId: 'home team', awayTeamId: 'away team', scheduledAt: 'time',
  stocks: 'stocks', timerMinutes: 'timer', teamAttack: 'team attack', itemFrequencyDefault: 'items', baseHandicap: 'handicap', homeHandicap: 'home handicap',
  bestOfRegular: 'regular season best of', bestOfPlayoff: 'playoff best of', halfAtSets: 'half chemistry', fullAtSets: 'full chemistry', penaltySets: 'new pair matches',
};

/** One line saying what an admin changed, with the old and new values. */
export function describeChange(c: LeagueChange, data: Editor, schedule: ScheduledSet[]): string {
  const names = new Map([...data.characters, ...data.stages, ...data.items, ...data.divisions, ...data.teams, ...data.fighters].map(x => [x.id, x.name]));
  const name = (id: unknown) => names.get(String(id)) ?? 'Unknown';
  const show = (k: string, v: any): string => v === null || v === undefined || v === '' ? 'none' : k === 'scheduledAt' ? `${etDay(v)}, ${etTime(v)}` : k.endsWith('Id') ? name(v)
    : typeof v === 'boolean' ? (v ? 'on' : 'off') : String(v).replace('_', ' ');
  const flat = (o: any) => { const { chemistry, ...rest } = o; return { ...rest, ...chemistry }; };
  const diff = () => { const a = flat(c.before), b = flat(c.after); return Object.keys(b).filter(k => a[k] !== b[k]).map(k => `${FIELDS[k] ?? k} from ${show(k, a[k])} to ${show(k, b[k])}`).join(', '); };
  const list = (a: string[], b: string[]) => `${a.filter(x => !b.includes(x)).map(name).join(', ') || 'nothing'} out, ${b.filter(x => !a.includes(x)).map(name).join(', ') || 'nothing'} in`;
  const s = schedule.find(x => x.id === c.entityId), match = s ? `${s.away_name} at ${s.home_name}` : 'A match';
  switch (c.action) {
    case 'fighter.level': return `${name(c.entityId)}: level from ${c.before.level} to ${c.after.level}`;
    case 'fighter.character': return `${name(c.before.characterId)} and ${name(c.after.characterId)} swapped characters`;
    case 'fighter.swap': return `${name(c.entityId)} and ${name(c.after.with)} swapped teams, ${name(c.before.teamId)} and ${name(c.before.withTeamId)}`;
    case 'team.edit': return `${name(c.entityId)}: ${diff()}`;
    case 'team.stages': return `${name(c.entityId)} home stages: ${list(c.before.stageIds, c.after.stageIds)}`;
    case 'team.items': return `${name(c.entityId)} items: ${list(c.before.itemIds, c.after.itemIds)}`;
    case 'season.rules': return `Game rules: ${diff()}`;
    case 'set.edit': return `${match}: ${diff()}`;
    case 'set.add': return `${match}: added`;
    case 'set.cancel': return `${match}: cancelled`;
    case 'set.restore': return `${match}: put back`;
    case 'set.replay': return `${match}: replayed`;
    case 'set.relock': return `${match}: locked again with the latest settings`;
    default: return c.action;
  }
}
