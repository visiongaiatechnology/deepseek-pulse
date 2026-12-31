/**
 * Persistent Host ledger for DeepSeek Pulse.
 *
 * Each Session owns one small JSON file with its raw billed entries (tokens,
 * provider, model, time, turn/step) and the replay cursor of the Pulse
 * projection. Pricing is recalculated at query time from those raw facts, so a
 * corrected tariff or holiday calendar updates history instead of freezing an
 * old estimate. Fork-inherited events are never counted twice.
 */

import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  PULSE_MAX_BUDGETS,
  PULSE_REMOTE_SERVICE_KEY,
  isPlainRecord,
  validateBudgetRequest,
  validateRemoveBudgetRequest,
} from '../shared/pulse-contract.js';
import { writeFileAtomic } from './fs-atomic.js';
import { parseBudgetsFile, serializeBudgetsFile } from './budgets.js';
import { applyDeepSeekPulseEvent, initialDeepSeekPulseState } from './projection.js';
import { deepSeekPulseStateSchema } from './schemas.js';
import { TOKEN_KEYS } from './totals.js';
import { MAX_DATE_MS, streamHasFinishChunk, usageFromEvent } from './usage.js';

const SESSION_FILE_VERSION = 1;
const SAVE_DEBOUNCE_MS = 400;
const BACKFILL_CONCURRENCY = 3;
const MAX_TITLE_LENGTH = 500;
const MAX_WORKSPACE_LENGTH = 4096;
const MAX_ORIGIN_LENGTH = 64;
const MAX_SIGNATURE_LENGTH = 200;
const MAX_ERROR_MESSAGE_LENGTH = 300;
const MAX_REPORTED_ERRORS = 20;

const ENTRY_KEYS = Object.freeze([
  'id', 'sessionId', 'at', 'provider', 'model', 'tokens', 'turn', 'step', 'seq', 'attempt',
]);
const SESSION_KEYS = Object.freeze([
  'id', 'createdAt', 'cwd', 'origin', 'parentSession', 'title', 'titleUpdatedAt',
]);
const FILE_KEYS = Object.freeze([
  'version', 'session', 'processedSeq', 'projection', 'openEntryId', 'nextAttempt',
  'entries', 'sourceSignature', 'updatedAt',
]);
const TOKEN_KEY_SET = new Set(TOKEN_KEYS);

