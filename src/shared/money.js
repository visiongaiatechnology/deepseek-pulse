/** Exact nano-USD <-> decimal conversions without floating-point money. */

const NANO_PER_USD = 1_000_000_000;
const MAX_WHOLE_DIGITS = 7;

/**
 * Render an integer nano-USD amount as a nine-decimal USD string.
 * @param {number} nanoUsd non-negative safe integer.
 * @returns {string} e.g. `0.012345678`.
 */
export function nanoToUsdString(nanoUsd) {
  if (!Number.isSafeInteger(nanoUsd) || nanoUsd < 0) {
    throw new RangeError('deepseek-pulse: nanoUsd must be a non-negative safe integer');
  }
  const digits = String(nanoUsd).padStart(10, '0');
  return `${digits.slice(0, -9)}.${digits.slice(-9)}`;
}

/**
 * Parse a plain USD amount typed by a user into integer nano-USD.
 * Accepts either `.` or `,` as the decimal separator, at most nine decimals
 * after it. Returns `null` for anything else.
 * @param {string} text user input.
 * @returns {number | null} non-negative safe integer nano-USD.
 */
export function parseUsdToNano(text) {
  if (typeof text !== 'string') return null;
  const normalized = text.trim().replace(/\s+/g, '');
  if (!/^\d+(?:[.,]\d{1,9})?$/.test(normalized)) return null;
  const [whole, fraction = ''] = normalized.split(/[.,]/);
  if (whole.length > MAX_WHOLE_DIGITS) return null;
  const nano = Number(whole) * NANO_PER_USD + Number(fraction.padEnd(9, '0'));
  return Number.isSafeInteger(nano) ? nano : null;
}

export { NANO_PER_USD };
