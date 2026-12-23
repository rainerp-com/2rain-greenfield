// postgres-suite: postgres-276 (estimate 300 s)
/** BOOKING-EDGES-1, review round 9: two recorded rules that wait for each other
 * (`test/helpers/booking-edges-recorded.ts`). */
import test from 'node:test';

import { company } from '../helpers/booking-edges-recorded.js';

test(
  'two recorded rules that wait for each other stop no later change, review or upgrade; a new second one is refused',
  { timeout: 1_200_000 },
  company(
    'waiting',
    /^“Close” on Jobs waits until the linked Visits is Finished, and “Finish” on Visits waits until the linked Jobs is Closed\. Neither could ever be done\./u,
  ),
);
