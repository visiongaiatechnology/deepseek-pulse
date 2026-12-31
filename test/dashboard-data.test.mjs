import assert from 'node:assert/strict';
import test from 'node:test';

import en from '../src/client/locales/en.js';
import {
  DASHBOARD_REFRESH_MS,
  PULSE_RANGES,
  backfillState,
  budgetPeriodLabelKey,
  budgetProgressWidth,
  buildChartData,
  cacheHitRateOf,
  defaultBudgetName,
  formatBudgetPercent,
  ledgerSummary,
  parseBudgetAmount,
  pricedInputTokensOf,
  rangeLabelKey,
  scopeLabelKey,
  totalTokensOf,
} from '../src/client/dashboardData.js';
import { safeFilename } from '../src/client/download.js';

function translator() {
  return (key, variables = {}) => (en[key] ?? key)
    .replace(/\{(\w+)\}/g, (match, name) => (Object.hasOwn(variables, name) ? String(variables[name]) : match));
}

test('dashboard token helpers sum priced and unpriced buckets without double counting', () => {
  const totals = {
    calls: 2,
    pricedCalls: 1,
    unpricedCalls: 1,
    priced: {
      uncachedInputTokens: 1000,
      cacheReadTokens: 4000,
      cacheWriteTokens: 20,
      outputTokens: 200,
    },
    unpriced: {
      uncachedInputTokens: 500,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 50,
    },
  };
  assert.equal(pricedInputTokensOf(totals), 5020);
  assert.equal(totalTokensOf(totals), 5770);
  assert.equal(cacheHitRateOf(totals, 'en'), '79.7%');
  assert.equal(cacheHitRateOf({ priced: totals.priced, unpriced: totals.unpriced, calls: 1 }, 'en'), '79.7%');
  assert.equal(cacheHitRateOf({}, 'en'), null);
  assert.equal(totalTokensOf(null), 0);
});

test('chart data produces stacked percentages, labels and tooltips', () => {
  const buckets = [
    {
      key: '2026-12-17',
      totals: { calls: 1, priced: { costNanoUsd: 1_000_000 } },
      costByBand: { peak: 0, offPeak: 1_000_000 },
    },
    {
      key: '2026-12-18',
      totals: { calls: 2, priced: { costNanoUsd: 2_000_000 } },
      costByBand: { peak: 1_500_000, offPeak: 500_000 },
    },
  ];
  const data = buildChartData(buckets, 'day', 'en', translator());
  assert.equal(data.empty, false);
  assert.equal(data.maxCost, 2_000_000);
  assert.equal(data.bars.length, 2);
  assert.equal(data.bars[0].peakPct, 0);
  assert.equal(data.bars[0].offPeakPct, 50);
  assert.equal(data.bars[0].showLabel, true);
  assert.equal(data.bars[1].peakPct, 75);
  assert.equal(data.bars[1].offPeakPct, 25);
  assert.equal(data.bars[1].totalPct, 100);
  assert.match(data.bars[1].title, /2 Calls/);
  assert.match(data.bars[1].longLabel, /2026/);
  assert.equal(data.bars[1].shortLabel.length > 0, true);
});

test('chart data scales mismatched band sums to the bucket cost and handles months', () => {
  const buckets = [{
    key: '2026-12-01',
    totals: { calls: 1, priced: { costNanoUsd: 1_000 } },
    costByBand: { peak: 800, offPeak: 400 },
  }];
  const data = buildChartData(buckets, 'month', 'en', translator());
  assert.equal(data.bars[0].peakPct, 66.66666666666667);
  assert.equal(data.bars[0].offPeakPct, 33.333333333333336);
  assert.equal(data.bars[0].longLabel, 'December 2026');
  assert.equal(data.bars[0].shortLabel, 'Dec 26');
  assert.equal(buildChartData([], 'day', 'en', translator()).empty, true);
});

test('budget form parsing and formatting are exact and locale-aware', () => {
  assert.equal(parseBudgetAmount('10'), 10_000_000_000);
  assert.equal(parseBudgetAmount('0,50'), 500_000_000);
  assert.equal(parseBudgetAmount('0'), null);
  assert.equal(parseBudgetAmount('-5'), null);
  assert.equal(parseBudgetAmount('nope'), null);
  assert.equal(formatBudgetPercent(0.42, 'en'), '42%');
  assert.equal(formatBudgetPercent(1.284, 'en'), '128%');
  assert.match(formatBudgetPercent(0.5, 'de'), /^50[\s\u00a0\u202f]?%$/);
  assert.equal(budgetProgressWidth(0.42), 42);
  assert.equal(budgetProgressWidth(1.284), 100);
  assert.equal(budgetProgressWidth(-1), 0);
  assert.equal(budgetProgressWidth(Number.NaN), 0);
});

test('range, scope and budget period labels map to stable translation keys', () => {
  assert.deepEqual(PULSE_RANGES, ['today', '7d', '30d', 'all']);
  assert.equal(rangeLabelKey('7d'), 'dashboard.range.7d');
  assert.equal(rangeLabelKey('bogus'), 'dashboard.range.7d');
  assert.equal(scopeLabelKey('session'), 'dashboard.scope.session');
  assert.equal(scopeLabelKey('all'), 'dashboard.scope.all');
  assert.equal(scopeLabelKey('bogus'), 'dashboard.scope.all');
  assert.equal(budgetPeriodLabelKey('day'), 'dashboard.budget.period.day');
  assert.equal(budgetPeriodLabelKey('week'), 'dashboard.budget.period.week');
  assert.equal(budgetPeriodLabelKey('month'), 'dashboard.budget.period.month');
  assert.equal(budgetPeriodLabelKey('total'), 'dashboard.range.all');
  assert.equal(defaultBudgetName(translator(), 'month'), 'Monthly budget');
  assert.equal(DASHBOARD_REFRESH_MS, 15_000);
});

test('coverage summary extracts ledger state safely and download names are sanitized', () => {
  const summary = ledgerSummary({
    coverage: {
      ledger: {
        sessions: 3,
        entries: 7,
        backfill: { running: true, done: 2, total: 9 },
        budgetErrors: ['bad budget'],
        loadErrors: [],
      },
      range: { sessions: 2, entries: 4 },
    },
  });
  assert.equal(summary.sessions, 3);
  assert.equal(summary.entries, 7);
  assert.equal(summary.rangeSessions, 2);
  assert.equal(summary.rangeEntries, 4);
  assert.equal(summary.backfill.running, true);
  assert.equal(summary.budgetErrors.length, 1);
  assert.equal(ledgerSummary(null), null);
  assert.equal(safeFilename('../../etc/passwd.csv'), 'etc-passwd.csv');
  assert.equal(safeFilename(''), 'deepseek-pulse.csv');
  assert.equal(safeFilename('deepseek-pulse-all-2026-12-18.csv'), 'deepseek-pulse-all-2026-12-18.csv');
  assert.deepEqual(
    backfillState({ attached: true, running: false, total: 0, done: 0 }),
    { state: 'done', done: 0, total: 0 },
  );
  assert.deepEqual(
    backfillState({ attached: true, running: true, total: 9, done: 2 }),
    { state: 'running', done: 2, total: 9 },
  );
  assert.deepEqual(
    backfillState({ attached: false, running: false, total: 0, done: 0 }),
    { state: 'pending', done: 0, total: 0 },
  );
});
