// postgres-suite: postgres-340 (estimate 339 s)
/**
 * PUBLISH-SET-1, set 3 of 3: the combined rental, repair and distribution
 * application packed under the shared member cap (100) is three reviewed
 * sets instead of fifteen changes. Set 3 (index 2) goes through the Customize service
 * a person uses (draft with the isolated compile, approve, activate) on top
 * of the earlier sets; its draft carries one section per member and every
 * member's posting and stock effects; every record type it adds is live.
 * After the last set every record type of the whole chain is live.
 */
import '../helpers/use-orders-design.js';
import test from 'node:test';

import { checkPublishedSet } from '../helpers/combined-business-sets.js';
import { publishShard } from '../helpers/combined-business-world.js';

test(
  'the combined business publishes set 3 of 3 through review and activation',
  { timeout: 470_000 },
  () =>
    publishShard('combined-set-3', 2, 3, 'sets', (w) =>
      checkPublishedSet(w, 2),
    ),
);
