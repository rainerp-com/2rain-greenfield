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
  draftReceiptPayable,
  draftRecordAdditions,
  draftSettlement,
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
const required = (label: string, of: Json) => ({
  label,
  ...of,
  required: true,
});
const link = (from: string, label: string, target: string, must = true) => ({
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
const papers = (authored: Json) =>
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
        ],
        transitions: [
          { label: 'Check', from: 'Entered', to: 'Checked' },
          { label: 'Book it', from: 'Checked', to: 'Booked' },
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
const make = (
  label: string,
  from: string,
  to: string,
  back: string,
  header: { fields: Pairs; links: Pairs },
  lines: { fields: Pairs; links: Pairs; back?: string },
  stamp?: string,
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
    repeat: 'once',
  },
});

const PLAIN: Pairs = [
  ['name', 'name'],
  ['currency', 'currency'],
];
/** The four record types and their three buttons, as a company makes them. */
export function billFirstDesign(): Json {
  let design = bills(arrivals(ordering(papers(base()), true)));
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
          ['received', 'billed'],
          ['unit', 'unit'],
          ['unit_cost', 'price'],
          ['amount', 'amount'],
        ],
        links: [
          ['product', 'product'],
          ['origin', 'request'],
        ],
      },
    ),
  ])
    design = changed(design, patch);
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
export function looseArrivals(authored: Json): Json {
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
        columns: [{ label: 'Amount', format: 'money' }],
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
