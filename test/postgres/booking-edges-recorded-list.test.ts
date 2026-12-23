// postgres-suite: postgres-279 (estimate 240 s)
/** BOOKING-EDGES-1, review round 9: a recorded list that nobody was asked about
 * (`test/helpers/booking-edges-recorded.ts`). */
import test from 'node:test';

import { company } from '../helpers/booking-edges-recorded.js';

test(
  'a list recorded before it asked who has the loader stops no later change, review or upgrade; a new one still asks',
  { timeout: 1_200_000 },
  company(
    'paint',
    /“To paint” on Jobs \(it also does “Paint” on the Loaders\)\. It goes between two stages in which Loaders cannot be booked\. Say yes or no for it\./u,
  ),
);
