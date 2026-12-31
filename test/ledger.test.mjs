import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  PulseLedger,
  foldSessionEvents,
  normalizeSessionHeader,
  parseSessionFile,
  scanSessionLogSignatures,
  serializeSessionState,
} from '../src/host/ledger.js';
import {
  applyDeepSeekPulseEvent,
  initialDeepSeekPulseState,
} from '../src/host/projection.js';
import { addContribution, emptyTotals } from '../src/host/totals.js';
import { contributionFrom } from '../src/host/usage.js';
import {
  NOW,
  OFFPEAK,
  PEAK,
  attemptEvent,
  headerEvent,
  messageEvent,
  retryEvent,
  sessionHeader,
  titleEvent,
} from './pulse-fixtures.mjs';

const utc = (iso) => Date.parse(iso);

function totalsFromEntries(entries) {
  let totals = emptyTotals();
  for (const entry of entries) {
    const contribution = contributionFrom({
      provider: entry.provider,
      model: entry.model,
      atMs: entry.at,
      usage: entry.tokens,
    });
    totals = addContribution(totals, contribution);
  }
  return totals;
}

async function waitFor(predicate, timeout = 5000) {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeout) throw new Error('timed out waiting for ledger state');
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
}

async function withTempDir(fn) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'deepseek-pulse-test-'));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('ledger entries reproduce projection totals across replacement, retry and mixed routes', () => {
  const header = sessionHeader({ id: 'ledger-main', createdAt: utc('2026-12-16T09:00:00Z'), cwd: '/work/main' });
  const events = [
    headerEvent(0, OFFPEAK, { model: 'deepseek-flash' }),
    attemptEvent(1, OFFPEAK, { turn: 1, step: 1, usage: { inputTokens: 100, outputTokens: 10 } }),
    messageEvent(2, OFFPEAK, { turn: 1, step: 1, usage: { inputTokens: 120, outputTokens: 12 } }),
    retryEvent(3, OFFPEAK + 1000, { turn: 1, step: 1 }),
    attemptEvent(4, OFFPEAK + 2000, { turn: 1, step: 1, usage: { inputTokens: 110, outputTokens: 11 } }),
    messageEvent(5, OFFPEAK + 3000, { turn: 1, step: 1, usage: { inputTokens: 110, outputTokens: 11 } }),
    headerEvent(6, PEAK, { model: 'deepseek-v4-pro' }),
    messageEvent(7, PEAK, { turn: 2, step: 1, model: 'deepseek-v4-pro' }),
    headerEvent(8, PEAK + 1000, { provider: 'openai', model: 'gpt-x' }),
    messageEvent(9, PEAK + 1000, {
      turn: 3,
      step: 1,
      provider: 'openai',
      model: 'gpt-x',
      usage: { inputTokens: 500, outputTokens: 50 },
    }),
  ];
  const expectedProjection = events.reduce(applyDeepSeekPulseEvent, initialDeepSeekPulseState());
  const state = foldSessionEvents(header, 0, events);

  assert.deepEqual(state.projection, expectedProjection);
  assert.equal(state.processedSeq, 9);
  assert.equal(state.nextAttempt, 4);
  assert.equal(state.entries.length, 4);
  assert.equal(state.projection.totals.calls, 4);
  assert.equal(state.projection.totals.pricedCalls, 3);
  assert.equal(state.projection.totals.unpricedCalls, 1);
  assert.deepEqual(totalsFromEntries(state.entries), state.projection.totals);

  assert.deepEqual(state.entries.map((entry) => entry.id), [
    'ledger-main:0', 'ledger-main:1', 'ledger-main:2', 'ledger-main:3',
  ]);
  assert.deepEqual(state.entries.map((entry) => entry.attempt), [0, 1, 2, 3]);
  assert.equal(state.entries[0].tokens.uncachedInputTokens, 120);
  assert.equal(state.entries[0].tokens.outputTokens, 12);
  assert.equal(state.entries[1].tokens.uncachedInputTokens, 110);
  assert.equal(state.entries[1].tokens.outputTokens, 11);
  assert.equal(state.entries[2].model, 'deepseek-v4-pro');
  assert.equal(state.entries[3].provider, 'openai');
  assert.equal(state.entries[3].model, 'gpt-x');
  assert.equal(state.openEntryId, 'ledger-main:3');
  assert.equal(state.entries[0].at, OFFPEAK);
  assert.equal(state.entries[1].at, OFFPEAK + 2000);
  assert.equal(state.entries[1].seq, 4);
});

