// postgres-suite: postgres-322 (estimate 250 s)
/**
 * PROOF-1, SCENARIOS-HIRE.md S7, S9 to S13: a customer's own price, parts of a
 * period, a monthly price by calendar days, percentages, and a bill as soon as
 * the 28-day price is reached. A test whose name starts with "TODAY WRONG"
 * states what the program does now and what the scenario expects; it turns red
 * when the cure is in.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { composeSteps } from '../helpers/three-in-one-setup.js';
import {
  INVOICE,
  PLANS,
  STANDARD,
  hireSteps,
  hireType,
  hires,
  later,
  planned,
} from '../helpers/proof-hire-price.js';
import { DAY, at, withProofWorld } from '../helpers/proof-world.js';

const REACHED = hireType('Reached hires', { schedule: 'days28Reached' });
const PARTS = planned('Part hires', PLANS.parts);
const MONTHLY = planned('Calendar hires', PLANS.monthly);
const MONTH_TIME = planned('Month time hires', PLANS.monthTime);
const SHARES = planned('Percent hires', PLANS.shares);
const DISCOUNT = planned('Discount hires', PLANS.discount);
const TYPES = [REACHED, PARTS, MONTHLY, MONTH_TIME, SHARES, DISCOUNT];
const JUNE = '2027-06-01T09:00';
const from = at(JUNE);

test('hires, other prices', { timeout: 900_000 }, async (t) => {
  await withProofWorld('proof-hire-plans', hireSteps(TYPES), async (w) => {
    await w.books();
    const h = hires(w);
    const alder = await w.party('Alder');
    const birk = await w.party('Birk');
    const cedar = await w.party('Cedar');
    const reached = await h.priced(REACHED, alder, STANDARD);
    await h.priced(PARTS, alder, {
      week: '350',
      fourWeek: '980',
      least: '350',
    });
    await h.priced(MONTHLY, alder, { month: '930' });
    await h.priced(MONTH_TIME, alder, { month: '930' });
    const shares = await h.priced(SHARES, alder, {
      ...STANDARD,
      protection: '8',
      environment: '3',
    });
    const discount = await h.priced(DISCOUNT, alder, { ...STANDARD, off: '0' });
    /** The charge of one whole hire of some days. */
    const cost = async (
      type: typeof REACHED,
      customer: string,
      days: number,
      starts = JUNE,
    ) => {
      const one = await h.whole(type, customer, starts, later(starts, days));
      assert.equal(await one.generate(), 'succeeded');
      return one;
    };

    await t.test("S7 a customer's own price, and its end", async () => {
      await reached({ day: '80' }, { customer: birk });
      const before = await cost(REACHED, birk, 3);
      assert.deepEqual(await before.amounts(), ['240.00']);
      assert.deepEqual(await (await cost(REACHED, alder, 3)).amounts(), [
        '270.00',
      ]);
      await before.issue('2027-06-04');
      // Undo: the own price ends; the next hire takes the ordinary one.
      await reached(
        { day: '80' },
        {
          customer: birk,
          from: '2027-06-10T06:00:00.000Z',
          until: '2027-06-10T06:00:01.000Z',
        },
      );
      const next = await cost(REACHED, birk, 3, '2027-06-12T09:00');
      assert.deepEqual(await next.amounts(), ['270.00']);
      await h.billed(before, ['240.00']);
    });

    await t.test('S10 part of a period, no day price', async () => {
      for (const [days, charged] of [
        [3, '350.00'],
        [9, '450.00'],
        [30, '1080.00'],
      ] as const)
        assert.deepEqual(await (await cost(PARTS, alder, days)).amounts(), [
          charged,
        ]);
    });
    await t.test(
      'S10 8 days and 12 hours are 425.00: this plan charges a part week by the time used',
      async () => {
        assert.deepEqual(await (await cost(PARTS, alder, 8.5)).amounts(), [
          '425.00',
        ]);
      },
    );

    await t.test('S11 a monthly price by calendar days', async () => {
      const one = await h.hire(
        MONTHLY,
        alder,
        '2027-06-11T00:00',
        '2027-08-01T00:00',
      );
      await one.book();
      await one.out();
      await w.clock('2027-07-01T08:00');
      await h.billed(one, ['620.00']);
      await one.issue('2027-06-30');
      await one.back('2027-08-01T00:00');
      await h.billed(one, ['620.00', '930.00']);
      const july = await one.issue('2027-07-31');
      assert.equal(await w.voided(INVOICE, july), 'succeeded');
      await h.billed(one, ['620.00', '930.00']);
      await h.billed(one, ['620.00', '930.00'], 'pressed again');
    });

    await t.test(
      'TODAY WRONG S11, set up as a price per month for the time used: July is 940.00, expected 930.00',
      async () => {
        const one = await h.hire(
          MONTH_TIME,
          alder,
          '2027-06-11T00:00',
          '2027-08-01T00:00',
        );
        await one.book();
        await one.out();
        await w.clock('2027-07-01T08:00');
        await h.billed(one, ['620.00']);
        await one.issue('2027-06-30');
        await one.back('2027-08-01T00:00');
        // Months are counted from the hand-over: 11 June to 11 July is whole.
        await h.billed(one, ['620.00', '940.00']);
      },
    );

    await t.test('S12 percentages on the rent', async () => {
      await shares({ protection: '5' }, { customer: birk });
      await shares({ protection: '0' }, { customer: cedar });
      const lines = async (one: Awaited<ReturnType<typeof cost>>) =>
        (await w.charges(one.id)).map((c) => [c.component, c.cents]);
      const first = await cost(SHARES, alder, 10);
      const billed = [
        ['environment', '1800'],
        ['protection', '4800'],
        ['rent', '60000'],
      ];
      assert.deepEqual(await lines(first), billed);
      assert.deepEqual(await lines(await cost(SHARES, birk, 10)), [
        ['environment', '1800'],
        ['protection', '3000'],
        ['rent', '60000'],
      ]);
      // None is no line, not a line of 0.00.
      assert.deepEqual(await lines(await cost(SHARES, cedar, 10)), [
        ['environment', '1800'],
        ['rent', '60000'],
      ]);
      const invoice = await first.issue('2027-06-11');
      await shares(
        { protection: '10' },
        { customer: alder, from: '2027-06-15T06:00:00.000Z' },
      );
      assert.equal(await first.generate(), 'succeeded');
      assert.deepEqual(await lines(first), billed);
      // Undo: void and bill again, 666.00 once.
      assert.equal(await w.voided(INVOICE, invoice), 'succeeded');
      assert.deepEqual(await lines(first), []);
      for (let press = 0; press < 2; press += 1)
        assert.equal(await first.generate(), 'succeeded');
      assert.deepEqual(await lines(first), billed);
    });

    await t.test(
      'S13 billed as soon as the 28-day price is reached, the rent alone',
      async () => {
        const p1 = await h.hire(REACHED, alder, JUNE, later(JUNE, 28));
        await p1.book();
        await p1.out();
        await w.clock(from + 15 * DAY);
        await h.billed(p1, [], 'due before day 16');
        await w.clock(from + 15 * DAY + 60_000);
        await h.billed(p1, ['840.00']);
        const first = await p1.issue('2027-06-16');
        await p1.back(later(JUNE, 20));
        await h.billed(p1, ['840.00'], 'back on day 20');
        // Undo: voided, and billed again only because a person asks.
        assert.equal(await w.voided(INVOICE, first), 'succeeded');
        assert.deepEqual(await p1.amounts(), []);
        await h.billed(p1, ['840.00']);
        await h.billed(p1, ['840.00'], 'pressed again');

        const p2 = await h.hire(REACHED, alder, JUNE, later(JUNE, 30));
        await p2.book();
        await p2.out();
        await w.clock(from + 16 * DAY);
        await h.billed(p2, ['840.00']);
        await p2.issue('2027-06-17');
        await p2.back(later(JUNE, 30));
        await h.billed(p2, ['840.00', '180.00']);
      },
    );
    await t.test(
      'CANNOT BE SET UP S13: percentages beside a bill at the reached price',
      () => {
        const both = planned('Both hires', {
          ...PLANS.shares,
          schedule: { kind: 'fixedDays', days: 28, orWhen: 'priceReached' },
        });
        assert.throws(
          () => composeSteps(hireSteps([REACHED, both])),
          /Billing as soon as the price is reached is for a rule of time prices only: metered use is not known before the period ends, and a fee or a percentage is a rule of its own/u,
        );
      },
    );

    await t.test(
      "TODAY WRONG S9: a discount is the customer's, so both hires of Alder cost 510.00, expected 510.00 and 600.00",
      async () => {
        await discount({ off: '15' }, { customer: alder });
        const amounts = async (customer: string) =>
          (await cost(DISCOUNT, customer, 10)).amounts();
        assert.deepEqual(await amounts(alder), ['510.00']);
        assert.deepEqual(await amounts(alder), ['510.00']);
        assert.deepEqual(await amounts(birk), ['600.00']);
      },
    );
  });
});
