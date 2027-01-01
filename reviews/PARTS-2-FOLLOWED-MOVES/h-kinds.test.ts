/** Machines that are booked by their kind, after their company stopped to
 * follow their item by number: all three stand in the depot. */
import '../../test/helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../../test/agent/agent-world.js';
import { followedWorld, PIECES } from '../../test/helpers/followed-world.js';
import { KIND_STEPS } from '../../test/helpers/kind-count-steps.js';
import { kindYard } from '../../test/helpers/kind-count-world.js';
import { withProofWorld } from '../../test/helpers/proof-world.js';
import { seatStaffAccount } from '../../test/helpers/stock-tracking-owner.js';
import { cured, note, restate, under } from './lib.js';

test('free of a kind before and after an end', { timeout: 900_000 }, () =>
  withProofWorld('read-followed-kinds', [...KIND_STEPS('stop')], async (w) => {
    const { tenantId, environmentId } = w.app.runtime.identity;
    const scope = { tenantId, environmentId };
    await cured(w.pool, 'booking_kind_unstocked');
    const y = await kindYard(w, '-Z', { numbered: true });
    const follow = followedWorld(
      w.pool,
      scope,
      await seatStaffAccount(w.pool, scope, 'staff-owner'),
    );
    await follow.declare();
    await follow.carry();
    const free = [await y.free()];
    for (const n of ['P-1', 'P-2', 'P-3'])
      await restate(w.pool, COMPANY, y.item, y.depot, n, null, '1');
    await follow.end(COMPANY, PIECES, y.item);
    assert.deepEqual(await under(w.pool, COMPANY, y.item), { '-': 3 });
    free.push(await y.free());
    note('free before and after the end', free);
    assert.deepEqual(free, [3, 3]);
  }),
);
