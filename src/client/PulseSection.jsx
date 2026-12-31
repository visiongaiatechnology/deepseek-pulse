/** In-page Session panel section: tariff, session cost and balance without an overlay. */

import { useEffect, useMemo, useState } from 'react';

import { getPeakSchedule } from '../shared/peak-time.js';
import { DEEPSEEK_TARIFF, getDeepSeekRates } from '../shared/tariff.js';
import { BalanceSection } from './BalanceSection.jsx';
import { Timeline } from './Timeline.jsx';
import {
  formatBeijingClock,
  formatBeijingDateTime,
  formatCalendarDate,
  formatCountdown,
  formatInteger,
  formatLocalClock,
  formatLocalDateTime,
  formatPercent,
  formatRateUsd,
  formatUsd,
  resolveClientLanguage,
} from './format.js';
import { PulseMark } from './PulseMark.jsx';
import styles from './styles.js';
import { useDeepSeekBalance } from './useDeepSeekBalance.js';
import { useSessionUsage } from './useSessionUsage.js';

function PricedUsage({ totals, lang, t }) {
  const priced = totals.priced;
  const missTokens = priced.uncachedInputTokens + priced.cacheWriteTokens;
  const activeModels = ['flash', 'pro'].filter((key) => totals.byModel[key].calls > 0);
  return (
    <section className="dsp-section dsp-ledger-card dsp-glass" aria-label={t('usage.title')}>
      <div className="dsp-section-head">
        <span className="dsp-section-kicker">{t('usage.title')}</span>
        {activeModels.length === 1 && (
          <span className="dsp-section-meta">{t(`models.${activeModels[0]}`)}</span>
        )}
      </div>
      <table className="dsp-table dsp-usage-table">
        <caption className="dsp-sr-only">{t('usage.title')}</caption>
        <thead>
          <tr>
            <th scope="col" />
            <th scope="col" className="dsp-num">{t('usage.tokens')}</th>
            <th scope="col" className="dsp-num">{t('usage.cost')}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">{t('usage.cacheMiss')}</th>
            <td className="dsp-num">{formatInteger(missTokens, lang)}</td>
            <td className="dsp-num">{formatUsd(priced.costByBucket.cacheMiss, lang)}</td>
          </tr>
          <tr>
            <th scope="row">{t('usage.cacheHit')}</th>
            <td className="dsp-num">{formatInteger(priced.cacheReadTokens, lang)}</td>
            <td className="dsp-num">{formatUsd(priced.costByBucket.cacheHit, lang)}</td>
          </tr>
          <tr>
            <th scope="row">{t('usage.output')}</th>
            <td className="dsp-num">{formatInteger(priced.outputTokens, lang)}</td>
            <td className="dsp-num">{formatUsd(priced.costByBucket.output, lang)}</td>
          </tr>
        </tbody>
      </table>
      {priced.cacheWriteTokens > 0 && (
        <p className="dsp-fine">{t('usage.cacheWriteAsMiss')}</p>
      )}
    </section>
  );
}

function UsageCaveats({ totals, lang, t }) {
  if (!totals) return null;
  const unpricedTokens = totals.unpriced.uncachedInputTokens
    + totals.unpriced.cacheReadTokens
    + totals.unpriced.cacheWriteTokens
    + totals.unpriced.outputTokens;
  return (
    <>
      {totals.unpricedCalls > 0 && (
        <p className="dsp-warning">
          {t('usage.unpriced', {
            tokens: formatInteger(unpricedTokens, lang),
            calls: formatInteger(totals.unpricedCalls, lang),
          })}
        </p>
      )}
      {totals.provisionalCalls > 0 && (
        <p className="dsp-warning">{t('usage.provisional')}</p>
      )}
    </>
  );
}

