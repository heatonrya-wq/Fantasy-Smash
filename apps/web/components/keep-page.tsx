'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, type ReactNode } from 'react';

const AGAIN_MS = 5000;

/** Shows the page. When it couldn't be loaded again (no children), the last one stays, with everything open in it, and it tries again by itself. */
export function KeepPage({ children }: { children: ReactNode }) {
  const router = useRouter(), last = useRef<ReactNode>(null), failed = !children;
  if (children) last.current = children;
  useEffect(() => {
    if (!failed) return;
    const t = setInterval(() => router.refresh(), AGAIN_MS);
    return () => clearInterval(t);
  }, [failed, router]);
  return last.current ?? <NotLoading again={() => router.refresh()} />;
}

export const NotLoading = ({ again }: { again: () => void }) => (
  <div className="page"><h1 className="page-head">League data isn’t loading</h1><p className="notice">The league server didn’t respond. This page tries again by itself.</p><button type="button" onClick={again}>Try again</button></div>
);
