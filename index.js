/**
 * Host half of DeepSeek Pulse.
 *
 * The projection is the only Host work: it prices committed DeepSeek usage
 * samples at the tariff that applied when the sample was recorded. The Web
 * half renders the always-visible status pill and its detail dialog.
 */

import { DEEPSEEK_PULSE_KEY, deepseekPulseProjection } from './src/host/projection.js';

export const inject = ['sessionProjections'];

export async function apply(ctx) {
  await ctx.sessionProjections.register(deepseekPulseProjection);
}

export { DEEPSEEK_PULSE_KEY };
