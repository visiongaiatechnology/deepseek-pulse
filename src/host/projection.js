/**
 * Session projection for DeepSeek Pulse.
 *
 * The fold mirrors DSH tokenMeter's replacement rule: a later usage sample for
 * the same (turn, step) replaces the earlier one, while llm/retry-started closes
 * the slot so a retried attempt adds its own usage. Each contribution is priced
 * with the event's timestamp, never with the time of replay.
 */

import { contributionEquals, contributionFrom, emptyBuckets, routeFromEvent, usageFromEvent } from './usage.js';
import { addContribution, emptyTotals, replaceContribution, totalsAreSafe } from './totals.js';
import { deepSeekPulseStateSchema, deepSeekPulseViewSchema } from './schemas.js';

export const DEEPSEEK_PULSE_KEY = 'deepseekPulse';

export function initialDeepSeekPulseState(inheritedEventCount = 0) {
  return { totals: emptyTotals(), last: null, route: null, inheritedEventCount };
}

function sameRoute(left, right) {
  return left !== null && right !== null
    && left.provider === right.provider && left.model === right.model;
}

export function applyDeepSeekPulseEvent(state, event) {
  if (state === null || typeof state !== 'object' || event === null || typeof event !== 'object') {
    return state;
  }
  // A fork-seeded subagent inherits the parent's durable log. Those events
  // belong to the parent and must not be counted again as child usage.
  if (event.seq < state.inheritedEventCount) {
    return state;
  }

  if (event.type === 'llm/retry-started') {
    const last = state.last;
    if (last !== null && event.data?.turn === last.turn && event.data?.step === last.step) {
      return { ...state, last: null };
    }
    return state;
  }

  const observedRoute = routeFromEvent(event);
  let next = state;
  if (observedRoute !== null && !sameRoute(state.route, observedRoute)) {
    next = { ...state, route: observedRoute };
  }

  if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') {
    return next;
  }

  const tokens = usageFromEvent(event);
  if (tokens === null) return next;
  const turn = event.data?.turn;
  const step = event.data?.step;
  if (!Number.isSafeInteger(turn) || turn < 0 || !Number.isSafeInteger(step) || step < 0) {
    return next;
  }
  if (!Number.isFinite(event.time)) return next;

  const contribution = contributionFrom({
    provider: next.route?.provider ?? null,
    model: next.route?.model ?? null,
    atMs: event.time,
    usage: tokens,
  });

  const previous = next.last;
  const sameSlot = previous !== null && previous.turn === turn && previous.step === step;
  if (sameSlot && contributionEquals(previous.contribution, contribution)) {
    return next;
  }

  const totals = sameSlot
    ? replaceContribution(next.totals, previous.contribution, contribution)
    : addContribution(next.totals, contribution);
  if (!totalsAreSafe(totals)) return next;

  return {
    ...next,
    totals,
    last: { turn, step, contribution },
  };
}

export const deepseekPulseProjection = Object.freeze({
  key: DEEPSEEK_PULSE_KEY,
  stateVersion: 2,
  stateSchema: deepSeekPulseStateSchema,
  init: (_header, inheritedEventCount = 0) => initialDeepSeekPulseState(inheritedEventCount),
  apply: applyDeepSeekPulseEvent,
  wire: Object.freeze({
    viewSchema: deepSeekPulseViewSchema,
    view: (state) => state.totals,
    // Session summaries carry per-session totals so the client can add the
    // local subagent tree to the cost of the session being viewed.
    summary: true,
  }),
});

export { emptyBuckets };
