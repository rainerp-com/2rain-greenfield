// postgres-suite: postgres-604 (estimate 300 s)
/**
 * MARKUP-1 on PostgreSQL: a price made of a cost that stands on the line
 * itself, in a workshop and in a hire yard, with every amount by hand.
 *
 * | the line                                   | cost   | price  |
 * | outside work ordered at 120.00, plus 25 %  | 120.00 | 150.00 |
 * | the same at the mark-up of the table, 20 % | 120.00 | 144.00 |
 * | 48 km x 0.65, plus 30 %                    |  31.20 |  40.56 |
 * | freight at the mark-up of the table, 30 %  |  22.00 |  28.60 |
 * | a delivery, 10 % more than the carrier asks|  80.00 |  88.00 |
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { withProofWorld } from '../helpers/proof-world.js';
import {
  BANDS,
  banded,
  COSTS,
  DELIVERIES,
  field,
  HIRES,
  JOBS,
  MARK_UP_RULES,
  MARK_UP_STAGES,
  MARK_UP_TYPES,
  ORDERED,
  ORDERS,
} from '../helpers/mark-up-fixture.js';
import { hide, technicianRole } from '../helpers/role-reads-fixture.js';
import { technicianOf } from '../helpers/shown-prices-world.js';
import { typed } from '../helpers/starting-values-world.js';

type Json = Record<string, unknown>;
const cents = (value: unknown) =>
  value === null || value === undefined ? null : Number(value).toFixed(2);

test('a price made of a cost on the line itself', { timeout: 1_200_000 }, (t) =>
  withProofWorld(
    'mark-up',
    [...MARK_UP_TYPES, ...MARK_UP_STAGES, ...MARK_UP_RULES],
    async (w) => {
      await w.ship([{ name: 'Technicians', draft: technicianRole }]);
      let count = 0;
      const line = (type: string, parent: string, values: Json, to = {}) => {
        count += 1;
        return w.create(
          type,
          { line_number: String(count), what: 'Work', ...typed(values) },
          { parent, ...to },
        );
      };
      const record = (type: string, currency = 'CAD') =>
        w.create(type, {
          name: 'One',
          currency,
          ...(type === JOBS && { distance: '48' }),
        });
      const at = async (type: string, id: string, name: string) => {
        const { values } = await w.world.read(type, id);
        return values[field(`${type}_${name}`)] ?? null;
      };
      const amount = async (id: string, name: string, type = COSTS) =>
        cents(await at(type, id, name));
      const note = async (id: string, name = 'price') =>
        String(await at(COSTS, id, `${name}_comes_from`));
      const edit = (id: string, values: Json) =>
        w.edit(COSTS, id, typed(values));
      await w.create(
        BANDS,
        typed({ name: 'Small', cost_up_to: '100', percent: '30' }),
      );
      await w.create(BANDS, typed({ name: 'Above', percent: '20' }));
      const job = await record(JOBS);

      await t.test('ordered at 120.00: 150.00 on the job', async () => {
        const order = await record(ORDERS);
        const ordered = await line(ORDERED, order, { amount: '120' });
        const work = await line(COSTS, job, {}, { ordered_as: ordered });
        assert.equal(await amount(work, 'cost'), '120.00');
        assert.equal(await amount(work, 'price'), '150.00');
        assert.equal(await note(work), 'Cost 120.00 plus 25 %');
        assert.equal(await amount(work, 'banded_price'), '144.00');
        // The order changes later: nothing on the job moves by itself.
        await w.edit(ORDERED, ordered, { amount: '135' });
        await edit(work, { what: 'Grinding' });
        assert.equal(await amount(work, 'cost'), '120.00');
        assert.equal(await amount(work, 'price'), '150.00');
      });

      await t.test('travel, freight and a delivery of a hire', async () => {
        const trip = await line(COSTS, job, { rate: '0.65' });
        assert.equal(await amount(trip, 'worked_out'), '31.20');
        assert.equal(await amount(trip, 'travel_price'), '40.56');
        const freight = await line(COSTS, job, { cost: '22' });
        assert.equal(await amount(freight, 'banded_price'), '28.60');
        const charge = await line(DELIVERIES, await record(HIRES), {
          carrier_asks: '80',
        });
        assert.equal(await amount(charge, 'charge', DELIVERIES), '88.00');
      });

      await t.test(
        'the cost changes: the price stays, and the page says what it would be',
        async () => {
          const work = await line(COSTS, job, { cost: '120' });
          await edit(work, { cost: '135' });
          assert.equal(await amount(work, 'price'), '150.00');
          const told =
            'Cost 120.00 plus 25 %. Since then: Cost 135.00 plus 25 %, which makes 168.75, 18.75 more than here. Empty this field and save to take that, as long as it is on no issued bill and not agreed';
          assert.equal(await note(work), told);
          // An edit of something else keeps what was said.
          await edit(work, { what: 'Grinding' });
          assert.equal(await note(work), told);
          assert.equal(await amount(work, 'price'), '150.00');
          // A lower one the same way.
          await edit(work, { cost: '110' });
          assert.equal(await amount(work, 'price'), '150.00');
          assert.match(
            await note(work),
            /110\.00 plus 25 %, which makes 137\.50/u,
          );
          // Back to what it was: nothing is left to say.
          await edit(work, { cost: '120' });
          assert.equal(await note(work), 'Cost 120.00 plus 25 %');
          // Another price typed: the difference is the one from there.
          await edit(work, { cost: '135' });
          await edit(work, { price: '160' });
          assert.match(
            await note(work),
            /^Typed over: Cost 120\.00 plus 25 %\. Since then: .*makes 168\.75, 8\.75 more than here/u,
          );
          await edit(work, { price: '150' });
          assert.equal(await note(work), told);
          await edit(work, { price: '168.75' });
          assert.equal(await note(work), 'Cost 135.00 plus 25 %');
          await edit(work, { price: '150', cost: '120' });
          // A person decides: emptied, it is worked out again.
          await edit(work, { cost: '135' });
          await edit(work, { price: null });
          assert.equal(await amount(work, 'price'), '168.75');
          assert.equal(await note(work), 'Cost 135.00 plus 25 %');
        },
      );

      await t.test(
        'how far it is changes on the job: the price of the trip stays, its note does not',
        async () => {
          const site = await record(JOBS);
          const trip = await line(COSTS, site, { rate: '0.65' });
          assert.equal(await amount(trip, 'travel_price'), '40.56');
          await w.edit(JOBS, site, { distance: '50' });
          assert.equal(await amount(trip, 'worked_out'), '32.50');
          assert.equal(await amount(trip, 'travel_price'), '40.56');
          assert.match(
            await note(trip, 'travel_price'),
            /^Worked out 31\.20 plus 30 %\. Since then: Worked out 32\.50 plus 30 %, which makes 42\.25, 1\.69 more/u,
          );
          await edit(trip, { travel_price: null });
          assert.equal(await amount(trip, 'travel_price'), '42.25');
        },
      );

      await t.test('100 at 0.33 plus 25 %: 0.41 each, 41.00', async () => {
        const holes = await line(COSTS, job, {
          cost_each: '0.33',
          count: '100',
        });
        assert.equal(await amount(holes, 'price_each'), '0.41');
        assert.equal(await amount(holes, 'comes_to'), '41.00');
      });

      await t.test(
        'a long name costs neither the note nor the save',
        async () => {
          const site = await record(JOBS);
          const haul = await line(COSTS, site, { rate: '25000' });
          assert.equal(await amount(haul, 'long_price'), '1500000.00');
          const said = async (now: string, by: string) => {
            assert.equal(await amount(haul, 'long_price'), '1500000.00');
            const told = await note(haul, 'long_price');
            assert.ok(
              told.includes(now) && told.includes(by),
              `the note is not told: ${told}`,
            );
          };
          await edit(haul, { rate: '28125' });
          await said('1687500.00', '187500.00 more');
          // Through the job: 28125.00 x 40.
          await w.edit(JOBS, site, { distance: '40' });
          await said('1406250.00', '93750.00 less');
        },
      );

      await t.test(
        'the currency of a job is fixed when it is made',
        async () => {
          const site = await record(JOBS);
          await line(COSTS, site, { cost: '120' });
          await assert.rejects(w.edit(JOBS, site, { currency: 'USD' }));
          const { values } = await w.world.read(JOBS, site);
          assert.equal(values[field(`${JOBS}_currency`)], 'CAD');
        },
      );

      await t.test('0.00 is a cost, and an empty one is none', async () => {
        const free = await line(COSTS, job, { cost: '0' });
        assert.equal(await amount(free, 'price'), '0.00');
        await edit(free, { cost: '120' });
        assert.equal(await amount(free, 'price'), '0.00');
        assert.match(
          await note(free),
          /^Cost 0\.00 plus 25 %\. Since then: .*which makes 150\.00, 150\.00 more/u,
        );
      });

      await t.test(
        'agreed: the price stays, up and down, and the note offers no way that is closed',
        async () => {
          const agreed = await record(JOBS);
          const work = await line(COSTS, agreed, {
            cost: '120',
            rate: '25000',
          });
          await w.move(JOBS, agreed, 'agree');
          const as = <T>(body: (view: never) => Promise<T>) =>
            w.app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              body as never,
            ) as Promise<T>;
          const approvals = w.app.runtime.recordApprovals;
          const patched = async (values: Json) => ({
            ...(await w.onRecord(COSTS, work)),
            patch: Object.fromEntries(
              Object.entries(typed(values)).map(([key, value]) => [
                field(`${COSTS}_${key}`),
                value,
              ]),
            ),
          });
          assert.match(
            await w.tried(`${COSTS}_update`, await patched({ price: null })),
            /APPROVAL/u,
          );
          const agree = async (values: Json) => {
            const input = await patched(values);
            const id = await as((view) =>
              approvals.submit(
                view,
                `northstar.app:operation.${COSTS}_update`,
                input as never,
                COMPANY,
              ),
            );
            assert.equal(
              await as((view) =>
                approvals.decide(view, id, 'APPROVED', 'As we said'),
              ),
              'decided',
            );
          };
          for (const [cost, said] of [
            [
              '135',
              /It is agreed, so it stays at 150\.00\. Now it would be 168\.75, 18\.75 more: put the difference on a line of its own/u,
            ],
            [
              '110',
              /It is agreed, so it stays at 150\.00\. Now it would be 137\.50, 12\.50 less: give the difference back with a credit/u,
            ],
          ] as const) {
            await agree({ cost });
            assert.equal(await amount(work, 'cost'), `${cost}.00`);
            assert.equal(await amount(work, 'price'), '150.00');
            assert.match(await note(work), said);
          }
          // Another price agreed: the difference is the one from there.
          await agree({ cost: '135' });
          await agree({ price: '160' });
          assert.match(
            await note(work),
            /It is agreed, so it stays at 160\.00\. Now it would be 168\.75, 8\.75 more/u,
          );
          // The note of a long name fits, or the approved cost is not written.
          await agree({ rate: '28125' });
          assert.equal(await amount(work, 'long_price'), '1500000.00');
          assert.match(
            await note(work, 'long_price'),
            /1200000\.00 plus 25 %.*1350000\.00 plus 25 %.*1687500\.00, 187500\.00 more/u,
          );
        },
      );

      await t.test('what a person typed stays', async () => {
        const work = await line(COSTS, job, { cost: '120', price: '160' });
        assert.equal(await amount(work, 'price'), '160.00');
        assert.equal(await note(work), 'Typed over: Cost 120.00 plus 25 %');
        await edit(work, { cost: '135' });
        assert.equal(await amount(work, 'price'), '160.00');
        assert.match(await note(work), /^Typed over: .*which makes 168\.75/u);
        // The cost comes later than the line: the price is filled in then.
        const later = await line(COSTS, job, {});
        assert.equal(await amount(later, 'price'), null);
        assert.equal(await note(later), 'Nothing in “Cost”');
        await edit(later, { cost: '40' });
        assert.equal(await amount(later, 'price'), '50.00');
      });

      await t.test('two currencies are never taken for one', async () => {
        const dollars = await record(JOBS, 'USD');
        const order = await record(ORDERS);
        const ordered = await line(ORDERED, order, { amount: '120' });
        const work = await line(COSTS, dollars, {}, { ordered_as: ordered });
        assert.equal(await amount(work, 'cost'), null);
        assert.match(
          await note(work, 'cost'),
          /is not in the currency of this record/u,
        );
        assert.equal(await amount(work, 'price'), null);
        // 25 % is no currency; the table is in Canadian dollars.
        const typedIn = await line(COSTS, dollars, {
          cost: '40',
          rate: '0.65',
        });
        assert.equal(await amount(typedIn, 'price'), '50.00');
        assert.equal(await amount(typedIn, 'banded_price'), null);
        assert.equal(
          await note(typedIn, 'banded_price'),
          '“Markups” is not in the currency of this record',
        );
        assert.equal(await amount(typedIn, 'travel_price'), null);
        // Nor is the lowest price alone, with nothing to start from.
        const least = await line(COSTS, dollars, { lowest: '45' });
        assert.equal(await amount(least, 'travel_price'), null);
        const here = await line(COSTS, job, { rate: '0.65', lowest: '45' });
        assert.equal(await amount(here, 'travel_price'), '45.00');
        // Both in dollars: copied as it is.
        const abroad = await line(ORDERED, await record(ORDERS, 'USD'), {
          amount: '60',
        });
        const same = await line(COSTS, dollars, {}, { ordered_as: abroad });
        assert.equal(await amount(same, 'price'), '75.00');
      });

      await t.test('who may not see the cost', async () => {
        const { technician, ship, read } = await technicianOf(w);
        const work = await line(COSTS, job, { cost: '120' });
        await technician();
        const seen = async () => {
          const { values } = await read(COSTS, work);
          return {
            price: cents(values[banded.fieldId]),
            told: JSON.stringify(values),
          };
        };
        assert.equal((await seen()).price, '144.00');
        const hidden = ['cost', 'cost_looked_up', 'cost_comes_from'].map(
          (one) => field(`${COSTS}_${one}`),
        );
        await ship('The cost is hidden', hide(COSTS, hidden[0]!));
        const without = await seen();
        assert.equal(without.price, null, 'the price tells the cost');
        assert.doesNotMatch(without.told, /(?<!\d)(?:120|150|144)(?!\d)|plus/u);
        // What it was ordered at would tell the cost: hidden first, or refused.
        await ship(
          'What was ordered is hidden',
          hide(ORDERED, field(`${ORDERED}_amount`)),
        );
        await ship('The price is shown over it', {
          ...hide(COSTS, hidden[0]!),
          shownPrices: [banded.fieldId],
        });
        const ticked = await seen();
        assert.equal(ticked.price, '144.00');
        assert.doesNotMatch(ticked.told, /(?<!\d)(?:120|150)(?!\d)|plus/u);
      });

      await t.test('a table that answers twice stops no save', async () => {
        const work = await line(COSTS, job, { cost: '120' });
        await w.create(BANDS, typed({ name: 'Again', percent: '21' }));
        await edit(work, { cost: '135' });
        assert.equal(await amount(work, 'banded_price'), '144.00');
        assert.match(
          await note(work, 'banded_price'),
          /^Cost 120\.00 plus 20 %\. Since then: Two records of “Markups” have the same “Cost up to”/u,
        );
      });
    },
  ),
);
