/**
 * BILL-CONTROL-1, point 4: a company writes its suppliers' account numbers down
 * itself, a payment starts with the one of its supplier, and one saved view of
 * its payments is the file its bank reads. A role that pays sees no account.
 */
import {
  BILL,
  billControl,
  field,
  relation,
  role,
} from './bill-control-designs.js';
import {
  NS,
  PAYMENT_TYPE,
  ticksToPay,
  type Json,
} from './monthly-books-designs.js';

export const PARTY = `${NS}:entity.party`;
export const PARTY_ACCOUNT = field('custom_party_bank_account');
export const PAY_TO = field('custom_office_payment_pay_to_account');
export const PAYMENTS = `${NS}:surface.custom_office_payment_list`;
const column = (local: string) =>
  `${NS}:list_column.custom_office_payment_list_${local}`;
export const FILE_VIEW = `${NS}:list_view.custom_custom_office_payment_list_for_the_bank`;

/** The columns in the order of the company's bank, days as it writes them. */
export const bankFile = (fileDates = 'DD.MM.YYYY'): Json => ({
  kind: 'saveListView',
  surface: PAYMENTS,
  label: 'For the bank',
  columns: [
    column('pay_to_account'),
    column('amount'),
    column('currency'),
    column('document_date'),
    column('name'),
  ],
  sort: [{ column: column('amount'), direction: 'descending' }],
  filters: [],
  fileDates,
});
export const accounts = (): Json[] => [
  {
    kind: 'addField',
    entity: PARTY,
    field: { label: 'Bank account', type: 'text' },
  },
  {
    kind: 'addField',
    entity: PAYMENT_TYPE,
    field: { label: 'Pay to account', type: 'text' },
  },
  {
    kind: 'declareStartingValue',
    entity: PAYMENT_TYPE,
    fieldId: PAY_TO,
    from: `${relation('custom_office_payment_supplier')} ${PARTY_ACCOUNT}`,
  },
  {
    kind: 'arrangeLayout',
    surface: PAYMENTS,
    order: [PAY_TO],
  },
];
/** May issue a bill and pay it; may not approve, and reads neither an account
 * number nor what was agreed. */
export const payer = (): Json[] => [
  role('payer', 'Payer', [
    'legal_entity_read',
    'party_read',
    'custom_office_bill_read',
    'custom_office_bill_lines_read',
    'custom_office_bill_action_issue',
    'custom_office_payment_read',
    'custom_office_payment_create',
    'custom_office_payment_action_issue',
    'custom_office_allocation_read',
    'custom_office_allocation_create',
  ]),
  {
    kind: 'declareRoleReads',
    roleKey: 'payer',
    entity: PARTY,
    hiddenFields: [PARTY_ACCOUNT],
  },
];
export const bankControl = (): Json[] => [
  ...billControl(),
  ...accounts(),
  bankFile(),
  ...payer(),
  ticksToPay(),
];
export { BILL, PAYMENT_TYPE };
