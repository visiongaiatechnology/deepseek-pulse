/** Budget records, validation and local-calendar period bounds. */

import {
  PULSE_MAX_BUDGETS,
  PULSE_BUDGET_PERIODS,
  isPlainRecord,
  validateBudgetRequest,
} from '../shared/pulse-contract.js';

export function budgetPeriodBounds(clock, period, now) {
  if (!PULSE_BUDGET_PERIODS.includes(period)) {
    throw new Error(`deepseek-pulse: unknown budget period ${JSON.stringify(period)}`);
  }
  if (period === 'total') return { from: null, to: null };
  if (period === 'day') {
    const from = clock.dayStartMs(now);
    return { from, to: clock.addDays(from, 1) };
  }
  if (period === 'week') {
    const from = clock.weekStartMs(now);
    return { from, to: clock.addDays(from, 7) };
  }
  return { from: clock.monthStartMs(now), to: clock.nextMonthStartMs(now) };
}

export function budgetStatus(limitNanoUsd, spentNanoUsd) {
  if (!Number.isSafeInteger(limitNanoUsd) || limitNanoUsd <= 0) {
    throw new RangeError('deepseek-pulse: budget limit must be a positive safe integer');
  }
  if (!Number.isSafeInteger(spentNanoUsd) || spentNanoUsd < 0) {
    throw new RangeError('deepseek-pulse: budget spend must be a non-negative safe integer');
  }
  const ratio = spentNanoUsd / limitNanoUsd;
  return {
    ratio,
    state: spentNanoUsd > limitNanoUsd ? 'over' : ratio >= 0.8 ? 'warning' : 'ok',
    remainingNanoUsd: Math.max(0, limitNanoUsd - spentNanoUsd),
    overNanoUsd: Math.max(0, spentNanoUsd - limitNanoUsd),
  };
}

/**
 * Validate one persisted budget record.
 * @param {unknown} value candidate record.
 * @returns normalized record.
 */
export function normalizeBudgetRecord(value) {
  if (!isPlainRecord(value)) throw new Error('deepseek-pulse: budget record must be a plain object');
  const expected = ['id', 'name', 'limitNanoUsd', 'period', 'createdAt', 'updatedAt'];
  for (const key of Object.keys(value)) {
    if (!expected.includes(key)) throw new Error('deepseek-pulse: budget record has an unexpected field');
  }
  if (!Number.isSafeInteger(value.createdAt) || value.createdAt < 0) {
    throw new Error('deepseek-pulse: budget createdAt must be an epoch timestamp');
  }
  if (!Number.isSafeInteger(value.updatedAt) || value.updatedAt < 0) {
    throw new Error('deepseek-pulse: budget updatedAt must be an epoch timestamp');
  }
  const checked = validateBudgetRequest({
    id: value.id,
    name: value.name,
    limitNanoUsd: value.limitNanoUsd,
    period: value.period,
  });
  return {
    id: checked.id,
    name: checked.name,
    limitNanoUsd: checked.limitNanoUsd,
    period: checked.period,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

/**
 * Read the budget store file. Invalid records are dropped and reported rather
 * than preventing the rest of the ledger from working.
 * @param {string} text raw JSON text.
 * @returns {{ budgets: object[], errors: string[] }}
 */
export function parseBudgetsFile(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { budgets: [], errors: ['budget file is not valid JSON'] };
  }
  if (!isPlainRecord(parsed) || parsed.version !== 1 || !Array.isArray(parsed.budgets)) {
    return { budgets: [], errors: ['budget file has an unsupported format'] };
  }
  const budgets = [];
  const errors = [];
  const seen = new Set();
  for (let index = 0; index < parsed.budgets.length; index += 1) {
    if (budgets.length >= PULSE_MAX_BUDGETS) {
      errors.push(`budget ${index + 1}: at most ${PULSE_MAX_BUDGETS} budgets are supported; record ignored`);
      continue;
    }
    try {
      const record = normalizeBudgetRecord(parsed.budgets[index]);
      if (seen.has(record.id)) throw new Error('duplicate budget id');
      seen.add(record.id);
      budgets.push(record);
    } catch (error) {
      errors.push(`budget ${index + 1}: ${error instanceof Error ? error.message : 'invalid record'}`);
    }
  }
  return { budgets, errors };
}

export function serializeBudgetsFile(budgets) {
  return `${JSON.stringify({ version: 1, budgets }, null, 2)}\n`;
}
