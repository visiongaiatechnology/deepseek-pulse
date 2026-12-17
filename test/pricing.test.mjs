import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DEEPSEEK_TARIFF,
  DEEPSEEK_TARIFF_PERIODS,
  canonicalDeepSeekModel,
  getDeepSeekRates,
  getTariffPeriod,
  isPricedDeepSeekProvider,
  ratePerMillionUsd,
} from '../src/shared/tariff.js';
import { contributionFrom, normalizeUsage } from '../src/host/usage.js';

const utc = (iso) => Date.parse(iso);
const OFFPEAK = utc('2026-12-17T10:07:47Z');
const PEAK = utc('2026-12-18T01:00:00Z');

const MIXED_USAGE = {
  uncachedInputTokens: 1_000_000,
  cacheReadTokens: 1_000_000,
  cacheWriteTokens: 0,
  outputTokens: 1_000_000,
};

test('tariff is the official 2026-12-17 USD table', () => {
  assert.equal(DEEPSEEK_TARIFF.currency, 'USD');
  assert.equal(DEEPSEEK_TARIFF.verifiedOn, '2026-12-17');
  assert.equal(DEEPSEEK_TARIFF.effectiveAt, utc('2026-08-16T16:00:00Z'));
  assert.equal(ratePerMillionUsd(getDeepSeekRates('flash', false).cacheHit), 0.003);
  assert.equal(ratePerMillionUsd(getDeepSeekRates('flash', false).cacheMiss), 0.15);
  assert.equal(ratePerMillionUsd(getDeepSeekRates('flash', false).output), 0.6);
  assert.equal(ratePerMillionUsd(getDeepSeekRates('flash', true).cacheHit), 0.006);
  assert.equal(ratePerMillionUsd(getDeepSeekRates('flash', true).cacheMiss), 0.3);
  assert.equal(ratePerMillionUsd(getDeepSeekRates('flash', true).output), 1.2);
  assert.equal(ratePerMillionUsd(getDeepSeekRates('pro', false).cacheHit), 0.022);
  assert.equal(ratePerMillionUsd(getDeepSeekRates('pro', false).cacheMiss), 0.66);
  assert.equal(ratePerMillionUsd(getDeepSeekRates('pro', false).output), 1.98);
  assert.equal(ratePerMillionUsd(getDeepSeekRates('pro', true).cacheHit), 0.044);
  assert.equal(ratePerMillionUsd(getDeepSeekRates('pro', true).cacheMiss), 1.32);
  assert.equal(ratePerMillionUsd(getDeepSeekRates('pro', true).output), 3.96);
});

test('model aliases and priced providers are allowlisted', () => {
  assert.equal(canonicalDeepSeekModel('deepseek-flash'), 'flash');
  assert.equal(canonicalDeepSeekModel('deepseek-v4-flash'), 'flash');
  assert.equal(canonicalDeepSeekModel('deepseek-v4-flash-vision-exp'), 'flash');
  assert.equal(canonicalDeepSeekModel('deepseek-v4-pro'), 'pro');
  assert.equal(canonicalDeepSeekModel('deepseek-chat'), null);
  assert.equal(canonicalDeepSeekModel('some-other-model'), null);
  assert.equal(isPricedDeepSeekProvider('deepseek-official'), true);
  assert.equal(isPricedDeepSeekProvider('deepseek-account'), true);
  assert.equal(isPricedDeepSeekProvider('openai'), false);
});

test('historical tariff periods start at the two official effective instants', () => {
  assert.equal(DEEPSEEK_TARIFF_PERIODS.length, 2);
  assert.equal(getTariffPeriod(utc('2026-08-16T15:59:59.999Z')), null);
  assert.equal(getTariffPeriod(utc('2026-08-16T16:00:00Z')), DEEPSEEK_TARIFF_PERIODS[0]);
  assert.equal(getTariffPeriod(utc('2026-09-10T03:59:59.999Z')), DEEPSEEK_TARIFF_PERIODS[0]);
  assert.equal(getTariffPeriod(utc('2026-09-10T04:00:00Z')), DEEPSEEK_TARIFF_PERIODS[1]);
  assert.equal(getTariffPeriod(Infinity), DEEPSEEK_TARIFF_PERIODS[1]);
});

