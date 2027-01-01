// postgres-suite: postgres-1 (estimate 90 s)
/**
 * PARTS-2-JOIN-1 (found by the reader of FOLLOWED): machines that are booked by their
 * kind stay free after their company stopped to follow their item by number (0518).
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  followedWorld,
  numbersIn,
  PIECES,
  restatedByHand,
} from '../helpers/followed-world.js';
import { KIND_STEPS } from '../helpers/kind-count-steps.js';
import { kindYard } from '../helpers/kind-count-world.js';
import { withProofWorld } from '../helpers/proof-world.js';
import { seatStaffAccount } from '../helpers/stock-tracking-owner.js';

test('free of a kind before and after an end', { timeout: 900_000 }, () =>
  withProofWorld('read-followed-kinds', [...KIND_STEPS('stop')], async (w) => {
    const { tenantId, environmentId } = w.app.runtime.identity;
    const scope = { tenantId, environmentId };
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
      await restatedByHand(w.pool, y.item, y.depot, n, null);
    await follow.end(COMPANY, PIECES, y.item);
    assert.deepEqual(await numbersIn(w.pool, COMPANY, y.item), { '-': 3 });
    free.push(await y.free());
    assert.deepEqual(free, [3, 3], 'what stands there is free of its kind');
  }),
);
