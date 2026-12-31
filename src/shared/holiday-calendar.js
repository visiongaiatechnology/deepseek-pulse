/**
 * Chinese public holidays for 2026 and 2027.
 *
 * Sources (checked 2026-12-31):
 * 2026: https://www.gov.cn/zhengce/zhengceku/202511/content_7047091.htm
 * 2027: https://www.gov.cn/zhengce/zhengceku/202611/content_7085102.htm
 *
 * The official notice lists the days off. Adjusted working weekends are
 * deliberately not added as peak days: DeepSeek's rule is Monday-Friday
 * excluding Chinese public holidays, not "official working days".
 */

const HOLIDAY_RANGES_2026 = [
  ['2026-01-01', '2026-01-03'], // New Year's Day
  ['2026-02-15', '2026-02-23'], // Spring Festival
  ['2026-04-04', '2026-04-06'], // Qingming Festival
  ['2026-05-01', '2026-05-05'], // Labour Day
  ['2026-06-19', '2026-06-21'], // Dragon Boat Festival
  ['2026-09-25', '2026-09-27'], // Mid-Autumn Festival
  ['2026-10-01', '2026-10-07'], // National Day
];

const HOLIDAY_RANGES_2027 = [
  ['2027-01-01', '2027-01-03'], // New Year's Day
  ['2027-02-05', '2027-02-13'], // Spring Festival
  ['2027-04-03', '2027-04-05'], // Qingming Festival
  ['2027-05-01', '2027-05-05'], // Labour Day
  ['2027-06-09', '2027-06-09'], // Dragon Boat Festival
  ['2027-09-15', '2027-09-15'], // Mid-Autumn Festival
  ['2027-10-01', '2027-10-07'], // National Day
];

const DAY_MS = 24 * 60 * 60 * 1000;

function expandRange(startDateKey, endDateKey) {
  const dates = [];
  let cursor = Date.parse(`${startDateKey}T00:00:00Z`);
  const end = Date.parse(`${endDateKey}T00:00:00Z`);
  while (cursor <= end) {
    dates.push(new Date(cursor).toISOString().slice(0, 10));
    cursor += DAY_MS;
  }
  return dates;
}

export const CHINESE_PUBLIC_HOLIDAYS = new Set(
  [...HOLIDAY_RANGES_2026, ...HOLIDAY_RANGES_2027]
    .flatMap(([start, end]) => expandRange(start, end)),
);

export const VERIFIED_HOLIDAY_CALENDAR_YEARS = new Set([2026, 2027]);

export function isChinesePublicHoliday(dateKey) {
  return CHINESE_PUBLIC_HOLIDAYS.has(dateKey);
}

export function hasVerifiedHolidayCalendar(year) {
  return VERIFIED_HOLIDAY_CALENDAR_YEARS.has(year);
}
