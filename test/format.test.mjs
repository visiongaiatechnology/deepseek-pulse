import assert from 'node:assert/strict';
import test from 'node:test';

import { de, en } from '../src/client/dictionary.js';
import {
  formatBeijingClock,
  formatCalendarDate,
  formatCompactTokens,
  formatCountdown,
  formatHours,
  formatPercent,
  formatRateUsd,
  formatUsd,
} from '../src/client/format.js';

const clean = (value) => value.replace(/\u00a0|\u202f/g, ' ');

function translate(dictionary) {
  return (key, params = {}) => {
    const template = dictionary[key];
    assert.equal(typeof template, 'string', `missing dictionary key ${key}`);
    return template.replace(/\{(\w+)\}/g, (match, name) => (
      Object.hasOwn(params, name) ? String(params[name]) : match
    ));
  };
}

test('USD costs keep useful precision at small session totals', () => {
  assert.equal(clean(formatUsd(0, 'en-US')), '$0.0000');
  assert.equal(clean(formatUsd(194_000_000, 'en-US')), '$0.1940');
  assert.equal(clean(formatUsd(194_000_000, 'de-DE')), '0,1940 $');
  assert.equal(clean(formatUsd(150_600, 'en-US')), '$0.000151');
  assert.equal(clean(formatUsd(1_506_000_000, 'en-US')), '$1.51');
  for (const tiny of [1, 3, 150, 499]) {
    assert.equal(clean(formatUsd(tiny, 'en-US')), '<$0.000001');
  }
  assert.equal(clean(formatUsd(3, 'de-DE')), '<0,000001 $');
  assert.equal(clean(formatUsd(500, 'en-US')), '$0.000001');
});

test('tariff rates are aligned to three decimals in USD per million tokens', () => {
  assert.equal(clean(formatRateUsd(6, 'en-US')), '$0.006');
  assert.equal(clean(formatRateUsd(150, 'en-US')), '$0.150');
  assert.equal(clean(formatRateUsd(1980, 'de-DE')), '1,980 $');
});

test('tokens, percentages and hours have stable localized shapes', () => {
  assert.match(formatCompactTokens(7_823_456, 'de-DE'), /^7,8\s*Mio\.$/);
  assert.match(formatCompactTokens(7_823_456, 'en-US'), /^7\.8M$/);
  assert.equal(formatPercent(1, 2, 'en-US'), '50%');
  assert.equal(formatPercent(0, 0, 'en-US'), null);
  assert.equal(formatHours(7 * 3_600_000, 'en-US'), '7');
});

test('countdown uses localized hours/minutes and a sub-minute floor', () => {
  const tEn = translate(en);
  const tDe = translate(de);
  assert.equal(formatCountdown(14 * 3_600_000 + 53 * 60_000 + 59_000, tEn), '14 h 53 min');
  assert.equal(formatCountdown(14 * 3_600_000 + 53 * 60_000 + 59_000, tDe), '14 Std. 53 Min.');
  assert.equal(formatCountdown(2 * 3_600_000, tEn), '2 h');
  assert.equal(formatCountdown(2 * 3_600_000, tDe), '2 Std.');
  assert.equal(formatCountdown(37 * 60_000, tEn), '37 min');
  assert.equal(formatCountdown(59_999, tEn), '< 1 min');
});

test('Beijing clock and calendar-date formatting ignore the host timezone', () => {
  const instant = Date.parse('2026-12-17T10:07:47Z');
  assert.equal(formatBeijingClock(instant, 'de-DE'), '18:07');
  assert.equal(formatBeijingClock(instant, 'en-US'), '18:07');
  assert.equal(formatCalendarDate('2026-12-17', 'de-DE'), '17.12.2026');
  assert.equal(formatCalendarDate('2026-12-17', 'en-US'), '12/17/2026');
});

test('formatters fall back safely when given an invalid locale tag', () => {
  assert.doesNotThrow(() => formatUsd(194_000_000, 'not a valid locale'));
});
