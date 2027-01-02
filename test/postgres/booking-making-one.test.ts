// postgres-suite: postgres-901 (estimate 150 s)
/** PICK-1: every way of making a booking, pressed; of a kind, always one. */
import test from 'node:test';

import { everyWayPressed } from '../helpers/booking-making-pressed.js';

test('a booking is made in every way; always one', { timeout: 900_000 }, (t) =>
  everyWayPressed(t, true),
);
