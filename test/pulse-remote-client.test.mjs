import assert from 'node:assert/strict';
import test from 'node:test';

import { PULSE_REMOTE_CONTRIBUTION, createPulseRemoteClient } from '../src/client/pulseRemote.js';
import { buildPulseSnapshot } from '../src/host/analytics.js';
import { NOW, buildAnalyticsFixture } from './pulse-fixtures.mjs';

function createFakeContext() {
  const fixture = buildAnalyticsFixture();
  let service;
  let mountCount = 0;
  const ctx = {
    remote: {
      $mount(contribution) {
        mountCount += 1;
        assert.equal(contribution, PULSE_REMOTE_CONTRIBUTION);
        service = {
          async dashboard(request) {
            const { payload } = buildPulseSnapshot(fixture.snapshot, request, NOW);
            return { ok: true, value: payload };
          },
          async setBudget() {
            return { ok: false, error: { code: 'test/denied', message: 'denied by test' } };
          },
          async removeBudget() {
            return { ok: true, value: { removed: true, budgets: [] } };
          },
        };
        return Promise.resolve(async () => { service = undefined; });
      },
      // Reproduces Cordis's guard for a namespace that was not declared in inject.
      get deepseekPulse() {
        throw new Error('cannot get property "remote:deepseekPulse" without inject');
      },
    },
    get(name) {
      return name === 'remote:deepseekPulse' ? service : undefined;
    },
  };
  return { ctx, mountCount: () => mountCount };
}

test('the dashboard client mounts its contribution before resolving the namespace', async () => {
  const { ctx, mountCount } = createFakeContext();
  const client = createPulseRemoteClient(ctx);
  const request = { range: '7d', tz: 'UTC', scope: 'all', sessionId: null };

  const payload = await client.dashboard(request);
  assert.equal(mountCount(), 1);
  assert.equal(payload.version, 1);
  assert.equal(payload.totals.calls, 3);

  const again = await client.dashboard(request);
  assert.equal(mountCount(), 1, 'the namespace mount is shared across calls');
  assert.equal(again.totals.calls, 3);
});

test('the dashboard client validates requests before mounting and propagates Remote failures', async () => {
  const { ctx, mountCount } = createFakeContext();
  const client = createPulseRemoteClient(ctx);

  await assert.rejects(
    () => client.setBudget({ name: 'QA', limitNanoUsd: 1, period: 'month' }),
    /limitNanoUsd/,
  );
  assert.equal(mountCount(), 0, 'an invalid request never reaches the mount');

  await assert.rejects(
    () => client.setBudget({ name: 'QA', limitNanoUsd: 10_000_000, period: 'month' }),
    (error) => error.message === 'denied by test' && error.code === 'test/denied',
  );
  assert.equal(mountCount(), 1);
});
