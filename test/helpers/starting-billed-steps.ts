/** LOOKUP-KEEP-1: billed lines whose rate starts at the one of their client. */
import { BILLABLE } from './billable-fixture.js';
import { CHARGE, chargeChanges } from './billed-charge-fixture.js';
import type { Step } from './three-in-one-setup.js';

export const N = 'northstar.app:';
export const LINES = 'custom_job_lines';
export const RATE = `${N}field.${LINES}_agreed_rate`;
const step = (name: string, patch: unknown): Step =>
  ({ name, draft: () => patch }) as Step;
const rate = { label: 'Agreed rate', type: 'decimal', scale: 2 };
export const SETUP = [
  ...chargeChanges().map((patch, at) => step(`Billing ${String(at)}`, patch)),
  step('Rates and notes', {
    kind: 'changeSet',
    patches: [
      { kind: 'addField', entity: BILLABLE.client, field: rate },
      {
        kind: 'addLink',
        entity: CHARGE.jobLines,
        label: 'Client',
        target: BILLABLE.client,
      },
      { kind: 'addField', entity: CHARGE.jobLines, field: rate },
      {
        kind: 'addField',
        entity: CHARGE.jobLines,
        field: { label: 'Highest rate', type: 'decimal', scale: 2 },
      },
      {
        kind: 'addField',
        entity: CHARGE.jobLines,
        field: { label: 'Note', type: 'text' },
      },
    ],
  }),
];
export const START = step('A line starts at the rate of its client', {
  kind: 'declareStartingValue',
  entity: CHARGE.jobLines,
  fieldId: RATE,
  from: `${N}relation.${LINES}_client ${N}field.custom_client_agreed_rate`,
});
const V = 'v6';
const stored = (fieldId: string) => ({
  schemaVersion: V,
  kind: 'field',
  fieldId,
  select: 'value',
});
export const CEILING = step('Never above the highest rate', {
  kind: 'addValidation',
  rule: {
    kind: 'validationRule',
    schemaVersion: V,
    ruleId: `${N}rule.custom_highest_rate`,
    targetId: CHARGE.jobLines,
    boundOperationIds: ['create', 'update'].map(
      (one) => `${N}operation.${LINES}_${one}`,
    ),
    trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: V },
    absence: { kind: 'validationThreeValued', schemaVersion: V },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message: 'The rate is above the highest rate.',
    fieldAnchors: [RATE],
    predicate: {
      kind: 'comparison',
      schemaVersion: V,
      operator: 'lessThanOrEqual',
      left: stored(RATE),
      right: stored(`${N}field.${LINES}_highest_rate`),
    },
  },
});
