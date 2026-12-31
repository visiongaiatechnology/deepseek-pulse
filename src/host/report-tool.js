/**
 * Model-facing tool that writes a renderable Pulse report or CSV export.
 *
 * The tool shares the ledger, analytics and CSV code with the sidebar
 * dashboard, so both views agree on totals and scope. HTML reports are
 * self-contained and can be shown with DSH's `present` tool.
 */

import { randomBytes } from 'node:crypto';
import path from 'node:path';

import { isValidTimeZone, validateReportArgs } from '../shared/pulse-contract.js';
import { buildPulseSnapshot } from './analytics.js';
import { buildPulseCsv } from './csv.js';
import { formatUsd } from '../client/format.js';
import { writeFileAtomic } from './fs-atomic.js';
import { createReportTranslator, renderPulseReport } from './report.js';
import { createZoneClock } from './time.js';

export const PULSE_REPORT_TOOL_NAME = 'deepseek_pulse_report';
const RANGES = ['today', '7d', '30d', 'all'];
const SCOPES = ['all', 'session'];
const FORMATS = ['html', 'csv'];
const LANGS = ['zh', 'en', 'ja', 'es', 'fr', 'de', 'ru', 'pt'];

function hostTimeZone() {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return isValidTimeZone(zone) ? zone : 'UTC';
}

function stampNow(now) {
  return new Date(now).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function outputSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    required: [
      'path', 'format', 'scope', 'range', 'lang', 'sessions', 'entries',
      'pricedCalls', 'unpricedCalls', 'costNanoUsd', 'backfillRunning', 'generatedAt', 'title',
    ],
    properties: {
      path: { type: 'string', description: 'Absolute path of the written report or export file.' },
      format: { type: 'string', enum: FORMATS },
      scope: { type: 'string', enum: SCOPES },
      range: { type: 'string', enum: RANGES },
      lang: { type: 'string', enum: LANGS },
      sessions: { type: 'integer', description: 'Sessions with recorded usage in the reported range and scope.' },
      entries: { type: 'integer', description: 'Billed ledger entries in the reported range and scope.' },
      pricedCalls: { type: 'integer' },
      unpricedCalls: { type: 'integer' },
      costNanoUsd: { type: 'integer', description: 'Estimated list-price cost in billionths of a USD.' },
      backfillRunning: { type: 'boolean' },
      generatedAt: { type: 'string', description: 'ISO timestamp of report generation.' },
      title: { type: 'string' },
    },
  };
}

function toolParameters() {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      scope: {
        type: 'string',
        enum: SCOPES,
        description: 'all (default) reports every recorded session; session reports the current session tree including subagents.',
      },
      range: {
        type: 'string',
        enum: RANGES,
        description: 'Period to include: 30d (default), 7d, today, or all recorded history.',
      },
      format: {
        type: 'string',
        enum: FORMATS,
        description: 'html (default) writes a graphical report; csv writes the underlying ledger rows.',
      },
      lang: {
        type: 'string',
        enum: LANGS,
        description: 'Report language: zh, en (default), ja, es, fr, de, ru, or pt.',
      },
    },
  };
}

function reportTitle(lang, scope, range) {
  const t = createReportTranslator(lang);
  return `${t('report.title')} · ${scope === 'session' ? t('report.scopeSession') : t('report.scopeAll')} · ${t(`dashboard.range.${range}`)}`;
}

