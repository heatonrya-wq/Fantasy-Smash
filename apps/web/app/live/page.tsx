import type { Metadata } from 'next';
import { Scoreboard } from '../../components/scoreboard';
import { LiveChat, type ChatLine } from '../../components/live-chat';
import { getLive, viewer, need, send } from '../../lib/api';
import '../messages.css';
import './watch.css';

export const metadata: Metadata = { title: 'Live' };

async function readChat(id: string) {
  'use server';
  const me = await viewer();
  if (!me?.teams.some(t => t.league_id === id)) return null;
  return (await need<ChatLine[]>('/v1/leagues/' + encodeURIComponent(id) + '/messages')).slice(0, 30);
}

async function postChat(id: string, body: string) {
  'use server';
  const result = await send('POST', '/v1/leagues/' + encodeURIComponent(id) + '/messages', { body });
  return result.error ?? null;
}

export default async function LivePage({ searchParams }: { searchParams: Promise<{ tv?: string; rehearsal?: string }> }) {
  const query = await searchParams;
  if (query.rehearsal !== undefined) return <Scoreboard first={{ state:'none', video:null }} tv rehearsal />;
  const first = await getLive();
  if (query.tv !== undefined) return <Scoreboard first={first} tv />;
  const me = await viewer().catch(() => null);
  const leagues = me?.teams.map(t => ({ id: t.league_id, name: t.league_name })) ?? [];
  return <div className="watch">
    <Scoreboard first={first} />
    <LiveChat leagues={leagues} readAction={readChat} postAction={postChat} />
  </div>;
}
