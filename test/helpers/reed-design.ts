/**
 * BILL-IN-1: a cutter of reeds, which no line of the program names. Growers send
 * slips for what was cut; a slip names its grower and the cutting it is for, and
 * each of its bundles a sort. Everything is made as Customize makes it.
 */
import { MAIL_SOURCES } from '../../packages/canonical-model/src/mail-source-ids.js';
import { readyList } from './source-lists.js';
import { entity, field, flowRelease, relation } from './workflow-flow-world.js';

const cad = { type: 'money', currency: { kind: 'fixed', code: 'CAD' } };
const type = (label: string, fields: object[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields,
});
const link = (
  owner: string,
  label: string,
  target: string,
  required = false,
) => ({
  kind: 'addLink',
  entity: entity(owner),
  label,
  target: entity(target),
  required,
});
const text = (label: string, more: object = {}) => ({
  label,
  type: 'text',
  ...more,
});

export const SLIP = 'reed_slip';
export const BUNDLE = 'reed_slip_lines';
export const CUT = 'reed_cutting_lines';
export const REED_TYPES = [
  'reed_grower',
  'reed_sort',
  'reed_cutting',
  CUT,
  SLIP,
  BUNDLE,
];
const PAPER = 'northstar.app:category.custom_reed_slip_paper';
export const reedDesign: readonly object[] = [
  type('Reed grower', [
    text('Name', { required: true }),
    text('Code', { unique: 'company' }),
    text('Writes from'),
    text('Where it goes'),
  ]),
  type('Reed sort', [
    text('Name', { required: true }),
    text('Code', { unique: 'company' }),
  ]),
  type('Reed cutting', [text('Name', { required: true, unique: 'company' })]),
  {
    kind: 'addLineTable',
    entity: entity('reed_cutting'),
    label: 'Cuts',
    fields: [text('Note'), { label: 'Count', type: 'decimal', scale: 2 }],
  },
  link(CUT, 'Sort', 'reed_sort'),
  type('Reed slip', [
    text('Number', { required: true }),
    { label: 'Slip date', type: 'date' },
    text('Remark'),
  ]),
  {
    kind: 'addLineTable',
    entity: entity(SLIP),
    label: 'Bundles',
    fields: [
      text('Note'),
      { label: 'Count', type: 'decimal', scale: 2, required: true },
      { label: 'Price', ...cad },
      { label: 'Amount', ...cad },
    ],
  },
  {
    kind: 'addDocumentField',
    schemaVersion: 'northstar.document-field/v1',
    type: 'files',
    entityId: entity(SLIP),
    fieldId: field(`${SLIP}_paper`),
    label: 'Paper',
    maxCount: 3,
    required: false,
    allowedCategoryIds: [PAPER],
  },
  {
    kind: 'addUploadCategory',
    schemaVersion: 'northstar.document-category/v1',
    entityId: entity(SLIP),
    fieldId: field(`${SLIP}_paper`),
    categoryId: PAPER,
    label: 'Slip',
    contentTypes: ['application/pdf'],
    maxBytes: 5_000_000,
    maxCount: 3,
    required: false,
    retentionClass: 'northstar.documents:retention.manual',
    visibility: 'internal',
    documentExpiryDate: null,
  },
  link(SLIP, 'Grower', 'reed_grower'),
  link(SLIP, 'Cutting', 'reed_cutting'),
  link(BUNDLE, 'Sort', 'reed_sort'),
  link(BUNDLE, 'Cut', CUT),
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: entity(BUNDLE),
    value: {
      kind: 'derived',
      fieldId: field(`${BUNDLE}_amount`),
      expression: {
        kind: 'arithmetic',
        operator: 'multiply',
        left: { kind: 'field', fieldId: field(`${BUNDLE}_count`) },
        right: { kind: 'field', fieldId: field(`${BUNDLE}_price`) },
      },
    },
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: entity(SLIP),
    value: {
      kind: 'total',
      label: 'Total',
      relationId: relation(`${BUNDLE}_parent`),
      operator: 'sum',
      aggregandFieldId: field(`${BUNDLE}_amount`),
    },
  },
  {
    kind: 'declareLifecycle',
    entity: entity(SLIP),
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Filed' }],
    transitions: [{ from: 'Open', to: 'Filed', label: 'File it' }],
  },
  {
    kind: 'guardMove',
    entity: entity(SLIP),
    action: 'File it',
    requires: {
      kind: 'noOther',
      same: [field(`${SLIP}_number`), relation(`${SLIP}_grower`)],
      states: ['Filed'],
    },
  },
];
/** The ready-made list over what was read, as a press in Customize drafts it. */
export const papersList = (before: readonly unknown[]) =>
  readyList(MAIL_SOURCES.papers)(flowRelease(before).authored as never);
export const PAPERS_LIST =
  'northstar.app:surface.custom_papers_that_were_read_list';
export const reedFill = (over: object = {}) => ({
  recordTypeId: entity(SLIP),
  fills: [
    field(`${SLIP}_number`),
    field(`${SLIP}_slip_date`),
    relation(`${SLIP}_grower`),
    relation(`${SLIP}_cutting`),
    field(`${BUNDLE}_note`),
    field(`${BUNDLE}_count`),
    field(`${BUNDLE}_price`),
    relation(`${BUNDLE}_sort`),
    relation(`${BUNDLE}_cut`),
  ],
  file: { fieldId: field(`${SLIP}_paper`), categoryId: PAPER },
  mostADay: 200,
  sharePercent: 50,
  sender: {
    relationId: relation(`${SLIP}_grower`),
    fieldId: field('reed_grower_writes_from'),
  },
  account: {
    relationId: relation(`${SLIP}_grower`),
    fieldId: field('reed_grower_where_it_goes'),
  },
  ...over,
});