function renderToolText(value) {
  const t = createReportTranslator(value.lang);
  const scopeLabel = value.scope === 'session' ? t('report.scopeSession') : t('report.scopeAll');
  const rangeLabel = t(`dashboard.range.${value.range}`);
  const lines = [];
  if (value.format === 'html') {
    lines.push(`Wrote the DeepSeek Pulse report to ${value.path}.`);
    lines.push(`${scopeLabel} · ${rangeLabel} · ${value.entries} ledger entries across ${value.sessions} sessions.`);
    if (value.pricedCalls > 0) {
      lines.push(`Estimated list-price cost: ${formatUsd(value.costNanoUsd, value.lang)}.`);
    } else if (value.entries > 0) {
      lines.push('No priced calls are included in this selection.');
    } else {
      lines.push('No usage was recorded in this selection.');
    }
    if (value.unpricedCalls > 0) lines.push(`${value.unpricedCalls} unpriced calls are counted but excluded from cost.`);
    if (value.backfillRunning) lines.push('The history scan is still running; totals may be incomplete.');
    lines.push('Call present with this path to display the self-contained HTML report.');
  } else {
    lines.push(`Wrote the DeepSeek Pulse CSV export to ${value.path}.`);
    lines.push(`${value.entries} ledger rows across ${value.sessions} sessions (${scopeLabel} · ${rangeLabel}).`);
    if (value.backfillRunning) lines.push('The history scan is still running; the export may be incomplete.');
  }
  return lines.join('\n');
}

/**
 * Build the Portable Tool definition.
 * @param {object} input `{ ledger }` where ledger is a PulseLedger.
 */
export function createPulseReportTool({ ledger, now = () => Date.now() }) {
  return {
    name: PULSE_REPORT_TOOL_NAME,
    host: 'independent',
    description: 'Write a local DeepSeek Pulse usage report from the recorded ledger. HTML (default) renders a self-contained dashboard with spend over time, model/route/session/workspace breakdowns, budget progress and ledger coverage; CSV writes the underlying rows. Returns the absolute file path; call present with the path to display the HTML report. Scope "session" covers the current session and its subagents. Costs are estimates at DeepSeek API list prices, not a bill.',
    parameters: toolParameters(),
    output: {
      schema: outputSchema(),
      render: (_args, value) => [{ type: 'text', text: renderToolText(value) }],
    },
    async execute(rawArgs, exec) {
      const args = validateReportArgs(rawArgs ?? {}, 'deepseek_pulse_report');
      const sessionId = args.scope === 'session'
        ? (typeof exec?.agent?.session?.id === 'string' ? exec.agent.session.id : null)
        : null;
      if (args.scope === 'session' && sessionId === null) {
        throw new Error('deepseek_pulse_report: scope "session" requires an agent session');
      }
      if (exec?.signal?.aborted) throw new Error('deepseek_pulse_report: aborted');
      const generatedAt = now();
      const tz = hostTimeZone();
      const snapshot = ledger.snapshot();
      const { payload, filtered } = buildPulseSnapshot(snapshot, {
        range: args.range,
        tz,
        scope: args.scope,
        sessionId,
      }, generatedAt);
      const title = reportTitle(args.lang, args.scope, args.range);
      const stamp = stampNow(generatedAt);
      const suffix = randomBytes(3).toString('hex');
      let filename;
      let content;
      if (args.format === 'csv') {
        const clock = createZoneClock(tz);
        content = buildPulseCsv(filtered, clock);
        filename = `pulse-export-${stamp}-${suffix}.csv`;
      } else {
        content = renderPulseReport(payload, args.lang);
        filename = `pulse-report-${stamp}-${suffix}.html`;
      }
      const target = path.join(ledger.reportsDir, filename);
      await writeFileAtomic(target, content);
      if (exec?.signal?.aborted) throw new Error('deepseek_pulse_report: aborted');
      return {
        path: target,
        format: args.format,
        scope: args.scope,
        range: args.range,
        lang: args.lang,
        sessions: payload.coverage.range.sessions,
        entries: payload.coverage.range.entries,
        pricedCalls: payload.totals.pricedCalls,
        unpricedCalls: payload.totals.unpricedCalls,
        costNanoUsd: payload.totals.priced.costNanoUsd,
        backfillRunning: payload.coverage.ledger.backfill.running,
        generatedAt: new Date(generatedAt).toISOString(),
        title,
      };
    },
  };
}
