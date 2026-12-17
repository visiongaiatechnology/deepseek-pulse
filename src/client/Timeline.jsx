/** Exact next-24-hours tariff rail; accessible text carries the same meaning. */

import { useMemo } from 'react';

import { getPeakTimeline } from '../shared/peak-time.js';
import { PEAK_DAY_MS, formatHours, formatLocalDateTime } from './format.js';

export function Timeline({ now, lang, t }) {
  const segments = useMemo(() => getPeakTimeline(now, PEAK_DAY_MS), [now]);
  let peakMs = 0;
  for (const segment of segments) {
    if (segment.peak) peakMs += segment.endMs - segment.startMs;
  }
  const offPeakMs = PEAK_DAY_MS - peakMs;
  const intervals = segments
    .filter((segment) => segment.peak)
    .map((segment) => t('timeline.interval', {
      from: formatLocalDateTime(segment.startMs, lang),
      to: formatLocalDateTime(segment.endMs, lang),
    }))
    .join('; ');
  const ariaLabel = t('timeline.aria', {
    intervals: intervals.length > 0 ? intervals : t('timeline.nonePeak'),
    peak: formatHours(peakMs, lang),
    offPeak: formatHours(offPeakMs, lang),
  });

  return (
    <div className="dsp-timeline">
      <div className="dsp-section-head">
        <span className="dsp-section-kicker">{t('timeline.title')}</span>
        <span className="dsp-legend">
          <span><i className="dsp-legend-dot" data-state="peak" aria-hidden />{t('timeline.legendPeak')}</span>
          <span><i className="dsp-legend-dot" data-state="off-peak" aria-hidden />{t('timeline.legendOffPeak')}</span>
        </span>
      </div>
      <div className="dsp-rail" role="img" aria-label={ariaLabel}>
        {segments.map((segment) => (
          <span
            key={segment.startMs}
            className="dsp-segment"
            data-state={segment.peak ? 'peak' : 'off-peak'}
            style={{ flexGrow: segment.endMs - segment.startMs }}
          />
        ))}
      </div>
      <div className="dsp-rail-labels" aria-hidden="true">
        <span>{t('timeline.now')}</span>
        <span>{t('timeline.end')}</span>
      </div>
    </div>
  );
}
