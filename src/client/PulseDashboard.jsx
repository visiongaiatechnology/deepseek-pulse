/** Right-sidebar Pulse dashboard: historical spend, budgets, CSV and coverage. */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { getPeakSchedule } from '../shared/peak-time.js';
import { DashboardBreakdown } from './DashboardBreakdown.jsx';
import { DashboardBudgets } from './DashboardBudgets.jsx';
import { DashboardChart } from './DashboardChart.jsx';
import { DashboardCoverage } from './DashboardCoverage.jsx';
import { RefreshIcon } from './DashboardIcons.jsx';
import { DashboardSessions } from './DashboardSessions.jsx';
import {
  DASHBOARD_REFRESH_MS,
  PULSE_RANGES,
  PULSE_SCOPES,
  rangeLabelKey,
  scopeLabelKey,
  totalTokensOf,
} from './dashboardData.js';
import { downloadTextFile } from './download.js';
import {
  formatCompactTokens,
  formatInteger,
  formatLocalDateTime,
  formatUsd,
  resolveClientLanguage,
} from './format.js';
import { PulseMark } from './PulseMark.jsx';
import styles from './styles.js';

function Hero({
  payload,
  range,
  scope,
  sessionId,
  setRange,
  setScope,
  refreshing,
  onRefresh,
  lang,
  t,
}) {
  const totals = payload.totals;
  const hasPriced = totals.pricedCalls > 0;
  const totalTokens = totalTokensOf(totals);
  const unpricedTokens = (totals.unpriced.uncachedInputTokens ?? 0)
    + (totals.unpriced.cacheReadTokens ?? 0)
    + (totals.unpriced.cacheWriteTokens ?? 0)
    + (totals.unpriced.outputTokens ?? 0);
  const schedule = getPeakSchedule(Date.now());
  const statusText = schedule.peak ? t('status.peak') : t('status.offPeak');
  const scheduleLabel = schedule.verified ? statusText : `${statusText}*`;

  return (
    <header className="dsp-dash-hero dsp-dash-glass">
      <div className="dsp-dash-hero-top">
        <div className="dsp-dash-brand">
          <span className="dsp-dash-mark" aria-hidden="true"><PulseMark size={26} /></span>
          <div className="dsp-dash-brand-copy">
            <span className="dsp-dash-brand-name">{t('section.title')}</span>
            <span className="dsp-dash-live" data-state={schedule.peak ? 'peak' : 'off-peak'}>
              <i className="dsp-dash-live-dot" aria-hidden="true" />
              {scheduleLabel}
            </span>
          </div>
        </div>
        <button
          type="button"
          className="dsp-icon-btn dsp-dash-refresh"
          onClick={onRefresh}
          disabled={Boolean(refreshing)}
          aria-label={t('dashboard.refresh')}
          title={t('dashboard.refresh')}
        >
          <RefreshIcon size={15} className={refreshing ? 'dsp-spin' : undefined} />
        </button>
      </div>

      <div className="dsp-dash-hero-main">
        <h2 className="dsp-dash-title">{t('dashboard.title')}</h2>
        <p className="dsp-dash-subtitle">{t('dashboard.subtitle')}</p>
        <div className="dsp-dash-amount-block">
          <span className="dsp-dash-label">{t('dashboard.cost')}</span>
          <div className="dsp-dash-amount" data-empty={hasPriced ? 'false' : 'true'}>
            {hasPriced ? formatUsd(totals.priced.costNanoUsd, lang) : '—'}
          </div>
          <span className="dsp-dash-updated">
            {t('dashboard.updated', { time: formatLocalDateTime(payload.generatedAt, lang) })}
          </span>
        </div>

        <div className="dsp-dash-metrics">
          <div className="dsp-dash-metric">
            <span>{t('dashboard.calls')}</span>
            <strong>{formatInteger(totals.calls, lang)}</strong>
          </div>
          <div className="dsp-dash-metric">
            <span>{t('usage.tokens')}</span>
            <strong title={`${formatInteger(totalTokens, lang)} ${t('usage.tokens')}`}>
              {formatCompactTokens(totalTokens, lang)}
            </strong>
          </div>
          <div className="dsp-dash-metric">
            <span>{t('dashboard.cacheSaved')}</span>
            <strong data-tone="success">
              {hasPriced ? formatUsd(totals.priced.cacheSavingsNanoUsd, lang) : '—'}
            </strong>
          </div>
        </div>

        {totals.unpricedCalls > 0 && (
          <p className="dsp-dash-note dsp-dash-warning">
            {t('dashboard.unpriced', {
              calls: formatInteger(totals.unpricedCalls, lang),
              tokens: formatInteger(unpricedTokens, lang),
            })}
          </p>
        )}
      </div>

      <div className="dsp-dash-controls">
        <div className="dsp-dash-segmented" role="group" aria-label={t('dashboard.range.label')}>
          {PULSE_RANGES.map((key) => (
            <button
              type="button"
              key={key}
              className="dsp-dash-seg"
              data-active={key === range ? 'true' : 'false'}
              aria-pressed={key === range}
              onClick={() => setRange(key)}
            >
              {t(rangeLabelKey(key))}
            </button>
          ))}
        </div>
        <div className="dsp-dash-segmented dsp-dash-scope" role="group" aria-label={t('dashboard.scope.label')}>
          {PULSE_SCOPES.map((key) => {
            const disabled = key === 'session' && (typeof sessionId !== 'string' || sessionId.length === 0);
            return (
              <button
                type="button"
                key={key}
                className="dsp-dash-seg"
                data-active={key === scope ? 'true' : 'false'}
                aria-pressed={key === scope}
                disabled={disabled}
                onClick={() => setScope(key)}
              >
                {t(scopeLabelKey(key))}
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
}

function LoadingState({ t }) {
  return (
    <div className="dsp-dash-state" role="status" aria-live="polite">
      <span className="dsp-dash-state-mark" aria-hidden="true"><PulseMark size={38} /></span>
      <strong>{t('dashboard.loading')}</strong>
    </div>
  );
}

function ErrorState({ error, onRetry, t }) {
  return (
    <div className="dsp-dash-state" role="alert">
      <span className="dsp-dash-state-mark" aria-hidden="true"><PulseMark size={38} /></span>
      <strong>{t('dashboard.error')}</strong>
      {error && typeof error.message === 'string' && error.message.length > 0 && (
        <code className="dsp-dash-error-detail">{error.message}</code>
      )}
      <button type="button" className="dsp-dash-btn dsp-dash-btn-primary" onClick={onRetry}>
        {t('dashboard.retry')}
      </button>
    </div>
  );
}

function EmptyState({ t }) {
  return (
    <div className="dsp-dash-empty">
      <span className="dsp-dash-empty-mark" aria-hidden="true"><PulseMark size={30} /></span>
      <strong>{t('dashboard.empty')}</strong>
      <span>{t('dashboard.emptyHint')}</span>
    </div>
  );
}

export function PulseDashboard({ sessionId, t, useTabInfo, dataClient }) {
  const lang = resolveClientLanguage();
  const tz = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      return 'UTC';
    }
  }, []);
  const tabInfo = typeof useTabInfo === 'function' ? useTabInfo() : null;
  const tabVisible = tabInfo?.tab?.visible !== false;
  const visibleRef = useRef(tabVisible);
  visibleRef.current = tabVisible;

  const [range, setRange] = useState('7d');
  const [scope, setScope] = useState('all');
  const [payload, setPayload] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(null);
  const requestId = useRef(0);
  const payloadRef = useRef(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const load = useCallback(async (options = {}) => {
    const silent = options.silent === true;
    if (!dataClient || typeof dataClient.dashboard !== 'function') {
      setStatus('error');
      setError(new Error('The Pulse data client is unavailable.'));
      setPayload(null);
      payloadRef.current = null;
      return;
    }
    if (scope === 'session' && (typeof sessionId !== 'string' || sessionId.length === 0)) {
      setStatus('error');
      setError(null);
      setPayload(null);
      payloadRef.current = null;
      return;
    }
    const currentId = requestId.current + 1;
    requestId.current = currentId;
    if (!silent) {
      setStatus('loading');
      setError(null);
      setExportError(null);
      setPayload(null);
      payloadRef.current = null;
    } else {
      setRefreshing(true);
    }
    try {
      const value = await dataClient.dashboard({
        range,
        tz,
        scope,
        sessionId: scope === 'session' ? sessionId : null,
      });
      if (!mountedRef.current || currentId !== requestId.current) return;
      setPayload(value);
      payloadRef.current = value;
      setStatus('ready');
      setError(null);
    } catch (failure) {
      if (!mountedRef.current || currentId !== requestId.current) return;
      const nextError = failure instanceof Error ? failure : new Error(String(failure));
      if (silent && payloadRef.current) {
        setError(nextError);
        setStatus('ready');
      } else {
        setError(nextError);
        setPayload(null);
        payloadRef.current = null;
        setStatus('error');
      }
    } finally {
      if (mountedRef.current && currentId === requestId.current) setRefreshing(false);
    }
  }, [dataClient, range, scope, sessionId, tz]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (!visibleRef.current) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (!payloadRef.current) return;
      void load({ silent: true });
    }, DASHBOARD_REFRESH_MS);
    const onVisibility = () => {
      if (typeof document === 'undefined') return;
      if (document.visibilityState === 'visible' && visibleRef.current && payloadRef.current) {
        void load({ silent: true });
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [load]);

  useEffect(() => {
    const actions = tabInfo?.tab?.actions;
    if (!actions || typeof actions.bindCommands !== 'function') return undefined;
    return actions.bindCommands({
      refresh: () => { void load({ silent: true }); },
    });
  }, [tabInfo?.tab?.actions, load]);

  const handleRefresh = useCallback(() => {
    void load({ silent: Boolean(payloadRef.current) });
  }, [load]);

  const handleBudgetsChanged = useCallback(() => load({ silent: true }), [load]);

  const handleExport = useCallback(async () => {
    if (exporting) return;
    setExportError(null);
    setExporting(true);
    try {
      if (!dataClient || typeof dataClient.exportCsv !== 'function') {
        throw new Error('The Pulse data client is unavailable.');
      }
      const result = await dataClient.exportCsv({
        range,
        tz,
        scope,
        sessionId: scope === 'session' ? sessionId : null,
      });
      if (!downloadTextFile(result.filename, result.content, result.mime || 'text/csv;charset=utf-8')) {
        throw new Error('The browser download is unavailable.');
      }
    } catch {
      setExportError(t('dashboard.exportError'));
    } finally {
      setExporting(false);
    }
  }, [dataClient, exporting, range, scope, sessionId, t, tz]);

  const hasEntries = Boolean(payload && payload.coverage.range.entries > 0);

  return (
    <>
      <style>{styles}</style>
      <div
        className="dsp-dash"
        data-refreshing={refreshing ? 'true' : 'false'}
        aria-busy={Boolean(refreshing) || status === 'loading'}
      >
        <div className="dsp-dash-ambience" aria-hidden="true" />
        {!payload && status === 'loading' && <LoadingState t={t} />}
        {!payload && status === 'error' && (
          <ErrorState error={error} onRetry={() => { void load(); }} t={t} />
        )}
        {payload && (
          <>
            <Hero
              payload={payload}
              range={range}
              scope={scope}
              sessionId={sessionId}
              setRange={setRange}
              setScope={setScope}
              refreshing={refreshing}
              onRefresh={handleRefresh}
              lang={lang}
              t={t}
            />
            {error && (
              <div className="dsp-dash-banner" role="alert" title={error.message ?? undefined}>
                <span>{t('dashboard.error')}</span>
                <button type="button" className="dsp-dash-link-btn" onClick={() => { void load({ silent: true }); }}>
                  {t('dashboard.retry')}
                </button>
              </div>
            )}
            {hasEntries ? (
              <>
                <DashboardChart payload={payload} lang={lang} t={t} />
                <DashboardBudgets
                  budgets={payload.budgets}
                  lang={lang}
                  t={t}
                  dataClient={dataClient}
                  onChanged={handleBudgetsChanged}
                />
                <DashboardBreakdown payload={payload} lang={lang} t={t} />
                <DashboardSessions payload={payload} lang={lang} t={t} />
              </>
            ) : (
              <>
                <EmptyState t={t} />
                <DashboardBudgets
                  budgets={payload.budgets}
                  lang={lang}
                  t={t}
                  dataClient={dataClient}
                  onChanged={handleBudgetsChanged}
                />
              </>
            )}
            <DashboardCoverage
              payload={payload}
              lang={lang}
              t={t}
              onExport={handleExport}
              exporting={exporting}
              exportError={exportError}
            />
            <footer className="dsp-dash-footer">
              <span>{t('dashboard.credit')}</span>
              <span>{t('cost.note')}</span>
            </footer>
          </>
        )}
      </div>
    </>
  );
}
