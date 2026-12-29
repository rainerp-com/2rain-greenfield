/**
 * BILL-FIRST-1: a business of made-up names, set up in Customize only. The
 * supplier's paper comes first ("Reed papers"); an order, an arrival and the
 * supplier's bill are made from it, each with the company's own button. No
 * runtime code knows one of these names.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  customPermissionBindings,
  draftLinkedDocument,
  draftLinkedStep,
  draftReceiptPayable,
  draftRecordAdditions,
  draftSettlement,
  linkedStepTargets,
} from '../../packages/customization/src/index.js';
import { COMPANY_ACCESS_INDEX } from '@north-star/canonical-model';
import { rentalApplication } from './line-totals-fixture.js';
import { changed, type Json } from './part-for-record-designs.js';

const NS = 'northstar.app';
export const id = (kind: string, local: string) => `${NS}:${kind}.${local}`;
export const R = {
  paper: 'custom_reed_papers',
  order: 'custom_reed_orders',
  arrival: 'custom_reed_arrivals',
  bill: 'custom_reed_bills',
} as const;
const entity = (local: string) => id('entity', local);
const field = (local: string) => id('field', local);
const relation = (local: string) => id('relation', local);
const PRICE = { type: 'exactDecimal', precision: 38, scale: 18 };
const COUNT = { type: 'exactDecimal', precision: 29, scale: 9 };
const MONEY = {
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
};
const TAX_CODE = { type: 'code', maximumLength: 32 };
const required = (label: string, of: Json) => ({
  label,
  ...of,
  required: true,
});
export const link = (
  from: string,
  label: string,
  target: string,
  must = true,
) => ({
  kind: 'addLink',
  entity: entity(from),
  label,
  target: entity(target),
  required: must,
});
const drafted = (authored: Json, change: unknown, what: string): Json => {
  assert.ok(change, what);
  return changed(authored, change);
};
const base = () =>
  JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Json;
const ordering = (authored: Json, withPlace: boolean) => {
  const made = drafted(
    authored,
    draftLinkedDocument(
      authored,
      entity('location'),
      'Reed orders',
      'exactDecimal',
      {
        linesLabel: 'Lines',
        valueLabel: 'Ordered',
        columns: [
          { label: 'Unit', format: 'shortCode' },
          { label: 'Unit price', format: 'exactDecimal' },
          { label: 'Amount', format: 'money' },
        ],
        headerReference: { target: entity('party'), label: 'Supplier' },
        reference: { target: entity('item'), label: 'Product' },
        stock: 'supply',
      },
    ),
    'orders',
  );
  return withPlace
    ? changed(made, link(`${R.order}_lines`, 'Place', 'location', false))
    : made;
};

/** The paper: what the supplier sent, line by line. */
const papers = (authored: Json, taxed: boolean) =>
  changed(authored, {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Reed papers',
        companyOwnership: 'entityOwned',
        companyAccessIndex: COMPANY_ACCESS_INDEX,
        fields: [
          required('Name', { type: 'text' }),
          required('Currency', { type: 'currency' }),
          required('Number', { type: 'text' }),
          required('Dated', { type: 'date' }),
          required('Came on', { type: 'date' }),
        ],
      },
      link(R.paper, 'Location', 'location'),
      link(R.paper, 'Supplier', 'party'),
      {
        kind: 'addLineTable',
        entity: entity(R.paper),
        label: 'Lines',
        fields: [
          required('Description', { type: 'text' }),
          required('Quantity', COUNT),
          required('Unit', { type: 'code', maximumLength: 32 }),
          required('Unit price', PRICE),
          required('Amount', MONEY),
          ...(taxed ? [{ label: 'Tax code', ...TAX_CODE }] : []),
        ],
      },
      link(`${R.paper}_lines`, 'Product', 'item'),
      link(`${R.paper}_lines`, 'Place', 'location'),
      {
        kind: 'declareLifecycle',
        entity: entity(R.paper),
        initial: 'Entered',
        states: [
          { label: 'Entered' },
          { label: 'Checked' },
          { label: 'Booked', role: 'success' },
          { label: 'By hand' },
          { label: 'Bill void' },
        ],
        transitions: [
          { label: 'Check', from: 'Entered', to: 'Checked' },
          { label: 'Book it', from: 'Checked', to: 'Booked' },
          { label: 'Go by hand', from: 'Checked', to: 'By hand' },
          { label: 'Take back', from: 'Booked', to: 'Bill void' },
        ],
      },
    ],
  });

