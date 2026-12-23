'use server';
import { revalidatePath } from 'next/cache';
import { ownerPath, send } from '../../../lib/api';
import type { StagePick } from '../../../lib/types';

const again = () => { for (const path of ['/stages', '/leagues', '/sets', '/votes']) revalidatePath(path, 'layout'); };

/** An owner's song for their fighter's home stage, saved with the team's week like on Manage teams. Null: the game picks. */
export async function pickSong(owner: string, stage: string, pick: StagePick, song: string | null): Promise<string | null> {
  const matches = pick.matches.map(({ id, team, version, songs: { [stage]: _, ...rest } }) => ({ id, team, version, songs: song ? { ...rest, [stage]: song } : rest }));
  const { error, code } = await send('PUT', ownerPath({ owner, stepIn: false }, 'week'), { week: pick.week, matches });
  again();
  return !error ? null : code === 'match_locked' ? 'This match has locked.' : code === 'changed_since' ? 'This was changed somewhere else. Pick again.' : error;
}

export async function voteSong(question: string, optionId: string): Promise<string | null> {
  const { error } = await send('PUT', `/v1/vote-questions/${encodeURIComponent(question)}/ballot`, { optionId });
  again();
  return error ?? null;
}
