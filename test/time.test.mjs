import assert from 'node:assert/strict';
import test from 'node:test';

import { createZoneClock } from '../src/host/time.js';

const utc = (iso) => Date.parse(iso);

test('UTC calendar helpers resolve days, weeks and months', () => {
  const clock = createZoneClock('UTC');
  assert.equal(clock.dateKey(utc('2026-12-31T23:59:59Z')), '2026-12-31');
  assert.equal(clock.localDateTime(utc('2026-12-31T23:59:59Z')), '2026-12-31 23:59:59');
  assert.equal(clock.dayStartMs(utc('2026-12-31T23:59:59Z')), utc('2026-12-31T00:00:00Z'));
  assert.equal(clock.addDays(utc('2026-12-31T12:00:00Z'), 1), utc('2027-01-01T00:00:00Z'));
  // 2026-12-31 is a Thursday; the ISO week starts on Monday the 28th.
  assert.equal(clock.weekStartMs(utc('2026-12-31T12:00:00Z')), utc('2026-12-28T00:00:00Z'));
  assert.equal(clock.monthStartMs(utc('2026-12-31T12:00:00Z')), utc('2026-12-01T00:00:00Z'));
  assert.equal(clock.nextMonthStartMs(utc('2026-12-31T12:00:00Z')), utc('2027-01-01T00:00:00Z'));
});

test('Europe/Berlin spring-forward and fall-back local days stay correct', () => {
  const clock = createZoneClock('Europe/Berlin');

  const springDay = utc('2026-03-29T12:00:00Z');
  const springStart = utc('2026-03-28T23:00:00Z');
  const springNext = utc('2026-03-29T22:00:00Z');
  assert.equal(clock.dayStartMs(springDay), springStart);
  assert.equal(clock.addDays(springStart, 1), springNext);
  assert.equal(clock.dateKey(utc('2026-03-29T01:30:00Z')), '2026-03-29');
  assert.equal(clock.localDateTime(utc('2026-03-29T01:30:00Z')), '2026-03-29 03:30:00');

  const autumnDay = utc('2026-10-25T12:00:00Z');
  const autumnStart = utc('2026-10-24T22:00:00Z');
  const autumnNext = utc('2026-10-25T23:00:00Z');
  assert.equal(clock.dayStartMs(autumnDay), autumnStart);
  assert.equal(clock.addDays(autumnStart, 1), autumnNext);
  // The repeated 02:00–03:00 wall-clock hour maps to two instants of the same local day.
  assert.equal(clock.dateKey(utc('2026-10-25T00:30:00Z')), '2026-10-25');
  assert.equal(clock.dateKey(utc('2026-10-25T01:30:00Z')), '2026-10-25');
  assert.equal(clock.localDateTime(utc('2026-10-25T01:30:00Z')), '2026-10-25 02:30:00');
});

test('a positive-offset zone advances to the next local date before UTC midnight', () => {
  const clock = createZoneClock('Asia/Shanghai');
  const instant = utc('2026-12-31T16:30:00Z');
  assert.equal(clock.dateKey(instant), '2027-01-01');
  assert.equal(clock.dayStartMs(instant), utc('2026-12-31T16:00:00Z'));
  assert.equal(clock.localDateTime(instant), '2027-01-01 00:30:00');
  assert.equal(clock.monthStartMs(instant), utc('2026-12-31T16:00:00Z'));
});

test('invalid time zones fail loudly', () => {
  assert.throws(() => createZoneClock('Not/AZone'), /invalid time zone/);
  assert.throws(() => createZoneClock(''), /invalid time zone/);
});
