import assert from 'node:assert/strict';
import test from 'node:test';

import { buildPulseSnapshot } from '../src/host/analytics.js';
import { buildPulseCsv, csvCell } from '../src/host/csv.js';
import { createZoneClock } from '../src/host/time.js';
import { contributionFrom } from '../src/host/usage.js';
import {
  NOW,
  OFFPEAK,
  PEAK,
  buildAnalyticsFixture,
} from './pulse-fixtures.mjs';

const request = (overrides = {}) => ({
  range: '7d',
  tz: 'UTC',
  scope: 'all',
  sessionId: null,
  ...overrides,
});

function snapshotFor(input, overrides = {}, now = NOW) {
  return buildPulseSnapshot(input, request(overrides), now);
}

test('all-session aggregation matches the ledger entries and groups sessions by root', () => {
  const { snapshot, ids } = buildAnalyticsFixture();
  const { payload } = snapshotFor(snapshot);

  assert.equal(payload.version, 1);
  assert.equal(payload.range.granularity, 'day');
  assert.equal(payload.range.from, Date.parse('2026-12-12T00:00:00Z'));
  assert.equal(payload.totals.calls, 3);
  assert.equal(payload.totals.pricedCalls, 2);
  assert.equal(payload.totals.unpricedCalls, 1);
  assert.equal(payload.totals.priced.costNanoUsd, 1_708_000);
  assert.equal(payload.totals.byModel.flash.costNanoUsd, 564_000);
  assert.equal(payload.totals.byModel.pro.costNanoUsd, 1_144_000);
  assert.equal(payload.totals.unpriced.uncachedInputTokens, 500);
  assert.equal(payload.totals.unpriced.outputTokens, 50);
  assert.deepEqual(payload.coverage.range, {
    from: payload.range.from,
    to: payload.range.to,
    entries: 3,
    sessions: 3,
    roots: 2,
    earliestAt: OFFPEAK,
    latestAt: PEAK + 1000,
  });
  assert.deepEqual(payload.coverage.unpricedReasons, { provider: 1 });

  assert.equal(payload.sessionGroupCount, 2);
  assert.equal(payload.sessionGroups.length, 2);
  const main = payload.sessionGroups[0];
  assert.equal(main.rootSessionId, ids.rootA);
  assert.equal(main.title, 'Main task');
  assert.equal(main.workspaceId, '/work/project-a');
  assert.equal(main.workspaceLabel, 'project-a');
  assert.equal(main.sessionCount, 2);
  assert.equal(main.subagentSessionCount, 1);
  assert.equal(main.totals.priced.costNanoUsd, 1_708_000);
  assert.equal(main.totals.calls, 2);
  assert.equal(main.lastAt, PEAK);

  const other = payload.sessionGroups[1];
  assert.equal(other.rootSessionId, ids.rootC);
  assert.equal(other.title, '=SUM(1,2)');
  assert.equal(other.totals.calls, 1);
  assert.equal(other.totals.unpricedCalls, 1);
  assert.equal(other.totals.priced.costNanoUsd, 0);

  assert.equal(payload.sessionRowCount, 3);
  assert.deepEqual(payload.sessionRows.map((row) => row.sessionId), [
    ids.childB, ids.rootA, ids.rootC,
  ]);
  assert.equal(payload.sessionRows[0].isSubagent, true);
  assert.equal(payload.sessionRows[0].title, 'Research');
  assert.equal(payload.sessionRows[0].rootSessionId, ids.rootA);
  assert.equal(payload.sessionRows[0].totals.priced.costNanoUsd, 1_144_000);
  assert.equal(payload.sessionRows[1].isSubagent, false);

  assert.equal(payload.routeCount, 3);
  assert.deepEqual(payload.routes.map((route) => route.model), [
    'deepseek-v4-pro', 'deepseek-flash', 'gpt-x',
  ]);
  assert.equal(payload.routes[0].modelKey, 'pro');
  assert.equal(payload.routes[2].modelKey, null);
  assert.equal(payload.workspaceCount, 2);
  assert.equal(payload.workspaces[0].workspaceLabel, 'project-a');
  assert.equal(payload.workspaces[0].totals.priced.costNanoUsd, 1_708_000);
  assert.equal(payload.workspaces[0].sessions, 2);
  assert.deepEqual(payload.costByBand, { peak: 564_000, offPeak: 1_144_000 });
});

