// postgres-suite: postgres-1082 (estimate 120 s)
/**
 * OUTSIDE-1-A1 on PostgreSQL: "nothing has it", asked only of some, stands
 * beside "not booked", which goes on being asked of every one. A made-up yard;
 * no code names its types.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { compares, money } from '../helpers/asked-when-design.js';
import { later } from '../helpers/proof-hire-price.js';
import { PUMP, REPAIR, refusal, stocked } from '../helpers/proof-hire-stock.js';
import { entity, field } from '../helpers/proof-names.js';
import { withProofWorld } from '../helpers/proof-world.js';
import { free, SELL_STEPS } from '../helpers/sell-home-steps.js';
import type { Step } from '../helpers/three-in-one-setup.js';

const STEPS: readonly Step[] = [
  ...SELL_STEPS,
  {
    name: 'What a pump is worth',
    draft: () => ({
      kind: 'addField',
      entity: entity(PUMP),
      field: {
        label: 'Worth',
        type: 'money',
        currency: { kind: 'fixed', code: 'CAD' },
      },
    }),
  },
  {
    name: 'None is sold while it is booked',
    draft: () => ({
      kind: 'guardMove',
      entity: entity(PUMP),
      action: 'Sell',
      requires: { kind: 'notBooked' },
    }),
  },
  {
    name: 'A dear one only while nothing has it',
    draft: () => ({
      ...free('Sell', 'sale'),
      askedWhen: compares(
        {
          kind: 'field',
          schemaVersion: 'v6',
          fieldId: field(`${PUMP}_worth`),
          select: 'value',
        },
        'greaterThan',
        money('50000'),
      ),
    }),
  },
];

test('the older rule is asked of every one still', { timeout: 900_000 }, (t) =>
  withProofWorld('asked-booked', STEPS, async (w) => {
    const alder = await w.party('Alder');
    const today = later(new Date().toISOString().slice(0, 10) + 'T09:00', 0);
    const y = await stocked(w);
    await w.edit(PUMP, y.p1, { worth: '20000' });
    await w.edit(PUMP, y.p2, { worth: '20000' });
    await w.edit(PUMP, y.p3, { worth: '60000' });

    await t.test('one of 20,000 with a booking is not sold', async () => {
      const one = await y.booked(alder, y.p1, later(today, 5), later(today, 9));
      assert.match(
        await refusal(w.move(PUMP, y.p1, 'sell')),
        /MODULE_TRANSITION_GUARD_REFUSED/u,
        'OUTSIDE-1-A1 booked',
      );
      assert.equal(await w.state(PUMP, y.p1), 'available');
      await one.cancel();
      await w.move(PUMP, y.p1, 'sell');
      assert.equal(await w.state(PUMP, y.p1), 'sold');
    });

    await t.test('in a repair only the dear one waits', async () => {
      const repaired = async (pump: string) => {
        const id = await w.create(REPAIR, { name: 'Seal' }, { pump });
        await w.move(REPAIR, id, 'take_the_pump_in');
      };
      await repaired(y.p2);
      await w.move(PUMP, y.p2, 'sell_from_repair');
      assert.equal(await w.state(PUMP, y.p2), 'sold');
      await repaired(y.p3);
      assert.match(
        await refusal(w.move(PUMP, y.p3, 'sell_from_repair')),
        /P-3 is not free: Repairs Seal has it since /u,
      );
    });
  }),
);
