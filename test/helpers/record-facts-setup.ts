/**
 * FACTS-1: the company of THREE-IN-ONE-1 whose owner added visits that link to
 * a job, and three rules: a job closes when every visit is finished, a unit
 * sent to repair warns while a job on it is open, and a purchase order closes
 * when its goods receipts counted everything. All of it is design data.
 */
import {
  composeCompany,
  entity,
  link,
  recordType,
  relation,
  set,
  STEPS,
  TYPES,
  type Step,
} from './three-in-one-setup.js';

export const VISIT = 'custom_visits';
export const PURCHASE = 'custom_purchase_orders';
export const RECEIPT = 'custom_goods_receipts';
export const RECEIVED = `northstar.app:measure.${RECEIPT}`;

export const FACT_RULES = {
  close: {
    kind: 'guardMove',
    entity: entity(TYPES.job),
    action: 'Close',
    requires: {
      kind: 'linkedHereIn',
      link: relation(`${VISIT}_job`),
      states: ['Finished', 'Cancelled'],
      whenNone: 'allow',
    },
  },
  repair: {
    kind: 'guardMove',
    entity: entity(TYPES.unit),
    action: 'Send to repair',
    requires: {
      kind: 'linkedHereIn',
      link: relation(`${TYPES.job}_fleet_unit`),
      states: ['Closed'],
      whenNone: 'allow',
    },
    otherwise: 'warn',
  },
  received: {
    kind: 'guardMove',
    entity: entity(PURCHASE),
    action: 'Close',
    requires: { kind: 'countedInFull', count: RECEIVED },
  },
} as const;

export const visitsStep: Step = {
  name: 'Visits of a job',
  draft: () =>
    set([
      recordType('Visits', [{ label: 'Name', type: 'text', required: true }]),
      link(entity(VISIT), 'Job', entity(TYPES.job)),
      {
        kind: 'declareLifecycle',
        entity: entity(VISIT),
        initial: 'Planned',
        states: [
          { label: 'Planned' },
          { label: 'Finished', role: 'success' },
          { label: 'Cancelled', role: 'blocked' },
        ],
        transitions: [
          { label: 'Finish', from: 'Planned', to: 'Finished' },
          { label: 'Reopen', from: 'Finished', to: 'Planned' },
          { label: 'Cancel', from: 'Planned', to: 'Cancelled', cancels: true },
        ],
      },
    ]),
};
export const FACT_STEPS: readonly Step[] = [
  visitsStep,
  ...Object.entries(FACT_RULES).map(([name, rule]): Step => ({
    name: `rule: ${name}`,
    draft: () => rule,
  })),
];
export const composeFacts = (steps: readonly Step[] = FACT_STEPS) =>
  composeCompany([...STEPS, ...steps]);
