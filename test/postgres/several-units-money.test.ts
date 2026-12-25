// postgres-suite: postgres-488 (estimate 220 s)
/**
 * SEVERAL-UNITS-1, S40 on PostgreSQL: the money of one order with two units.
 * RED until the build: today the price of a line is refused when the design is
 * set up, in the words `test/unit/several-units.test.ts` shows.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { withProofWorld } from '../helpers/proof-world.js';
import {
  INVOICE,
  RULE,
  UNIT,
  UNIT_STEPS,
  price,
  severalUnits,
} from '../helpers/several-units.js';

test('WANTED: two units, one draft', { timeout: 900_000 }, async (t) => {
  await withProofWorld(
    'several-units-money',
    [...UNIT_STEPS, price],
    async (w) => {
      const s = await severalUnits(w);
      const [p1, p2, p3] = s.pumps as [string, string, string];
      const one = await s.order(await w.party('Alder'));
      const a = await one.unit('2027-06-01T09:00', '2027-06-04T09:00');
      const b = await one.unit('2027-06-01T09:00', '2027-06-06T09:00');
      await w.publish(UNIT, a.line, RULE, {
        day: '90',
        week: '500',
        fourWeek: '1500',
      });
      const billed = async (line: string) =>
        (await w.charges(line, INVOICE)).map((c) => [c.cents, c.invoice]);
      const cents = async (line: string) =>
        (await billed(line)).map(([amount]) => amount);
      await w.clock('2027-05-31T09:00');
      await one.move('agree');
      for (const [unit, pump] of [
        [a, p1],
        [b, p2],
      ] as const) {
        await unit.move('agree');
        await unit.hold(pump);
        await unit.confirm();
      }
      await w.clock('2027-06-01T09:00');
      await a.out();
      await b.out();

      await t.test('A is back after 3 days: 270.00, B stays out', async () => {
        await w.clock('2027-06-04T09:00');
        await a.back();
        assert.equal(await s.pieces(), '2/1');
        for (const press of ['once', 'twice']) {
          assert.equal(await w.generate(UNIT, a.line), 'succeeded', press);
          assert.deepEqual(await cents(a.line), ['27000'], press);
        }
        assert.deepEqual(await billed(b.line), []);
      });
      await t.test(
        'B, exchanged on the way, after 5 days: 450.00',
        async () => {
          await b.exchange(p3);
          await w.clock('2027-06-06T09:00');
          await b.back();
          assert.equal(await s.pieces(), '3/0');
          assert.equal(await w.generate(UNIT, b.line), 'succeeded');
          assert.deepEqual(await cents(b.line), ['45000']);
        },
      );
      await t.test('both stand on one draft of 720.00', async () => {
        const lines = [...(await billed(a.line)), ...(await billed(b.line))];
        assert.equal(
          lines.reduce((sum, [amount]) => sum + Number(amount), 0),
          72000,
        );
        assert.equal(
          new Set(lines.map(([, invoice]) => invoice)).size,
          1,
          'the units of one order stand on more than one draft',
        );
      });
      await t.test('issued, voided and billed again: once each', async () => {
        const [[, invoice]] = (await billed(a.line)) as [[string, string]];
        assert.equal(
          await w.issue(INVOICE, invoice, '2027-06-06'),
          'succeeded',
        );
        assert.equal(await w.voided(INVOICE, invoice), 'succeeded');
        for (const [line, amount] of [
          [a.line, '27000'],
          [b.line, '45000'],
        ] as const) {
          assert.equal(await w.generate(UNIT, line), 'succeeded');
          assert.deepEqual(await cents(line), [amount]);
        }
      });
    },
  );
});
