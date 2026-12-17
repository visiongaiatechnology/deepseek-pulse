/** React binding for the shared, throttled account-balance store. */

import { useEffect, useRef, useSyncExternalStore } from 'react';

export function useDeepSeekBalance(store, calls) {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const firstCallsRun = useRef(true);

  useEffect(() => {
    if (firstCallsRun.current) {
      firstCallsRun.current = false;
      return;
    }
    store.refreshIfDue();
  }, [calls, store]);

  return { ...state, refresh: store.refresh };
}
