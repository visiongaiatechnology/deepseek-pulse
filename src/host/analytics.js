/**
 * Pure ledger analytics: scoped time ranges, chart buckets, model/route/session/
 * workspace groupings and budget progress. No I/O and no clock except the
 * supplied `now`, so the same payload feeds the dashboard, CSV and HTML report.
 */

import { validateDashboardRequest } from '../shared/pulse-contract.js';
import { budgetPeriodBounds, budgetStatus } from './budgets.js';
import { createZoneClock } from './time.js';
import { addContribution, emptyTotals } from './totals.js';
import { contributionFrom } from './usage.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const GROUP_LIMIT = 50;
const MAX_BUCKETS = 10_000;

function emptyAccumulator() {
  return {
    totals: emptyTotals(),
    costByBand: { peak: 0, offPeak: 0 },
    unpricedReasons: {},
    entryCount: 0,
  };
}

function addEntryToAccumulator(accumulator, entry) {
  const { contribution } = entry;
  accumulator.totals = addContribution(accumulator.totals, contribution);
  accumulator.entryCount += 1;
  if (contribution.priced) {
    if (contribution.peak) accumulator.costByBand.peak += contribution.costNanoUsd;
    else accumulator.costByBand.offPeak += contribution.costNanoUsd;
  } else {
    const reason = contribution.reason ?? 'unknown';
    accumulator.unpricedReasons[reason] = (accumulator.unpricedReasons[reason] ?? 0) + 1;
  }
}

function sumTokens(tokens) {
  return tokens.uncachedInputTokens + tokens.cacheReadTokens + tokens.cacheWriteTokens + tokens.outputTokens;
}

function totalTokensOfTotals(totals) {
  return sumTokens(totals.priced) + sumTokens(totals.unpriced);
}

function workspaceLabel(workspaceId) {
  if (typeof workspaceId !== 'string' || workspaceId.length === 0) return null;
  const trimmed = workspaceId.replace(/[\\/]+$/, '');
  const parts = trimmed.split(/[\\/]/).filter((part) => part.length > 0);
  return parts.length > 0 ? parts[parts.length - 1] : trimmed;
}

function resolveRootSessionId(sessionId, headerMap) {
  let current = sessionId;
  const seen = new Set();
  for (let depth = 0; depth < 64; depth += 1) {
    if (seen.has(current)) return current;
    seen.add(current);
    const header = headerMap.get(current);
    if (header === undefined || header.origin !== 'subagent' || typeof header.parentSession !== 'string') {
      return current;
    }
    current = header.parentSession;
  }
  return current;
}

function compareGroups(left, right, key) {
  if (key === 'session') {
    const leftCost = left.totals.priced.costNanoUsd;
    const rightCost = right.totals.priced.costNanoUsd;
    if (rightCost !== leftCost) return rightCost - leftCost;
    if (right.totals.calls !== left.totals.calls) return right.totals.calls - left.totals.calls;
    return (right.lastAt ?? 0) - (left.lastAt ?? 0);
  }
  const leftCost = left.totals.priced.costNanoUsd;
  const rightCost = right.totals.priced.costNanoUsd;
  if (rightCost !== leftCost) return rightCost - leftCost;
  return right.totals.calls - left.totals.calls;
}

function sortedLimited(groups, key) {
  return groups.sort((left, right) => compareGroups(left, right, key)).slice(0, GROUP_LIMIT);
}

/**
 * Build the immutable dashboard payload plus the enriched entries used by CSV.
 *
 * @param {object} input snapshot from the ledger (`entries`, `sessionMeta`,
 *   `headers`, `budgets`, `backfill`, `budgetErrors`, `loadErrors`).
 * @param {object} request `{ range, tz, scope, sessionId }`.
 * @param {number} now epoch milliseconds.
 */
