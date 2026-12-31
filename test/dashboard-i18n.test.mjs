import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import en from '../src/client/locales/en.js';
import { dictionaries } from '../src/client/dictionary.js';
import { PULSE_LANGS } from '../src/shared/pulse-contract.js';
import { buildPulseSnapshot } from '../src/host/analytics.js';
import { createReportTranslator, escapeHtml, renderPulseReport } from '../src/host/report.js';
import { NOW, buildAnalyticsFixture } from './pulse-fixtures.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCALES = ['zh', 'en', 'ja', 'es', 'fr', 'de', 'ru', 'pt'];

const DASHBOARD_FILES = [
  'src/client/PulseDashboard.jsx',
  'src/client/DashboardChart.jsx',
  'src/client/DashboardBreakdown.jsx',
  'src/client/DashboardBudgets.jsx',
  'src/client/DashboardSessions.jsx',
  'src/client/DashboardCoverage.jsx',
  'src/client/dashboardData.js',
  'src/client/PulseSection.jsx',
  'src/client/index.jsx',
  'src/host/report.js',
  'src/host/report-tool.js',
];

const DYNAMIC_DASHBOARD_KEYS = [
  ...['today', '7d', '30d', 'all'].map((key) => `dashboard.range.${key}`),
  ...['all', 'session'].map((key) => `dashboard.scope.${key}`),
  ...['day', 'week', 'month'].map((key) => `dashboard.chart.${key}`),
  ...['day', 'week', 'month'].map((key) => `dashboard.budget.period.${key}`),
];

function placeholders(text) {
  return [...String(text).matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
}

test('the built-in locale catalog still matches the dashboard contract', () => {
  assert.deepEqual([...LOCALES].sort(), [...PULSE_LANGS].sort());
  assert.deepEqual(Object.keys(dictionaries).sort(), [...LOCALES].sort());
});

test('every literal and dynamic key used by the dashboard and report exists in all eight languages', async () => {
  const used = new Set(DYNAMIC_DASHBOARD_KEYS);
  for (const relative of DASHBOARD_FILES) {
    const text = await readFile(path.join(root, relative), 'utf8');
    for (const match of text.matchAll(/\bt\(\s*['"]([^'"]+)['"]/g)) used.add(match[1]);
    for (const match of text.matchAll(/\btranslate\(\s*['"]([^'"]+)['"]/g)) used.add(match[1]);
  }
  // The report renders range labels through a per-range lookup helper.
  used.add('dashboard.range.today');
  used.add('dashboard.range.7d');
  used.add('dashboard.range.30d');
  used.add('dashboard.range.all');
  // model keys are interpolated by the report and the breakdown cards.
  used.add('models.flash');
  used.add('models.pro');

  for (const key of used) {
    assert.equal(typeof en[key], 'string', `missing English key ${key}`);
    for (const lang of LOCALES) {
      const dictionary = dictionaries[lang];
      assert.equal(typeof dictionary[key], 'string', `missing ${lang} key ${key}`);
      assert.ok(dictionary[key].trim().length > 0, `empty ${lang} key ${key}`);
      assert.doesNotMatch(dictionary[key], /dashboard\.|report\./, `raw key leaked into ${lang}: ${key}`);
      assert.deepEqual(
        placeholders(dictionary[key]),
        placeholders(en[key]),
        `placeholder mismatch in ${lang} for ${key}`,
      );
    }
  }

  for (const key of Object.keys(en).filter((name) => /^(dashboard|report)\./.test(name))) {
    for (const lang of LOCALES) {
      assert.ok(Object.hasOwn(dictionaries[lang], key), `${lang} is missing new key ${key}`);
    }
  }
});

test('the report renders in every language with its localized title and no raw translation keys', () => {
  const { snapshot } = buildAnalyticsFixture();
  const { payload } = buildPulseSnapshot(snapshot, {
    range: '7d', tz: 'UTC', scope: 'all', sessionId: null,
  }, NOW);
  for (const lang of LOCALES) {
    const t = createReportTranslator(lang);
    const html = renderPulseReport(payload, lang);
    assert.match(html, new RegExp(`<html lang="${lang}">`));
    assert.ok(
      html.includes(escapeHtml(t('report.title'))),
      `${lang} report lost its localized title`,
    );
    assert.ok(html.includes(escapeHtml(t('report.scopeAll'))), `${lang} report lost its scope label`);
    assert.match(html, /Main task/);
    assert.doesNotMatch(html, /\b(?:dashboard|report)\.[A-Za-z]/, `${lang} report leaked a raw key`);
    assert.doesNotMatch(html, /undefined|NaN/, `${lang} report contains invalid placeholder text`);
  }
});

test('all eight plugin metadata descriptions mention the dashboard and CSV export', async () => {
  for (const lang of LOCALES) {
    const raw = await readFile(path.join(root, 'locale', `${lang}.json`), 'utf8');
    const metadata = JSON.parse(raw);
    assert.equal(metadata.meta.title, 'DeepSeek Pulse');
    assert.match(metadata.meta.description, /CSV/);
    assert.match(metadata.meta.description, /Pulse/);
    assert.ok(metadata.meta.description.length > 120, `${lang} metadata is too short`);
    assert.doesNotMatch(metadata.meta.description, /dashboard\.|report\./, `${lang} metadata leaked a key`);
  }
});