test('a finished assistant/attempt closes the ledger slot and keeps its own entry', () => {
  const header = sessionHeader({ id: 'finished-attempt', createdAt: utc('2026-12-16T09:00:00Z'), cwd: '/work/main' });
  const state = foldSessionEvents(header, 0, [
    headerEvent(0, OFFPEAK, { model: 'deepseek-flash' }),
    attemptEvent(1, OFFPEAK, {
      turn: 1,
      step: 1,
      usage: { inputTokens: 100, outputTokens: 10 },
      finish: true,
    }),
    attemptEvent(2, OFFPEAK + 1000, {
      turn: 1,
      step: 1,
      usage: { inputTokens: 200, outputTokens: 20 },
    }),
  ]);
  assert.equal(state.entries.length, 2);
  assert.equal(state.projection.totals.calls, 2);
  assert.equal(state.entries[0].tokens.uncachedInputTokens, 100);
  assert.equal(state.entries[1].tokens.uncachedInputTokens, 200);
  assert.equal(state.entries[1].id, 'finished-attempt:1');
  assert.deepEqual(totalsFromEntries(state.entries), state.projection.totals);
  assert.equal(state.openEntryId, 'finished-attempt:1');

  // A finished attempt that replaces the open sample updates that entry, closes
  // the slot, and lets the next sample become a separate attempt.
  const replaced = foldSessionEvents(header, 0, [
    headerEvent(0, OFFPEAK, { model: 'deepseek-flash' }),
    attemptEvent(1, OFFPEAK, {
      turn: 1,
      step: 1,
      usage: { inputTokens: 100, outputTokens: 10 },
    }),
    attemptEvent(2, OFFPEAK + 1000, {
      turn: 1,
      step: 1,
      usage: { inputTokens: 150, outputTokens: 15 },
      finish: true,
    }),
    attemptEvent(3, OFFPEAK + 2000, {
      turn: 1,
      step: 1,
      usage: { inputTokens: 200, outputTokens: 20 },
    }),
  ]);
  assert.equal(replaced.entries.length, 2);
  assert.equal(replaced.projection.totals.calls, 2);
  assert.equal(replaced.entries[0].tokens.uncachedInputTokens, 150);
  assert.equal(replaced.entries[1].tokens.uncachedInputTokens, 200);
  assert.deepEqual(totalsFromEntries(replaced.entries), replaced.projection.totals);
});

test('fork-inherited events contribute a title but never usage, and retries create separate entries', () => {
  const header = sessionHeader({
    id: 'ledger-fork',
    createdAt: utc('2026-12-17T09:00:00Z'),
    cwd: '/work/fork',
    origin: 'subagent',
    parentSession: 'ledger-main',
  });
  const events = [
    titleEvent(0, OFFPEAK - 1000, 'Parent title'),
    messageEvent(1, PEAK, { turn: 1, step: 1 }),
    headerEvent(2, OFFPEAK, { model: 'deepseek-flash' }),
    messageEvent(3, OFFPEAK, { turn: 2, step: 1 }),
    titleEvent(4, OFFPEAK + 1000, 'Child title'),
  ];
  const state = foldSessionEvents(header, 2, events);
  assert.equal(state.session.title, 'Child title');
  assert.equal(state.session.titleUpdatedAt, OFFPEAK + 1000);
  assert.equal(state.entries.length, 1);
  assert.equal(state.entries[0].seq, 3);
  assert.equal(state.projection.totals.calls, 1);
  assert.deepEqual(totalsFromEntries(state.entries), state.projection.totals);
  assert.equal(state.projection.inheritedEventCount, 2);
});

test('an unattributed attempt is repaired by the later message in the same slot', () => {
  const header = sessionHeader({ id: 'ledger-unpriced', createdAt: utc('2026-12-17T09:00:00Z') });
  const state = foldSessionEvents(header, 0, [
    attemptEvent(0, OFFPEAK),
    messageEvent(1, OFFPEAK),
  ]);
  assert.equal(state.entries.length, 1);
  assert.equal(state.entries[0].provider, 'deepseek-account');
  assert.equal(state.entries[0].model, 'deepseek-flash');
  assert.equal(state.projection.totals.pricedCalls, 1);
  assert.equal(state.projection.totals.unpricedCalls, 0);
  assert.deepEqual(totalsFromEntries(state.entries), state.projection.totals);
  assert.equal(state.projection.totals.priced.costNanoUsd, 282_000);
});

