/** Composer-dock readout: tariff state, session cost and remaining balance. */

import { useEffect, useMemo, useState } from 'react';

import { getPeakSchedule } from '../shared/peak-time.js';
import { PulseMark } from './PulseMark.jsx';
import { formatTotalBalance } from './balance.js';
import {
  formatInteger,
  formatUsd,
  resolveClientLanguage,
} from './format.js';
import styles from './styles.js';
import { useDeepSeekBalance } from './useDeepSeekBalance.js';
import { useSessionUsage } from './useSessionUsage.js';

const TICK_MS = 1000;

export function PulseDock({ useProjection, useSessions, sessionId, refreshProjections, t, balanceStore }) {
  const [now, setNow] = useState(() => Date.now());
  const { totals } = useSessionUsage({ useProjection, useSessions, sessionId, refreshProjections });
  const balance = useDeepSeekBalance(balanceStore, totals?.calls ?? 0);
  const schedule = useMemo(() => getPeakSchedule(now), [now]);
  const lang = resolveClientLanguage();

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);

  const statusText = schedule.peak ? t('pill.peak') : t('pill.offPeak');
  const displayStatus = schedule.verified ? statusText : `${statusText}*`;
  const hasPriced = Boolean(totals && totals.pricedCalls > 0);
  const hasUnpriced = Boolean(totals && totals.unpricedCalls > 0);
  const costText = hasPriced ? formatUsd(totals.priced.costNanoUsd, lang) : null;

  const balanceReady = balance.recharge !== null && balance.bonusWallets !== null;
  const balanceTotal = balanceReady
    ? formatTotalBalance(balance.recharge, balance.bonusWallets, lang)
    : '';
  const balanceLine = balanceTotal.length > 0
    ? t('pill.balance', { amount: balanceTotal })
    : (balance.status === 'idle' || balance.status === 'loading')
      ? t('pill.balanceLoading')
      : null;
  const unpricedLine = hasUnpriced
    ? t('pill.unpricedCount', { calls: formatInteger(totals.unpricedCalls, lang) })
    : null;
  const detailLine = [balanceLine, unpricedLine].filter(Boolean).join(' · ');

  return (
    <>
      <style>{styles}</style>
      <span className="dsp-anchor" data-deepseek-pulse="">
        <span
          className="dsp-pill"
          data-state={schedule.peak ? 'peak' : 'off-peak'}
          data-verified={schedule.verified ? 'true' : 'false'}
          title={t('pill.hint')}
        >
          <span className="dsp-pill-row">
            <PulseMark size={14} className="dsp-pill-icon" />
            <span className="dsp-status-label">{displayStatus}</span>
            {costText !== null && (
              <>
                <span className="dsp-pill-sep" aria-hidden="true">·</span>
                <span className="dsp-pill-cost">
                  {costText}
                  {hasUnpriced && <span className="dsp-pill-star" aria-hidden="true">*</span>}
                </span>
              </>
            )}
          </span>
          {detailLine.length > 0 && (
            <span className="dsp-pill-balance">{detailLine}</span>
          )}
        </span>
      </span>
    </>
  );
}
