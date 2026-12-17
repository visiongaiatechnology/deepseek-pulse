/** Compact account-wallet block inside the cost area. */

import {
  formatTotalBalance,
  formatWalletList,
  positiveBonusWallets,
} from './balance.js';
import { formatLocalClock } from './format.js';

function isBusy(status) {
  return status === 'loading' || status === 'refreshing' || status === 'idle';
}

export function BalanceSection({ balance, lang, t }) {
  const recharge = balance.recharge ?? [];
  const bonusWallets = balance.bonusWallets ?? [];
  const hasData = balance.recharge !== null && balance.bonusWallets !== null;
  const busy = isBusy(balance.status);
  const total = hasData ? formatTotalBalance(recharge, bonusWallets, lang) : '';
  const rechargeText = formatWalletList(recharge, lang);
  const bonusText = formatWalletList(positiveBonusWallets(bonusWallets), lang);
  const canRefresh = balance.status !== 'unavailable' && balance.status !== 'idle';

  return (
    <section
      className="dsp-balance dsp-glass"
      aria-label={t('balance.title')}
      aria-busy={busy}
    >
      <div className="dsp-balance-head">
        <span className="dsp-section-kicker">
          {t('balance.title')}
        </span>
        <span className="dsp-balance-actions">
          {balance.fetchedAt !== null && (
            <span className="dsp-section-meta">
              {t('balance.updated', { time: formatLocalClock(balance.fetchedAt, lang) })}
            </span>
          )}
          {canRefresh && (
            <button
              type="button"
              className="dsp-refresh"
              disabled={busy}
              aria-label={t('balance.refresh')}
              onClick={() => { void balance.refresh(); }}
            >
              {busy ? t('balance.refreshing') : t('balance.refreshShort')}
            </button>
          )}
        </span>
      </div>

      {hasData ? (
        total.length > 0 ? (
          <>
            <div className="dsp-balance-main">
              <span>{t('balance.total')}</span>
              <strong>{total}</strong>
            </div>
            <dl className="dsp-balance-breakdown">
              {rechargeText.length > 0 && (
                <div className="dsp-balance-row">
                  <dt>{t('balance.recharge')}</dt>
                  <dd>{rechargeText}</dd>
                </div>
              )}
              {bonusText.length > 0 && (
                <div className="dsp-balance-row">
                  <dt>{t('balance.bonus')}</dt>
                  <dd>{bonusText}</dd>
                </div>
              )}
            </dl>
            {balance.status === 'failed' && (
              <p className="dsp-warning">{t('balance.stale')}</p>
            )}
          </>
        ) : (
          <p className="dsp-hint">{t('balance.empty')}</p>
        )
      ) : balance.status === 'failed' ? (
        <p className="dsp-warning">{t('balance.failed')}</p>
      ) : balance.status === 'unavailable' ? (
        <p className="dsp-hint">{t('balance.unavailable')}</p>
      ) : (
        <p className="dsp-hint">{t('balance.loading')}</p>
      )}
    </section>
  );
}