test('Flash prices before 2026-09-10 04:00 UTC are the original V4 rate sheet', () => {
  const before = utc('2026-09-01T02:00:00Z');
  const justBeforeChange = utc('2026-09-10T03:59:59.999Z');
  for (const instant of [before, justBeforeChange]) {
    assert.equal(ratePerMillionUsd(getDeepSeekRates('flash', false, instant).cacheHit), 0.007);
    assert.equal(ratePerMillionUsd(getDeepSeekRates('flash', false, instant).cacheMiss), 0.22);
    assert.equal(ratePerMillionUsd(getDeepSeekRates('flash', false, instant).output), 0.66);
    assert.equal(ratePerMillionUsd(getDeepSeekRates('flash', true, instant).cacheHit), 0.014);
    assert.equal(ratePerMillionUsd(getDeepSeekRates('flash', true, instant).cacheMiss), 0.44);
    assert.equal(ratePerMillionUsd(getDeepSeekRates('flash', true, instant).output), 1.32);
  }
  assert.equal(ratePerMillionUsd(getDeepSeekRates('flash', false, utc('2026-09-10T04:00:00Z')).cacheHit), 0.003);
  assert.equal(ratePerMillionUsd(getDeepSeekRates('flash', true, utc('2026-09-10T04:00:00Z')).cacheMiss), 0.3);
});

test('Pro rates stayed unchanged across the V4.1-Flash price change', () => {
  for (const instant of [utc('2026-08-17T02:00:00Z'), utc('2026-12-17T10:07:47Z')]) {
    assert.equal(ratePerMillionUsd(getDeepSeekRates('pro', false, instant).cacheHit), 0.022);
    assert.equal(ratePerMillionUsd(getDeepSeekRates('pro', false, instant).cacheMiss), 0.66);
    assert.equal(ratePerMillionUsd(getDeepSeekRates('pro', false, instant).output), 1.98);
    assert.equal(ratePerMillionUsd(getDeepSeekRates('pro', true, instant).cacheHit), 0.044);
    assert.equal(ratePerMillionUsd(getDeepSeekRates('pro', true, instant).cacheMiss), 1.32);
    assert.equal(ratePerMillionUsd(getDeepSeekRates('pro', true, instant).output), 3.96);
  }
});

test('DSH disjoint buckets normalize without double-counting cached input', () => {
  assert.deepEqual(normalizeUsage({
    inputTokens: 100,
    outputTokens: 20,
    cacheReadTokens: 80,
    cacheWriteTokens: 5,
    totalTokens: 205,
  }), {
    uncachedInputTokens: 100,
    cacheReadTokens: 80,
    cacheWriteTokens: 5,
    outputTokens: 20,
  });
  assert.equal(normalizeUsage({ inputTokens: -1, outputTokens: 0 }), null);
  assert.equal(normalizeUsage({ inputTokens: 1.5, outputTokens: 0 }), null);
  assert.equal(normalizeUsage({ inputTokens: 1, outputTokens: 0, cacheReadTokens: NaN }), null);
  assert.equal(normalizeUsage(null), null);
});

test('Flash off-peak: cache hit, cache miss and output are priced separately in nano-USD', () => {
  const result = contributionFrom({
    provider: 'deepseek-account',
    model: 'deepseek-flash',
    atMs: OFFPEAK,
    usage: MIXED_USAGE,
  });
  assert.equal(result.priced, true);
  assert.equal(result.model, 'flash');
  assert.equal(result.peak, false);
  assert.equal(result.costNanoUsd, 753_000_000); // $0.753
  assert.equal(result.baselineCostNanoUsd, 900_000_000); // $0.900 without cache hits
  assert.equal(result.cacheSavingsNanoUsd, 147_000_000); // $0.147
});

test('Flash peak doubles the off-peak cost and the cache saving', () => {
  const result = contributionFrom({
    provider: 'deepseek-official',
    model: 'deepseek-v4-flash',
    atMs: PEAK,
    usage: MIXED_USAGE,
  });
  assert.equal(result.priced, true);
  assert.equal(result.peak, true);
  assert.equal(result.costNanoUsd, 1_506_000_000); // $1.506
  assert.equal(result.baselineCostNanoUsd, 1_800_000_000); // $1.800
  assert.equal(result.cacheSavingsNanoUsd, 294_000_000); // $0.294
});

