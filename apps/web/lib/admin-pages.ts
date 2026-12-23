// Kept out of admin-frame.tsx: that file runs in the browser, and a server page can't call a function from it.

import { allows } from '../../api/src/domain/adminParts';

/** Every admin page, by what it is about. The empty name is /admin itself. */
export const ADMIN_PAGES = [
  ['Teams', [['', 'Fighters'], ['teams', 'One team'], ['all-teams', 'All teams']]],
  ['Matches', [['schedule', 'Schedule'], ['votes', 'Votes'], ['runner', 'Match PC']]],
  ['Season', [['seasons', 'All seasons'], ['season', 'Setup and calendar'], ['rules', 'Rules'], ['leagues', 'Fantasy leagues'], ['test', 'Test mode']]],
  ['Site', [['people', 'People and notices'], ['look', 'Name and colors'], ['history', 'History']]],
] as const;
/** The groups an admin can change. `parts` is null for an admin who can change everything. */
export const pagesFor = (parts?: readonly string[] | null) => ADMIN_PAGES.filter(([label]) => allows(parts, label.toLowerCase()));
/** Whether this admin can open the page. */
export const canOpen = (parts: readonly string[] | null | undefined, page: string) => pagesFor(parts).some(([, pages]) => pages.some(([p]) => p === page));
export const isAdminPage = (page: string) => ADMIN_PAGES.some(([, pages]) => pages.some(([p]) => p === page));
