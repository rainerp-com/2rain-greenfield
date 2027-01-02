// postgres-suite: postgres-257 (estimate 280 s)
/** CHANGE-JOIN-1: yarfle, bluvet and nembo of the twelve chains (`live-joined-chains`). */
import test from 'node:test';

import { runChains } from '../helpers/live-joined-chains.js';

test(
  'three chains across a must, a question of an action and an ending',
  { timeout: 1_800_000 },
  () => runChains('live-joined-4', ['yarfle', 'bluvet', 'nembo']),
);
