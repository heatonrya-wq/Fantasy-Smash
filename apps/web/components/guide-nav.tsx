'use client';
import Link from 'next/link';
import { Picker } from './admin-frame';

/** The guide's sections. On a phone they are a dropdown. */
export function GuideNav({ sections, current }: { sections: Array<{ id: string; label: string }>; current: string }) {
  const pages = sections.map((s, i) => ({ id: s.id, name: s.label, href: i ? `/about/${s.id}` : '/about' }));
  return <>
    <Picker className="guide-pick" label="How to Play" value={pages.find(p => p.id === current)!.href} groups={[{ options: pages }]} />
    <nav className="guide-nav" aria-label="Guide sections">{pages.map(p => <Link key={p.id} href={p.href} aria-current={p.id === current ? 'page' : undefined}>{p.name}</Link>)}</nav>
  </>;
}
