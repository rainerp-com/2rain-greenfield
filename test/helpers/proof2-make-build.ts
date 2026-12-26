/**
 * PROOF-2, SCENARIOS-MAKE.md: a workshop that builds things for stock and for
 * its own fleet. A work order takes parts at cost, people clock time on its
 * tasks, outside work is billed on it, parts are ordered and held for it, and
 * what it makes goes into stock. Every change is drafted by the functions of
 * Customize's forms. Nothing here is known to the program (rule 17).
 */
import assert from 'node:assert/strict';

import {
  clockedLines,
  draftLineBilling,
  draftLineHours,
  draftLinkedDocument,
  draftOpenedRecord,
  draftRecordAdditions,
  draftStockedBooking,
  lineBillingKey,
  openedRecordTargets,
  shareBillingTargets,
  timeEntriesChange,
} from '../../packages/customization/src/index.js';
import { stockCostsIds } from '../../packages/customization/src/apply/declare-stock-costs.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import { entity, field, relation, type Json } from './proof-names.js';
import {
  link,
  normalized,
  recordType,
  set,
  STEPS,
  TYPES,
  type Step,
} from './three-in-one-setup.js';

export { TYPES };
export const JOB = 'custom_jobs';
export const PART = `${JOB}_lines`;
export const TASK = `${JOB}_tasks`;
export const SECTION = 'custom_sections';
export const PRICE = `${JOB}_prices`;
export const ORDER = 'custom_purchase_orders';
export const RECEIPT = 'custom_goods_receipts';
export const OUTSIDE = 'custom_outside_bill';
export const FINISHED = 'custom_finished_goods';
export const UNDONE = 'custom_finish_undone';
export const CART = 'custom_equipment';
export const VISIT = 'custom_visit';
export const ADD_COST = stockCostsIds(entity(OUTSIDE), 'add').operationId;

const drafted = <T>(value: T | null | undefined, what: string): T => {
  assert.ok(value, `${what}: the form refused these choices`);
  return value;
};
/** Time on a line has no cost: refused in words, see the unit test. */
export const taskLabour: Step = {
  name: 'What an hour on a task costs',
  draft: () => ({
    kind: 'declareLabourCost',
    entity: entity(TASK),
    worker: entity('party'),
  }),
};
const waits = (action: string, requires: Json): Step => ({
  name: `${action} waits: ${String(requires.kind)}`,
  draft: () => ({
    kind: 'guardMove',
    entity: entity(JOB),
    action,
    requires,
  }),
});
/** "Add to Jobs" with one box ticked. */
const addToJobs = (
  name: string,
  boxes: Parameters<typeof draftRecordAdditions>[2],
): Step => ({
  name,
  draft: (authored) =>
    drafted(draftRecordAdditions(authored, entity(JOB), boxes), name),
});

