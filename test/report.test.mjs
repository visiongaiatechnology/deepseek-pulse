import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { buildPulseSnapshot } from '../src/host/analytics.js';
import {
  createReportTranslator,
  escapeHtml,
  renderPulseReport,
} from '../src/host/report.js';
import {
  PULSE_REPORT_TOOL_NAME,
  createPulseReportTool,
} from '../src/host/report-tool.js';
import {
  NOW,
  buildAnalyticsFixture,
} from './pulse-fixtures.mjs';

function payloadFor(overrides = {}, now = NOW) {
  const fixture = buildAnalyticsFixture();
  const { payload, filtered } = buildPulseSnapshot(fixture.snapshot, {
    range: '7d',
    tz: 'UTC',
    scope: 'all',
    sessionId: null,
    ...overrides,
  }, now);
  return { fixture, payload, filtered };
}

async function withTempDir(fn) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'deepseek-pulse-report-'));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('HTML escaping covers text and quoted attribute characters', () => {
  assert.equal(escapeHtml('<a href="x">& \'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp; &#39;&lt;/a&gt;');
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(42), '42');
});

test('the report is self-contained, escaped, script-free and free of remote URLs', () => {
  const { fixture, payload } = payloadFor({ tz: 'UTC' });
  // Replace one root title with executable HTML to prove that every dynamic
  // string is escaped before it reaches the document.
  const hostile = '<script>alert("x")</script> & "quoted"';
  const hostileSnapshot = {
    ...fixture.snapshot,
    sessionMeta: fixture.snapshot.sessionMeta.map((meta) => (
      meta.id === fixture.ids.rootC ? { ...meta, title: hostile } : meta
    )),
  };
  const { payload: hostilePayload } = buildPulseSnapshot(hostileSnapshot, {
    range: '7d', tz: 'UTC', scope: 'all', sessionId: null,
  }, NOW);
  const html = renderPulseReport(hostilePayload, 'en');

  assert.match(html, /^<!doctype html>/);
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /default-src 'none'/);
  assert.match(html, /style-src 'unsafe-inline'/);
  assert.match(html, /img-src data:/);
  assert.match(html, /<img class="mark" src="data:image\/png;base64,/);
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(html, /https?:\/\//i);
  assert.match(html, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt; &amp; &quot;quoted&quot;/);
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /DeepSeek Pulse/);
  assert.match(html, /Main task/);
  assert.match(html, /project-a/);
  assert.match(html, /spend-chart/);
  assert.match(html, /Budgets/);
  assert.match(html, /Monthly budget/);
  assert.match(html, /Daily budget/);
  assert.doesNotMatch(html, /undefined|NaN/);
  assert.match(html, /Generated locally by DeepSeek Pulse/);
  assert.match(html, /Estimated cost/);
  assert.doesNotMatch(html, /<\/?script/);
});

test('report language follows the supplied dictionary and the session tree scope', () => {
  const { fixture } = payloadFor();
  const { payload: tree } = buildPulseSnapshot(fixture.snapshot, {
    range: '7d', tz: 'UTC', scope: 'session', sessionId: fixture.ids.childB,
  }, NOW);
  const german = renderPulseReport(tree, 'de');
  assert.match(german, /Nutzungsbericht/);
  assert.match(german, /Sitzungsbaum/);
  assert.match(german, /Sitzungen in diesem Baum/);
  assert.match(german, /Research/);
  assert.match(german, /Main task/);
  assert.doesNotMatch(german, /=SUM\(1,2\)/);
  assert.match(german, /DeepSeek Pulse/);

  const translator = createReportTranslator('es');
  assert.equal(translator('report.scope'), 'Ámbito');
  assert.equal(translator('dashboard.chart.aria', { total: '$1', count: '2' }),
    'Gráfico de gasto: $1 en 2 intervalos.');
  assert.equal(translator('missing.key'), 'missing.key');
});