function isCount(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function asBoundedString(value, maxLength) {
  return typeof value === 'string' && value.length > 0 ? value.slice(0, maxLength) : null;
}

function errorMessage(error) {
  const text = error instanceof Error ? error.message : String(error);
  return text.slice(0, MAX_ERROR_MESSAGE_LENGTH);
}

function assertKeys(value, expected, subject) {
  for (const key of Object.keys(value)) {
    if (!expected.includes(key)) {
      throw new Error(`deepseek-pulse: ${subject} has an unexpected field ${JSON.stringify(key)}`);
    }
  }
  for (const key of expected) {
    if (!Object.hasOwn(value, key)) {
      throw new Error(`deepseek-pulse: ${subject} is missing field ${JSON.stringify(key)}`);
    }
  }
}

/** Resolve the Harness home, matching DSH_HOME when the Host provides it. */
export function resolveDshHome(env = process.env) {
  const configured = env?.DSH_HOME;
  if (typeof configured === 'string' && configured.trim().length > 0) {
    return path.resolve(configured.trim());
  }
  return path.join(os.homedir(), '.dsh');
}

/** Directory owned by DeepSeek Pulse below the Harness home. */
export function resolvePulseDataDir(env = process.env) {
  return path.join(resolveDshHome(env), 'deepseek-pulse');
}

function sessionFileName(sessionId) {
  return `${createHash('sha256').update(sessionId).digest('hex')}.json`;
}

/** Normalize the header fields the ledger needs. Invalid headers yield null. */
export function normalizeSessionHeader(header) {
  if (!isPlainRecord(header)) return null;
  if (typeof header.id !== 'string' || header.id.length === 0 || header.id.length > 200) return null;
  if (typeof header.createdAt !== 'number' || !Number.isSafeInteger(header.createdAt) || header.createdAt < 0) return null;
  const cwd = typeof header.cwd === 'string' ? header.cwd.slice(0, MAX_WORKSPACE_LENGTH) : null;
  const origin = typeof header.origin === 'string' ? header.origin.slice(0, MAX_ORIGIN_LENGTH) : null;
  const parentSession = typeof header.parentSession === 'string'
    && header.parentSession.length > 0 && header.parentSession.length <= 200
    ? header.parentSession
    : null;
  return { id: header.id, createdAt: header.createdAt, cwd, origin, parentSession };
}

function sessionMetaFromHeader(header) {
  return { ...header, title: null, titleUpdatedAt: null };
}

function cloneTokens(tokens) {
  return {
    uncachedInputTokens: tokens.uncachedInputTokens,
    cacheReadTokens: tokens.cacheReadTokens,
    cacheWriteTokens: tokens.cacheWriteTokens,
    outputTokens: tokens.outputTokens,
  };
}

function normalizeTokens(value) {
  if (!isPlainRecord(value)) throw new Error('deepseek-pulse: tokens must be a plain object');
  const keys = Object.keys(value);
  if (keys.length !== TOKEN_KEYS.length || keys.some((key) => !TOKEN_KEY_SET.has(key))) {
    throw new Error('deepseek-pulse: tokens must contain exactly the four token counters');
  }
  for (const key of TOKEN_KEYS) {
    if (!isCount(value[key])) throw new Error(`deepseek-pulse: tokens.${key} must be a non-negative safe integer`);
  }
  return cloneTokens(value);
}

function normalizeStoredEntry(value, sessionId) {
  if (!isPlainRecord(value)) throw new Error('deepseek-pulse: ledger entry must be a plain object');
  assertKeys(value, ENTRY_KEYS, 'ledger entry');
  if (typeof value.id !== 'string' || value.id.length === 0 || value.id.length > 400) {
    throw new Error('deepseek-pulse: ledger entry id is invalid');
  }
  if (value.sessionId !== sessionId) throw new Error('deepseek-pulse: ledger entry belongs to another session');
  if (!isCount(value.at) || value.at > MAX_DATE_MS) {
    throw new Error('deepseek-pulse: ledger entry timestamp is outside the supported range');
  }
  if (!isCount(value.turn) || !isCount(value.step) || !isCount(value.seq) || !isCount(value.attempt)) {
    throw new Error('deepseek-pulse: ledger entry counts must be non-negative safe integers');
  }
  if (value.provider !== null && (typeof value.provider !== 'string' || value.provider.length === 0 || value.provider.length > 200)) {
    throw new Error('deepseek-pulse: ledger entry provider is invalid');
  }
  if (value.model !== null && (typeof value.model !== 'string' || value.model.length === 0 || value.model.length > 200)) {
    throw new Error('deepseek-pulse: ledger entry model is invalid');
  }
  return {
    id: value.id,
    sessionId: value.sessionId,
    at: value.at,
    provider: value.provider,
    model: value.model,
    tokens: normalizeTokens(value.tokens),
    turn: value.turn,
    step: value.step,
    seq: value.seq,
    attempt: value.attempt,
  };
}

function normalizeStoredSession(value) {
  if (!isPlainRecord(value)) throw new Error('deepseek-pulse: session record must be a plain object');
  if (value.version !== SESSION_FILE_VERSION) throw new Error('deepseek-pulse: unsupported session ledger version');
  assertKeys(value, FILE_KEYS, 'session record');
  if (!isPlainRecord(value.session)) throw new Error('deepseek-pulse: session metadata must be a plain object');
  assertKeys(value.session, SESSION_KEYS, 'session metadata');
  const header = normalizeSessionHeader(value.session);
  if (header === null) throw new Error('deepseek-pulse: session header is invalid');
  const title = value.session.title === null
    ? null
    : (typeof value.session.title === 'string' && value.session.title.length <= MAX_TITLE_LENGTH ? value.session.title : undefined);
  if (title === undefined) throw new Error('deepseek-pulse: session title is invalid');
  const titleUpdatedAt = value.session.titleUpdatedAt === null
    ? null
    : (isCount(value.session.titleUpdatedAt) ? value.session.titleUpdatedAt : undefined);
  if (titleUpdatedAt === undefined) throw new Error('deepseek-pulse: session title timestamp is invalid');
  if (!Number.isSafeInteger(value.processedSeq) || value.processedSeq < -1) {
    throw new Error('deepseek-pulse: processedSeq is invalid');
  }
  const projection = deepSeekPulseStateSchema.parse(value.projection);
  if (!isCount(projection.inheritedEventCount)) throw new Error('deepseek-pulse: inheritedEventCount is invalid');
  if (value.processedSeq < projection.inheritedEventCount - 1) {
    throw new Error('deepseek-pulse: processedSeq is behind the inherited prefix');
  }
  if (value.openEntryId !== null && (typeof value.openEntryId !== 'string' || value.openEntryId.length === 0)) {
    throw new Error('deepseek-pulse: openEntryId is invalid');
  }
  if (!isCount(value.nextAttempt)) throw new Error('deepseek-pulse: nextAttempt is invalid');
  if (value.sourceSignature !== null && (typeof value.sourceSignature !== 'string' || value.sourceSignature.length > MAX_SIGNATURE_LENGTH)) {
    throw new Error('deepseek-pulse: sourceSignature is invalid');
  }
  if (!isCount(value.updatedAt)) throw new Error('deepseek-pulse: updatedAt is invalid');
  if (!Array.isArray(value.entries)) throw new Error('deepseek-pulse: entries must be an array');
  const entries = value.entries.map((entry) => normalizeStoredEntry(entry, header.id));
  const ids = new Set();
  for (const entry of entries) {
    if (ids.has(entry.id)) throw new Error('deepseek-pulse: ledger entry ids are not unique');
    ids.add(entry.id);
    if (entry.attempt >= value.nextAttempt) throw new Error('deepseek-pulse: entry attempt exceeds nextAttempt');
    if (entry.seq > value.processedSeq) throw new Error('deepseek-pulse: entry lies beyond processedSeq');
  }
  if (value.openEntryId !== null) {
    const last = entries[entries.length - 1];
    if (last === undefined || last.id !== value.openEntryId) {
      throw new Error('deepseek-pulse: openEntryId does not name the latest entry');
    }
  }
  return {
    session: { ...header, title, titleUpdatedAt },
    processedSeq: value.processedSeq,
    projection,
    openEntryId: value.openEntryId,
    nextAttempt: value.nextAttempt,
    entries,
    sourceSignature: value.sourceSignature,
    updatedAt: value.updatedAt,
  };
}

/** Parse and validate one persisted session ledger file. */
export function parseSessionFile(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('deepseek-pulse: session ledger file is not valid JSON');
  }
  return normalizeStoredSession(parsed);
}

