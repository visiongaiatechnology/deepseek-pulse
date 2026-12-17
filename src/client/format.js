/** Locale-aware display formatting. Pure functions; safe to import in tests. */

const FALLBACK_LOCALE = 'en-US';
const DAY_MS = 24 * 60 * 60 * 1000;

export const PEAK_DAY_MS = DAY_MS;

function checkedLocale(lang) {
  try {
    return new Intl.NumberFormat(lang || FALLBACK_LOCALE).resolvedOptions().locale;
  } catch {
    return FALLBACK_LOCALE;
  }
}

export function resolveClientLanguage() {
  if (typeof document !== 'undefined') {
    const htmlLang = document.documentElement?.lang;
    if (typeof htmlLang === 'string' && htmlLang.length > 0) return htmlLang;
  }
  if (typeof navigator !== 'undefined' && typeof navigator.language === 'string') {
    return navigator.language;
  }
  return FALLBACK_LOCALE;
}

function currency(lang, digits) {
  return new Intl.NumberFormat(checkedLocale(lang), {
    style: 'currency',
    currency: 'USD',
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/** Adaptive USD display: sub-$0.001 totals keep six decimals, sub-$1 totals four. */
export function formatUsd(nanoUsd, lang) {
  const dollars = nanoUsd / 1_000_000_000;
  if (nanoUsd === 0) return currency(lang, 4).format(0);
  if (nanoUsd > 0 && nanoUsd < 500) {
    return `<${currency(lang, 6).format(0.000001)}`;
  }
  let digits = 2;
  if (dollars < 0.001) digits = 6;
  else if (dollars < 1) digits = 4;
  return currency(lang, digits).format(dollars);
}

/** USD per one million tokens, always three decimals for aligned tariff cells. */
export function formatRateUsd(rateNanoUsdPerToken, lang) {
  return currency(lang, 3).format(rateNanoUsdPerToken / 1000);
}

export function formatInteger(value, lang) {
  return new Intl.NumberFormat(checkedLocale(lang)).format(value);
}

export function formatCompactTokens(value, lang) {
  return new Intl.NumberFormat(checkedLocale(lang), {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}

export function formatPercent(numerator, denominator, lang) {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) return null;
  const ratio = Math.max(0, Math.min(1, numerator / denominator));
  return new Intl.NumberFormat(checkedLocale(lang), {
    style: 'percent',
    maximumFractionDigits: 1,
  }).format(ratio);
}

export function formatHours(milliseconds, lang) {
  return new Intl.NumberFormat(checkedLocale(lang), { maximumFractionDigits: 1 })
    .format(milliseconds / 3_600_000);
}

export function formatCountdown(milliseconds, t) {
  const totalMinutes = Math.max(0, Math.floor(milliseconds / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) {
    return minutes === 0
      ? t('duration.hours', { hours })
      : t('duration.hoursMinutes', { hours, minutes });
  }
  if (minutes > 0) return t('duration.minutes', { minutes });
  return t('duration.underMinute');
}

export function formatBeijingClock(epochMs, lang) {
  return new Intl.DateTimeFormat(checkedLocale(lang), {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Asia/Shanghai',
  }).format(new Date(epochMs));
}

export function formatLocalClock(epochMs, lang) {
  return new Intl.DateTimeFormat(checkedLocale(lang), {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(epochMs));
}

export function formatLocalDateTime(epochMs, lang) {
  return new Intl.DateTimeFormat(checkedLocale(lang), {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'short',
  }).format(new Date(epochMs));
}

export function formatBeijingDateTime(epochMs, lang) {
  return new Intl.DateTimeFormat(checkedLocale(lang), {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Asia/Shanghai',
  }).format(new Date(epochMs));
}

/** Format a yyyy-mm-dd calendar date without a local-midnight timezone shift. */
export function formatCalendarDate(dateKey, lang) {
  const date = new Date(`${dateKey}T12:00:00Z`);
  return new Intl.DateTimeFormat(checkedLocale(lang), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}
