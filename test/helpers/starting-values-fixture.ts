/**
 * LOOKUP-KEEP-1: jobs that start at their customer's hourly price, and parts
 * that sell at their cost with a mark-up from the owner's own table. Test
 * words only: no runtime code knows them. All numbers are invented.
 */
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  draftOpenedRecord,
  openedRecordTargets,
} from '../../packages/customization/src/index.js';

const N = 'northstar.app:';
export const entity = (local: string) => `${N}entity.${local}`;
export const relation = (local: string) => `${N}relation.${local}`;
export const field = (local: string) => `${N}field.${local}`;

export const JOBS = 'custom_jobs';
export const PARTS = `${JOBS}_lines`;
export const MATERIALS = 'custom_materials';
export const BANDS = 'custom_markups';

export const changeSet = (patches: readonly unknown[]) => ({
  kind: 'changeSet',
  patches,
});
const cad = (label: string) => ({
  label,
  type: 'money',
  currency: { kind: 'fixed', code: 'CAD' },
});
const type = (label: string, fields: readonly unknown[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const total = (label: string, on: string, relationId: string, of: string) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(on),
  value: {
    kind: 'total',
    label,
    relationId: relation(relationId),
    operator: 'sum',
    aggregandFieldId: field(of),
  },
});

/** The types, links and fields, before any field starts from another one. */
export const startingPatches = (): unknown[] => [
  { kind: 'addField', entity: entity('party'), field: cad('Hourly price') },
  type('Jobs', [
    cad('Hourly price'),
    { label: 'Hours', type: 'decimal', scale: 2 },
    cad('Labour'),
    { label: 'Note', type: 'text' },
  ]),
  {
    kind: 'addLink',
    entity: entity(JOBS),
    target: entity('party'),
    label: 'Customer',
    required: false,
  },
  type('Markups', [
    cad('Cost up to'),
    { label: 'Percent', type: 'decimal', scale: 2 },
  ]),
  type('Materials', [cad('Cost'), cad('List price')]),
  {
    kind: 'addLineTable',
    entity: entity(JOBS),
    label: 'Parts',
    fields: [
      { label: 'Task', type: 'text' },
      { label: 'Quantity', type: 'decimal', scale: 2 },
      cad('Selling price'),
      cad('Amount'),
    ],
  },
  {
    kind: 'addLink',
    entity: entity(PARTS),
    target: entity(MATERIALS),
    label: 'Material',
    required: false,
  },
];
const product = (on: string, result: string, price: string, count: string) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(on),
  value: {
    kind: 'derived',
    fieldId: field(`${on}_${result}`),
    expression: {
      kind: 'arithmetic',
      operator: 'multiply',
      left: { kind: 'field', fieldId: field(`${on}_${price}`) },
      right: { kind: 'field', fieldId: field(`${on}_${count}`) },
    },
  },
});
/** A button that makes a record, and a step that opens one: calls, which
 * start at their customer's price as jobs do. */
export const ENQUIRIES = 'custom_enquiries';
export const CALLS = 'custom_calls';
const toCustomer = (of: string) => ({
  kind: 'addLink',
  entity: entity(of),
  target: entity('party'),
  label: 'Customer',
  required: true,
});
const DOORS = changeSet([
  type('Enquiries', []),
  toCustomer(ENQUIRIES),
  {
    kind: 'declareLifecycle',
    entity: entity(ENQUIRIES),
    initial: 'New',
    states: [{ label: 'New' }, { label: 'Accepted', role: 'success' }],
    transitions: [{ label: 'Accept', from: 'New', to: 'Accepted' }],
  },
  type('Calls', [cad('Hourly price')]),
  {
    kind: 'declareLifecycle',
    entity: entity(CALLS),
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Priced', role: 'success' }],
    transitions: [{ label: 'Set price', from: 'Open', to: 'Priced' }],
  },
  // The action asks for the price; nobody has to approve it.
  ...[
    { argumentFields: [field(`${CALLS}_hourly_price`)] },
    { required: false },
  ].map((more) => ({
    kind: 'requireApproval',
    entity: entity(CALLS),
    action: 'Set price',
    ...more,
  })),
  toCustomer(CALLS),
  {
    kind: 'addLink',
    entity: entity(CALLS),
    target: entity(ENQUIRIES),
    label: 'Enquiry',
    required: false,
  },
]);
const MAKE_CALL = {
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label: 'Make call',
  source: entity(ENQUIRIES),
  target: {
    kind: 'create',
    entity: entity(CALLS),
    backLink: relation(`${CALLS}_enquiry`),
    header: ['name', 'customer'].map((one) => {
      const at = one === 'name' ? field : relation;
      return { from: at(`${ENQUIRIES}_${one}`), to: at(`${CALLS}_${one}`) };
    }),
    repeat: 'eachPress',
  },
};
/** "Accept opens a call", as the form drafts it. */
const opensCall = (authored: Record<string, unknown>) => {
  const targets = openedRecordTargets(
    normalizeApplicationPackage(structuredClone(authored) as never),
  );
  const target = targets.find(
    (t) =>
      t.entityId === entity(ENQUIRIES) &&
      t.opens.id === entity(CALLS) &&
      t.action === 'Accept',
  );
  if (!target) throw new Error('NOT OFFERED: Accept opens a call');
  return draftOpenedRecord(targets, target.operation, {
    record: target.opens.id,
    link: target.links[0]!.id,
    copies: target.header.flatMap((fill) => {
      const from = fill.from.find((one) => one.label === fill.label);
      return from ? [{ to: fill.id, from: from.id }] : [];
    }),
  });
};
export const DOOR_STEPS = [
  { name: 'Enquiries and calls', draft: () => DOORS },
  {
    name: 'A call starts at the price of its customer',
    draft: () => ({
      kind: 'declareStartingValue',
      entity: entity(CALLS),
      fieldId: field(`${CALLS}_hourly_price`),
      from: `${relation(`${CALLS}_customer`)} ${OWN_PRICE}`,
    }),
  },
  { name: 'An enquiry makes a call', draft: () => MAKE_CALL },
  { name: 'Accept opens a call', draft: opensCall },
];
export const LABOUR = product(JOBS, 'labour', 'hourly_price', 'hours');
export const AMOUNT = product(PARTS, 'amount', 'selling_price', 'quantity');
export const PARTS_TOTAL = total(
  'Parts total',
  JOBS,
  `${PARTS}_parent`,
  `${PARTS}_amount`,
);