/** Serialize one in-memory session state for disk. */
export function serializeSessionState(state, updatedAt = state.updatedAt) {
  return `${JSON.stringify({
    version: SESSION_FILE_VERSION,
    session: state.session,
    processedSeq: state.processedSeq,
    projection: state.projection,
    openEntryId: state.openEntryId,
    nextAttempt: state.nextAttempt,
    entries: state.entries,
    sourceSignature: state.sourceSignature ?? null,
    updatedAt,
  })}\n`;
}

function createLedgerState(header, inheritedEventCount) {
  return {
    session: sessionMetaFromHeader(header),
    processedSeq: -1,
    projection: initialDeepSeekPulseState(inheritedEventCount),
    openEntryId: null,
    nextAttempt: 0,
    entries: [],
    sourceSignature: null,
    updatedAt: 0,
  };
}

function entryFromProjection(state, event, attempt, slot = state.projection.last) {
  const route = state.projection.route;
  return {
    id: `${state.session.id}:${attempt}`,
    sessionId: state.session.id,
    at: event.time,
    provider: route?.provider ?? null,
    model: route?.model ?? null,
    tokens: cloneTokens(slot.contribution.tokens),
    turn: slot.turn,
    step: slot.step,
    seq: event.seq,
    attempt,
  };
}

