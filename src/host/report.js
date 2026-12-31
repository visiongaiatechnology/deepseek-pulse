/**
 * Self-contained HTML usage report for DeepSeek Pulse.
 *
 * The artifact is written locally by the report tool and can be opened in the
 * DSH document preview, a browser, or printed. It uses inline CSS, inline SVG
 * and one embedded PNG emblem — no scripts, fonts, remote images, or network
 * requests.
 */

import { readFileSync } from 'node:fs';

import { dictionaries } from '../client/dictionary.js';
import {
  formatCompactTokens,
  formatInteger,
  formatLocalDateTime,
  formatPercent,
  formatUsd,
} from '../client/format.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_CELL_TEXT = 120;
const PULSE_EMBLEM_DATA_URI = `data:image/png;base64,${readFileSync(
  new URL('../../assets/deepseek-pulse-mark.png', import.meta.url),
).toString('base64')}`;

/** Escape one value for text and quoted attribute positions. */
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

/** Build the report's translate function from the shared client dictionaries. */
export function createReportTranslator(lang) {
  const dictionary = dictionaries[lang] ?? dictionaries.en;
  return (key, variables = {}) => {
    const template = dictionary[key] ?? dictionaries.en[key] ?? key;
    return template.replace(/\{(\w+)\}/g, (match, name) => (
      Object.hasOwn(variables, name) ? String(variables[name]) : match
    ));
  };
}

function pad(value) {
  return String(value).padStart(2, '0');
}

function sumTokens(tokens) {
  return tokens.uncachedInputTokens + tokens.cacheReadTokens + tokens.cacheWriteTokens + tokens.outputTokens;
}

function hasPriced(totals) {
  return totals.pricedCalls > 0;
}

function costText(totals, lang) {
  return hasPriced(totals) ? formatUsd(totals.priced.costNanoUsd, lang) : '—';
}

function integerText(value, lang) {
  return formatInteger(value, lang);
}

function sharePercent(numerator, denominator, lang) {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) return '0%';
  return `${Math.max(0, Math.min(100, (numerator / denominator) * 100)).toFixed(1)}%`;
}

