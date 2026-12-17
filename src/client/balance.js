/**
 * Pure parsing, validation and formatting for the DSH account balance RPC.
 *
 * Platform returns decimal strings (including values such as `0E-16`), so
 * amounts are parsed to BigInt at 12 decimal places and only truncated for
 * display. Floating-point is used solely for the final Intl formatting of a
 * bounded, already-validated minor-unit amount.
 */

const SCALE = 12;
const SCALE_FACTOR = 10n ** BigInt(SCALE);
const MINOR_FACTOR = 10n ** BigInt(SCALE - 2);
const MAX_SCALED = 10n ** 20n;
const MAX_EXPONENT = 30;
const BALANCE_PATTERN = /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:[eE]([+-]?\d+))?$/;
const CURRENCIES = new Set(['USD', 'CNY']);
const MAX_WALLETS = 16;
const FALLBACK_LOCALE = 'en-US';

function checkedLocale(lang) {
  try {
    return new Intl.NumberFormat(lang || FALLBACK_LOCALE).resolvedOptions().locale;
  } catch {
    return FALLBACK_LOCALE;
  }
}

/** Parse a validated decimal string into exact trillionths, truncated toward zero. */
export function parseBalanceScaled(raw) {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 64) return null;
  const match = BALANCE_PATTERN.exec(raw);
  if (match === null) return null;
  const exponent = match[5] === undefined ? 0 : Number.parseInt(match[5], 10);
  if (!Number.isFinite(exponent) || Math.abs(exponent) > MAX_EXPONENT) return null;

  const sign = match[1] === '-' ? -1n : 1n;
  const fraction = match[3] ?? match[4] ?? '';
  const whole = `${match[2] ?? '0'}${fraction}`.replace(/^0+(?=\d)/, '');
  const shift = exponent - fraction.length + SCALE;
  let scaled = BigInt(whole || '0');
  if (shift >= 0) {
    scaled *= 10n ** BigInt(shift);
  } else if (-shift > SCALE + MAX_EXPONENT + 64) {
    scaled = 0n;
  } else {
    scaled /= 10n ** BigInt(-shift);
  }
  if (scaled > MAX_SCALED) return null;
  return sign * scaled;
}

function formatCurrencyMinor(minorUnits, currency, lang) {
  return new Intl.NumberFormat(checkedLocale(lang), {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(minorUnits) / 100);
}

/** Format a balance in Platform's visual grammar: two decimals, truncated, sub-cent marked. */
export function formatBalanceAmount(raw, currency, lang) {
  if (!CURRENCIES.has(currency)) return null;
  const scaled = parseBalanceScaled(raw);
  if (scaled === null) return null;
  const negative = scaled < 0n;
  const absolute = negative ? -scaled : scaled;
  if (absolute === 0n) return formatCurrencyMinor(0n, currency, lang);
  const minor = absolute / MINOR_FACTOR;
  if (minor === 0n) {
    const smallest = formatCurrencyMinor(1n, currency, lang);
    return negative ? `-${smallest}` : `<${smallest}`;
  }
  return formatCurrencyMinor(negative ? -minor : minor, currency, lang);
}

function normalizeWalletList(value) {
  if (!Array.isArray(value) || value.length > MAX_WALLETS) return null;
  const wallets = [];
  for (const entry of value) {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) return null;
    const { currency, balance } = entry;
    if (!CURRENCIES.has(currency)) return null;
    if (parseBalanceScaled(balance) === null) return null;
    wallets.push({ currency, balance });
  }
  return wallets;
}

/** Runtime-validate the untrusted Remote payload before it reaches the view. */
export function normalizeBalancePayload(payload) {
  if (payload === null) return { status: 'unavailable', recharge: null, bonusWallets: null };
  if (payload === undefined || typeof payload !== 'object' || Array.isArray(payload)) {
    return { status: 'failed', recharge: null, bonusWallets: null };
  }
  if (payload.status === 'failed') {
    return { status: 'failed', recharge: null, bonusWallets: null };
  }
  if (payload.status !== 'ready') {
    return { status: 'failed', recharge: null, bonusWallets: null };
  }
  const recharge = normalizeWalletList(payload.value);
  const bonusWallets = normalizeWalletList(payload.bonusWallets);
  if (recharge === null || bonusWallets === null) {
    return { status: 'failed', recharge: null, bonusWallets: null };
  }
  return { status: 'ready', recharge, bonusWallets };
}

function sumByCurrency(wallets) {
  const totals = new Map();
  for (const wallet of wallets) {
    const scaled = parseBalanceScaled(wallet.balance);
    if (scaled === null) continue;
    totals.set(wallet.currency, (totals.get(wallet.currency) ?? 0n) + scaled);
  }
  return totals;
}

function formatScaledTotal(scaled, currency, lang) {
  const absolute = scaled < 0n ? -scaled : scaled;
  const minor = absolute / MINOR_FACTOR;
  return formatCurrencyMinor(scaled < 0n ? -minor : minor, currency, lang);
}

/** Format the combined recharge + bonus amount for every currency present. */
export function formatTotalBalance(recharge, bonusWallets, lang) {
  const totals = sumByCurrency([...recharge, ...bonusWallets]);
  const ordered = [...totals.keys()].sort((left, right) => (
    left === right ? 0 : left === 'USD' ? -1 : 1
  ));
  return ordered
    .map((currency) => formatScaledTotal(totals.get(currency), currency, lang))
    .join(' · ');
}

/** Format a wallet list for the detail rows; empty list yields an empty string. */
export function formatWalletList(wallets, lang) {
  return wallets
    .map((wallet) => formatBalanceAmount(wallet.balance, wallet.currency, lang))
    .filter((text) => text !== null)
    .join(' · ');
}

/** Only strictly positive bonus wallets are worth showing; zero bonus stays implicit. */
export function positiveBonusWallets(wallets) {
  return wallets.filter((wallet) => {
    const value = parseBalanceScaled(wallet.balance);
    return value !== null && value > 0n;
  });
}

export const BALANCE_LIMITS = Object.freeze({ scale: SCALE, maxWallets: MAX_WALLETS });