function ModelSplit({ totals, lang, t }) {
  const rows = ['flash', 'pro']
    .map((key) => ({ key, value: totals.byModel[key] }))
    .filter(({ value }) => value.calls > 0);
  // A single used model is named beside the usage heading; the extra section
  // is reserved for sessions that actually mix Flash and Pro.
  if (rows.length < 2) return null;
  return (
    <section className="dsp-section dsp-model-section dsp-ledger-card dsp-glass" aria-label={t('cost.byModel')}>
      <div className="dsp-section-head">
        <span className="dsp-section-kicker">{t('cost.byModel')}</span>
        <span className="dsp-section-meta">
          {t('models.total')}: {formatUsd(totals.priced.costNanoUsd, lang)}
        </span>
      </div>
      <dl className="dsp-model-list">
        {rows.map(({ key, value }) => (
          <div className="dsp-model-row" key={key}>
            <dt>
              <span>{t(`models.${key}`)}</span>
              <small>{t('models.calls', { calls: formatInteger(value.calls, lang) })}</small>
            </dt>
            <dd>{formatUsd(value.costNanoUsd, lang)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function TariffTable({ peak, lang, t }) {
  const period = peak ? t('status.peak') : t('status.offPeak');
  const models = [
    { key: 'flash', label: t('tariff.flash') },
    { key: 'pro', label: t('tariff.pro') },
  ];
  const title = t('tariff.title', { period });
  return (
    <section className="dsp-section dsp-ledger-card dsp-glass" aria-label={title}>
      <div className="dsp-section-head">
        <span className="dsp-section-kicker">{title}</span>
        <span className="dsp-section-meta">{t('tariff.perMillion')}</span>
      </div>
      <table className="dsp-table dsp-tariff-table">
        <caption className="dsp-sr-only">{title} · {t('tariff.perMillion')}</caption>
        <thead>
          <tr>
            <th scope="col" />
            <th scope="col" className="dsp-num">{t('tariff.hit')}</th>
            <th scope="col" className="dsp-num">{t('tariff.miss')}</th>
            <th scope="col" className="dsp-num">{t('tariff.output')}</th>
          </tr>
        </thead>
        <tbody>
          {models.map(({ key, label }) => {
            const rates = getDeepSeekRates(key, peak);
            return (
              <tr key={key}>
                <th scope="row">{label}</th>
                <td className="dsp-num">{formatRateUsd(rates.cacheHit, lang)}</td>
                <td className="dsp-num">{formatRateUsd(rates.cacheMiss, lang)}</td>
                <td className="dsp-num">{formatRateUsd(rates.output, lang)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

export function PulseSection({ useProjection, useSessions, sessionId, refreshProjections, balanceStore, openDashboard, t }) {
  const [now, setNow] = useState(() => Date.now());
  const { totals, subagents } = useSessionUsage({ useProjection, useSessions, sessionId, refreshProjections });
  const balance = useDeepSeekBalance(balanceStore, totals?.calls ?? 0);
  const schedule = useMemo(() => getPeakSchedule(now), [now]);
  const lang = resolveClientLanguage();

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Opening the Session panel is a user request for fresh account facts.
  useEffect(() => {
    void balanceStore.refresh();
  }, [balanceStore]);

  const state = schedule.peak ? 'peak' : 'off-peak';
  const statusText = schedule.peak ? t('status.peak') : t('status.offPeak');
  const statusHint = schedule.peak ? t('status.peakHint') : t('status.offPeakHint');
  const hasPriced = Boolean(totals && totals.pricedCalls > 0);
  const priced = totals?.priced;
  const pricedInputTokens = priced
    ? priced.uncachedInputTokens + priced.cacheReadTokens + priced.cacheWriteTokens
    : 0;
  const hitRate = priced ? formatPercent(priced.cacheReadTokens, pricedInputTokens, lang) : null;
  const hitRatePercent = priced && pricedInputTokens > 0
    ? Math.max(0, Math.min(100, (priced.cacheReadTokens / pricedInputTokens) * 100))
    : null;
  const nextLabel = schedule.nextIsPeak ? t('status.nextPeak') : t('status.nextOffPeak');
  const nextTransition = schedule.nextTransitionAt;
  const nextWhen = nextTransition === null ? null : formatLocalDateTime(nextTransition, lang);
  const nextDuration = nextTransition === null ? null : formatCountdown(nextTransition - now, t);
  const calendarVerified = schedule.verified;

  return (
    <>
      <style>{styles}</style>
      <div
        className="dsp-inline"
        data-state={state}
        data-verified={calendarVerified ? 'true' : 'false'}
      >
        <div className="dsp-ambience" aria-hidden="true" />
        <div className="dsp-credit-row">
          <span className="dsp-credit-rule" aria-hidden="true" />
          <a
            className="dsp-credit-link"
            href="https://visiongaiatechnology.de"
            target="_blank"
            rel="noopener noreferrer"
          >
            Designed by VisionGaiaTechnology
          </a>
          <span className="dsp-credit-rule" aria-hidden="true" />
        </div>
        <section className="dsp-hero dsp-glass" aria-label={statusText}>
          <div className="dsp-hero-top">
            <span className="dsp-badge" data-state={state}>
              <i className="dsp-status-dot" aria-hidden="true" />
              {statusText}
              {!calendarVerified && <span aria-hidden="true">*</span>}
            </span>
            <span className="dsp-hero-mark" aria-hidden="true">
              <PulseMark size={24} />
            </span>
          </div>
          <div className="dsp-section-kicker">{nextLabel}</div>
          {nextWhen !== null && nextDuration !== null && nextTransition !== null ? (
            <>
              <div className="dsp-next-time">{nextWhen}</div>
              <div className="dsp-next-sub">
                {t('status.in', { duration: nextDuration })}
                <span className="dsp-dot-sep" aria-hidden="true">·</span>
                {t('status.beijingClock', { time: formatBeijingDateTime(nextTransition, lang) })}
              </div>
            </>
          ) : (
            <div className="dsp-next-time">—</div>
          )}
          <div className="dsp-clockline">
            {t('status.current', {
              beijing: formatBeijingClock(now, lang),
              local: formatLocalClock(now, lang),
            })}
          </div>
          {!calendarVerified && (
            <p className="dsp-provisional">{t('status.provisional')}</p>
          )}
        </section>

        <Timeline now={now} lang={lang} t={t} />
        <div className="dsp-rule" aria-hidden="true" />

        <section className="dsp-cost dsp-glass" aria-label={t('cost.title')}>
          <div className="dsp-section-head">
            <span className="dsp-section-kicker">{t('cost.title')}</span>
            <span className="dsp-section-meta">{t('cost.note')}</span>
          </div>
          <div className="dsp-amount" data-empty={hasPriced ? 'false' : 'true'}>
            {hasPriced ? formatUsd(priced.costNanoUsd, lang) : '—'}
          </div>
          {hasPriced ? (
            <>
              <p className="dsp-status-hint">{statusHint}</p>
              <div className="dsp-metric-row">
                <div className="dsp-metric">
                  <span>{t('cost.cacheSaved')}</span>
                  <strong data-tone="success">{formatUsd(priced.cacheSavingsNanoUsd, lang)}</strong>
                </div>
                <div className="dsp-metric">
                  <span>{t('cost.cacheHitRate')}</span>
                  <strong>{hitRate ?? '—'}</strong>
                  {hitRatePercent !== null && (
                    <span className="dsp-meter" aria-hidden="true">
                      <i style={{ width: `${hitRatePercent}%` }} />
                    </span>
                  )}
                </div>
              </div>
              <p className="dsp-fine">
                {t('cost.withoutCache', { amount: formatUsd(priced.baselineCostNanoUsd, lang) })}
              </p>
              <p className="dsp-fine">
                {t('cost.callMix', {
                  peak: formatInteger(totals.peakCalls, lang),
                  offPeak: formatInteger(totals.offPeakCalls, lang),
                })}
              </p>
              {subagents !== null && subagents.totals.calls > 0 && (
                <p className="dsp-fine dsp-subagent-line">
                  {t('cost.subagentsIncluded', {
                    calls: formatInteger(subagents.totals.calls, lang),
                    cost: formatUsd(subagents.totals.priced.costNanoUsd, lang),
                  })}
                </p>
              )}
            </>
          ) : (
            <p className="dsp-hint">{t('cost.noUsage')}</p>
          )}
        </section>
        <BalanceSection balance={balance} lang={lang} t={t} />

        <UsageCaveats totals={totals} lang={lang} t={t} />
        {hasPriced && <PricedUsage totals={totals} lang={lang} t={t} />}
        {hasPriced && <ModelSplit totals={totals} lang={lang} t={t} />}
        <TariffTable peak={schedule.peak} lang={lang} t={t} />
        {typeof openDashboard === 'function' && (
          <button
            type="button"
            className="dsp-dashboard-launch dsp-glass"
            onClick={openDashboard}
          >
            <span className="dsp-launch-mark" aria-hidden="true"><PulseMark size={24} /></span>
            <span className="dsp-launch-copy">
              <strong>{t('dashboard.open')}</strong>
              <small>{t('dashboard.guide')}</small>
            </span>
            <span className="dsp-launch-arrow" aria-hidden="true">→</span>
          </button>
        )}

        <footer className="dsp-footer dsp-notes dsp-glass">
          <p>{t('footer.prices', { date: formatCalendarDate(DEEPSEEK_TARIFF.verifiedOn, lang) })}</p>
          <p>{t('footer.rules')}</p>
          <p>{t('footer.scope')}</p>
          <p>
            {calendarVerified
              ? t('footer.calendar', { year: schedule.beijingYear })
              : t('footer.calendarMissing')}
          </p>
        </footer>
      </div>
    </>
  );
}
