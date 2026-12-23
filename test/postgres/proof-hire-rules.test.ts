// postgres-suite: postgres-305 (estimate 405 s)
/**
 * PROOF-1, SCENARIOS-HIRE.md S14, S28, S29 and S43 with the rules an owner
 * adds in Customize: a hire ends after it starts, a damaged pump has a note,
 * a check and a closing have their readings, a customer on hold gets no hire.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CHECK,
  HIRE,
  PUMP,
  refusal,
  RULE_STEPS,
  stocked,
} from '../helpers/proof-hire-stock.js';
import { N, withProofWorld } from '../helpers/proof-world.js';

const d = (n: number) => `2027-06-${String(n).padStart(2, '0')}T09:00`;
const HOLD = `${N}field.custom_party_on_hold`;

test("hires with the owner's own rules", { timeout: 900_000 }, async (t) => {
  await withProofWorld('proof-hire-rules', RULE_STEPS, async (w) => {
    await w.books();
    const alder = await w.party('Alder');
    const cedar = await w.party('Cedar');
    await w.clock('2027-05-20T09:00');
    const y = await stocked(w);
    /** The customer's "On hold" box, answered. */
    const onHold = async (party: string, held: boolean) =>
      w.press('party_update', {
        ...(await w.onRecord('party', party)),
        patch: { [HOLD]: held },
      });
    const checks = () => w.world.list(`${N}query.${CHECK}_list`);

    await t.test(
      'TODAY WRONG S43: a customer whose box was never answered is refused as on hold, expected agreed',
      async () => {
        const hire = await y.hire(alder, d(1), d(4));
        assert.match(
          await refusal(hire.move('agree')),
          /This customer is on hold\./u,
        );
        await onHold(alder, false);
        await hire.move('agree');
      },
    );
    await t.test('S43 a customer on hold, and off hold again', async () => {
      await onHold(cedar, true);
      const hire = await y.hire(cedar, d(1), d(4));
      assert.match(
        await refusal(hire.move('agree')),
        /This customer is on hold\./u,
      );
      assert.equal(await w.state(HIRE, hire.id), 'draft');
      await onHold(cedar, false);
      await hire.move('agree');
    });
    await t.test('S14 a hire does not end before it starts', async () => {
      assert.match(
        await refusal(y.hire(alder, d(5), d(4))),
        /A hire ends after it starts\./u,
      );
    });
    await t.test('S28 and S29 a note and the readings are asked', async () => {
      const hire = await y.booked(alder, y.p1, d(6), d(8));
      await w.clock(d(6));
      await hire.out();
      await w.clock(d(8));
      await hire.back();
      const [check, ...more] = await checks();
      assert.ok(check && !more.length);
      const damaged = () => w.move(CHECK, check.recordId, 'damaged');
      assert.match(
        await refusal(damaged()),
        /Write down what is damaged, and the hours on the meter or why there are none\./u,
      );
      assert.match(
        await refusal(w.move(CHECK, check.recordId, 'in_order')),
        /Type the hours on the meter, or why there are none\./u,
      );
      assert.equal(await w.state(PUMP, y.p1), 'in_check');
      await w.edit(CHECK, check.recordId, {
        note: 'Seal torn',
        why_no_meter_reading: 'Broken display',
      });
      await damaged();
      assert.match(
        await refusal(hire.move('close')),
        /Type the meter reading and the fuel level before closing\./u,
      );
      await w.edit(HIRE, hire.id, { meter_reading: '512', fuel_level: '60' });
      await hire.move('close');
      assert.equal(await w.state(HIRE, hire.id), 'closed');
    });
  });
});
