// postgres-suite: postgres-567 (estimate 240 s)
/**
 * BATCH-272, the second join: the supplier delivers straight to the customer
 * (DROP-SHIP-1) and bills it with tax (SALES-TAX-T7A). Tax that is claimed back
 * is no cost: the job costs 80.00 before and after, and nothing is on the shelf.
 * Tax that is not claimed back is one (TAX-IN-COST-1).
 * Invented: tax A 10 % claimed back, tax B 4 % not.
 *
 * | step                          | to be billed | owed   | tax A | cost  |
 * | delivered at 80.00            |        80.00 |        |       | 80.00 |
 * | billed, 80.00 and tax A 8.00  |         0.00 |  88.00 |  8.00 | 80.00 |
 * | the bill is taken back        |        80.00 |   0.00 |  0.00 | 80.00 |
 * | billed with tax B 3.20 too    |         0.00 |  91.20 |  8.00 | 83.20 |
 * | that bill is taken back       |        80.00 |   0.00 |  0.00 | 80.00 |
 * | the delivery is taken back    |         0.00 |   0.00 |  0.00 |  0.00 |
 *
 * And the customer's side: delivered at 80.00, billed at 120.00 with both taxes,
 * 12.00 and 4.80: owed 136.80, income 120.00, cost 80.00, so 40.00 is earned.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CUSTOMER_BILL,
  directChange,
  withBilledLines,
  withDirect,
} from '../helpers/direct-delivery-designs.js';
import {
  directBooks,
  directSteps,
  RECEIVE,
  SEND_BACK,
  stockDifference,
} from '../helpers/direct-delivery-world.js';
import { BILL, withBills } from '../helpers/part-for-record-books.js';
import {
  ARRIVAL,
  changed,
  companyDay,
  entity,
  JOB,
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
          const taken = async (recordId: string) =>
            w.succeeded(
              await w.press(`${ns}operation.${BILL}_action_void`, {
                recordId,
                expectedRevision: (await w.world.read(BILL, recordId)).revision,
                arguments: {},
              }),
            );
          // TAX-IN-COST-1: tax B, 4 % of 80.00, is a cost of the goods, and
          // they are at the customer: the job costs 83.20.
          const both = await bill('BOTH');
          await w.posted(issue, both);
          assert.deepEqual(
            await nonZero(),
            { 1300: '8.00', 2000: '-91.20', 5000: '83.20' },
            'the tax that is not claimed back is no cost of what was delivered',
          );
          assert.equal(await d.cost(job.recordId), '83.20');
          assert.equal(await d.onHand(item), 0);
          assert.deepEqual(await stockDifference(w, pool), [
            { difference: '0', first: null },
          ]);
          await taken(both);
          assert.deepEqual(await nonZero(), delivered, 'not back to the cent');
          assert.equal(await d.cost(job.recordId), '80.00');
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
          await taken(good);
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

test(
  'BATCH-272: tax on what the customer pays for a direct delivery',
  { timeout: 900_000 },
  () =>
    withEphemeralPostgres(
      'batch-272-direct-sold',
      async ({ connection, pool }) => {
        const sold = withBilledLines();
        const w = await partForRecordWorld(
          changed(withBills(changed(sold, directChange(sold))), {
            kind: 'declareDocumentTax',
            schemaVersion: 'v6',
            entity: entity(CUSTOMER_BILL),
          }),
          'batch-272-direct-sold',
          connection,
          pool,
        );
        try {
          const { ledger } = await directBooks(w, pool);
          const taxes = await supplierTaxes(
            pool,
            w.scope as unknown as [string, string, string],
          );
          await taxes.account('2300', [TAX_A], 'tax_payable');
          await taxes.account('2310', [TAX_B], 'tax_payable');
          const d = directSteps(w, pool, '120');
          const item = await w.item('CRATE');
          const job = await d.job('Job 1', [[item, '1', true]]);
          const order = await w.order('Order 1', [
            { item, quantity: '1', for: job.lines[0]!, rate: '80' },
          ]);
          const truck = await w.arrival('Truck 1', order.recordId, [
            { item, quantity: '1', origin: order.lines[0]!, cost: '80' },
          ]);
          await d.confirm(RECEIVE, await d.review(RECEIVE, truck));
          w.succeeded(
            await w.press(
              `${ns}operation.${JOB}_${CUSTOMER_BILL.replace('custom_', '')}_generate`,
              {
                recordId: job.recordId,
                expectedRevision: (await w.world.read(JOB, job.recordId))
                  .revision,
              },
            ),
          );
          const {
            rows: [bill],
          } = await pool.query<{ id: string }>(
            `SELECT record_id::text AS id FROM ${w.table(entity(CUSTOMER_BILL)).name}
              WHERE archived_at IS NULL`,
          );
          await d.change(CUSTOMER_BILL, bill!.id, {
            [`${ns}field.${CUSTOMER_BILL}_document_date`]: companyDay(),
          });
          const [line] = await w.linesOf(CUSTOMER_BILL, bill!.id);
          await d.change(`${CUSTOMER_BILL}_lines`, line!, {
            [`${ns}field.${CUSTOMER_BILL}_lines_tax_code`]: 'BOTH',
          });
          await w.posted(
            `${ns}operation.${CUSTOMER_BILL}_action_issue`,
            bill!.id,
          );
          assert.deepEqual(await ledger(), {
            1100: '136.80',
            1200: '0.00',
            2100: '-80.00',
            2300: '-12.00',
            2310: '-4.80',
            4000: '-120.00',
            5000: '80.00',
          });
          assert.equal(await d.cost(job.recordId), '80.00');
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
