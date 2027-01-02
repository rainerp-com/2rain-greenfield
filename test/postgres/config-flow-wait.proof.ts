/** SAY-FLOW. Each case has its own database and workflow worker. */
import { describe } from 'node:test';

import {
  world,
  who,
  restsLater,
  stopsThere,
} from '../helpers/config-flow-scenarios.js';

void describe(
  'workflows waiting for people or for a day',
  { concurrency: 2 },
  () => {
    world('Who may say yes', who);
    world('It rests', restsLater);
    world('No calendar', stopsThere);
  },
);
