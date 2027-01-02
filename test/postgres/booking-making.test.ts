// postgres-suite: postgres-900 (estimate 150 s)
/** PICK-1: every way of making a booking, pressed; of a kind, how many is asked. */
import test from 'node:test';

import { everyWayPressed } from '../helpers/booking-making-pressed.js';

test(
  'a booking is made in every way; how many is asked',
  { timeout: 900_000 },
  (t) => everyWayPressed(t, false),
);
