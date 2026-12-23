// The parts of the admin center an admin can be limited to. They are the groups of its menu. The website uses this file too.

export const ADMIN_PARTS = ['teams', 'matches', 'season', 'site'] as const;
export type AdminPart = (typeof ADMIN_PARTS)[number];

const OF_PATH: Array<[RegExp, AdminPart]> = [
  [/^\/admin\/(fighters|cpu-teams)\//, 'teams'], [/^\/admin\/seasons\/[^/]+\/levels$/, 'teams'],
  [/^\/admin\/(sets|runners|video|votes)(\/|$)/, 'matches'], [/^\/admin\/seasons\/[^/]+\/(sets|votes|weeks|run)(\/|$)/, 'matches'],
  [/^\/admin\/(users|announcement|look)(\/|$)/, 'site'],
];
const OF_ACTION: Record<string, AdminPart> = { fighter: 'teams', team: 'teams', set: 'matches', vote: 'matches', week: 'matches', pc: 'matches', user: 'site', site: 'site' };

/** The part a request changes, or null when it changes none: reading, and storing a picture nothing uses yet. */
export function partOf(method: string, path: string): AdminPart | null {
  if (method === 'GET' || !path.startsWith('/admin/') || path === '/admin/pictures') return null;
  return OF_PATH.find(([like]) => like.test(path))?.[1] ?? 'season';
}
/** The part a change belongs to, for undoing it. */
export const partOfAction = (action: string): AdminPart => OF_ACTION[action.split('.')[0]!] ?? 'season';

export const allows = (parts: readonly string[] | null | undefined, part: string | null) => !parts || part === null || parts.includes(part);
