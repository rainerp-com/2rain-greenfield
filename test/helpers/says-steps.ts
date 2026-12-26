/**
 * LOST-SAYS-1: the hire company of `LOST_TOLD_STEPS` whose repair shop finishes
 * a job with a list of its own: the machine goes back into service, the parts
 * leave stock and are billed, and the invoice is issued. No step of it is one
 * of a hire, so what holds for both holds for any list.
 */
import { keptLater } from './lost-beside-steps.js';
import { doesOn, LOST_TOLD_STEPS } from './lost-unit-design.js';
import { entity, set, TYPES, type Step } from './three-in-one-setup.js';

const job = entity(TYPES.job);
const finishes = doesOn(job);
export const FINISH = 'Finish job';
export const UNFINISH = 'Take back the job';
/** The same without the machine: this one can be taken back whole. */
export const BILL = 'Bill the job';
export const UNBILL = 'Take back the bill';
export const SAYS_STEPS: readonly Step[] = [
  // Where a unit is kept may be changed on a saved one, as stock allows.
  ...LOST_TOLD_STEPS.map((step) =>
    step.name === 'Hand over and Return move the unit in stock'
      ? keptLater
      : step,
  ),
  {
    name: 'A job is finished in one press, and that can be taken back',
    draft: () =>
      set([
        {
          kind: 'extendLifecycle',
          entity: job,
          states: [
            { label: 'Finished', role: 'success' },
            { label: 'Aside', role: 'attention' },
            { label: 'Billed', role: 'success' },
          ],
          transitions: [
            { label: FINISH, from: 'Unit in repair', to: 'Finished' },
            // Leads back and takes nothing back.
            { label: 'Reopen', from: 'Finished', to: 'Draft' },
            { label: 'Open up', from: 'Billed', to: 'Draft' },
            { label: UNFINISH, from: 'Finished', to: 'Unit in repair' },
            { label: BILL, from: 'Unit in repair', to: 'Billed' },
            { label: UNBILL, from: 'Billed', to: 'Unit in repair' },
            { label: 'Set aside', from: 'Unit in repair', to: 'Aside' },
            { label: 'Take up', from: 'Aside', to: 'Unit in repair' },
          ],
        },
        { kind: 'declareChangeHistory', entity: job, show: true },
      ]),
  },
  finishes(FINISH, 'Back in service'),
  finishes(FINISH, 'Take work lines from stock', { whenNothing: 'goOn' }),
  finishes(FINISH, 'Take from stock'),
  finishes(FINISH, 'Bill lines', { whenNothing: 'goOn' }),
  finishes(FINISH, 'Issue', {}, 'Bill lines'),
  finishes(UNFINISH, `Take back ${FINISH}`),
  finishes(BILL, 'Take work lines from stock', { whenNothing: 'goOn' }),
  finishes(BILL, 'Take from stock'),
  finishes(BILL, 'Bill lines', { whenNothing: 'goOn' }),
  finishes(BILL, 'Issue', {}, 'Bill lines'),
  finishes(UNBILL, `Take back ${BILL}`),
  // A slip that nothing took has no way back in a list.
  finishes('Set aside', 'Take work lines from stock'),
  finishes('Take up', 'Take back Set aside'),
];
