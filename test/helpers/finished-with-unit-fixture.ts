/**
 * DELIVER-UNIT-1 beside money: the work order of `step-posting-fixture.ts`,
 * with parts at their cost and an invoice in the books, also links to a Visit
 * whose booked unit is stock. Its Finish does six things in one press: hand
 * the unit over, make the slip, take it, bill, date the invoice, issue it.
 * Every piece, the unit's stock included, goes through the Customize members.
 */
import assert from 'node:assert/strict';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  draftSlotStock,
  slotStockTargets,
} from '../../packages/customization/src/booking-slot-stock.js';
import {
  applyCustomizationPatches,
  bookableResourceTargets,
  bookingOwnerTargets,
  customPermissionBindings,
  draftBookingSlot,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import {
  bookingRuleChain,
  equipmentId,
  visitId,
} from './booking-rule-fixture.js';
import { withReceiptBooks } from './builder-stock-books.js';
import { docgenBillPosting } from './docgen-fixture.js';
import { handOverOp } from './linked-step-fixture.js';
import type { Authored } from './open-item-fixture.js';
import {
  billOp,
  dateInvoice,
  ISSUE,
  MAKE_SLIP,
  ORDER,
  orderStep,
  postingBefore,
  TAKE_SLIP,
} from './step-posting-fixture.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const link = (local: string) => `${NS}:relation.${local}`;

function applied(base: Row, patches: readonly CustomizationPatch[]): Row {
  const result = applyCustomizationPatches(base, patches);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
  const authored = (result as { authored: Row }).authored;
  authored.package = base.package;
  return authored;
}

export function finishedWithUnitRelease() {
  const [posting, tax] = docgenBillPosting();
  const orders = postingBefore([tax!, posting!], { costed: true });
  const chain = bookingRuleChain(orders);
  const booked = applied(orders, chain);
  const types = [
    ...chain,
    draftBookingSlot(
      bookableResourceTargets(booked as never),
      bookingOwnerTargets(booked as never),
      {
        kind: 'declareBookingSlot',
        bookingSlot: {
          action: 'declare',
          ownerEntityId: visitId,
          resourceEntityId: equipmentId,
          role: 'rental',
          roleLabel: 'Rental unit',
          fulfilment: 'tracked',
          maxBackdateDays: 1,
        },
      },
      [chain.at(-2)],
    ),
    ...(
      [
        ['Stock item', 'item'],
        ['Available at', 'location'],
        ['Out at', 'location'],
      ] as const
    ).map(([label, target]) => ({
      kind: 'addLink',
      entity: equipmentId,
      label,
      target: `${NS}:entity.${target}`,
    })),
    { kind: 'addLink', entity: ORDER, label: 'Visit', target: visitId },
  ] as CustomizationPatch[];
  const authored = applied(orders, [
    ...types,
    ...draftSlotStock(slotStockTargets(applied(orders, types)), {
      action: 'linkStock',
      slotId: `${NS}:slot.custom_visit_rental`,
      item: link('custom_equipment_stock_item'),
      location: link('custom_equipment_available_at'),
      outLocation: link('custom_equipment_out_at'),
    }),
    orderStep('Finish', {
      operation: handOverOp,
      link: link('custom_work_order_visit'),
    }),
    orderStep('Finish', { operation: MAKE_SLIP }),
    orderStep('Finish', { operation: TAKE_SLIP, madeBy: MAKE_SLIP }),
    orderStep('Finish', { operation: billOp(orders) }),
    orderStep('Finish', { operation: ISSUE, madeBy: billOp(orders) }),
    dateInvoice(orders),
  ] as CustomizationPatch[]);
  const supplied = withReceiptBooks(authored as Authored) as Authored;
  supplied.package = orders.package;
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    supplied,
    customPermissionBindings(supplied),
  );
}
