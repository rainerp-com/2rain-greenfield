// postgres-suite: postgres-841 (estimate 310 s)
/**
 * FORTY-AGAIN-1: tasks 15 and 17 of the forty everyday tasks, by clicking in
 * the real sign-in, by the people the text names: the technician takes a
 * generator in with two photos, the office orders, receives, enters and pays
 * the pumps for that job. Each is taken back and done once more. The record is
 * docs/execution/packets/FORTY-AGAIN-1.md.
 */
import test from 'node:test';

import { REPAIR_STEPS } from '../helpers/forty-again-design.js';
import {
  openRepairShop,
  pumpsForTheJob,
  takenIn,
} from '../helpers/forty-again-repair.js';
import { withThreeInOne } from '../helpers/three-in-one.js';
import { threeInOneInitial } from '../helpers/three-in-one-setup.js';

test('a generator with photos, and two pumps for its job', (t) =>
  withThreeInOne(
    t,
    async (shop) => {
      const people = await openRepairShop(shop);
      shop.mark('company, technician and office');
      const job = await takenIn(shop, people);
      shop.mark('15');
      await pumpsForTheJob(shop, people, job);
      shop.mark('17');
    },
    {
      worker: true,
      // Its services look a file through for viruses, as a deployment does.
      signing: true,
      initial: () => threeInOneInitial(REPAIR_STEPS()),
    },
  ));
