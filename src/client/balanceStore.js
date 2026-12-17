/**
 * One shared, non-persisted account-balance store for the dock and panel.
 * Account balance is global, so both surfaces read the same snapshot and one
 * throttled request serves them. Platform access stays in the Host Remote.
 */

import { normalizeBalancePayload } from './balance.js';

const MIN_REFRESH_INTERVAL_MS = 15_000;

const INITIAL = Object.freeze({
  status: 'idle',
  recharge: null,
  bonusWallets: null,
  fetchedAt: null,
});

export function createBalanceStore(loadBalance) {
  let state = INITIAL;
  const listeners = new Set();
  let requestId = 0;
  let lastLoadStartedAt = 0;
  let timerRef = null;
  let activePromise = null;
  let disposed = false;

  function publish(next) {
    if (disposed) return;
    state = next;
    for (const listener of [...listeners]) listener();
  }

  function clearTimer() {
    if (timerRef !== null) {
      clearTimeout(timerRef);
      timerRef = null;
    }
  }

  async function runRefresh() {
    if (disposed) return;
    if (typeof loadBalance !== 'function') {
      publish({ ...INITIAL, status: 'unavailable' });
      return;
    }
    const id = ++requestId;
    publish(state.recharge === null && state.bonusWallets === null
      ? { ...state, status: 'loading' }
      : { ...state, status: 'refreshing' });

    let result;
    try {
      result = normalizeBalancePayload(await loadBalance());
    } catch {
      result = { status: 'failed', recharge: null, bonusWallets: null };
    }
    if (disposed || id !== requestId) return;

    if (result.status === 'ready') {
      publish({
        status: 'ready',
        recharge: result.recharge,
        bonusWallets: result.bonusWallets,
        fetchedAt: Date.now(),
      });
    } else if (result.status === 'unavailable') {
      publish({ ...INITIAL, status: 'unavailable' });
    } else {
      publish(state.recharge !== null || state.bonusWallets !== null
        ? { ...state, status: 'failed' }
        : { ...INITIAL, status: 'failed' });
    }
  }

  function refresh() {
    if (disposed) return Promise.resolve();
    clearTimer();
    lastLoadStartedAt = Date.now();
    if (activePromise === null) {
      activePromise = runRefresh().finally(() => {
        activePromise = null;
      });
    }
    return activePromise;
  }

  function refreshIfDue() {
    if (disposed || activePromise !== null || timerRef !== null) return;
    const elapsed = Date.now() - lastLoadStartedAt;
    if (lastLoadStartedAt === 0 || elapsed >= MIN_REFRESH_INTERVAL_MS) {
      void refresh();
      return;
    }
    timerRef = setTimeout(() => {
      timerRef = null;
      void refresh();
    }, MIN_REFRESH_INTERVAL_MS - elapsed);
  }

  function subscribe(listener) {
    if (disposed) return () => {};
    listeners.add(listener);
    if (listeners.size === 1) {
      if (state.status === 'idle') void refresh();
      else refreshIfDue();
    }
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) clearTimer();
    };
  }

  function dispose() {
    disposed = true;
    clearTimer();
    requestId += 1;
    listeners.clear();
  }

  return {
    getSnapshot: () => state,
    subscribe,
    refresh,
    refreshIfDue,
    dispose,
  };
}

export const BALANCE_MIN_REFRESH_INTERVAL_MS = MIN_REFRESH_INTERVAL_MS;
