'use client';
import Link from 'next/link';
import { useEffect, useRef } from 'react';

/** The guide's sections. On a phone they are one row that scrolls sideways, so the open one is brought into view. */
export function GuideNav({ sections, current }: { sections: Array<{ id: string; label: string }>; current: string }) {
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = nav.current, on = el?.querySelector<HTMLElement>('[aria-current]');
    if (el && on) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
  }, [current]);
  return <nav className="guide-nav" aria-label="Guide sections" ref={nav}>
    {sections.map((s, i) => <Link key={s.id} href={i ? `/about/${s.id}` : '/about'} aria-current={s.id === current ? 'page' : undefined}>{s.label}</Link>)}
  </nav>;
}