test('the same historical Flash call is priced with the rate sheet of its own time', () => {
  const oldPeak = contributionFrom({
    provider: 'deepseek-account',
    model: 'deepseek-v4-flash',
    atMs: utc('2026-09-01T02:00:00Z'), // Tuesday, 10:00 Beijing: peak
    usage: MIXED_USAGE,
  });
  assert.equal(oldPeak.peak, true);
  assert.equal(oldPeak.costNanoUsd, 1_774_000_000); // $1.774
  assert.equal(oldPeak.baselineCostNanoUsd, 2_200_000_000); // $2.200
  assert.equal(oldPeak.cacheSavingsNanoUsd, 426_000_000); // $0.426

  const oldOffPeak = contributionFrom({
    provider: 'deepseek-account',
    model: 'deepseek-v4-flash',
    atMs: utc('2026-09-01T11:00:00Z'),
    usage: MIXED_USAGE,
  });
  assert.equal(oldOffPeak.costNanoUsd, 887_000_000); // $0.887
  assert.equal(oldOffPeak.cacheSavingsNanoUsd, 213_000_000); // $0.213
});

test('Pro prices are applied to the pro route only', () => {
  const offPeak = contributionFrom({
    provider: 'deepseek-account',
    model: 'deepseek-v4-pro',
    atMs: OFFPEAK,
    usage: MIXED_USAGE,
  });
  assert.equal(offPeak.costNanoUsd, 2_662_000_000);
  const peak = contributionFrom({
    provider: 'deepseek-account',
    model: 'deepseek-v4-pro',
    atMs: PEAK,
    usage: MIXED_USAGE,
  });
  assert.equal(peak.costNanoUsd, 5_324_000_000);
});

test('cache writes are conservatively billed at the cache-miss rate', () => {
  const result = contributionFrom({
    provider: 'deepseek-account',
    model: 'deepseek-flash',
    atMs: OFFPEAK,
    usage: {
      uncachedInputTokens: 0,
      cacheReadTokens: 1_000_000,
      cacheWriteTokens: 1_000_000,
      outputTokens: 0,
    },
  });
  assert.equal(result.costNanoUsd, 153_000_000);
  assert.equal(result.cacheSavingsNanoUsd, 147_000_000);
});

test('unknown, foreign and pre-tariff usage stays unpriced instead of guessing', () => {
  const base = {
    provider: 'deepseek-account',
    model: 'deepseek-flash',
    atMs: OFFPEAK,
    usage: MIXED_USAGE,
  };
  assert.equal(contributionFrom({ ...base, provider: 'openai' }).reason, 'provider');
  assert.equal(contributionFrom({ ...base, model: 'deepseek-chat' }).reason, 'model');
  assert.equal(contributionFrom({
    ...base,
    atMs: utc('2026-08-16T15:59:59.999Z'),
  }).reason, 'preTariff');
  const before = contributionFrom({
    ...base,
    atMs: utc('2026-08-16T15:59:59.999Z'),
  });
  assert.equal(before.priced, false);
  assert.equal(before.costNanoUsd, 0);
  assert.deepEqual(before.tokens, MIXED_USAGE);
});

test('tariff becomes effective at 16:00 UTC on 2026-08-16', () => {
  const atBoundary = contributionFrom({
    provider: 'deepseek-account',
    model: 'deepseek-flash',
    atMs: utc('2026-08-16T16:00:00Z'),
    usage: MIXED_USAGE,
  });
  assert.equal(atBoundary.priced, true);
  assert.equal(atBoundary.peak, false);
});

test('an unverified holiday year is marked provisional, not silently final', () => {
  const result = contributionFrom({
    provider: 'deepseek-account',
    model: 'deepseek-flash',
    atMs: utc('2027-01-05T02:00:00Z'),
    usage: MIXED_USAGE,
  });
  assert.equal(result.priced, true);
  assert.equal(result.provisional, true);
});
