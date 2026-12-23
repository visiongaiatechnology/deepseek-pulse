/**
 * Add descendant-session usage to the session currently being viewed.
 *
 * The DSH client already carries every session's summary projections and the
 * `subagentCatalog` tree in its session list. This module only walks that tree
 * and reuses the host-projected, schema-validated totals. It never reads
 * transcripts or makes a network request.
 */

const TOKEN_KEYS = [
  'uncachedInputTokens',
  'cacheReadTokens',
  'cacheWriteTokens',
  'outputTokens',
];
const COST_KEYS = ['costNanoUsd', 'baselineCostNanoUsd', 'cacheSavingsNanoUsd'];
const BUCKET_KEYS = ['cacheMiss', 'cacheHit', 'output'];
const CALL_KEYS = ['calls', 'pricedCalls', 'unpricedCalls', 'peakCalls', 'offPeakCalls', 'provisionalCalls'];

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isCount(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function hasCounts(value, keys) {
  return isRecord(value) && keys.every((key) => isCount(value[key]));
}

function isPriced(value) {
  return hasCounts(value, [...TOKEN_KEYS, ...COST_KEYS])
    && hasCounts(value.costByBucket, BUCKET_KEYS);
}

function isModelTotals(value) {
  return hasCounts(value, ['calls', 'peakCalls', 'offPeakCalls', 'provisionalCalls'])
    && isPriced(value);
}

export function isPulseTotals(value) {
  return hasCounts(value, CALL_KEYS)
    && isPriced(value.priced)
    && hasCounts(value.unpriced, TOKEN_KEYS)
    && isRecord(value.byModel)
    && isModelTotals(value.byModel.flash)
    && isModelTotals(value.byModel.pro);
}

function addCounts(target, source, keys) {
  const next = { ...target };
  for (const key of keys) next[key] = target[key] + source[key];
  return next;
}

function addPricedTotals(target, source) {
  const next = addCounts(target, source, [...TOKEN_KEYS, ...COST_KEYS]);
  next.costByBucket = addCounts(target.costByBucket, source.costByBucket, BUCKET_KEYS);
  return next;
}

function addModelTotals(target, source) {
  const next = addPricedTotals(target, source);
  next.calls = target.calls + source.calls;
  next.peakCalls = target.peakCalls + source.peakCalls;
  next.offPeakCalls = target.offPeakCalls + source.offPeakCalls;
  next.provisionalCalls = target.provisionalCalls + source.provisionalCalls;
  return next;
}

function numbersAreSafe(value) {
  if (value === null || typeof value !== 'object') {
    return Number.isSafeInteger(value) && value >= 0;
  }
  return Object.values(value).every(numbersAreSafe);
}

export function addPulseTotals(left, right) {
  if (!isPulseTotals(left) || !isPulseTotals(right)) return left;
  const next = addCounts(left, right, CALL_KEYS);
  next.priced = addPricedTotals(left.priced, right.priced);
  next.unpriced = addCounts(left.unpriced, right.unpriced, TOKEN_KEYS);
  next.byModel = {
    flash: addModelTotals(left.byModel.flash, right.byModel.flash),
    pro: addModelTotals(left.byModel.pro, right.byModel.pro),
  };
  return numbersAreSafe(next) ? next : left;
}

function catalogOf(summaries, projections, sessionId) {
  const fromProjection = projections?.[sessionId]?.values?.subagentCatalog;
  if (Array.isArray(fromProjection)) return fromProjection;
  const fromSummary = summaries?.[sessionId]?.projectionValues?.subagentCatalog;
  return Array.isArray(fromSummary) ? fromSummary : [];
}

function totalsOf(summaries, projections, sessionId) {
  const fromProjection = projections?.[sessionId]?.values?.deepseekPulse;
  if (isPulseTotals(fromProjection)) return fromProjection;
  const fromSummary = summaries?.[sessionId]?.projectionValues?.deepseekPulse;
  return isPulseTotals(fromSummary) ? fromSummary : null;
}

/**
 * @param {object} input
 * @param {string} input.rootSessionId Session currently shown in the chat.
 * @param {object|null|undefined} input.ownTotals The session's own projection view.
 * @param {Record<string, object>} input.summaries Session list rows (byId).
 * @param {Record<string, object>} input.projections Projection snapshots by Session.
 * @returns {{totals: object|null|undefined, subagents: {totals: object, sessions: number}|null}}
 */
export function aggregateSessionUsage({
  rootSessionId,
  ownTotals,
  summaries,
  projections,
} = {}) {
  const own = isPulseTotals(ownTotals) ? ownTotals : null;
  if (typeof rootSessionId !== 'string' || rootSessionId.length === 0) {
    return { totals: own ?? ownTotals, subagents: null, unresolvedSessions: [] };
  }

  const visited = new Set([rootSessionId]);
  const queue = [rootSessionId];
  let descendantTotals = null;
  let descendantSessions = 0;
  const unresolvedSessions = [];

  while (queue.length > 0) {
    const parentId = queue.shift();
    const entries = catalogOf(summaries, projections, parentId);
    for (const entry of entries) {
      const childId = entry?.id;
      if (typeof childId !== 'string' || childId.length === 0 || visited.has(childId)) continue;
      visited.add(childId);
      const childTotals = totalsOf(summaries, projections, childId);
      if (childTotals !== null) {
        descendantTotals = descendantTotals === null
          ? childTotals
          : addPulseTotals(descendantTotals, childTotals);
        if (descendantTotals !== null) descendantSessions += 1;
      } else if (entry?.mode !== 'external') {
        unresolvedSessions.push(childId);
      }
      // External children own no local Session and have no catalog; walking
      // them is harmless but pointless. Unknown/historical local ids may
      // still own a local session and are traversed when present.
      if (entry?.mode !== 'external') queue.push(childId);
    }
  }

  if (descendantTotals === null) {
    return { totals: own ?? ownTotals, subagents: null, unresolvedSessions };
  }
  const combined = own === null ? descendantTotals : addPulseTotals(own, descendantTotals);
  return {
    totals: combined,
    subagents: { totals: descendantTotals, sessions: descendantSessions },
    unresolvedSessions,
  };
}
