// postgres-suite: postgres-386 (estimate 84 s)
/**
 * OUTSIDE-1-A7 on PostgreSQL: only money that came in pays an amount. What a
 * write-off, an ordinary credit or a credit of a line takes off a bill, or a
 * credit that is held, is no payment; and on a bill of several records what the
 * others claim is their lines, less what was credited on those. A made-up
 * company; no code names its types.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { withGoingWorld } from '../helpers/going-out-world.js';
import { checkPaidHistory } from '../helpers/paid-history.js';
import { EXTRA, HELD, JOB } from '../helpers/money-asks-design.js';
import {
  HELD_CREDIT,
  TAKES_OFF,
  takesOff,
} from '../helpers/paid-amount-credits.js';

test('only money pays an amount', { timeout: 900_000 }, (t) =>
  withGoingWorld(
    'paid-amount-credits',
    async (going) => {
      const w = await takesOff(going);

      await t.test('a write-off is no payment', async () => {
        const one = await w.job('500', '500.00');
        await w.pay(one.bill, '120');
        await w.writeOff(one.bill, '380');
        assert.match(
          await w.settle(one.id),
          /CAD 380\.00 is missing\..*Paid on its bills CAD 120\.00.*CAD 380\.00 was taken off its bills by a write-off or by a credit that names no line: that is no payment/u,
          'a write-off counted as paid',
        );
      });

      await t.test('an ordinary credit is no payment', async () => {
        const one = await w.job('500', '500.00');
        await w.pay(one.bill, '200');
        await w.ordinary(one.bill, '300');
        assert.match(
          await w.settle(one.id),
          /CAD 300\.00 is missing\..*Paid on its bills CAD 200\.00/u,
          'an ordinary credit counted as paid',
        );
        // What was really paid is enough for what is asked now.
        await w.edit(JOB, one.id, { asked: '200' });
        assert.equal(await w.settle(one.id), 'done');
      });

      await t.test('a credit of its line is no payment', async () => {
        const one = await w.job('500', '500.00');
        await w.pay(one.bill, '200');
        await w.lineCredit(one.bill, await w.lineOf(one.bill), '300');
        assert.match(
          await w.settle(one.id),
          /CAD 300\.00 is missing\..*Paid on its bills CAD 200\.00/u,
        );
      });

      await t.test('what was paid and then credited is not paid', async () => {
        const one = await w.job('500', '500.00');
        await w.pay(one.bill, '500');
        await w.lineCredit(one.bill, await w.lineOf(one.bill), '300', null);
        assert.match(
          await w.settle(one.id),
          /CAD 300\.00 is missing\..*Paid on its bills CAD 200\.00.*CAD 300\.00 was paid for lines that were credited since/u,
        );
      });

      await t.test('a credit on the line of another record', async () => {
        const { bill, visits, lines } = await w.together(['100', '100'], '100');
        await w.lineCredit(bill, lines[1]!, '100');
        await w.pay(bill, '99.99');
        assert.match(await w.close(visits[0]!), /CAD 0\.01 is missing/u);
        await w.pay(bill, '0.01');
        assert.equal(
          await w.close(visits[0]!),
          'done',
          'its customer owes nothing, and it is stopped',
        );
        // Its own line was credited: nothing was paid for it.
        assert.match(
          await w.close(visits[1]!),
          /CAD 100\.00 is missing\..*Paid on its bills CAD 0\.00.*CAD 100\.00 more was paid on bills that bill other records too/u,
        );
      });

      await t.test('a credit that names no line', async () => {
        const { bill, visits } = await w.together(['100', '100'], '100');
        await w.ordinary(bill, '100');
        await w.pay(bill, '100');
        for (const id of visits)
          assert.match(
            await w.close(id),
            /CAD 100\.00 is missing\..*CAD 100\.00 was taken off its bills by .*it stands against this one/u,
            'one payment carried two records',
          );
      });

      await t.test('a credit of a line of another bill', async () => {
        // The older bill is never paid; its credit is used on the bill of two.
        const older = await w.job('0', '100.00');
        const { bill, visits } = await w.together(['100', '100'], '100');
        await w.lineCredit(
          older.bill,
          await w.lineOf(older.bill),
          '100',
          '100',
          bill,
        );
        await w.pay(bill, '100');
        for (const id of visits)
          assert.match(
            await w.close(id),
            /CAD 100\.00 is missing\..*CAD 100\.00 was taken off its bills by .*it stands against this one/u,
            'a credit of another bill let one payment carry two records',
          );
      });

      await t.test('a credit that is held is no payment', async () => {
        const one = await w.job('500', '500.00');
        const id = await w.draftHold(HELD_CREDIT, one.id, '500');
        const operation = `${HELD_CREDIT}_action_issue`;
        await w.confirm(
          operation,
          await w.review(operation, id, {
            source: await w.goodwill('500'),
            applicationId: randomUUID(),
          }),
        );
        assert.match(
          await w.settle(one.id),
          /CAD 500\.00 is missing\..*held for it CAD 0\.00\. CAD 500\.00 \(Credits held\) is held for it from a credit note and not from a payment, and does not count/u,
          'a credit that is held counted as paid',
        );
        await w.hold(await w.receive('500'), one.id, '500');
        assert.equal(await w.settle(one.id), 'done');
      });

      await t.test('money of another company pays nothing', async () => {
        const one = await w.job('500', '500.00');
        const held = await w.hold(await w.receive('500'), one.id, '500');
        assert.equal(await w.stops(JOB, 'settle', one.id), null);
        // The database keeps a link inside one company; this does not rest on
        // that alone, so it is let go for this one edit.
        const session = await w.pool.connect();
        try {
          await session.query('SET session_replication_role = replica');
          const moved = await session.query(
            `UPDATE north_star_module.${await w.tableOf(HELD)} SET legal_entity_id=gen_random_uuid() WHERE record_id=$1`,
            [held.id],
          );
          assert.equal(moved.rowCount, 1);
        } finally {
          await session.query('RESET session_replication_role');
          session.release();
        }
        assert.match(await w.settle(one.id), /CAD 500\.00 is missing/u);
      });

      await t.test(
        'a share: a credit lowers what the bill comes to',
        async () => {
          const go = (id: string) => w.move(EXTRA, 'go', id);
          const host = await w.job('0', '10.00');
          const extra = async (name: string) => {
            const one = await w.priced(EXTRA, name, [[name, '1000.00']], {
              job: host.id,
            });
            return { id: one.id, bill: await w.billAndIssue(EXTRA, one.id) };
          };
          const one = await extra('Lamp');
          await w.ordinary(one.bill, '500');
          assert.match(
            await go(one.id),
            /CAD 250\.00 is missing\. Its bills come to CAD 500\.00/u,
            'a share was met by a credit',
          );
          await w.pay(one.bill, '249.99');
          assert.match(await go(one.id), /CAD 0\.01 is missing/u);
          await w.pay(one.bill, '0.01');
          assert.equal(await go(one.id), 'done');
          // One that is written off whole leaves nothing to pay.
          const two = await extra('Lost');
          await w.writeOff(two.bill, '500');
          assert.match(
            await go(two.id),
            /CAD 250\.00 is missing/u,
            'a share was met by a write-off',
          );
          await w.writeOff(two.bill, '500');
          assert.equal(await go(two.id), 'done');
        },
      );

      await t.test('the payment and the bill keep their own lines', () =>
        checkPaidHistory(w),
      );
    },
    TAKES_OFF,
  ),
);
