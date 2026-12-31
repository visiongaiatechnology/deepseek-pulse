/** Shared deterministic fixtures for the Pulse ledger, analytics and report tests. */

import { foldSessionEvents } from '../src/host/ledger.js';

export const USAGE = { inputTokens: 1000, outputTokens: 200, cacheReadTokens: 4000 };
export const OFFPEAK = Date.parse('2026-12-17T10:07:47Z');
export const PEAK = Date.parse('2026-12-18T01:00:00Z');
export const NOW = Date.parse('2026-12-18T12:00:00Z');

export function headerEvent(seq, time, { provider = 'deepseek-account', model = 'deepseek-flash' } = {}) {
  return {
    seq,
    type: 'request/header',
    time,
    data: { header: { config: { provider, model } } },
  };
}

export function messageEvent(seq, time, {
  turn = 1,
  step = 1,
  provider = 'deepseek-account',
  model = 'deepseek-flash',
  usage = USAGE,
} = {}) {
  return {
    seq,
    type: 'assistant/message',
    time,
    data: {
      turn,
      step,
      usage,
      stream: [],
      message: { source: { kind: 'model', provider, model } },
    },
  };
}

export function attemptEvent(seq, time, {
  turn = 1,
  step = 1,
  usage = USAGE,
  finish = false,
} = {}) {
  return {
    seq,
    type: 'assistant/attempt',
    time,
    data: {
      turn,
      step,
      stream: [
        { type: 'chunk', chunk: { type: 'usage', usage } },
        ...(finish ? [{ type: 'chunk', chunk: { type: 'finish', reason: 'stop' } }] : []),
      ],
    },
  };
}

export function retryEvent(seq, time, { turn = 1, step = 1 } = {}) {
  return {
    seq,
    type: 'llm/retry-started',
    time,
    data: { turn, step },
  };
}

export function titleEvent(seq, time, title) {
  return {
    seq,
    type: 'session/title',
    time,
    data: { title, messageSeqs: [], source: { kind: 'user' } },
  };
}

export function sessionHeader({
  id,
  createdAt,
  cwd = null,
  origin = null,
  parentSession = null,
}) {
  return {
    version: 4,
    id,
    createdAt,
    cwd,
    origin,
    parentSession,
    isSeeded: origin === 'fork' || origin === 'subagent',
  };
}

const ROOT_A = 'root-aaa';
const CHILD_B = 'child-bbb';
const ROOT_C = 'root-ccc';

const ROOT_A_HEADER = sessionHeader({
  id: ROOT_A,
  createdAt: Date.parse('2026-12-16T09:00:00Z'),
  cwd: '/work/project-a',
});
const CHILD_B_HEADER = sessionHeader({
  id: CHILD_B,
  createdAt: Date.parse('2026-12-17T09:00:00Z'),
  cwd: '/work/project-a',
  origin: 'subagent',
  parentSession: ROOT_A,
});
const ROOT_C_HEADER = sessionHeader({
  id: ROOT_C,
  createdAt: Date.parse('2026-12-18T00:00:00Z'),
  cwd: '/work/project-b',
});

/**
 * Three sessions:
 * - root-aaa: Flash peak call (priced)
 * - child-bbb (subagent of root-aaa): Pro off-peak call (priced)
 * - root-ccc: OpenAI/gpt-x call (unpriced), title is a formula-injection probe
 */
export function buildAnalyticsFixture() {
  const rootA = foldSessionEvents(ROOT_A_HEADER, 0, [
    titleEvent(0, PEAK - 500, 'Main task'),
    headerEvent(1, PEAK, { model: 'deepseek-flash' }),
    messageEvent(2, PEAK, { turn: 1, step: 1, model: 'deepseek-flash' }),
  ]);
  const childB = foldSessionEvents(CHILD_B_HEADER, 0, [
    titleEvent(0, OFFPEAK - 500, 'Research'),
    headerEvent(1, OFFPEAK, { model: 'deepseek-v4-pro' }),
    messageEvent(2, OFFPEAK, { turn: 1, step: 1, model: 'deepseek-v4-pro' }),
  ]);
  const rootC = foldSessionEvents(ROOT_C_HEADER, 0, [
    titleEvent(0, PEAK - 500, '=SUM(1,2)'),
    headerEvent(1, PEAK + 1000, { provider: 'openai', model: 'gpt-x' }),
    messageEvent(2, PEAK + 1000, {
      turn: 1,
      step: 1,
      provider: 'openai',
      model: 'gpt-x',
      usage: { inputTokens: 500, outputTokens: 50 },
    }),
  ]);
  const states = [rootA, childB, rootC];
  const entries = states.flatMap((state) => state.entries.map((entry) => ({
    ...entry,
    tokens: { ...entry.tokens },
  })));
  const sessionMeta = states.map((state) => ({ ...state.session }));
  const headers = states.map((state) => ({
    id: state.session.id,
    createdAt: state.session.createdAt,
    cwd: state.session.cwd,
    origin: state.session.origin,
    parentSession: state.session.parentSession,
  }));
  const createdAt = Date.parse('2026-12-01T00:00:00Z');
  const budgets = [
    {
      id: 'b-month',
      name: 'Monthly budget',
      limitNanoUsd: 2_000_000,
      period: 'month',
      createdAt,
      updatedAt: createdAt,
    },
    {
      id: 'b-day',
      name: 'Daily budget',
      limitNanoUsd: 500_000,
      period: 'day',
      createdAt,
      updatedAt: createdAt,
    },
  ];
  return {
    ids: { rootA: ROOT_A, childB: CHILD_B, rootC: ROOT_C },
    snapshot: {
      entries,
      sessionMeta,
      headers,
      budgets,
      budgetErrors: [],
      loadErrors: [],
      backfill: {
        attached: true,
        running: false,
        done: 3,
        total: 3,
        errorCount: 0,
        errors: [],
        startedAt: NOW - 1000,
        finishedAt: NOW,
      },
    },
  };
}
