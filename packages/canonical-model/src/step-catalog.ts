/**
 * STEPS-1 (`docs/design-notes/BLOCK-GAPS.md`, cause 2): the one catalogue of
 * what an action may also do. Each entry states once what every reader needs:
 * the record it acts on, what the person is shown before the yes, whose right
 * it takes and why it may refuse. The compiler, the runner, the forms, the
 * assistant and the approver's words read it; none of them keeps a list of its
 * own. What a step writes is `capabilityInserts` of its operation: the one
 * place for that, so it is not said a second time here.
 *
 * Admission rule: an entry moves a record or makes a DRAFT. Nothing here
 * posts, issues, pays, receives, or takes stock.
 */
import type { LinkedStepRefusal } from './linked-step.js';

/** How an entry runs: through the booking writer, or as the record's own move. */
export type StepFamily = 'booking' | 'move';
export type StepKind = 'handOver' | 'return' | 'move';

export interface StepCatalogEntry {
  readonly kind: StepKind;
  readonly family: StepFamily;
  /** The record it acts on: the one the action's own stored link names. */
  readonly on: 'linked';
  /** What is on the page before the yes; without it there is no yes. */
  readonly shows: readonly ('record' | 'state' | 'unit' | 'hours' | 'person')[];
  /**
   * The right it takes: the step operation's own permission, held by the
   * person who presses, in the acted record's own company, at the locked
   * policy epoch. Never the action's right, never the release's.
   */
  readonly right: 'operationInRecordCompany';
  /** The outcomes a review may promise and a confirmation then keeps. */
  readonly does: string;
  readonly already: string;
  /** STEPS-1 (d): it may stay undone, if the owner says so; then it reads so. */
  readonly undone?: string;
  /** Which refusals the acted record's OWN rules make: only those are passed. */
  readonly mayPass?: readonly LinkedStepRefusal[];
  readonly refusals: readonly LinkedStepRefusal[];
}

const CHANGED = [
  'linkEmpty',
  'stale',
  'permission',
  'unavailable',
  'tryAgain',
  'refused',
  'sameTwice',
] as const;

export const STEP_CATALOG: Readonly<Record<StepKind, StepCatalogEntry>> = {
  handOver: {
    kind: 'handOver',
    family: 'booking',
    on: 'linked',
    shows: ['record', 'unit', 'hours', 'person'],
    right: 'operationInRecordCompany',
    does: 'handOver',
    already: 'alreadyOut',
    refusals: [
      ...CHANGED,
      'noBooking',
      'notConfirmed',
      'notRecorded',
      'notStarted',
      'ended',
    ],
  },
  return: {
    kind: 'return',
    family: 'booking',
    on: 'linked',
    shows: ['record', 'unit', 'person'],
    right: 'operationInRecordCompany',
    does: 'return',
    already: 'alreadyReturned',
    refusals: [...CHANGED, 'noBooking', 'notOut'],
  },
  move: {
    kind: 'move',
    family: 'move',
    on: 'linked',
    shows: ['record', 'state'],
    right: 'operationInRecordCompany',
    does: 'move',
    already: 'alreadyMoved',
    undone: 'notMoved',
    mayPass: ['wrongState', 'rule', 'needsApproval'],
    refusals: [...CHANGED, 'wrongState', 'rule', 'needsApproval'],
  },
};

/** The family of a stored or compiled step; absent means a booking step. */
export function stepFamily(step: {
  readonly operationKind?: 'move' | undefined;
}): StepFamily {
  return step.operationKind ?? 'booking';
}

/** The entry whose promise a reviewed step carries, or null. */
export function entryOfOutcome(outcome: string): StepCatalogEntry | null {
  return (
    Object.values(STEP_CATALOG).find(
      (entry) =>
        entry.does === outcome ||
        entry.already === outcome ||
        entry.undone === outcome,
    ) ?? null
  );
}

/** Whether a reviewed outcome writes, or records what was done before. */
export const outcomeActs = (outcome: string): boolean =>
  entryOfOutcome(outcome)?.does === outcome;
