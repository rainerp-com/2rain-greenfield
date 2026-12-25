// postgres-suite: postgres-595 (estimate 300 s)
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
import assert from 'node:assert/strict';
import test from 'node:test';

import { withProofWorld } from '../helpers/proof-world.js';
import {
  BANDS,
  COSTS,
  DELIVERIES,
  field,
  HIRES,
  JOBS,
  MARK_UP_RULES,
  MARK_UP_TYPES,
  ORDERED,
  ORDERS,
  plus25,
} from '../helpers/mark-up-fixture.js';
import { hide, technicianRole } from '../helpers/role-reads-fixture.js';
import { technicianOf } from '../helpers/shown-prices-world.js';
import { typed } from '../helpers/starting-values-world.js';

type Json = Record<string, unknown>;
const cents = (value: unknown) =>
  value === null || value === undefined ? null : Number(value).toFixed(2);

test('a price made of a cost on the line itself', { timeout: 1_200_000 }, (t) =>
  withProofWorld('mark-up', [...MARK_UP_TYPES, ...MARK_UP_RULES], async (w) => {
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
      w.create(type, { name: 'One', currency });
    const at = async (type: string, id: string, name: string) => {
      const { values } = await w.world.read(type, id);
      return values[field(`${type}_${name}`)] ?? null;
    };
    const amount = async (id: string, name: string, type = COSTS) =>
      cents(await at(type, id, name));
    const note = async (id: string, name = 'price') =>
      String(await at(COSTS, id, `${name}_comes_from`));
    const edit = (id: string, values: Json) => w.edit(COSTS, id, typed(values));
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
      const trip = await line(COSTS, job, { distance: '48', rate: '0.65' });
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
          'Cost 120.00 plus 25 %. Since then: Cost 135.00 plus 25 %, which makes 168.75, 18.75 more than here. Empty this field and save to take that';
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
        // A person decides: emptied, it is worked out again.
        await edit(work, { cost: '135' });
        await edit(work, { price: null });
        assert.equal(await amount(work, 'price'), '168.75');
        assert.equal(await note(work), 'Cost 135.00 plus 25 %');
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
        distance: '48',
        rate: '0.65',
      });
      assert.equal(await amount(typedIn, 'price'), '50.00');
      assert.equal(await amount(typedIn, 'banded_price'), null);
      assert.equal(
        await note(typedIn, 'banded_price'),
        '“Markups” is not in the currency of this record',
      );
      assert.equal(await amount(typedIn, 'travel_price'), null);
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
          price: cents(values[plus25.fieldId]),
          told: JSON.stringify(values),
        };
      };
      assert.equal((await seen()).price, '150.00');
      const hidden = ['cost', 'cost_looked_up', 'cost_comes_from'].map((one) =>
        field(`${COSTS}_${one}`),
      );
      await ship('The cost is hidden', hide(COSTS, hidden[0]!));
      const without = await seen();
      assert.equal(without.price, null, 'the price tells the cost');
      assert.doesNotMatch(without.told, /(?<!\d)(?:120|150|144)(?!\d)|plus/u);
      await ship('The price is shown over it', {
        ...hide(COSTS, hidden[0]!),
        shownPrices: [plus25.fieldId],
      });
      const ticked = await seen();
      assert.equal(ticked.price, '150.00');
      assert.doesNotMatch(ticked.told, /(?<!\d)(?:120|144)(?!\d)|plus/u);
    });
  }),
);
