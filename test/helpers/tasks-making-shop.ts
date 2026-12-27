/**
 * TASKS-MAKING: the fabrication shop of the forty everyday tasks, set up from
 * a blank company by the ready-made company's own steps and by drafts of
 * Customize's own forms; no database. Quotes, parts lists, work orders,
 * requests and projects are this company's own words: nothing here is known to
 * the program (rule 17).
 */
import assert from 'node:assert/strict';

import {
  draftLineBilling,
  draftLinkedDocument,
  draftRecordAdditions,
  draftSettlement,
  lineBillingKey,
  shareBillingTargets,
} from '../../packages/customization/src/index.js';
import { catalogDefinition } from '../../packages/customization/src/catalog-definition.js';
import { stockCostsIds } from '../../packages/customization/src/apply/declare-stock-costs.js';
import { finishedGoodsIds } from '../../packages/customization/src/finished-goods-draft.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import {
  draftMadeTotal,
  madeTotalOffers,
} from '../../packages/customization/src/made-totals-draft.js';
import { DISTRIBUTION_STARTER } from '../../packages/domain/src/starters/index.js';
import { N, entity, field, relation, type Json } from './proof-names.js';
import { company } from './starter-rounds.js';
import { listChange, structureMember } from './structure-fixture.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const SALE = 'custom_sales_orders';
export const INVOICE = 'custom_customer_invoices';
export const CREDIT = 'custom_credit_notes';
export const ORDER = 'custom_purchase_orders';
export const RECEIPT = 'custom_goods_receipts';
export const SENT_BACK = 'custom_returned_to_supplier';
export const TAKEN_BACK = 'custom_return_taken_back';
export const BILL = 'custom_supplier_bills';
export const PAYMENT = 'custom_supplier_payments';
export const QUOTE = 'custom_quotes';
export const LIST = 'custom_parts_list';
export const WORK = 'custom_work_orders';
export const PART = `${WORK}_lines`;
export const REQUEST = 'custom_goods_requests';
export const OTHER = 'custom_other_bills';
export const OTHER_PAYMENT = 'custom_other_payments';
export const FINISHED = 'custom_finished_goods';
export const UNDONE = 'custom_finish_undone';
export const PROJECT = 'custom_projects';
export const PHASE = `${PROJECT}_lines`;

export const ADD_COST = stockCostsIds(entity(OTHER), 'add').operationId;
export const UNDO_COST = stockCostsIds(entity(OTHER), 'undo').operationId;
export const MAKES = {
  label: 'Finished goods',
  undoLabel: 'Finish undone',
  makes: {
    item: relation(`${WORK}_makes`),
    quantity: field(`${WORK}_how_many`),
  },
};
export const FINISH = finishedGoodsIds('northstar.app', {
  label: MAKES.label,
  undoLabel: MAKES.undoLabel,
  item: MAKES.makes.item,
  quantity: MAKES.makes.quantity,
  addCost: ADD_COST,
});

const named = { label: 'Name', type: 'text', required: true };
const currency = { label: 'Currency', type: 'currency', required: true };
const money = (label: string, more: Json = {}) => ({
  label,
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
  ...more,
});
const times = (type: string, quantity: string) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(type),
  value: {
    kind: 'derived',
    fieldId: field(`${type}_amount`),
    expression: {
      kind: 'arithmetic',
      operator: 'multiply',
      left: { kind: 'field', fieldId: field(`${type}_${quantity}`) },
      right: { kind: 'field', fieldId: field(`${type}_unit_price`) },
    },
  },
});
const keepsCurrency = (type: string) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(type),
  value: { kind: 'createOnly', fieldId: field(`${type}_currency`) },
});
const total = (type: string, label: string, of: string) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(type),
  value: {
    kind: 'total',
    label,
    relationId: relation(`${type}_lines_parent`),
    operator: 'sum',
    aggregandFieldId: field(`${type}_lines_${of}`),
    showOn: ['page', 'list'],
  },
});
const drafted = <T>(value: T | null | undefined, what: string): T => {
  assert.ok(value, `${what}: the form refused these choices`);
  return value;
};
const addToWork = (
  name: string,
  boxes: Parameters<typeof draftRecordAdditions>[2],
): Step => ({
  name,
  draft: (authored) =>
    drafted(draftRecordAdditions(authored, entity(WORK), boxes), name),
});

/** The steps of the ready-made company this shop takes, round by round. */
const TAKEN = [
  'purchase-orders',
  'goods-receipts',
  'supplier-bills',
  'supplier-payments',
  'sales-orders',
  'customer-payments',
  'customer-returns',
  'credit-notes',
  'return-credit',
  'goods-back',
];
const readyMade = (): readonly Step[] => {
  const shop = company(DISTRIBUTION_STARTER);
  const left = shop
    .progress()
    .steps.map(({ id }) => id)
    .filter((id) => !TAKEN.includes(id));
  const rounds: Step[] = [];
  for (let open = shop.ticked(left); open.length; open = shop.ticked(left)) {
    const made = shop.draft(
      open.map((step) => ({ step: step.id, ...step.names })),
    );
    assert.ok(!('refusal' in made), JSON.stringify(made));
    shop.put(made.change);
    rounds.push({
      name: `The ready-made company: ${open.map(({ id }) => id).join(', ')}`,
      draft: () => made.change,
    });
  }
  return rounds;
};