export const BUILD_STEPS: readonly Step[] = [
  // Orders, receipts, supplier bills, and sales, by the starter.
  ...STEPS.slice(0, 3),
  ...STEPS.slice(4, 5),
  {
    name: 'Work orders',
    draft: (authored) =>
      drafted(
        draftLinkedDocument(
          authored,
          entity('location'),
          'Jobs',
          'exactDecimal',
          {
            linesLabel: 'Parts',
            valueLabel: 'Needed',
            headerReference: { target: entity('party'), label: 'Customer' },
            reference: { target: entity('item'), label: 'Product' },
            stock: 'demandAndTakeWithCost',
            columns: [{ label: 'Charge', format: 'money' }],
            partReturns: true,
            recordCost: true,
            timeEntries: true,
          } as never,
        ),
        'Jobs',
      ),
  },
  {
    name: 'What a work order needs is held when it opens',
    draft: () => ({
      kind: 'extendLifecycle',
      entity: entity(JOB),
      states: [],
      transitions: [],
      editableIn: ['Open'],
      stock: {
        lines: relation(`${PART}_parent`),
        moves: [
          { action: 'Open', does: 'holds' },
          { action: 'Close', does: 'releases' },
          { action: 'Cancel', does: 'releases' },
        ],
        takeIn: ['Open'],
      },
    }),
  },
  {
    name: 'Tasks, and why a work order was cancelled',
    draft: () =>
      set([
        {
          kind: 'addField',
          entity: entity(JOB),
          field: { label: 'Reason', type: 'text' },
        },
        {
          kind: 'addLineTable',
          entity: entity(JOB),
          label: 'Tasks',
          fields: [
            { label: 'Task', type: 'text', required: true },
            { label: 'Planned', type: 'decimal', scale: 2 },
          ],
        },
        {
          kind: 'addLineTable',
          entity: entity(JOB),
          label: 'Prices',
          fields: [
            { label: 'Section', type: 'text', required: true },
            {
              label: 'Agreed',
              type: 'money',
              currency: { kind: 'stored', fieldLabel: 'Currency' },
            },
          ],
        },
      ]),
  },
  // Each rule of an action is a change of its own, as the service asks it.
  waits('Cancel', { kind: 'partsBack' }),
  waits('Cancel', { kind: 'textGiven', field: field(`${JOB}_reason`) }),
  {
    name: 'People clock in on a task',
    draft: (authored) =>
      timeEntriesChange(authored as never, { entityId: entity(TASK) }),
  },
  {
    name: 'A work order shows the hours of its tasks',
    draft: (authored) =>
      draftLineHours(
        clockedLines(authored as never).find(
          (one) => one.entityId === entity(TASK),
        )!,
        'Hours so far',
        { showOn: ['page'] },
      ),
  },
  {
    name: 'A section, and the hours of its tasks on any work order',
    draft: (authored) => {
      const hours = clockedLines(authored as never).find(
        (one) => one.entityId === entity(TASK),
      )!.hoursFieldId;
      return set([
        recordType('Sections', [
          { label: 'Name', type: 'text', required: true },
        ]),
        link(entity(TASK), 'Of section', entity(SECTION), false),
        {
          kind: 'addDerivedValue',
          schemaVersion: 'v6',
          entity: entity(SECTION),
          value: {
            kind: 'total',
            label: 'Hours',
            relationId: relation(`${TASK}_of_section`),
            operator: 'sum',
            aggregandFieldId: hours,
          },
        },
      ]);
    },
  },
  {
    name: 'What an hour costs',
    draft: () => ({
      kind: 'declareLabourCost',
      entity: entity(JOB),
      worker: entity('party'),
    }),
  },
  {
    name: 'An agreed price is billed up to a percent',
    draft: (authored) => {
      const offers = shareBillingTargets(authored).filter(
        (one) =>
          one.source === entity(JOB) &&
          one.document === entity(TYPES.invoice) &&
          one.amount === field(`${PRICE}_agreed`) &&
          !one.share?.deposit,
      );
      assert.equal(offers.length, 1, 'one way to bill a price in shares');
      return draftLineBilling(offers, lineBillingKey(offers[0]!), 'Bill prices')
        .member;
    },
  },
  addToJobs('Parts are ordered for a work order', {
    orderedOn: { recordType: entity(ORDER), expected: true },
  }),
  {
    name: 'Work done outside, billed on a work order',
    draft: () => {
      const patches = [
        ...(openDocument(
          entity(OUTSIDE),
          'Outside bill',
          entity('party'),
          'OB',
          'debit',
          'payable',
        ) as unknown as Json[]),
      ];
      const posting = patches.pop()!;
      return set([
        ...patches,
        link(entity(`${OUTSIDE}_lines`), 'Job', entity(JOB), false),
        { ...posting, costObjectLink: relation(`${OUTSIDE}_lines_job`) },
      ]);
    },
  },
  {
    name: 'A cost can be added to stock',
    draft: () => ({ kind: 'declareStockCosts', entity: entity(OUTSIDE) }),
  },
  {
    name: 'What a work order makes',
    draft: () =>
      set([
        link(entity(JOB), 'Makes', entity('item'), false),
        {
          kind: 'addField',
          entity: entity(JOB),
          field: { label: 'How many', type: 'decimal', scale: 2 },
        },
      ]),
  },
  addToJobs('What it makes goes into stock', {
    finishedGoods: {
      label: 'Finished goods',
      undoLabel: 'Finish undone',
      makes: {
        item: relation(`${JOB}_makes`),
        quantity: field(`${JOB}_how_many`),
      },
    },
  }),
  {
    name: 'The fleet, which goes out and comes back',
    draft: (authored) =>
      drafted(
        draftStockedBooking(authored, 'Visit', {
          record: 'Equipment',
          itemLink: 'Stock item',
          homeLink: 'Available at',
          outLink: 'Out at',
        }),
        'Visits',
      ),
  },
  {
    name: 'What a unit says of the work order it came from',
    draft: () =>
      set([
        link(entity(JOB), 'Rents out at', entity('location'), false),
        link(entity(CART), 'Finish', entity(FINISHED), false),
        link(entity(CART), 'Work order', entity(JOB), false),
        {
          kind: 'addField',
          entity: entity(CART),
          field: { label: 'Made on', type: 'date' },
        },
      ]),
  },
  {
    name: 'A finished unit becomes a record of its own',
    draft: (authored) => {
      const targets = openedRecordTargets(normalized(authored));
      const target = drafted(
        targets.find((t) => t.piece && t.opens.id === entity(CART)),
        'A record of a finished unit',
      );
      const line = `${FINISHED}_lines`;
      return draftOpenedRecord(targets, target.operation, {
        record: entity(CART),
        link: relation(`${CART}_finish`),
        copies: [
          [field(`${CART}_name`), field(`${line}_lot_or_serial_number`)],
          [relation(`${CART}_stock_item`), relation(`${line}_item`)],
          [
            relation(`${CART}_available_at`),
            relation(`${line}_stock_location`),
          ],
          [relation(`${CART}_out_at`), relation(`${JOB}_rents_out_at`)],
          [relation(`${CART}_work_order`), relation(`${FINISHED}_made_on`)],
          [field(`${CART}_made_on`), field(`${FINISHED}_finished_at`)],
        ].map(([to, from]) => ({ to: to!, from: from! })),
      });
    },
  },
];