function updateStoredEntry(entry, state, event, slot = state.projection.last) {
  const route = state.projection.route;
  entry.at = event.time;
  entry.provider = route?.provider ?? null;
  entry.model = route?.model ?? null;
  entry.tokens = cloneTokens(slot.contribution.tokens);
  entry.turn = slot.turn;
  entry.step = slot.step;
  entry.seq = event.seq;
}

/**
 * Fold one durable Session event into an in-memory ledger state.
 *
 * Usage samples follow the Pulse projection exactly: a newer sample replaces
 * the open entry for the same (turn, step), `llm/retry-started` closes that
 * slot and the next sample creates a new attempt. Fork-inherited events can
 * contribute a display title but never usage.
 *
 * @returns whether persisted facts (title or entries) changed.
 */
export function applyLedgerEvent(state, event) {
  if (!isPlainRecord(event) || !Number.isSafeInteger(event.seq) || event.seq < 0) return false;
  if (event.seq <= state.processedSeq) return false;
  let changed = false;

  if (event.type === 'session/title' && typeof event.data?.title === 'string') {
    const title = event.data.title.trim().slice(0, MAX_TITLE_LENGTH);
    if (title.length > 0 && state.session.title !== title) {
      state.session.title = title;
      state.session.titleUpdatedAt = Number.isFinite(event.time) ? event.time : null;
      changed = true;
    }
  }

  const inherited = state.projection.inheritedEventCount;
  if (event.seq < inherited) {
    state.processedSeq = event.seq;
    return changed;
  }

  const before = state.projection;
  const after = applyDeepSeekPulseEvent(before, event);
  if (after !== before) {
    state.projection = after;
    const beforeLast = before.last;
    const afterLast = after.last;
    const finishedTokens = afterLast === null
      && event.type === 'assistant/attempt'
      && streamHasFinishChunk(event.data?.stream)
      ? usageFromEvent(event)
      : null;
    if (finishedTokens !== null) {
      // A finished assistant/attempt closes the replacement slot, but its own
      // usage still belongs in the entries: replace the open entry for the same
      // (turn, step), or append a new one when the slot was empty.
      const slot = {
        turn: event.data.turn,
        step: event.data.step,
        contribution: { tokens: cloneTokens(finishedTokens) },
      };
      const sameSlot = beforeLast !== null && beforeLast.turn === slot.turn && beforeLast.step === slot.step;
      const lastEntry = state.entries[state.entries.length - 1];
      if (sameSlot && state.openEntryId !== null && lastEntry !== undefined && lastEntry.id === state.openEntryId) {
        updateStoredEntry(lastEntry, state, event, slot);
      } else {
        const attempt = state.nextAttempt;
        state.nextAttempt += 1;
        state.entries.push(entryFromProjection(state, event, attempt, slot));
      }
      state.openEntryId = null;
      changed = true;
    } else if (afterLast === null) {
      if (state.openEntryId !== null) {
        state.openEntryId = null;
        changed = true;
      }
    } else if (afterLast !== beforeLast) {
      const sameSlot = beforeLast !== null
        && beforeLast.turn === afterLast.turn && beforeLast.step === afterLast.step;
      const lastEntry = state.entries[state.entries.length - 1];
      if (sameSlot && state.openEntryId !== null && lastEntry !== undefined && lastEntry.id === state.openEntryId) {
        updateStoredEntry(lastEntry, state, event);
      } else {
        const attempt = state.nextAttempt;
        state.nextAttempt += 1;
        const entry = entryFromProjection(state, event, attempt);
        state.entries.push(entry);
        state.openEntryId = entry.id;
      }
      changed = true;
    }
  }
  state.processedSeq = event.seq;
  return changed;
}

/** Replay a complete raw Session log from scratch. */
export function foldSessionEvents(header, inheritedEventCount, events) {
  if (!Number.isSafeInteger(inheritedEventCount) || inheritedEventCount < 0) {
    throw new Error('deepseek-pulse: inheritedEventCount must be a non-negative integer');
  }
  const normalized = normalizeSessionHeader(header);
  if (normalized === null) throw new Error('deepseek-pulse: cannot fold a session with an invalid header');
  const state = createLedgerState(normalized, inheritedEventCount);
  for (const event of events) applyLedgerEvent(state, event);
  state.processedSeq = Math.max(state.processedSeq, inheritedEventCount - 1);
  return state;
}

