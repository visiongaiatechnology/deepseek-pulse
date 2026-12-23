import assert from 'node:assert/strict';
import test from 'node:test';

import { aggregateSessionUsage } from '../src/client/subagentUsage.js';
import { addContribution, emptyTotals } from '../src/host/totals.js';
import { contributionFrom } from '../src/host/usage.js';

const OFFPEAK = Date.parse('2026-12-17T10:07:47Z');
const PEAK = Date.parse('2026-12-18T01:00:00Z');

function totalsFor({ uncachedInputTokens = 0, cacheReadTokens = 0, outputTokens = 0, atMs = OFFPEAK, model = 'deepseek-flash' }) {
  return addContribution(emptyTotals(), contributionFrom({
    provider: 'deepseek-account',
    model,
    atMs,
    usage: {
      uncachedInputTokens,
      cacheReadTokens,
      cacheWriteTokens: 0,
      outputTokens,
    },
  }));
}

test('aggregateSessionUsage sums direct children and deeper descendants exactly once', () => {
  const rootTotals = totalsFor({ uncachedInputTokens: 1_000, cacheReadTokens: 4_000, outputTokens: 200 });
  const childATotals = totalsFor({ uncachedInputTokens: 2_000, cacheReadTokens: 500, outputTokens: 300, atMs: PEAK });
  const childBTotals = totalsFor({ uncachedInputTokens: 400, cacheReadTokens: 0, outputTokens: 50 });
  const grandchildTotals = totalsFor({ uncachedInputTokens: 600, cacheReadTokens: 100, outputTokens: 80, model: 'deepseek-v4-pro', atMs: PEAK });
  const summaries = {
    root: {
      projectionValues: {
        deepseekPulse: rootTotals,
        subagentCatalog: [
          { id: 'child-a', mode: 'continuable' },
          { id: 'child-b', mode: 'one-shot' },
          { id: 'external-child', mode: 'external' },
        ],
      },
    },
    'child-a': {
      projectionValues: {
        deepseekPulse: childATotals,
        subagentCatalog: [{ id: 'grandchild', mode: 'continuable' }],
      },
    },
    'child-b': { projectionValues: { deepseekPulse: childBTotals } },
    grandchild: {
      projectionValues: {
        deepseekPulse: grandchildTotals,
        // A cycle must not make the root or a descendant count twice.
        subagentCatalog: [{ id: 'root', mode: 'continuable' }, { id: 'child-b', mode: 'continuable' }],
      },
    },
  };
  const projections = {
    root: {
      values: {
        deepseekPulse: rootTotals,
        subagentCatalog: summaries.root.projectionValues.subagentCatalog,
      },
    },
  };

  const result = aggregateSessionUsage({
    rootSessionId: 'root',
    ownTotals: rootTotals,
    summaries,
    projections,
  });
  const expectedCalls = 4;
  const expectedCost = rootTotals.priced.costNanoUsd
    + childATotals.priced.costNanoUsd
    + childBTotals.priced.costNanoUsd
    + grandchildTotals.priced.costNanoUsd;

  assert.equal(result.subagents.sessions, 3);
  assert.equal(result.subagents.totals.calls, 3);
  assert.equal(result.subagents.totals.priced.costNanoUsd, expectedCost - rootTotals.priced.costNanoUsd);
  assert.equal(result.totals.calls, expectedCalls);
  assert.equal(result.totals.pricedCalls, expectedCalls);
  assert.deepEqual(result.unresolvedSessions, []);
  assert.equal(result.totals.priced.costNanoUsd, expectedCost);
  assert.equal(result.totals.byModel.flash.calls, 3);
  assert.equal(result.totals.byModel.pro.calls, 1);
  assert.deepEqual(result.totals.priced.costByBucket, {
    cacheMiss: rootTotals.priced.costByBucket.cacheMiss
      + childATotals.priced.costByBucket.cacheMiss
      + childBTotals.priced.costByBucket.cacheMiss
      + grandchildTotals.priced.costByBucket.cacheMiss,
    cacheHit: rootTotals.priced.costByBucket.cacheHit
      + childATotals.priced.costByBucket.cacheHit
      + childBTotals.priced.costByBucket.cacheHit
      + grandchildTotals.priced.costByBucket.cacheHit,
    output: rootTotals.priced.costByBucket.output
      + childATotals.priced.costByBucket.output
      + childBTotals.priced.costByBucket.output
      + grandchildTotals.priced.costByBucket.output,
  });
});

test('aggregateSessionUsage returns the own totals reference without descendants', () => {
  const ownTotals = totalsFor({ uncachedInputTokens: 100, outputTokens: 20 });
  const result = aggregateSessionUsage({
    rootSessionId: 'root',
    ownTotals,
    summaries: {},
    projections: {},
  });
  assert.equal(result.totals, ownTotals);
  assert.equal(result.subagents, null);
  assert.deepEqual(result.unresolvedSessions, []);
});
