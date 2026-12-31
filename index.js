/**
 * Host half of DeepSeek Pulse.
 *
 * Besides the per-Session projection, the Host owns a local usage ledger,
 * budgets, the dashboard/CSV Remote service and the renderable report tool.
 * Everything stays on this machine; the bundle makes no network request.
 */

import { PulseLedger } from './src/host/ledger.js';
import { DEEPSEEK_PULSE_KEY, deepseekPulseProjection } from './src/host/projection.js';
import { createPulseRemoteService } from './src/host/remote.js';
import { createPulseReportTool } from './src/host/report-tool.js';
import { PULSE_REMOTE_SERVICE_KEY } from './src/shared/pulse-contract.js';

export const inject = ['sessionProjections'];

export async function apply(ctx) {
  await ctx.sessionProjections.register(deepseekPulseProjection);

  const ledger = new PulseLedger();
  await ledger.init();
  ctx.effect(() => () => ledger.dispose(), 'deepseek-pulse: ledger');
  ctx.on('session/created', (session) => {
    ledger.onSessionCreated(session);
  });
  ctx.on('session/event', (session, event) => {
    ledger.onSessionEvent(session, event);
  });

  // The Gateway discovers this provided service through its public
  // typertRemote binding and source-mode method descriptor.
  ctx.provide(PULSE_REMOTE_SERVICE_KEY, createPulseRemoteService({ ledger }));

  ctx.inject(['sessionQuery'], (scope) => {
    ledger.attachQuery(scope.sessionQuery);
  });
  ctx.inject(['tools'], (scope) => {
    scope.effect(
      () => scope.tools.register(createPulseReportTool({ ledger })),
      'deepseek-pulse: report tool',
    );
  });
}

export { DEEPSEEK_PULSE_KEY };
