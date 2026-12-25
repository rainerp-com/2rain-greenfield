// postgres-suite: postgres-452 (estimate 240 s)
/**
 * PROOF-2, SCENARIOS-MAKE.md 40: who may do what, on the signed-in pages. The
 * office agrees jobs and cannot bill, nor open a bill or a payment, by its
 * page or by its address; the workshop sees and clocks its tasks and opens no
 * job and no price, also by address; and a role that is taken away ends at the
 * next press.
 */
import test from 'node:test';

import { STAFF_STEPS } from '../helpers/proof2-make-staff.js';
import { rolesDay } from '../helpers/proof2-make-staff-days.js';
import { withThreeInOne } from '../helpers/three-in-one.js';
import { threeInOneInitial } from '../helpers/three-in-one-setup.js';

test('40 the office and the workshop do what their roles say', (t) =>
  withThreeInOne(t, rolesDay, {
    // A role is given by the worker, after its decision is signed.
    worker: true,
    initial: () => threeInOneInitial(STAFF_STEPS),
  }));
