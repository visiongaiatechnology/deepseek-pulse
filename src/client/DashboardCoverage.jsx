/** Ledger coverage, history-scan status and CSV export controls. */

import { backfillState } from './dashboardData.js';
import { formatInteger } from './format.js';

export function DashboardCoverage({ payload, lang, t, onExport, exporting, exportError }) {
  const coverage = payload.coverage;
  const ledger = coverage.ledger;
  const backfill = ledger.backfill ?? {};
  const scan = backfillState(backfill);
  const entries = coverage.range.entries;
  const skipped = (ledger.budgetErrors?.length ?? 0) + (ledger.loadErrors?.length ?? 0);
  let backfillLine;
  if (scan.state === 'running') {
    backfillLine = t('dashboard.coverage.backfillRunning', {
      done: formatInteger(scan.done, lang),
      total: formatInteger(scan.total, lang),
    });
  } else if (scan.state === 'done') {
    backfillLine = t('dashboard.coverage.backfillDone', {
      count: formatInteger(scan.total, lang),
    });
  } else {
    backfillLine = t('dashboard.coverage.backfillPending');
  }
  const progress = scan.state === 'running' && scan.total > 0
    ? Math.max(0, Math.min(100, (scan.done / scan.total) * 100))
    : 0;

  return (
    <section className="dsp-dash-card dsp-dash-coverage" aria-label={t('dashboard.coverage')}>
      <div className="dsp-dash-card-head">
        <div className="dsp-dash-card-heading">
          <span className="dsp-dash-card-kicker">{t('dashboard.coverage')}</span>
          <span className="dsp-dash-card-meta">
            {t('dashboard.coverage.timezone', { tz: payload.range.tz })}
          </span>
        </div>
      </div>
      <p className="dsp-coverage-line">
        {t('dashboard.coverage.line', {
          sessions: formatInteger(ledger.sessions ?? 0, lang),
          entries: formatInteger(ledger.entries ?? 0, lang),
        })}
      </p>
      <div className="dsp-coverage-row">
        <span>{t('dashboard.coverage.backfill')}</span>
        <strong>{backfillLine}</strong>
      </div>
      {scan.state === 'running' && (
        <div className="dsp-coverage-bar" aria-hidden="true">
          <i style={{ width: `${progress}%` }} />
        </div>
      )}
      {(backfill.errorCount ?? 0) > 0 && (
        <p className="dsp-dash-warning">
          {t('dashboard.coverage.backfillErrors', {
            count: formatInteger(backfill.errorCount, lang),
          })}
        </p>
      )}
      {skipped > 0 && (
        <p className="dsp-dash-warning">
          {t('dashboard.coverage.skipped', { count: formatInteger(skipped, lang) })}
        </p>
      )}
      {coverage.unpricedReasons && Object.keys(coverage.unpricedReasons).length > 0 && entries > 0 && (
        <p className="dsp-dash-note">
          {t('dashboard.unpriced', {
            calls: formatInteger(payload.totals.unpricedCalls, lang),
            tokens: formatInteger(
              (payload.totals.unpriced.uncachedInputTokens ?? 0)
              + (payload.totals.unpriced.cacheReadTokens ?? 0)
              + (payload.totals.unpriced.cacheWriteTokens ?? 0)
              + (payload.totals.unpriced.outputTokens ?? 0),
              lang,
            ),
          })}
        </p>
      )}
      <div className="dsp-coverage-actions">
        <div className="dsp-coverage-action-copy">
          {entries === 0 && <span>{t('dashboard.exportEmpty')}</span>}
          {exportError && <span className="dsp-dash-warning" role="alert">{exportError}</span>}
        </div>
        <button
          type="button"
          className="dsp-dash-btn"
          onClick={onExport}
          disabled={Boolean(exporting) || entries === 0}
        >
          {exporting ? t('dashboard.exporting') : t('dashboard.export')}
        </button>
      </div>
    </section>
  );
}
