/**
 * CLOCK-FIX-1: the application of time-billing-fixture.ts with what puts
 * recorded time right: "Correct time" on Visits (sold exactly as clocked,
 * approved by nobody) and on Jobs (sold only once approved), a credit note
 * whose lines take back lines of the invoice, and the button that drafts the
 * credit on a visit. Calls have none: the right on one record type gives
 * nothing on another. A Work day carries the clock of a person's whole day.
 * Visits are a test case only.
 */
import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import { draftSettlement } from '../../packages/customization/src/index.js';
import { withTimeLists } from './time-lists.js';
import {
  BILL,
  JOB,
  releaseOf,
  timeBillingAuthored,
  VISIT,
} from './time-billing-fixture.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
export const CREDIT = 'custom_credit_notes';
export const CORRECT = (local: string) => `${local}_correct_time`;
export const CORRECT_PERMISSION = (local: string) =>
  `${NS}:permission.${CORRECT(local)}`;
export const BACK = 'custom_visits_time_back_generate';
const entity = (local: string) => `${NS}:entity.${local}`;

export const CREDIT_NOTES = (authored: Row) =>
  draftSettlement(authored, 'Credit notes', {
    target: entity(BILL),
    applicationLabel: 'Credit uses',
    prefix: 'CN',
    creditRole: CREDIT_INVOICE_LINES,
  } as never);
export const DAY = 'custom_work_day';
export const DAY_STEPS: readonly ((authored: Row) => unknown)[] = [
  () => ({
    kind: 'addRecordType',
    label: 'Work day',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  }),
  () => ({ kind: 'declareDayClock', entity: entity(DAY) }),
  () => ({ kind: 'declareTimeCorrections', entity: entity(DAY) }),
];
export const correctionSteps: readonly ((authored: Row) => unknown)[] = [
  CREDIT_NOTES,
  () => ({ kind: 'declareTimeCorrections', entity: entity(JOB) }),
  () => ({
    kind: 'declareTimeCorrections',
    entity: entity(VISIT),
    credit: entity(CREDIT),
  }),
  ...DAY_STEPS,
];
export const correctionsAuthored = () =>
  timeBillingAuthored(undefined, correctionSteps);
let fixture: ReturnType<typeof releaseOf> | undefined;
export const correctionsRelease = () =>
  // With the lists of clocked time, as one press in Customize adds them.
  (fixture ??= releaseOf(withTimeLists(correctionsAuthored().authored)));