const arrivals = (authored: Json) =>
  drafted(
    authored,
    draftLinkedDocument(
      authored,
      entity('location'),
      'Reed arrivals',
      'exactDecimal',
      {
        linesLabel: 'Lines',
        valueLabel: 'Received',
        columns: [{ label: 'Amount', format: 'money' }],
        headerReference: { target: entity(R.order), label: 'Order' },
        reference: { target: entity('item'), label: 'Product' },
        stock: 'receiveAgainstSupplyWithCost',
      },
    ),
    'arrivals',
  );

const bills = (authored: Json) =>
  drafted(
    authored,
    draftReceiptPayable(authored, 'Reed bills', {
      target: entity(`${R.arrival}_lines`),
      account: entity('party'),
      product: entity('item'),
      prefix: 'RB',
      comparison: {
        orderAccountRelationId: relation(`${R.order}_supplier`),
        orderUnitPriceFieldId: field(`${R.order}_lines_unit_price`),
      },
    }),
    'bills',
  );

type Pairs = readonly (readonly [from: string, to: string])[];
const pairs = (kind: string, from: string, to: string, map: Pairs) =>
  map.map(([a, b]) => ({
    from: id(kind, `${from}_${a}`),
    to: id(kind, `${to}_${b}`),
  }));
export const make = (
  label: string,
  from: string,
  to: string,
  back: string,
  header: { fields: Pairs; links: Pairs },
  lines: { fields: Pairs; links: Pairs; back?: string },
  stamp?: string,
  repeat: 'once' | 'eachPress' = 'once',
) => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label,
  source: entity(from),
  target: {
    kind: 'create',
    entity: entity(to),
    backLink: relation(`${to}_${back}`),
    ...(stamp && { stamp: field(`${to}_${stamp}`) }),
    header: [
      ...pairs('field', from, to, header.fields),
      ...pairs('relation', from, to, header.links),
    ],
    lines: {
      from: relation(`${from}_lines_parent`),
      to: relation(`${to}_lines_parent`),
      ...(lines.back && { backLink: relation(`${to}_lines_${lines.back}`) }),
      map: [
        ...pairs('field', `${from}_lines`, `${to}_lines`, lines.fields),
        ...pairs('relation', `${from}_lines`, `${to}_lines`, lines.links),
      ],
    },
    repeat,
  },
});

export const PLAIN: Pairs = [
  ['name', 'name'],
  ['currency', 'currency'],
];
/** How much of what came is on the bill, said on each line. */
const saysHowMuch = (authored: Json) =>
  [R.paper, R.order, R.arrival]
    .flatMap((of) =>
      [
        { label: 'Billed', type: 'decimal', scale: 9 },
        { label: 'Billed price', type: 'decimal', scale: 9 },
        { label: 'Billed amount', ...MONEY },
      ].map((one) => ({
        kind: 'addField',
        entity: entity(`${of}_lines`),
        field: one,
      })),
    )
    .reduce<Json>(changed, authored);

