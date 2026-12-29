/**
 * STEPS-2 (b), (c): one installed release in which one press finishes a job.
 * A Work order whose lines name a part, a quantity and an amount takes its
 * parts from stock and is billed onto an Invoice. Every piece goes through the
 * Customize members; the words are of the tests only.
 *   Work order  Finish  1. set Closed on to today, 2. make the slip, 3. take
 *                       it, 4. bill the lines, 5. issue the invoice
 *               Take    1. make the slip, 2. take it; needs an approval
 */
import assert from 'node:assert/strict';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { takesAtCost } from '../../packages/customization/src/line-stock.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { withDeliveries, withPurchases } from './cost-home-designs.js';
import {
  DOCGEN_BILL,
  billWorkOrder,
  docgenBillTypes,
} from './docgen-fixture.js';
import { parse } from './line-stock-fixture.js';
import { linkedStepBase } from './linked-step-fixture.js';
import { buttonOf } from './step-edges-fixture.js';

type Row = Record<string, unknown>;
const id = (kind: string, local: string) =>
  `northstar.app:${kind}.custom_${local}`;
export const ORDER = DOCGEN_BILL.order;
export const LINES = DOCGEN_BILL.orderLines;
export const CLOSED_ON = id('field', 'work_order_closed_on');
export const MAKE_SLIP = id('operation', 'work_order_lines_stock_draft_take');
export const TAKE_SLIP = id('operation', 'work_order_lines_stock_slip_take');
export const SLIP = id('entity', 'work_order_lines_stock_slip');
export const SLIP_LINES = id('entity', 'work_order_lines_stock_slip_lines');
export const ISSUE = id('operation', 'invoice_action_issue');
export const EDIT_ORDER = id('operation', 'work_order_update');

export const DUE_DATE = id('field', 'invoice_due_on');

/**
 * Everything but the steps; `more` comes after the invoice is declared.
 * `due`: the invoice has a due date. `costed`: each slip is posted at its cost.
 * `ways`: Take also works while the order is open; Write off, another way to Done, which does nothing else; and Settle,
 * which needs an approval, bills and issues (`settleSteps`). `untaxed`: `more` declares neither a tax nor a line's account.
 * `late`: parts are also taken and put back while the order is Closed.
 */