export const HOURLY = field(`${JOBS}_hourly_price`);
export const SELLING = field(`${PARTS}_selling_price`);
export const OWN_PRICE = field('custom_party_hourly_price');
export const hourlyRule = {
  kind: 'declareStartingValue',
  entity: entity(JOBS),
  fieldId: HOURLY,
  from: `${relation(`${JOBS}_customer`)} ${OWN_PRICE}`,
  otherwiseAmount: '95.00',
};
export const sellingRule = {
  kind: 'declareStartingValue',
  entity: entity(PARTS),
  fieldId: SELLING,
  from: `${relation(`${PARTS}_material`)} ${field(`${MATERIALS}_cost`)}`,
  markUp: [
    entity(BANDS),
    field(`${BANDS}_cost_up_to`),
    field(`${BANDS}_percent`),
  ].join(' '),
  atLeast: `${relation(`${PARTS}_material`)} ${field(`${MATERIALS}_list_price`)}`,
};
/** Another price of a job, which looks at a second link where there is none. */
export const CALL_OUT = field(`${JOBS}_call_out_price`);
export const PAYER_STEPS = [
  {
    name: 'Who else pays for a job',
    draft: () =>
      changeSet([
        {
          kind: 'addLink',
          entity: entity(JOBS),
          target: entity('party'),
          label: 'Payer',
          required: false,
        },
        {
          kind: 'addField',
          entity: entity(JOBS),
          field: cad('Call out price'),
        },
      ]),
  },
  {
    name: 'A call out starts at the price of the customer, or of the payer',
    draft: () => ({
      kind: 'declareStartingValue',
      entity: entity(JOBS),
      fieldId: CALL_OUT,
      from: `${relation(`${JOBS}_customer`)} ${OWN_PRICE}`,
      otherwise: `${relation(`${JOBS}_payer`)} ${OWN_PRICE}`,
    }),
  },
];
/** How many parts of a job sell above 30.00: it tells the price as well. */
export const DEAR_ITEMS = {
  name: 'How many items are dear',
  draft: () => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: entity(JOBS),
    value: {
      kind: 'total',
      label: 'Dear items',
      relationId: relation(`${PARTS}_parent`),
      operator: 'count',
      where: [{ fieldId: ITEM_PRICE, operator: 'greaterThan', value: '30' }],
    },
  }),
};
/** The same as steps an owner takes one after the other. */
export const STARTING_SETUP = [
  {
    name: 'Jobs, materials and mark-ups',
    draft: () => changeSet(startingPatches()),
  },
  {
    name: 'What the labour and a part come to',
    draft: () => changeSet([LABOUR, AMOUNT, PARTS_TOTAL]),
  },
];
export const STARTING_RULES = [
  { name: 'A part sells at its cost and a mark-up', draft: () => sellingRule },
  {
    name: 'A job starts at the price of its customer',
    draft: () => hourlyRule,
  },
];

/** A second price of a part, made of what the item itself costs to buy. */
export const ITEM_PRICE = field(`${PARTS}_item_price`);
const itemLink = relation(`${PARTS}_item`);
export const ITEM_TYPES = changeSet([
  {
    kind: 'addLink',
    entity: entity(PARTS),
    target: entity('item'),
    label: 'Item',
    required: false,
  },
  { kind: 'addField', entity: entity(PARTS), field: cad('Item price') },
  { kind: 'addField', entity: entity(PARTS), field: cad('Item amount') },
]);
export const itemRule = {
  kind: 'declareStartingValue',
  entity: entity(PARTS),
  fieldId: ITEM_PRICE,
  from: `${itemLink} ${field('item_standard_cost_cad')}`,
  markUp: sellingRule.markUp,
  atLeast: `${itemLink} ${field('item_price_cad')}`,
};
export const ITEMS_TOTAL = total(
  'Items total',
  JOBS,
  `${PARTS}_parent`,
  `${PARTS}_item_amount`,
);
export const ITEM_STEPS = [
  { name: 'Parts that are items', draft: () => ITEM_TYPES },
  { name: 'An item sells at its cost and a mark-up', draft: () => itemRule },
  {
    name: 'What an item comes to',
    draft: () => product(PARTS, 'item_amount', 'item_price', 'quantity'),
  },
  { name: 'What the items come to', draft: () => ITEMS_TOTAL },
];
