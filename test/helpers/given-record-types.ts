/**
 * LINES-AT-ONCE-1: the kite festival of `given-record-world.ts` as Customize
 * makes it, for a test that needs its design and no database.
 */
import { NS } from './change-history-fixture.js';

export const FESTIVAL = `${NS}:entity.custom_kite_festival`;
/** The first kind of lines is always called so; the second by its label. */
export const KITES = `${FESTIVAL}_lines`;
export const STALLS = `${FESTIVAL}_stalls`;
export const MAKER = `${NS}:entity.custom_kite_maker`;
export const of = (entity: string, kind: 'field' | 'relation', name: string) =>
  `${entity.replace(':entity.', `:${kind}.`)}_${name}`;
const cad = { type: 'money', currency: { kind: 'fixed', code: 'CAD' } };
export const type = (label: string, fields: object[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields,
});

export const festivalTypes = (): Record<string, unknown>[] => [
  type('Kite maker', [
    { label: 'Name', type: 'text', required: true },
    { label: 'Code', type: 'text', unique: 'company' },
    { label: 'Usual price', ...cad },
    { label: 'Most pieces', type: 'decimal', scale: 2 },
  ]),
  type('Kite festival', [
    { label: 'Name', type: 'text', required: true },
    { label: 'Held on', type: 'date' },
  ]),
  {
    kind: 'addLineTable',
    entity: FESTIVAL,
    label: 'Kites',
    fields: [
      { label: 'Description', type: 'text' },
      { label: 'Pieces', type: 'decimal', scale: 2, required: true },
      { label: 'Price', ...cad },
      { label: 'Amount', ...cad },
      { label: 'Bags', type: 'number' },
    ],
  },
  {
    kind: 'addLineTable',
    entity: FESTIVAL,
    label: 'Stalls',
    fields: [
      { label: 'Description', type: 'text', required: true },
      { label: 'Metres', type: 'decimal', scale: 1 },
    ],
  },
  {
    kind: 'addLink',
    entity: KITES,
    label: 'Maker',
    target: MAKER,
    required: false,
  },
  {
    kind: 'declareStartingValue',
    entity: KITES,
    fieldId: of(KITES, 'field', 'price'),
    from: `${of(KITES, 'relation', 'maker')} ${of(MAKER, 'field', 'usual_price')}`,
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: KITES,
    value: {
      kind: 'derived',
      fieldId: of(KITES, 'field', 'amount'),
      expression: {
        kind: 'arithmetic',
        operator: 'multiply',
        left: { kind: 'field', fieldId: of(KITES, 'field', 'pieces') },
        right: { kind: 'field', fieldId: of(KITES, 'field', 'price') },
      },
    },
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: FESTIVAL,
    value: {
      kind: 'total',
      label: 'Total',
      relationId: of(KITES, 'relation', 'parent'),
      operator: 'sum',
      aggregandFieldId: of(KITES, 'field', 'amount'),
    },
  },
];
