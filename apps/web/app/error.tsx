'use client';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <div className="page"><h1 className="page-head">League data isn’t loading</h1><p className="notice">The league server didn’t respond. Try again in a moment.</p><button type="button" onClick={reset}>Try again</button></div>;
}
