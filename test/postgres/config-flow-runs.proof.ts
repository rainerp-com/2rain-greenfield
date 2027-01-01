/** SAY-FLOW. Each case has its own database and workflow worker. */
import { describe } from 'node:test';

import {
  world,
  byItself,
  starts,
  asksForMore,
} from '../helpers/config-flow-scenarios.js';

void describe('workflows', { concurrency: 2 }, () => {
  world('What it does by itself', byItself);
  world('What starts it', starts);
  world('What its act asks for', asksForMore(true), true);
  world('What its act asks for, no must', asksForMore(false));
});
