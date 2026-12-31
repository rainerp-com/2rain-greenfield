// postgres-suite: postgres-805 (estimate 103 s)
/**
 * APPROVED-AMOUNT-1 on the purchase order the application once had, whose
 * total the server works out: closed short it stays inside what was approved,
 * and nothing else moves it. It goes with the code that still knows that order.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { KEPT, PO } from '../helpers/approved-amount-design.js';
import { withApprovedAmounts } from '../helpers/approved-amount-world.js';

const ITEM = '71000000-0000-4000-8000-000000000011';

test(
  'the approved total of an order of the application’s own',
  { timeout: 1_200_000 },
  async (t) => {
    await withApprovedAmounts('approved-amount-order', async (company) => {
      const { at, press, approve, world } = company;
      /** An order of one line, approved and released. */
      const released = async (quantity: string, price: string) => {
        const made = await world.create(PO, {
          supplier_party_id: '71000000-0000-4000-8000-000000000001',
          order_date: '2026-01-01T00:00:00.000Z',
          expected_date: null,
          currency: 'CAD',
          supplier_reference: 'Offer 12',
          notes: null,
        });
        const line = await world.create(
          `${PO}_line`,
          {
            line_number: '1',
            item_id: ITEM,
            ordered_quantity: quantity,
            unit_price: price,
          },
          { order: made.recordId },
        );
        await approve(`${PO}_release`, PO, made.recordId);
        return { order: made.recordId, line: line.recordId };
      };
      const amend = (line: string, quantity: string) =>
        press(`${PO}_line_apply_amendment`, `${PO}_line`, line, {
          ordered_quantity: quantity,
        });
      const deliver = (order: string) =>
        press(`custom_${PO}_order_generate`, PO, order);
      const changedSince = async (order: string) =>
        (await company.history(PO, order)).find((one) => one.amountNow)
          ?.amountNow?.amount;

      await t.test(
        'an order closed short, 900.00 to 540.00, is inside what was approved',
        async () => {
          const { order, line } = await released('10', '90');
          await company.receive(order, line, ITEM, '6');
          assert.equal(await company.closeRest(line), 'succeeded');
          assert.equal(
            Number(await at(`${PO}_line`, line, 'ordered_quantity')),
            6,
          );
          assert.equal(
            await changedSince(order),
            undefined,
            'APPROVED-AMOUNT-1 closed short: the page asks for an approval of 540.00 again',
          );
          assert.equal(
            await deliver(order),
            'succeeded',
            'APPROVED-AMOUNT-1 closed short: 540.00 of an approved 900.00 could not be used',
          );
          // The approval stands: 8 is another amount, 10 is what was approved.
          assert.match(
            await amend(line, '8'),
            new RegExp(`^${KEPT}`, 'u'),
            'APPROVED-AMOUNT-1 after closing: 720.00 was saved on an approval of 900.00',
          );
          assert.equal(await amend(line, '10'), 'succeeded');
        },
      );

      await t.test(
        'an order at 900.01, or at 540.00 in another currency, is not',
        async () => {
          const over = await released('1', '900');
          assert.equal(await deliver(over.order), 'succeeded');
          await company.before(`${PO}_line`, over.line, 'unit_price', '900.01');
          assert.equal(Number(await changedSince(over.order)), 900.01);
          assert.match(
            await deliver(over.order),
            new RegExp(
              `^${KEPT}: Approved at 900\\.00 by Lea Lead, now 900\\.01\\. Nothing was made`,
              'u',
            ),
            'APPROVED-AMOUNT-1 bound: 900.01 passed for an approved 900.00',
          );
          const abroad = await released('1', '900');
          await company.before(`${PO}_line`, abroad.line, 'unit_price', '540');
          assert.equal(await deliver(abroad.order), 'succeeded');
          await company.before(PO, abroad.order, 'currency', 'USD');
          assert.match(
            await deliver(abroad.order),
            new RegExp(`^${KEPT}: Approved at 900\\.00`, 'u'),
            'APPROVED-AMOUNT-1 currency: 540.00 USD passed for an approved 900.00 CAD',
          );
        },
      );

      await t.test(
        'a released purchase order: whoever may amend a line does not move its total',
        async () => {
          const { order, line } = await released('1', '900');
          assert.match(
            await amend(line, '2'),
            new RegExp(
              `^${KEPT}: Approved at 900\\.00 by Lea Lead\\. No action of this record takes the approval back, so its amount stays\\.`,
              'u',
            ),
            'APPROVED-AMOUNT-1 order: 900.00 became 1,800.00 by an amendment',
          );
          assert.equal(
            Number(await at(`${PO}_line`, line, 'ordered_quantity')),
            1,
          );
          assert.equal(await deliver(order), 'succeeded');
        },
      );
    });
  },
);
