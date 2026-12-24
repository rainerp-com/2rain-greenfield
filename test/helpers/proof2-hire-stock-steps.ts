/**
 * PROOF-2, SCENARIOS-HIRE.md: the company of `proof-hire-stock-steps.ts`, whose
 * pumps are stock, with what has been built since: hand-overs and returns are
 * corrected, dates changed, down time and a stop of the rent recorded, and the
 * delivery and the collection job move the pump. Drafts only, no database.
 *
 * Hires, pumps and jobs are a test case only (rule 17).
 */
import {
  draftSlotCorrections,
  slotCorrectionsTargets,
} from '../../packages/customization/src/booking-slot-corrections.js';
import {
  draftSlotDates,
  slotDatesTargets,
} from '../../packages/customization/src/booking-slot-dates.js';
import {
  draftSlotPause,
  slotPauseTargets,
} from '../../packages/customization/src/booking-slot-pause.js';
import {
  draftSlotStop,
  slotStopTargets,
} from '../../packages/customization/src/booking-slot-stop.js';
import { N, entity, relation } from './proof-names.js';
import {
  HIRE,
  JOB,
  SLOT,
  STOCK_STEPS,
  deliveredHandsOver,
} from './proof-hire-stock-steps.js';
import { FEE_STEPS } from './proof2-hire-money-steps.js';
import type { Step } from './three-in-one-setup.js';

const settings: readonly Step[] = [
  {
    name: 'A hand-over or a return can be corrected',
    draft: (authored) =>
      draftSlotCorrections(slotCorrectionsTargets(authored), {
        action: 'allowCorrections',
        slotId: SLOT,
      }),
  },
  {
    name: 'The dates of a hire can be changed',
    draft: (authored) =>
      draftSlotDates(slotDatesTargets(authored), {
        action: 'allowDates',
        slotId: SLOT,
      }),
  },
  {
    name: 'Down time of the pump on a hire',
    draft: (authored) =>
      draftSlotPause(slotPauseTargets(authored), {
        action: 'recordDownTime',
        slotId: SLOT,
      }),
  },
  {
    name: 'The rent can stop before the return',
    draft: (authored) =>
      draftSlotStop(slotStopTargets(authored), {
        action: 'allowChargeStop',
        slotId: SLOT,
      }),
  },
];
const collected: readonly Step[] = [
  {
    name: 'A collection job is done by Collected',
    draft: () => ({
      kind: 'extendLifecycle',
      entity: entity(JOB),
      states: [],
      transitions: [{ label: 'Collected', from: 'Planned', to: 'Done' }],
    }),
  },
  {
    name: 'Collected takes the pump back',
    draft: () => ({
      kind: 'addLinkedStep',
      entity: entity(JOB),
      action: 'Collected',
      link: relation(`${JOB}_hire`),
      operation: `${N}operation.${HIRE}_pump_return`,
    }),
  },
];

export const LATER_STEPS: readonly Step[] = [
  ...STOCK_STEPS,
  ...settings,
  deliveredHandsOver,
  ...collected,
  ...FEE_STEPS,
];
