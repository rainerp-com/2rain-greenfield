/**
 * PAY-FILE-1: a company that pays by a file. Every record type is made in
 * Customize, and "Reed dues" is one that no code and no engine ever names.
 */
import { BILL, field, relation, role } from './bill-control-designs.js';
import {
  bankControl,
  FILE_VIEW,
  PARTY,
  PAYMENT_TYPE,
  PAYMENTS,
} from './bank-file-designs.js';
import {
  FILES,
  FILES_SOURCE,
} from '../../packages/canonical-model/src/files-source.js';
import {
  OPEN_DOCUMENT,
  OPEN_DOCUMENTS_SOURCE,
} from '../../packages/canonical-model/src/open-document-source.js';
import { NS, type Json } from './monthly-books-designs.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';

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

export const REED_FEE = 'custom_reed_fee';
/** AI-WARNS-1: a made-up type that the books post, warned of on its Issue when
 * the account of its customer was changed lately. */
export const reedFee = (): Json[] => [
  {
    kind: 'changeSet',
    patches: openDocument(`${NS}:entity.${REED_FEE}`, 'Reed fee', PARTY, 'RF'),
  },
  warnedIssue(REED_FEE, 'customer'),
];
export const partyAccount = (): Json => ({
  kind: 'addField',
  entity: PARTY,
  field: { label: 'Bank account', type: 'text' },
});
/** Who issues this is told that the account of its party was changed lately. */
export const warnedIssue = (type: string, party: string): Json => ({
  kind: 'guardMove',
  entity: `${NS}:entity.${type}`,
  action: 'Issue',
  requires: {
    kind: 'unchangedFor',
    link: relation(`${type}_${party}`),
    field: 'Bank account',
    days: 14,
  },
  otherwise: 'warn',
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
    kind: 'addLink',
    entity: REED,
    label: 'Keeper',
    target: PARTY,
    required: false,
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
const seesReed = (roleKey: string, label: string, more: Json): Json[] => [
  role(roleKey, label, [
    'legal_entity_read',
    'party_read',
    'custom_reed_dues_read',
    'custom_reed_dues_update',
  ]),
  {
    kind: 'declareRoleReads',
    roleKey,
    entity: REED,
    hiddenFields: [],
    ...more,
  },
];
/** Who changes the dues and is not shown what is owed; who sees only the dues
 * they keep. */
export const reedReaders = (): Json[] => [
  ...seesReed('counter', 'Counter', {
    hiddenFields: [field('custom_reed_dues_owed')],
  }),
  ...seesReed('mower', 'Mower', {
    ownBy: relation('custom_reed_dues_keeper'),
  }),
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

const column = (local: string) =>
  `${NS}:list_column.custom_office_payment_list_${local}`;
const paymentView = (more: Json): Json => ({
  kind: 'saveListView',
  surface: PAYMENTS,
  columns: [
    column('pay_to_account'),
    column('amount'),
    column('currency'),
    column('document_date'),
    column('name'),
  ],
  sort: [{ column: column('amount'), direction: 'descending' }],
  filters: [],
  fileDates: 'YYYYMMDD',
  ...more,
});
/** The company's own file, in two layouts that nobody but this test knows. */
export const fixedLayout = (): Json => ({
  amounts: 'smallest',
  first: [
    { kind: 'text', text: 'H', width: 1 },
    { kind: 'fileNumber', width: 5, fill: 'zero' },
    { kind: 'day', width: 8 },
    { kind: 'text', text: '', width: 22 },
  ],
  each: [
    { kind: 'text', text: 'D', width: 1 },
    { kind: 'recordNumber', width: 5, fill: 'zero' },
    { kind: 'column', column: column('pay_to_account'), width: 18 },
    { kind: 'column', column: column('amount'), width: 12, fill: 'zero' },
  ],
  last: [
    { kind: 'text', text: 'T', width: 1 },
    { kind: 'count', width: 5, fill: 'zero' },
    { kind: 'text', text: '', width: 18 },
    { kind: 'sum', column: column('amount'), width: 12, fill: 'zero' },
  ],
});
export const semicolonLayout = (): Json => ({
  separator: 'semicolon',
  amounts: 'comma',
  rowEnd: 'lf',
  each: [
    { kind: 'column', column: column('name') },
    { kind: 'column', column: column('pay_to_account'), mayBeEmpty: true },
    { kind: 'column', column: column('amount') },
  ],
  last: [
    { kind: 'text', text: 'SUM' },
    { kind: 'count' },
    { kind: 'sum', column: column('amount') },
  ],
});
const viewId = (local: string) =>
  `${NS}:list_view.custom_custom_office_payment_list_${local}`;
export const KEPT_VIEW = viewId('kept_file');
export const COPIED_VIEW = viewId('copied_file');
export const LOOSE_VIEW = viewId('bookkeeper');
export const keptFiles = (): Json[] => [
  paymentView({
    label: 'Kept file',
    fileLayout: fixedLayout(),
    fileOnce: true,
  }),
  // A copy of it is no way round, and another program's file stays free.
  paymentView({
    label: 'Copied file',
    fileLayout: semicolonLayout(),
    fileOnce: true,
  }),
  paymentView({ label: 'Bookkeeper', fileLayout: semicolonLayout() }),
];
export const reedView = (): Json => ({
  kind: 'saveListView',
  surface: `${NS}:surface.custom_reed_dues_list`,
  label: 'Reed file',
  columns: ['name', 'owed', 'currency'].map(
    (local) => `${NS}:list_column.custom_reed_dues_list_${local}`,
  ),
  sort: [],
  filters: [],
  fileDates: 'YYYY-MM-DD',
  fileOnce: true,
  fileLayout: {
    separator: 'bar',
    amounts: 'point',
    each: [
      {
        kind: 'column',
        column: `${NS}:list_column.custom_reed_dues_list_name`,
      },
      {
        kind: 'column',
        column: `${NS}:list_column.custom_reed_dues_list_owed`,
      },
    ],
    last: [
      { kind: 'fileNumber' },
      {
        kind: 'sum',
        column: `${NS}:list_column.custom_reed_dues_list_owed`,
      },
    ],
  },
});
/** Kept as well, and written as an ordinary file. */
export const reedPlainView = (): Json => ({
  ...reedView(),
  label: 'Reed plain',
  fileLayout: undefined,
});
export const REED_PLAIN_VIEW = `${NS}:list_view.custom_custom_reed_dues_list_reed_plain`;
export const REED_VIEW = `${NS}:list_view.custom_custom_reed_dues_list_reed_file`;
const over = (surface: string, listLabel: string, more: Json): Json => ({
  kind: 'saveListView',
  surface,
  listLabel,
  label: 'All of them',
  sort: [],
  filters: [],
  ...more,
});
/** The files as a list, and a file of what an engine works out: what is owed. */
export const engineLists = (): Json[] => [
  over(FILES_SOURCE, 'Files made', {
    columns: [FILES.name, FILES.sums, FILES.by, FILES.counts, FILES.reason],
  }),
  over(OPEN_DOCUMENTS_SOURCE, 'Still open', {
    columns: [OPEN_DOCUMENT.title, OPEN_DOCUMENT.left, OPEN_DOCUMENT.currency],
    fileDates: 'DDMMYYYY',
    fileLayout: {
      separator: 'tab',
      amounts: 'smallest',
      each: [
        { kind: 'column', column: OPEN_DOCUMENT.title },
        { kind: 'column', column: OPEN_DOCUMENT.left },
      ],
      last: [{ kind: 'count' }, { kind: 'sum', column: OPEN_DOCUMENT.left }],
    },
  }),
];
/** Everything: twelve bills are paid, and their payments are one file. */
export const fileControl = (): Json[] => [
  ...payControl(),
  ...keptFiles(),
  reedView(),
  reedPlainView(),
  ...engineLists(),
];
export { FILE_VIEW };
export const OPEN_VIEW = `${NS}:list_view.custom_custom_still_open_list_all_of_them`;