test('the report tool writes an HTML report and a CSV export with matching totals', async () => {
  await withTempDir(async (temp) => {
    const fixture = buildAnalyticsFixture();
    const ledger = {
      snapshot: () => fixture.snapshot,
      reportsDir: path.join(temp, 'reports'),
    };
    const tool = createPulseReportTool({ ledger, now: () => NOW });
    assert.equal(tool.name, PULSE_REPORT_TOOL_NAME);
    assert.equal(tool.parameters.additionalProperties, false);
    assert.equal(tool.output.schema.additionalProperties, false);
    assert.deepEqual(tool.parameters.properties.format.enum, ['html', 'csv']);
    assert.ok(tool.output.schema.required.includes('path'));

    const htmlValue = await tool.execute({
      scope: 'all', range: '7d', format: 'html', lang: 'de',
    }, { agent: { session: { id: fixture.ids.rootA } }, signal: new AbortController().signal });
    assert.equal(htmlValue.format, 'html');
    assert.equal(htmlValue.scope, 'all');
    assert.equal(htmlValue.range, '7d');
    assert.equal(htmlValue.lang, 'de');
    assert.equal(htmlValue.sessions, 3);
    assert.equal(htmlValue.entries, 3);
    assert.equal(htmlValue.pricedCalls, 2);
    assert.equal(htmlValue.unpricedCalls, 1);
    assert.equal(htmlValue.costNanoUsd, 1_708_000);
    assert.equal(htmlValue.backfillRunning, false);
    assert.equal(htmlValue.generatedAt, new Date(NOW).toISOString());
    assert.match(htmlValue.path, /pulse-report-20261218T120000Z-[0-9a-f]{6}\.html$/);
    const html = await readFile(htmlValue.path, 'utf8');
    assert.match(html, /^<!doctype html>/);
    assert.match(html, /Nutzungsbericht/);
    assert.match(html, /Tagesausgaben/);
    assert.match(html, /Main task/);
    const rendered = tool.output.render({}, htmlValue);
    assert.equal(rendered.length, 1);
    assert.equal(rendered[0].type, 'text');
    assert.match(rendered[0].text, /Wrote the DeepSeek Pulse report/);
    assert.match(rendered[0].text, /Call present with this path/);
    assert.ok(rendered[0].text.includes(htmlValue.path));

    const csvValue = await tool.execute({
      scope: 'all', range: '7d', format: 'csv', lang: 'en',
    }, { signal: new AbortController().signal });
    assert.equal(csvValue.format, 'csv');
    assert.equal(csvValue.entries, 3);
    assert.equal(csvValue.sessions, 3);
    assert.match(csvValue.path, /pulse-export-20261218T120000Z-[0-9a-f]{6}\.csv$/);
    const csv = await readFile(csvValue.path, 'utf8');
    assert.match(csv, /^\uFEFFtimestamp_utc,local_datetime/);
    assert.match(csv, /"'=SUM\(1,2\)"/);
    assert.equal(csv.split('\r\n').filter((line) => line.length > 0).length, 4);
    const csvRendered = tool.output.render({}, csvValue);
    assert.match(csvRendered[0].text, /Wrote the DeepSeek Pulse CSV export/);
  });
});

test('session-scoped report tool call resolves the current session tree and needs an agent session', async () => {
  await withTempDir(async (temp) => {
    const fixture = buildAnalyticsFixture();
    const ledger = {
      snapshot: () => fixture.snapshot,
      reportsDir: path.join(temp, 'reports'),
    };
    const tool = createPulseReportTool({ ledger, now: () => NOW });
    const value = await tool.execute({
      scope: 'session', range: '7d', format: 'html', lang: 'en',
    }, { agent: { session: { id: fixture.ids.childB } } });
    assert.equal(value.scope, 'session');
    assert.equal(value.sessions, 2);
    assert.equal(value.entries, 2);
    assert.equal(value.unpricedCalls, 0);
    const html = await readFile(value.path, 'utf8');
    assert.match(html, /Sessions in this tree/);
    assert.match(html, /Research/);
    assert.match(html, /Subagent/);
    assert.doesNotMatch(html, /SUM\(1,2\)/);

    await assert.rejects(
      tool.execute({ scope: 'session', format: 'html' }, {}),
      /requires an agent session/,
    );
    await assert.rejects(
      tool.execute({ scope: 'all', format: 'pdf' }, {}),
      /format must be one of/,
    );
    assert.deepEqual(
      tool.parameters.properties.scope.enum,
      ['all', 'session'],
    );
  });
});

test('report payload with no usage still renders an honest empty state', () => {
  const { fixture } = payloadFor();
  const emptySnapshot = {
    ...fixture.snapshot,
    entries: [],
  };
  const { payload } = buildPulseSnapshot(emptySnapshot, {
    range: '7d', tz: 'UTC', scope: 'all', sessionId: null,
  }, NOW);
  const html = renderPulseReport(payload, 'en');
  assert.match(html, /No usage was recorded in this period\./);
  assert.match(html, /No priced calls|No usage/);
  assert.doesNotMatch(html, /<svg class="spend-chart"/);
  assert.doesNotMatch(html, /NaN|undefined/);
});
