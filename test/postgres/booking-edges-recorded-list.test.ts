// postgres-suite: postgres-275 (estimate 240 s)
/** BOOKING-EDGES-1, review round 9: a recorded list that nobody was asked about
 * (`test/helpers/booking-edges-recorded.ts`). */
import { company } from '../helpers/booking-edges-recorded.js';

company(
  'paint',
  'a list recorded before it asked who has the loader stops no later change, review or upgrade; a new one still asks',
  /“To paint” on Jobs \(it also does “Paint” on the Loaders\)\. It goes between two stages in which Loaders cannot be booked\. Say yes or no for it\./u,
);
