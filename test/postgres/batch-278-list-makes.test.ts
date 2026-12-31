// postgres-suite: postgres-618 (estimate 162 s)
/**
 * BATCH-278: LINK-SET-LATER-S3 with LOST-SAYS-1. A button that makes a record
 * holds the record it makes it from, so that its customer stays the one that
 * was read. A list of steps has the company first and its records after; so has
 * the button. At once on one order, nobody is ended by the database.
 */
import assert from 'node:assert/strict';
import test, { after } from 'node:test';

import { withModuleRuntimeRole } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import {
  lockStepKeys,
  lockStepRecords,
  type ListedStep,
} from '../../packages/postgres-provider/src/step-locks.js';
import { COMPANY } from '../agent/agent-world.js';
import { outcome } from '../helpers/billing-drafts-world.js';
import { deadlocks } from '../helpers/lost-of-several.js';
import { locksWorldOf } from '../helpers/lost-of-several-locks.js';
import { at } from '../helpers/lost-unit-world.js';
import { entity } from '../helpers/proof-world.js';
import { holdCompany, storageOf } from '../helpers/says-locks.js';
import { LOCK_STEPS } from '../helpers/says-locks-steps.js';
import { ORDER } from '../helpers/several-units.js';
import {
  anyoneWaits,
  endOf,
  endWriters,
  untilItWaits,
  untilTheyWait,
} from '../helpers/two-connections.js';

const PLAN = 'custom_orders_checks_generate';
const world = locksWorldOf('batch-278-list-makes', LOCK_STEPS, '20');
after(world.close);

test('a list and a button that makes a record from the same order, at once', async () => {
  const locks = await world.open();
  const { s, w, writer } = locks;
  try {
    // The list makes something of another order and also touches this one, so
    // the two share no key of a button.
    const [o, other] = [
      await s.out(at(-5), [at(5)]),
      await s.out(at(-5), [at(5)]),
    ];
    await w.clock(Date.now());
    const checks = async () =>
      (await w.world.list('northstar.app:query.custom_checks_list')).length;
    const known = await checks();
    const storage = await storageOf(locks);
    const input = (await w.onRecord(ORDER, o.id)) as never;
    const before = await deadlocks(w);
    const company = (client: Parameters<typeof holdCompany>[1]) =>
      withModuleRuntimeRole(client, () => holdCompany(locks, client));
    const holder = await writer();
    await holder.step(company);
    await w.app.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      async (view) => {
        const scope = {
          tenantId: view.tenantId,
          environmentId: view.environmentId,
        };
        const steps = [
          {
            compiled: {
              stepId: 'northstar.docgen:step.makes',
              operationId: `northstar.app:operation.${PLAN}`,
              targetEntityId: entity(ORDER),
              operationKind: 'action',
            },
            reviewed: { targetRecordId: other.id },
          },
        ] as unknown as readonly ListedStep[];
        const lists = await writer();
        const list = lists.step(async (client) => {
          await lockStepKeys(
            client,
            storage,
            view,
            scope,
            COMPANY,
            steps,
            `northstar.app:operation.${ORDER}_action_close`,
            () => company(client),
          );
          await withModuleRuntimeRole(client, () =>
            lockStepRecords(client, storage, scope, [
              { entityId: entity(ORDER), recordId: o.id },
            ]),
          );
        });
        const listed = endOf(list);
        await untilItWaits(anyoneWaits(w.pool), list);
        const made = outcome(w.world.invoke(PLAN, input));
        await untilTheyWait(w.pool, 2);
        await holder.commit();
        // One that was ended lets go too, or the other one waits for ever.
        const done = await listed;
        await (done === 'done' ? lists.commit() : lists.undo());
        assert.deepEqual([done, await made], ['done', 'succeeded']);
      },
    );
    await w.pool.query('SELECT pg_stat_clear_snapshot(), pg_sleep(1.1)');
    assert.equal(await deadlocks(w), before);
    assert.equal(await checks(), known + 1);
  } finally {
    await endWriters();
  }
});
