/** Browser half of DeepSeek Pulse: dictionaries, dock readout and Session panel section. */

import { createBalanceStore } from './balanceStore.js';
import { dictionaries, NS } from './dictionary.js';
import { PulseDock } from './PulseDock.jsx';
import { PulseSection } from './PulseSection.jsx';

export const inject = ['slots', 'locale', 'sessions', 'remote', 'remote.account'];
export { NS };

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

export function apply(ctx) {
  ctx.effect(
    () => ctx.locale.register(NS, dictionaries),
    'deepseek-pulse: dictionaries',
  );
  const t = ctx.locale.bind(NS);
  const balanceStore = createBalanceStore(createBalanceLoader(ctx));
  ctx.effect(() => () => { balanceStore.dispose() }, 'deepseek-pulse: balance store');
  const refreshProjections = (sessionId) => ctx.sessions.refreshProjections(sessionId);

  const DockWithStore = (props) => <PulseDock {...props} balanceStore={balanceStore} refreshProjections={refreshProjections} />;
  const SectionWithStore = (props) => <PulseSection {...props} balanceStore={balanceStore} refreshProjections={refreshProjections} />;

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
}
