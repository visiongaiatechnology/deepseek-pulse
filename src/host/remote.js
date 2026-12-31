/**
 * Host Remote service for the Pulse dashboard and CSV export.
 *
 * The service is a plain Cordis-provided object with the protocol's public
 * `typertRemote` binding and a source-mode method descriptor. DSH 0.4's
 * Gateway can therefore dispatch these methods to an installed third-party
 * bundle without modifying the Harness composition. The Client contribution
 * lives in `src/shared/pulse-remote.js` and validates the same contract.
 */

import {
  PULSE_REMOTE_NAMESPACE,
  PULSE_REMOTE_SERVICE_KEY,
  validateBudgetRequest,
  validateDashboardRequest,
  validateRemoveBudgetRequest,
} from '../shared/pulse-contract.js';
import { buildPulseSnapshot } from './analytics.js';
import { buildPulseCsv } from './csv.js';
import { createZoneClock } from './time.js';

const REMOTE_METHOD_MARKER = '@deepseek-ai/dsh-typert-protocol/remote-methods';
const REMOTE_METHODS = Object.freeze([
  Object.freeze({ method: 'dashboard', invocation: Object.freeze({ kind: 'direct' }) }),
  Object.freeze({ method: 'status', invocation: Object.freeze({ kind: 'direct' }) }),
  Object.freeze({ method: 'exportCsv', invocation: Object.freeze({ kind: 'direct' }) }),
  Object.freeze({ method: 'setBudget', invocation: Object.freeze({ kind: 'direct' }) }),
  Object.freeze({ method: 'removeBudget', invocation: Object.freeze({ kind: 'direct' }) }),
]);

export class PulseUsageService {
  constructor({ ledger, now = () => Date.now() }) {
    this.ledger = ledger;
    this.now = now;
    Object.defineProperty(this, 'typertRemote', {
      value: Object.freeze({
        service: this,
        serviceKey: PULSE_REMOTE_SERVICE_KEY,
        namespace: PULSE_REMOTE_NAMESPACE,
      }),
      enumerable: true,
      configurable: false,
      writable: false,
    });
  }

  /** Aggregated dashboard payload for the requested range and scope. */
  async dashboard(request) {
    const checked = validateDashboardRequest(request);
    const snapshot = this.ledger.snapshot();
    const { payload } = buildPulseSnapshot(snapshot, checked, this.now());
    return payload;
  }

  /** Small health/backfill summary. */
  async status() {
    const snapshot = this.ledger.snapshot();
    return {
      generatedAt: snapshot.generatedAt,
      sessions: snapshot.sessionMeta.length,
      entries: snapshot.entries.length,
      budgets: snapshot.budgets.length,
      backfill: snapshot.backfill,
      budgetErrors: snapshot.budgetErrors,
      loadErrors: snapshot.loadErrors,
    };
  }

  /** CSV export for the requested range and scope. */
  async exportCsv(request) {
    const checked = validateDashboardRequest(request);
    const snapshot = this.ledger.snapshot();
    const { payload, filtered } = buildPulseSnapshot(snapshot, checked, this.now());
    const clock = createZoneClock(payload.range.tz);
    const content = buildPulseCsv(filtered, clock);
    return {
      filename: pulseCsvFilename(payload, clock),
      mime: 'text/csv;charset=utf-8',
      content,
      rows: filtered.length,
      from: payload.range.from,
      to: payload.range.to,
      tz: payload.range.tz,
      scope: payload.scope.id,
      range: payload.range.id,
    };
  }

  /** Create or update a budget. */
  async setBudget(request) {
    const checked = validateBudgetRequest(request);
    const budget = await this.ledger.upsertBudget(checked);
    return { budget, budgets: this.ledger.snapshot().budgets };
  }

  /** Remove a budget by id. */
  async removeBudget(request) {
    const checked = validateRemoveBudgetRequest(request);
    const removed = await this.ledger.removeBudget(checked);
    return { removed: removed.removed, budgets: this.ledger.snapshot().budgets };
  }
}

Object.defineProperty(PulseUsageService.prototype, REMOTE_METHOD_MARKER, {
  value: Object.freeze({ version: 1, methods: REMOTE_METHODS }),
  configurable: true,
});

export function createPulseRemoteService({ ledger, now }) {
  return new PulseUsageService({ ledger, now });
}

/** Stable, filesystem-safe export name; never repeats a `session-` prefix or a hyphen. */
export function pulseCsvFilename(payload, clock) {
  const start = clock.dateKey(payload.range.from);
  const end = clock.dateKey(Math.max(payload.range.from, payload.range.to - 1));
  const scopeTag = payload.scope.id === 'session' ? 'session' : 'all';
  const compactId = payload.scope.id === 'session' && typeof payload.scope.rootSessionId === 'string'
    ? payload.scope.rootSessionId.replace(/^session-/, '').replace(/[^A-Za-z0-9]/g, '').slice(0, 8)
    : '';
  const idPart = compactId.length > 0 ? `-${compactId}` : '';
  return `deepseek-pulse-${scopeTag}${idPart}-${start}_${end}.csv`;
}

export { REMOTE_METHOD_MARKER, REMOTE_METHODS };