test('session ledger serialization round-trips and rejects unknown or corrupt records', () => {
  const header = sessionHeader({ id: 'ledger-roundtrip', createdAt: utc('2026-12-16T09:00:00Z'), cwd: '/work/roundtrip' });
  const state = foldSessionEvents(header, 0, [
    titleEvent(0, PEAK - 500, 'Roundtrip'),
    headerEvent(1, PEAK, { model: 'deepseek-flash' }),
    messageEvent(2, PEAK, { turn: 1, step: 1 }),
  ]);
  state.sourceSignature = '12345:678';
  state.updatedAt = NOW;
  const text = serializeSessionState(state);
  const parsed = parseSessionFile(text);
  assert.deepEqual(parsed, state);
  assert.throws(() => parseSessionFile('not json'), /not valid JSON/);
  assert.throws(() => parseSessionFile(JSON.stringify({ version: 99 })), /unsupported session ledger version/);
  const tampered = JSON.parse(text);
  tampered.entries[0].sessionId = 'other-session';
  assert.throws(() => parseSessionFile(JSON.stringify(tampered)), /another session/);
  const outOfRange = JSON.parse(text);
  outOfRange.entries[0].at = Number.MAX_SAFE_INTEGER;
  assert.throws(() => parseSessionFile(JSON.stringify(outOfRange)), /timestamp is outside/);
  assert.throws(() => parseSessionFile(JSON.stringify({ ...JSON.parse(text), extra: true })), /unexpected field/);
});

test('session header normalization rejects malformed headers and keeps optional identity fields', () => {
  assert.equal(normalizeSessionHeader(null), null);
  assert.equal(normalizeSessionHeader({ id: 'x' }), null);
  assert.equal(normalizeSessionHeader({ id: '', createdAt: 1 }), null);
  assert.deepEqual(normalizeSessionHeader({
    id: 'x', createdAt: 1, cwd: '/w', origin: 'subagent', parentSession: 'p', ignored: true,
  }), {
    id: 'x', createdAt: 1, cwd: '/w', origin: 'subagent', parentSession: 'p',
  });
});

test('session log signature scan reads the newest file of a known session only', async () => {
  await withTempDir(async (home) => {
    const sessionId = 'signature-session';
    const dir = path.join(home, 'sessions', 'workspace-a', sessionId);
    await mkdir(dir, { recursive: true });
    const first = path.join(dir, 'session.v4.jsonl');
    const second = path.join(dir, 'session.v4.jsonl.zstd');
    await writeFile(first, '{"old":true}\n', 'utf8');
    await new Promise((resolve) => setTimeout(resolve, 15));
    await writeFile(second, 'newer-compressed-bytes', 'utf8');
    const signatures = await scanSessionLogSignatures(home, [sessionId, 'other-session']);
    const info = await stat(second);
    assert.equal(signatures.get(sessionId), `${info.mtimeMs}:${info.size}`);
    assert.equal(signatures.has('other-session'), false);
  });
});

test('PulseLedger backfills, follows contiguous and gapped live events and reloads from disk', async () => {
  await withTempDir(async (temp) => {
    const homeDir = temp;
    const dataDir = path.join(temp, 'deepseek-pulse');
    const header = sessionHeader({
      id: 'ledger-session',
      createdAt: utc('2026-12-17T09:00:00Z'),
      cwd: '/work/ledger',
    });
    const fakeEvents = [
      titleEvent(0, PEAK - 500, 'Ledger title'),
      headerEvent(1, PEAK, { model: 'deepseek-flash' }),
      messageEvent(2, PEAK, { turn: 1, step: 1 }),
    ];
    const query = {
      async listSessions() {
        return [{ header, live: true, persisted: true }];
      },
      async readSession(id) {
        assert.equal(id, header.id);
        return { session: header, inheritedEventCount: 0, events: [...fakeEvents] };
      },
    };
    const ledger = new PulseLedger({ dataDir, homeDir, now: () => NOW });
    await ledger.init();
    ledger.attachQuery(query);
    await waitFor(() => ledger.backfillSnapshot().finishedAt !== null);
    let snapshot = ledger.snapshot();
    assert.equal(snapshot.entries.length, 1);
    assert.equal(snapshot.sessionMeta[0].title, 'Ledger title');
    assert.equal(snapshot.backfill.running, false);
    assert.equal(snapshot.backfill.done, 1);
    assert.equal(snapshot.backfill.total, 1);
    const files = await readdir(path.join(dataDir, 'sessions'));
    assert.equal(files.length, 1);

    const liveSession = { id: header.id, header, inheritedEventCount: 0 };
    const live3 = messageEvent(3, PEAK + 1000, { turn: 2, step: 1 });
    fakeEvents.push(live3);
    ledger.onSessionEvent(liveSession, live3);
    await waitFor(() => ledger.snapshot().entries.length === 2);

    const gap4 = headerEvent(4, PEAK + 2000, { provider: 'openai', model: 'gpt-x' });
    const gap5 = messageEvent(5, PEAK + 2000, {
      turn: 3,
      step: 1,
      provider: 'openai',
      model: 'gpt-x',
      usage: { inputTokens: 10, outputTokens: 5 },
    });
    fakeEvents.push(gap4, gap5);
    ledger.onSessionEvent(liveSession, gap5);
    await waitFor(() => ledger.snapshot().entries.length === 3);
    snapshot = ledger.snapshot();
    assert.equal(snapshot.entries[2].provider, 'openai');
    assert.equal(snapshot.entries[2].seq, 5);

    await ledger.dispose();

    const reloaded = new PulseLedger({ dataDir, homeDir, now: () => NOW });
    await reloaded.init();
    const loaded = reloaded.snapshot();
    assert.equal(loaded.entries.length, 3);
    assert.equal(loaded.entries[2].provider, 'openai');
    assert.equal(loaded.sessionMeta[0].title, 'Ledger title');
    assert.equal(loaded.sessionMeta[0].cwd, '/work/ledger');
    await reloaded.dispose();
  });
});

