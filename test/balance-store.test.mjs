import assert from 'node:assert/strict';
import test from 'node:test';

import { createBalanceStore } from '../src/client/balanceStore.js';

test('store shares one balance request across subscribers and publishes the ready snapshot', async () => {
  let calls = 0;
  let resolveLoad;
  const store = createBalanceStore(() => {
    calls += 1;
    return new Promise((resolve) => { resolveLoad = resolve; });
  });
  const statuses = [];
  const unsubscribeA = store.subscribe(() => statuses.push(store.getSnapshot().status));
  const unsubscribeB = store.subscribe(() => statuses.push(store.getSnapshot().status));
  assert.equal(calls, 1);
  assert.equal(store.getSnapshot().status, 'loading');

  const concurrent = store.refresh();
  assert.equal(calls, 1);
  resolveLoad({
    status: 'ready',
    value: [{ currency: 'USD', balance: '3.50' }],
    bonusWallets: [],
  });
  await concurrent;
  assert.equal(store.getSnapshot().status, 'ready');
  assert.deepEqual(store.getSnapshot().recharge, [{ currency: 'USD', balance: '3.50' }]);
  assert.equal(statuses.at(-1), 'ready');

  unsubscribeA();
  unsubscribeB();
  store.dispose();
});

test('disposal after unmount discards a late response and ignores later requests', async () => {
  let resolveLoad;
  let calls = 0;
  const store = createBalanceStore(() => {
    calls += 1;
    return new Promise((resolve) => { resolveLoad = resolve; });
  });
  const unsubscribe = store.subscribe(() => {});
  const pending = store.refresh();
  store.dispose();
  resolveLoad({
    status: 'ready',
    value: [{ currency: 'USD', balance: '9.99' }],
    bonusWallets: [],
  });
  await pending;
  assert.equal(store.getSnapshot().status, 'loading');
  unsubscribe();
  await store.refresh();
  assert.equal(calls, 1);
});

test('signed-out and failed responses keep explicit states', async () => {
  const unavailable = createBalanceStore(async () => null);
  const unsubscribeU = unavailable.subscribe(() => {});
  await unavailable.refresh();
  assert.equal(unavailable.getSnapshot().status, 'unavailable');
  assert.equal(unavailable.getSnapshot().recharge, null);
  unsubscribeU();
  unavailable.dispose();

  const failed = createBalanceStore(async () => { throw new Error('network'); });
  const unsubscribeF = failed.subscribe(() => {});
  await failed.refresh();
  assert.equal(failed.getSnapshot().status, 'failed');
  unsubscribeF();
  failed.dispose();
});
