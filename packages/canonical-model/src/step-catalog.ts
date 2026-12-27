/**
 * STEPS-1 (`docs/design-notes/BLOCK-GAPS.md`, cause 2): the one catalogue of
 * what an action may also do. Each entry states once what every reader needs:
 * the record it acts on, what the person is shown before the yes, whose right
 * it takes and why it may refuse. The compiler, the runner, the forms, the
 * assistant and the approver's words read it; none of them keeps a list of its
 * own. What a step writes is `capabilityInserts` of its operation: the one
 * place for that, so it is not said a second time here.
 *
 * Admission rule: an entry moves a record, sets a field, makes a DRAFT, or
 * (STEPS-2) posts through the call of its own button what an earlier step of
 * the same list made: the slip is taken, the invoice issued. LOST-UNIT-1B: or
 * it takes back whole what an earlier press of this record posted and did, by
 * the buttons that undo each. As a step of another action nothing here pays,
 * refunds, banks or sends anything to a customer.
 *
 * TICK-ACT-1: an entry `on: 'rows'` may pay. It is started by a person's own yes
 * to ticked rows and by nothing else: no step of an action, no company rule, no
 * automation and no import can name it (`linkableAction` never answers it, and it
 * is never `proposable`; `step-catalog.test.ts`).
 */
import type { LinkedStepRefusal } from './linked-step.js';

/**
 * How an entry runs: through the booking writer, as the record's own move, or
 * (STEPS-1 c) as the engine action a button of the record starts, through that
 * action's own door.
 */
export type StepFamily = 'booking' | 'move' | 'action';
export type StepKind =
  'handOver' | 'return' | 'move' | StepActionKind | 'settle';
/** The engine actions that make a draft, or run the person's own clock. */
export type StepActionKind =
  | 'setField'
  | 'makeSlip'
  | 'makeRecord'
  | 'billLines'
  | 'clockIn'
  | 'clockOut'
  | 'billTime'
  | 'endLost'
  | 'collect'
  | 'moveBooked'
  | 'addLine'
  | 'takeBack'
  | StepPostingKind;
/** STEPS-2: the entries that post, each on what an earlier step made. */
export type StepPostingKind = 'takeStock' | 'issueBill';

/** TICK-ACT-1: whether ticked rows are all done or none, or each by itself. */
export type TickTogether = 'all' | 'each';
/** TICK-ACT-1: an entry that can be done on ticked rows of a list. */
export interface TickedRows {
  /** Each row by itself, or one result for each value of a link and currency. */
  readonly by: 'row' | 'link';
  /** What the books allow; the owner of the design chooses among these. */
  readonly together: readonly TickTogether[];
}

