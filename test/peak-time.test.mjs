import assert from 'node:assert/strict';
import test from 'node:test';

import {
  getPeakSchedule,
  getPeakTimeline,
  isPeakAt,
  hasVerifiedCalendarAt,
} from '../src/shared/peak-time.js';
import { CHINESE_PUBLIC_HOLIDAYS } from '../src/shared/holiday-calendar.js';

const utc = (iso) => Date.parse(iso);

test('official windows are measured in Beijing time with a half-open end', () => {
  assert.equal(isPeakAt(utc('2026-12-17T00:59:59.999Z')), false);
  assert.equal(isPeakAt(utc('2026-12-17T01:00:00.000Z')), true); // 09:00 Beijing
  assert.equal(isPeakAt(utc('2026-12-17T03:59:59.999Z')), true);
  assert.equal(isPeakAt(utc('2026-12-17T04:00:00.000Z')), false); // 12:00 Beijing
  assert.equal(isPeakAt(utc('2026-12-17T05:59:59.999Z')), false);
  assert.equal(isPeakAt(utc('2026-12-17T06:00:00.000Z')), true); // 14:00 Beijing
  assert.equal(isPeakAt(utc('2026-12-17T09:59:59.999Z')), true);
  assert.equal(isPeakAt(utc('2026-12-17T10:00:00.000Z')), false); // 18:00 Beijing
});

test('weekends are off-peak even during the weekday windows', () => {
  assert.equal(isPeakAt(utc('2026-12-19T02:00:00Z')), false); // Saturday
  assert.equal(isPeakAt(utc('2026-12-20T07:00:00Z')), false); // Sunday
});

test('2026 Chinese public holidays are off-peak, including weekdays', () => {
  assert.equal(CHINESE_PUBLIC_HOLIDAYS.has('2026-05-01'), true);
  assert.equal(isPeakAt(utc('2026-05-01T02:00:00Z')), false); // Friday, Labour Day
  assert.equal(isPeakAt(utc('2026-10-07T07:00:00Z')), false); // Wednesday, National Day
  assert.equal(isPeakAt(utc('2026-02-23T02:00:00Z')), false); // Monday, Spring Festival
  assert.equal(isPeakAt(utc('2026-09-25T02:00:00Z')), false); // Friday, Mid-Autumn
});

test('2027 Chinese public holidays are off-peak, including weekdays', () => {
  assert.equal([...CHINESE_PUBLIC_HOLIDAYS].filter((day) => day.startsWith('2027-')).length, 29);
  for (const day of [
    '2027-01-01', // New Year's Day, Friday
    '2027-02-05', // Spring Festival, Friday
    '2027-02-12', // Spring Festival, Friday
    '2027-04-05', // Qingming Festival, Monday
    '2027-05-05', // Labour Day, Wednesday
    '2027-06-09', // Dragon Boat Festival, Wednesday
    '2027-09-15', // Mid-Autumn Festival, Wednesday
    '2027-10-01', // National Day, Friday
    '2027-10-07', // National Day, Thursday
  ]) {
    assert.equal(CHINESE_PUBLIC_HOLIDAYS.has(day), true, day);
    assert.equal(isPeakAt(utc(`${day}T02:00:00Z`)), false, day);
  }
  assert.equal(isPeakAt(utc('2027-02-04T02:00:00Z')), true); // day before Spring Festival
  assert.equal(isPeakAt(utc('2027-02-15T02:00:00Z')), true); // Monday after Spring Festival break
  assert.equal(isPeakAt(utc('2027-10-08T02:00:00Z')), true); // Friday after National Day
});

