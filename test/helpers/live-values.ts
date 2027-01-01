/** Invented record types, calculated and looked-up numbers, and one create button. */
import {
  entity,
  id,
  link,
  type as recordType,
} from './record-follows-fixture.js';

export const box = (name: string) => id('field', name);
export const relation = (name: string) => id('relation', name);
// The stored calculation reads exact whole decimals. A plain number
// is an integer field and cannot be the target of a decimal formula.
const number = (label: string) => ({ label, type: 'decimal', scale: 0 });
export const forms = [
  recordType('Zorble', ['Quantity', 'Price', 'Amount', 'Usual'].map(number)),
  recordType('Nimble', [number('Normal')]),
  link('zorble', 'Nimble', 'nimble'),
  recordType('Wisp', []),
  link('wisp', 'Zorble', 'zorble'),
];
export const calculation = {
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity('zorble'),
  value: {
    kind: 'derived',
    fieldId: box('zorble_amount'),
    expression: {
      kind: 'arithmetic',
      operator: 'multiply',
      left: { kind: 'field', fieldId: box('zorble_quantity') },
      right: { kind: 'field', fieldId: box('zorble_price') },
    },
    savedRecords: 'keep',
  },
} as const;
export const lookup = {
  kind: 'declareStartingValue',
  entity: entity('zorble'),
  fieldId: box('zorble_usual'),
  from: relation('zorble_nimble') + ' ' + box('nimble_normal'),
} as const;
export const button = {
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label: 'Make wisp',
  source: entity('zorble'),
  target: {
    kind: 'create',
    entity: entity('wisp'),
    header: [{ from: box('zorble_name'), to: box('wisp_name') }],
    backLink: relation('wisp_zorble'),
    repeat: 'once',
  },
} as const;
