/**
 * Client binding for the Pulse Remote namespace.
 *
 * The contribution is mounted through DSH's official `ctx.remote.$mount()`;
 * all reads and writes go through the authenticated Connection carrier. No
 * direct fetch, browser storage or polling transport is introduced here.
 */

import {
  PULSE_REMOTE_CONTRIBUTION,
  PULSE_REMOTE_NAMESPACE,
} from '../shared/pulse-remote.js';
import {
  validateBudgetRequest,
  validateDashboardRequest,
  validateRemoveBudgetRequest,
} from '../shared/pulse-contract.js';
import { isPulseTotals } from './subagentUsage.js';

const REMOTE_SERVICE_KEY = `remote:${PULSE_REMOTE_NAMESPACE}`;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function remoteFailureMessage(result) {
  const error = result !== null && typeof result === 'object' ? result.error : undefined;
  if (isRecord(error) && typeof error.message === 'string' && error.message.length > 0) return error.message;
  return 'The Pulse Remote call failed.';
}

function assertDashboardPayload(value) {
  if (!isRecord(value)
    || !isPulseTotals(value.totals)
    || !Array.isArray(value.buckets)
    || !Array.isArray(value.sessionGroups)
    || !Array.isArray(value.sessionRows)
    || !Array.isArray(value.routes)
    || !Array.isArray(value.workspaces)
    || !Array.isArray(value.budgets)
    || !isRecord(value.range)
    || !isRecord(value.scope)
    || !isRecord(value.coverage)) {
    throw new Error('The Pulse dashboard received an invalid payload.');
  }
  return value;
}

function assertCsvResult(value) {
  if (!isRecord(value) || typeof value.filename !== 'string' || typeof value.content !== 'string') {
    throw new Error('The Pulse CSV export received an invalid payload.');
  }
  return value;
}

function assertBudgets(value) {
  if (!isRecord(value) || !Array.isArray(value.budgets)) {
    throw new Error('The Pulse budget service returned an invalid payload.');
  }
  return value;
}

/**
 * Create the Client facade consumed by the dashboard. The facade is safe to
 * construct during plugin apply; mounting starts lazily and is shared by all
 * calls.
 */
export function createPulseRemoteClient(ctx) {
  let mountPromise = null;

  function namespace() {
    // `$mount()` creates a `remote:<namespace>` child Service for this fiber.
    // Read it through ctx.get(), which does not require an inject declaration
    // that could only be satisfied after the mount has happened. Reading
    // ctx.remote.<namespace> here would throw Cordis's "without inject" error.
    return typeof ctx.get === 'function' ? ctx.get(REMOTE_SERVICE_KEY) : undefined;
  }

  function mount() {
    if (mountPromise !== null) return mountPromise;
    if (namespace() !== undefined) {
      mountPromise = Promise.resolve();
      return mountPromise;
    }
    if (ctx.remote === undefined || typeof ctx.remote.$mount !== 'function') {
      mountPromise = Promise.reject(new Error('The DSH Remote service is not available in this page.'));
      return mountPromise;
    }
    mountPromise = Promise.resolve(ctx.remote.$mount(PULSE_REMOTE_CONTRIBUTION))
      .then(() => undefined);
    return mountPromise;
  }

  async function call(method, args) {
    await mount();
    const service = namespace();
    if (service === undefined || typeof service[method] !== 'function') {
      throw new Error(`The Pulse Remote method "${method}" is not available.`);
    }
    const result = await service[method](...args);
    if (!isRecord(result) || result.ok !== true) {
      const error = new Error(remoteFailureMessage(result));
      if (isRecord(result) && isRecord(result.error) && typeof result.error.code === 'string') {
        error.code = result.error.code;
      }
      throw error;
    }
    return result.value;
  }

  return {
    mount,
    async dashboard(request) {
      const checked = validateDashboardRequest(request);
      return assertDashboardPayload(await call('dashboard', [checked]));
    },
    async exportCsv(request) {
      const checked = validateDashboardRequest(request);
      return assertCsvResult(await call('exportCsv', [checked]));
    },
    async setBudget(request) {
      const checked = validateBudgetRequest(request);
      return assertBudgets(await call('setBudget', [checked]));
    },
    async removeBudget(request) {
      const checked = validateRemoveBudgetRequest(request);
      return assertBudgets(await call('removeBudget', [checked]));
    },
    async status() {
      const value = await call('status', []);
      if (!isRecord(value)) throw new Error('The Pulse status service returned an invalid payload.');
      return value;
    },
  };
}

export { PULSE_REMOTE_CONTRIBUTION };
