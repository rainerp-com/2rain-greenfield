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

/**
 * How an entry runs: through the booking writer, as the record's own move, or
 * (STEPS-1 c) as the engine action a button of the record starts, through that
 * action's own door.
 */
export type StepFamily = 'booking' | 'move' | 'action';
export type StepKind = 'handOver' | 'return' | 'move' | StepActionKind;
/** The engine actions that make a draft, or run the person's own clock. */
export type StepActionKind =
  'setField' | 'makeSlip' | 'makeRecord' | 'billLines' | 'clockIn' | 'clockOut';

export interface StepCatalogEntry {
  readonly kind: StepKind;
  readonly family: StepFamily;
  /**
   * The record it acts on: the one a stored link of the record names, or
   * also the record itself.
   */
  readonly on: 'linked' | 'ownOrLinked';
  /** What is on the page before the yes; without it there is no yes. */
  readonly shows: readonly (
    'record' | 'state' | 'unit' | 'hours' | 'person' | 'draft' | 'value'
  )[];
  /**
   * The right it takes: the step operation's own permission, held by the
   * person who presses, in the acted record's own company, at the locked
   * policy epoch. Never the action's right, never the release's.
   */
  readonly right: 'operationInRecordCompany';
  /** The outcomes a review may promise and a confirmation then keeps. */
  readonly does: string;
  readonly already?: string;
  /**
   * The action takes the revision of the record it drafts from: as the steps
   * before it left that record.
   */
  readonly takesRevision?: true;
  /**
   * STEPS-2 (a): it runs before the action itself, and so before every move: a
   * record can often be edited only in the stage the action leaves.
   */
  readonly first?: true;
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
  'sameRecord',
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
  // Its button: Edit, for one field and the value the owner chose; never an
  // amount or a quantity (`settableField`).
  setField: {
    ...action('setField', ['record', 'value']),
    takesRevision: true,
    first: true,
  },
  // Its button: Take. The slip is Ready, never taken: a person confirms it.
  makeSlip: action('makeSlip', ['record', 'draft']),
  // Its button: the one that makes a record from this one.
  makeRecord: {
    ...action('makeRecord', ['record', 'draft']),
    takesRevision: true,
  },
  // Its button: Bill lines. The invoice stays a draft; Issue is never a step.
  billLines: {
    ...action('billLines', ['record', 'draft']),
    takesRevision: true,
  },
  // The pressing person's own clock, never another person's.
  clockIn: action('clockIn', ['record', 'person']),
  clockOut: action('clockOut', ['record', 'person', 'hours']),
};

function action(
  kind: StepActionKind,
  shows: StepCatalogEntry['shows'],
): StepCatalogEntry {
  return {
    kind,
    family: 'action',
    on: 'ownOrLinked',
    shows,
    right: 'operationInRecordCompany',
    does: 'run',
    refusals: [...CHANGED, 'rule'],
  };
}

/** The family of a stored or compiled step; absent means a booking step. */
export function stepFamily(step: {
  readonly operationKind?: 'move' | 'action' | undefined;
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
