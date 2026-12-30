// postgres-suite: postgres-788 (estimate 120 s)
/**
 * LOT-TRACE-1: a booked unit whose place is held while it is out with a
 * customer. It may come back and stays held there; it is not handed over again;
 * an exchange brings a held one back and never takes one; and its hand-over time
 * is not put right while it is held, for that would take it out once more.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { corrector } from '../helpers/hire-correct-world.js';
import { HELD, holdsBy } from '../helpers/stock-hold-world.js';
import { exchangeWorld } from '../helpers/unit-exchange-world.js';

const w = exchangeWorld('stock-hold-units', { corrections: true });
const PLACE = /Everything at this place is held since/u;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
let holding: Awaited<ReturnType<typeof holdsBy>> | undefined;
const holds = async () => {
  if (holding) return holding;
  const { rows } = await w.admin.query<{ t: string; e: string }>(
    'SELECT tenant_id::text AS t,environment_id::text AS e FROM platform.active_release_pointers',
  );
  const principal = await w.world.runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    (view) => Promise.resolve(view.principalId),
  );
  holding = await holdsBy(w.admin, {
    tenant: rows[0]!.t,
    environment: rows[0]!.e,
    principal,
    company: COMPANY,
  });
  return holding;
};

test('held while it is out: it comes back, stays held, and is not handed over again', async () => {
  const { hold, release } = await holds();
  const a = await w.u.stockedUnit();
  const v = await w.u.confirmedVisit(a.unit);
  const out = await v.handOver();
  await hold({ place: a.from });
  await hold({ place: a.out });
  await v.giveBack(out.revision);
  assert.deepEqual(await w.u.sides(a), [1, 0]);
  const next = await w.u.confirmedVisit(a.unit);
  await assert.rejects(next.handOver(), PLACE);
  assert.deepEqual(await w.u.sides(a), [1, 0]);
  await release();
  await next.handOver();
  assert.deepEqual(await w.u.sides(a), [0, 1]);
});

test('an exchange brings a held unit back, and takes no held one', async () => {
  const { hold, release } = await holds();
  const [a, b, c] = [
    await w.u.stockedUnit(),
    await w.u.stockedUnit(),
    await w.u.stockedUnit(),
  ];
  const v = await w.u.confirmedVisit(a.unit);
  const out = await v.handOver();
  await hold({ place: a.from });
  await hold({ place: c.from });
  await assert.rejects(w.exchange(v, c.unit, out.revision), PLACE);
  assert.deepEqual(
    [await w.u.sides(a), await w.u.sides(c)],
    [
      [0, 1],
      [1, 0],
    ],
    'half an exchange was written',
  );
  await w.exchange(v, b.unit, out.revision);
  assert.deepEqual(
    [await w.u.sides(a), await w.u.sides(b)],
    [
      [1, 0],
      [0, 1],
    ],
  );
  await release();
});

test('the hand-over time of a held unit is not put right, in words; released, it is', async () => {
  const { hold, release } = await holds();
  const { last, correct } = corrector(w.world, 'custom_visit', 'rental');
  const a = await w.u.stockedUnit();
  const v = await w.u.confirmedVisit(a.unit);
  await wait(1200);
  await v.handOver();
  const { handedOver, revision } = await last(v.visit);
  const earlier = {
    start: new Date(Date.parse(handedOver) - 500).toISOString(),
  };
  await hold({ place: a.from });
  await assert.rejects(correct(v.visit, earlier), HELD);
  assert.equal((await last(v.visit)).revision, revision);
  assert.deepEqual(await w.u.sides(a), [0, 1]);
  await release();
  await correct(v.visit, earlier);
  assert.deepEqual(await w.u.sides(a), [0, 1]);
});
