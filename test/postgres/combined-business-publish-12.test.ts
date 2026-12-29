// postgres-suite: postgres-530 (estimate 224 s)
/**
 * COMBINED-BUSINESS-1, publishing shard 12 of 13: the combined rental, repair
 * and distribution application's publishable change 13 goes through the
 * Customize service a person uses (draft with the isolated compile, approve,
 * activate) on top of the earlier changes, and every record type it adds is
 * live.
 *
 * One activation of the grown application takes 90 to 160 s on a typical CI
 * runner, so a publishing shard takes one or two changes (fix-243) and the
 * operating shards install the whole chain.
 */
import '../helpers/use-orders-design.js';
import test from 'node:test';

import { publishShard } from '../helpers/combined-business-world.js';

test(
  'the combined business publishes changes [13, 14) through review and activation',
  { timeout: 470_000 },
  () => publishShard('combined-publish-12', 13, 14),
);
