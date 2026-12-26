// postgres-suite: postgres-731 (estimate 265 s)
/**
 * FEE-AT-28-1 on PostgreSQL: an order with several units, billed together. A
 * fee of the order (30.00) goes with the first bill of any of its units, a fee
 * of each unit (12.00) with the first bill of that unit, each once. The daily
 * run puts them onto the draft of that day.
 *
 * Orders and pumps are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  draftPriceRule,
  type PriceRuleChoice,
} from '../../packages/customization/src/index.js';
import { later } from '../helpers/proof-hire-price.js';
import { at, when, withProofWorld } from '../helpers/proof-world.js';
import { ZONE, entity, field, relation } from '../helpers/proof-names.js';
import {
  INVOICE,
  OPEN_STEPS,
  ORDER,
  priceOf,
  RULE,
  severalUnits,
  UNIT,
} from '../helpers/several-units.js';
import type { Step } from '../helpers/three-in-one-setup.js';

const TRIP = 'Trip';
const CHECK = 'Check';
const fees: readonly Step[] = [
  {
    name: 'A fee of the order',
    draft: (authored) =>
      draftPriceRule(authored, {
        record: entity(ORDER),
        name: TRIP,
        unit: 'atStart',
        schedule: 'withTime',
        currency: 'CAD',
        customer: relation(`${ORDER}_customer`),
        currencyField: field(`${ORDER}_currency`),
        start: field(`${ORDER}_from`),
        end: field(`${ORDER}_until`),
        zone: ZONE,
        invoice: { target: entity(INVOICE) },
      }),
  },
  {
    name: 'A fee of each unit',
    draft: (authored) => {
      const { also: _also, ...unit } = priceOf({
        name: CHECK,
        unit: 'atStart',
        schedule: 'withTime',
        invoice: { target: entity(INVOICE) },
      }) as PriceRuleChoice;
      void _also;
      return draftPriceRule(authored, unit);
    },
  },
];
const START = '2027-06-01T09:00';

test(
  'FEE-AT-28-1: a fee of the order with the first unit billed, a fee of a unit with its own',
  { timeout: 1_200_000 },
  async (t) => {
    await withProofWorld(
      'fee-with-time-units',
      [...OPEN_STEPS, ...fees],
      async (w) => {
        const s = await severalUnits(w);
        const party = await w.party('Alder');
        /** Two units from 1 June, the order's own dates over before they are. */
        const ordered = async () => {
          const o = await s.order(party);
          await w.edit(ORDER, o.id, {
            from: when(START),
            until: when(later(START, 5)),
          });
          const units = [
            await o.unit(START, later(START, 60)),
            await o.unit(START, later(START, 60)),
          ] as const;
          return { id: o.id, units };
        };
        await w.clock('2027-05-31T09:00');
        const one = await ordered();
        await w.publish(UNIT, one.units[0].line, RULE, {
          day: '90',
          week: '360',
          fourWeek: '900',
        });
        await w.publish(UNIT, one.units[0].line, CHECK, { price: '12' });
        await w.publish(ORDER, one.id, TRIP, { price: '30' });
        for (const [k, unit] of one.units.entries()) {
          await unit.hold(s.pumps[k]!);
          await unit.confirm();
        }
        await w.clock(START);
        for (const unit of one.units) await unit.out();
        const charged = async (record: string) =>
          (await w.charges(record, INVOICE)).map((c) => c.cents).sort();
        const all = async () => [
          await charged(one.id),
          await charged(one.units[0].line),
          await charged(one.units[1].line),
        ];

        await t.test(
          'the dates of the order are over and its units are still out: nothing is billed for the fee alone',
          async () => {
            await w.clock(later(START, 7));
            assert.match(await s.preview(one.id), /Nothing new to charge/u);
            const said = await s.soFar(ORDER, one.id, true);
            assert.ok(said.status === 'charge', JSON.stringify(said));
            assert.equal(
              said.unbilled,
              '0.00',
              'the page says that the fee is due by itself',
            );
            assert.equal(await w.generate(ORDER, one.id), 'succeeded');
            assert.deepEqual(await all(), [[], [], []]);
          },
        );

        await t.test(
          'the first unit back: its 360.00 and 12.00, and 30.00 of the order, on one invoice',
          async () => {
            await one.units[0].back();
            await w.clock(later(START, 8));
            const said = await s.soFar(ORDER, one.id, true);
            assert.ok(said.status === 'charge', JSON.stringify(said));
            assert.equal(said.unbilled, '402.00');
            assert.match(await s.preview(one.id), /Total CAD 402\.00/u);
            assert.equal(await w.generate(ORDER, one.id), 'succeeded');
            assert.deepEqual(await all(), [['3000'], ['1200', '36000'], []]);
            const invoices = new Set(
              [
                ...(await w.charges(one.id, INVOICE)),
                ...(await w.charges(one.units[0].line, INVOICE)),
              ].map((c) => c.invoice),
            );
            assert.equal(invoices.size, 1);
          },
        );

        await t.test(
          'the second unit after 28 days: 900.00 and its own 12.00, the fee of the order not again',
          async () => {
            await w.clock(later(START, 28));
            assert.equal(await w.generate(ORDER, one.id), 'succeeded');
            const three = [['3000'], ['1200', '36000'], ['1200', '90000']];
            assert.deepEqual(await all(), three);
            await one.units[1].back();
            await w.clock(at(later(START, 40)));
            assert.equal(await w.generate(ORDER, one.id), 'succeeded');
            assert.deepEqual(await all(), three, 'a fee is billed twice');
          },
        );
      },
    );
  },
);
