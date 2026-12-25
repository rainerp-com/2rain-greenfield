// postgres-suite: postgres-539 (estimate 120 s)
/**
 * BATCH-272, the second join: the supplier delivers straight to the customer
 * (DROP-SHIP-1) and bills it with tax (SALES-TAX-T7A). Tax that is claimed back
 * is no cost: the job costs 80.00 before and after, and nothing is on the shelf.
 * Invented: tax A 10 % claimed back, tax B 4 % not.
 *
 * | step                          | to be billed | owed   | tax A | cost  |
 * | delivered at 80.00            |        80.00 |        |       | 80.00 |
 * | billed, 80.00 and tax A 8.00  |         0.00 |  88.00 |  8.00 | 80.00 |
 * | the bill is taken back        |        80.00 |   0.00 |  0.00 | 80.00 |
 * | the delivery is taken back    |         0.00 |   0.00 |  0.00 |  0.00 |
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { withDirect } from '../helpers/direct-delivery-designs.js';
import {
  directBooks,
  directSteps,
  RECEIVE,
  refusal,
  SEND_BACK,
  stockDifference,
} from '../helpers/direct-delivery-world.js';
import { BILL, withBills } from '../helpers/part-for-record-books.js';
import {
  ARRIVAL,
  changed,
  entity,
  ns,
} from '../helpers/part-for-record-designs.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { supplierTaxes, TAX_A, TAX_B } from '../helpers/supplier-tax-world.js';

test(
  'BATCH-272: tax on the bill for a direct delivery',
  { timeout: 900_000 },
  () =>
    withEphemeralPostgres(
      'batch-272-direct',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          changed(withBills(withDirect()), {
            kind: 'declareDocumentTax',
            schemaVersion: 'v6',
            entity: entity(BILL),
          }),
          'batch-272-direct',
          connection,
          pool,
        );
        try {
          const { ledger, drafted } = await directBooks(w, pool);
          const taxes = await supplierTaxes(
            pool,
            w.scope as unknown as [string, string, string],
          );
          await taxes.account('1300', [TAX_A]);
          await taxes.account('1310', [TAX_B]);
          const d = directSteps(w, pool);
          const item = await w.item('CRATE');
          const job = await d.job('Job 1', [[item, '1', true]]);
          const order = await w.order('Order 1', [
            { item, quantity: '1', for: job.lines[0]!, rate: '80' },
          ]);
          const truck = await w.arrival('Truck 1', order.recordId, [
            { item, quantity: '1', origin: order.lines[0]!, cost: '80' },
          ]);
          await d.confirm(RECEIVE, await d.review(RECEIVE, truck));
          const delivered = { 2100: '-80.00', 5000: '80.00' };
          const nonZero = async () =>
            Object.fromEntries(
              Object.entries(await ledger()).filter(([, net]) => Number(net)),
            );
          assert.deepEqual(await nonZero(), delivered);

          const [arrived] = await w.linesOf(ARRIVAL, truck);
          const bill = (code: string) =>
            drafted(
              BILL,
              {
                description: 'Goods',
                billed: '1',
                price: '80',
                unit: 'EA',
                tax_code: code,
              },
              { request: order.lines[0]!, delivery: arrived!, product: item },
              '80',
            );
          const issue = `${ns}operation.${BILL}_action_issue`;
          assert.match(
            await refusal(w.posted(issue, await bill('BOTH'))),
            /Tax B/u,
            'tax that is not claimed back went onto delivered goods',
          );
          assert.deepEqual(await nonZero(), delivered);
          const good = await bill('ONLY-A');
          await w.posted(issue, good);
          assert.deepEqual(
            await nonZero(),
            { 1300: '8.00', 2000: '-88.00', 5000: '80.00' },
            'the tax became a cost, or the delivery was not cleared',
          );
          assert.equal(await d.cost(job.recordId), '80.00');
          assert.equal(await d.onHand(item), 0);
          assert.deepEqual(await stockDifference(w, pool), [
            { difference: '0', first: null },
          ]);

          // Both taken back, the later one first.
          w.succeeded(
            await w.press(`${ns}operation.${BILL}_action_void`, {
              recordId: good,
              expectedRevision: (await w.world.read(BILL, good)).revision,
              arguments: {},
            }),
          );
          assert.deepEqual(await nonZero(), delivered, 'not back to the cent');
          await d.confirm(
            SEND_BACK,
            await d.review(
              SEND_BACK,
              await w.sendBack(truck, [order.lines[0]!], ['1']),
            ),
          );
          assert.deepEqual(await nonZero(), {});
          assert.equal(await d.cost(job.recordId), '0.00');
          assert.equal(await d.onHand(item), 0);
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
