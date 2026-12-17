/**
 * DeepSeek API list prices in USD per one million tokens.
 *
 * Sources (checked 2026-12-17):
 * - https://api-docs.deepseek.com/quick_start/pricing/
 * - https://api-docs.deepseek.com/news/news260813/
 * - https://api-docs.deepseek.com/news/news260910/
 * - https://api-docs.deepseek.com/updates/
 *
 * Rates are stored as integer nano-USD per token so session totals stay exact:
 * USD per 1M tokens * 1,000 = nano-USD per token.
 * 1 USD = 1,000,000,000 nano-USD.
 */

function createRateSet(cacheHitUsd, cacheMissUsd, outputUsd) {
  return Object.freeze({
    cacheHit: Math.round(cacheHitUsd * 1000),
    cacheMiss: Math.round(cacheMissUsd * 1000),
    output: Math.round(outputUsd * 1000),
  });
}

const FLASH_RATES_UNTIL_2026_09_10 = Object.freeze({
  peak: createRateSet(0.014, 0.44, 1.32),
  offPeak: createRateSet(0.007, 0.22, 0.66),
});

const FLASH_RATES_FROM_2026_09_10 = Object.freeze({
  peak: createRateSet(0.006, 0.3, 1.2),
  offPeak: createRateSet(0.003, 0.15, 0.6),
});

const PRO_RATES = Object.freeze({
  peak: createRateSet(0.044, 1.32, 3.96),
  offPeak: createRateSet(0.022, 0.66, 1.98),
});

const MODEL_IDS = Object.freeze({
  flash: Object.freeze([
    'deepseek-flash',
    'deepseek-v4-flash',
    'deepseek-v4-flash-vision-exp',
  ]),
  pro: Object.freeze(['deepseek-v4-pro']),
});

/**
 * Time-indexed official list prices. The previous Flash rate sheet applies to
 * the V4 GA launch until the V4.1-Flash price reduction; Pro stayed unchanged.
 */
export const DEEPSEEK_TARIFF_PERIODS = Object.freeze([
  Object.freeze({
    effectiveAt: Date.UTC(2026, 7, 16, 16, 0, 0), // 2026-08-17 00:00 Beijing
    models: Object.freeze({ flash: FLASH_RATES_UNTIL_2026_09_10, pro: PRO_RATES }),
  }),
  Object.freeze({
    effectiveAt: Date.UTC(2026, 8, 10, 4, 0, 0), // 2026-09-10 12:00 Beijing
    models: Object.freeze({ flash: FLASH_RATES_FROM_2026_09_10, pro: PRO_RATES }),
  }),
]);

export const DEEPSEEK_TARIFF = Object.freeze({
  verifiedOn: '2026-12-17',
  effectiveAt: DEEPSEEK_TARIFF_PERIODS[0].effectiveAt,
  currency: 'USD',
  modelIds: MODEL_IDS,
  // Convenience view for the dialog's current rate card.
  models: DEEPSEEK_TARIFF_PERIODS[DEEPSEEK_TARIFF_PERIODS.length - 1].models,
});

const PRICED_PROVIDERS = new Set(['deepseek-official', 'deepseek-account']);

export function isPricedDeepSeekProvider(provider) {
  return typeof provider === 'string' && PRICED_PROVIDERS.has(provider);
}

export function canonicalDeepSeekModel(modelId) {
  if (typeof modelId !== 'string') return null;
  for (const key of Object.keys(MODEL_IDS)) {
    if (MODEL_IDS[key].includes(modelId)) return key;
  }
  return null;
}

/** The tariff sheet that applied at an instant; Infinity selects the latest. */
export function getTariffPeriod(atMs = Infinity) {
  if (atMs === Infinity) return DEEPSEEK_TARIFF_PERIODS[DEEPSEEK_TARIFF_PERIODS.length - 1];
  if (!Number.isFinite(atMs)) return null;
  let selected = null;
  for (const period of DEEPSEEK_TARIFF_PERIODS) {
    if (period.effectiveAt <= atMs) selected = period;
  }
  return selected;
}

/** Rates for a model and timestamp; omit the timestamp for the current sheet. */
export function getDeepSeekRates(modelKey, peak, atMs = Infinity) {
  if (modelKey !== 'flash' && modelKey !== 'pro') return null;
  const period = getTariffPeriod(atMs);
  return period?.models[modelKey]?.[peak ? 'peak' : 'offPeak'] ?? null;
}

/** Convert a stored nano-USD-per-token rate to USD per one million tokens. */
export function ratePerMillionUsd(rateNanoUsdPerToken) {
  return rateNanoUsdPerToken / 1000;
}
