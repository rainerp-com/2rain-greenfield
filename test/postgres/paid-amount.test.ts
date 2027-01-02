// postgres-suite: postgres-752 (estimate 78 s)
/**
 * OUTSIDE-1-A7 on PostgreSQL: an action waits until a fixed amount, or an amount
 * of the record, is paid, also before there is a bill. What pays, and what does
 * not: money of another customer, of another currency, on another record's lines,
 * released, taken back. A made-up company; no code names its types.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { withGoingWorld } from '../helpers/going-out-world.js';
import { BILL, HELD, JOB } from '../helpers/money-asks-design.js';
import { needsBeside } from '../helpers/needs-beside.js';
import {
  AMOUNT_STEPS,
  FEES,
  PLONK,
  VISIT,
} from '../helpers/paid-amount-design.js';
import { N } from '../helpers/proof-names.js';

needsBeside(['billsPaid']);

test('so much is paid before it goes', { timeout: 900_000 }, (t) =>
  withGoingWorld(
    'paid-amount',
    async (w) => {
      const job = (name: string, amount = '900.00', currency = 'CAD') =>
        w.priced(JOB, name, [[name, amount]], {}, currency);
      const ready = (id: string) => w.move(JOB, 'make_ready', id);
      const settle = (id: string) => w.move(JOB, 'settle', id);
      const other = await w.create('party', {
        number: 'C-2',
        name: 'Else',
      });
      /** Money of that customer held for a record. */
      const holdFrom = async (
        customer: typeof other,
        record: string,
        amount: string,
      ) => {
        const payment = await w.receive(amount, customer);
        const id = await w.draftHold(HELD, record, amount, customer);
        const operation = `${HELD}_action_issue`;
        await w.confirm(
          operation,
          await w.review(operation, id, {
            source: payment,
            applicationId: randomUUID(),
          }),
        );
        return id;
      };

      await t.test('before there is a bill, to the cent', async () => {
        const one = await job('Gate');
        const first = await ready(one.id);
        assert.match(
          first,
          /Gate is not paid yet: CAD 500\.00 is missing\. CAD 500\.00 has to be paid\. Paid on its bills CAD 0\.00, held for it CAD 0\.00\. Record the payment and hold it for this record as Deposits held\./u,
        );
        assert.match((await w.stops(JOB, 'make_ready', one.id)) ?? '', /500/u);
        await w.hold(await w.receive('499.99'), one.id, '499.99');
        assert.match(await ready(one.id), /CAD 0\.01 is missing/u);
        await w.hold(await w.receive('0.01'), one.id, '0.01');
        assert.equal(await w.stops(JOB, 'make_ready', one.id), null);
        assert.equal(await ready(one.id), 'done');
      });

      await t.test('money let go again does not count', async () => {
        const one = await job('Roof');
        const payment = await w.receive('500');
        const held = await w.hold(payment, one.id, '500');
        await w.freeHeld(payment, held.id);
        assert.match(await ready(one.id), /CAD 500\.00 is missing/u);
        // Used for another record, it pays nothing here.
        const next = await job('Next');
        const bill = await w.billAndIssue(JOB, next.id);
        await w.press(
          'custom_payment_uses_create',
          await w.onRecord('custom_payments', payment, {
            lines: [
              { applicationId: randomUUID(), target: bill, amount: '500' },
            ],
          }),
        );
        assert.match(await ready(one.id), /CAD 500\.00 is missing/u);
        assert.equal(await ready(next.id), 'done');
      });

      await t.test(
        'a payment that is taken back stops the action, and the hand-over',
        async () => {
          const one = await job('Yard');
          // A draft is no hindrance, and pays nothing.
          const bill = (await w.bill(JOB, one.id))!;
          assert.match(await ready(one.id), /CAD 500\.00 is missing/u);
          await w.issue(bill);
          const paid = await w.pay(bill, '300');
          assert.match(
            await ready(one.id),
            /CAD 200\.00 is missing\..*Paid on its bills CAD 300\.00.*or use it on B/u,
          );
          await w.hold(await w.receive('200'), one.id, '200');
          await paid.back();
          assert.match(await ready(one.id), /CAD 300\.00 is missing/u);
          await paid.again();
          assert.equal(await ready(one.id), 'done');
          const tent = await w.booked(JOB, one.id);
          await paid.back();
          assert.match(await tent.out(), /CAD 300\.00 is missing/u);
          assert.equal(await tent.state(), 'confirmed', 'it went out unpaid');
          await paid.again();
          assert.equal(await tent.out(), 'done');
        },
      );

      await t.test('held money used on its own bill counts once', async () => {
        const one = await job('Porch');
        const payment = await w.receive('300');
        await w.hold(payment, one.id, '300');
        const bill = await w.billAndIssue(JOB, one.id);
        assert.match(await ready(one.id), /CAD 200\.00 is missing/u);
        await w.useHeld(payment, bill, '300');
        assert.match(
          await ready(one.id),
          /CAD 200\.00 is missing\..*Paid on its bills CAD 300\.00, held for it CAD 0\.00/u,
        );
      });

      await t.test('money of another customer pays nothing', async () => {
        const one = await job('Dome');
        await holdFrom(other, one.id, '500');
        assert.match(
          await ready(one.id),
          /CAD 500\.00 is missing\..*CAD 500\.00 came from somebody who is not its customer and does not count/u,
        );
        await w.hold(await w.receive('500'), one.id, '500');
        assert.equal(await ready(one.id), 'done');
      });

      await t.test('the amount of the record, in its currency', async () => {
        const one = await job('Tower', '900.00', 'USD');
        assert.match(
          await settle(one.id),
          /“Asked” on Tower is empty, so nobody knows how much/u,
        );
        await w.edit(JOB, one.id, { asked: '100' });
        await w.hold(await w.receive('100'), one.id, '100');
        assert.match(
          await settle(one.id),
          /USD 100\.00 is missing\. USD 100\.00 has to be paid, as “Asked” says\..*Money in CAD does not count: nothing is converted/u,
        );
        await w.edit(JOB, one.id, { currency: 'CAD' });
        assert.equal(await settle(one.id), 'done');
        const two = await job('Shed');
        await w.edit(JOB, two.id, { asked: '-1' });
        assert.match(await settle(two.id), /is below nothing/u);
        await w.edit(JOB, two.id, { asked: '0' });
        assert.equal(await settle(two.id), 'done');
      });

      await t.test('a record that nothing bills', async () => {
        const plonk = (name: string, links: Record<string, string>) =>
          w.create(PLONK, { name, currency: 'CAD' }, links);
        const sure = (id: string) => w.move(PLONK, 'make_sure', id);
        const one = await plonk('Wibble', { customer: w.customer });
        assert.match(await sure(one), /CAD 100\.00 is missing/u);
        await w.hold(await w.receive('100'), one, '100', FEES);
        assert.equal(await sure(one), 'done');
        // Nobody is its customer yet, so nobody can say whose money it is.
        const two = await plonk('Wobble', {});
        await w.hold(await w.receive('100'), two, '100', FEES);
        assert.match(
          await sure(two),
          /Its customer is not filled in, so nobody knows whose money counts, and CAD 100\.00 does not\. Fill in the customer first/u,
        );
      });

      await t.test(
        'one payment does not carry the amount of two records',
        async () => {
          const near = (days: number) =>
            new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
          // Earned already, also where the company's day is behind UTC.
          const day = near(-2);
          const visit = async (name: string) => {
            const id = await w.create(
              VISIT,
              { name, currency: 'CAD', day, hours: '1', rate: '100' },
              { customer: w.customer },
            );
            assert.equal(await w.move(VISIT, 'finish', id), 'done');
            return id;
          };
          const [a, b] = [await visit('One'), await visit('Two')];
          const bill = await w.create(
            BILL,
            {
              name: 'Both',
              currency: 'CAD',
              period_from: near(-5),
              period_to: near(5),
            },
            { customer: w.customer },
          );
          await w.press(
            `${BILL}_collect_generate`,
            await w.onRecord(BILL, bill),
          );
          await w.issue(bill);
          await w.pay(bill, '100');
          const close = (id: string) => w.move(VISIT, 'close', id);
          for (const id of [a, b])
            assert.match(
              await close(id),
              /CAD 100\.00 is missing\..*CAD 100\.00 more was paid on bills that bill other records too/u,
              'the same payment carried two records',
            );
          await w.pay(bill, '60');
          assert.match(await close(a), /CAD 40\.00 is missing/u);
          await w.pay(bill, '40');
          assert.equal(await close(a), 'done');
          assert.equal(await close(b), 'done');
        },
      );

      await t.test('two at once: one of them waits its turn', async () => {
        const one = await job('Wall');
        const payment = await w.receive('500');
        const held = await w.hold(payment, one.id, '500');
        const beside = await w.pool.connect();
        try {
          await beside.query('BEGIN');
          await beside.query(
            `SELECT 1 FROM north_star_module.${await w.tableOf(HELD)} WHERE record_id=$1 FOR NO KEY UPDATE`,
            [held.id],
          );
          assert.match(
            await ready(one.id),
            /Somebody is changing a bill of Wall, or money held for it.*Try again/u,
          );
        } finally {
          await beside.query('ROLLBACK');
          beside.release();
        }
        assert.equal(await ready(one.id), 'done');
      });

      await t.test('one action lets it go, by the figures read', async () => {
        const one = await job('Barn');
        await w.edit(JOB, one.id, { why_unpaid: 'Pays on Friday' });
        const seen = await w.letGo(JOB, 'let_go_unpaid', one.id);
        assert.match(seen.sentence ?? '', /CAD 500\.00 is missing/u);
        await w.hold(await w.receive('100'), one.id, '100');
        assert.match(
          await seen.confirm(),
          /not the ones you confirmed.*CAD 400\.00 is missing/u,
        );
        const now = await w.letGo(JOB, 'let_go_unpaid', one.id);
        assert.equal(await now.confirm(), 'done');
        assert.equal(await (await w.booked(JOB, one.id)).out(), 'done');
      });

      await t.test('who may not read the money is told no figure', async () => {
        const one = await job('Fence');
        await w.without(`${N}permission.${HELD}_read`, async () => {
          const told = await ready(one.id);
          assert.match(told, /What has to be paid for Fence.*You cannot see/u);
          assert.doesNotMatch(told, /500/u);
        });
      });

      await t.test('nor who may not read the record itself', async () => {
        for (const asked of ['777.77', null]) {
          const one = await job('Secret');
          if (asked) await w.edit(JOB, one.id, { asked });
          const sees = asked ? /CAD 777\.77 is missing/u : /“Asked” .* empty/u;
          assert.match(await settle(one.id), sees);
          const input = await w.onRecord(JOB, one.id);
          await w.without(`${N}permission.${JOB}_read`, async () => {
            const hint = await w.stops(JOB, 'settle', one.id);
            assert.match(
              hint ?? '',
              /What has to be paid for .*You cannot see the figures/u,
            );
            // The press itself is not theirs at all.
            const press = await w.tried(`${JOB}_action_settle`, input);
            for (const said of [hint, JSON.stringify(press)])
              assert.doesNotMatch(said ?? '', /777\.77|Asked|empty|done/u);
          });
        }
      });

      await t.test('how long a press takes', async () => {
        const one = await job('Clock');
        const took: number[] = [];
        for (let k = 0; k < 7; k += 1) {
          const from = performance.now();
          await ready(one.id);
          took.push(performance.now() - from);
        }
        t.diagnostic(
          `a refused press: ${took
            .sort((a, b) => a - b)[3]!
            .toFixed(0)} ms (middle of 7)`,
        );
      });
    },
    AMOUNT_STEPS,
  ),
);
