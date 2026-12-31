/**
 * Durable-event extraction and per-call DeepSeek list-price calculation.
 *
 * DSH's TokenUsage contract is disjoint: inputTokens is uncached input,
 * cacheReadTokens is cached input and cacheWriteTokens is cache-write input.
 * DeepSeek publishes only cache-hit and cache-miss input prices, so cache
 * writes are conservatively priced at the cache-miss rate.
 */

import {
  DEEPSEEK_TARIFF,
  canonicalDeepSeekModel,
  getDeepSeekRates,
  isPricedDeepSeekProvider,
} from '../shared/tariff.js';
import { hasVerifiedCalendarAt, isPeakAt } from '../shared/peak-time.js';

const MAX_ID_LENGTH = 200;
/** Largest timestamp a JavaScript Date can represent, in epoch milliseconds. */
export const MAX_DATE_MS = 8_640_000_000_000_000;

function isCount(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function isIdentifier(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_ID_LENGTH;
}

export function emptyBuckets() {
  return {
    uncachedInputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 0,
  };
}

/** Validate a provider TokenUsage and convert it to disjoint billing buckets. */
export function normalizeUsage(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!isCount(raw.inputTokens) || !isCount(raw.outputTokens)) return null;
  const cacheRead = raw.cacheReadTokens ?? 0;
  const cacheWrite = raw.cacheWriteTokens ?? 0;
  if (!isCount(cacheRead) || !isCount(cacheWrite)) return null;
  return {
    uncachedInputTokens: raw.inputTokens,
    cacheReadTokens: cacheRead,
    cacheWriteTokens: cacheWrite,
    outputTokens: raw.outputTokens,
  };
}

/** Final usage chunk of a durable assistant stream, mirroring DSH's token fold. */
function finalStreamUsage(stream) {
  if (!Array.isArray(stream)) return undefined;
  for (let index = stream.length - 1; index >= 0; index -= 1) {
    const record = stream[index];
    if (record?.type === 'chunk' && record.chunk?.type === 'usage') {
      return record.chunk.usage;
    }
  }
  return undefined;
}

/** Whether a durable assistant stream reached its finish chunk. */
export function streamHasFinishChunk(stream) {
  if (!Array.isArray(stream)) return false;
  for (let index = stream.length - 1; index >= 0; index -= 1) {
    const record = stream[index];
    if (record?.type === 'chunk' && record.chunk?.type === 'finish') return true;
  }
  return false;
}

/** Usage reported by a settled assistant message or a retired attempt. */
export function usageFromEvent(event) {
  if (event.type === 'assistant/message') {
    const direct = normalizeUsage(event.data?.usage);
    if (direct !== null) return direct;
    return normalizeUsage(finalStreamUsage(event.data?.stream));
  }
  if (event.type === 'assistant/attempt') {
    return normalizeUsage(finalStreamUsage(event.data?.stream));
  }
  return null;
}

/** Provider/model attribution recorded on a request or a settled message. */
export function routeFromEvent(event) {
  if (event.type === 'request/header') {
    const config = event.data?.header?.config;
    if (config && isIdentifier(config.provider) && isIdentifier(config.model)) {
      return { provider: config.provider, model: config.model };
    }
    return null;
  }
  if (event.type === 'request/context') {
    const data = event.data;
    if (data && isIdentifier(data.provider) && isIdentifier(data.model)) {
      return { provider: data.provider, model: data.model };
    }
    return null;
  }
  if (event.type === 'assistant/message') {
    const source = event.data?.message?.source;
    if (source && isIdentifier(source.provider) && isIdentifier(source.model)) {
      return { provider: source.provider, model: source.model };
    }
  }
  return null;
}

function contributionBase(tokens) {
  return {
    priced: false,
    model: null,
    reason: null,
    peak: null,
    provisional: false,
    tokens: { ...tokens },
    costNanoUsd: 0,
    baselineCostNanoUsd: 0,
    cacheSavingsNanoUsd: 0,
    costByBucket: { cacheMiss: 0, cacheHit: 0, output: 0 },
  };
}

function unpriced(tokens, reason) {
  return { ...contributionBase(tokens), reason };
}

/**
 * Price one usage sample using the tariff and Chinese holiday calendar that
 * applied at the sample's own timestamp. Never uses the current clock.
 */
export function contributionFrom({ provider, model, atMs, usage }) {
  if (!isPricedDeepSeekProvider(provider)) return unpriced(usage, 'provider');
  const modelKey = canonicalDeepSeekModel(model);
  if (modelKey === null) return unpriced(usage, 'model');
  if (!Number.isFinite(atMs) || atMs > MAX_DATE_MS) return unpriced(usage, 'range');
  if (atMs < DEEPSEEK_TARIFF.effectiveAt) {
    return unpriced(usage, 'preTariff');
  }

  const peak = isPeakAt(atMs);
  const rates = getDeepSeekRates(modelKey, peak, atMs);
  if (rates === null) return unpriced(usage, 'preTariff');
  const billableMissTokens = usage.uncachedInputTokens + usage.cacheWriteTokens;
  const costByBucket = {
    cacheMiss: billableMissTokens * rates.cacheMiss,
    cacheHit: usage.cacheReadTokens * rates.cacheHit,
    output: usage.outputTokens * rates.output,
  };
  const costNanoUsd = costByBucket.cacheMiss + costByBucket.cacheHit + costByBucket.output;
  const baselineCostNanoUsd = (billableMissTokens + usage.cacheReadTokens) * rates.cacheMiss
    + usage.outputTokens * rates.output;
  const cacheSavingsNanoUsd = baselineCostNanoUsd - costNanoUsd;

  if (![
    costNanoUsd, baselineCostNanoUsd, cacheSavingsNanoUsd,
    ...Object.values(costByBucket),
  ].every(Number.isSafeInteger)) {
    return unpriced(usage, 'range');
  }

  return {
    priced: true,
    model: modelKey,
    reason: null,
    peak,
    provisional: !hasVerifiedCalendarAt(atMs),
    tokens: { ...usage },
    costNanoUsd,
    baselineCostNanoUsd,
    cacheSavingsNanoUsd,
    costByBucket,
  };
}

function sameBuckets(left, right) {
  return left.uncachedInputTokens === right.uncachedInputTokens
    && left.cacheReadTokens === right.cacheReadTokens
    && left.cacheWriteTokens === right.cacheWriteTokens
    && left.outputTokens === right.outputTokens;
}

export function contributionEquals(left, right) {
  return left.priced === right.priced
    && left.model === right.model
    && left.reason === right.reason
    && left.peak === right.peak
    && left.provisional === right.provisional
    && left.costNanoUsd === right.costNanoUsd
    && left.baselineCostNanoUsd === right.baselineCostNanoUsd
    && left.cacheSavingsNanoUsd === right.cacheSavingsNanoUsd
    && left.costByBucket.cacheMiss === right.costByBucket.cacheMiss
    && left.costByBucket.cacheHit === right.costByBucket.cacheHit
    && left.costByBucket.output === right.costByBucket.output
    && sameBuckets(left.tokens, right.tokens);
}
