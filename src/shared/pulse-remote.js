/**
 * Hand-written Client Remote contribution for DeepSeek Pulse.
 *
 * DSH's Typert generator only runs inside the Harness repository, so this
 * package supplies the same strict descriptor shape by hand. The Client Remote
 * validates these descriptors before mounting; the Host dispatches through its
 * source-mode binding for the `deepseekPulseUsage` service.
 */

import {
  PULSE_REMOTE_NAMESPACE,
  PULSE_REMOTE_PACKAGE,
  PULSE_REMOTE_SERVICE_KEY,
  validateBudgetRequest,
  validateDashboardRequest,
  validateRemoveBudgetRequest,
} from './pulse-contract.js';

export {
  PULSE_REMOTE_NAMESPACE,
  PULSE_REMOTE_PACKAGE,
  PULSE_REMOTE_SERVICE_KEY,
} from './pulse-contract.js';

function strictCodec(typeSymbol, parse) {
  return Object.freeze({
    mode: 'strict',
    typeSymbol,
    create: () => ({ parse }),
  });
}

function identity(value) {
  return value;
}

function descriptor(method, requestValidator, resultName) {
  const base = {
    id: `${PULSE_REMOTE_PACKAGE}#${PULSE_REMOTE_NAMESPACE}/${method}`,
    service: PULSE_REMOTE_SERVICE_KEY,
    namespace: PULSE_REMOTE_NAMESPACE,
    method,
    invocation: Object.freeze({ kind: 'direct' }),
  };
  const parameters = requestValidator === null
    ? []
    : [{
      name: 'request',
      wire: 'request',
      source: 'json',
      codec: strictCodec(
        `${PULSE_REMOTE_PACKAGE}#${PULSE_REMOTE_NAMESPACE}/${method}:request`,
        (value) => requestValidator(value, `deepseekPulse/${method}`),
      ),
    }];
  return Object.freeze({
    ...base,
    parameters: Object.freeze(parameters),
    result: strictCodec(
      `${PULSE_REMOTE_PACKAGE}#${PULSE_REMOTE_NAMESPACE}/${resultName ?? method}:result`,
      identity,
    ),
  });
}

export const PULSE_REMOTE_CONTRIBUTION = Object.freeze({
  package: PULSE_REMOTE_PACKAGE,
  descriptors: Object.freeze([
    descriptor('dashboard', validateDashboardRequest),
    descriptor('status', null),
    descriptor('exportCsv', validateDashboardRequest),
    descriptor('setBudget', validateBudgetRequest),
    descriptor('removeBudget', validateRemoveBudgetRequest),
  ]),
});

export default PULSE_REMOTE_CONTRIBUTION;
