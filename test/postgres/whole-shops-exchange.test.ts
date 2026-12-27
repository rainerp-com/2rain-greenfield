// postgres-suite: postgres-292 (estimate 110 s)
/**
 * WHOLE-SHOPS-1, the exchange of its hire alone, on PostgreSQL: the first
 * machine comes back into stock as the other goes out.
 * `whole-shop-rental.test.ts` runs the same exchange by clicking; it is too
 * long to run twice for a control, so the control stands on this file.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { exchangeWorld } from '../helpers/unit-exchange-world.js';
import { outcome } from '../helpers/time-clock-world.js';

const w = exchangeWorld('whole-shops-exchange');

test('an exchange brings the first machine back and takes the other out, never two with one customer', async () => {
  const { u } = w;
  const [first, other] = [await u.stockedUnit(), await u.stockedUnit()];
  const visit = await u.confirmedVisit(first.unit);
  const handed = await visit.handOver();
  /** On the shelf and with the customer: of the first, then of the other. */
  const stock = async () => [
    ...(await u.sides(first)),
    ...(await u.sides(other)),
  ];
  assert.deepEqual(await stock(), [0, 1, 1, 0]);
  assert.equal(
    await outcome(w.exchange(visit, other.unit, handed.revision)),
    'succeeded',
    'Exchange Machines: refused, not done',
  );
  assert.deepEqual(await stock(), [1, 0, 0, 1], 'two machines out, or none');
});
