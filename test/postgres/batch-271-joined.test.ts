// postgres-suite: postgres-500 (estimate 200 s)
/**
 * BATCH-271, joined tests on PostgreSQL. A journal entry is planned by one
 * function for every press (`ledger_entry_planned`): a payment to a supplier in
 * a run (BOOKS-MONTH-1) and goods a supplier delivers straight to the customer
 * (DROP-SHIP-1) both ask it, in one company.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { withDirect } from '../helpers/direct-delivery-designs.js';
import {
  directBooks,
  directSteps,
  RECEIVE,
  SEND_BACK,
  stockDifference,
} from '../helpers/direct-delivery-world.js';
import {
  BILL_TYPE,
  PAYMENT_TYPE,
  paysBills,
  supplierTypes,
} from '../helpers/monthly-books-designs.js';
import { withBills } from '../helpers/part-for-record-books.js';
import { changed, companyDay, ns } from '../helpers/part-for-record-designs.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'a supplier is paid in a run after a delivery straight to the customer',
  { timeout: 900_000 },
  async () => {
    const authored = changed(
      changed(withBills(withDirect()), supplierTypes('RB')),
      paysBills(),
    );
    await withEphemeralPostgres(
      'batch-271-joined',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          authored,
          'batch-271-joined',
          connection,
          pool,
        );
        try {
          const { ledger } = await directBooks(w, pool);
          const d = directSteps(w, pool);
          await pool.query(
            `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
             VALUES ($1,$2,$3,gen_random_uuid(),'1010','northstar.ledger:role.cash',true,'Bank')`,
            w.scope,
          );
          const item = await w.item('CRATE');
          const deliver = async (name: string) => {
            const job = await d.job(name, [[item, '1', true]]);
            const order = await w.order(`${name} order`, [
              { item, quantity: '1', for: job.lines[0]!, rate: '80' },
            ]);
            const arrival = await w.arrival(
              `${name} delivery`,
              order.recordId,
              [{ item, quantity: '1', origin: order.lines[0]!, cost: '80' }],
            );
            const done = await d.confirm(
              RECEIVE,
              await d.review(RECEIVE, arrival),
            );
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            assert.equal(await d.cost(job.recordId), '80.00');
            return { order, arrival };
          };
          await deliver('Job 1');
          const delivered = await ledger();

          // Two suppliers: only a press with several entries is planned.
          const other = randomUUID();
          await w.world.invoke('party_create', {
            recordId: other,
            relations: {},
            values: {
              [`${ns}field.party_number`]: 'SECOND-SUPPLIER',
              [`${ns}field.party_name`]: 'Second supplier',
            },
          });
          const local = BILL_TYPE.split(':entity.')[1]!;
          const bills: string[] = [];
          for (const [supplier, amount] of [
            [w.supplier, '100'],
            [other, '25'],
          ] as const) {
            const { recordId } = await w.world.create(
              local,
              { name: 'Rent', currency: 'CAD', document_date: companyDay() },
              { supplier },
            );
            await w.world.create(
              `${local}_lines`,
              { line_number: '1', item: 'Rent', amount },
              { parent: recordId },
            );
            await w.posted(`${ns}operation.${local}_action_issue`, recordId);
            bills.push(recordId);
          }
          const owed = await ledger();
          assert.equal(
            (
              Number(owed['2000'] ?? 0) - Number(delivered['2000'] ?? 0)
            ).toFixed(2),
            '-125.00',
          );

          const run = w.runtime.paymentRun;
          const paid = await w.runtime.entry.run(w.manager, async (view) => {
            const open = await run.bills(view, COMPANY, PAYMENT_TYPE);
            assert.ok(open !== 'withheld');
            const ticked = open.bills.filter(({ billId }) =>
              bills.includes(billId),
            );
            assert.equal(ticked.length, 2, JSON.stringify(open));
            const wanted = {
              bills: ticked,
              date: companyDay(),
              cashAccount: null,
            };
            const read = await run.review(view, COMPANY, PAYMENT_TYPE, wanted);
            assert.ok(
              read.status === 'ready',
              `the books refused two payments with one yes: ${read.status === 'refused' ? String(read.error) : read.status}`,
            );
            assert.equal(read.payments.length, 2);
            return run.pay(
              view,
              COMPANY,
              PAYMENT_TYPE,
              randomUUID(),
              wanted,
              read.digest,
            );
          });
          assert.equal(paid.status, 'paid', 'the books refused the payment');
          const after = await ledger();
          assert.equal(after['1010'], '-125.00');
          assert.equal(after['2000'] ?? '0.00', delivered['2000'] ?? '0.00');

          // And the other way round: a delivery after the run, and its undo.
          const second = await deliver('Job 2');
          const back = await w.sendBack(
            second.arrival,
            [second.order.lines[0]!],
            ['1'],
          );
          await d.confirm(SEND_BACK, await d.review(SEND_BACK, back));
          assert.deepEqual(await ledger(), after);
          assert.deepEqual(
            (await stockDifference(w, pool)).map((row) => row.difference),
            ['0'],
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
