/**
 * PAY-FILE-1: a company that pays by a file. Every record type is made in
 * Customize, and "Reed dues" is one that no code and no engine ever names.
 */
import { BILL, field, relation } from './bill-control-designs.js';
import { bankControl, PARTY, PAYMENT_TYPE } from './bank-file-designs.js';
import { NS, type Json } from './monthly-books-designs.js';

export const PAID_TO = relation('custom_office_payment_supplier');
/** Who pays is told that the account of the supplier was changed lately. */
export const changedAccount = (
  otherwise: 'refuse' | 'warn' = 'warn',
  days = 14,
): Json => ({
  kind: 'guardMove',
  entity: PAYMENT_TYPE,
  action: 'Issue',
  requires: {
    kind: 'unchangedFor',
    link: PAID_TO,
    field: 'Bank account',
    days,
  },
  otherwise,
});

export const REED = `${NS}:entity.custom_reed_dues`;
/** A made-up record type with a stage, an amount and a text of its own. */
export const reedDues = (): Json[] => [
  {
    kind: 'addRecordType',
    label: 'Reed dues',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Currency', type: 'currency', required: true },
      {
        label: 'Owed',
        type: 'money',
        currency: { kind: 'stored', fieldLabel: 'Currency' },
      },
      { label: 'Meadow', type: 'text' },
    ],
  },
  {
    kind: 'declareLifecycle',
    entity: REED,
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Cut' }],
    transitions: [{ label: 'Cut it', from: 'Open', to: 'Cut' }],
  },
];
export const WARNING = field('custom_party_warning');
/** A bill of a supplier whose warning was written these days is not issued. */
export const heldByWarning = (): Json[] => [
  {
    kind: 'addField',
    entity: PARTY,
    field: { label: 'Warning', type: 'text' },
  },
  {
    kind: 'guardMove',
    entity: BILL,
    action: 'Issue',
    requires: {
      kind: 'unchangedFor',
      link: relation('custom_office_bill_supplier'),
      field: 'Warning',
      days: 3,
    },
  },
];
export const MEADOW = field('custom_reed_dues_meadow');
export const payControl = (): Json[] => [
  ...bankControl(),
  changedAccount(),
  ...heldByWarning(),
  ...reedDues(),
  {
    kind: 'guardMove',
    entity: REED,
    action: 'Cut it',
    requires: { kind: 'unchangedFor', field: 'Meadow', days: 7 },
  },
];
