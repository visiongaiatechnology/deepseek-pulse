/**
 * Immutable, checkpoint-safe aggregates for the DeepSeek Pulse projection.
 */

import { emptyBuckets } from './usage.js';

export function emptyPricedTotals() {
  return {
    ...emptyBuckets(),
    costNanoUsd: 0,
    baselineCostNanoUsd: 0,
    cacheSavingsNanoUsd: 0,
    costByBucket: { cacheMiss: 0, cacheHit: 0, output: 0 },
  };
}

export function emptyModelTotals() {
  return {
    calls: 0,
    peakCalls: 0,
    offPeakCalls: 0,
    provisionalCalls: 0,
    ...emptyPricedTotals(),
  };
}

export function emptyTotals() {
  return {
    calls: 0,
    pricedCalls: 0,
    unpricedCalls: 0,
    peakCalls: 0,
    offPeakCalls: 0,
    provisionalCalls: 0,
    priced: emptyPricedTotals(),
    unpriced: emptyBuckets(),
    byModel: {
      flash: emptyModelTotals(),
      pro: emptyModelTotals(),
    },
  };
}

const TOKEN_KEYS = [
  'uncachedInputTokens',
  'cacheReadTokens',
  'cacheWriteTokens',
  'outputTokens',
];

const PRICED_KEYS = [
  ...TOKEN_KEYS,
  'costNanoUsd',
  'baselineCostNanoUsd',
  'cacheSavingsNanoUsd',
];

function shiftCounters(target, keys, contribution, direction) {
  const next = { ...target };
  for (const key of keys) {
    next[key] = target[key] + direction * contribution.tokens[key];
  }
  return next;
}

function shiftPricedTotals(target, contribution, direction) {
  const next = shiftCounters(target, TOKEN_KEYS, contribution, direction);
  next.costNanoUsd = target.costNanoUsd + direction * contribution.costNanoUsd;
  next.baselineCostNanoUsd = target.baselineCostNanoUsd
    + direction * contribution.baselineCostNanoUsd;
  next.cacheSavingsNanoUsd = target.cacheSavingsNanoUsd
    + direction * contribution.cacheSavingsNanoUsd;
  next.costByBucket = {
    cacheMiss: target.costByBucket.cacheMiss + direction * contribution.costByBucket.cacheMiss,
    cacheHit: target.costByBucket.cacheHit + direction * contribution.costByBucket.cacheHit,
    output: target.costByBucket.output + direction * contribution.costByBucket.output,
  };
  return next;
}

function shiftModelTotals(target, contribution, direction) {
  const next = shiftPricedTotals(target, contribution, direction);
  next.calls = target.calls + direction;
  if (contribution.peak) {
    next.peakCalls = target.peakCalls + direction;
    next.offPeakCalls = target.offPeakCalls;
  } else {
    next.peakCalls = target.peakCalls;
    next.offPeakCalls = target.offPeakCalls + direction;
  }
  next.provisionalCalls = target.provisionalCalls
    + (contribution.provisional ? direction : 0);
  return next;
}

function shiftTotals(totals, contribution, direction) {
  const next = {
    ...totals,
    calls: totals.calls + direction,
    byModel: { ...totals.byModel },
  };

  if (!contribution.priced) {
    next.unpricedCalls = totals.unpricedCalls + direction;
    next.unpriced = shiftCounters(totals.unpriced, TOKEN_KEYS, contribution, direction);
    return next;
  }

  next.pricedCalls = totals.pricedCalls + direction;
  if (contribution.peak) {
    next.peakCalls = totals.peakCalls + direction;
    next.offPeakCalls = totals.offPeakCalls;
  } else {
    next.peakCalls = totals.peakCalls;
    next.offPeakCalls = totals.offPeakCalls + direction;
  }
  next.provisionalCalls = totals.provisionalCalls
    + (contribution.provisional ? direction : 0);
  next.priced = shiftPricedTotals(totals.priced, contribution, direction);
  next.byModel[contribution.model] = shiftModelTotals(
    totals.byModel[contribution.model],
    contribution,
    direction,
  );
  return next;
}

export function addContribution(totals, contribution) {
  return shiftTotals(totals, contribution, 1);
}

export function removeContribution(totals, contribution) {
  return shiftTotals(totals, contribution, -1);
}

export function replaceContribution(totals, previous, next) {
  return shiftTotals(shiftTotals(totals, previous, -1), next, 1);
}

/** Every aggregate leaf must stay a non-negative safe integer for the wire schema. */
export function totalsAreSafe(totals) {
  const check = (value) => {
    if (value !== null && typeof value === 'object') {
      return Object.values(value).every(check);
    }
    return Number.isSafeInteger(value) && value >= 0;
  };
  return check(totals);
}

export { PRICED_KEYS, TOKEN_KEYS };
