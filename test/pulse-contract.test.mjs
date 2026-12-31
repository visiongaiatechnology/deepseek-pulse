import assert from 'node:assert/strict';
import test from 'node:test';

import {
  PULSE_BUDGET_MAX_NANO_USD,
  PULSE_BUDGET_MIN_NANO_USD,
  PULSE_REMOTE_NAMESPACE,
  PULSE_REMOTE_PACKAGE,
  PULSE_REMOTE_SERVICE_KEY,
  validateBudgetRequest,
  validateDashboardRequest,
  validateRemoveBudgetRequest,
  validateReportArgs,
} from '../src/shared/pulse-contract.js';
import {
  PULSE_REMOTE_CONTRIBUTION,
} from '../src/shared/pulse-remote.js';
import {
  nanoToUsdString,
  parseUsdToNano,
} from '../src/shared/money.js';
import {
  REMOTE_METHOD_MARKER,
  createPulseRemoteService,
  pulseCsvFilename,
} from '../src/host/remote.js';
import { createZoneClock } from '../src/host/time.js';
import { NOW, buildAnalyticsFixture } from './pulse-fixtures.mjs';

test('money parsing accepts dot and comma decimals exactly and rejects ambiguous input', () => {
  assert.equal(parseUsdToNano('10'), 10_000_000_000);
  assert.equal(parseUsdToNano('0.50'), 500_000_000);
  assert.equal(parseUsdToNano('0,50'), 500_000_000);
  assert.equal(parseUsdToNano(' 1.234567891 '), 1_234_567_891);
  assert.equal(parseUsdToNano('0'), 0);
  assert.equal(parseUsdToNano('-1'), null);
  assert.equal(parseUsdToNano('1,000.50'), null);
  assert.equal(parseUsdToNano('abc'), null);
  assert.equal(parseUsdToNano('1.1234567890'), null);
  assert.equal(parseUsdToNano(''), null);
  assert.equal(nanoToUsdString(0), '0.000000000');
  assert.equal(nanoToUsdString(12_345), '0.000012345');
  assert.equal(nanoToUsdString(10_000_000_000), '10.000000000');
  assert.equal(nanoToUsdString(1_234_567_891), '1.234567891');
  assert.throws(() => nanoToUsdString(-1), RangeError);
});

test('dashboard request validation normalizes scope and rejects malformed filters', () => {
  const base = { range: '7d', tz: 'Europe/Berlin', scope: 'all', sessionId: null };
  assert.deepEqual(validateDashboardRequest(base), base);
  assert.deepEqual(validateDashboardRequest({ range: 'all', tz: 'UTC' }), {
    range: 'all', tz: 'UTC', scope: 'all', sessionId: null,
  });
  assert.deepEqual(validateDashboardRequest({
    range: '30d', tz: 'Asia/Shanghai', scope: 'session', sessionId: 'session-1',
  }), {
    range: '30d', tz: 'Asia/Shanghai', scope: 'session', sessionId: 'session-1',
  });
  assert.throws(() => validateDashboardRequest({ ...base, range: '1y' }), /range must be one of/);
  assert.throws(() => validateDashboardRequest({ ...base, tz: 'Not/AZone' }), /valid IANA/);
  assert.throws(() => validateDashboardRequest({ ...base, extra: true }), /unexpected field/);
  assert.throws(() => validateDashboardRequest({ ...base, scope: 'session' }), /sessionId/);
  assert.throws(() => validateDashboardRequest({ ...base, sessionId: 'session-1' }), /sessionId must be null/);
});

test('budget requests enforce exact fields, finite integer limits and clean names', () => {
  assert.deepEqual(validateBudgetRequest({
    name: '  Monthly  ', limitNanoUsd: 25_000_000_000, period: 'month',
  }), {
    name: 'Monthly', limitNanoUsd: 25_000_000_000, period: 'month',
  });
  assert.deepEqual(validateBudgetRequest({
    id: 'b-123', name: 'Monthly', limitNanoUsd: PULSE_BUDGET_MIN_NANO_USD, period: 'day',
  }), {
    id: 'b-123', name: 'Monthly', limitNanoUsd: PULSE_BUDGET_MIN_NANO_USD, period: 'day',
  });
  assert.throws(() => validateBudgetRequest({
    name: 'x', limitNanoUsd: PULSE_BUDGET_MIN_NANO_USD - 1, period: 'day',
  }), /limitNanoUsd/);
  assert.throws(() => validateBudgetRequest({
    name: 'x', limitNanoUsd: PULSE_BUDGET_MAX_NANO_USD + 1, period: 'day',
  }), /limitNanoUsd/);
  assert.throws(() => validateBudgetRequest({
    name: 'x', limitNanoUsd: 1000.5, period: 'day',
  }), /limitNanoUsd/);
  assert.throws(() => validateBudgetRequest({
    name: 'bad\nname', limitNanoUsd: 10_000_000, period: 'day',
  }), /control characters/);
  assert.throws(() => validateBudgetRequest({
    name: 'x', limitNanoUsd: 10_000_000, period: 'year',
  }), /period must be one of/);
  assert.throws(() => validateBudgetRequest({
    id: '../escape', name: 'x', limitNanoUsd: 10_000_000, period: 'day',
  }), /id must contain/);
  assert.deepEqual(validateRemoveBudgetRequest({ id: 'b-123' }), { id: 'b-123' });
  assert.throws(() => validateRemoveBudgetRequest({ id: 'b-123', extra: 1 }), /unexpected field/);
  assert.throws(() => validateRemoveBudgetRequest({ id: '' }), /id must contain/);
});

