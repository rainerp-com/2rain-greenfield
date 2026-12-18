// postgres-suite: postgres-116 (estimate 330 s)
/**
 * COMBINED-BUSINESS-1, publishing shard 1 of 3: the combined rental, repair and
 * distribution application's publishable changes [0, 5) go through the
 * Customize service a person uses (draft with the isolated compile, approve,
 * activate) on top of the earlier changes, and every record type they add is
 * live. The operating shards publish the last two changes.
 */
import test from 'node:test';

import { publishShard } from '../helpers/combined-business-world.js';

test(
  'the combined business publishes changes [0, 5) through review and activation',
  { timeout: 470_000 },
  () => publishShard('combined-publish-1', 0, 5),
);
