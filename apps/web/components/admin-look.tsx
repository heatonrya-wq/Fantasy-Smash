'use client';
import * as act from '../app/admin/actions';
import { ALWAYS_SHOWN, colorProblem, HOME_PARTS, MENU, SITE_DESCRIPTION, SITE_NAME, STANDARD_COLORS, type Look } from '../../api/src/domain/look';
import { colorsOf } from '../lib/look';
import { Status, useEdit } from './admin-forms';
import { PictureField } from './picture-field';
import { unsaved, Why } from './tip';

const COLORS = [['accent', 'Links and buttons'], ['background', 'Background'], ['panel', 'Boxes']] as const;

/** The site's name, logo, colors, menu and home page. */
export function LookForm({ look }: { look: Look }) {
  const e = useEdit({
    name: look.name ?? SITE_NAME, description: look.description ?? SITE_DESCRIPTION, logoUrl: look.logoUrl ?? '',
    accent: look.accent ?? STANDARD_COLORS.accent, background: look.background ?? STANDARD_COLORS.background, panel: look.panel ?? STANDARD_COLORS.panel,
    labels: { ...MENU, ...look.labels } as Record<string, string>, hidden: look.hidden ?? [], home: look.home ?? Object.keys(HOME_PARTS),
  }), v = e.value;
  const problem = colorProblem(v), off = Object.keys(HOME_PARTS).filter(k => !v.home.includes(k));
  const move = (i: number, by: number) => { const home = [...v.home]; [home[i], home[i + by]] = [home[i + by]!, home[i]!]; e.set({ home }); };
  return (
    <form className="card profile look" onSubmit={x => { x.preventDefault(); e.run(() => act.saveLook(v)); }}>
      <label>Site name<input maxLength={30} required value={v.name} onChange={x => e.set({ name: x.target.value })} /></label>
      <label>Description for search results and shared links<input maxLength={200} value={v.description} onChange={x => e.set({ description: x.target.value })} /></label>
      <PictureField label="Logo" value={v.logoUrl} onChange={logoUrl => e.set({ logoUrl })} />
      <fieldset><legend>Colors</legend>
        <div className="look-colors">
          {COLORS.map(([k, label]) => <label key={k} className="check"><input type="color" value={v[k]} onChange={x => e.set({ [k]: x.target.value })} /> {label}</label>)}
          <button type="button" onClick={() => e.set({ ...STANDARD_COLORS })}>Standard colors</button>
        </div>
        <div className="look-preview" style={colorsOf(v)}><div><b>{v.name}</b><span>Text in a box</span><i>Link</i><em>Button</em></div></div>
        {problem && <p role="alert"><b>{problem}</b></p>}
      </fieldset>
      <fieldset><legend>Menu</legend>
        <div className="pick-grid">{Object.entries(MENU).map(([href, name]) => (
          <div key={href}>
            <label>{name}<input maxLength={20} value={v.labels[href]} onChange={x => e.set({ labels: { ...v.labels, [href]: x.target.value } })} /></label>
            {!ALWAYS_SHOWN.includes(href) && <label className="check"><input type="checkbox" checked={!v.hidden.includes(href)} onChange={x => e.set({ hidden: x.target.checked ? v.hidden.filter(h => h !== href) : [...v.hidden, href].sort() })} /> In the menu</label>}
          </div>
        ))}</div>
        <span className="small muted">A page that isn’t in the menu still opens from links to it.</span>
      </fieldset>
      <fieldset><legend>Home page</legend>
        <ol className="look-home">{v.home.map((k, i) => (
          <li key={k}><span>{HOME_PARTS[k]}</span>
            <button type="button" aria-label={`Move ${HOME_PARTS[k]} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
            <button type="button" aria-label={`Move ${HOME_PARTS[k]} down`} disabled={i === v.home.length - 1} onClick={() => move(i, 1)}>↓</button>
            <button type="button" aria-label={`Hide ${HOME_PARTS[k]}`} disabled={v.home.length === 1} onClick={() => e.set({ home: v.home.filter(x => x !== k) })}>Hide</button></li>
        ))}</ol>
        {off.length > 0 && <div className="row actions">{off.map(k => <button key={k} type="button" onClick={() => e.set({ home: [...v.home, k] })}>Show {HOME_PARTS[k]}</button>)}</div>}
      </fieldset>
      <div className="row actions">
        <Why reason={problem ?? unsaved(e)}><button disabled={e.busy || !e.changed || !!problem}>{e.busy ? 'Saving…' : 'Save'}</button></Why>
        {Object.keys(look).length > 0 && <button type="button" disabled={e.busy} onClick={() => { if (confirm('Go back to the standard name, logo, colors, menu and home page?')) e.run(() => act.saveLook({})); }}>Reset everything</button>}
      </div>
      <Status state={e.state} />
    </form>
  );
}
