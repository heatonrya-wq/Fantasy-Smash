'use client';
import { useEffect, useState, type ReactNode } from 'react';

const toLocal = (iso: string) => { const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };

/** Picks a time in the visitor's own time zone and reports it as an exact moment, or '' when it's empty. */
export function LocalTime({ label, value, onChange, children }: { label: string; value: string; onChange: (iso: string) => void; children?: ReactNode }) {
  const [local, setLocal] = useState('');
  // The server doesn't know the visitor's time zone, so the time is filled in here.
  useEffect(() => setLocal(value ? toLocal(value) : ''), [value]);
  return (
    <label>{label}
      <input type="datetime-local" value={local} onChange={e => {
        setLocal(e.target.value);
        const at = new Date(e.target.value);
        onChange(Number.isNaN(at.getTime()) ? '' : at.toISOString());
      }} />
      {children}
    </label>
  );
}
