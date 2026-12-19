'use client';
import { useState, useTransition } from 'react';
import { makeCode } from '../app/admin/runner/actions';

export function ConnectPc() {
  const [result, setResult] = useState<{ code?: string; error?: string }>({});
  const [copied, setCopied] = useState(false);
  const [busy, start] = useTransition();
  return (<>
    <button className="btn" disabled={busy} onClick={() => start(async () => { setCopied(false); setResult(await makeCode()); })}>{busy ? 'Making a code…' : 'Make a code'}</button>
    {result.error && <p role="alert">{result.error}</p>}
    {result.code && (<>
      <p style={{ marginTop: 16 }}><b>Paste this in the command center, under League matches.</b> It works like a password, so don’t share it. It won’t be shown again.</p>
      <div className="row"><input readOnly aria-label="Code" value={result.code} style={{ flex: 1 }} onFocus={e => e.target.select()} />
        <button onClick={async () => { await navigator.clipboard.writeText(result.code!); setCopied(true); }}>{copied ? 'Copied' : 'Copy'}</button></div></>)}
  </>);
}