export function postingBefore(
  more: readonly Row[] = [],
  {
    due = false,
    costed = false,
    ways = false,
    untaxed = false,
    late = false,
  } = {},
): Row {
  const start = linkedStepBase();
  // Slips at their cost need a record that brings goods in at one.
  const base =
    costed && !takesAtCost(start)
      ? withDeliveries(withPurchases(start))
      : start;
  const types = docgenBillTypes().patches.map((patch) => {
    const row = patch as Row;
    if (due && row.kind === 'addRecordType' && row.label === 'Invoice')
      return {
        ...row,
        fields: [...(row.fields as Row[]), { label: 'Due on', type: 'date' }],
      };
    if (due && row.kind === 'declareOpenItem')
      return { ...row, dueDateField: DUE_DATE };
    if (row.kind === 'addLineTable' && row.entity === ORDER)
      return {
        ...row,
        fields: [
          ...(row.fields as Row[]),
          { label: 'Qty', type: 'decimal', scale: 2 },
        ],
      };
    if (row.kind === 'addRecordType' && row.label === 'Work order')
      return {
        ...row,
        fields: [
          ...(row.fields as Row[]),
          { label: 'Closed on', type: 'date' },
        ],
      };
    if (row.kind === 'declareLifecycle' && row.entity === ORDER)
      return {
        ...row,
        states: [
          ...(row.states as Row[]),
          { label: 'Taken' },
          ...(ways ? [{ label: 'Settled' }] : []),
        ],
        transitions: [
          ...(row.transitions as Row[]),
          { label: 'Take', from: 'Open', to: 'Taken' },
          ...(ways
            ? [
                { label: 'Write off', from: 'Open', to: 'Done' },
                { label: 'Settle', from: 'Open', to: 'Settled' },
              ]
            : []),
        ],
      };
    return row;
  });
  const plain = billWorkOrder();
  // Lines are billed, and stay billed, where Settle leads to.
  const settled = ways ? [id('state', 'work_order_settled')] : [];
  const bill: Row = {
    ...plain,
    gate: {
      states: [...((plain.gate as Row).states as string[]), ...settled],
    },
    target: {
      ...(plain.target as Row),
      holdStates: [
        ...((plain.target as Row).holdStates as string[]),
        ...settled,
      ],
    },
  };
  // With `ways`, parts can be taken by hand while the order is open.
  const closed = late ? [id('state', 'work_order_closed')] : [];
  const early = ways ? [id('state', 'work_order_open')] : [];
  const target = bill.target as Row;
  const { role, taxCode, ...billed } = target.lines as Row;
  void role;
  void taxCode;
  const result = applyCustomizationPatches(base, [
    ...types,
    {
      kind: 'addLink',
      entity: ORDER,
      label: 'Take from',
      target: 'northstar.app:entity.location',
    },
    {
      kind: 'addLink',
      entity: LINES,
      label: 'Item',
      target: 'northstar.app:entity.item',
    },
    { kind: 'requireApproval', entity: ORDER, action: 'Take' },
    ...(ways
      ? [{ kind: 'requireApproval', entity: ORDER, action: 'Settle' }]
      : []),
    parse({
      kind: 'declareLineStock',
      schemaVersion: 'v6',
      recordType: ORDER,
      lines: DOCGEN_BILL.orderLinesParent,
      noun: 'parts',
      item: id('relation', 'work_order_lines_item'),
      quantity: id('field', 'work_order_lines_qty'),
      location: { on: 'header', link: id('relation', 'work_order_take_from') },
      take: {
        when: 'button',
        inStates: [
          ...early,
          id('state', 'work_order_taken'),
          id('state', 'work_order_done'),
          ...closed,
        ],
      },
      costing: costed ? 'withCost' : 'quantityOnly',
      // Taken needs an approval; Done does not, and the owner says so.
      beforeApproval: {
        take: [...early, id('state', 'work_order_done'), ...closed],
        hold: [],
      },
    }),
    ...more,
    {
      ...bill,
      target: {
        ...target,
        lines: more.length && !untaxed ? target.lines : billed,
      },
    },
  ] as unknown as CustomizationPatch[]);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
  const authored = (result as { authored: Row }).authored;
  authored.package = base.package;
  return authored;
}

export const EDIT_INVOICE = id('operation', 'invoice_update');
export const DOCUMENT_DATE = id('field', 'invoice_document_date');
/** The invoice is dated the day it is issued: a taxed one needs a date. */
export const dateInvoice = (before: Row): CustomizationPatch =>
  orderStep('Finish', {
    operation: EDIT_INVOICE,
    madeBy: billOp(before),
    setField: { fieldId: DOCUMENT_DATE, value: { kind: 'today' } },
  });

export const billOp = (before: Row) => buttonOf(before, 'Bill work order');
export const orderStep = (action: string, more: Row): CustomizationPatch =>
  ({
    kind: 'addLinkedStep',
    entity: ORDER,
    action,
    ...more,
  }) as unknown as CustomizationPatch;

/** Settle: bills the lines and issues the invoice, after an approval. */
export const settleSteps = (before: Row): CustomizationPatch[] => [
  orderStep('Settle', { operation: billOp(before) }),
  orderStep('Settle', { operation: ISSUE, madeBy: billOp(before) }),
];

/**
 * LEDGER-ENTRIES-1: Write off takes the parts, bills, dates and issues as
 * Finish does, and also makes a Follow up that names the client and, on its
 * lines, each item of the job. The design with that button, and the steps.
 */
