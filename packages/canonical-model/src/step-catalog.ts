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
 * the buttons that undo each. Nothing here pays, refunds, banks or sends
 * anything to a customer.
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

export interface StepCatalogEntry {
  readonly kind: StepKind;
  readonly family: StepFamily;
  /**
   * The record it acts on: the one a stored link of the record names, or
   * also the record itself.
   */
  readonly on: 'linked' | 'own' | 'booked' | 'ownOrLinked' | 'madeByStep';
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
  issueBill: posting('issueBill'),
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

/**
 * BUTTON-ACTS-1: the actions of engines a company may put behind a button of
 * its own. An entry says once what every reader needs; the button in Customize,
 * the button beside a line or a time entry, a list, the form, the review, the
 * approver's words and the assistant read it, and none of them names an engine.
 * An engine is found by the entry's kind and nothing else
 * (`engine-actions.ts` of the provider package).
 */
export const ENGINE_ACTION_KINDS = [
  'moveLine',
  'correctTime',
  'removeTime',
  'giveNumbers',
] as const;
export type EngineActionKind = (typeof ENGINE_ACTION_KINDS)[number];
/** What a press acts on: the record of the page, a saved line, one time entry
 * of the record, or all records of a list. */
export type EngineActionPlace = 'record' | 'line' | 'timeEntry' | 'list';

export interface EngineActionAsk {
  readonly id: string;
  /** Our words; a company may put its own on the button. */
  readonly label: string;
  /** One of what the engine offers, a minute of the wall clock, or words. */
  readonly type: 'choice' | 'minute' | 'text';
  readonly required: boolean;
  /** `now`: it starts with what the thing has. */
  readonly starts: 'now' | 'empty';
  readonly maximumLength?: number;
}

/** One record type an entry is there for, and the operation whose right it
 * takes: always asked again at the press, whoever put the button there. */
export interface EngineActionOffer {
  readonly entityId: string;
  readonly operationId: string;
}

export interface EngineActionEntry {
  readonly kind: EngineActionKind;
  /** Raised when what a button was agreed to changes its meaning. */
  readonly version: number;
  readonly on: EngineActionPlace;
  readonly label: string;
  /** What it does, for whoever approves the button. */
  readonly does: string;
  readonly asks: readonly EngineActionAsk[];
  readonly offered: (definition: unknown) => readonly EngineActionOffer[];
  /** What stands on the page before the yes. */
  readonly reads: readonly string[];
  /** Every refusal in words; an engine may say one of them more exactly. */
  readonly refusals: Readonly<Record<string, string>>;
  /** What a second press does. */
  readonly again: string;
  /** How it is undone. */
  readonly undo: string;
  /** One yes may go on in several parts, each in a transaction of its own. */
  readonly inParts?: true;
  /** Why no other action can run it as one of its steps. */
  readonly notAStep: string;
}

type Row = Readonly<Record<string, unknown>>;
const rowsOf = (value: unknown, key: string): readonly Row[] => {
  const found = (value as Row | null | undefined)?.[key];
  return Array.isArray(found) ? (found as readonly Row[]) : [];
};
const refOf = (value: unknown): string =>
  String((value as Row | undefined)?.targetId);
const liveOperations = (definition: unknown) =>
  rowsOf(definition, 'operations').filter(
    ({ lifecycle }) => lifecycle !== 'retired',
  );
const timeOffers = (definition: unknown): readonly EngineActionOffer[] =>
  liveOperations(definition).flatMap(({ operationId, timeClock }) => {
    const clock = timeClock as Row | undefined;
    return clock?.operation === 'correct'
      ? [
          {
            entityId: String(clock.entityId),
            operationId: String(operationId),
          },
        ]
      : [];
  });

/** What every entry may answer. */
const COMMON = {
  notAllowed: 'You do not have the right to do this here.',
  notFound: 'That is not here, or you cannot open it.',
  changed: 'Something changed since you looked. Nothing was done.',
} as const;
const REASON: EngineActionAsk = {
  id: 'reason',
  label: 'Reason',
  type: 'text',
  required: true,
  starts: 'empty',
  maximumLength: 200,
};

export const ENGINE_ACTIONS: Readonly<
  Record<EngineActionKind, EngineActionEntry>
> = {
  moveLine: {
    kind: 'moveLine',
    version: 1,
    on: 'line',
    label: 'Move a line',
    does: 'It puts a saved line on another record its parts are for, of the same record both belong to, and its cost goes along from that day.',
    asks: [
      {
        id: 'to',
        label: 'To',
        type: 'choice',
        required: true,
        starts: 'empty',
      },
    ],
    offered: (definition) =>
      liveOperations(definition).flatMap(({ lineStock }) => {
        const host = (lineStock as Row | undefined)?.host as Row | undefined;
        const setBy = (host?.costFor as Row | undefined)?.setBy;
        return host && typeof setBy === 'string'
          ? [{ entityId: String(host.lineEntity), operationId: setBy }]
          : [];
      }),
    reads: [
      'from which record to which one the line goes',
      'the day it counts from',
      'the cost that goes along, where the person may see it',
    ],
    refusals: {
      ...COMMON,
      unavailable: 'Lines of this kind cannot be moved to another record.',
      notFound: 'That line does not exist, or you cannot open its record.',
      notAllowed: 'You need the right to edit this line to move it.',
      archived: 'This line was removed, so it cannot be moved.',
      otherRecord:
        'That one does not belong to the same record, or you cannot open it. Nothing was changed.',
      already: 'The line stands there already. Nothing was changed.',
      state:
        'This line cannot be changed at the stage its record is in. Nothing was changed.',
      changed: 'Something changed since you looked. Nothing was moved.',
    },
    again: 'A second press finds the line there already and changes nothing.',
    undo: 'Move the line back: it counts there again from that day.',
    notAStep: 'a person chooses for each line where it goes',
  },
  correctTime: {
    kind: 'correctTime',
    version: 1,
    on: 'timeEntry',
    label: 'Correct time',
    does: 'It changes when one time entry began and ended, with a reason. The hours and the labour cost of the record follow at once.',
    asks: [
      {
        id: 'startedAt',
        label: 'From',
        type: 'minute',
        required: true,
        starts: 'now',
      },
      {
        id: 'endedAt',
        label: 'To',
        type: 'minute',
        required: true,
        starts: 'now',
      },
      REASON,
    ],
    offered: timeOffers,
    reads: [
      'whose time it is',
      'the times as recorded and what they become',
      'what follows for hours, cost and invoices',
    ],
    refusals: {
      ...COMMON,
      notFound: 'This time is not here for you to correct.',
      notAllowed: 'This time is not here for you to correct.',
      changed: 'This entry was changed. Check it and try again.',
      refused: 'Time could not be recorded. Try again.',
    },
    again:
      'A second press finds the entry changed already and changes nothing.',
    undo: 'Correct it again. Every version of the entry stays readable.',
    notAStep: 'only a person named for it does it, with a reason of their own',
  },
  removeTime: {
    kind: 'removeTime',
    version: 1,
    on: 'timeEntry',
    label: 'Remove time',
    does: 'It takes one time entry out of the hours and the labour cost of the record, with a reason. The entry stays readable.',
    asks: [REASON],
    offered: timeOffers,
    reads: [
      'whose time it is',
      'the times as recorded',
      'what follows for hours, cost and invoices',
    ],
    refusals: {
      ...COMMON,
      notFound: 'This time is not here for you to correct.',
      notAllowed: 'This time is not here for you to correct.',
      changed: 'This entry was changed. Check it and try again.',
      running:
        'This clock is still running. Correct its times first, or let its person clock out.',
      refused: 'Time could not be recorded. Try again.',
    },
    again: 'A second press finds the entry removed and changes nothing.',
    undo: 'Add the time again. The removed entry stays readable.',
    notAStep: 'only a person named for it does it, with a reason of their own',
  },
  giveNumbers: {
    kind: 'giveNumbers',
    version: 1,
    on: 'list',
    label: 'Give numbers',
    does: 'It gives the records without a number the next ones, the oldest record first. Nothing else on them changes.',
    asks: [],
    inParts: true,
    offered: (definition) =>
      rowsOf(definition, 'fields').flatMap((field) => {
        if (
          field.lifecycle === 'retired' ||
          (field.numbering as Row | undefined)?.earlier !== 'inOrder'
        )
          return [];
        const entityId = refOf(field.entity);
        return liveOperations(definition)
          .filter(({ effect }) => {
            const does = effect as Row | undefined;
            return (
              does?.kind === 'updateRecordEffect' &&
              refOf(does.entity) === entityId
            );
          })
          .slice(0, 1)
          .map(({ operationId }) => ({
            entityId,
            operationId: String(operationId),
          }));
      }),
    reads: [
      'how many records have no number',
      'which numbers they get, where the person may see them',
    ],
    refusals: {
      ...COMMON,
      unavailable: 'Records of this kind are not numbered.',
      notAllowed:
        'You may not see and edit all of these records, so you cannot give them numbers. Ask somebody who may.',
      changed:
        'Something changed since you looked, so nothing more was given. Read what comes now, and press again if you want it.',
    },
    again: 'A record that has a number is never asked again.',
    undo: 'A number that was given stays: it is never given to another record.',
    notAStep: 'it goes over all records of the list, a part at a time',
  },
};

/** The entries there for a record type in a design, one row for each. */
export const engineActionsFor = (
  definition: unknown,
  entityId: string,
): readonly {
  readonly entry: EngineActionEntry;
  readonly offer: EngineActionOffer;
}[] =>
  ENGINE_ACTION_KINDS.flatMap((kind) => {
    const entry = ENGINE_ACTIONS[kind];
    const offer = entry
      .offered(definition)
      .find((one) => one.entityId === entityId);
    return offer ? [{ entry, offer }] : [];
  });
