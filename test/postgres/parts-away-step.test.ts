// postgres-suite: postgres-636 (estimate 60 s)
/**
 * PARTS-1, the read of slice 1, on PostgreSQL and made-up types: a stand may be
 * sold only after somebody inspected it. "Inspections" cannot be put away while
 * that step asks for it; before the cure it went, and the stand was sold. An old
 * request that is sent again by its key makes nothing twice while a box is away.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openComposedApplicationRuntime } from '../../apps/api/src/composition-root.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  withHistoryWorld,
  type Stored,
} from '../helpers/change-history-world.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  box,
  guardedDesign,
  INSPECTED_PART,
  N,
  PARTS,
  without,
} from '../helpers/parts-away-world.js';

const TYPE = 'custom_kite_stand';
test(
  'a stand that nobody inspected is not sold, whatever part is away',
  { timeout: 600_000 },
  async () => {
    const design = guardedDesign();
    const bindings = customPermissionBindings(design);
    const first = rentalApplication(design as never, bindings);
    const second = nextPlatformRelease(
      first,
      without(design, PARTS.care),
      bindings,
    );
    // Before the cure this was a release like any other.
    let sells: unknown;
    try {
      sells = nextPlatformRelease(
        second,
        without(design, PARTS.care, INSPECTED_PART),
        bindings,
      );
    } catch (error) {
      assert.match(String(error), /cannot be put away/u);
    }
    await withHistoryWorld(async (w) => {
      const { pool, scope, invoke } = w.f;
      const ground = `${N}option.${TYPE}_ground_sand`;
      const sell = (at: Stored) =>
        invoke(
          `${TYPE}_action_sell`,
          { recordId: at.recordId, expectedRevision: at.revision },
          randomUUID(),
          'manager',
        ).then(
          ({ outcome }) => outcome,
          () => 'refused',
        );
      const live = async (release: unknown) => {
        const { user, host, port, database } = pool.options;
        const next = await openComposedApplicationRuntime({
          compiledApplication: release,
          databaseUrl: `postgresql://${user!}@${host!}:${String(port)}/${database!}`,
          tenantSlug: 'order-entry',
        });
        await next.close();
      };
      const stand = (name: string, inspected: boolean) =>
        w.add(TYPE, { name, dry: true, ground, inspected }, {}, 'manager');
      const one = await stand('Alpha', false);
      const two = await stand('Bravo', false);
      const seen = await stand('Delta', true);
      const [key, recordId] = [randomUUID(), randomUUID()];
      const old = {
        recordId,
        legalEntityId: scope,
        values: {
          [box('name')]: 'Old',
          [box('dry')]: true,
          [box('ground')]: ground,
          [box('care')]: 'Oil it',
        },
        relations: {},
      };
      const made = await invoke(`${TYPE}_create`, old, key, 'manager');
      assert.equal(made.outcome, 'succeeded');
      assert.notEqual(await sell(one), 'succeeded');

      await live(second);
      await invoke(`${TYPE}_create`, old, key, 'manager').catch(() => null);
      const { rows } = await pool.query<{ n: number }>(
        'SELECT count(*)::int AS n FROM platform.trust_business_change_documents WHERE record_id = $1',
        [recordId],
      );
      assert.deepEqual(rows, [{ n: 1 }]);

      if (sells) await live(sells);
      assert.notEqual(
        await sell(two),
        'succeeded',
        'a stand that nobody inspected was sold',
      );
      assert.equal(await sell(seen), 'succeeded', 'nothing can be sold');
    }, first);
  },
);
