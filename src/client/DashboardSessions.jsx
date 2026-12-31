/** Ranked session list for the Pulse dashboard. */

import { useState } from 'react';

import { formatInteger, formatPercent, formatUsd } from './format.js';

const COLLAPSED_ROWS = 5;

export function DashboardSessions({ payload, lang, t }) {
  const [expanded, setExpanded] = useState(false);
  const isTree = payload.scope.id === 'session';
  const list = isTree ? payload.sessionRows : payload.sessionGroups;
  const totalCount = isTree ? payload.sessionRowCount : payload.sessionGroupCount;
  if (!Array.isArray(list) || list.length === 0) return null;
  const rows = expanded ? list : list.slice(0, COLLAPSED_ROWS);
  const expandable = totalCount > COLLAPSED_ROWS;
  const totalCost = payload.totals.priced.costNanoUsd;

  return (
    <section className="dsp-dash-card dsp-dash-sessions" aria-label={isTree ? t('dashboard.sessions.tree') : t('dashboard.sessions')}>
      <div className="dsp-dash-card-head">
        <div className="dsp-dash-card-heading">
          <span className="dsp-dash-card-kicker">
            {isTree ? t('dashboard.sessions.tree') : t('dashboard.sessions')}
          </span>
        </div>
      </div>
      <div className="dsp-session-list">
        {rows.map((row, index) => {
          const title = typeof row.title === 'string' && row.title.trim().length > 0
            ? row.title.trim()
            : t('dashboard.session.unknown');
          const workspace = row.workspaceLabel ?? t('dashboard.workspace.unknown');
          const share = totalCost > 0 ? (row.totals.priced.costNanoUsd / totalCost) * 100 : 0;
          const cost = row.totals.pricedCalls > 0 ? formatUsd(row.totals.priced.costNanoUsd, lang) : '—';
          const shareText = formatPercent(row.totals.priced.costNanoUsd, totalCost, lang) ?? '—';
          const key = isTree ? row.sessionId : row.rootSessionId;
          return (
            <div className="dsp-session-row" key={key}>
              <span className="dsp-session-rank" aria-hidden="true">{index + 1}</span>
              <div className="dsp-session-main">
                <div className="dsp-session-title-line">
                  <span className="dsp-session-title" title={title}>{title}</span>
                  {isTree && row.isSubagent && (
                    <span className="dsp-tag">{t('dashboard.session.subagent')}</span>
                  )}
                  {!isTree && row.subagentSessionCount > 0 && (
                    <span className="dsp-tag">
                      {t('dashboard.session.subagents', {
                        count: formatInteger(row.subagentSessionCount, lang),
                      })}
                    </span>
                  )}
                </div>
                <span className="dsp-session-sub" title={row.workspaceId ?? workspace}>
                  {workspace}
                  {' · '}
                  {t('models.calls', { calls: formatInteger(row.totals.calls, lang) })}
                </span>
              </div>
              <div className="dsp-session-value">
                <strong>{cost}</strong>
                <span>{shareText}</span>
              </div>
              <div className="dsp-session-bar" aria-hidden="true">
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
            : t('dashboard.sessions.more', { count: formatInteger(totalCount, lang) })}
        </button>
      )}
    </section>
  );
}