test('PulseLedger backfill failures stay isolated and are reported with status', async () => {
  await withTempDir(async (temp) => {
    const dataDir = path.join(temp, 'deepseek-pulse');
    const header = sessionHeader({ id: 'broken-session', createdAt: utc('2026-12-17T09:00:00Z') });
    const ledger = new PulseLedger({ dataDir, homeDir: temp, now: () => NOW });
    await ledger.init();
    ledger.attachQuery({
      async listSessions() {
        return [{ header }];
      },
      async readSession() {
        throw new Error('log unreadable');
      },
    });
    await waitFor(() => ledger.backfillSnapshot().finishedAt !== null);
    const backfill = ledger.backfillSnapshot();
    assert.equal(backfill.errorCount, 1);
    assert.equal(backfill.errors[0].sessionId, 'broken-session');
    assert.match(backfill.errors[0].message, /log unreadable/);
    assert.equal(ledger.snapshot().entries.length, 0);
    await ledger.dispose();
  });
});

test('budgets persist, update and are removed atomically with validation on load', async () => {
  await withTempDir(async (temp) => {
    const dataDir = path.join(temp, 'deepseek-pulse');
    const ledger = new PulseLedger({ dataDir, homeDir: temp, now: () => NOW });
    await ledger.init();
    assert.deepEqual(ledger.snapshot().budgets, []);

    const created = await ledger.upsertBudget({
      name: 'Monthly budget',
      limitNanoUsd: 25_000_000_000,
      period: 'month',
    });
    assert.match(created.id, /^b-[0-9a-f-]{36}$/);
    assert.equal(created.createdAt, NOW);
    assert.equal(created.updatedAt, NOW);
    assert.equal(ledger.snapshot().budgets.length, 1);

    const updated = await ledger.upsertBudget({
      id: created.id,
      name: 'Monthly revised',
      limitNanoUsd: 30_000_000_000,
      period: 'month',
    });
    assert.equal(updated.id, created.id);
    assert.equal(updated.name, 'Monthly revised');
    assert.equal(updated.createdAt, NOW);
    assert.equal(ledger.snapshot().budgets.length, 1);
    await ledger.dispose();

    const reloaded = new PulseLedger({ dataDir, homeDir: temp, now: () => NOW });
    await reloaded.init();
    assert.equal(reloaded.snapshot().budgets.length, 1);
    assert.equal(reloaded.snapshot().budgets[0].name, 'Monthly revised');
    await reloaded.removeBudget({ id: created.id });
    assert.deepEqual(reloaded.snapshot().budgets, []);
    await assert.rejects(reloaded.removeBudget({ id: created.id }), /was not found/);
    await reloaded.dispose();

    const stored = JSON.parse(await readFile(path.join(dataDir, 'budgets.json'), 'utf8'));
    assert.deepEqual(stored, { version: 1, budgets: [] });
    await writeFile(path.join(dataDir, 'budgets.json'), 'not json', 'utf8');
    const corrupt = new PulseLedger({ dataDir, homeDir: temp, now: () => NOW });
    await corrupt.init();
    assert.deepEqual(corrupt.snapshot().budgets, []);
    assert.equal(corrupt.snapshot().budgetErrors.length, 1);
    await corrupt.dispose();
  });
});

test('a budget file above the documented maximum is capped and reported', async () => {
  await withTempDir(async (temp) => {
    const dataDir = path.join(temp, 'deepseek-pulse');
    await mkdir(dataDir, { recursive: true });
    const budgets = Array.from({ length: 13 }, (_, index) => ({
      id: `b-${index}`,
      name: `Budget ${index}`,
      limitNanoUsd: 1_000_000_000,
      period: 'month',
      createdAt: NOW,
      updatedAt: NOW,
    }));
    await writeFile(
      path.join(dataDir, 'budgets.json'),
      JSON.stringify({ version: 1, budgets }),
      'utf8',
    );
    const ledger = new PulseLedger({ dataDir, homeDir: temp, now: () => NOW });
    await ledger.init();
    const loaded = ledger.snapshot();
    assert.equal(loaded.budgets.length, 12);
    assert.equal(loaded.budgetErrors.length, 1);
    assert.match(loaded.budgetErrors[0], /at most 12 budgets/);
    await ledger.dispose();
  });
});
