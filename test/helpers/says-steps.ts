/**
 * LOST-SAYS-1: the hire company of `LOST_TOLD_STEPS` whose repair shop finishes
 * a job with a list of its own: the machine goes back into service, the parts
 * leave stock and are billed, and the invoice is issued. No step of it is one
 * of a hire, so what holds for both holds for any list.
 */
import { keptLater } from './lost-beside-steps.js';
import { doesOn, LOST_TOLD_STEPS } from './lost-unit-design.js';
import {
  entity,
  field,
  link,
  recordType,
  set,
  TYPES,
  type Step,
} from './three-in-one-setup.js';

type Row = Record<string, unknown>;

const job = entity(TYPES.job);
const finishes = doesOn(job);
const rental = entity(TYPES.rental);
const loses = doesOn(rental);
const GONE = 'Lost with its visit';
export const FINISH = 'Finish job';
export const UNFINISH = 'Take back the job';
/** The same without the machine: this one can be taken back whole. */
export const BILL = 'Bill the job';
export const UNBILL = 'Take back the bill';
/** Beside “Report lost”: its own stage, from which its losses leave stock. */
const gone: Step = {
  name: 'A rental is lost with its visit, and back',
  draft: (authored) => {
    const back = (authored.operations as Row[]).find(
      (op) =>
        op.operationId ===
        `northstar.app:operation.${TYPES.rental}_unit_return`,
    )!;
    const right = (back.permission as Row).targetId;
    return {
      kind: 'extendLifecycle',
      entity: rental,
      states: [{ label: 'Gone', role: 'attention' }],
      transitions: [
        {
          label: GONE,
          from: 'Agreed',
          to: 'Gone',
          asks: [field(`${TYPES.rental}_lost_on`)],
          right,
        },
        { label: 'It turned up', from: 'Gone', to: 'Agreed', right },
      ],
    };
  },
};
export const SAYS_STEPS: readonly Step[] = [
  // Where a unit is kept may be changed on a saved one, as stock allows.
  ...LOST_TOLD_STEPS.flatMap((step): readonly Step[] => {
    if (step.name === 'Hand over and Return move the unit in stock')
      return [keptLater];
    if (step.name === 'Report lost, and back') return [step, gone];
    if (step.name === 'Losses leave stock at cost')
      return [
        {
          name: step.name,
          draft: (authored) => {
            const drafted = step.draft(authored) as unknown as {
              take: { inStates: readonly string[] };
            };
            return {
              ...drafted,
              take: {
                ...drafted.take,
                inStates: [
                  ...drafted.take.inStates,
                  `northstar.app:state.${TYPES.rental}_gone`,
                ],
              },
            } as never;
          },
        },
      ];
    return [step];
  }),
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
  // A loss that also calls off a linked visit: an ordinary step on a record of
  // its own, which its undo does not move back.
  {
    name: 'A rental has a visit',
    draft: () =>
      set([
        recordType('Visits', [{ label: 'Name', type: 'text', required: true }]),
        link(rental, 'Visit', entity('custom_visits'), false),
        {
          kind: 'declareLifecycle',
          entity: entity('custom_visits'),
          initial: 'Planned',
          states: [{ label: 'Planned' }, { label: 'Not needed' }],
          transitions: [
            { label: 'Call off', from: 'Planned', to: 'Not needed' },
            { label: 'Plan again', from: 'Not needed', to: 'Planned' },
          ],
        },
      ]),
  },
  loses(GONE, 'End the booking: the Fleet units is lost, on Lost on'),
  loses(GONE, 'Write off on the booked Fleet units'),
  loses(GONE, 'Add a line to Losses, charged at Replacement price'),
  loses(GONE, 'Take losses from stock', { whenNothing: 'goOn' }),
  loses(GONE, 'Take from stock'),
  loses(GONE, 'Bill losses', { whenNothing: 'goOn' }),
  loses(GONE, 'Issue', {}, 'Bill losses'),
  loses(GONE, 'Call off'),
  loses('It turned up', `Take back ${GONE}`),
];
