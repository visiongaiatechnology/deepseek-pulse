import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyDeepSeekPulseEvent,
  deepseekPulseProjection,
  initialDeepSeekPulseState,
} from '../src/host/projection.js';

const utc = (iso) => Date.parse(iso);
const OFFPEAK = utc('2026-12-17T10:07:47Z');
const PEAK = utc('2026-12-18T01:00:00Z');

const USAGE = { inputTokens: 1000, outputTokens: 200, cacheReadTokens: 4000 };

function header(time, { provider = 'deepseek-account', model = 'deepseek-flash' } = {}) {
  return {
    type: 'request/header',
    time,
    data: { header: { config: { provider, model } } },
  };
}

function message(time, {
  turn = 1,
  step = 1,
  provider = 'deepseek-account',
  model = 'deepseek-flash',
  usage = USAGE,
} = {}) {
  return {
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

function attempt(time, { turn = 1, step = 1, usage = USAGE, finish = false } = {}) {
  return {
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

function fold(events) {
  return events.reduce(applyDeepSeekPulseEvent, initialDeepSeekPulseState());
}

test('init is empty, serializable and passes both projection schemas', () => {
  const state = initialDeepSeekPulseState();
  assert.equal(state.totals.calls, 0);
  assert.equal(state.totals.priced.costNanoUsd, 0);
  assert.doesNotThrow(() => deepseekPulseProjection.stateSchema.parse(state));
  assert.doesNotThrow(() => deepseekPulseProjection.wire.viewSchema.parse(state.totals));
  const roundTripped = JSON.parse(JSON.stringify(state));
  assert.deepEqual(roundTripped, state);
  assert.doesNotThrow(() => deepseekPulseProjection.stateSchema.parse(roundTripped));
});

test('fork-inherited events are excluded from the child own totals', () => {
  const state = initialDeepSeekPulseState(2);
  const inherited = applyDeepSeekPulseEvent(
    applyDeepSeekPulseEvent(state, { ...header(OFFPEAK), seq: 0 }),
    { ...message(OFFPEAK), seq: 1 },
  );
  assert.equal(inherited.totals.calls, 0);
  assert.equal(inherited.route, null);

  const live = applyDeepSeekPulseEvent(
    applyDeepSeekPulseEvent(inherited, { ...header(PEAK), seq: 2 }),
    { ...message(PEAK, { turn: 2 }), seq: 3 },
  );
  assert.equal(live.totals.calls, 1);
  assert.equal(live.totals.pricedCalls, 1);
});

test('projection summaries expose totals for client-side subagent aggregation', () => {
  assert.equal(deepseekPulseProjection.wire.summary, true);
  assert.equal(deepseekPulseProjection.stateVersion, 2);
  const initialized = deepseekPulseProjection.init({}, 4);
  assert.equal(initialized.inheritedEventCount, 4);
  assert.doesNotThrow(() => deepseekPulseProjection.stateSchema.parse(initialized));
});

test('unrelated events keep the exact state reference', () => {
  const state = initialDeepSeekPulseState();
  assert.equal(applyDeepSeekPulseEvent(state, { type: 'tool/result', time: OFFPEAK, data: {} }), state);
  assert.equal(applyDeepSeekPulseEvent(state, { type: 'assistant/message', time: OFFPEAK, data: {} }), state);
});

test('a route header alone keeps the wire view reference stable', () => {
  const state = initialDeepSeekPulseState();
  const next = applyDeepSeekPulseEvent(state, header(OFFPEAK));
  assert.notEqual(next, state);
  assert.equal(next.totals, state.totals);
  assert.equal(deepseekPulseProjection.wire.view(next), deepseekPulseProjection.wire.view(state));
});

test('a settled message is priced at the event timestamp, not the current clock', () => {
  const state = fold([message(PEAK)]);
  assert.equal(state.route.provider, 'deepseek-account');
  assert.equal(state.route.model, 'deepseek-flash');
  assert.equal(state.totals.calls, 1);
  assert.equal(state.totals.pricedCalls, 1);
  assert.equal(state.totals.peakCalls, 1);
  assert.equal(state.totals.offPeakCalls, 0);
  assert.equal(state.totals.priced.uncachedInputTokens, 1000);
  assert.equal(state.totals.priced.cacheReadTokens, 4000);
  assert.equal(state.totals.priced.outputTokens, 200);
  // 1000*300 + 4000*6 + 200*1200 = 564,000 nano-USD = $0.000564.
  assert.equal(state.totals.priced.costNanoUsd, 564_000);
  assert.deepEqual(state.totals.priced.costByBucket, {
    cacheMiss: 300_000,
    cacheHit: 24_000,
    output: 240_000,
  });
  assert.equal(
    state.totals.priced.costByBucket.cacheMiss
      + state.totals.priced.costByBucket.cacheHit
      + state.totals.priced.costByBucket.output,
    state.totals.priced.costNanoUsd,
  );
  assert.equal(state.totals.byModel.flash.calls, 1);
  assert.equal(state.totals.byModel.flash.costNanoUsd, 564_000);
  assert.equal(state.totals.byModel.pro.calls, 0);
  assert.doesNotThrow(() => deepseekPulseProjection.stateSchema.parse(state));
  assert.doesNotThrow(() => deepseekPulseProjection.wire.viewSchema.parse(state.totals));
});

test('off-peak message cost is exactly half of the same peak message', () => {
  const offPeak = fold([message(OFFPEAK)]).totals.priced.costNanoUsd;
  const peak = fold([message(PEAK)]).totals.priced.costNanoUsd;
  assert.equal(peak, offPeak * 2);
});

test('a later sample in the same turn/step replaces the earlier one', () => {
  const first = attempt(OFFPEAK, { usage: { inputTokens: 100, outputTokens: 10 } });
  const second = message(OFFPEAK, { usage: { inputTokens: 120, outputTokens: 12 } });
  const state = fold([header(OFFPEAK), first, second]);
  assert.equal(state.totals.calls, 1);
  assert.equal(state.totals.pricedCalls, 1);
  assert.equal(state.totals.priced.uncachedInputTokens, 120);
  assert.equal(state.totals.priced.outputTokens, 12);
});

test('an identical replacement keeps the aggregate untouched', () => {
  const first = attempt(OFFPEAK);
  const state = fold([header(OFFPEAK), first]);
  const next = applyDeepSeekPulseEvent(state, message(OFFPEAK));
  assert.equal(next.totals, state.totals);
  assert.equal(next.totals.calls, 1);
});

test('llm/retry-started closes the slot, so retry attempts add usage', () => {
  const retry = {
    type: 'llm/retry-started',
    time: OFFPEAK + 1000,
    data: { turn: 1, step: 1 },
  };
  const state = fold([
    header(OFFPEAK),
    message(OFFPEAK, { usage: { inputTokens: 100, outputTokens: 10 } }),
    retry,
    attempt(OFFPEAK + 2000, { usage: { inputTokens: 110, outputTokens: 11 } }),
    message(OFFPEAK + 3000, { usage: { inputTokens: 110, outputTokens: 11 } }),
  ]);
  assert.equal(state.totals.calls, 2);
  assert.equal(state.totals.priced.uncachedInputTokens, 210);
  assert.equal(state.totals.priced.outputTokens, 21);
});

test('a finished assistant/attempt closes the slot without a retry record', () => {
  const state = fold([
    header(OFFPEAK),
    attempt(OFFPEAK, { usage: { inputTokens: 100, outputTokens: 10 }, finish: true }),
    attempt(OFFPEAK + 1000, { usage: { inputTokens: 200, outputTokens: 20 } }),
  ]);
  assert.equal(state.totals.calls, 2);
  assert.equal(state.totals.priced.uncachedInputTokens, 300);
  assert.equal(state.totals.priced.outputTokens, 30);

  // A finished attempt still closes the slot when it repeats the open sample.
  const repeated = fold([
    header(OFFPEAK),
    attempt(OFFPEAK, { usage: { inputTokens: 100, outputTokens: 10 }, finish: true }),
    attempt(OFFPEAK + 1000, { usage: { inputTokens: 100, outputTokens: 10 }, finish: true }),
  ]);
  assert.equal(repeated.totals.calls, 2);
  assert.equal(repeated.last, null);
});

test('usage events with timestamps outside the Date range are ignored', () => {
  const state = fold([
    header(OFFPEAK),
    { ...attempt(Number.MAX_SAFE_INTEGER), time: Number.MAX_SAFE_INTEGER },
  ]);
  assert.equal(state.totals.calls, 0);
  assert.equal(state.last, null);
});

test('a message without a prior route prices itself; an unattributed attempt is unpriced', () => {
  const unattributedAttempt = applyDeepSeekPulseEvent(
    initialDeepSeekPulseState(),
    attempt(OFFPEAK),
  );
  assert.equal(unattributedAttempt.totals.calls, 1);
  assert.equal(unattributedAttempt.totals.unpricedCalls, 1);
  assert.equal(unattributedAttempt.totals.pricedCalls, 0);
  assert.equal(unattributedAttempt.totals.unpriced.cacheReadTokens, 4000);
  assert.equal(unattributedAttempt.totals.priced.costNanoUsd, 0);

  const recovered = applyDeepSeekPulseEvent(unattributedAttempt, message(OFFPEAK));
  assert.equal(recovered.totals.calls, 1);
  assert.equal(recovered.totals.unpricedCalls, 0);
  assert.equal(recovered.totals.pricedCalls, 1);
  assert.equal(recovered.totals.priced.costNanoUsd, 282_000);
  assert.equal(recovered.totals.unpriced.uncachedInputTokens, 0);
});

test('mixed models, tariffs and providers land in the right buckets', () => {
  const state = fold([
    header(OFFPEAK),
    message(OFFPEAK, { turn: 1, step: 1 }),
    header(PEAK, { model: 'deepseek-v4-pro' }),
    message(PEAK, { turn: 2, step: 1, model: 'deepseek-v4-pro' }),
    header(PEAK + 1000, { provider: 'openai', model: 'gpt-x' }),
    message(PEAK + 1000, {
      turn: 3,
      step: 1,
      provider: 'openai',
      model: 'gpt-x',
      usage: { inputTokens: 500, outputTokens: 50 },
    }),
  ]);
  assert.equal(state.totals.calls, 3);
  assert.equal(state.totals.pricedCalls, 2);
  assert.equal(state.totals.unpricedCalls, 1);
  assert.equal(state.totals.peakCalls, 1);
  assert.equal(state.totals.offPeakCalls, 1);
  assert.equal(state.totals.byModel.flash.calls, 1);
  assert.equal(state.totals.byModel.pro.calls, 1);
  assert.equal(state.totals.byModel.flash.costNanoUsd, 282_000);
  // Pro peak: 1000*1320 + 4000*44 + 200*3960 = 2,288,000 nano-USD.
  assert.equal(state.totals.byModel.pro.costNanoUsd, 2_288_000);
  assert.equal(state.totals.unpriced.uncachedInputTokens, 500);
  assert.equal(state.totals.unpriced.outputTokens, 50);
  assert.equal(
    state.totals.priced.costNanoUsd,
    state.totals.byModel.flash.costNanoUsd + state.totals.byModel.pro.costNanoUsd,
  );
  assert.doesNotThrow(() => deepseekPulseProjection.stateSchema.parse(state));
});

test('view publishes only when totals change, not when only the route changes', () => {
  const before = fold([header(OFFPEAK), message(OFFPEAK)]);
  const afterHeader = applyDeepSeekPulseEvent(
    before,
    header(PEAK, { model: 'deepseek-v4-pro' }),
  );
  assert.equal(
    deepseekPulseProjection.wire.view(before),
    deepseekPulseProjection.wire.view(afterHeader),
  );
  const afterMessage = applyDeepSeekPulseEvent(afterHeader, message(PEAK, {
    turn: 2,
    model: 'deepseek-v4-pro',
  }));
  assert.notEqual(
    deepseekPulseProjection.wire.view(before),
    deepseekPulseProjection.wire.view(afterMessage),
  );
});

test('malformed usage or invalid timestamps are ignored instead of corrupting totals', () => {
  const state = initialDeepSeekPulseState();
  const invalidUsage = applyDeepSeekPulseEvent(state, message(OFFPEAK, {
    usage: { inputTokens: -5, outputTokens: 1 },
  }));
  assert.equal(invalidUsage.totals, state.totals);
  assert.equal(invalidUsage.totals.calls, 0);
  assert.equal(applyDeepSeekPulseEvent(invalidUsage, message(Number.NaN)), invalidUsage);
});

test('an aggregate that would exceed safe-integer bounds is rejected before the view schema sees it', () => {
  const hugeUsage = { inputTokens: Number.MAX_SAFE_INTEGER, outputTokens: 0 };
  const first = applyDeepSeekPulseEvent(initialDeepSeekPulseState(), message(OFFPEAK, {
    turn: 1,
    step: 1,
    usage: hugeUsage,
  }));
  assert.equal(first.totals.unpriced.cacheReadTokens, 0);
  assert.equal(first.totals.unpriced.uncachedInputTokens, Number.MAX_SAFE_INTEGER);
  assert.equal(first.totals.pricedCalls, 0);
  assert.doesNotThrow(() => deepseekPulseProjection.wire.viewSchema.parse(first.totals));

  const second = applyDeepSeekPulseEvent(first, message(OFFPEAK, {
    turn: 2,
    step: 1,
    usage: hugeUsage,
  }));
  assert.equal(second.totals, first.totals);
  assert.doesNotThrow(() => deepseekPulseProjection.stateSchema.parse(second));
});
