// postgres-suite: postgres-888 (estimate 330 s)
/** CHANGE-JOIN-1: plim, quorn and druff of the twelve chains (`live-joined-chains`). */
import test from 'node:test';

import { runChains } from '../helpers/live-joined-chains.js';

test(
  'three chains across a must, a question of an action and an ending',
  { timeout: 1_800_000 },
  () => runChains('live-joined-1', ['plim', 'quorn', 'druff']),
);