test('adjusted working weekends do not become peak days', () => {
  assert.equal(isPeakAt(utc('2026-01-04T02:00:00Z')), false); // Sunday, adjusted workday
  assert.equal(isPeakAt(utc('2026-02-28T02:00:00Z')), false); // Saturday, adjusted workday
  assert.equal(isPeakAt(utc('2026-10-10T02:00:00Z')), false); // Saturday, adjusted workday
  assert.equal(isPeakAt(utc('2027-01-31T02:00:00Z')), false); // Sunday, adjusted workday
  assert.equal(isPeakAt(utc('2027-02-14T02:00:00Z')), false); // Sunday, adjusted workday
  assert.equal(isPeakAt(utc('2027-05-08T02:00:00Z')), false); // Saturday, adjusted workday
  assert.equal(isPeakAt(utc('2027-09-26T02:00:00Z')), false); // Sunday, adjusted workday
  assert.equal(isPeakAt(utc('2027-10-09T02:00:00Z')), false); // Saturday, adjusted workday
});

test('current session time is off-peak and next transition is Friday 01:00 UTC', () => {
  const schedule = getPeakSchedule(utc('2026-12-17T10:07:47Z'));
  assert.equal(schedule.peak, false);
  assert.equal(schedule.verified, true);
  assert.equal(schedule.nextTransitionAt, utc('2026-12-18T01:00:00Z'));
  assert.equal(schedule.nextIsPeak, true);
  assert.equal(schedule.beijingYear, 2026);
});

test('Friday close rolls over to Monday 09:00 Beijing', () => {
  const schedule = getPeakSchedule(utc('2026-12-18T10:00:00Z'));
  assert.equal(schedule.peak, false);
  assert.equal(schedule.nextTransitionAt, utc('2026-12-21T01:00:00Z'));
  assert.equal(schedule.nextIsPeak, true);
});

test('a holiday skips the next morning peak', () => {
  const schedule = getPeakSchedule(utc('2026-04-30T11:00:00Z'));
  assert.equal(schedule.nextTransitionAt, utc('2026-05-06T01:00:00Z'));
  assert.equal(schedule.nextIsPeak, true);
});

test('years without a bundled holiday calendar are flagged provisional', () => {
  assert.equal(hasVerifiedCalendarAt(utc('2026-12-17T02:00:00Z')), true);
  assert.equal(hasVerifiedCalendarAt(utc('2027-01-05T02:00:00Z')), true);
  assert.equal(hasVerifiedCalendarAt(utc('2028-01-05T02:00:00Z')), false);
  const schedule = getPeakSchedule(utc('2028-01-05T02:00:00Z'));
  assert.equal(schedule.peak, true);
  assert.equal(schedule.verified, false);
});

test('a transition crossing into verified 2027 uses its holiday calendar', () => {
  const schedule = getPeakSchedule(utc('2026-12-31T11:00:00Z'));
  assert.equal(schedule.nextTransitionAt, utc('2027-01-04T01:00:00Z'));
  assert.equal(schedule.verified, true);
});

test('a transition crossing into unverified 2028 is provisional', () => {
  const schedule = getPeakSchedule(utc('2027-12-31T11:00:00Z'));
  assert.equal(schedule.nextTransitionAt, utc('2028-01-03T01:00:00Z'));
  assert.equal(schedule.verified, false);
});

test('24-hour timeline is contiguous and contains exactly the next two peak blocks', () => {
  const start = utc('2026-12-17T10:07:47Z');
  const end = start + 24 * 60 * 60 * 1000;
  const segments = getPeakTimeline(start, end - start);
  assert.equal(segments.length, 5);
  assert.equal(segments[0].startMs, start);
  assert.equal(segments.at(-1).endMs, end);
  for (let i = 1; i < segments.length; i += 1) {
    assert.equal(segments[i].startMs, segments[i - 1].endMs);
  }
  assert.deepEqual(segments.map((segment) => segment.peak), [false, true, false, true, false]);
  const peakMs = segments
    .filter((segment) => segment.peak)
    .reduce((sum, segment) => sum + segment.endMs - segment.startMs, 0);
  assert.equal(peakMs, 7 * 60 * 60 * 1000);
});