/**
 * Build `sessionId -> "mtime:size"` for DSH's session log files. The scan is a
 * best-effort optimization: when the storage layout is unknown, omitted
 * sessions are still synced normally on first sight.
 */
export async function scanSessionLogSignatures(homeDir, sessionIds) {
  const signatures = new Map();
  const root = path.join(homeDir, 'sessions');
  const wanted = new Set(sessionIds);
  let workspaces;
  try {
    workspaces = await readdir(root, { withFileTypes: true });
  } catch {
    return signatures;
  }
  for (const workspace of workspaces) {
    if (!workspace.isDirectory()) continue;
    const workspaceDir = path.join(root, workspace.name);
    let children;
    try {
      children = await readdir(workspaceDir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const child of children) {
      if (!child.isDirectory() || !wanted.has(child.name)) continue;
      const sessionDir = path.join(workspaceDir, child.name);
      let files;
      try {
        files = await readdir(sessionDir, { withFileTypes: true });
      } catch {
        continue;
      }
      let best = null;
      for (const file of files) {
        if (!file.isFile() || !file.name.startsWith('session.')) continue;
        try {
          const info = await stat(path.join(sessionDir, file.name));
          if (!info.isFile()) continue;
          if (best === null || info.mtimeMs > best.mtimeMs) {
            best = { mtimeMs: info.mtimeMs, size: info.size };
          }
        } catch {
          // A file disappearing during the scan simply contributes no signature.
        }
      }
      if (best !== null) signatures.set(child.name, `${best.mtimeMs}:${best.size}`);
    }
  }
  return signatures;
}

/** Persistent, incrementally updated usage ledger. */
export class PulseLedger {
  constructor({ dataDir = resolvePulseDataDir(), homeDir = resolveDshHome(), now = () => Date.now() } = {}) {
    this.dataDir = dataDir;
    this.homeDir = homeDir;
    this.sessionsDir = path.join(dataDir, 'sessions');
    this.budgetsFile = path.join(dataDir, 'budgets.json');
    this.reportsDir = path.join(dataDir, 'reports');
    this.now = now;
    this.sessions = new Map();
    this.headers = new Map();
    this.budgets = [];
    this.budgetErrors = [];
    this.loadErrors = [];
    this.signatures = new Map();
    this.query = null;
    this.backfill = {
      attached: false,
      running: false,
      done: 0,
      total: 0,
      errorCount: 0,
      errors: [],
      startedAt: null,
      finishedAt: null,
    };
    this.locks = new Map();
    this.writeChains = new Map();
    this.pendingSaves = new Set();
    this.saveTimer = null;
    this.backfillTimer = null;
    this.backfillPromise = null;
    this.budgetChain = Promise.resolve();
    this.disposed = false;
    this.initialized = false;
    this.disposePromise = null;
  }

  /** Load all persisted session files and budgets. Idempotent. */
  async init() {
    if (this.initialized) return;
    this.initialized = true;
    await mkdir(this.sessionsDir, { recursive: true });
    let files = [];
    try {
      files = await readdir(this.sessionsDir, { withFileTypes: true });
    } catch (error) {
      this.#noteLoadError('sessions directory', error);
    }
    for (const file of files) {
      if (!file.isFile() || !file.name.endsWith('.json')) continue;
      try {
        const text = await readFile(path.join(this.sessionsDir, file.name), 'utf8');
        const state = parseSessionFile(text);
        const existing = this.sessions.get(state.session.id);
        if (existing === undefined || state.updatedAt > existing.updatedAt) {
          this.sessions.set(state.session.id, state);
        }
      } catch (error) {
        this.#noteLoadError(file.name, error);
      }
    }
    await this.#loadBudgets();
  }

  #noteLoadError(label, error) {
    if (this.loadErrors.length < MAX_REPORTED_ERRORS) {
      this.loadErrors.push(`${label}: ${errorMessage(error)}`);
    }
  }

  async #loadBudgets() {
    try {
      const text = await readFile(this.budgetsFile, 'utf8');
      const parsed = parseBudgetsFile(text);
      this.budgets = parsed.budgets;
      this.budgetErrors = parsed.errors;
    } catch (error) {
      if (error !== null && typeof error === 'object' && error.code === 'ENOENT') {
        this.budgets = [];
        this.budgetErrors = [];
        return;
      }
      this.budgets = [];
      this.budgetErrors = [`budget file could not be read: ${errorMessage(error)}`];
    }
  }

  #recordBackfillError(sessionId, error) {
    this.backfill.errorCount += 1;
    if (this.backfill.errors.length < MAX_REPORTED_ERRORS) {
      this.backfill.errors.push({ sessionId: sessionId ?? null, message: errorMessage(error) });
    }
  }

  backfillSnapshot() {
    return {
      attached: this.backfill.attached,
      running: this.backfill.running,
      done: this.backfill.done,
      total: this.backfill.total,
      errorCount: this.backfill.errorCount,
      errors: this.backfill.errors.map((entry) => ({ ...entry })),
      startedAt: this.backfill.startedAt,
      finishedAt: this.backfill.finishedAt,
    };
  }

  /** Give the ledger read access to the Session corpus and kick off history backfill. */
  attachQuery(query) {
    if (query === null || query === undefined || this.disposed) return;
    this.query = query;
    this.backfill.attached = true;
    if (this.backfillTimer !== null || this.backfillPromise !== null || this.backfill.running) return;
    this.backfillTimer = setTimeout(() => {
      this.backfillTimer = null;
      if (this.disposed || this.query === null) return;
      this.backfill.running = true;
      this.backfill.done = 0;
      this.backfill.total = 0;
      this.backfill.errorCount = 0;
      this.backfill.errors = [];
      this.backfill.startedAt = this.now();
      this.backfill.finishedAt = null;
      this.backfillPromise = this.#runBackfill()
        .catch((error) => this.#recordBackfillError(null, error))
        .finally(() => {
          this.backfill.running = false;
          this.backfill.finishedAt = this.now();
          this.backfillPromise = null;
        });
    }, 50);
  }

  async #runBackfill() {
    if (this.query === null) return;
    let records;
    try {
      records = await this.query.listSessions();
    } catch (error) {
      this.#recordBackfillError(null, error);
      return;
    }
    const candidates = [];
    for (const record of Array.isArray(records) ? records : []) {
      const header = normalizeSessionHeader(record?.header);
      if (header === null) continue;
      this.headers.set(header.id, header);
      candidates.push(header);
    }
    this.backfill.total = candidates.length;
    let signatures;
    try {
      signatures = await scanSessionLogSignatures(this.homeDir, candidates.map((header) => header.id));
    } catch {
      signatures = new Map();
    }

    let cursor = 0;
    let sinceYield = 0;
    const worker = async () => {
      for (;;) {
        if (this.disposed) return;
        const index = cursor;
        cursor += 1;
        if (index >= candidates.length) return;
        const header = candidates[index];
        const signature = signatures.get(header.id) ?? null;
        const existing = this.sessions.get(header.id);
        let needsSync = false;
        if (existing === undefined) needsSync = true;
        else if (signature !== null) needsSync = existing.sourceSignature !== signature;
        try {
          if (needsSync) {
            await this.#enqueue(header.id, () => this.#syncSessionLocked(header.id, header, signature));
          }
        } catch (error) {
          this.#recordBackfillError(header.id, error);
        } finally {
          this.backfill.done += 1;
          sinceYield += 1;
          if (sinceYield >= 8) {
            sinceYield = 0;
            await new Promise((resolve) => setTimeout(resolve, 0));
          }
        }
      }
    };
    await Promise.all(Array.from({ length: BACKFILL_CONCURRENCY }, () => worker()));
  }

  #enqueue(sessionId, task) {
    const previous = this.locks.get(sessionId) ?? Promise.resolve();
    const run = previous.then(task, task);
    const guard = run.then(() => undefined, () => undefined);
    this.locks.set(sessionId, guard);
    guard.finally(() => {
      if (this.locks.get(sessionId) === guard) this.locks.delete(sessionId);
    });
    return run;
  }

  async #syncSessionLocked(sessionId, header, signature) {
    if (this.query === null) throw new Error('deepseek-pulse: session query is unavailable');
    const snapshot = await this.query.readSession(sessionId);
    const snapshotHeader = normalizeSessionHeader(snapshot?.session) ?? header;
    if (snapshotHeader === null || snapshotHeader.id !== sessionId) {
      throw new Error('deepseek-pulse: session log returned an inconsistent header');
    }
    const inherited = Number.isSafeInteger(snapshot?.inheritedEventCount) && snapshot.inheritedEventCount >= 0
      ? snapshot.inheritedEventCount
      : 0;
    const events = Array.isArray(snapshot?.events) ? snapshot.events : [];
    const state = foldSessionEvents(snapshotHeader, inherited, events);
    state.sourceSignature = signature ?? null;
    state.updatedAt = this.now();
    this.sessions.set(sessionId, state);
    this.headers.set(sessionId, snapshotHeader);
    if (state.sourceSignature !== null) this.signatures.set(sessionId, state.sourceSignature);
    await this.#persistSession(state);
    return state;
  }

  /** Record a new live Session header without waiting for its log to grow. */
  onSessionCreated(session) {
    const header = normalizeSessionHeader(session?.header);
    if (header !== null) this.headers.set(header.id, header);
  }

  /**
   * Follow durable Session events. Contiguous events are folded in constant
   * time; a gap, first sight or changed inherited prefix triggers one full log
   * replay through the Session query service. Work per Session stays serialized.
   */
  onSessionEvent(session, event) {
    const header = normalizeSessionHeader(session?.header);
    if (header !== null) this.headers.set(header.id, header);
    if (this.disposed || this.query === null) return;
    const sessionId = typeof session?.id === 'string' ? session.id : header?.id;
    if (typeof sessionId !== 'string' || !isPlainRecord(event)) return;
    const inheritedEventCount = Number.isSafeInteger(session.inheritedEventCount)
      ? session.inheritedEventCount
      : 0;
    void this.#enqueue(sessionId, async () => {
      if (this.disposed) return;
      const state = this.sessions.get(sessionId);
      if (state !== undefined && event.seq <= state.processedSeq) return;
      if (state !== undefined
        && event.seq >= inheritedEventCount
        && event.seq === state.processedSeq + 1
        && state.projection.inheritedEventCount === inheritedEventCount) {
        applyLedgerEvent(state, event);
        // Even an event that changes no billable fact advances the cursor.
        state.sourceSignature = null;
        this.#scheduleSave(sessionId);
        return;
      }
      if (state !== undefined && event.seq < inheritedEventCount) return;
      await this.#syncSessionLocked(sessionId, header, null);
    }).catch((error) => this.#recordBackfillError(sessionId, error));
  }

  #scheduleSave(sessionId) {
    if (this.disposed) return;
    this.pendingSaves.add(sessionId);
    if (this.saveTimer !== null) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.#flushPendingSaves();
    }, SAVE_DEBOUNCE_MS);
  }

  async #flushPendingSaves() {
    if (this.pendingSaves.size === 0) return;
    const ids = [...this.pendingSaves];
    this.pendingSaves.clear();
    await Promise.all(ids.map(async (sessionId) => {
      const state = this.sessions.get(sessionId);
      if (state === undefined) return;
      try {
        await this.#persistSession(state);
      } catch (error) {
        this.#recordBackfillError(sessionId, error);
      }
    }));
  }

  #writeSerialized(sessionId, write) {
    const previous = this.writeChains.get(sessionId) ?? Promise.resolve();
    const run = previous.then(write, write);
    const guard = run.then(() => undefined, () => undefined);
    this.writeChains.set(sessionId, guard);
    guard.finally(() => {
      if (this.writeChains.get(sessionId) === guard) this.writeChains.delete(sessionId);
    });
    return run;
  }

  async #persistSession(state) {
    const updatedAt = this.now();
    state.updatedAt = updatedAt;
    const text = serializeSessionState(state, updatedAt);
    const target = path.join(this.sessionsDir, sessionFileName(state.session.id));
    await this.#writeSerialized(state.session.id, () => writeFileAtomic(target, text));
  }

  /** Flush pending writes and wait for in-flight work before unload. */
  dispose() {
    if (this.disposePromise !== null) return this.disposePromise;
    this.disposed = true;
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (this.backfillTimer !== null) {
      clearTimeout(this.backfillTimer);
      this.backfillTimer = null;
    }
    this.disposePromise = (async () => {
      if (this.backfillPromise !== null) await this.backfillPromise.catch(() => {});
      await this.#flushPendingSaves().catch(() => {});
      await Promise.allSettled([...this.writeChains.values()]);
      await Promise.allSettled([...this.locks.values()]);
      await Promise.allSettled([...this.writeChains.values()]);
    })();
    return this.disposePromise;
  }

  #budgetOperation(operation) {
    const run = this.budgetChain.then(operation, operation);
    this.budgetChain = run.then(() => undefined, () => undefined);
    return run;
  }

  async #saveBudgets() {
    await writeFileAtomic(this.budgetsFile, serializeBudgetsFile(this.budgets));
  }

  /** Create or update one budget. */
  upsertBudget(request) {
    const checked = validateBudgetRequest(request);
    return this.#budgetOperation(async () => {
      const previous = this.budgets;
      const next = previous.map((budget) => ({ ...budget }));
      const now = this.now();
      let result;
      if (checked.id !== undefined) {
        const index = next.findIndex((budget) => budget.id === checked.id);
        if (index < 0) throw new Error(`deepseek-pulse: budget "${checked.id}" was not found`);
        result = { ...next[index], name: checked.name, limitNanoUsd: checked.limitNanoUsd, period: checked.period, updatedAt: now };
        next[index] = result;
      } else {
        if (next.length >= PULSE_MAX_BUDGETS) {
          throw new Error(`deepseek-pulse: at most ${PULSE_MAX_BUDGETS} budgets are supported`);
        }
        result = {
          id: `b-${randomUUID()}`,
          name: checked.name,
          limitNanoUsd: checked.limitNanoUsd,
          period: checked.period,
          createdAt: now,
          updatedAt: now,
        };
        next.push(result);
      }
      this.budgets = next;
      try {
        await this.#saveBudgets();
      } catch (error) {
        this.budgets = previous;
        throw error;
      }
      return { ...result };
    });
  }

  /** Remove one budget by id. */
  removeBudget(request) {
    const checked = validateRemoveBudgetRequest(request);
    return this.#budgetOperation(async () => {
      const previous = this.budgets;
      const next = previous.filter((budget) => budget.id !== checked.id);
      if (next.length === previous.length) {
        throw new Error(`deepseek-pulse: budget "${checked.id}" was not found`);
      }
      this.budgets = next;
      try {
        await this.#saveBudgets();
      } catch (error) {
        this.budgets = previous;
        throw error;
      }
      return { removed: checked.id };
    });
  }

  /**
   * A synchronous, frozen-enough snapshot for analytics and reports.
   * No await happens between adding entries, so live updates cannot interleave.
   */
  snapshot() {
    const entries = [];
    const sessionMeta = [];
    for (const state of this.sessions.values()) {
      sessionMeta.push({ ...state.session });
      for (const entry of state.entries) {
        entries.push({ ...entry, tokens: cloneTokens(entry.tokens) });
      }
    }
    const headers = [...this.headers.values()].map((header) => ({ ...header }));
    for (const state of this.sessions.values()) {
      if (!this.headers.has(state.session.id)) {
        headers.push({
          id: state.session.id,
          createdAt: state.session.createdAt,
          cwd: state.session.cwd,
          origin: state.session.origin,
          parentSession: state.session.parentSession,
        });
      }
    }
    return {
      serviceKey: PULSE_REMOTE_SERVICE_KEY,
      generatedAt: this.now(),
      entries,
      sessionMeta: sessionMeta.map((meta) => ({ ...meta })),
      headers,
      budgets: this.budgets.map((budget) => ({ ...budget })),
      budgetErrors: [...this.budgetErrors],
      loadErrors: [...this.loadErrors],
      backfill: this.backfillSnapshot(),
    };
  }
}
