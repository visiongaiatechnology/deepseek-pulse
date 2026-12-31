/** Model, cache, route and workspace breakdowns for the Pulse dashboard. */

import { useState } from 'react';

import {
  cacheHitRateOf,
  pricedInputTokensOf,
  sumTokenUsage,
} from './dashboardData.js';
import { formatCompactTokens, formatInteger, formatPercent, formatUsd } from './format.js';

const COLLAPSED_ROWS = 5;

function ModelMix({ payload, lang, t }) {
  const totals = payload.totals;
  const pricedTotal = totals.priced.costNanoUsd;
  const rows = ['flash', 'pro']
    .map((key) => ({ key, value: totals.byModel[key] }))
    .filter(({ value }) => value.calls > 0)
    .map(({ key, value }) => ({
      key,
      label: t(`models.${key}`),
      calls: value.calls,
      tokens: sumTokenUsage(value),
      cost: value.costNanoUsd,
      share: pricedTotal > 0 ? (value.costNanoUsd / pricedTotal) * 100 : 0,
      costText: formatUsd(value.costNanoUsd, lang),
    }));
  if (totals.unpricedCalls > 0) {
    rows.push({
      key: 'unpriced',
      label: t('dashboard.unpricedShort'),
      calls: totals.unpricedCalls,
      tokens: sumTokenUsage(totals.unpriced),
      cost: 0,
      share: 0,
      costText: '—',
    });
  }
  return (
    <section className="dsp-dash-card" aria-label={t('cost.byModel')}>
      <div className="dsp-dash-card-head">
        <div className="dsp-dash-card-heading">
          <span className="dsp-dash-card-kicker">{t('cost.byModel')}</span>
          <span className="dsp-dash-card-meta">{formatUsd(totals.priced.costNanoUsd, lang)}</span>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="dsp-dash-note">{t('dashboard.chart.noPriced')}</p>
      ) : (
        <div className="dsp-model-list">
          {rows.map((row) => (
            <div className="dsp-model-row" key={row.key} data-kind={row.key}>
              <div className="dsp-model-head">
                <span className="dsp-model-name">
                  <i className="dsp-swatch" data-kind={row.key} />
                  {row.label}
                </span>
                <strong className="dsp-model-cost">{row.costText}</strong>
              </div>
              <div className="dsp-meter" aria-hidden="true">
                <i style={{ width: `${Math.max(0, Math.min(100, row.share))}%` }} />
              </div>
              <div className="dsp-model-meta">
                <span>{t('models.calls', { calls: formatInteger(row.calls, lang) })}</span>
                <span title={`${formatInteger(row.tokens, lang)} ${t('usage.tokens')}`}>
                  {formatCompactTokens(row.tokens, lang)} {t('usage.tokens')}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function TokenLine({ label, value, max, tone, lang, t }) {
  const width = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const compact = formatCompactTokens(value, lang);
  const exact = formatInteger(value, lang);
  return (
    <div className="dsp-token-row">
      <span className="dsp-token-label">{label}</span>
      <div className="dsp-meter" aria-hidden="true"><i className={tone} style={{ width: `${width}%` }} /></div>
      <strong className="dsp-token-value" title={`${exact} ${t('usage.tokens')}`}>{compact}</strong>
    </div>
  );
}

function CacheAndTokens({ payload, lang, t }) {
  const totals = payload.totals;
  const priced = totals.priced;
  const pricedInput = pricedInputTokensOf(totals);
  const unpricedTokens = sumTokenUsage(totals.unpriced);
  const maxTokens = Math.max(1, pricedInput, priced.outputTokens, unpricedTokens);
  const hitRate = cacheHitRateOf(totals, lang) ?? '—';
  const hitShare = pricedInput > 0 ? (priced.cacheReadTokens / pricedInput) * 100 : 0;
  const peakShare = totals.pricedCalls > 0 ? (totals.peakCalls / totals.pricedCalls) * 100 : 0;
  const offPeakShare = totals.pricedCalls > 0 ? (totals.offPeakCalls / totals.pricedCalls) * 100 : 0;

  return (
    <section className="dsp-dash-card" aria-label={t('usage.title')}>
      <div className="dsp-dash-card-head">
        <div className="dsp-dash-card-heading">
          <span className="dsp-dash-card-kicker">{t('usage.title')}</span>
          <span className="dsp-dash-card-meta">
            {t('cost.withoutCache', { amount: formatUsd(priced.baselineCostNanoUsd, lang) })}
          </span>
        </div>
      </div>
      <div className="dsp-cache-highlight">
        <div className="dsp-cache-stat">
          <span>{t('dashboard.cacheSaved')}</span>
          <strong data-tone="success">{formatUsd(priced.cacheSavingsNanoUsd, lang)}</strong>
        </div>
        <div className="dsp-cache-stat">
          <span>{t('cost.cacheHitRate')}</span>
          <strong>{hitRate}</strong>
          <div className="dsp-meter" aria-hidden="true"><i className="good" style={{ width: `${hitShare}%` }} /></div>
        </div>
      </div>
      <div className="dsp-token-list">
        <TokenLine
          label={t('usage.cacheHit')}
          value={priced.cacheReadTokens}
          max={maxTokens}
          tone="good"
          lang={lang}
          t={t}
        />
        <TokenLine
          label={t('usage.cacheMiss')}
          value={priced.uncachedInputTokens + priced.cacheWriteTokens}
          max={maxTokens}
          tone="time"
          lang={lang}
          t={t}
        />
        <TokenLine
          label={t('usage.output')}
          value={priced.outputTokens}
          max={maxTokens}
          tone="out"
          lang={lang}
          t={t}
        />
        {totals.unpricedCalls > 0 && (
          <TokenLine
            label={t('dashboard.unpricedShort')}
            value={sumTokenUsage(totals.unpriced)}
            max={maxTokens}
            tone="muted"
            lang={lang}
            t={t}
          />
        )}
      </div>
      <div className="dsp-peak-mix">
        <div className="dsp-peak-mix-copy">
          <span>{t('dashboard.peakMix')}</span>
          <strong>
            {t('dashboard.peakMixValue', {
              peak: formatInteger(totals.peakCalls, lang),
              offPeak: formatInteger(totals.offPeakCalls, lang),
            })}
          </strong>
        </div>
        <div className="dsp-split-bar" aria-hidden="true">
          <i data-band="peak" style={{ width: `${peakShare}%` }} />
          <i data-band="offpeak" style={{ width: `${offPeakShare}%` }} />
        </div>
      </div>
      {(totals.unpricedCalls > 0 || totals.provisionalCalls > 0) && (
        <div className="dsp-dash-warnings">
          {totals.unpricedCalls > 0 && (
            <p className="dsp-dash-warning">
              {t('usage.unpriced', {
                tokens: formatInteger(unpricedTokens, lang),
                calls: formatInteger(totals.unpricedCalls, lang),
              })}
            </p>
          )}
          {totals.provisionalCalls > 0 && (
            <p className="dsp-dash-warning">{t('usage.provisional')}</p>
          )}
        </div>
      )}
    </section>
  );
}

function routeName(route, t) {
  if (route.provider === null && route.model === null) return t('dashboard.routes.unknown');
  return `${route.provider ?? '—'} / ${route.model ?? '—'}`;
}

function RouteList({ payload, lang, t }) {
  const [expanded, setExpanded] = useState(false);
  const totalCost = payload.totals.priced.costNanoUsd;
  const rows = expanded ? payload.routes : payload.routes.slice(0, COLLAPSED_ROWS);
  const expandable = payload.routeCount > COLLAPSED_ROWS;
  return (
    <section className="dsp-dash-card" aria-label={t('dashboard.routes')}>
      <div className="dsp-dash-card-head">
        <div className="dsp-dash-card-heading">
          <span className="dsp-dash-card-kicker">{t('dashboard.routes')}</span>
        </div>
      </div>
      <div className="dsp-list">
        {rows.map((route) => {
          const name = routeName(route, t);
          const share = totalCost > 0 ? (route.totals.priced.costNanoUsd / totalCost) * 100 : 0;
          const cost = route.totals.pricedCalls > 0 ? formatUsd(route.totals.priced.costNanoUsd, lang) : '—';
          return (
            <div className="dsp-list-row" key={`${route.provider ?? ''}|${route.model ?? ''}`}>
              <div className="dsp-list-main">
                <span className="dsp-list-label" title={name}>{name}</span>
                <span className="dsp-list-sub">
                  {route.modelKey ? t(`models.${route.modelKey}`) : t('dashboard.unpricedShort')}
                  {' · '}
                  {t('models.calls', { calls: formatInteger(route.totals.calls, lang) })}
                </span>
              </div>
              <div className="dsp-list-value">
                <strong>{cost}</strong>
                <span>{formatPercent(route.totals.priced.costNanoUsd, totalCost, lang) ?? '—'}</span>
              </div>
              <div className="dsp-list-bar" aria-hidden="true">
                <i style={{ width: `${Math.max(0, Math.min(100, share))}%` }} />
              </div>
            </div>
          );
        })}
      </div>
      {expandable && (
        <button
          type="button"
          className="dsp-dash-more-btn"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded
            ? t('dashboard.sessions.less')
            : t('dashboard.sessions.more', { count: formatInteger(payload.routeCount, lang) })}
        </button>
      )}
    </section>
  );
}

function WorkspaceList({ payload, lang, t }) {
  const [expanded, setExpanded] = useState(false);
  const totalCost = payload.totals.priced.costNanoUsd;
  const rows = expanded ? payload.workspaces : payload.workspaces.slice(0, COLLAPSED_ROWS);
  const expandable = payload.workspaceCount > COLLAPSED_ROWS;
  return (
    <section className="dsp-dash-card" aria-label={t('dashboard.workspaces')}>
      <div className="dsp-dash-card-head">
        <div className="dsp-dash-card-heading">
          <span className="dsp-dash-card-kicker">{t('dashboard.workspaces')}</span>
        </div>
      </div>
      <div className="dsp-list">
        {rows.map((workspace) => {
          const label = workspace.workspaceLabel ?? t('dashboard.workspace.unknown');
          const share = totalCost > 0 ? (workspace.totals.priced.costNanoUsd / totalCost) * 100 : 0;
          const cost = workspace.totals.pricedCalls > 0
            ? formatUsd(workspace.totals.priced.costNanoUsd, lang)
            : '—';
          return (
            <div className="dsp-list-row" key={workspace.workspaceId ?? '__none__'}>
              <div className="dsp-list-main">
                <span className="dsp-list-label" title={workspace.workspaceId ?? label}>{label}</span>
                <span className="dsp-list-sub">
                  {t('dashboard.session.count', { count: formatInteger(workspace.sessions, lang) })}
                  {' · '}
                  {t('models.calls', { calls: formatInteger(workspace.totals.calls, lang) })}
                </span>
              </div>
              <div className="dsp-list-value">
                <strong>{cost}</strong>
                <span>{formatPercent(workspace.totals.priced.costNanoUsd, totalCost, lang) ?? '—'}</span>
              </div>
              <div className="dsp-list-bar" aria-hidden="true">
                <i style={{ width: `${Math.max(0, Math.min(100, share))}%` }} />
              </div>
            </div>
          );
        })}
      </div>
      {expandable && (
        <button
          type="button"
          className="dsp-dash-more-btn"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded
            ? t('dashboard.sessions.less')
            : t('dashboard.sessions.more', { count: formatInteger(payload.workspaceCount, lang) })}
        </button>
      )}
    </section>
  );
}

export function DashboardBreakdown({ payload, lang, t }) {
  return (
    <div className="dsp-dash-breakdown">
      <div className="dsp-dash-grid">
        <ModelMix payload={payload} lang={lang} t={t} />
        <CacheAndTokens payload={payload} lang={lang} t={t} />
      </div>
      <div className="dsp-dash-grid">
        <RouteList payload={payload} lang={lang} t={t} />
        <WorkspaceList payload={payload} lang={lang} t={t} />
      </div>
    </div>
  );
}
