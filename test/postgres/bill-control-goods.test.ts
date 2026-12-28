// postgres-suite: postgres-840 (estimate 120 s)
/**
 * BILL-CONTROL-1, point 1, on the purchase design every company can start with
 * (orders, arrivals, supplier bills, goods sent back): a bill line is compared
 * with its order line, price and quantity, over several arrivals and bills. What
 * is posted is what it was before the rule, to the cent.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BILLS,
  billPriceApplication,
  billPriceDesign,
} from '../helpers/bill-price-design.js';
import { withBillPrice } from '../helpers/bill-price-world.js';
import { changed } from '../helpers/part-for-record-designs.js';

const F = 'northstar.app:field.custom_';
const LINE = `${F}supplier_bills_lines_`;
const ORDERED = `${F}purchase_orders_lines_`;
const REQUEST = 'northstar.app:relation.custom_supplier_bills_lines_request';
/** A price 5 % or 0.50 above the ordered one; never more than was ordered. */
const rule = {
  kind: 'requireApproval',
  entity: BILLS,
  action: 'Issue',
  lines: {
    relationId: 'northstar.app:relation.custom_supplier_bills_lines_parent',
    checks: [
      {
        fieldId: `${LINE}price`,
        through: [REQUEST],
        againstFieldId: `${ORDERED}unit_price`,
        percent: '5',
        amount: '0.5',
      },
      {
        fieldId: `${LINE}billed`,
        through: [REQUEST],
        againstFieldId: `${ORDERED}ordered`,
        percent: '0',
        together: true,
      },
    ],
    approver: { kind: 'owner' },
  },
};
const REFUSED = { code: 'MODULE_MOVE_APPROVAL_REQUIRED' };

test(
  'BILL-CONTROL-1: a bill of goods is compared with its order over every arrival',
  { timeout: 900_000 },
  async (t) => {
    await withBillPrice(
      'bill-control-goods',
      async (w) => {
        const { operation: op } = w;
        await t.test(
          'ordered 10, 6 came: 6 billed at 12.50 of 12.00 goes through and posts as ever',
          async () => {
            const item = await w.item('PART');
            const first = await w.buyPart(item, '10', '6', '12');
            assert.deepEqual(
              await w.changed(() => w.billed(first, '6', '12.5')),
              { accrued_liability: 7200, inventory_asset: 300, payable: -7500 },
            );
            // More than was ordered cannot even come in, as before the rule.
            await assert.rejects(w.arrived(first, '6', '12'), {
              code: 'PROGRESS_QUANTITY_EXCEEDED',
            });
            const rest = await w.arrived(first, '4', '12');
            const four = await w.drafted(rest, '4', '12');
            assert.deepEqual(
              await w.changed(() => w.confirm(four, op.issueBill)),
              { accrued_liability: 4800, payable: -4800 },
            );
          },
        );

        await t.test(
          'one cent above the limit is refused, and nothing is posted',
          async () => {
            const item = await w.item('PRICE');
            const lot = await w.lot(item, '10', '12');
            const over = await w.drafted(lot, '10', '12.61');
            assert.deepEqual(
              await w.changed(() =>
                assert.rejects(w.confirm(over, op.issueBill), REFUSED),
              ),
              {},
            );
          },
        );

        await t.test(
          'a credit for goods sent back is no bill: it needs no yes',
          async () => {
            const item = await w.item('BACK');
            const lot = await w.lot(item, '10', '12');
            await w.billed(lot, '10', '12');
            const sent = await w.draftReturn(lot, [{ quantity: '2' }]);
            await w.confirm(sent.id, op.sendBack);
            const credit = await w.draftCredit(lot.supplierId, sent, [
              { line: sent.lines[0]!, quantity: '2', amount: '24' },
            ]);
            const booked = await w.changed(() =>
              w.confirm(credit, op.issueCredit),
            );
            assert.equal(booked.payable, 2400);
          },
        );
      },
      billPriceApplication(changed(billPriceDesign(), rule)),
    );
  },
);
