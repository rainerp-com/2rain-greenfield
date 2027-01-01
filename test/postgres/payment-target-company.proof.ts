/** PAYMENT-TARGET-COMPANY-1. Two companies use the same kind of bill and
 * choose the same record ID. All writes use the ordinary operations. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { CREDIT, withCredits } from '../helpers/credit-frees-world.js';
import { BILL, JOB, PAYMENT } from '../helpers/money-asks-design.js';
import { N, field, relation } from '../helpers/proof-names.js';

test(
  'the target of a payment belongs to the company of the payment',
  { timeout: 900_000 },
  () =>
    withCredits('payment-target-company', async (w, c) => {
      const other = randomUUID();
      await w.press('legal_entity_create', {
        recordId: other,
        relations: {},
        values: {
          [field('legal_entity_name')]: 'Second company',
          [field('legal_entity_code')]: 'TPC2',
          [field('legal_entity_is_default')]: false,
          [field('legal_entity_status')]:
            `${N}option.legal_entity_status_active`,
        },
      });
      const job = await w.priced(JOB, 'Service', [['Work', '8']]);
      const bill = await w.billAndIssue(JOB, job.id);
      const credit = await c.draft(bill, {
        [(await c.lines(bill))['8.00']!]: '3',
      });
      await c.issued(credit, 'ask');
      const paid = await w.receive('10');
      const foreign = randomUUID();
      for (const recordId of [foreign, bill]) {
        await w.press(`${BILL}_create`, {
          legalEntityId: other,
          recordId,
          values: {
            [field(`${BILL}_name`)]: 'Other work',
            [field(`${BILL}_currency`)]: 'CAD',
          },
          relations: { [relation(`${BILL}_customer`)]: w.customer },
        });
      }
      const table = await w.tableOf(BILL);
      const elsewhere = async () =>
        (
          await w.pool.query(
            `SELECT to_jsonb(h) AS stored FROM north_star_module.${table} h
          WHERE h.legal_entity_id=$1 AND h.record_id=ANY($2::uuid[]) ORDER BY h.record_id`,
            [other, [foreign, bill]],
          )
        ).rows;
      const before = await elsewhere();
      assert.equal(before.length, 2);
      const amount = async (type: string, id: string) =>
        Number((await w.read(type, id)).values[field(`${type}_applied`)]);
      const payment = 'custom_payment_uses_create';
      const line = (target: string) => ({
        applicationId: randomUUID(),
        target,
        amount: '2',
      });

      assert.match(
        await w.tried(
          payment,
          await w.onRecord(PAYMENT, paid, { lines: [line(foreign)] }),
        ),
        /openItem\.companyMismatch/u,
        'a receipt reached a bill held only by the other company',
      );
      assert.equal(await amount(PAYMENT, paid), 0);
      assert.match(
        await w.tried(
          payment,
          await w.onRecord(PAYMENT, paid, {
            lines: [line(bill), line(randomUUID())],
          }),
        ),
        /openItem\.recordMissing/u,
        'an extra draft stood in for a missing bill',
      );
      await assert.doesNotReject(
        async () =>
          w.press(
            payment,
            await w.onRecord(PAYMENT, paid, { lines: [line(bill)] }),
          ),
        'another company’s draft stopped the payment',
      );
      assert.equal(await amount(BILL, bill), 2);
      await assert.doesNotReject(
        async () =>
          w.press(
            'custom_credit_uses_create',
            await w.onRecord(CREDIT, credit, {
              lines: [
                { applicationId: randomUUID(), target: bill, amount: '3' },
              ],
            }),
          ),
        'a credit was checked against the other company’s bill',
      );
      assert.equal(await amount(CREDIT, credit), 3);
      assert.equal(await amount(BILL, bill), 5);
      assert.deepEqual(await elsewhere(), before);
    }),
);
