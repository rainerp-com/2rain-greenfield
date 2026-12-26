// postgres-suite: postgres-332 (estimate 345 s)
/**
 * PROOF-2, SCENARIOS-REPAIR.md S3 to S7, S10, S16 to S18, S20, S39 and S40:
 * machines, estimates, tasks and prices, on PostgreSQL, and the scenarios no
 * change of Customize sets up, in the words they are refused with. Every
 * expected figure is the scenario's own.
 */
import test from 'node:test';

import * as days from '../helpers/proof2-repair-record-days.js';
import {
  aDayAtMost,
  clockRules,
  lineCredit,
  noStep,
  oneOfSeveral,
  twoLinks,
} from '../helpers/proof2-repair-refused.js';
import { NUMBERED, RECORD_STEPS } from '../helpers/proof2-repair-records.js';
import {
  withRepairWorld,
  type RepairWorld,
} from '../helpers/proof2-repair-world.js';

for (const [name, run] of [
  [
    'S22, S24: not by the rules of the time clock itself, but by changes of their own',
    clockRules,
  ],
  [
    'S5: a condition compares no two links; a rule on an action does, in links-agree',
    twoLinks,
  ],
  ['S19: a link for 21 days', aDayAtMost],
  ['S38: Void does not wait; S37: Complete bills since STAGE-BILLS-1', noStep],
] as const)
  test(`CANNOT BE SET UP ${name}`, run);
test('S2 h: a credit line by line, also with two accounts', lineCredit);
test('S3 one of several texts, of those that may be empty', oneOfSeveral);

test('repair records', { timeout: 1_500_000 }, (t) =>
  withRepairWorld(
    'proof2-repair-records',
    [...RECORD_STEPS, ...NUMBERED],
    async (w) => {
      const say = (name: string, run: (world: RepairWorld) => Promise<void>) =>
        t.test(name, () => run(w));
      await say('S3 a machine archived and restored', days.oneThing);
      await say('S4 one serial, one machine', days.oneSerial);
      await say(
        'S5 only the owner’s machine, by a number typed on both',
        days.theirMachine,
      );
      await say('S6 a meter does not go backwards in silence', days.meter);
      await say('S7 a job for a customer names one', days.whose);
      await say('S8 estimates and jobs number themselves', days.numbers);
      await say('S10 the price of a part from its cost', days.bands);
      await say(
        'S16, S17 an estimate, and the job a yes makes',
        days.estimates,
      );
      await say('S18 no is written down', days.declined);
      await say(
        'TODAY WRONG S20: a task of a Draft job is on the list, expected left out; the rest of tasks per person and day passes',
        days.personTasks,
      );
      await say('S39 due by hours or by date', days.dueFirst);
      await say('S40 the closest rule counts', days.closestRule);
    },
  ),
);
