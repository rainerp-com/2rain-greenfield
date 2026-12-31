// postgres-suite: postgres-971 (estimate 220 s)
/**
 * TIME-PRICE-1 on PostgreSQL: one loan of six lockers, each a line with a key
 * of its own. 5.00 a week goes on until the LAST key is back, 2.00 a week for
 * the watch ends when the FIRST one is, whatever end was agreed; what ended
 * each stands on the bill. Orders and pumps are the names of the test's types.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { PriceRuleChoice } from '../../packages/customization/src/index.js';
import {
  entity,
  field,
  relation,
  when,
  withProofWorld,
  ZONE,
  type Json,
} from '../helpers/proof-world.js';
import {
  INVOICE,
  OPEN_STEPS,
  openOrders,
  ORDER,
} from '../helpers/several-units.js';
import { weekly } from '../helpers/time-price-hires.js';

/** A day of the month a loan is made in; stock is only moved forward in time. */
const on = (month: string, day: string, time = '09:00') =>
  `2027-${month}-${day}T${time}`;
const rule = (name: string): PriceRuleChoice => ({
  record: entity(ORDER),
  name,
  unit: 'atStart',
  schedule: 'end',
  currency: 'CAD',
  customer: relation(`${ORDER}_customer`),
  currencyField: field(`${ORDER}_currency`),
  start: field(`${ORDER}_from`),
  end: field(`${ORDER}_until`),
  zone: ZONE,
  invoice:
    name === 'Lockers'
      ? { newLabel: 'Order invoice', prefix: 'OI' }
      : { target: entity(INVOICE) },
});
const STEPS = [
  // No price for a unit itself.
  ...OPEN_STEPS.slice(0, -1),
  ...(
    [
      ['Lockers', 'allBack'],
      ['Watch', 'firstBack'],
    ] as const
  ).map(([name, kind]) => ({
    name,
    draft: (authored: Json) => weekly(kind)(authored, rule(name)),
  })),
  {
    name: 'The last day of the extra, as a date',
    draft: () => ({
      kind: 'addField',
      entity: entity(ORDER),
      field: { label: 'Last day', type: 'date' },
    }),
  },
  {
    name: 'An extra until a day',
    draft: (authored: Json) =>
      weekly(undefined, field(`${ORDER}_last_day`))(authored, rule('Extra')),
  },
];

test('six keys, and what ends the week', { timeout: 1_200_000 }, (t) =>
  withProofWorld('time-price-keys', STEPS, async (w) => {
    const s = await openOrders(w);
    await w.clock('2027-05-20T09:00');
    let priced = false;
    const loan = async (month: string, keys: number) => {
      const start = on(month, '01');
      await w.clock(start);
      const one = await s.ordered(
        ...Array.from(
          { length: keys },
          () => [start, '2028-02-01T09:00'] as const,
        ),
      );
      await w.edit(ORDER, one.id, {
        from: when(start),
        until: when(on(month, '15')),
      });
      if (!priced) {
        await w.publish(ORDER, one.id, 'Lockers', { price: '5' });
        await w.publish(ORDER, one.id, 'Watch', { price: '2' });
        await w.publish(ORDER, one.id, 'Extra', { price: '3' });
      }
      priced = true;
      for (const unit of one.units) await unit.out();
      return one;
    };
    /** Generate charges until nothing is due: cents by rule. */
    const bill = async (id: string) => {
      for (let k = 0; ; k++) {
        assert.ok(k < 14, 'a press that never ends');
        const before = (await w.charges(id, INVOICE)).length;
        assert.equal(await w.generate(ORDER, id), 'succeeded');
        if ((await w.charges(id, INVOICE)).length === before) break;
      }
      const found = await w.charges(id, INVOICE);
      const of = (component: string) =>
        found.filter((c) => c.component === component).map((c) => c.cents);
      return {
        lockers: of('lockers'),
        watch: of('watch'),
        extra: of('extra'),
        found,
      };
    };
    const said = async (found: readonly { readonly invoice: string }[]) =>
      (await Promise.all([...new Set(found.map((c) => c.invoice))].map(s.said)))
        .flat()
        .join('\n');

    await t.test('the first on day 9, the last on day 17', async () => {
      const one = await loan('06', 6);
      const [first, ...rest] = one.units;
      await w.clock('2027-06-10T09:00');
      await first!.back();
      await w.clock('2027-06-16T12:00');
      // Two weeks are over, and the agreed end too; five keys are out.
      const before = await bill(one.id);
      assert.deepEqual(before.watch, ['200', '200']);
      assert.deepEqual(before.lockers, ['500', '500']);
      for (const unit of rest.slice(1)) await unit.back();
      await w.clock('2027-06-18T14:05');
      await rest[0]!.back();
      await w.clock('2027-07-20T09:00');
      const { lockers, watch, found } = await bill(one.id);
      assert.deepEqual(lockers, ['500', '500', '500']);
      assert.deepEqual(watch, ['200', '200']);
      const words = await said(found);
      assert.match(
        words,
        /Ended on 18 Jun, 14:05, when the last of 6 was back\./u,
      );
      assert.match(
        words,
        /Ended on 10 Jun, 09:00, when the first of 6 was back\./u,
      );
    });

    await t.test('all back in the first week: one week', async () => {
      const one = await loan('08', 2);
      await w.clock('2027-08-03T09:00');
      for (const unit of one.units) await unit.back();
      await w.clock('2027-08-30T09:00');
      const { lockers, watch } = await bill(one.id);
      assert.deepEqual([lockers, watch], [['500'], ['200']]);
    });

    await t.test('one back, one still out: it goes on', async () => {
      const one = await loan('09', 2);
      await w.clock(on('09', '03'));
      await one.units[0]!.back();
      await w.clock(on('09', '23'));
      const { lockers, watch } = await bill(one.id);
      assert.deepEqual([lockers, watch], [['500', '500', '500'], ['200']]);
    });

    await t.test(
      'until a day on the record, which is still charged',
      async () => {
        const one = await loan('10', 1);
        await w.edit(ORDER, one.id, { last_day: '2027-10-08' });
        await w.clock(on('10', '20'));
        const { extra, found } = await bill(one.id);
        // From the 1st: a week, and the one that has the 8th in it.
        assert.deepEqual(extra, ['300', '300']);
        assert.match(
          await said(found),
          /Ended with 8 Oct, the day on the record/u,
        );
        const none = await loan('11', 1);
        await w.clock(on('11', '28'));
        assert.deepEqual((await bill(none.id)).extra, ['300', '300']);
      },
    );

    await t.test('exchanged for another one: no return', async () => {
      const one = await loan('12', 1);
      await w.clock(on('12', '03'));
      await one.units[0]!.exchange(await s.pump('Another'));
      await w.clock(on('12', '10'));
      await one.units[0]!.back();
      await w.clock(on('12', '30'));
      const { lockers, watch, found } = await bill(one.id);
      assert.deepEqual(
        [lockers, watch],
        [
          ['500', '500'],
          ['200', '200'],
        ],
      );
      assert.match(
        await said(found),
        /Ended on 10 Dec, 09:00, when it was back/u,
      );
    });
  }),
);
