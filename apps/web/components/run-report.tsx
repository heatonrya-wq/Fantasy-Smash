import { ColHead } from './tip';
import type { RunReport } from '../lib/types';

// The report of an automatic test season.

export const number = (n = 0) => n.toLocaleString('en-US');
export const long = (s = 0) => (s < 90 ? `${s} seconds` : s < 5400 ? `${Math.round(s / 60)} minutes` : `${(s / 3600).toFixed(1)} hours`);
const time = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);

export function Report({ r }: { r: RunReport }) {
  return (<>
    <div className="sec"><h2>Report</h2></div>
    <p className={`notice ${r.passed ? '' : 'bad'}`}><b>{r.passed ? 'Passed.' : r.error ? `The run failed: ${r.error}` : r.problemCount || r.failed || r.late?.picks || r.late?.votes ? 'Problems found.' : 'Stopped before the end. No problems so far.'}</b>{r.requests !== undefined && <> {number(r.leagues)} leagues with {number(r.owners)} owners, {number(r.matches)} matches, {number(r.ballots)} votes and {number(r.trades)} trades, in {long(r.seconds)}.</>}</p>
    {r.requests !== undefined && <ul className="run-checks">
      <li>{r.problemCount ? <b className="bad">{number(r.problemCount)} league problems</b> : 'Every league’s scores match a separate count of the games.'}</li>
      <li>{r.failed ? <b className="bad">{number(r.failed)} of {number(r.requests)} requests failed</b> : `All ${number(r.requests)} requests were answered.`}</li>
      <li>{r.late && (r.late.picks || r.late.votes) ? <b className="bad">{number(r.late.picks)} picks and {number(r.late.votes)} votes came too late</b> : 'Every pick and vote was on time.'}</li>
    </ul>}
    {!!r.problems?.length && <details open><summary>League problems</summary><ul>{r.problems.slice(0, 50).map((p, i) => <li key={i}>{p}</li>)}</ul></details>}
    {!!r.errors?.length && <details open><summary>Errors</summary><ul>{r.errors.slice(0, 50).map(e => <li key={e.what}>{e.what} ({number(e.times)} times)</li>)}</ul></details>}
    {!!r.routes?.length && <Slow title="Slowest requests" rows={r.routes.slice(0, 12).map(x => ({ name: x.route, ...x }))} />}
    {!!r.work?.length && <Slow title="Slowest background work" rows={r.work.slice(0, 12).map(x => ({ name: x.what, ...x }))} />}
  </>);
}
const Slow = ({ title, rows }: { title: string; rows: Array<{ name: string; count: number; median: number; p95: number; slowest: number }> }) => (
  <details><summary>{title}</summary><div className="table-wrap"><table>
    <thead><tr><th>What</th><th className="n">Times</th><th className="n"><ColHead tip="The middle time: half were quicker.">Usual</ColHead></th><th className="n"><ColHead tip="Only 1 in 20 took longer than this.">Slowest 5%</ColHead></th><th className="n">Slowest</th></tr></thead>
    <tbody>{rows.map(x => <tr key={x.name}><td>{x.name}</td><td className="n">{number(x.count)}</td><td className="n">{time(x.median)}</td><td className="n">{time(x.p95)}</td><td className="n">{time(x.slowest)}</td></tr>)}</tbody>
  </table></div></details>
);
