/**
 * RFC 4180 CSV for the Pulse ledger, with spreadsheet-formula protection on
 * every text cell. Costs are emitted both as exact nano-USD integers and as
 * nine-decimal USD strings.
 */

import { nanoToUsdString } from '../shared/money.js';

export const PULSE_CSV_COLUMNS = Object.freeze([
  'timestamp_utc',
  'local_datetime',
  'local_date',
  'time_zone',
  'session_id',
  'session_title',
  'root_session_id',
  'workspace',
  'origin',
  'provider',
  'model',
  'model_key',
  'priced',
  'unpriced_reason',
  'band',
  'provisional',
  'tokens_uncached_input',
  'tokens_cache_read',
  'tokens_cache_write',
  'tokens_output',
  'cost_usd',
  'cost_nano_usd',
  'baseline_usd',
  'cache_savings_usd',
  'turn',
  'step',
  'seq',
  'entry_id',
]);

/**
 * Protect against spreadsheet formula injection, then quote for CSV.
 * @param {unknown} value cell value.
 * @returns {string} encoded cell.
 */
export function csvCell(value) {
  if (value === null || value === undefined) return '';
  let text = typeof value === 'string' ? value : String(value);
  // A spreadsheet treats these as formulas even with leading whitespace.
  if (/^[\s]*[=+\-@]/.test(text) || /^[\t\r]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

/**
 * Render filtered, enriched ledger entries as a UTF-8 CSV with BOM.
 * @param {object[]} filtered entries returned by {@link buildPulseSnapshot}.
 * @param {ReturnType<import('./time.js').createZoneClock>} clock zone clock.
 * @returns {string} CSV text including the BOM and a trailing CRLF.
 */
export function buildPulseCsv(filtered, clock) {
  const rows = [PULSE_CSV_COLUMNS.map(csvCell).join(',')];
  for (const entry of filtered) {
    const { contribution, tokens } = entry;
    const values = [
      new Date(entry.at).toISOString(),
      clock.localDateTime(entry.at),
      clock.dateKey(entry.at),
      clock.timeZone,
      entry.sessionId,
      entry.title ?? '',
      entry.rootSessionId,
      entry.workspaceId ?? '',
      entry.origin ?? '',
      entry.provider ?? '',
      entry.model ?? '',
      contribution.model ?? '',
      contribution.priced ? 1 : 0,
      contribution.reason ?? '',
      contribution.priced ? (contribution.peak ? 'peak' : 'off-peak') : '',
      contribution.provisional ? 1 : 0,
      tokens.uncachedInputTokens,
      tokens.cacheReadTokens,
      tokens.cacheWriteTokens,
      tokens.outputTokens,
      nanoToUsdString(contribution.costNanoUsd),
      contribution.costNanoUsd,
      nanoToUsdString(contribution.baselineCostNanoUsd),
      nanoToUsdString(contribution.cacheSavingsNanoUsd),
      entry.turn,
      entry.step,
      entry.seq,
      entry.id,
    ];
    rows.push(values.map(csvCell).join(','));
  }
  return `\uFEFF${rows.join('\r\n')}\r\n`;
}