/** 11: a quote, and one press that makes the order of it. */
const quotes: readonly Step[] = [
  {
    name: 'Quotes',
    draft: () =>
      set([
        recordType('Quotes', [named, currency]),
        link(entity(QUOTE), 'Customer', entity('party')),
        link(entity(QUOTE), 'Location', entity('location')),
        keepsCurrency(QUOTE),
        {
          kind: 'addLineTable',
          entity: entity(QUOTE),
          label: 'Lines',
          fields: [
            { label: 'Description', type: 'text', required: true },
            { label: 'Ordered', type: 'decimal', scale: 2, required: true },
            money('Unit price', { required: true }),
            money('Amount'),
          ],
        },
        link(entity(`${QUOTE}_lines`), 'Product', entity('item')),
        times(`${QUOTE}_lines`, 'ordered'),
        link(entity(SALE), 'Quote', entity(QUOTE), false),
      ]),
  },
  {
    name: 'A press makes the order of a quote',
    draft: () => ({
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Make order',
      source: entity(QUOTE),
      target: {
        kind: 'create',
        entity: entity(SALE),
        backLink: relation(`${SALE}_quote`),
        header: [
          ...['name', 'currency'].map((one) => ({
            from: field(`${QUOTE}_${one}`),
            to: field(`${SALE}_${one}`),
          })),
          ...['customer', 'location'].map((one) => ({
            from: relation(`${QUOTE}_${one}`),
            to: relation(`${SALE}_${one}`),
          })),
        ],
        lines: {
          from: relation(`${QUOTE}_lines_parent`),
          to: relation(`${SALE}_lines_parent`),
          map: [
            ...['description', 'ordered', 'unit_price', 'amount'].map(
              (one) => ({
                from: field(`${QUOTE}_lines_${one}`),
                to: field(`${SALE}_lines_${one}`),
              }),
            ),
            {
              from: relation(`${QUOTE}_lines_product`),
              to: relation(`${SALE}_lines_product`),
            },
          ],
        },
        repeat: 'once',
      },
    }),
  },
];

/** 22 and 33: a bill for work or carriage, and what it adds to stock. */
const otherBills: readonly Step[] = [
  {
    name: 'Bills of a carrier or of another shop, which may name a work order',
    draft: () => {
      const patches = [
        ...(openDocument(
          entity(OTHER),
          'Other bills',
          entity('party'),
          'OB',
          'debit',
          'payable',
        ) as unknown as Json[]),
      ];
      const posting = patches.pop()!;
      return set([
        ...patches,
        link(entity(`${OTHER}_lines`), 'Work order', entity(WORK), false),
        { ...posting, costObjectLink: relation(`${OTHER}_lines_work_order`) },
      ]);
    },
  },
  {
    name: 'What such a bill charged can be added to goods',
    draft: () => ({ kind: 'declareStockCosts', entity: entity(OTHER) }),
  },
  {
    name: 'Payments of those bills',
    draft: (authored) =>
      draftSettlement(authored, 'Other payments', {
        target: entity(OTHER),
        applicationLabel: 'Other payment uses',
        prefix: 'OP',
      }),
  },
];