export function withFollowUp(before: Row): {
  readonly before: Row;
  readonly steps: readonly CustomizationPatch[];
} {
  const FOLLOW = id('entity', 'follow_up');
  const result = applyCustomizationPatches(before, [
    {
      kind: 'addRecordType',
      label: 'Follow up',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text' }],
    },
    { kind: 'addLink', entity: FOLLOW, label: 'Job', target: ORDER },
    {
      kind: 'addLink',
      entity: FOLLOW,
      label: 'Client',
      target: DOCGEN_BILL.client,
    },
    ...[ORDER, FOLLOW].map((entity) => ({
      kind: 'addLink',
      entity,
      label: 'Spare',
      target: 'northstar.app:entity.item',
    })),
    {
      kind: 'addLineTable',
      entity: FOLLOW,
      label: 'Lines',
      fields: [{ label: 'Part', type: 'text' }],
    },
    {
      kind: 'addLink',
      entity: id('entity', 'follow_up_lines'),
      label: 'Item',
      target: 'northstar.app:entity.item',
    },
    {
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Make follow up',
      source: ORDER,
      target: {
        kind: 'create',
        entity: FOLLOW,
        backLink: id('relation', 'follow_up_job'),
        header: [
          {
            from: id('field', 'work_order_name'),
            to: id('field', 'follow_up_name'),
          },
          {
            from: id('relation', 'work_order_client'),
            to: id('relation', 'follow_up_client'),
          },
          {
            from: id('relation', 'work_order_spare'),
            to: id('relation', 'follow_up_spare'),
          },
        ],
        lines: {
          from: DOCGEN_BILL.orderLinesParent,
          to: id('relation', 'follow_up_lines_parent'),
          map: [
            {
              from: id('field', 'work_order_lines_part'),
              to: id('field', 'follow_up_lines_part'),
            },
            {
              from: id('relation', 'work_order_lines_item'),
              to: id('relation', 'follow_up_lines_item'),
            },
          ],
        },
        repeat: 'eachPress',
      },
    },
  ] as unknown as CustomizationPatch[]);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
  const authored = (result as { authored: Row }).authored;
  authored.package = before.package;
  return {
    before: authored,
    steps: [
      { operation: MAKE_SLIP },
      { operation: TAKE_SLIP, madeBy: MAKE_SLIP },
      { operation: billOp(authored) },
      { operation: ISSUE, madeBy: billOp(authored) },
      { operation: buttonOf(authored, 'Make follow up') },
      {
        operation: EDIT_INVOICE,
        madeBy: billOp(authored),
        setField: { fieldId: DOCUMENT_DATE, value: { kind: 'today' } },
      },
    ].map((one) => orderStep('Write off', one)),
  };
}

export const postingSteps = (before: Row): CustomizationPatch[] => [
  orderStep('Finish', { operation: MAKE_SLIP }),
  orderStep('Finish', { operation: TAKE_SLIP, madeBy: MAKE_SLIP }),
  orderStep('Finish', { operation: billOp(before) }),
  orderStep('Finish', { operation: ISSUE, madeBy: billOp(before) }),
  orderStep('Finish', {
    operation: EDIT_ORDER,
    setField: { fieldId: CLOSED_ON, value: { kind: 'today' } },
  }),
  orderStep('Take', { operation: MAKE_SLIP }),
  orderStep('Take', { operation: TAKE_SLIP, madeBy: MAKE_SLIP }),
];

export function postingRelease(
  before: Row = postingBefore(),
  more: readonly CustomizationPatch[] = [],
  /** What a test changes of the finished design, as a supplier of it would. */
  supplied: (authored: Row) => Row = (authored) => authored,
  /** The release it follows, when one is live already. */
  previous: unknown = undefined,
) {
  const result = applyCustomizationPatches(before, [
    ...postingSteps(before),
    ...more,
  ]);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
  const authored = supplied((result as { authored: Row }).authored);
  authored.package = before.package;
  return nextPlatformRelease(
    previous ?? readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
  );
}