export interface StepCatalogEntry {
  readonly kind: StepKind;
  readonly family: StepFamily;
  /**
   * The record it acts on: the one a stored link of the record names, or
   * also the record itself.
   */
  readonly on:
    'linked' | 'own' | 'booked' | 'ownOrLinked' | 'madeByStep' | 'rows';
  /** What is on the page before the yes; without it there is no yes. */
  readonly shows: readonly (
    | 'record'
    | 'state'
    | 'unit'
    | 'hours'
    | 'person'
    | 'draft'
    | 'value'
    | 'figures'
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
  /**
   * STEPS-2 (b), (c): it writes the books or the stock. Its button's own review
   * is what the person reads, and exactly that is posted, or nothing at all.
   */
  readonly posts?: true;
  /** STEPS-1 (d): it may stay undone, if the owner says so; then it reads so. */
  readonly undone?: string;
  /**
   * COMPANY-RULES-1: a company rule may propose it. The closed list is this
   * mark, in platform code only; an entry that posts, or an operation that needs
   * an approval, never has it.
   */
  readonly proposable?: true;
  /** TICK-ACT-1: absent, no list offers it on ticked rows. */
  readonly ticked?: TickedRows;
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
    proposable: true,
    ticked: { by: 'row', together: ['all', 'each'] },
    mayPass: ['wrongState', 'rule', 'needsApproval'],
    refusals: [
      ...CHANGED,
      'wrongState',
      'rule',
      'needsApproval',
      'notAsApproved',
    ],
  },
  // Its button: Edit, for one field and the value the owner chose; never an
  // amount or a quantity (`settableField`).
  setField: {
    ...action('setField', ['record', 'value']),
    takesRevision: true,
    first: true,
    ticked: { by: 'row', together: ['all', 'each'] },
  },
  // Its button: Take. The slip is Ready, never taken: a person confirms it.
  makeSlip: action('makeSlip', ['record', 'draft']),
  // Its button: the one that makes a record from this one.
  makeRecord: {
    ...action('makeRecord', ['record', 'draft']),
    takesRevision: true,
    // Only a button that makes its record once (`companyRuleProblem`).
    proposable: true,
  },
  // Its button: Bill lines. The invoice stays a draft unless the list
  // also issues it (`issueBill`).
  billLines: {
    ...action('billLines', ['record', 'draft']),
    takesRevision: true,
  },
  // LOST-UNIT-1B. Its button: Generate charges, for every period that is due.
  // Like `billLines` it drafts only.
  billTime: {
    ...action('billTime', ['record', 'draft']),
    takesRevision: true,
  },
  // The booking of the record itself ends because the booked one is lost.
  // Before the action itself, which may not leave the record with a booking.
  endLost: {
    ...action('endLost', ['record', 'unit', 'hours']),
    on: 'own',
    takesRevision: true,
    first: true,
  },
  // RENT-STOPS-1. Its button: that what the record booked is collected and on
  // its way back. Where that is recorded already it says so, and goes on.
  collect: {
    ...action('collect', ['record', 'unit', 'person']),
    takesRevision: true,
  },
  // A move of the one the record has booked, by its own button.
  moveBooked: {
    ...action('moveBooked', ['record', 'state']),
    on: 'booked',
    takesRevision: true,
  },
  // Its button: Add line, with what the owner said each column is filled from.
  addLine: { ...action('addLine', ['record', 'draft']), on: 'own' },
  // The buttons that undo what an earlier press did, all of them or none.
  takeBack: { ...action('takeBack', ['record', 'figures']), on: 'own' },
  // Its button: Confirm on the slip.
  takeStock: posting('takeStock'),
  // Its button: Issue on the invoice, with its own separate right.
  issueBill: {
    ...posting('issueBill'),
    // Each is an entry in the books of its own, with a number of its own.
    ticked: { by: 'row', together: ['each'] },
  },
  // The pressing person's own clock, never another person's.
  clockIn: action('clockIn', ['record', 'person']),
  clockOut: action('clockOut', ['record', 'person', 'hours']),
  // TICK-ACT-1. Of ticked rows only, never a step of an action: one document
  // for each party and currency, issued and used on the ticked ones.
  settle: {
    kind: 'settle',
    family: 'action',
    on: 'rows',
    shows: ['record', 'figures'],
    right: 'operationInRecordCompany',
    does: 'run',
    posts: true,
    ticked: { by: 'link', together: ['all'] },
    refusals: [...CHANGED, 'rule'],
  },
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

function posting(kind: StepPostingKind): StepCatalogEntry {
  return {
    ...action(kind, ['record', 'figures']),
    on: 'madeByStep',
    posts: true,
  };
}

/** LOST-UNIT-1B's kinds that act on the very record the step names, as every
 * other action does, and not on what it has booked or on a line of it. */
export const actsOnTarget = (kind: StepActionKind): boolean =>
  kind === 'billTime' || kind === 'collect';

/** Whether an entry posts to the books or the stock. */
export const stepPosts = (
  kind: StepActionKind | null | undefined,
): kind is StepPostingKind => !!kind && STEP_CATALOG[kind].posts === true;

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
