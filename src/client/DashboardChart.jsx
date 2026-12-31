/** Spend-over-time chart card for the Pulse dashboard. */

import { buildChartData } from './dashboardData.js';
import { formatInteger, formatUsd } from './format.js';

function chartTitleKey(granularity) {
  if (granularity === 'week') return 'dashboard.chart.week';
  if (granularity === 'month') return 'dashboard.chart.month';
  return 'dashboard.chart.day';
}

export function DashboardChart({ payload, lang, t }) {
  const granularity = payload.range.granularity;
  const data = buildChartData(payload.buckets, granularity, lang, t);
  const title = t(chartTitleKey(granularity));
  const total = payload.totals.priced.costNanoUsd;
  const hasPriced = payload.totals.pricedCalls > 0;

  return (
    <section className="dsp-dash-card dsp-dash-chart-card" aria-label={title}>
      <div className="dsp-dash-card-head">
        <div className="dsp-dash-card-heading">
          <span className="dsp-dash-card-kicker">{title}</span>
          <span className="dsp-dash-card-meta">{formatUsd(total, lang)}</span>
        </div>
        <div className="dsp-dash-legend" aria-hidden="true">
          <span><i className="dsp-swatch" data-kind="peak" />{t('timeline.legendPeak')}</span>
          <span><i className="dsp-swatch" data-kind="offpeak" />{t('timeline.legendOffPeak')}</span>
        </div>
      </div>

      {data.empty ? null : (
        <>
          <div
            className="dsp-chart"
            role="img"
            aria-label={t('dashboard.chart.aria', {
              total: formatUsd(total, lang),
              count: formatInteger(payload.buckets.length, lang),
            })}
          >
            <div className="dsp-chart-plot">
              {data.bars.map((bar) => (
                <div className="dsp-chart-col" key={bar.key} title={bar.title}>
                  <div className="dsp-chart-stack">
                    {bar.peakPct > 0 && (
                      <span
                        className="dsp-chart-bar"
                        data-band="peak"
                        style={{ height: `${bar.peakPct}%`, minHeight: '1px' }}
                      />
                    )}
                    {bar.offPeakPct > 0 && (
                      <span
                        className="dsp-chart-bar"
                        data-band="offpeak"
                        style={{ height: `${bar.offPeakPct}%`, minHeight: '1px' }}
                      />
                    )}
                    {bar.cost === 0 && bar.calls > 0 && (
                      <span className="dsp-chart-zero" aria-hidden="true" />
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div className="dsp-chart-labels" aria-hidden="true">
              {data.bars.map((bar) => (
                <span className="dsp-chart-label" key={bar.key}>
                  {bar.showLabel ? bar.shortLabel : ''}
                </span>
              ))}
            </div>
          </div>

          {!hasPriced && <p className="dsp-dash-note">{t('dashboard.chart.noPriced')}</p>}

          <details className="dsp-dash-details">
            <summary>{t('dashboard.chart.table')}</summary>
            <div className="dsp-dash-table-wrap">
              <table className="dsp-dash-table">
                <thead>
                  <tr>
                    <th scope="col">{t('dashboard.chart.date')}</th>
                    <th scope="col" className="dsp-dash-num">{t('dashboard.calls')}</th>
                    <th scope="col" className="dsp-dash-num">{t('usage.cost')}</th>
                  </tr>
                </thead>
                <tbody>
                  {payload.buckets.map((bucket) => (
                    <tr key={bucket.key}>
                      <th scope="row">{data.bars.find((bar) => bar.key === bucket.key)?.longLabel ?? bucket.key}</th>
                      <td className="dsp-dash-num">{formatInteger(bucket.totals.calls, lang)}</td>
                      <td className="dsp-dash-num">{formatUsd(bucket.totals.priced.costNanoUsd, lang)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
