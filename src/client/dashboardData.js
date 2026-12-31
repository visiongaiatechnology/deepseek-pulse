/** Pure presentation helpers for the Pulse usage dashboard. */

import { PULSE_BUDGET_PERIODS, PULSE_RANGES, PULSE_SCOPES } from '../shared/pulse-contract.js';
import { parseUsdToNano } from '../shared/money.js';
import {
  formatInteger,
  formatPercent,
  formatUsd,
} from './format.js';

export { PULSE_BUDGET_PERIODS, PULSE_RANGES, PULSE_SCOPES };

const DAY_MS = 24 * 60 * 60 * 1000;
export const DASHBOARD_REFRESH_MS = 15_000;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function sumTokenUsage(tokens) {
  if (!isRecord(tokens)) return 0;
  return (tokens.uncachedInputTokens ?? 0)
    + (tokens.cacheReadTokens ?? 0)
    + (tokens.cacheWriteTokens ?? 0)
    + (tokens.outputTokens ?? 0);
}

export function totalTokensOf(totals) {
  if (!isRecord(totals)) return 0;
  return sumTokenUsage(totals.priced) + sumTokenUsage(totals.unpriced);
}

export function pricedInputTokensOf(totals) {
  if (!isRecord(totals) || !isRecord(totals.priced)) return 0;
  return totals.priced.uncachedInputTokens + totals.priced.cacheReadTokens + totals.priced.cacheWriteTokens;
}

export function cacheHitRateOf(totals, lang) {
  if (!isRecord(totals) || !isRecord(totals.priced)) return null;
  return formatPercent(totals.priced.cacheReadTokens, pricedInputTokensOf(totals), lang);
}

export function rangeLabelKey(range) {
  return `dashboard.range.${PULSE_RANGES.includes(range) ? range : '7d'}`;
}

export function scopeLabelKey(scope) {
  return scope === 'session' ? 'dashboard.scope.session' : 'dashboard.scope.all';
}

export function budgetPeriodLabelKey(period) {
  if (period === 'total') return 'dashboard.range.all';
  return `dashboard.budget.period.${PULSE_BUDGET_PERIODS.includes(period) ? period : 'month'}`;
}

export function defaultBudgetName(t, period) {
  return t('dashboard.budget.defaultName', { period: t(budgetPeriodLabelKey(period)) });
}

/** Parse a positive user-entered USD amount, returning null for invalid input. */
export function parseBudgetAmount(text) {
  const nano = parseUsdToNano(text);
  return nano !== null && nano > 0 ? nano : null;
}

/** Percentage string for a budget ratio, without clamping an overrun. */
export function formatBudgetPercent(ratio, lang) {
  if (!Number.isFinite(ratio) || ratio < 0) return '0%';
  return new Intl.NumberFormat(lang || 'en-US', {
    style: 'percent',
    maximumFractionDigits: 0,
  }).format(ratio);
}

export function budgetProgressWidth(ratio) {
  if (!Number.isFinite(ratio) || ratio <= 0) return 0;
  return Math.min(100, ratio * 100);
}

function bucketDate(bucket, granularity) {
  return new Date(`${bucket.key}T12:00:00Z`);
}

