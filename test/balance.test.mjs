import assert from 'node:assert/strict';
import test from 'node:test';

import {
  formatBalanceAmount,
  formatTotalBalance,
  formatWalletList,
  normalizeBalancePayload,
  parseBalanceScaled,
  positiveBonusWallets,
} from '../src/client/balance.js';

const clean = (value) => value.replace(/\u00a0|\u202f/g, ' ');

test('balance decimals parse exactly, including scientific-notation values from Platform', () => {
  assert.equal(parseBalanceScaled('0E-16'), 0n);
  assert.equal(parseBalanceScaled('5.0000000000000000'), 5_000_000_000_000n);
  assert.equal(parseBalanceScaled('0.009'), 9_000_000_000n);
  assert.equal(parseBalanceScaled('-1.239'), -1_239_000_000_000n);
  assert.equal(parseBalanceScaled('not-a-number'), null);
  assert.equal(parseBalanceScaled('1e999'), null);
  assert.equal(parseBalanceScaled('1'.repeat(65)), null);
});

test('balance formatting matches the host grammar without rounding cents up', () => {
  assert.equal(clean(formatBalanceAmount('12.349', 'USD', 'en-US')), '$12.34');
  assert.equal(clean(formatBalanceAmount('0.009', 'USD', 'en-US')), '<$0.01');
  assert.equal(clean(formatBalanceAmount('0E-16', 'USD', 'en-US')), '$0.00');
  assert.equal(clean(formatBalanceAmount('5.0000000000000000', 'USD', 'en-US')), '$5.00');
  assert.equal(clean(formatBalanceAmount('1.999', 'USD', 'de-DE')), '1,99 $');
  assert.equal(clean(formatBalanceAmount('12.3', 'CNY', 'de-DE')), '12,30 ¥');
  assert.equal(clean(formatBalanceAmount('-1.239', 'USD', 'en-US')), '-$1.23');
  assert.equal(formatBalanceAmount('1.00', 'EUR', 'en-US'), null);
  assert.equal(formatBalanceAmount('NaN', 'USD', 'en-US'), null);
});

test('wallet totals add exact scaled decimals before formatting', () => {
  const recharge = [
    { currency: 'USD', balance: '1.005' },
    { currency: 'USD', balance: '2.005' },
  ];
  const bonus = [{ currency: 'USD', balance: '0.009' }];
  assert.equal(clean(formatTotalBalance(recharge, bonus, 'en-US')), '$3.01');
  assert.equal(clean(formatWalletList(recharge, 'en-US')), '$1.00 · $2.00');
});

test('multi-currency totals retain both currencies in a stable order', () => {
  const recharge = [
    { currency: 'CNY', balance: '12.30' },
    { currency: 'USD', balance: '4.50' },
  ];
  assert.equal(clean(formatTotalBalance(recharge, [], 'en-US')), '$4.50 · ¥12.30');
});

test('only positive bonus wallets are displayed; zero bonus stays implicit', () => {
  const bonus = [
    { currency: 'USD', balance: '0E-16' },
    { currency: 'USD', balance: '0.50' },
  ];
  assert.deepEqual(positiveBonusWallets(bonus), [{ currency: 'USD', balance: '0.50' }]);
});

test('Remote payloads are validated before reaching the view', () => {
  const ready = normalizeBalancePayload({
    status: 'ready',
    value: [{ currency: 'USD', balance: '4.50' }],
    bonusWallets: [{ currency: 'USD', balance: '0.00' }],
  });
  assert.equal(ready.status, 'ready');
  assert.deepEqual(ready.recharge, [{ currency: 'USD', balance: '4.50' }]);
  assert.deepEqual(ready.bonusWallets, [{ currency: 'USD', balance: '0.00' }]);

  assert.equal(normalizeBalancePayload(null).status, 'unavailable');
  assert.equal(normalizeBalancePayload({ status: 'failed' }).status, 'failed');
  assert.equal(normalizeBalancePayload(undefined).status, 'failed');
  assert.equal(normalizeBalancePayload({
    status: 'ready',
    value: [{ currency: 'EUR', balance: '4.50' }],
    bonusWallets: [],
  }).status, 'failed');
  assert.equal(normalizeBalancePayload({
    status: 'ready',
    value: [{ currency: 'USD', balance: '1e999' }],
    bonusWallets: [],
  }).status, 'failed');
  assert.equal(normalizeBalancePayload({
    status: 'ready',
    value: new Array(17).fill({ currency: 'USD', balance: '1.00' }),
    bonusWallets: [],
  }).status, 'failed');
});