function clampText(value, max = MAX_CELL_TEXT) {
  const text = String(value ?? '');
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function bucketDateLabel(bucket, granularity, lang, long = false) {
  const date = new Date(`${bucket.key}T12:00:00Z`);
  if (granularity === 'month') {
    return new Intl.DateTimeFormat(lang, {
      month: long ? 'long' : 'short', year: 'numeric', timeZone: 'UTC',
    }).format(date);
  }
  return new Intl.DateTimeFormat(lang, {
    day: '2-digit', month: long ? 'long' : 'short', year: long ? 'numeric' : undefined, timeZone: 'UTC',
  }).format(date);
}

function compactUsd(nanoUsd, lang) {
  return new Intl.NumberFormat(lang, {
    style: 'currency',
    currency: 'USD',
    currencyDisplay: 'narrowSymbol',
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(nanoUsd / 1_000_000_000);
}

function reportRangeLabel(payload, lang, t) {
  const rangeKey = `dashboard.range.${payload.range.id}`;
  return t(rangeKey);
}

function reportPeriodText(payload, lang) {
  const from = new Intl.DateTimeFormat(lang, {
    day: '2-digit', month: 'short', year: 'numeric', timeZone: payload.range.tz,
  }).format(new Date(payload.range.from));
  const to = new Intl.DateTimeFormat(lang, {
    day: '2-digit', month: 'short', year: 'numeric', timeZone: payload.range.tz,
  }).format(new Date(Math.max(payload.range.from, payload.range.to - 1)));
  return from === to ? from : `${from} – ${to}`;
}

function renderMark() {
  return `<img class="mark" src="${PULSE_EMBLEM_DATA_URI}" width="30" height="30" alt="" aria-hidden="true">`;
}

function renderBarChart(payload, lang, t) {
  const buckets = payload.buckets;
  const granularity = payload.range.granularity;
  const total = payload.totals.priced.costNanoUsd;
  if (buckets.length === 0) return '';
  const maxCost = Math.max(1, ...buckets.map((bucket) => bucket.totals.priced.costNanoUsd));
  const width = 1040;
  const height = 296;
  const padding = { top: 22, right: 18, bottom: 46, left: 70 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const slot = plotWidth / buckets.length;
  const barWidth = Math.max(2, Math.min(48, slot * 0.62));
  const baseline = padding.top + plotHeight;
  const gridCount = 4;
  const accent = 'var(--offpeak)';
  const peak = 'var(--peak)';
  const parts = [];
  parts.push(`<svg class="spend-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(t('dashboard.chart.aria', { total: formatUsd(total, lang), count: integerText(buckets.length, lang) }))}">`);
  parts.push(`<title>${escapeHtml(t('dashboard.chart.aria', { total: formatUsd(total, lang), count: integerText(buckets.length, lang) }))}</title>`);
  for (let grid = 0; grid <= gridCount; grid += 1) {
    const value = (maxCost / gridCount) * grid;
    const y = baseline - (plotHeight * grid) / gridCount;
    parts.push(`<line x1="${padding.left}" y1="${y.toFixed(1)}" x2="${width - padding.right}" y2="${y.toFixed(1)}" class="grid"${grid === 0 ? ' data-strong="true"' : ''}/>`);
    parts.push(`<text x="${padding.left - 12}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="axis">${escapeHtml(compactUsd(value, lang))}</text>`);
  }
  buckets.forEach((bucket, index) => {
    const x = padding.left + index * slot + (slot - barWidth) / 2;
    const bucketCost = bucket.totals.priced.costNanoUsd;
    const offPeak = bucket.costByBand?.offPeak ?? 0;
    const peakCost = bucket.costByBand?.peak ?? 0;
    const totalHeight = maxCost > 0 ? (bucketCost / maxCost) * plotHeight : 0;
    const offHeight = maxCost > 0 ? (offPeak / maxCost) * plotHeight : 0;
    const peakHeight = Math.max(0, totalHeight - offHeight);
    const label = bucketDateLabel(bucket, granularity, lang, true);
    const title = `${label} · ${formatUsd(bucketCost, lang)} · ${integerText(bucket.totals.calls, lang)}`;
    parts.push(`<g class="bar"><title>${escapeHtml(title)}</title>`);
    if (bucketCost > 0) {
      const offY = baseline - offHeight;
      const peakY = offY - peakHeight;
      if (offHeight > 0) parts.push(`<rect x="${x.toFixed(1)}" y="${offY.toFixed(1)}" width="${barWidth.toFixed(1)}" height="${Math.max(0.8, offHeight).toFixed(1)}" rx="${Math.min(4, barWidth / 2).toFixed(1)}" fill="${accent}"/>`);
      if (peakHeight > 0) parts.push(`<rect x="${x.toFixed(1)}" y="${peakY.toFixed(1)}" width="${barWidth.toFixed(1)}" height="${Math.max(0.8, peakHeight).toFixed(1)}" rx="${Math.min(4, barWidth / 2).toFixed(1)}" fill="${peak}"/>`);
      if (peakCost + offPeak === 0 && bucketCost > 0) parts.push(`<rect x="${x.toFixed(1)}" y="${(baseline - totalHeight).toFixed(1)}" width="${barWidth.toFixed(1)}" height="${Math.max(0.8, totalHeight).toFixed(1)}" rx="${Math.min(4, barWidth / 2).toFixed(1)}" fill="${accent}"/>`);
    } else {
      parts.push(`<rect x="${x.toFixed(1)}" y="${(baseline - 1).toFixed(1)}" width="${barWidth.toFixed(1)}" height="1" rx="0.5" fill="var(--muted)"/>`);
    }
    parts.push('</g>');
  });
  const maxLabels = 9;
  const labelIndexes = new Set();
  if (buckets.length <= maxLabels) {
    for (let index = 0; index < buckets.length; index += 1) labelIndexes.add(index);
  } else {
    for (let step = 0; step < maxLabels; step += 1) {
      labelIndexes.add(Math.round((step * (buckets.length - 1)) / (maxLabels - 1)));
    }
  }
  for (const index of [...labelIndexes].sort((a, b) => a - b)) {
    const bucket = buckets[index];
    const x = padding.left + index * slot + slot / 2;
    const label = bucketDateLabel(bucket, granularity, lang, false);
    const anchor = index === 0 ? 'start' : index === buckets.length - 1 ? 'end' : 'middle';
    parts.push(`<text x="${x.toFixed(1)}" y="${(baseline + 26).toFixed(1)}" text-anchor="${anchor}" class="axis">${escapeHtml(label)}</text>`);
  }
  parts.push('</svg>');
  return parts.join('');
}

function renderBucketTable(payload, lang, t) {
  const rows = payload.buckets.map((bucket) => {
    const label = bucketDateLabel(bucket, payload.range.granularity, lang, true);
    return `<tr><td>${escapeHtml(label)}</td><td class="num">${escapeHtml(integerText(bucket.totals.calls, lang))}</td>`
      + `<td class="num">${escapeHtml(formatUsd(bucket.totals.priced.costNanoUsd, lang))}</td></tr>`;
  }).join('');
  return `<details class="data-table"><summary>${escapeHtml(t('dashboard.chart.table'))}</summary>`
    + `<div class="table-wrap"><table><thead><tr><th>${escapeHtml(t('dashboard.chart.date'))}</th>`
    + `<th class="num">${escapeHtml(t('dashboard.calls'))}</th><th class="num">${escapeHtml(t('usage.cost'))}</th></tr></thead>`
    + `<tbody>${rows}</tbody></table></div></details>`;
}

function renderModelRows(payload, lang, t) {
  const totals = payload.totals;
  const rows = [];
  for (const key of ['flash', 'pro']) {
    const model = totals.byModel[key];
    if (model.calls === 0) continue;
    const label = t(`models.${key}`);
    const share = totals.priced.costNanoUsd > 0 ? (model.costNanoUsd / totals.priced.costNanoUsd) * 100 : 0;
    rows.push(`<div class="model-row"><div class="model-head"><span class="model-name"><i class="dot" data-kind="${key}"></i>${escapeHtml(label)}</span>`
      + `<span class="model-cost">${escapeHtml(formatUsd(model.costNanoUsd, lang))}</span></div>`
      + `<div class="meter"><i style="width:${Math.max(0, Math.min(100, share)).toFixed(1)}%"></i></div>`
      + `<div class="model-meta"><span>${escapeHtml(t('models.calls', { calls: integerText(model.calls, lang) }))}</span>`
      + `<span>${escapeHtml(formatCompactTokens(sumTokens(model), lang))} ${escapeHtml(t('usage.tokens'))}</span></div></div>`);
  }
  if (totals.unpricedCalls > 0) {
    rows.push(`<div class="model-row unpriced"><div class="model-head"><span class="model-name"><i class="dot" data-kind="unpriced"></i>${escapeHtml(t('dashboard.unpricedShort'))}</span>`
      + `<span class="model-cost">—</span></div>`
      + `<div class="model-meta"><span>${escapeHtml(t('models.calls', { calls: integerText(totals.unpricedCalls, lang) }))}</span>`
      + `<span>${escapeHtml(formatCompactTokens(sumTokens(totals.unpriced), lang))} ${escapeHtml(t('usage.tokens'))}</span></div></div>`);
  }
  return rows.join('');
}

function renderBudgetRows(payload, lang, t) {
  if (payload.budgets.length === 0) return '';
  const rows = payload.budgets.map((budget) => {
    const ratio = Math.max(0, budget.ratio);
    const percent = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 0 }).format(ratio);
    const width = Math.max(0, Math.min(100, ratio * 100));
    const period = budget.period === 'total' ? t('dashboard.range.all') : t(`dashboard.budget.period.${budget.period}`);
    const state = budget.state;
    return `<div class="budget" data-state="${escapeHtml(state)}">`
      + `<div class="budget-head"><span class="budget-name">${escapeHtml(clampText(budget.name, 80))}</span>`
      + `<span class="budget-period">${escapeHtml(period)}</span></div>`
      + `<div class="budget-line"><strong>${escapeHtml(t('dashboard.budget.spent', { spent: formatUsd(budget.spentNanoUsd, lang), limit: formatUsd(budget.limitNanoUsd, lang) }))}</strong>`
      + `<span>${escapeHtml(percent)}</span></div>`
      + `<div class="meter budget-meter"><i style="width:${width.toFixed(1)}%"></i></div>`
      + `<div class="budget-foot">${escapeHtml(state === 'over'
        ? t('dashboard.budget.over', { amount: formatUsd(budget.overNanoUsd, lang) })
        : t('dashboard.budget.remaining', { amount: formatUsd(budget.remainingNanoUsd, lang) }))}`
      + `${budget.unpricedCalls > 0 ? ` · ${escapeHtml(t('dashboard.unpricedShort'))}: ${escapeHtml(integerText(budget.unpricedCalls, lang))}` : ''}</div>`
      + '</div>';
  }).join('');
  return `<section class="card"><div class="card-head"><h2>${escapeHtml(t('dashboard.budgets'))}</h2>`
    + `<span class="card-meta">${escapeHtml(t('dashboard.budget.note'))}</span></div>${rows}</section>`;
}

function sessionTitle(row, t) {
  const title = typeof row.title === 'string' && row.title.trim().length > 0 ? row.title.trim() : null;
  return title ?? t('dashboard.session.unknown');
}

function renderSessionSection(payload, lang, t) {
  const isTree = payload.scope.id === 'session';
  const list = isTree ? payload.sessionRows : payload.sessionGroups;
  const totalCount = isTree ? payload.sessionRowCount : payload.sessionGroupCount;
  if (list.length === 0) return '';
  const shown = list.slice(0, 12);
  const totalCost = payload.totals.priced.costNanoUsd;
  const rows = shown.map((row, index) => {
    const cost = costText(row.totals, lang);
    const share = totalCost > 0 ? (row.totals.priced.costNanoUsd / totalCost) * 100 : 0;
    const title = escapeHtml(clampText(sessionTitle(row, t), 90));
    const workspace = row.workspaceLabel ? escapeHtml(clampText(row.workspaceLabel, 40)) : escapeHtml(t('dashboard.workspace.unknown'));
    const tag = isTree
      ? (row.isSubagent ? `<span class="tag">${escapeHtml(t('dashboard.session.subagent'))}</span>` : '')
      : (row.subagentSessionCount > 0 ? `<span class="tag">${escapeHtml(t('dashboard.session.subagents', { count: integerText(row.subagentSessionCount, lang) }))}</span>` : '');
    return `<tr><td class="rank">${index + 1}</td><td><div class="session-title">${title}${tag}</div>`
      + `<div class="session-workspace">${workspace}</div></td>`
      + `<td class="num">${escapeHtml(integerText(row.totals.calls, lang))}</td>`
      + `<td class="num strong">${escapeHtml(cost)}</td>`
      + `<td class="share-cell"><div class="share"><i style="width:${Math.max(0, Math.min(100, share)).toFixed(1)}%"></i></div><span>${escapeHtml(sharePercent(row.totals.priced.costNanoUsd, totalCost, lang))}</span></td></tr>`;
  }).join('');
  const more = totalCount - shown.length;
  const heading = isTree ? t('dashboard.sessions.tree') : t('dashboard.sessions');
  return `<section class="card"><div class="card-head"><h2>${escapeHtml(heading)}</h2></div>`
    + `<div class="table-wrap"><table><thead><tr><th></th><th>${escapeHtml(t('report.colSession'))} / ${escapeHtml(t('report.colWorkspace'))}</th>`
    + `<th class="num">${escapeHtml(t('dashboard.calls'))}</th><th class="num">${escapeHtml(t('usage.cost'))}</th><th>${escapeHtml(t('report.colShare'))}</th></tr></thead>`
    + `<tbody>${rows}</tbody></table></div>`
    + (more > 0 ? `<p class="more">${escapeHtml(t('report.more', { count: integerText(more, lang) }))}</p>` : '')
    + '</section>';
}

function renderRouteSection(payload, lang, t) {
  if (payload.routes.length === 0) return '';
  const shown = payload.routes.slice(0, 10);
  const totalCost = payload.totals.priced.costNanoUsd;
  const rows = shown.map((route) => {
    const routeName = route.provider !== null || route.model !== null
      ? `${route.provider ?? '—'} / ${route.model ?? '—'}`
      : t('dashboard.routes.unknown');
    const cost = costText(route.totals, lang);
    return `<tr><td><span class="route-name">${escapeHtml(clampText(routeName, 90))}</span>`
      + (route.modelKey ? `<span class="route-model">${escapeHtml(t(`models.${route.modelKey}`))}</span>` : '')
      + `</td><td class="num">${escapeHtml(integerText(route.totals.calls, lang))}</td>`
      + `<td class="num strong">${escapeHtml(cost)}</td>`
      + `<td class="share-cell"><div class="share"><i style="width:${Math.max(0, Math.min(100, totalCost > 0 ? (route.totals.priced.costNanoUsd / totalCost) * 100 : 0)).toFixed(1)}%"></i></div></td></tr>`;
  }).join('');
  const more = payload.routeCount - shown.length;
  return `<section class="card"><div class="card-head"><h2>${escapeHtml(t('dashboard.routes'))}</h2></div>`
    + `<div class="table-wrap"><table><thead><tr><th>${escapeHtml(t('report.colRoute'))}</th>`
    + `<th class="num">${escapeHtml(t('dashboard.calls'))}</th><th class="num">${escapeHtml(t('usage.cost'))}</th><th></th></tr></thead>`
    + `<tbody>${rows}</tbody></table></div>`
    + (more > 0 ? `<p class="more">${escapeHtml(t('report.more', { count: integerText(more, lang) }))}</p>` : '')
    + '</section>';
}

function renderWorkspaceSection(payload, lang, t) {
  if (payload.workspaces.length === 0) return '';
  const shown = payload.workspaces.slice(0, 8);
  const rows = shown.map((workspace) => {
    const label = workspace.workspaceLabel ? workspace.workspaceLabel : t('dashboard.workspace.unknown');
    return `<tr><td><span class="route-name">${escapeHtml(clampText(label, 80))}</span>`
      + `<span class="route-model">${escapeHtml(clampText(workspace.workspaceId ?? '', 80))}</span></td>`
      + `<td class="num">${escapeHtml(integerText(workspace.sessions, lang))}</td>`
      + `<td class="num">${escapeHtml(integerText(workspace.totals.calls, lang))}</td>`
      + `<td class="num strong">${escapeHtml(costText(workspace.totals, lang))}</td></tr>`;
  }).join('');
  const more = payload.workspaceCount - shown.length;
  return `<section class="card"><div class="card-head"><h2>${escapeHtml(t('dashboard.workspaces'))}</h2></div>`
    + `<div class="table-wrap"><table><thead><tr><th>${escapeHtml(t('report.colWorkspace'))}</th>`
    + `<th class="num">${escapeHtml(t('report.colSessions'))}</th><th class="num">${escapeHtml(t('dashboard.calls'))}</th>`
    + `<th class="num">${escapeHtml(t('usage.cost'))}</th></tr></thead><tbody>${rows}</tbody></table></div>`
    + (more > 0 ? `<p class="more">${escapeHtml(t('report.more', { count: integerText(more, lang) }))}</p>` : '')
    + '</section>';
}

function renderCacheSection(payload, lang, t) {
  const totals = payload.totals;
  const priced = totals.priced;
  const pricedInput = priced.uncachedInputTokens + priced.cacheReadTokens + priced.cacheWriteTokens;
  const hitRate = formatPercent(priced.cacheReadTokens, pricedInput, lang) ?? '—';
  const hitShare = pricedInput > 0 ? (priced.cacheReadTokens / pricedInput) * 100 : 0;
  const maxTokens = Math.max(1, pricedInput, sumTokens(totals.unpriced));
  const inputWidth = (pricedInput / maxTokens) * 100;
  const unpricedWidth = (sumTokens(totals.unpriced) / maxTokens) * 100;
  return `<section class="card"><div class="card-head"><h2>${escapeHtml(t('usage.title'))}</h2>`
    + `<span class="card-meta">${escapeHtml(t('cost.withoutCache', { amount: formatUsd(priced.baselineCostNanoUsd, lang) }))}</span></div>`
    + `<div class="cache-grid"><div class="cache-stat"><span>${escapeHtml(t('cost.cacheSaved'))}</span><strong data-tone="good">${escapeHtml(formatUsd(priced.cacheSavingsNanoUsd, lang))}</strong></div>`
    + `<div class="cache-stat"><span>${escapeHtml(t('cost.cacheHitRate'))}</span><strong>${escapeHtml(hitRate)}</strong>`
    + `<div class="meter"><i class="good" style="width:${hitShare.toFixed(1)}%"></i></div></div></div>`
    + `<div class="token-lines">`
    + `<div class="token-line"><span>${escapeHtml(t('usage.cacheHit'))}</span><div class="meter"><i class="good" style="width:${Math.max(0, Math.min(100, pricedInput > 0 ? (priced.cacheReadTokens / maxTokens) * 100 : 0)).toFixed(1)}%"></i></div><strong>${escapeHtml(integerText(priced.cacheReadTokens, lang))}</strong></div>`
    + `<div class="token-line"><span>${escapeHtml(t('usage.cacheMiss'))}</span><div class="meter"><i class="time" style="width:${Math.max(0, Math.min(100, pricedInput > 0 ? ((priced.uncachedInputTokens + priced.cacheWriteTokens) / maxTokens) * 100 : 0)).toFixed(1)}%"></i></div><strong>${escapeHtml(integerText(priced.uncachedInputTokens + priced.cacheWriteTokens, lang))}</strong></div>`
    + `<div class="token-line"><span>${escapeHtml(t('usage.output'))}</span><div class="meter"><i class="out" style="width:${Math.max(0, Math.min(100, (priced.outputTokens / maxTokens) * 100)).toFixed(1)}%"></i></div><strong>${escapeHtml(integerText(priced.outputTokens, lang))}</strong></div>`
    + (totals.unpricedCalls > 0 ? `<div class="token-line"><span>${escapeHtml(t('dashboard.unpricedShort'))}</span><div class="meter"><i class="muted" style="width:${unpricedWidth.toFixed(1)}%"></i></div><strong>${escapeHtml(integerText(sumTokens(totals.unpriced), lang))}</strong></div>` : '')
    + `</div>`
    + `<div class="split-row"><div><span class="mini-label">${escapeHtml(t('dashboard.peakMix'))}</span><span class="mini-value">${escapeHtml(t('dashboard.peakMixValue', { peak: integerText(totals.peakCalls, lang), offPeak: integerText(totals.offPeakCalls, lang) }))}</span></div>`
    + `<div class="split-bar"><i class="peak" style="width:${Math.max(0, Math.min(100, totals.pricedCalls > 0 ? (totals.peakCalls / totals.pricedCalls) * 100 : 0)).toFixed(1)}%"></i><i class="offpeak" style="width:${Math.max(0, Math.min(100, totals.pricedCalls > 0 ? (totals.offPeakCalls / totals.pricedCalls) * 100 : 0)).toFixed(1)}%"></i></div></div>`
    + `</section>`;
}

function renderCoverage(payload, lang, t) {
  const { coverage } = payload;
  const backfill = coverage.ledger.backfill;
  const skipped = (coverage.ledger.budgetErrors?.length ?? 0) + (coverage.ledger.loadErrors?.length ?? 0);
  let backfillLine = '';
  if (backfill.running) backfillLine = t('report.backfillRunning', { done: integerText(backfill.done, lang), total: integerText(backfill.total, lang) });
  else if (backfill.attached) backfillLine = t('report.backfillDone');
  else backfillLine = t('dashboard.coverage.backfillPending');
  const errors = backfill.errorCount > 0
    ? `<p class="warning">${escapeHtml(t('report.backfillErrors', { count: integerText(backfill.errorCount, lang) }))}</p>` : '';
  const skippedLine = skipped > 0
    ? `<p class="warning">${escapeHtml(t('dashboard.coverage.skipped', { count: integerText(skipped, lang) }))}</p>` : '';
  return `<section class="card coverage"><div class="card-head"><h2>${escapeHtml(t('dashboard.coverage'))}</h2>`
    + `<span class="card-meta">${escapeHtml(t('dashboard.coverage.timezone', { tz: payload.range.tz }))}</span></div>`
    + `<p class="coverage-line">${escapeHtml(t('report.coverageLine', { sessions: integerText(coverage.range.sessions, lang), calls: integerText(payload.totals.calls, lang), entries: integerText(coverage.range.entries, lang) }))}</p>`
    + `<p class="coverage-sub">${escapeHtml(backfillLine)}</p>${errors}${skippedLine}`
    + `<p class="coverage-sub">${escapeHtml(t('report.generated', { time: formatLocalDateTime(payload.generatedAt, lang) }))}</p>`
    + '</section>';
}

const REPORT_CSS = `
:root {
  color-scheme: dark light;
  --bg: #070b14;
  --bg-2: #0d1423;
  --ink: #eef3ff;
  --ink-2: #a8b4cc;
  --ink-3: #7c8aa5;
  --card: rgba(255,255,255,0.045);
  --card-2: rgba(255,255,255,0.028);
  --line: rgba(255,255,255,0.095);
  --line-2: rgba(255,255,255,0.06);
  --accent: #67e7d5;
  --accent-2: #7fb2ff;
  --peak: #f5b65a;
  --offpeak: #55d6a6;
  --flash: #6ea8ff;
  --pro: #b895ff;
  --good: #55d6a6;
  --warn: #f5b65a;
  --error: #ff8090;
  --muted: #53617c;
  --shadow: 0 40px 80px -52px rgba(0,0,0,0.85);
}
@media (prefers-color-scheme: light) {
  :root {
    --bg: #f2f6fb;
    --bg-2: #e8eef8;
    --ink: #132035;
    --ink-2: #4d5b73;
    --ink-3: #6d7b92;
    --card: rgba(255,255,255,0.78);
    --card-2: rgba(255,255,255,0.5);
    --line: rgba(19,32,53,0.12);
    --line-2: rgba(19,32,53,0.07);
    --accent: #0a8f82;
    --accent-2: #356bd8;
    --peak: #b36408;
    --offpeak: #0d8f62;
    --flash: #2f65cc;
    --pro: #7a4bd0;
    --good: #0d8f62;
    --warn: #b36408;
    --error: #c0354d;
    --muted: #a8b3c5;
    --shadow: 0 28px 60px -44px rgba(20,40,80,0.35);
  }
}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body {
  margin: 0;
  color: var(--ink);
  background:
    radial-gradient(1100px 600px at 88% -10%, color-mix(in srgb, var(--accent) 16%, transparent), transparent 65%),
    radial-gradient(900px 520px at 4% 4%, color-mix(in srgb, var(--accent-2) 15%, transparent), transparent 62%),
    linear-gradient(165deg, var(--bg) 0%, var(--bg-2) 100%);
  background-attachment: fixed;
  font-family: "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, "Noto Sans", sans-serif;
  font-size: 14px;
  line-height: 1.55;
  -webkit-font-smoothing: antialiased;
}
.shell { width: min(1180px, calc(100% - 40px)); margin: 0 auto; padding: 34px 0 54px; }
.hero {
  position: relative; overflow: hidden; border-radius: 30px; padding: 30px 32px 28px;
  border: 1px solid var(--line);
  background:
    linear-gradient(140deg, color-mix(in srgb, var(--accent) 12%, transparent) 0%, transparent 38%),
    linear-gradient(160deg, color-mix(in srgb, var(--card) 100%, transparent) 0%, var(--card-2) 100%);
  box-shadow: var(--shadow), inset 0 1px 0 rgba(255,255,255,0.09);
}
.hero::before {
  content: ""; position: absolute; inset: -30% 35% 35% -10%; pointer-events: none;
  background: radial-gradient(closest-side, color-mix(in srgb, var(--accent) 34%, transparent), transparent 72%);
  filter: blur(18px); opacity: 0.55;
}
.hero > * { position: relative; z-index: 1; }
.hero-top { display: flex; align-items: center; justify-content: space-between; gap: 18px; }
.brand { display: inline-flex; align-items: center; gap: 10px; color: var(--ink); font-weight: 650; letter-spacing: 0.02em; }
.mark { width: 30px; height: 30px; flex: none; object-fit: contain; border-radius: 8px; filter: drop-shadow(0 0 12px color-mix(in srgb, var(--accent) 45%, transparent)); }
.eyebrow { font-size: 11px; text-transform: uppercase; letter-spacing: 0.18em; color: var(--ink-2); font-weight: 650; }
.hero h1 { margin: 20px 0 6px; font-size: clamp(28px, 4vw, 40px); line-height: 1.08; letter-spacing: -0.035em; font-weight: 680; }
.hero-lede { margin: 0; color: var(--ink-2); max-width: 62ch; }
.meta { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 18px; }
.chip { display: inline-flex; align-items: center; gap: 6px; padding: 5px 11px; border: 1px solid var(--line); border-radius: 999px; background: color-mix(in srgb, var(--card) 85%, transparent); color: var(--ink-2); font-size: 11.5px; font-variant-numeric: tabular-nums; }
.chip strong { color: var(--ink); font-weight: 600; }
.hero-main { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 26px; align-items: end; margin-top: 26px; }
.hero-label { color: var(--ink-2); font-size: 11px; text-transform: uppercase; letter-spacing: 0.16em; font-weight: 650; }
.hero-cost { margin-top: 4px; font-size: clamp(44px, 7vw, 74px); line-height: 1; letter-spacing: -0.045em; font-weight: 670; font-variant-numeric: tabular-nums; color: var(--ink); text-wrap: balance; }
.hero-sub { margin-top: 9px; color: var(--ink-3); font-size: 12px; }
.kpi-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.kpi { border: 1px solid var(--line-2); border-radius: 16px; padding: 12px 14px; background: color-mix(in srgb, var(--bg) 26%, transparent); }
.kpi-label { color: var(--ink-3); font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.1em; font-weight: 650; }
.kpi-value { margin-top: 4px; font-size: 20px; font-weight: 650; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
.kpi-note { color: var(--ink-3); font-size: 11px; margin-top: 1px; }
.cards { display: grid; gap: 16px; margin-top: 16px; }
.grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-top: 16px; }
.card { border: 1px solid var(--line); border-radius: 22px; padding: 20px 22px; background: linear-gradient(155deg, var(--card) 0%, var(--card-2) 100%); box-shadow: 0 22px 50px -44px rgba(0,0,0,0.9), inset 0 1px 0 rgba(255,255,255,0.06); min-width: 0; }
.card-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
.card h2 { margin: 0; font-size: 14px; letter-spacing: 0.02em; font-weight: 650; }
.card-meta { color: var(--ink-3); font-size: 11px; text-align: right; }
.chart-wrap { width: 100%; overflow-x: auto; }
.spend-chart { display: block; width: 100%; height: auto; min-width: 560px; }
.spend-chart .grid { stroke: var(--line-2); stroke-width: 1; }
.spend-chart .grid[data-strong="true"] { stroke: var(--line); }
.spend-chart .axis { fill: var(--ink-3); font-size: 10px; font-family: inherit; font-variant-numeric: tabular-nums; }
.spend-chart .bar { transition: opacity 0.15s ease; }
.spend-chart .bar:hover { opacity: 0.82; }
.legend { display: flex; flex-wrap: wrap; gap: 14px; margin-top: 8px; color: var(--ink-2); font-size: 11px; }
.legend-item { display: inline-flex; align-items: center; gap: 6px; }
.swatch { width: 9px; height: 9px; border-radius: 3px; display: inline-block; }
.swatch.peak { background: var(--peak); }
.swatch.offpeak { background: var(--offpeak); }
.swatch.flash { background: var(--flash); }
.swatch.pro { background: var(--pro); }
.swatch.unpriced { background: var(--muted); }
.with-legend { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px; }
.data-table { margin-top: 10px; border-top: 1px solid var(--line-2); padding-top: 9px; }
.data-table summary { cursor: pointer; color: var(--ink-2); font-size: 11.5px; font-weight: 600; list-style-position: outside; }
.data-table summary:hover { color: var(--ink); }
.data-table table { margin-top: 8px; }
.table-wrap { width: 100%; overflow-x: auto; }
table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
th { text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: 0.09em; color: var(--ink-3); font-weight: 650; padding: 6px 8px; border-bottom: 1px solid var(--line-2); white-space: nowrap; }
td { padding: 10px 8px; border-bottom: 1px solid var(--line-2); vertical-align: middle; font-size: 12.5px; }
tr:last-child td { border-bottom: 0; }
td.num, th.num { text-align: right; white-space: nowrap; }
td.strong { font-weight: 620; }
td.rank { width: 26px; color: var(--ink-3); font-size: 11px; }
.session-title, .route-name { display: inline-flex; align-items: center; gap: 7px; font-weight: 560; color: var(--ink); overflow-wrap: anywhere; }
.session-workspace, .route-model { display: block; color: var(--ink-3); font-size: 11px; margin-top: 2px; overflow-wrap: anywhere; }
.tag { display: inline-flex; align-items: center; padding: 1px 6px; border: 1px solid var(--line); border-radius: 999px; color: var(--ink-2); font-size: 9.5px; font-weight: 500; white-space: nowrap; }
.share-cell { min-width: 110px; }
.share-cell > span { display: inline-block; margin-left: 6px; color: var(--ink-3); font-size: 10.5px; width: 38px; text-align: right; }
.share { display: inline-block; width: 54px; height: 4px; border-radius: 999px; background: color-mix(in srgb, var(--ink) 9%, transparent); vertical-align: middle; overflow: hidden; }
.share i { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--accent), var(--accent-2)); }
.share-cell { white-space: nowrap; }
.model-row { padding: 9px 0; }
.model-row + .model-row { border-top: 1px solid var(--line-2); }
.model-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.model-name { display: inline-flex; align-items: center; gap: 7px; font-weight: 600; font-size: 12.5px; }
.model-cost { font-weight: 620; font-variant-numeric: tabular-nums; }
.model-meta { display: flex; justify-content: space-between; gap: 10px; color: var(--ink-3); font-size: 10.5px; margin-top: 5px; }
.dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; background: var(--flash); flex: none; }
.dot[data-kind="pro"] { background: var(--pro); }
.dot[data-kind="flash"] { background: var(--flash); }
.dot[data-kind="unpriced"] { background: var(--muted); }
.meter { display: block; height: 5px; border-radius: 999px; background: color-mix(in srgb, var(--ink) 8%, transparent); overflow: hidden; margin-top: 8px; }
.meter i { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--accent), var(--accent-2)); }
.meter i.good { background: var(--good); }
.meter i.time { background: var(--peak); }
.meter i.out { background: var(--accent-2); }
.meter i.muted { background: var(--muted); }
.cache-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-bottom: 16px; }
.cache-stat { padding: 12px 13px; border: 1px solid var(--line-2); border-radius: 14px; background: color-mix(in srgb, var(--bg) 24%, transparent); display: flex; flex-direction: column; gap: 4px; }
.cache-stat > span { color: var(--ink-3); font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.08em; font-weight: 650; }
.cache-stat strong { font-size: 19px; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
.cache-stat strong[data-tone="good"] { color: var(--good); }
.token-lines { display: grid; gap: 8px; }
.token-line { display: grid; grid-template-columns: minmax(95px, 0.9fr) minmax(50px, 1.5fr) minmax(64px, auto); align-items: center; gap: 10px; font-size: 11px; color: var(--ink-2); }
.token-line .meter { margin-top: 0; }
.token-line strong { color: var(--ink); text-align: right; font-weight: 550; font-variant-numeric: tabular-nums; font-size: 11px; }
.split-row { display: flex; align-items: center; justify-content: space-between; gap: 14px; border-top: 1px solid var(--line-2); padding-top: 13px; margin-top: 14px; }
.mini-label { display: block; color: var(--ink-3); font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; font-weight: 650; }
.mini-value { display: block; margin-top: 2px; color: var(--ink); font-size: 12px; font-weight: 560; }
.split-bar { display: flex; gap: 2px; width: 150px; height: 6px; border-radius: 999px; overflow: hidden; background: color-mix(in srgb, var(--ink) 8%, transparent); }
.split-bar i { display: block; height: 100%; }
.split-bar .peak { background: var(--peak); }
.split-bar .offpeak { background: var(--offpeak); }
.budget { padding: 12px 0; }
.budget + .budget { border-top: 1px solid var(--line-2); }
.budget-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.budget-name { font-weight: 600; overflow-wrap: anywhere; }
.budget-period { color: var(--ink-3); font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.08em; white-space: nowrap; }
.budget-line { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-top: 7px; font-size: 12px; }
.budget-line strong { font-weight: 580; font-variant-numeric: tabular-nums; }
.budget-line span { color: var(--ink-2); font-variant-numeric: tabular-nums; font-size: 11px; }
.budget-meter { margin-top: 6px; height: 6px; }
.budget[data-state="warning"] .budget-meter i { background: var(--warn); }
.budget[data-state="over"] .budget-meter i { background: var(--error); }
.budget[data-state="warning"] .budget-line span { color: var(--warn); }
.budget[data-state="over"] .budget-line span { color: var(--error); }
.budget-foot { color: var(--ink-3); font-size: 10.5px; margin-top: 5px; }
.empty { display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 46px 20px; gap: 6px; border: 1px dashed var(--line); border-radius: 22px; background: color-mix(in srgb, var(--card) 60%, transparent); margin-top: 16px; }
.empty strong { font-size: 16px; font-weight: 620; }
.empty span { color: var(--ink-3); font-size: 12px; }
.warning { color: var(--warn); margin: 7px 0; font-size: 11.5px; }
.coverage-line { margin: 0 0 4px; font-size: 13px; font-weight: 560; }
.coverage-sub { margin: 4px 0; color: var(--ink-2); font-size: 11.5px; }
.warnings-list { margin: 12px 0 0; padding: 0; list-style: none; display: grid; gap: 4px; }
.warnings-list li { color: var(--warn); font-size: 11.5px; }
.more { margin: 9px 0 0; color: var(--ink-3); font-size: 11px; }
.footer { margin-top: 18px; padding: 0 4px; }
.footnote { margin: 0; color: var(--ink-3); font-size: 11px; max-width: 100ch; }
.signature { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; margin-top: 12px; color: var(--ink-3); font-size: 10.5px; }
.note { color: var(--ink-3); font-size: 11.5px; margin: 8px 0 0; }
@media (max-width: 900px) {
  .hero-main { grid-template-columns: 1fr; align-items: start; gap: 18px; }
  .grid-2 { grid-template-columns: 1fr; }
  .shell { width: min(1180px, calc(100% - 24px)); padding-top: 18px; }
  .hero { padding: 24px 20px 22px; border-radius: 24px; }
  .card { padding: 17px 16px; border-radius: 18px; }
  .spend-chart { min-width: 500px; }
}
@media (max-width: 560px) {
  .hero-top { align-items: flex-start; }
  .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .cache-grid { grid-template-columns: 1fr; }
  .token-line { grid-template-columns: minmax(90px, 1fr) minmax(40px, 1fr) auto; }
  .split-row { flex-direction: column; align-items: flex-start; }
  .split-bar { width: 100%; }
  .chip { font-size: 10.5px; }
}
@media print {
  :root { --bg: #ffffff; --bg-2: #ffffff; --ink: #111827; --ink-2: #374151; --ink-3: #6b7280; --card: #ffffff; --card-2: #ffffff; --line: #d8dee8; --line-2: #e8ecf2; --accent: #0a7d73; --accent-2: #2d5fc4; --peak: #a15a05; --offpeak: #0c7d56; --flash: #2d5fc4; --pro: #703fc4; --good: #0c7d56; --warn: #a15a05; --error: #b42d43; --muted: #9ca3af; --shadow: none; }
  body { background: #ffffff; }
  .shell { width: 100%; padding: 0; }
  .hero, .card { box-shadow: none; border: 1px solid #d8dee8; background: #fff; }
  .hero::before { display: none; }
  .card, .hero { break-inside: avoid; }
  .data-table { display: none; }
  .spend-chart { min-width: 0; }
  .grid-2 { grid-template-columns: 1fr 1fr; }
}
`;

/**
 * Render the complete standalone report.
 * @param {object} payload dashboard payload from {@link buildPulseSnapshot}.
 * @param {string} lang one of the eight built-in dictionaries.
 * @returns {string} HTML document.
 */
export function renderPulseReport(payload, lang = 'en') {
  const t = createReportTranslator(lang);
  const totals = payload.totals;
  const hasEntries = payload.coverage.range.entries > 0;
  const hasAnyPriced = totals.pricedCalls > 0;
  const priced = totals.priced;
  const scopeLabel = payload.scope.id === 'session' ? t('report.scopeSession') : t('report.scopeAll');
  const rangeLabel = reportRangeLabel(payload, lang, t);
  const title = `${t('report.title')} · ${scopeLabel} · ${rangeLabel}`;
  const scopeTitle = payload.scope.id === 'session' && payload.scope.title
    ? `<span class="chip"><strong>${escapeHtml(t('report.scope'))}</strong> ${escapeHtml(clampText(payload.scope.title, 80))}</span>`
    : '';
  const hitRate = formatPercent(priced.cacheReadTokens, priced.uncachedInputTokens + priced.cacheReadTokens + priced.cacheWriteTokens, lang) ?? '—';
  const pricedTokens = sumTokens(priced);
  const totalTokens = pricedTokens + sumTokens(totals.unpriced);
  const warningLines = [];
  if (totals.unpricedCalls > 0) {
    warningLines.push(t('usage.unpriced', {
      tokens: integerText(sumTokens(totals.unpriced), lang),
      calls: integerText(totals.unpricedCalls, lang),
    }));
  }
  if (totals.provisionalCalls > 0) warningLines.push(t('usage.provisional'));

  const hero = `<header class="hero">
    <div class="hero-top">
      <div class="brand">${renderMark()}<span>${escapeHtml(t('section.title'))}</span></div>
      <span class="eyebrow">${escapeHtml(t('report.title'))}</span>
    </div>
    <h1>${escapeHtml(scopeLabel)}</h1>
    <p class="hero-lede">${escapeHtml(t('report.subtitle'))}</p>
    <div class="meta">
      <span class="chip"><strong>${escapeHtml(t('report.range'))}</strong> ${escapeHtml(rangeLabel)} · ${escapeHtml(reportPeriodText(payload, lang))}</span>
      ${scopeTitle}
      <span class="chip">${escapeHtml(t('dashboard.coverage.timezone', { tz: payload.range.tz }))}</span>
      <span class="chip">${escapeHtml(t('report.generated', { time: formatLocalDateTime(payload.generatedAt, lang) }))}</span>
    </div>
    <div class="hero-main">
      <div>
        <div class="hero-label">${escapeHtml(t('dashboard.cost'))}</div>
        <div class="hero-cost">${escapeHtml(costText(totals, lang))}</div>
        <div class="hero-sub">${escapeHtml(t('cost.note'))} · ${escapeHtml(t('report.generatedLocally'))}</div>
      </div>
      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-label">${escapeHtml(t('dashboard.calls'))}</div><div class="kpi-value">${escapeHtml(integerText(totals.calls, lang))}</div><div class="kpi-note">${escapeHtml(t('dashboard.peakMixValue', { peak: integerText(totals.peakCalls, lang), offPeak: integerText(totals.offPeakCalls, lang) }))}</div></div>
        <div class="kpi"><div class="kpi-label">${escapeHtml(t('usage.tokens'))}</div><div class="kpi-value">${escapeHtml(formatCompactTokens(totalTokens, lang))}</div><div class="kpi-note">${escapeHtml(integerText(totalTokens, lang))} ${escapeHtml(t('usage.tokens'))}</div></div>
        <div class="kpi"><div class="kpi-label">${escapeHtml(t('dashboard.cacheSaved'))}</div><div class="kpi-value">${escapeHtml(formatUsd(priced.cacheSavingsNanoUsd, lang))}</div><div class="kpi-note">${escapeHtml(t('cost.withoutCache', { amount: formatUsd(priced.baselineCostNanoUsd, lang) }))}</div></div>
        <div class="kpi"><div class="kpi-label">${escapeHtml(t('cost.cacheHitRate'))}</div><div class="kpi-value">${escapeHtml(hitRate)}</div><div class="kpi-note">${escapeHtml(integerText(priced.cacheReadTokens, lang))} ${escapeHtml(t('usage.cacheHit').toLowerCase())}</div></div>
      </div>
    </div>
  </header>`;

  const chartCard = hasEntries
    ? `<section class="card"><div class="with-legend"><div class="card-head" style="margin-bottom:0"><h2>${escapeHtml(t(`dashboard.chart.${payload.range.granularity}`))}</h2></div>`
      + `<div class="legend"><span class="legend-item"><i class="swatch peak"></i>${escapeHtml(t('timeline.legendPeak'))}</span><span class="legend-item"><i class="swatch offpeak"></i>${escapeHtml(t('timeline.legendOffPeak'))}</span></div></div>`
      + `<div class="chart-wrap">${renderBarChart(payload, lang, t)}</div>`
      + (hasAnyPriced ? '' : `<p class="note">${escapeHtml(t('dashboard.chart.noPriced'))}</p>`)
      + renderBucketTable(payload, lang, t)
      + '</section>'
    : '';

  const modelCard = hasEntries
    ? `<section class="card"><div class="card-head"><h2>${escapeHtml(t('cost.byModel'))}</h2>`
      + `<span class="card-meta">${escapeHtml(t('models.total'))} ${escapeHtml(costText(totals, lang))}</span></div>${renderModelRows(payload, lang, t)}</section>`
    : '';

  const budgetCard = renderBudgetRows(payload, lang, t);
  const sessionCard = hasEntries ? renderSessionSection(payload, lang, t) : '';
  const routeCard = hasEntries ? renderRouteSection(payload, lang, t) : '';
  const workspaceCard = hasEntries ? renderWorkspaceSection(payload, lang, t) : '';
  const breakdown = hasEntries
    ? `<div class="grid-2">${modelCard}${renderCacheSection(payload, lang, t)}</div>`
    : '';
  const detailGrid = routeCard || workspaceCard
    ? `<div class="grid-2">${routeCard}${workspaceCard}</div>`
    : '';
  const warnings = warningLines.length > 0
    ? `<ul class="warnings-list">${warningLines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>` : '';

  const empty = hasEntries
    ? ''
    : `<div class="empty"><strong>${escapeHtml(t('report.empty'))}</strong><span>${escapeHtml(t('dashboard.emptyHint'))}</span></div>`;

  return `<!doctype html>
<html lang="${escapeHtml(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="color-scheme" content="dark light">
<title>${escapeHtml(title)}</title>
<style>${REPORT_CSS}</style>
</head>
<body>
<div class="shell">
${hero}
${empty}
${chartCard}
${breakdown}
${budgetCard}
${sessionCard}
${detailGrid}
${renderCoverage(payload, lang, t)}
<footer class="footer">
<p class="footnote">${escapeHtml(t('report.footnote'))}</p>
${warnings ? `<div class="warnings-list-wrap">${warnings}</div>` : ''}
<div class="signature"><span>${escapeHtml(t('report.generatedLocally'))}</span><span>${escapeHtml(t('dashboard.credit'))}</span></div>
</footer>
</div>
</body>
</html>`;
}

export { DAY_MS };