export function bucketLongLabel(bucket, granularity, lang) {
  const date = bucketDate(bucket, granularity);
  if (granularity === 'month') {
    return new Intl.DateTimeFormat(lang || 'en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(date);
  }
  return new Intl.DateTimeFormat(lang || 'en-US', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function bucketShortLabel(bucket, granularity, lang) {
  const date = bucketDate(bucket, granularity);
  if (granularity === 'month') {
    return new Intl.DateTimeFormat(lang || 'en-US', {
      month: 'short',
      year: '2-digit',
      timeZone: 'UTC',
    }).format(date);
  }
  return new Intl.DateTimeFormat(lang || 'en-US', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  }).format(date);
}

/**
 * Convert payload buckets into stacked bar geometry and labels.
 * Heights are percentages of the largest bucket; zero-cost buckets stay at 0.
 */
export function buildChartData(buckets, granularity, lang, t) {
  if (!Array.isArray(buckets) || buckets.length === 0) {
    return { maxCost: 0, bars: [], empty: true };
  }
  const normalized = buckets.map((bucket) => {
    const totals = bucket?.totals;
    const priced = isRecord(totals?.priced) ? totals.priced : null;
    const cost = priced && Number.isFinite(priced.costNanoUsd) ? priced.costNanoUsd : 0;
    const band = isRecord(bucket?.costByBand) ? bucket.costByBand : null;
    let offPeak = band && Number.isFinite(band.offPeak) ? band.offPeak : 0;
    let peak = band && Number.isFinite(band.peak) ? band.peak : 0;
    if (offPeak + peak > cost) {
      const scale = cost > 0 ? cost / (offPeak + peak) : 0;
      offPeak *= scale;
      peak *= scale;
    } else if (offPeak + peak < cost) {
      offPeak += cost - offPeak - peak;
    }
    return {
      key: bucket.key,
      cost,
      peak,
      offPeak,
      calls: totals?.calls ?? 0,
    };
  });
  const maxCost = Math.max(1, ...normalized.map((bucket) => bucket.cost));
  const labelIndexes = new Set();
  if (normalized.length <= 8) {
    for (let index = 0; index < normalized.length; index += 1) labelIndexes.add(index);
  } else {
    const target = 6;
    for (let step = 0; step < target; step += 1) {
      labelIndexes.add(Math.round((step * (normalized.length - 1)) / (target - 1)));
    }
  }
  const bars = normalized.map((bucket, index) => {
    const longLabel = bucketLongLabel(bucket, granularity, lang);
    const shortLabel = bucketShortLabel(bucket, granularity, lang);
    return {
      key: bucket.key,
      longLabel,
      shortLabel,
      showLabel: labelIndexes.has(index),
      calls: bucket.calls,
      cost: bucket.cost,
      peakPct: (bucket.peak / maxCost) * 100,
      offPeakPct: (bucket.offPeak / maxCost) * 100,
      totalPct: (bucket.cost / maxCost) * 100,
      title: `${longLabel} · ${formatUsd(bucket.cost, lang)} · ${formatInteger(bucket.calls, lang)} ${t('dashboard.calls')}`,
    };
  });
  return { maxCost, bars, empty: false };
}

/**
 * Determine which range spans should be shown in an accessible table and
 * expose a compact date label for the session rows.
 */
export function ledgerSummary(payload) {
  if (!isRecord(payload)) return null;
  const coverage = isRecord(payload.coverage) ? payload.coverage : {};
  const ledger = isRecord(coverage.ledger) ? coverage.ledger : {};
  const range = isRecord(coverage.range) ? coverage.range : {};
  return {
    sessions: ledger.sessions ?? 0,
    entries: ledger.entries ?? 0,
    rangeSessions: range.sessions ?? 0,
    rangeEntries: range.entries ?? 0,
    backfill: isRecord(ledger.backfill) ? ledger.backfill : null,
    budgetErrors: Array.isArray(ledger.budgetErrors) ? ledger.budgetErrors : [],
    loadErrors: Array.isArray(ledger.loadErrors) ? ledger.loadErrors : [],
  };
}

/** Normalize the history-scan state, including an attached scan over an empty corpus. */
export function backfillState(backfill) {
  const record = isRecord(backfill) ? backfill : {};
  const done = Number.isSafeInteger(record.done) && record.done >= 0 ? record.done : 0;
  const total = Number.isSafeInteger(record.total) && record.total >= 0 ? record.total : 0;
  if (record.running === true) return { state: 'running', done, total };
  if (record.attached === true) return { state: 'done', done, total };
  return { state: 'pending', done: 0, total: 0 };
}

export { DAY_MS };