test('range presets select the correct local days and sum their buckets exactly', () => {
  const { snapshot } = buildAnalyticsFixture();

  const today = snapshotFor(snapshot, { range: 'today' }).payload;
  assert.equal(today.range.from, Date.parse('2026-12-18T00:00:00Z'));
  assert.equal(today.totals.calls, 2);
  assert.equal(today.totals.priced.costNanoUsd, 564_000);
  assert.equal(today.totals.unpricedCalls, 1);
  assert.equal(today.buckets.length, 1);
  assert.equal(today.buckets[0].key, '2026-12-18');

  const month = snapshotFor(snapshot, { range: '30d' }).payload;
  assert.equal(month.buckets.length, 30);
  assert.equal(month.buckets.reduce((sum, bucket) => sum + bucket.totals.calls, 0), 3);
  assert.equal(month.buckets.reduce((sum, bucket) => sum + bucket.totals.priced.costNanoUsd, 0), 1_708_000);
  assert.equal(month.buckets.find((bucket) => bucket.key === '2026-12-17').totals.priced.costNanoUsd, 1_144_000);
  assert.equal(month.buckets.find((bucket) => bucket.key === '2026-12-18').totals.calls, 2);
  assert.equal(month.buckets.find((bucket) => bucket.key === '2026-12-18').costByBand.peak, 564_000);

  const all = snapshotFor(snapshot, { range: 'all' }).payload;
  assert.equal(all.range.from, Date.parse('2026-12-17T00:00:00Z'));
  assert.equal(all.buckets.length, 2);
  assert.equal(all.buckets.reduce((sum, bucket) => sum + bucket.totals.priced.costNanoUsd, 0), 1_708_000);
});

test('all-time chart granularity moves from days to weeks to months', () => {
  const { snapshot } = buildAnalyticsFixture();
  const weekly = snapshotFor(snapshot, { range: 'all' }, Date.parse('2027-04-15T12:00:00Z')).payload;
  assert.equal(weekly.range.granularity, 'week');
  assert.equal(weekly.range.from, Date.parse('2026-12-17T00:00:00Z'));
  assert.equal(weekly.buckets[0].key, '2026-12-14');
  assert.equal(weekly.buckets.reduce((sum, bucket) => sum + bucket.totals.calls, 0), 3);
  assert.equal(weekly.buckets.reduce((sum, bucket) => sum + bucket.totals.priced.costNanoUsd, 0), 1_708_000);

  const monthly = snapshotFor(snapshot, { range: 'all' }, Date.parse('2029-01-15T12:00:00Z')).payload;
  assert.equal(monthly.range.granularity, 'month');
  assert.equal(monthly.buckets.find((bucket) => bucket.key === '2026-12-01').totals.calls, 3);
  assert.equal(monthly.buckets.reduce((sum, bucket) => sum + bucket.totals.unpricedCalls, 0), 1);
});

test('session scope resolves a subagent to its root tree and keeps budgets account-wide', () => {
  const { snapshot, ids } = buildAnalyticsFixture();
  const { payload } = snapshotFor(snapshot, { scope: 'session', sessionId: ids.childB });

  assert.equal(payload.scope.id, 'session');
  assert.equal(payload.scope.rootSessionId, ids.rootA);
  assert.equal(payload.scope.title, 'Main task');
  assert.equal(payload.totals.calls, 2);
  assert.equal(payload.totals.priced.costNanoUsd, 1_708_000);
  assert.equal(payload.totals.unpricedCalls, 0);
  assert.equal(payload.sessionRowCount, 2);
  assert.deepEqual(payload.sessionRows.map((row) => row.sessionId), [ids.childB, ids.rootA]);
  assert.equal(payload.sessionGroupCount, 1);
  assert.equal(payload.sessionGroups[0].rootSessionId, ids.rootA);
  assert.equal(payload.coverage.range.entries, 2);
  assert.ok(payload.sessionRows.every((row) => row.rootSessionId === ids.rootA));
  // Monthly spend includes root-ccc's unpriced call in count but not cost; it is
  // still the same account-wide budget spend regardless of the selected scope.
  assert.equal(payload.budgets.find((budget) => budget.id === 'b-month').spentNanoUsd, 1_708_000);
  assert.equal(payload.budgets.find((budget) => budget.id === 'b-month').state, 'warning');
  assert.equal(payload.budgets.find((budget) => budget.id === 'b-month').remainingNanoUsd, 292_000);
  assert.equal(payload.budgets.find((budget) => budget.id === 'b-day').state, 'over');
  assert.equal(payload.budgets.find((budget) => budget.id === 'b-day').overNanoUsd, 64_000);
});

