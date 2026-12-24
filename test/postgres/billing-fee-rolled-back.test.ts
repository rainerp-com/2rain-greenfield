// postgres-suite: postgres-235 (estimate 240 s)
/**
 * BILLING-FOLLOWUPS-1 on PostgreSQL, through the Customize service a person
 * uses. A service order's time is billed by one plan and a one-off fee by a
 * second; the owner rolls the fee back. N2: the fee already charged must not
 * stop the record's later time, nothing may be charged twice, and nothing
 * may be left out without a word, also after a new go-live of the fee. N3: a
 * quantity that cannot be billed is answered with a sentence.
 *
 * Service orders and invoices are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { civil } from '../helpers/billing-drafts-world.js';
import {
  addFee,
  addTime,
  bind,
  orderField,
  recordTypes,
  withRollbackWorld,
} from '../helpers/billing-rollback-world.js';

const TIME = 'service-day';
const FEE = 'service-cleaning';
const OTHER_FEE = 'service-cleaning-2';
const feeRule = [addFee(FEE), bind(FEE, { name: 'cleaning' })];
const ended = (day: number) => ({
  [orderField('ends_at')]: civil(day, true),
});

test(
  'BILLING-FOLLOWUPS-1 N2, N3: a fee rule rolled back leaves time billable, once, and says what it cannot bill',
  { timeout: 1_200_000 },
  async (t) => {
    await withRollbackWorld('billing-fee-rolled-back', async (w) => {
      await w.ship([...recordTypes, addTime(TIME), bind(TIME)]);
      await w.ship(feeRule);
      await w.publish(TIME, { daily: '30' });
      await w.publish(FEE, { fee: '25' }, 'cleaning');

      await t.test(
        'N3: a zero quantity is a sentence, with several bindings',
        async () => {
          const none = await w.order('Nil Clinic', { seats: '0' });
          assert.match(
            await w.generate(none.recordId),
            /SEMANTIC_OPERATION_INPUT_INVALID .*Nothing was drafted\. .*quantity is zero, so there is nothing to bill/u,
          );
          assert.deepEqual(await none.amounts(), []);
        },
      );

      // Seven days and the fee: one issued, two only drafted.
      const issued = await w.order('Harbour Clinic');
      assert.equal(await w.generate(issued.recordId), 'succeeded');
      const first = (await w.linesOf(issued.client))[0]!.invoice;
      assert.equal(await w.issue(issued.client, first, '235.00'), 'succeeded');
      const drafted = await w.order('Quay Clinic');
      assert.equal(await w.generate(drafted.recordId), 'succeeded');
      const old = (await w.linesOf(drafted.client))[0]!.invoice;
      const untouched = await w.order('Mole Clinic');
      assert.equal(await w.generate(untouched.recordId), 'succeeded');
      for (const o of [issued, drafted, untouched])
        assert.deepEqual(await o.amounts(), ['25.00', '210.00']);

      await w.rollback();

      await t.test(
        'N2: the fee issued, then its rule rolled back: two more days are billed, once, and the fee is not',
        async () => {
          await w.edit(issued.recordId, ended(-1));
          assert.equal(
            await w.generate(issued.recordId),
            'succeeded',
            'a fee rolled back must not stop the record’s later time',
          );
          assert.equal(await w.generate(issued.recordId), 'succeeded');
          assert.deepEqual(
            await issued.amounts(),
            ['25.00', '60.00', '210.00'],
            'only the two new days are due: no day and no fee twice',
          );
        },
      );

      await t.test(
        'N2: the fee only drafted, then rolled back: the time moves to a draft that can be issued, the old draft keeps the fee in sight',
        async () => {
          await w.edit(drafted.recordId, ended(-1));
          assert.equal(await w.generate(drafted.recordId), 'succeeded');
          const lines = await w.linesOf(drafted.client);
          assert.deepEqual(
            lines.map((l) => [l.amount, l.invoice === old]),
            [
              ['25.00', true],
              ['270.00', false],
            ],
            'new time must never join a draft held back by a charge no rule refreshes',
          );
          assert.equal(
            await w.issue(drafted.client, lines[1]!.invoice, '270.00'),
            'succeeded',
          );
          assert.equal(await w.generate(drafted.recordId), 'succeeded');
          assert.deepEqual(
            await drafted.amounts(),
            ['25.00', '270.00'],
            'an issued day must never be drafted again',
          );
          assert.match(
            await w.issue(drafted.client, old, '25.00'),
            /openItem\.lineSourceChanged/u,
            'the old draft must stay held back, never sent on a record that changed',
          );
        },
      );

      await t.test(
        'nothing changed on the record: its draft with both charges stays as it is, and can be issued',
        async () => {
          assert.equal(await w.generate(untouched.recordId), 'succeeded');
          assert.deepEqual(await untouched.amounts(), ['25.00', '210.00']);
          const draft = (await w.linesOf(untouched.client))[0]!.invoice;
          assert.equal(
            await w.issue(untouched.client, draft, '235.00'),
            'succeeded',
          );
        },
      );

      await t.test(
        'N3: a zero and a negative quantity are sentences with one binding too',
        async () => {
          for (const [seats, why] of [
            ['0', /quantity is zero, so there is nothing to bill/u],
            [
              '-2',
              /quantity cannot be billed: it must be a number above zero/u,
            ],
          ] as const) {
            const none = await w.order('Nil Clinic', { seats });
            const pressed = await w.generate(none.recordId);
            assert.match(pressed, /^SEMANTIC_OPERATION_INPUT_INVALID /u);
            assert.match(pressed, why);
            assert.deepEqual(await none.amounts(), []);
          }
        },
      );

      await w.ship(feeRule);

      await t.test(
        'the same fee rule goes live again: the issued fee is known, the drafted one is drafted once',
        async () => {
          for (const o of [issued, untouched, drafted]) {
            assert.equal(await w.generate(o.recordId), 'succeeded');
            assert.equal(await w.generate(o.recordId), 'succeeded');
          }
          assert.deepEqual(
            await issued.amounts(),
            ['25.00', '60.00', '210.00'],
            'a fee already issued must never be charged again after a new go-live',
          );
          assert.deepEqual(await untouched.amounts(), ['25.00', '210.00']);
          assert.deepEqual(
            await drafted.amounts(),
            ['25.00', '270.00'],
            'a fee on an old draft must be replaced, never doubled',
          );
        },
      );

      await w.rollback();
      await w.ship([addFee(OTHER_FEE), bind(OTHER_FEE, { name: 'cleaning' })]);
      await w.publish(OTHER_FEE, { fee: '40' }, 'cleaning');

      await t.test(
        'the same fee under another plan: refused in words, naming both plans, never charged twice',
        async () => {
          const pressed = await w.generate(issued.recordId);
          assert.deepEqual(
            await issued.amounts(),
            ['25.00', '60.00', '210.00'],
            'the same fee must never be charged again under another plan',
          );
          assert.match(
            pressed,
            /billing\.coverageUnknown: Nothing was drafted\. This record was already billed under rate plan “service-cleaning”.*“service-cleaning-2”/u,
          );
          const fresh = await w.order('Lock Clinic');
          assert.equal(await w.generate(fresh.recordId), 'succeeded');
          assert.deepEqual(await fresh.amounts(), ['40.00', '210.00']);
        },
      );
    });
  },
);
