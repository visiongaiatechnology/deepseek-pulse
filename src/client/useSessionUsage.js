/** React binding that adds the local subagent tree to the current session usage. */

import { useEffect, useMemo, useRef } from 'react';

import { aggregateSessionUsage } from './subagentUsage.js';

export function useSessionUsage({ useProjection, useSessions, sessionId, refreshProjections }) {
  const ownTotals = useProjection('deepseekPulse');
  const summaries = useSessions((state) => state.byId);
  const projections = useSessions((state) => state.projectionsBySession);

  const result = useMemo(() => aggregateSessionUsage({
    rootSessionId: sessionId,
    ownTotals,
    summaries,
    projections,
  }), [ownTotals, summaries, projections, sessionId]);
  const attempted = useRef(new Set());
  useEffect(() => {
    if (typeof refreshProjections !== 'function') return;
    for (const id of result.unresolvedSessions ?? []) {
      if (attempted.current.has(id)) continue;
      attempted.current.add(id);
      void Promise.resolve(refreshProjections(id)).catch(() => {});
    }
  }, [result.unresolvedSessions, refreshProjections]);
  return result;
}