/** 12, 25 and 33: a parts list, and work orders filled from it. */
const making: readonly Step[] = [
  { name: 'Parts lists', draft: () => listChange() },
  { name: 'What a parts list makes', draft: () => structureMember() },
  {
    name: 'Work orders',
    draft: (authored) =>
      drafted(
        draftLinkedDocument(
          authored,
          entity('location'),
          'Work orders',
          'exactDecimal',
          {
            linesLabel: 'Parts',
            valueLabel: 'Needed',
            reference: { target: entity('item'), label: 'Product' },
            stock: 'demandAndTakeWithCost',
            partReturns: true,
            recordCost: true,
          } as never,
        ),
        'Work orders',
      ),
  },
  addToWork('What is missing can be ordered for it', {
    orderedOn: { recordType: entity(ORDER), expected: true },
  }),
  {
    name: 'An open work order holds its parts, and waits for what is missing',
    draft: () => ({
      kind: 'extendLifecycle',
      entity: entity(WORK),
      states: [],
      transitions: [{ label: 'Change', from: 'Open', to: 'Draft' }],
      stock: {
        lines: relation(`${PART}_parent`),
        moves: [
          { action: 'Open', does: 'holds' },
          { action: 'Change', does: 'releases' },
          { action: 'Close', does: 'releases' },
          { action: 'Cancel', does: 'releases' },
        ],
        takeIn: ['Open'],
        waitsFrom: 'Open',
      },
    }),
  },
  {
    name: 'What a work order makes, and from which list',
    draft: () =>
      set([
        link(entity(WORK), 'Makes', entity('item'), false),
        link(entity(WORK), 'List', entity(LIST), false),
        {
          kind: 'addField',
          entity: entity(WORK),
          field: { label: 'How many', type: 'decimal', scale: 2 },
        },
      ]),
  },
  {
    name: 'Its parts come from the list, times how many',
    draft: () => ({
      kind: 'declareLineFill',
      schemaVersion: 'v6',
      recordType: entity(WORK),
      lines: relation(`${PART}_parent`),
      sourceLink: relation(`${WORK}_list`),
      sourceLines: relation(`${LIST}_lines_parent`),
      quantity: field(`${WORK}_how_many`),
      map: [
        ...(
          [
            ['line_number', 'line_number', false],
            ['description', 'description', false],
            ['qty', 'needed', true],
          ] as const
        ).map(([from, to, scaled]) => ({
          from: field(`${LIST}_lines_${from}`),
          to: field(`${PART}_${to}`),
          scaled,
        })),
        {
          from: relation(`${LIST}_lines_item`),
          to: relation(`${PART}_product`),
          scaled: false,
        },
      ],
      states: [`${N}state.${WORK}_draft`],
    }),
  },
];
const makesStock = addToWork('What it makes goes into stock', {
  finishedGoods: MAKES,
});

/** 13: a request that somebody else says yes to. */
const requests: readonly Step[] = [
  {
    name: 'Requests for goods',
    draft: () =>
      set([
        recordType('Goods requests', [named, currency]),
        keepsCurrency(REQUEST),
        {
          kind: 'addLineTable',
          entity: entity(REQUEST),
          label: 'Lines',
          fields: [
            { label: 'Description', type: 'text', required: true },
            { label: 'Quantity', type: 'decimal', scale: 2, required: true },
            money('Unit price', { required: true }),
            money('Amount'),
          ],
        },
        link(entity(`${REQUEST}_lines`), 'Product', entity('item')),
        times(`${REQUEST}_lines`, 'quantity'),
        {
          kind: 'declareLifecycle',
          entity: entity(REQUEST),
          initial: 'Draft',
          states: [{ label: 'Draft' }, { label: 'Agreed', role: 'success' }],
          transitions: [
            { label: 'Agree', from: 'Draft', to: 'Agreed' },
            { label: 'Change', from: 'Agreed', to: 'Draft' },
          ],
        },
        { kind: 'requireApproval', entity: entity(REQUEST), action: 'Agree' },
      ]),
  },
  {
    name: 'What a request comes to',
    draft: () => total(REQUEST, 'Total', 'amount'),
  },
];

/** 32: a project in phases, billed up to a percent. */
const projects: readonly Step[] = [
  {
    name: 'Projects',
    draft: () =>
      set([
        recordType('Projects', [named, currency]),
        keepsCurrency(PROJECT),
        link(entity(PROJECT), 'Customer', entity('party')),
        {
          kind: 'addLineTable',
          entity: entity(PROJECT),
          label: 'Lines',
          fields: [
            { label: 'Phase', type: 'text', required: true },
            money('Agreed', { required: true }),
          ],
        },
        {
          kind: 'declareLifecycle',
          entity: entity(PROJECT),
          initial: 'Open',
          states: [{ label: 'Open' }, { label: 'Done', role: 'success' }],
          transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
        },
      ]),
  },
  {
    name: 'What a project comes to',
    draft: () => total(PROJECT, 'Agreed price', 'agreed'),
  },
  {
    name: 'A project is billed up to a percent of its phases',
    draft: (authored) => {
      const offers = shareBillingTargets(authored).filter(
        (one) =>
          one.source === entity(PROJECT) &&
          one.document === entity(INVOICE) &&
          one.amount === field(`${PHASE}_agreed`),
      );
      assert.equal(offers.length, 1, 'one way to bill a project in shares');
      return draftLineBilling(offers, lineBillingKey(offers[0]!), 'Bill up to')
        .member;
    },
  },
  {
    name: 'What a project was billed, and what is to go',
    draft: (authored) =>
      drafted(
        draftMadeTotal(madeTotalOffers(catalogDefinition(authored as never)), {
          entityId: entity(PROJECT),
          madeEntityId: entity(INVOICE),
          label: 'Billed in all',
          measure: 'amount',
          leftOf: 'Agreed price',
          leftLabel: 'To go',
        }),
        'What a project was billed',
      ),
  },
];

export const shopSteps = (): readonly Step[] => [
  ...readyMade(),
  ...quotes,
  ...making,
  ...otherBills,
  makesStock,
  ...requests,
  ...projects,
];