test('a local-time day bucket uses the requested zone, not UTC', () => {
  const { snapshot } = buildAnalyticsFixture();
  // 2026-12-17 16:30 UTC is already 2026-12-18 00:30 in Shanghai.
  const entry = {
    id: 'tz:0',
    sessionId: 'tz-session',
    at: Date.parse('2026-12-17T16:30:00Z'),
    provider: 'deepseek-account',
    model: 'deepseek-flash',
    tokens: { uncachedInputTokens: 100, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 10 },
    turn: 1,
    step: 1,
    seq: 0,
    attempt: 0,
  };
  const single = {
    entries: [entry],
    sessionMeta: [{
      id: 'tz-session', createdAt: entry.at - 1000, cwd: null, origin: null,
      parentSession: null, title: null, titleUpdatedAt: null,
    }],
    headers: [{ id: 'tz-session', createdAt: entry.at - 1000, cwd: null, origin: null, parentSession: null }],
    budgets: [],
    budgetErrors: [],
    loadErrors: [],
    backfill: { attached: true, running: false, done: 1, total: 1, errorCount: 0, errors: [], startedAt: NOW, finishedAt: NOW },
  };
  const { payload } = snapshotFor(single, {
    tz: 'Asia/Shanghai', range: 'today', scope: 'all', sessionId: null,
  }, Date.parse('2026-12-18T02:00:00Z'));
  assert.equal(payload.buckets.length, 1);
  assert.equal(payload.buckets[0].key, '2026-12-18');
  assert.equal(payload.buckets[0].totals.calls, 1);
  assert.equal(payload.coverage.range.entries, 1);
});

test('CSV export protects formulas, quotes fields and emits exact nano-USD-derived costs', () => {
  const { snapshot } = buildAnalyticsFixture();
  const { payload, filtered } = snapshotFor(snapshot);
  const clock = createZoneClock('UTC');
  const csv = buildPulseCsv(filtered, clock);

  assert.match(csv, /^\uFEFFtimestamp_utc,local_datetime,local_date,time_zone,/);
  assert.equal(csv.split('\r\n').filter((line) => line.length > 0).length, 4);
  assert.match(csv, /"'=SUM\(1,2\)"/);
  assert.match(csv, /2026-12-17T10:07:47\.000Z,2026-12-17 10:07:47,2026-12-17,UTC,/);
  assert.match(csv, /,deepseek-account,deepseek-v4-pro,pro,1,,off-peak,0,1000,4000,0,200,0\.001144000,1144000,0\.003696000,0\.002552000,/);
  assert.match(csv, /,openai,gpt-x,,0,provider,,0,500,0,0,50,0\.000000000,0,/);
  assert.match(csv, /Main task/);
  assert.match(csv, /\/work\/project-a/);
  assert.match(csv, /,deepseek-account,deepseek-flash,flash,1,,peak,0,1000,4000,0,200,0\.000564000,564000,0\.001740000,0\.001176000,/);
  assert.match(csv, /,root-aaa:0\r\n/);
  assert.equal(filtered.length, payload.coverage.range.entries);
  assert.equal(payload.totals.priced.costNanoUsd, 1_708_000);
});

test('CSV cell encoding guards spreadsheet formulas and quotes commas, quotes and newlines', () => {
  assert.equal(csvCell('=1+1'), "'=1+1");
  assert.equal(csvCell('+cmd'), "'+cmd");
  assert.equal(csvCell('  -2'), "'  -2");
  assert.equal(csvCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('a"b'), '"a""b"');
  assert.equal(csvCell('a\nb'), '"a\nb"');
  assert.equal(csvCell('plain'), 'plain');
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(12), '12');
});

test('malformed requests are rejected before any aggregation happens', () => {
  const { snapshot } = buildAnalyticsFixture();
  assert.throws(() => buildPulseSnapshot(snapshot, {
    range: '7d', tz: 'UTC', scope: 'all', sessionId: 'not-allowed',
  }, NOW), /sessionId must be null/);
  assert.throws(() => buildPulseSnapshot(snapshot, {
    range: '7d', tz: 'Mars/Olympus', scope: 'all', sessionId: null,
  }, NOW), /valid IANA/);
});

test('timestamps outside the Date range become unpriced instead of throwing', () => {
  const usage = {
    uncachedInputTokens: 1000,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 200,
  };
  const beyondRange = contributionFrom({
    provider: 'deepseek-account',
    model: 'deepseek-flash',
    atMs: Number.MAX_SAFE_INTEGER,
    usage,
  });
  assert.equal(beyondRange.priced, false);
  assert.equal(beyondRange.reason, 'range');
  const beforeEpoch = contributionFrom({
    provider: 'deepseek-account',
    model: 'deepseek-flash',
    atMs: -1,
    usage,
  });
  assert.equal(beforeEpoch.priced, false);
  assert.equal(beforeEpoch.reason, 'preTariff');
});
