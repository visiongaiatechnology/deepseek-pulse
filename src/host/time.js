/**
 * Time-zone-aware calendar arithmetic for the Pulse ledger.
 *
 * Every range, chart bucket and budget period is anchored to the caller's
 * local calendar, never to a fixed 24-hour slice. Day boundaries are found by
 * binary search over the IANA zone's own date output, which makes skipped and
 * repeated DST hours behave correctly.
 */

import { isValidTimeZone } from '../shared/pulse-contract.js';

const HOUR_MS = 60 * 60 * 1000;

function pad(value) {
  return String(value).padStart(2, '0');
}

function dateKeyFromParts(year, month, day) {
  return `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}`;
}

/**
 * Open a calendar clock bound to one IANA time zone.
 * @param {string} timeZone validated IANA zone.
 */
export function createZoneClock(timeZone = 'UTC') {
  if (!isValidTimeZone(timeZone)) {
    throw new Error('deepseek-pulse: invalid time zone');
  }
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const dayStartCache = new Map();

  function readParts(atMs) {
    if (!Number.isFinite(atMs)) throw new RangeError('deepseek-pulse: timestamp must be finite');
    const record = { year: 0, month: 0, day: 0, hour: 0, minute: 0, second: 0 };
    for (const part of formatter.formatToParts(new Date(atMs))) {
      if (part.type === 'year') record.year = Number(part.value);
      else if (part.type === 'month') record.month = Number(part.value);
      else if (part.type === 'day') record.day = Number(part.value);
      else if (part.type === 'hour') record.hour = Number(part.value) % 24;
      else if (part.type === 'minute') record.minute = Number(part.value);
      else if (part.type === 'second') record.second = Number(part.value);
    }
    return record;
  }

  function dateKey(atMs) {
    const parts = readParts(atMs);
    return dateKeyFromParts(parts.year, parts.month, parts.day);
  }

  function localDateTime(atMs) {
    const p = readParts(atMs);
    return `${dateKeyFromParts(p.year, p.month, p.day)} ${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}`;
  }

  function parseDateKey(key) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
    if (match === null) throw new Error(`deepseek-pulse: invalid local date ${JSON.stringify(key)}`);
    return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  }

  function keyAfterDays(year, month, day, delta) {
    const date = new Date(Date.UTC(year, month - 1, day + delta));
    return dateKeyFromParts(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
  }

  function dayStartForDateKey(key) {
    const cached = dayStartCache.get(key);
    if (cached !== undefined) return cached;
    const { year, month, day } = parseDateKey(key);

    // Find any instant inside the requested local day. Six-hour steps handle
    // every UTC offset and DST transition without relying on fixed offsets.
    let reference = Date.UTC(year, month - 1, day, 12, 0, 0);
    for (let step = 0; step < 16 && dateKey(reference) !== key; step += 1) {
      reference += (dateKey(reference) < key ? 6 : -6) * HOUR_MS;
    }
    if (dateKey(reference) !== key) {
      throw new Error(`deepseek-pulse: cannot resolve local day ${key} in ${timeZone}`);
    }

    // Walk the lower bracket out of the target day, then binary search for the
    // first millisecond whose local date is the target date.
    let lower = reference;
    for (let step = 0; step < 32 && dateKey(lower) === key; step += 1) lower -= 6 * HOUR_MS;
    if (dateKey(lower) === key) {
      throw new Error(`deepseek-pulse: local day ${key} is unexpectedly long in ${timeZone}`);
    }
    let upper = reference;
    while (upper - lower > 1) {
      const middle = Math.floor((lower + upper) / 2);
      if (dateKey(middle) === key) upper = middle;
      else lower = middle;
    }
    dayStartCache.set(key, upper);
    return upper;
  }

  function dayStartMs(atMs) {
    return dayStartForDateKey(dateKey(atMs));
  }

  function addDays(atMs, delta) {
    if (!Number.isSafeInteger(delta)) throw new RangeError('deepseek-pulse: day delta must be an integer');
    const { year, month, day } = parseDateKey(dateKey(atMs));
    return dayStartForDateKey(keyAfterDays(year, month, day, delta));
  }

  function weekStartMs(atMs) {
    const { year, month, day } = parseDateKey(dateKey(atMs));
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    const sinceMonday = (weekday + 6) % 7;
    return dayStartForDateKey(keyAfterDays(year, month, day, -sinceMonday));
  }

  function monthStartMs(atMs) {
    const { year, month } = parseDateKey(dateKey(atMs));
    return dayStartForDateKey(dateKeyFromParts(year, month, 1));
  }

  function nextMonthStartMs(atMs) {
    const { year, month } = parseDateKey(dateKey(atMs));
    return month === 12
      ? dayStartForDateKey(dateKeyFromParts(year + 1, 1, 1))
      : dayStartForDateKey(dateKeyFromParts(year, month + 1, 1));
  }

  return {
    timeZone,
    parts: readParts,
    dateKey,
    localDateTime,
    dayStartMs,
    addDays,
    weekStartMs,
    monthStartMs,
    nextMonthStartMs,
  };
}

export { dateKeyFromParts };