export function buildPulseSnapshot(input, request, now = Date.now()) {
  const checked = validateDashboardRequest(request);
  const clock = createZoneClock(checked.tz);
  const rawEntries = Array.isArray(input.entries) ? input.entries : [];
  const sessionMeta = Array.isArray(input.sessionMeta) ? input.sessionMeta : [];
  const headers = Array.isArray(input.headers) ? input.headers : [];
  const budgets = Array.isArray(input.budgets) ? input.budgets : [];

  const headerMap = new Map();
  for (const header of headers) {
    if (header && typeof header.id === 'string') {
      headerMap.set(header.id, {
        id: header.id,
        createdAt: header.createdAt ?? 0,
        cwd: header.cwd ?? null,
        origin: header.origin ?? null,
        parentSession: header.parentSession ?? null,
      });
    }
  }
  const metaMap = new Map();
  for (const meta of sessionMeta) {
    if (!meta || typeof meta.id !== 'string') continue;
    metaMap.set(meta.id, meta);
    if (!headerMap.has(meta.id)) {
      headerMap.set(meta.id, {
        id: meta.id,
        createdAt: meta.createdAt ?? 0,
        cwd: meta.cwd ?? null,
        origin: meta.origin ?? null,
        parentSession: meta.parentSession ?? null,
      });
    }
  }

  // Derive price, root session and display metadata once. The same enriched
  // list is reused for scope filtering, every group and the CSV export.
  const enriched = rawEntries.map((entry) => {
    const header = headerMap.get(entry.sessionId);
    const meta = metaMap.get(entry.sessionId);
    const rootSessionId = resolveRootSessionId(entry.sessionId, headerMap);
    const contribution = contributionFrom({
      provider: entry.provider,
      model: entry.model,
      atMs: entry.at,
      usage: entry.tokens,
    });
    return {
      ...entry,
      tokens: { ...entry.tokens },
      rootSessionId,
      workspaceId: meta?.cwd ?? header?.cwd ?? null,
      title: meta?.title ?? null,
      origin: header?.origin ?? meta?.origin ?? null,
      contribution,
    };
  });

  const scopeRootId = checked.scope === 'session'
    ? resolveRootSessionId(checked.sessionId, headerMap)
    : null;
  const scopeEntries = scopeRootId === null
    ? enriched
    : enriched.filter((entry) => entry.rootSessionId === scopeRootId);

  let earliestScopeAt = null;
  let latestScopeAt = null;
  for (const entry of scopeEntries) {
    if (earliestScopeAt === null || entry.at < earliestScopeAt) earliestScopeAt = entry.at;
    if (latestScopeAt === null || entry.at > latestScopeAt) latestScopeAt = entry.at;
  }

  let from;
  let to;
  if (checked.range === 'today') {
    from = clock.dayStartMs(now);
    to = now + 1;
  } else if (checked.range === '7d') {
    from = clock.addDays(now, -6);
    to = now + 1;
  } else if (checked.range === '30d') {
    from = clock.addDays(now, -29);
    to = now + 1;
  } else {
    from = earliestScopeAt === null ? clock.dayStartMs(now) : clock.dayStartMs(earliestScopeAt);
    to = Math.max(now, latestScopeAt ?? now) + 1;
  }

  const filtered = scopeEntries
    .filter((entry) => entry.at >= from && entry.at < to)
    .sort((left, right) => left.at - right.at
      || left.seq - right.seq
      || (left.sessionId < right.sessionId ? -1 : left.sessionId > right.sessionId ? 1 : 0));

  const overall = emptyAccumulator();
  for (const entry of filtered) addEntryToAccumulator(overall, entry);

  let granularity = 'day';
  if (checked.range === 'all') {
    const span = to - from;
    if (span > 730 * DAY_MS) granularity = 'month';
    else if (span > 92 * DAY_MS) granularity = 'week';
  }

  // Chart buckets cover the whole requested range and include empty intervals.
  const buckets = [];
  const bucketByKey = new Map();
  const pushBucket = (key, start, end) => {
    if (buckets.length >= MAX_BUCKETS) {
      throw new RangeError('deepseek-pulse: the requested range yields too many chart buckets');
    }
    const bucket = {
      key,
      from: start,
      to: end,
      accumulator: emptyAccumulator(),
    };
    buckets.push(bucket);
    bucketByKey.set(key, bucket);
  };

  let cursor = granularity === 'day'
    ? clock.dayStartMs(from)
    : granularity === 'week'
      ? clock.weekStartMs(from)
      : clock.monthStartMs(from);
  for (let guard = 0; cursor < to; guard += 1) {
    if (guard >= MAX_BUCKETS) throw new RangeError('deepseek-pulse: the requested range yields too many chart buckets');
    const key = clock.dateKey(cursor);
    const next = granularity === 'day'
      ? clock.addDays(cursor, 1)
      : granularity === 'week'
        ? clock.addDays(cursor, 7)
        : clock.nextMonthStartMs(cursor);
    if (next <= cursor) throw new RangeError('deepseek-pulse: local calendar did not advance');
    pushBucket(key, cursor, next);
    cursor = next;
  }

  for (const entry of filtered) {
    const key = granularity === 'day'
      ? clock.dateKey(entry.at)
      : granularity === 'week'
        ? clock.dateKey(clock.weekStartMs(entry.at))
        : clock.dateKey(clock.monthStartMs(entry.at));
    const bucket = bucketByKey.get(key);
    if (bucket !== undefined) addEntryToAccumulator(bucket.accumulator, entry);
  }

  // Root-session groups: subagent sessions roll up into their nearest non-subagent ancestor.
  const groupMap = new Map();
  for (const entry of filtered) {
    let group = groupMap.get(entry.rootSessionId);
    if (group === undefined) {
      group = {
        rootSessionId: entry.rootSessionId,
        accumulator: emptyAccumulator(),
        sessionIds: new Set(),
        lastAt: null,
        rootTitle: null,
        fallbackTitle: null,
        workspaceId: null,
      };
      groupMap.set(entry.rootSessionId, group);
    }
    addEntryToAccumulator(group.accumulator, entry);
    group.sessionIds.add(entry.sessionId);
    if (group.lastAt === null || entry.at > group.lastAt) group.lastAt = entry.at;
    if (group.workspaceId === null && entry.workspaceId !== null) group.workspaceId = entry.workspaceId;
    if (entry.sessionId === entry.rootSessionId && entry.title !== null) group.rootTitle = entry.title;
    if (group.fallbackTitle === null && entry.title !== null) group.fallbackTitle = entry.title;
  }
  const sessionGroups = sortedLimited([...groupMap.values()].map((group) => {
    const metaTitle = metaMap.get(group.rootSessionId)?.title ?? null;
    return {
      rootSessionId: group.rootSessionId,
      title: metaTitle ?? group.rootTitle ?? group.fallbackTitle ?? null,
      workspaceId: group.workspaceId,
      workspaceLabel: workspaceLabel(group.workspaceId),
      sessionCount: group.sessionIds.size,
      subagentSessionCount: [...group.sessionIds].filter((id) => id !== group.rootSessionId).length,
      lastAt: group.lastAt,
      totals: group.accumulator.totals,
      costByBand: group.accumulator.costByBand,
      tokenCount: totalTokensOfTotals(group.accumulator.totals),
    };
  }), 'session');

  // Actual sessions: the session-tree view shows the current root and every
  // subagent that spent tokens, ranked by estimated cost.
  const rowMap = new Map();
  for (const entry of filtered) {
    let row = rowMap.get(entry.sessionId);
    if (row === undefined) {
      row = {
        sessionId: entry.sessionId,
        rootSessionId: entry.rootSessionId,
        accumulator: emptyAccumulator(),
        lastAt: null,
        title: entry.title,
        workspaceId: entry.workspaceId,
        origin: entry.origin,
        isSubagent: entry.rootSessionId !== entry.sessionId,
      };
      rowMap.set(entry.sessionId, row);
    }
    addEntryToAccumulator(row.accumulator, entry);
    if (row.lastAt === null || entry.at > row.lastAt) row.lastAt = entry.at;
    if ((row.title === null || row.title.length === 0) && entry.title !== null) row.title = entry.title;
    if (row.workspaceId === null && entry.workspaceId !== null) row.workspaceId = entry.workspaceId;
  }
  const sessionRows = sortedLimited([...rowMap.values()].map((row) => ({
    sessionId: row.sessionId,
    rootSessionId: row.rootSessionId,
    title: row.title ?? null,
    workspaceId: row.workspaceId,
    workspaceLabel: workspaceLabel(row.workspaceId),
    origin: row.origin,
    isSubagent: row.isSubagent,
    lastAt: row.lastAt,
    totals: row.accumulator.totals,
    costByBand: row.accumulator.costByBand,
    tokenCount: totalTokensOfTotals(row.accumulator.totals),
  })), 'session');

  // Route groups keep the raw provider/model identity, including unpriced routes.
  const routeMap = new Map();
  for (const entry of filtered) {
    const provider = entry.provider ?? null;
    const model = entry.model ?? null;
    const key = `${provider ?? ''}\u0000${model ?? ''}`;
    let group = routeMap.get(key);
    if (group === undefined) {
      group = {
        provider,
        model,
        modelKey: entry.contribution.model,
        accumulator: emptyAccumulator(),
        sessionIds: new Set(),
      };
      routeMap.set(key, group);
    }
    addEntryToAccumulator(group.accumulator, entry);
    group.sessionIds.add(entry.sessionId);
    if (group.modelKey === null && entry.contribution.model !== null) group.modelKey = entry.contribution.model;
  }
  const routes = sortedLimited([...routeMap.values()].map((group) => ({
    provider: group.provider,
    model: group.model,
    modelKey: group.modelKey,
    sessions: group.sessionIds.size,
    totals: group.accumulator.totals,
    costByBand: group.accumulator.costByBand,
    tokenCount: totalTokensOfTotals(group.accumulator.totals),
  })), 'route');

  // Workspace groups.
  const workspaceMap = new Map();
  for (const entry of filtered) {
    const key = entry.workspaceId ?? '';
    let group = workspaceMap.get(key);
    if (group === undefined) {
      group = {
        workspaceId: entry.workspaceId,
        workspaceLabel: workspaceLabel(entry.workspaceId),
        accumulator: emptyAccumulator(),
        sessionIds: new Set(),
      };
      workspaceMap.set(key, group);
    }
    addEntryToAccumulator(group.accumulator, entry);
    group.sessionIds.add(entry.sessionId);
  }
  const workspaces = sortedLimited([...workspaceMap.values()].map((group) => ({
    workspaceId: group.workspaceId,
    workspaceLabel: group.workspaceLabel,
    sessions: group.sessionIds.size,
    totals: group.accumulator.totals,
    costByBand: group.accumulator.costByBand,
    tokenCount: totalTokensOfTotals(group.accumulator.totals),
  })), 'workspace');

  // Budgets are account-wide: every session counts, independent of the chosen
  // dashboard range and session scope.
  const budgetRows = budgets.map((budget) => {
    const bounds = budgetPeriodBounds(clock, budget.period, now);
    const spend = emptyAccumulator();
    for (const entry of enriched) {
      if (bounds.from !== null && bounds.to !== null) {
        if (entry.at < bounds.from || entry.at >= bounds.to) continue;
      }
      addEntryToAccumulator(spend, entry);
    }
    const spentNanoUsd = spend.totals.priced.costNanoUsd;
    const progress = budgetStatus(budget.limitNanoUsd, spentNanoUsd);
    return {
      id: budget.id,
      name: budget.name,
      limitNanoUsd: budget.limitNanoUsd,
      period: budget.period,
      createdAt: budget.createdAt,
      updatedAt: budget.updatedAt,
      periodFrom: bounds.from,
      periodTo: bounds.to,
      spentNanoUsd,
      calls: spend.totals.calls,
      unpricedCalls: spend.totals.unpricedCalls,
      ratio: progress.ratio,
      state: progress.state,
      remainingNanoUsd: progress.remainingNanoUsd,
      overNanoUsd: progress.overNanoUsd,
    };
  });

  const scopeTitle = scopeRootId === null
    ? null
    : (metaMap.get(scopeRootId)?.title ?? null);

  const coverageSessions = new Set(filtered.map((entry) => entry.sessionId));
  const coverageRoots = new Set(filtered.map((entry) => entry.rootSessionId));
  let ledgerEarliestAt = null;
  let ledgerLatestAt = null;
  for (const entry of enriched) {
    if (ledgerEarliestAt === null || entry.at < ledgerEarliestAt) ledgerEarliestAt = entry.at;
    if (ledgerLatestAt === null || entry.at > ledgerLatestAt) ledgerLatestAt = entry.at;
  }

  const backfill = input.backfill ?? {
    attached: false,
    running: false,
    done: 0,
    total: 0,
    errorCount: 0,
    errors: [],
    startedAt: null,
    finishedAt: null,
  };

  const payload = {
    version: 1,
    generatedAt: now,
    range: {
      id: checked.range,
      from,
      to,
      tz: clock.timeZone,
      granularity,
    },
    scope: {
      id: checked.scope,
      rootSessionId: scopeRootId,
      title: scopeTitle,
    },
    totals: overall.totals,
    costByBand: overall.costByBand,
    buckets: buckets.map((bucket) => ({
      key: bucket.key,
      from: bucket.from,
      to: bucket.to,
      totals: bucket.accumulator.totals,
      costByBand: bucket.accumulator.costByBand,
      tokenCount: totalTokensOfTotals(bucket.accumulator.totals),
    })),
    sessionGroups,
    sessionRows,
    sessionGroupCount: groupMap.size,
    sessionRowCount: rowMap.size,
    routes,
    routeCount: routeMap.size,
    workspaces,
    workspaceCount: workspaceMap.size,
    budgets: budgetRows,
    coverage: {
      ledger: {
        sessions: sessionMeta.length,
        entries: rawEntries.length,
        earliestAt: ledgerEarliestAt,
        latestAt: ledgerLatestAt,
        backfill,
        budgetErrors: Array.isArray(input.budgetErrors) ? [...input.budgetErrors] : [],
        loadErrors: Array.isArray(input.loadErrors) ? [...input.loadErrors] : [],
      },
      range: {
        from,
        to,
        entries: filtered.length,
        sessions: coverageSessions.size,
        roots: coverageRoots.size,
        earliestAt: filtered.length > 0 ? filtered[0].at : null,
        latestAt: filtered.length > 0 ? filtered[filtered.length - 1].at : null,
      },
      unpricedReasons: overall.unpricedReasons,
      tokenCount: totalTokensOfTotals(overall.totals),
    },
  };

  return { payload, filtered };
}