/** The four record types and their three buttons, as a company makes them. */
export function billFirstDesign({
  parts = false,
  /** Another design of the same company, which these types join. */
  from = base(),
  /** The lines of a paper say a tax code. */
  taxed = false,
} = {}): Json {
  let design = bills(arrivals(ordering(papers(from, taxed), true)));
  if (parts) design = saysHowMuch(design);
  const part: Pairs = parts
    ? [
        ['billed', 'billed'],
        ['billed_price', 'billed_price'],
        ['billed_amount', 'billed_amount'],
      ]
    : [];
  for (const patch of [
    link(R.order, 'Paper', R.paper, false),
    link(R.arrival, 'Supplier', 'party', false),
    link(R.bill, 'Arrival', R.arrival, false),
    make(
      'Make the order',
      R.paper,
      R.order,
      'paper',
      {
        fields: PLAIN,
        links: [
          ['location', 'location'],
          ['supplier', 'supplier'],
        ],
      },
      {
        fields: [
          ['description', 'description'],
          ['quantity', 'ordered'],
          ['unit', 'unit'],
          ['unit_price', 'unit_price'],
          ['amount', 'amount'],
          ...part,
        ],
        links: [
          ['product', 'product'],
          ['place', 'place'],
        ],
      },
    ),
    make(
      'Make the arrival',
      R.order,
      R.arrival,
      'order',
      {
        fields: PLAIN,
        links: [
          ['location', 'location'],
          ['supplier', 'supplier'],
        ],
      },
      {
        back: 'origin',
        fields: [
          ['description', 'description'],
          ['ordered', 'received'],
          ['unit', 'unit'],
          ['unit_price', 'unit_cost'],
          ['amount', 'amount'],
          ...part,
        ],
        links: [
          ['product', 'product'],
          ['place', 'stock_location'],
        ],
      },
      'received_at',
    ),
    make(
      'Make the bill',
      R.arrival,
      R.bill,
      'arrival',
      { fields: PLAIN, links: [['supplier', 'supplier']] },
      {
        back: 'delivery',
        fields: [
          [parts ? 'billed' : 'received', 'billed'],
          ['unit', 'unit'],
          [parts ? 'billed_price' : 'unit_cost', 'price'],
          [parts ? 'billed_amount' : 'amount', 'amount'],
        ],
        links: [
          ['product', 'product'],
          ['origin', 'request'],
        ],
      },
      undefined,
      // Its bill may be made void, and then the arrival makes the next one.
      // Two that stand never bill the same goods: issuing asks.
      'eachPress',
    ),
  ])
    design = changed(design, patch);
  // A bill may then say another price, and bill a part of what came.
  if (parts)
    design = changed(design, {
      kind: 'declareStockCosts',
      entity: entity(R.bill),
      billPrice: true,
    });
  return design;
}

export const application = (authored: Json) => ({
  compiled: rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  ),
});

/**
 * Goods taken in at a price without any order: the arrival names the paper. Its
 * supplier's link is added afterwards, as a company adds it.
 */
export const D = {
  arrival: 'custom_loose_arrivals',
  bill: 'custom_loose_bills',
  sent: 'custom_loose_returns',
  again: 'custom_loose_again',
  credit: 'custom_loose_credits',
} as const;
export function looseArrivals(authored: Json, taxed = false): Json {
  const made = drafted(
    authored,
    draftLinkedDocument(
      authored,
      entity('location'),
      'Loose arrivals',
      'exactDecimal',
      {
        linesLabel: 'Lines',
        valueLabel: 'Received',
        columns: [
          { label: 'Amount', format: 'money' },
          ...(taxed
            ? [{ label: 'Tax code', format: 'shortCode' as const }]
            : []),
        ],
        headerReference: { target: entity(R.paper), label: 'Paper' },
        reference: { target: entity('item'), label: 'Product' },
        stock: 'receiveWithCost',
      },
    ),
    'loose arrivals',
  );
  return changed(made, link(D.arrival, 'Supplier', 'party', false));
}

/** The supplier's bill compared with such an arrival alone. */
export const looseBills = (authored: Json, more = {}): Json =>
  drafted(
    authored,
    draftReceiptPayable(authored, 'Loose bills', {
      target: entity(`${D.arrival}_lines`),
      account: entity('party'),
      product: entity('item'),
      prefix: 'LB',
      comparison: {
        arrivalAccountRelationId: relation(`${D.arrival}_supplier`),
      },
      ...more,
    }),
    'loose bills',
  );

