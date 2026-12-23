import type { YoutubeView } from './types';

/** What is wrong with making lives at all, or nothing. */
export function youtubeTrouble({ pcs }: Pick<YoutubeView, 'pcs'>): string | null {
  const ready = pcs.filter(pc => pc.connected);
  if (!ready.length) return 'YouTube isn’t connected. Connect it in the app on the match PC, under League matches.';
  if (ready.some(pc => pc.open && !pc.problem)) return null;
  const open = ready.find(pc => pc.open);
  return open ? `${open.name}: ${open.problem}` : `The app isn’t open on ${ready.map(pc => pc.name).join(' or ')}, so no live can be made.`;
}
