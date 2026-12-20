'use client';
import { useState, useTransition } from 'react';
import { makeCode, savePriority } from '../app/admin/runner/actions';

export function ConnectPc() {
  const [name,setName] = useState('');
  const [result, setResult] = useState<{ code?: string; error?: string }>({});
  const [copied, setCopied] = useState(false);
  const [busy, start] = useTransition();
  return (<>
    <label>PC name <input value={name} maxLength={40} placeholder="Match room" onChange={e=>{setName(e.target.value); setResult({});}} /></label>
    <button className="btn" disabled={busy || !name.trim()} onClick={() => start(async () => { setCopied(false); setResult(await makeCode(name.trim())); })}>{busy ? 'Making a code…' : 'Make a code'}</button>
    {result.error && <p role="alert">{result.error}</p>}
    {result.code && (<>
      <p style={{ marginTop: 16 }}><b>Paste this in the command center, under League matches.</b> It works like a password, so don’t share it. It won’t be shown again.</p>
      <div className="row"><input readOnly aria-label="Code" value={result.code} style={{ flex: 1 }} onFocus={e => e.target.select()} />
        <button onClick={async () => { await navigator.clipboard.writeText(result.code!); setCopied(true); }}>{copied ? 'Copied' : 'Copy'}</button></div></>)}
  </>);
}

export function Priority({id, name, priority}: {id:string; name:string; priority:number}) {
  const [busy,start] = useTransition();
  const [message,setMessage] = useState('');
  return <form className="row" onSubmit={e=>{
    e.preventDefault();
    const value = Number(new FormData(e.currentTarget).get('priority'));
    start(async()=>setMessage(await savePriority(id,value) || 'Saved.'));
  }}>
    <label>Priority <input type="number" name="priority" min={1} max={999} required defaultValue={priority} aria-label={name+' priority'} style={{width:84}} /></label>
    <button disabled={busy}>Save</button><span role="status">{message}</span>
  </form>;
}