/** Goods of such an arrival go back, come again, and are credited. */
export function looseReturns(authored: Json): Json {
  const back = drafted(
    authored,
    draftRecordAdditions(authored, entity(D.arrival), {
      goodsBack: { label: 'Loose returns', againLabel: 'Loose again' },
    }),
    'loose returns',
  );
  return drafted(
    back,
    draftSettlement(back, 'Loose credits', {
      target: entity(D.bill),
      applicationLabel: 'Loose credit uses',
      prefix: 'LC',
      creditRole: 'northstar.ledger:role.purchase_price_variance',
    }),
    'loose credits',
  );
}

/** The same supplier's paper is never dealt with twice: not while the other one
 * is booked, nor after its bill was made void, nor when it was done by hand. */
export const onePaper = (authored: Json): Json =>
  ['Book it', 'Go by hand'].reduce(
    (design, action) =>
      changed(design, {
        kind: 'guardMove',
        entity: entity(R.paper),
        action,
        requires: {
          kind: 'noOther',
          same: [field(`${R.paper}_number`), relation(`${R.paper}_supplier`)],
          states: ['Booked', 'By hand', 'Bill void'],
        },
      }),
    authored,
  );

/** The paper has two more buttons: one takes other goods in with it, one sends
 * other goods back. */
export function besideOthers(authored: Json): Json {
  return [
    link(R.paper, 'Other goods', D.arrival, false),
    link(R.paper, 'Goods back', D.sent, false),
    {
      kind: 'extendLifecycle',
      entity: entity(R.paper),
      states: [],
      transitions: [
        { label: 'Book with other goods', from: 'Checked', to: 'Booked' },
        { label: 'Book with goods back', from: 'Checked', to: 'Booked' },
      ],
    },
  ].reduce<Json>(changed, authored);
}

/** One more step of an action, chosen in the form as a company chooses it. */
export function step(
  authored: Json,
  type: string,
  action: string,
  chosen: {
    readonly operation: string;
    readonly madeBy?: string;
    readonly link?: string;
    readonly set?: string;
    readonly day?: string;
  },
): Json {
  const operation = (local: string) => id('operation', local);
  return changed(
    authored,
    draftLinkedStep(linkedStepTargets(authored), {
      kind: 'addLinkedStep',
      entity: entity(type),
      action,
      operation: operation(chosen.operation),
      ...(chosen.link && { link: relation(chosen.link) }),
      ...(chosen.madeBy && { madeBy: operation(chosen.madeBy) }),
      ...(chosen.set && {
        setField: {
          fieldId: field(chosen.set),
          value: { kind: 'field', fieldId: field(chosen.day!) },
        },
      }),
    }),
  );
}
export const makes = (from: string, to: string) =>
  `${from}_${to.replace(/^custom_/u, '')}_generate`;
/** “Book it” on the paper does all that follows, in the order of the buttons. */
export const BOOK_IT = [
  { operation: makes(R.paper, R.order) },
  { operation: `${R.order}_action_open`, madeBy: makes(R.paper, R.order) },
  { operation: makes(R.order, R.arrival), madeBy: makes(R.paper, R.order) },
  {
    operation: `${R.arrival}_update`,
    madeBy: makes(R.order, R.arrival),
    set: `${R.arrival}_received_at`,
    day: `${R.paper}_came_on`,
  },
  {
    operation: `${R.arrival}_action_mark_ready`,
    madeBy: makes(R.order, R.arrival),
  },
  {
    operation: `${R.arrival}_action_receive_stock`,
    madeBy: makes(R.order, R.arrival),
  },
  { operation: makes(R.arrival, R.bill), madeBy: makes(R.order, R.arrival) },
  {
    operation: `${R.bill}_update`,
    madeBy: makes(R.arrival, R.bill),
    set: `${R.bill}_document_date`,
    day: `${R.paper}_dated`,
  },
  { operation: `${R.bill}_action_issue`, madeBy: makes(R.arrival, R.bill) },
] as const;
export const bookIt = (
  authored: Json,
  steps: readonly Parameters<typeof step>[3][] = BOOK_IT,
): Json =>
  steps.reduce<Json>(
    (design, one) => step(design, R.paper, 'Book it', one),
    authored,
  );
