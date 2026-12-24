// postgres-suite: postgres-288 (estimate 260 s)
/** BOOKING-EDGES-1, review round 9: a recorded dead end that was put right later
 * (`test/helpers/booking-edges-recorded.ts`). */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import {
  company,
  designs,
  refused,
} from '../helpers/booking-edges-recorded.js';

const DEAD_END =
  /^“Ready” on Jobs waits until the linked Loaders is Available, but the linked step of “Hand back” on Jobs is what lets the Loaders go from In repair\. Neither could ever be done\./u;
test(
  'a recorded dead end that was put right later stops nothing either, and cannot be brought back',
  { timeout: 1_200_000 },
  company('putRight', DEAD_END, (service) => {
    const [shop] = designs.putRight.changes;
    assert.ok(shop?.change.kind === 'changeSet');
    const handBack = shop.change.patches.find(
      (one) => one.kind === 'addLinkedStep' && one.action === 'Hand back',
    );
    return refused(service, handBack as CustomizationPatch, DEAD_END);
  }),
);
