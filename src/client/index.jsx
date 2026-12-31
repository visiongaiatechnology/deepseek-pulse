/**
 * Browser half of DeepSeek Pulse: dictionaries, dock readout, Session panel
 * section and the right-sidebar usage dashboard.
 */

import { createBalanceStore } from './balanceStore.js';
import { dictionaries, NS } from './dictionary.js';
import { PulseDock } from './PulseDock.jsx';
import { PulseDashboard } from './PulseDashboard.jsx';
import { PulseSection } from './PulseSection.jsx';
import { createPulseRemoteClient } from './pulseRemote.js';

export const inject = ['slots', 'locale', 'sessions', 'remote', 'remote:account'];
export { NS };

export const PULSE_DASHBOARD_TAB_ID = '@local/deepseek-pulse/dashboard';
export const PULSE_DASHBOARD_TAB_KIND = 'deepseek-pulse.dashboard';

/** Balance is account data, read only through the official DSH Remote. */
function createBalanceLoader(ctx) {
  return async () => {
    const accountUi = ctx.get('accountUi');
    if (accountUi === undefined) return null;
    const account = ctx.remote?.account;
    if (typeof account?.getBalance !== 'function') return null;
    const metadata = accountUi.clientMetadata(ctx.locale.getSnapshot().active);
    const result = await account.getBalance(metadata);
    return result.ok ? result.value : { status: 'failed' };
  };
}

/** Open the dashboard in the current Session's right Sidebar, if present. */
function createOpenDashboard(ctx) {
  return () => {
    const sidebar = typeof ctx.get === 'function' ? ctx.get('sidebarRight') : undefined;
    if (sidebar === undefined || typeof sidebar.openTab !== 'function') return;
    try {
      sidebar.openTab(PULSE_DASHBOARD_TAB_KIND);
    } catch {
      // A composition without the right-sidebar tab type keeps the other Pulse surfaces.
    }
  };
}

export function apply(ctx) {
  ctx.effect(
    () => ctx.locale.register(NS, dictionaries),
    'deepseek-pulse: dictionaries',
  );
  const t = ctx.locale.bind(NS);
  const balanceStore = createBalanceStore(createBalanceLoader(ctx));
  ctx.effect(() => () => { balanceStore.dispose() }, 'deepseek-pulse: balance store');
  const refreshProjections = (sessionId) => ctx.sessions.refreshProjections(sessionId);
  const pulseRemote = createPulseRemoteClient(ctx);
  // Mount the contribution eagerly so opening the dashboard never waits for
  // plugin activation; the dashboard itself awaits the same promise on calls.
  void pulseRemote.mount().catch(() => {});
  const openDashboard = createOpenDashboard(ctx);

  const DockWithStore = (props) => <PulseDock {...props} balanceStore={balanceStore} refreshProjections={refreshProjections} />;
  const SectionWithStore = (props) => (
    <PulseSection
      {...props}
      balanceStore={balanceStore}
      refreshProjections={refreshProjections}
      openDashboard={openDashboard}
    />
  );
  const DashboardWithData = (props) => <PulseDashboard {...props} dataClient={pulseRemote} />;

  ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
    name: 'conversation.composer.dock',
    id: 'deepseek-pulse',
    order: 2,
    locale: NS,
  }, DockWithStore));

  ctx.slots.inject('conversation.session.panel.section', () => ctx.slots.register({
    name: 'conversation.session.panel.section',
    id: 'deepseek-pulse',
    order: 50,
    label: () => t('section.title'),
    locale: NS,
  }, SectionWithStore));

  // The dashboard tab is optional: a composition without the right Sidebar
  // keeps the dock and Session panel fully functional.
  ctx.inject(['sidebarRightTabs'], (tabScope) => {
    tabScope.effect(() => tabScope.sidebarRightTabs.register({
      id: PULSE_DASHBOARD_TAB_ID,
      kind: PULSE_DASHBOARD_TAB_KIND,
      title: () => t('dashboard.tab'),
      guide: [{
        id: PULSE_DASHBOARD_TAB_ID,
        order: 60,
        title: () => t('dashboard.tab'),
        description: () => t('dashboard.guide'),
      }],
    }), 'deepseek-pulse: dashboard tab type');
    tabScope.slots.inject('sidebar.right.pane.tab', () => tabScope.slots.register({
      name: 'sidebar.right.pane.tab',
      key: PULSE_DASHBOARD_TAB_ID,
      locale: NS,
    }, DashboardWithData));
  });
}
