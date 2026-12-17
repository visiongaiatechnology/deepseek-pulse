/**
 * DeepSeek peak windows, evaluated in Beijing time (UTC+8, no DST).
 *
 * Official rule (checked 2026-12-17):
 * https://api-docs.deepseek.com/quick_start/pricing/
 * Peak: Monday-Friday 09:00-12:00 and 14:00-18:00 Beijing time, excluding
 * Chinese public holidays. Every other moment is off-peak.
 */

import {
  hasVerifiedHolidayCalendar,
  isChinesePublicHoliday,
} from './holiday-calendar.js';

const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_MINUTES = 24 * 60;

/** Peak windows as half-open [start, end) minute intervals of a Beijing day. */
const PEAK_WINDOWS_MINUTES = Object.freeze([
  Object.freeze([9 * 60, 12 * 60]),
  Object.freeze([14 * 60, 18 * 60]),
]);

/** Moments at which the Beijing-day tariff state can change. */
const BOUNDARY_MINUTES = Object.freeze([9 * 60, 12 * 60, 14 * 60, 18 * 60]);
const MAX_TRANSITION_SEARCH_DAYS = 21;

export function beijingDateKey(epochMs) {
  return new Date(epochMs + BEIJING_OFFSET_MS).toISOString().slice(0, 10);
}

function beijingParts(epochMs) {
  const date = new Date(epochMs + BEIJING_OFFSET_MS);
  return {
    year: date.getUTCFullYear(),
    weekday: date.getUTCDay(),
    minutes: date.getUTCHours() * 60 + date.getUTCMinutes(),
  };
}

/**
 * Whether DeepSeek's peak tariff applies at the given epoch millisecond.
 * Weekends and listed Chinese public holidays are always off-peak.
 */
export function isPeakAt(epochMs) {
  if (!Number.isFinite(epochMs)) return false;
  const parts = beijingParts(epochMs);
  if (parts.weekday === 0 || parts.weekday === 6) return false;
  if (isChinesePublicHoliday(beijingDateKey(epochMs))) return false;
  return PEAK_WINDOWS_MINUTES.some(
    ([start, end]) => parts.minutes >= start && parts.minutes < end,
  );
}

/** Whether the holiday calendar for the local Beijing year is bundled. */
export function hasVerifiedCalendarAt(epochMs) {
  return hasVerifiedHolidayCalendar(beijingParts(epochMs).year);
}

function beijingDayStartUtc(epochMs) {
  const shifted = epochMs + BEIJING_OFFSET_MS;
  const dayIndex = Math.floor(shifted / DAY_MS);
  return dayIndex * DAY_MS - BEIJING_OFFSET_MS;
}

/**
 * Current state plus the next real transition.
 * `verified` stays false whenever the current or next Beijing year has no
 * bundled holiday calendar; the weekday/window rule is then provisional.
 */
export function getPeakSchedule(epochMs) {
  const peak = isPeakAt(epochMs);
  const baseDayStart = beijingDayStartUtc(epochMs);
  let nextTransitionAt = null;

  for (
    let dayOffset = 0;
    dayOffset <= MAX_TRANSITION_SEARCH_DAYS && nextTransitionAt === null;
    dayOffset += 1
  ) {
    const dayStart = baseDayStart + dayOffset * DAY_MS;
    for (const minutes of BOUNDARY_MINUTES) {
      const candidate = dayStart + minutes * 60_000;
      if (candidate <= epochMs) continue;
      if (isPeakAt(candidate - 1) !== isPeakAt(candidate)) {
        nextTransitionAt = candidate;
        break;
      }
    }
  }

  const verified = hasVerifiedCalendarAt(epochMs)
    && (nextTransitionAt === null || hasVerifiedCalendarAt(nextTransitionAt));

  return {
    peak,
    verified,
    nextTransitionAt,
    nextIsPeak: nextTransitionAt === null ? !peak : isPeakAt(nextTransitionAt),
    beijingYear: beijingParts(epochMs).year,
  };
}

/**
 * Exact piecewise-constant tariff segments over [epochMs, epochMs + horizonMs).
 * Used by the dialog's compact 24-hour tariff rail.
 */
export function getPeakTimeline(epochMs, horizonMs = DAY_MS) {
  if (!Number.isFinite(epochMs) || !Number.isFinite(horizonMs) || horizonMs <= 0) {
    return [];
  }

  const endMs = epochMs + horizonMs;
  const baseDayStart = beijingDayStartUtc(epochMs);
  const points = new Set([epochMs, endMs]);
  const lastOffset = Math.ceil((endMs - baseDayStart) / DAY_MS);

  for (let dayOffset = 0; dayOffset <= lastOffset; dayOffset += 1) {
    const dayStart = baseDayStart + dayOffset * DAY_MS;
    for (const minutes of BOUNDARY_MINUTES) {
      const boundary = dayStart + minutes * 60_000;
      if (boundary > epochMs && boundary < endMs) points.add(boundary);
    }
  }

  const ordered = [...points].sort((left, right) => left - right);
  const segments = [];
  for (let index = 0; index < ordered.length - 1; index += 1) {
    const startMs = ordered[index];
    const endSegmentMs = ordered[index + 1];
    if (endSegmentMs <= startMs) continue;
    segments.push({
      startMs,
      endMs: endSegmentMs,
      peak: isPeakAt(startMs + Math.floor((endSegmentMs - startMs) / 2)),
    });
  }
  return segments;
}

export const PEAK_TIME_LIMITS = Object.freeze({
  beijingOffsetMs: BEIJING_OFFSET_MS,
  dayMinutes: DAY_MINUTES,
});
