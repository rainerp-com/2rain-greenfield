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
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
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

/** Everything but the steps; `more` comes after the invoice is declared. */
export function postingBefore(more: readonly Row[] = []): Row {
  const base = linkedStepBase();
  const types = docgenBillTypes().patches.map((patch) => {
    const row = patch as Row;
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
        states: [...(row.states as Row[]), { label: 'Taken' }],
        transitions: [
          ...(row.transitions as Row[]),
          { label: 'Take', from: 'Open', to: 'Taken' },
        ],
      };
    return row;
  });
  const bill = billWorkOrder();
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
          id('state', 'work_order_taken'),
          id('state', 'work_order_done'),
        ],
      },
      costing: 'quantityOnly',
      // Taken needs an approval; Done does not, and the owner says so.
      beforeApproval: { take: [id('state', 'work_order_done')], hold: [] },
    }),
    ...more,
    {
      ...bill,
      target: { ...target, lines: more.length ? target.lines : billed },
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
) {
  const result = applyCustomizationPatches(before, [
    ...postingSteps(before),
    ...more,
  ]);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
  const authored = (result as { authored: Row }).authored;
  authored.package = before.package;
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
  );
}
