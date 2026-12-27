// postgres-suite: postgres-414 (estimate 303 s)
/**
 * COMBINED-BUSINESS-1, publishing shard 6 of 13: the combined rental, repair
 * and distribution application's publishable changes [6, 8) go through the
 * Customize service a person uses (draft with the isolated compile, approve,
 * activate) on top of the earlier changes, and every record type they add is
 * live.
 *
 * One activation of the grown application takes 90 to 160 s on a typical CI
 * runner, so a publishing shard takes one or two changes (fix-243) and the
 * operating shards install the whole chain.
 *
 * Change 7 adds no record type (it declares bookable resources), so it is
 * published here beside change 6 rather than alone: a shard whose changes add
 * no record type would have nothing to check live (fix-243).
 */
import '../helpers/use-orders-design.js';
import test from 'node:test';

import { publishShard } from '../helpers/combined-business-world.js';

test(
  'the combined business publishes changes [6, 8) through review and activation',
  { timeout: 470_000 },
  () => publishShard('combined-publish-6', 6, 8),
);
