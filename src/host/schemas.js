/**
 * Minimal synchronous `.parse()` schemas for the projection registry.
 *
 * The registry only calls `stateSchema.parse` and `viewSchema.parse`; keeping
 * this local avoids adding a runtime dependency or a second package manager
 * requirement to a linked profile bundle.
 */

import { TOKEN_KEYS, PRICED_KEYS } from './totals.js';

const MODEL_KEYS = ['flash', 'pro'];
const REASONS = new Set(['provider', 'model', 'preTariff', 'range']);

function fail(path, message) {
  throw new TypeError(`deepseekPulse schema: ${path} ${message}`);
}

function isRecord(value, path) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail(path, 'must be a plain object');
  }
  return value;
}

function exactKeys(value, expected, path) {
  const actual = Object.keys(value).sort();
  const wanted = [...expected].sort();
  if (actual.length !== wanted.length || actual.some((key, index) => key !== wanted[index])) {
    fail(path, `must have keys ${wanted.join(', ')}`);
  }
}

function count(value, path) {
  if (!Number.isSafeInteger(value) || value < 0) {
    fail(path, 'must be a non-negative safe integer');
  }
}

function flag(value, path) {
  if (typeof value !== 'boolean') fail(path, 'must be a boolean');
}

function identifier(value, path) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 200) {
    fail(path, 'must be a bounded non-empty string');
  }
}

function assertCounters(value, keys, path) {
  isRecord(value, path);
  exactKeys(value, keys, path);
  for (const key of keys) count(value[key], `${path}.${key}`);
}

function assertBuckets(value, path) {
  assertCounters(value, TOKEN_KEYS, path);
}

function assertPricedTotals(value, path) {
  isRecord(value, path);
  exactKeys(value, [...PRICED_KEYS, 'costByBucket'], path);
  for (const key of PRICED_KEYS) count(value[key], `${path}.${key}`);
  assertCostByBucket(value.costByBucket, `${path}.costByBucket`);
}

function assertModelTotals(value, path) {
  const keys = ['calls', 'peakCalls', 'offPeakCalls', 'provisionalCalls', ...PRICED_KEYS];
  isRecord(value, path);
  exactKeys(value, [...keys, 'costByBucket'], path);
  for (const key of keys) count(value[key], `${path}.${key}`);
  assertCostByBucket(value.costByBucket, `${path}.costByBucket`);
}

function assertCostByBucket(value, path) {
  assertCounters(value, ['cacheMiss', 'cacheHit', 'output'], path);
}

function assertRoute(value, path) {
  if (value === null) return;
  isRecord(value, path);
  exactKeys(value, ['provider', 'model'], path);
  identifier(value.provider, `${path}.provider`);
  identifier(value.model, `${path}.model`);
}

function assertContribution(value, path) {
  isRecord(value, path);
  exactKeys(value, [
    'priced', 'model', 'reason', 'peak', 'provisional', 'tokens',
    'costNanoUsd', 'baselineCostNanoUsd', 'cacheSavingsNanoUsd',
    'costByBucket',
  ], path);
  flag(value.priced, `${path}.priced`);
  flag(value.provisional, `${path}.provisional`);
  assertBuckets(value.tokens, `${path}.tokens`);
  for (const key of ['costNanoUsd', 'baselineCostNanoUsd', 'cacheSavingsNanoUsd']) {
    count(value[key], `${path}.${key}`);
  }
  assertCostByBucket(value.costByBucket, `${path}.costByBucket`);
  if (value.priced) {
    if (!MODEL_KEYS.includes(value.model)) fail(`${path}.model`, 'must be flash or pro');
    if (value.reason !== null) fail(`${path}.reason`, 'must be null when priced');
    flag(value.peak, `${path}.peak`);
  } else {
    if (value.model !== null) fail(`${path}.model`, 'must be null when unpriced');
    if (!REASONS.has(value.reason)) fail(`${path}.reason`, 'must name an unpriced reason');
    if (value.peak !== null) fail(`${path}.peak`, 'must be null when unpriced');
  }
}

function assertLast(value, path) {
  if (value === null) return;
  isRecord(value, path);
  exactKeys(value, ['turn', 'step', 'contribution'], path);
  count(value.turn, `${path}.turn`);
  count(value.step, `${path}.step`);
  assertContribution(value.contribution, `${path}.contribution`);
}

function assertTotals(value, path) {
  isRecord(value, path);
  exactKeys(value, [
    'calls', 'pricedCalls', 'unpricedCalls', 'peakCalls', 'offPeakCalls',
    'provisionalCalls', 'priced', 'unpriced', 'byModel',
  ], path);
  for (const key of [
    'calls', 'pricedCalls', 'unpricedCalls', 'peakCalls', 'offPeakCalls', 'provisionalCalls',
  ]) count(value[key], `${path}.${key}`);
  assertPricedTotals(value.priced, `${path}.priced`);
  assertBuckets(value.unpriced, `${path}.unpriced`);
  isRecord(value.byModel, `${path}.byModel`);
  exactKeys(value.byModel, MODEL_KEYS, `${path}.byModel`);
  for (const key of MODEL_KEYS) {
    assertModelTotals(value.byModel[key], `${path}.byModel.${key}`);
  }
}

function assertState(value, path) {
  isRecord(value, path);
  exactKeys(value, ['totals', 'last', 'route', 'inheritedEventCount'], path);
  assertTotals(value.totals, `${path}.totals`);
  assertLast(value.last, `${path}.last`);
  assertRoute(value.route, `${path}.route`);
  count(value.inheritedEventCount, `${path}.inheritedEventCount`);
}

function createSchema(assert) {
  return Object.freeze({
    parse(value) {
      assert(value, 'value');
      return value;
    },
  });
}

export const deepSeekPulseStateSchema = createSchema(assertState);
export const deepSeekPulseViewSchema = createSchema(assertTotals);