test('report arguments default to a 30-day all-session English HTML report', () => {
  assert.deepEqual(validateReportArgs(), { scope: 'all', range: '30d', format: 'html', lang: 'en' });
  assert.deepEqual(validateReportArgs({
    scope: 'session', range: 'all', format: 'csv', lang: 'de',
  }), {
    scope: 'session', range: 'all', format: 'csv', lang: 'de',
  });
  assert.throws(() => validateReportArgs({ lang: 'xx' }), /lang must be one of/);
  assert.throws(() => validateReportArgs({ format: 'pdf' }), /format must be one of/);
  assert.throws(() => validateReportArgs({ extra: true }), /unexpected field/);
});

test('the hand-written Client contribution carries strict codecs and the exact Remote contract', () => {
  assert.equal(PULSE_REMOTE_CONTRIBUTION.package, PULSE_REMOTE_PACKAGE);
  const descriptors = PULSE_REMOTE_CONTRIBUTION.descriptors;
  assert.deepEqual(descriptors.map((entry) => entry.method).sort(), [
    'dashboard', 'exportCsv', 'removeBudget', 'setBudget', 'status',
  ]);
  for (const descriptor of descriptors) {
    assert.equal(descriptor.namespace, PULSE_REMOTE_NAMESPACE);
    assert.equal(descriptor.service, PULSE_REMOTE_SERVICE_KEY);
    assert.equal(descriptor.invocation.kind, 'direct');
    assert.equal(descriptor.result.mode, 'strict');
    assert.equal(typeof descriptor.result.create, 'function');
    assert.equal(typeof descriptor.result.create().parse, 'function');
    for (const parameter of descriptor.parameters) {
      assert.equal(parameter.codec.mode, 'strict');
      assert.equal(typeof parameter.codec.create().parse, 'function');
    }
  }
  const dashboard = descriptors.find((entry) => entry.method === 'dashboard');
  assert.equal(dashboard.parameters.length, 1);
  assert.equal(dashboard.parameters[0].wire, 'request');
  assert.throws(() => dashboard.parameters[0].codec.create().parse({ range: 'nope' }), /range/);
  const status = descriptors.find((entry) => entry.method === 'status');
  assert.equal(status.parameters.length, 0);
});

test('the Host service exposes the matching typertRemote binding and source method markers', () => {
  const fixture = buildAnalyticsFixture();
  const fakeLedger = { snapshot: () => fixture.snapshot };
  const service = createPulseRemoteService({ ledger: fakeLedger, now: () => NOW });
  assert.equal(service.typertRemote.service, service);
  assert.equal(service.typertRemote.serviceKey, PULSE_REMOTE_SERVICE_KEY);
  assert.equal(service.typertRemote.namespace, PULSE_REMOTE_NAMESPACE);
  const marker = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(service), REMOTE_METHOD_MARKER)?.value;
  assert.equal(marker.version, 1);
  assert.deepEqual(marker.methods.map((entry) => entry.method).sort(), [
    'dashboard', 'exportCsv', 'removeBudget', 'setBudget', 'status',
  ]);
});

test('the Host Remote methods return the aggregated dashboard and CSV result', async () => {
  const fixture = buildAnalyticsFixture();
  const fakeLedger = { snapshot: () => fixture.snapshot };
  const service = createPulseRemoteService({ ledger: fakeLedger, now: () => NOW });
  const request = { range: '7d', tz: 'UTC', scope: 'all', sessionId: null };

  const dashboard = await service.dashboard(request);
  assert.equal(dashboard.totals.calls, 3);
  assert.equal(dashboard.totals.pricedCalls, 2);
  assert.equal(dashboard.totals.unpricedCalls, 1);
  assert.equal(dashboard.totals.priced.costNanoUsd, 1_708_000);
  assert.equal(dashboard.sessionGroupCount, 2);
  assert.equal(dashboard.sessionRowCount, 3);
  assert.equal(dashboard.budgetRows, undefined);
  assert.equal(dashboard.budgets.find((budget) => budget.id === 'b-month').state, 'warning');
  assert.equal(dashboard.budgets.find((budget) => budget.id === 'b-month').remainingNanoUsd, 292_000);
  assert.equal(dashboard.budgets.find((budget) => budget.id === 'b-day').state, 'over');
  assert.equal(dashboard.budgets.find((budget) => budget.id === 'b-day').overNanoUsd, 64_000);

  const csv = await service.exportCsv(request);
  assert.match(csv.filename, /^deepseek-pulse-all-\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.csv$/);
  assert.equal(csv.rows, 3);
  assert.match(csv.content, /^\uFEFFtimestamp_utc,local_datetime/);
  assert.match(csv.content, /'=SUM\(1,2\)/);

  const status = await service.status();
  assert.equal(status.entries, 3);
  assert.equal(status.sessions, 3);
  assert.equal(status.backfill.total, 3);
  assert.equal(status.backfills, undefined);
});

test('CSV filenames strip the session prefix and never produce a double hyphen', () => {
  const clock = createZoneClock('UTC');
  const range = {
    from: Date.parse('2026-12-31T00:00:00Z'),
    to: Date.parse('2027-01-01T00:00:00Z'),
  };
  assert.equal(pulseCsvFilename({
    scope: { id: 'session', rootSessionId: 'session-d047a93e-e192-434a-8608-3807833a1695' },
    range,
  }, clock), 'deepseek-pulse-session-d047a93e-2026-12-31_2026-12-31.csv');
  assert.equal(pulseCsvFilename({
    scope: { id: 'all' },
    range,
  }, clock), 'deepseek-pulse-all-2026-12-31_2026-12-31.csv');
  assert.equal(pulseCsvFilename({
    scope: { id: 'session', rootSessionId: 'root-aaa' },
    range,
  }, clock), 'deepseek-pulse-session-rootaaa-2026-12-31_2026-12-31.csv');
});
