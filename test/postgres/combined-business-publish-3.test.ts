// postgres-suite: postgres-494 (estimate 269 s)
/**
 * COMBINED-BUSINESS-1, publishing shard 3 of 13: the combined rental, repair
 * and distribution application's publishable changes [2, 4) go through the
 * Customize service a person uses (draft with the isolated compile, approve,
 * activate) on top of the earlier changes, and every record type they add is
 * live.
 *
 * One activation of the grown application takes 90 to 160 s on a typical CI
 * runner, so a publishing shard takes one or two changes (fix-243) and the
 * operating shards install the whole chain.
 *
 * Change 3 adds no record type, so it is published beside change 2.
 */
import '../helpers/use-orders-design.js';
import test from 'node:test';

import { publishShard } from '../helpers/combined-business-world.js';

test(
  'the combined business publishes changes [2, 4) through review and activation',
  { timeout: 470_000 },
  () => publishShard('combined-publish-3', 2, 4),
);
