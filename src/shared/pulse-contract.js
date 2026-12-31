/**
 * Shared, browser-safe contract for the Pulse Remote API and report tool.
 *
 * The same validators guard the Host methods and the hand-written Client
 * contribution. No Node or DOM primitive is used here.
 */

export const PULSE_REMOTE_PACKAGE = '@local/deepseek-pulse';
export const PULSE_REMOTE_NAMESPACE = 'deepseekPulse';
export const PULSE_REMOTE_SERVICE_KEY = 'deepseekPulseUsage';

export const PULSE_RANGES = Object.freeze(['today', '7d', '30d', 'all']);
export const PULSE_SCOPES = Object.freeze(['all', 'session']);
export const PULSE_BUDGET_PERIODS = Object.freeze(['day', 'week', 'month', 'total']);
export const PULSE_REPORT_FORMATS = Object.freeze(['html', 'csv']);
/** Exact order of the built-in DSH locale catalog. */
export const PULSE_LANGS = Object.freeze(['zh', 'en', 'ja', 'es', 'fr', 'de', 'ru', 'pt']);

/** Budget limits are integer nano-USD; $0.01 up to $1,000,000. */
export const PULSE_BUDGET_MIN_NANO_USD = 10_000_000;
export const PULSE_BUDGET_MAX_NANO_USD = 1_000_000_000_000_000;
export const PULSE_MAX_BUDGETS = 12;

const MAX_SESSION_ID_LENGTH = 200;
const MAX_TIME_ZONE_LENGTH = 64;
const MAX_BUDGET_NAME_LENGTH = 60;
const BUDGET_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

export function isPlainRecord(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function isValidTimeZone(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_TIME_ZONE_LENGTH) {
    return false;
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function assertTimeZone(value, subject) {
  if (!isValidTimeZone(value)) {
    throw new Error(`${subject}: tz must be a valid IANA time zone`);
  }
  return value;
}

function assertExactKeys(value, allowed, subject) {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      throw new Error(`${subject}: unexpected field ${JSON.stringify(key)}`);
    }
  }
}

function assertChoice(value, choices, field, subject) {
  if (typeof value !== 'string' || !choices.includes(value)) {
    throw new Error(`${subject}: ${field} must be one of ${choices.join(', ')}`);
  }
  return value;
}

function assertText(value, field, subject, maxLength) {
  if (typeof value !== 'string' || value.length === 0 || value.length > maxLength) {
    throw new Error(`${subject}: ${field} must be a non-empty string of at most ${maxLength} characters`);
  }
  if (CONTROL_CHARACTERS.test(value)) {
    throw new Error(`${subject}: ${field} must not contain control characters`);
  }
  return value;
}

function assertBudgetId(value, subject) {
  if (typeof value !== 'string' || !BUDGET_ID_PATTERN.test(value)) {
    throw new Error(`${subject}: id must contain only letters, digits, hyphen or underscore`);
  }
  return value;
}

/** Validate one dashboard/export request. */
export function validateDashboardRequest(value, subject = 'pulse request') {
  if (!isPlainRecord(value)) throw new Error(`${subject}: request must be a plain object`);
  assertExactKeys(value, ['range', 'tz', 'scope', 'sessionId'], subject);
  const range = assertChoice(value.range, PULSE_RANGES, 'range', subject);
  const tz = assertTimeZone(value.tz, subject);
  const scope = value.scope === undefined ? 'all' : assertChoice(value.scope, PULSE_SCOPES, 'scope', subject);
  let sessionId = value.sessionId;
  if (scope === 'session') {
    sessionId = assertText(sessionId, 'sessionId', subject, MAX_SESSION_ID_LENGTH);
  } else if (sessionId !== undefined && sessionId !== null) {
    throw new Error(`${subject}: sessionId must be null when scope is "all"`);
  } else {
    sessionId = null;
  }
  return { range, tz, scope, sessionId };
}

/** Validate a create/update budget request. */
export function validateBudgetRequest(value, subject = 'pulse budget') {
  if (!isPlainRecord(value)) throw new Error(`${subject}: request must be a plain object`);
  assertExactKeys(value, ['id', 'name', 'limitNanoUsd', 'period'], subject);
  const period = assertChoice(value.period, PULSE_BUDGET_PERIODS, 'period', subject);
  const limitNanoUsd = value.limitNanoUsd;
  if (!Number.isSafeInteger(limitNanoUsd)
    || limitNanoUsd < PULSE_BUDGET_MIN_NANO_USD
    || limitNanoUsd > PULSE_BUDGET_MAX_NANO_USD) {
    throw new Error(`${subject}: limitNanoUsd must be an integer between $0.01 and $1,000,000 in nano-USD`);
  }
  const rawName = value.name;
  if (typeof rawName !== 'string') throw new Error(`${subject}: name must be a string`);
  const name = rawName.trim();
  if (name.length === 0 || name.length > MAX_BUDGET_NAME_LENGTH) {
    throw new Error(`${subject}: name must contain 1 to ${MAX_BUDGET_NAME_LENGTH} characters`);
  }
  if (CONTROL_CHARACTERS.test(name)) {
    throw new Error(`${subject}: name must not contain control characters`);
  }
  const normalized = { name, limitNanoUsd, period };
  if (value.id !== undefined) normalized.id = assertBudgetId(value.id, subject);
  return normalized;
}

/** Validate a budget removal request. */
export function validateRemoveBudgetRequest(value, subject = 'pulse budget') {
  if (!isPlainRecord(value)) throw new Error(`${subject}: request must be a plain object`);
  assertExactKeys(value, ['id'], subject);
  return { id: assertBudgetId(value.id, subject) };
}

/** Validate report tool arguments and apply its documented defaults. */
export function validateReportArgs(value = {}, subject = 'pulse report') {
  if (!isPlainRecord(value)) throw new Error(`${subject}: arguments must be a plain object`);
  assertExactKeys(value, ['scope', 'range', 'format', 'lang'], subject);
  const scope = value.scope === undefined ? 'all' : assertChoice(value.scope, PULSE_SCOPES, 'scope', subject);
  const range = value.range === undefined ? '30d' : assertChoice(value.range, PULSE_RANGES, 'range', subject);
  const format = value.format === undefined ? 'html' : assertChoice(value.format, PULSE_REPORT_FORMATS, 'format', subject);
  const lang = value.lang === undefined ? 'en' : assertChoice(value.lang, PULSE_LANGS, 'lang', subject);
  return { scope, range, format, lang };
}
