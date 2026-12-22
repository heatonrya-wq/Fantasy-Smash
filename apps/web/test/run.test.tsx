import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { Report } from '../components/run-report';

const text = (r: object) => renderToStaticMarkup(<Report r={r} />).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const full = { requests: 1200, failed: 0, late: { picks: 0, votes: 0 }, leagues: 10, owners: 80, matches: 40, ballots: 300, trades: 4, seconds: 75, problems: [], problemCount: 0, errors: [], routes: [], work: [] };

test('the report only says passed when it did, and names what went wrong', () => {
  assert.match(text({ ...full, passed: true }), /Passed\. 10 leagues with 80 owners.*75 seconds.*Every league’s scores match.*All 1,200 requests were answered/);
  assert.match(text({ ...full, passed: false }), /Stopped before the end\. No problems so far/);
  const bad = text({ ...full, passed: false, failed: 3, late: { picks: 2, votes: 0 }, problemCount: 1, problems: ['League 4, week 2: wrong'], errors: [{ what: 'GET /v1/me: 500 internal', times: 3 }] });
  assert.match(bad, /Problems found.*1 league problems.*3 of 1,200 requests failed.*2 picks and 0 votes came too late.*League 4, week 2: wrong.*GET \/v1\/me: 500 internal \(3 times\)/);
  assert.match(text({ error: 'No database' }), /The run failed: No database/);
});
