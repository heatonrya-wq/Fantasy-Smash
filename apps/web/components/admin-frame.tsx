'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTransition, type ReactNode } from 'react';
import { Managed } from './managed';
import { ADMIN_PAGES, menuFor } from '../lib/admin-pages';

export interface PickerGroup { label?: string; options: Array<{ href: string; name: string }> }

/** A dropdown that opens a page. It replaces rows of buttons where the list can get long. */
export function Picker({ label, value, groups, className = '' }: { label: string; value: string; groups: PickerGroup[]; className?: string }) {
  const router = useRouter(), [busy, start] = useTransition();
  const list = (g: PickerGroup) => g.options.map(o => <option key={o.href} value={o.href}>{o.name}</option>);
  return (
    <label className={`picker ${className}`}><span>{label}</span>
      <select value={value} aria-busy={busy} onChange={x => { const to = x.target.value; start(() => router.push(to)); }}>
        {groups.filter(g => g.options.length).map(g => g.label ? <optgroup key={g.label} label={g.label}>{list(g)}</optgroup> : list(g))}
      </select>
    </label>
  );
}

interface FrameSeason { id: string; name: string; phase: string; test: boolean; managed?: boolean }

export function AdminFrame({ page, seasonId, seasons, parts, children }: { parts?: string[] | null; page: string; seasonId: string; seasons: FrameSeason[]; children: ReactNode }) {
  const to = (p: string, season = seasonId) => `/admin${p && `/${p}`}?season=${season}`;
  const managed = !!seasons.find(s => s.id === seasonId)?.managed, menu = menuFor(parts, managed);
  const title = ADMIN_PAGES.flatMap(([, pages]) => pages.map(([p, name]) => [p, name])).find(([p]) => p === page)?.[1] ?? 'Admin';
  const of = (label: string, wanted: (s: FrameSeason) => boolean): PickerGroup => ({ label, options: seasons.filter(wanted).map(s => ({ href: to(page, s.id), name: s.name })) });
  return (
    <div className="page admin">
      <div className="admin-top">
        <h1>{title}</h1>
        {seasons.length > 1 && !['people', 'runner'].includes(page) && <Picker label="Season" value={to(page)} groups={[
          of('Open', s => !s.test && !['setup', 'complete'].includes(s.phase)), of('Hidden', s => !s.test && s.phase === 'setup'),
          of('Over', s => !s.test && s.phase === 'complete'), of('Test seasons', s => s.test)]} />}
        <Picker className="admin-jump" label="Page" value={to(page)} groups={menu.map(([label, pages]) => ({ label, options: pages.map(([p, name]) => ({ href: to(p), name })) }))} />
      </div>
      <div className="admin-body">
        <nav className="admin-menu" aria-label="Admin pages">{menu.map(([label, pages]) => (
          <div key={label}><b>{label}</b>{pages.map(([p, name]) => <Link key={p} aria-current={p === page ? 'page' : undefined} href={to(p)}>{name}</Link>)}</div>
        ))}</nav>
        <div className="admin-main"><Managed on={managed}>{children}</Managed></div>
      </div>
    </div>
  );
}
