'use client';
import { useRouter } from 'next/navigation';
import { startTransition, useCallback, useEffect } from 'react';
import { NotLoading } from '../components/keep-page';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  // Both are needed: `reset` alone shows the same failed answer again.
  const again = useCallback(() => startTransition(() => { router.refresh(); reset(); }), [router, reset]);
  useEffect(() => { const t = setInterval(again, 10_000); return () => clearInterval(t); }, [again]);
  return <NotLoading again={again} />;
}
