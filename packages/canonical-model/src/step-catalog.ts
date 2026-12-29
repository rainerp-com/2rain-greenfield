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
 * the buttons that undo each.
 *
 * BUTTON-ACTS-1: or it is the act of an engine that a company puts behind a
 * button of its own. `button` says all a page, a list, the ticked rows and the
 * assistant need of it; the engine half is found by the entry's kind and
 * nothing else (`step-engines.ts` of the provider package). An entry that pays,
 * posts or sends says so in `onlyByYes`: it runs under a person's yes that
 * showed its figures, be it the yes of its button, of a reviewed list of steps
 * or of an import; never by a company rule, and never with nobody there.
 */
import { EMAIL_ADDRESS_MAXIMUM } from './document-email.js';
import {
  EMAIL_SUBJECT_MAXIMUM,
  EMAIL_WORDS_MAXIMUM,
} from './document-email-schema.js';
import type { LinkedStepRefusal } from './linked-step.js';
import { JOURNAL_INQUIRY_BINDING } from './ledger-report.js';
import { stockDocumentOf } from './stock-document.js';
import { preparedPresses } from './rate-plans-of.js';
import { recordGetOf } from './record-fact.js';
import { isCompanyEntity } from './role-choices.js';
import { needTypes } from './buying-needs-types.js';
import { REMINDER_PARTS, reminderTypes } from './reminder-emails.js';
import {
  flowTypes,
  WORKFLOW_OPEN_SOURCE,
  WORKFLOW_RUNS_SOURCE,
} from './workflow-sources.js';

/**
 * How an entry runs: through the booking writer, as the record's own move, or
 * (STEPS-1 c) as the engine action a button of the record starts, through that
 * action's own door, or by the engine half registered for its kind.
 */
export type StepFamily = 'booking' | 'move' | 'action';
export type StepKind =
  | 'handOver'
  | 'return'
  | 'move'
  | StepRowKind
  | StepActionKind
  | StepEngineKind;
/** IMPORT-BOOKS-1: an entry that only a row of somebody's list can carry,
 * because a person says something of each record first (a number, an amount). */
export type StepRowKind = 'carryIn';
/** BUTTON-ACTS-1: acts of engines, behind a button of a company's own. */
export type StepEngineKind =
  | 'moveLine'
  | 'correctTime'
  | 'removeTime'
  | 'giveNumbers'
  | 'moveToCompany'
  | 'takeMoveBack'
  | 'makeBillThere'
  | 'nameOwnCompany'
  | 'prepareDue'
  | 'sendReminder'
  | 'orderItems'
  | 'draftNeeds'
  | 'settle'
  | 'ledgerFile'
  | 'addAiLimit'
  | 'liftAiLimit'
  | 'stopBulkJob'
  | 'sayYes'
  | 'sayNo'
  | 'stopRun'
  | 'tryAgain';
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
  /** At most this many rows at a time, where one of them takes long. */
  readonly most?: number;
  /** What an act that puts rows together asks, each with what a row starts with;
   * an act behind a button asks what its button asks. */
  readonly asks?: readonly StepAsk[];
  /** Where such an act is there, for one that no operation of its own tells. */
  readonly offered?: (def: unknown) => readonly StepOffer[];
  /** What a person picks it by, where no button of its own names it. */
  readonly label?: string;
  /** What it really does, whatever words a company gives its button: read by who
   * approves the button and by who presses it. */
  readonly says: string;
}

export interface StepCatalogEntry {
  readonly kind: StepKind;
  /** `engine`: only behind a button of a company's own, never a step. */
  readonly family: StepFamily | 'engine';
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
   * IMPORT-BOOKS-1: it may run on a record that was just made from a row (of a
   * file, of the clipboard), in the transaction that makes it, after a person
   * read every row and said yes to all of them.
   */
  readonly onRow?: StepRow;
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
  /** What a button of a company's own needs of it, or why it stands behind
   * none as itself. */
  readonly button: StepButton | string;
  /** Why no other action, rule or import can run it as a step. */
  readonly notAStep?: string;
  /** It pays, posts or sends: only under a person's yes that showed its
   * figures. Never proposed by a company rule, never unattended. */
  readonly onlyByYes?: 'pays' | 'posts' | 'sends';
  /** What else it does that a person has to know before the yes. */
  readonly also?: readonly StepEffect[];
  /**
   * CODE-FLOW-1: a company's own workflow may PREPARE a press of it for a
   * person, who reads the act's own review and does it by their own yes.
   * Absent means never. Only an act that is done whole, in one transaction with
   * the mark that it was done, has it.
   */
  readonly workflowMayPrepare?: true;
}

const EFFECTS = {
  pays: 'It pays money.',
  posts: 'It posts to the books.',
  sends: 'It sends something out of the company.',
  books: 'It books, or changes what is booked.',
  movesStock: 'It moves stock.',
  givesAccess: 'It gives somebody a right or access.',
} as const;
export type StepEffect = keyof typeof EFFECTS;
/** Whether an act pays, posts, sends, books or moves stock, in the platform's
 * own words: whoever approves a button and whoever presses it read this, however
 * the company worded the button. */
export const stepEffects = ({
  posts,
  onlyByYes,
  also = [],
}: Pick<StepCatalogEntry, 'posts' | 'onlyByYes' | 'also'>): string[] =>
  [
    ...new Set<StepEffect>([
      ...(onlyByYes ? [onlyByYes] : []),
      ...(posts ? (['posts'] as const) : []),
      ...also,
    ]),
  ].map((one) => EFFECTS[one]);

/** What a row brings for it. Which operation of a record type it is, and what
 * undoes it there, the engine says in `row-step.ts`. */
export interface StepRow {
  readonly label: string;
  /** What a person says of each record; a column of the list for each. */
  readonly asks: readonly StepAsk[];
}

/**
 * What a press acts on: the record of the page, a saved line, all records of a
 * list, or one row of a source an engine declares (`engine-sources.ts`), by the
 * source's ID. Never the name of an engine.
 */
export type StepOn = 'record' | 'line' | 'list' | { readonly row: string };

export type StepAskType =
  /** One of what the engine offers. */
  | 'choice'
  /** A record, looked for by its name. */
  | 'record'
  /** A company this person works in. */
  | 'company'
  /** An exact decimal above nothing. */
  | 'quantity'
  | 'amount'
  /** `YYYY-MM-DD`. */
  | 'day'
  /** A minute of the wall clock, `YYYY-MM-DDTHH:MM`. */
  | 'minute'
  | 'yesNo'
  | 'text';
export interface StepAsk {
  readonly id: string;
  /** Our words; a company may put its own on the button. */
  readonly label: string;
  readonly type: StepAskType;
  readonly required: boolean;
  /** `now`: it starts with what the thing has. */
  readonly starts: 'now' | 'empty';
  readonly maximumLength?: number;
  /** What it offers depends on the answer to this one, asked before it. */
  readonly after?: string;
}
/** A group of asks that repeats: the lines of a transfer. */
export interface StepAskLines {
  readonly id: string;
  readonly label: string;
  readonly type: 'lines';
  /** More is a refusal in words, never a cut. */
  readonly most: number;
  readonly asks: readonly StepAsk[];
}

/** Where an entry is there: a record type, or a source whose rows are of none;
 * and the operations it rests on. Their rights are asked again at every press,
 * whoever put the button there. An act that only reads names the query whose
 * right it takes, and its engine asks that right itself (`readsOnly`). */
export type StepOffer = {
  readonly operationIds: readonly string[];
} & (
  | { readonly entityId: string; readonly sourceId?: undefined }
  | { readonly sourceId: string; readonly entityId?: undefined }
);

type Row = Readonly<Record<string, unknown>>;
/** A design as its one walk found it: whoever offers by the whole design looks
 * things up here and walks nothing again. */
export interface DesignIndex {
  /** Live operations of a type with an effect (`createRecordEffect`, ...). */
  readonly operationsOf: (entityId: string, effect: string) => readonly Row[];
  readonly fieldsOf: (entityId: string) => readonly Row[];
  /** A live operation by its ID. */
  readonly operation: (operationId: string) => Row | undefined;
  /** Another part of the design by its name (`ownCompanyBills`); empty where
   * there is none. */
  readonly part: (name: string) => readonly Row[];
}
export interface StepButton {
  /** Raised when what a button was agreed to changes its meaning. */
  readonly version: number;
  readonly on: StepOn;
  readonly label: string;
  /** What it does, for whoever approves the button. */
  readonly does: string;
  readonly asks: readonly (StepAsk | StepAskLines)[];
  /**
   * Which record types have it, told by one operation or one field of the
   * design at a time: `buttonOffers` walks a design once for all entries.
   */
  readonly offered: {
    readonly byOperation?: (operation: Row) => StepOffer | null;
    readonly byField?: (
      field: Row,
      /** The operation that edits records of a type. */
      editOf: (entityId: string) => string | undefined,
    ) => StepOffer | null;
    /** For an act on several types, on a source, or one that rests on a part of
     * the design. */
    readonly byDesign?: (index: DesignIndex) => readonly StepOffer[];
  };
  /**
   * CODE-FLOW-1: a row of its source names another act, whose right it takes.
   * The button then rests on no operation of its own, and its engine asks for
   * every row, at every look and press.
   */
  readonly rightsByRow?: true;
  /** The company whose rights are asked is the answer to this ask. Until it is
   * answered, the button shows to who holds them in any company of theirs. */
  readonly company?: { readonly ask: string };
  /**
   * The keys its writes leave receipts under: `form`, the key of the form as it
   * is; `derived`, keys made from it, and then its engine says itself what a
   * form did (`did`). A lost answer never does a thing twice.
   */
  readonly keys: 'form' | 'derived';
  /** What stands on the page before the yes. */
  readonly reads: readonly string[];
  /** Every refusal in words; an engine may say one of them more exactly. */
  readonly refusals: Readonly<Record<string, string>>;
  /** What a second press does. */
  readonly again: string;
  /** How it is undone: another entry, or words. */
  readonly undo: string | { readonly entry: StepKind };
  /**
   * `underLocks`: everything read is compared again once the engine holds its
   * locks. Else which part of it is compared before the run only.
   */
  readonly compared: 'underLocks' | { readonly before: string };
  /** One yes may go on in several parts, each in a transaction of its own. */
  readonly inParts?: true;
  /** It can stand on the page of any record type. A company puts it where it
   * wants it; no page is short of it, so Customize does not propose it. */
  readonly anywhere?: true;
  /** It writes nothing: it rests on a query, whose right its engine asks at the
   * offer, at the review and at the yes. */
  readonly readsOnly?: true;
  /** No operation carries its right: an owner of the business alone has it, by
   * their own hand. It rests on a query of the page it stands on; who presses is
   * asked of the database by its engine, at the offer, the review and the yes.
   * No list of steps, ticked row, import, company rule, tool of the AI or
   * company's own code has a way to it. */
  readonly ownerOnly?: true;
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

/** Why an entry of before stands behind no button as itself. */
const AS_TASK =
  'The record has an action of its own for it: put that action on a button.';
const IN_A_LIST =
  'It works on what an earlier step of the same action made, so it is only a step.';

/** What every entry behind a button may answer. */
export const BUTTON_REFUSALS = {
  notAllowed: 'You do not have the right to do this here.',
  notFound: 'That is not here, or you cannot open it.',
  changed: 'Something changed since you looked. Nothing was done.',
  unavailable: 'This cannot be done here.',
} as const;
const REASON: StepAsk = {
  id: 'reason',
  label: 'Reason',
  type: 'text',
  required: true,
  starts: 'empty',
  maximumLength: 200,
};
const ORDER_SUPPLIER: StepAsk = {
  id: 'supplier',
  label: 'Supplier',
  type: 'choice',
  required: false,
  starts: 'now',
};
const ORDER_QUANTITY: StepAsk = {
  id: 'quantity',
  label: 'Quantity',
  type: 'quantity',
  required: true,
  starts: 'now',
};
const ORDER_ASKS: readonly StepAsk[] = [
  {
    id: 'price',
    label: 'Price of one',
    type: 'amount',
    required: false,
    starts: 'now',
  },
  {
    id: 'currency',
    label: 'Currency',
    type: 'text',
    required: false,
    starts: 'now',
    maximumLength: 3,
  },
  {
    id: 'place',
    label: 'Deliver to',
    type: 'choice',
    required: false,
    starts: 'now',
  },
  {
    id: 'expected',
    label: 'Expected on (empty: by the lead time of the items)',
    type: 'day',
    required: false,
    starts: 'empty',
  },
];
/** TIME-CLOCK: the source whose rows are clocked time, one entry a row. */
export const TIME_ENTRIES_SOURCE = 'northstar.time:source.entries';

/** AI-BASE-1: the source whose rows are the limits a company set on its AI. */
export const AI_LIMITS_SOURCE = 'northstar.ailimits:source.holding';
/** BULK-1: the source whose rows are the changes to many records that run in a
 * company. */
export const BULK_JOBS_SOURCE = 'northstar.bulkjobs:source.running';
/** On the page of a company, for whoever may read that company. */
const onCompany = ({ part, operationsOf }: DesignIndex): StepOffer[] =>
  part('entities')
    .filter(({ lifecycle }) => lifecycle !== 'retired')
    .map(({ entityId }) => String(entityId))
    .filter(isCompanyEntity)
    .flatMap((entityId) => {
      const read = recordGetOf(
        {
          operations: operationsOf(entityId, 'createRecordEffect'),
          queries: part('queries'),
        },
        entityId,
      );
      return read ? [{ entityId, operationIds: [String(read.queryId)] }] : [];
    });
const BY_AN_OWNER =
  'an owner of the business does it by hand, on the page of the company';
const NOT_BY_YOU =
  'Only an owner of the business adds and lifts the limits of the AI. Nothing was changed.';

const correctsTime = (operation: Row): StepOffer | null => {
  const clock = operation.timeClock as Row | undefined;
  return clock?.operation === 'correct'
    ? {
        entityId: String(clock.entityId),
        operationIds: [String(operation.operationId)],
      }
    : null;
};
const TIME_REFUSALS = {
  ...BUTTON_REFUSALS,
  notFound: 'This time is not here for you to correct.',
  notAllowed: 'This time is not here for you to correct.',
  changed: 'This entry was changed. Check it and try again.',
  refused: 'Time could not be recorded. Try again.',
} as const;
const TIME_COMPARED = {
  before:
    'The entry itself is compared again under the lock. The stage and the approval of its record, which only the sentences speak of, are compared before that.',
} as const;
/** INTERCO-STOCK-1: a move between own companies is made and posted as two
 * ordinary stock documents, so it rests on the actions of one. */
const makesMoves = ({ part, operation }: DesignIndex) => {
  const found = stockDocumentOf(
    part('entities').map(({ entityId }) => String(entityId).split(':')[0]!),
    operation,
  );
  return (
    found && {
      documentType: found.entityId,
      operationIds: [
        found.create,
        found.createLine,
        String(found.post.operationId),
      ],
    }
  );
};
const MOVE_REFUSALS = {
  ...BUTTON_REFUSALS,
  notAllowed:
    'Goods cannot be moved between these companies here. You need the right to post stock and the right to book between companies in both of them.',
  notFound: 'This move does not exist, or you cannot open it.',
  changed:
    'Something changed since you read this. Read it again before you say yes. This press moved nothing in either company.',
  refused:
    'These goods cannot be moved like this. This press moved nothing in either company.',
} as const;
/** INTERCO-BILL-1: each pair of the part `ownCompanyBills`, with the actions
 * that make such a bill and the record types both papers are with. */
const billsThere = ({ part, operationsOf }: DesignIndex) => {
  const relations = new Map(
    part('relations').map((one) => [String(one.relationId), one]),
  );
  const items = new Map(
    part('openItems').map((one) => [String(one.entityId), one]),
  );
  const end = (relationId: unknown, side: 'sourceEntity' | 'targetEntity') =>
    (relations.get(String(relationId))?.[side] as Row | undefined)?.targetId;
  const idOf = (entityId: unknown, effect: string) =>
    operationsOf(String(entityId), effect).map(({ operationId }) =>
      String(operationId),
    )[0];
  return part('ownCompanyBills').flatMap((one) => {
    const [invoice, bill] = [
      items.get(String(one.invoiceEntityId)),
      items.get(String(one.billEntityId)),
    ];
    const line = end(
      (bill?.lines as Row | undefined)?.relationId,
      'sourceEntity',
    );
    const made = [bill?.entityId, line].map((of) =>
      idOf(of, 'createRecordEffect'),
    );
    return invoice && made.every((id) => id !== undefined)
      ? [
          {
            invoice: String(one.invoiceEntityId),
            operationIds: made as string[],
            parties: [invoice, bill!].map((item) => {
              const party = String(
                end(item.counterpartyRelationId, 'targetEntity'),
              );
              return { party, edit: idOf(party, 'updateRecordEffect') };
            }),
          },
        ]
      : [];
  });
};
const NO_BILL_THERE =
  'This cannot become a bill in another company here, or you may not open it or make bills there. Nothing was made.';
const NOT_NAMED_HERE =
  'You cannot say here which record is which company. You need the right to set up the books of that company, and to read the books of the other one. Nothing was changed.';
/** One sentence for a missing right, another company and no such company. */
const NO_LEDGER_HERE =
  'You cannot take this ledger along. You need the right to the reports of the books in that company. No file was made.';
const BY_NAME =
  'only a person named for it does it, with a reason of their own';

const ONLY_A_PERSON =
  'a workflow asks a person, and only that person answers, one row at a time';
/** On the pages of the types a row can stand for, and on a list of the rows
 * themselves; the right is of what each row names. */
const answersWorkflows =
  (sourceId: string, of: 'acted' | 'started') =>
  ({ part }: DesignIndex): readonly StepOffer[] => {
    const workflows = part('workflows');
    if (!workflows.length) return [];
    const types = flowTypes({
      workflows,
      operations: part('operations'),
      queries: part('queries'),
    })[of];
    return types.length
      ? [
          { sourceId, operationIds: [] },
          ...types.map((entityId) => ({ entityId, operationIds: [] })),
        ]
      : [];
  };
const WORKFLOW_REFUSALS = {
  ...BUTTON_REFUSALS,
  notFound: 'This is not here for you to answer.',
  notAllowed: 'This is not here for you to answer.',
  withheld:
    'It rests on something that is not shown to you, so you cannot answer it. Ask somebody who may see all of it.',
  gone: 'A record it rests on is archived or gone. Nothing was done.',
  refused: 'The act cannot be done now. Nothing was done.',
  closed: 'Answering a workflow is not open in this company yet.',
} as const;

export const STEP_CATALOG: Readonly<Record<StepKind, StepCatalogEntry>> = {
  handOver: {
    kind: 'handOver',
    family: 'booking',
    also: ['books'],
    on: 'linked',
    shows: ['record', 'unit', 'hours', 'person'],
    right: 'operationInRecordCompany',
    button: AS_TASK,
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
    also: ['books'],
    on: 'linked',
    shows: ['record', 'unit', 'person'],
    right: 'operationInRecordCompany',
    button: AS_TASK,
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
    button: AS_TASK,
    does: 'move',
    already: 'alreadyMoved',
    undone: 'notMoved',
    onRow: { label: 'Move it', asks: [] },
    proposable: true,
    ticked: {
      by: 'row',
      together: ['all', 'each'],
      says: 'Each ticked row takes this step, as by the button on its own page.',
    },
    workflowMayPrepare: true,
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
    ticked: {
      by: 'row',
      together: ['all', 'each'],
      says: 'It writes what you type into each ticked row.',
    },
    workflowMayPrepare: true,
  },
  // Its button: Take. The slip is Ready, never taken: a person confirms it.
  makeSlip: action('makeSlip', ['record', 'draft']),
  // Its button: the one that makes a record from this one.
  makeRecord: {
    ...action('makeRecord', ['record', 'draft']),
    takesRevision: true,
    // Only a button that makes its record once (`companyRuleProblem`), and so
    // for a workflow (`proposalProblem`).
    proposable: true,
    workflowMayPrepare: true,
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
    also: ['books'],
    on: 'own',
    takesRevision: true,
    first: true,
  },
  // RENT-STOPS-1. Its button: that what the record booked is collected and on
  // its way back. Where that is recorded already it says so, and goes on.
  collect: {
    ...action('collect', ['record', 'unit', 'person']),
    also: ['books'],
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
  takeBack: {
    ...action('takeBack', ['record', 'figures']),
    on: 'own',
    also: ['posts', 'books', 'movesStock'],
  },
  // Its button: Confirm on the slip.
  takeStock: { ...posting('takeStock'), also: ['movesStock'] },
  // Its button: Issue on the invoice, with its own separate right.
  issueBill: {
    ...posting('issueBill'),
    onRow: { label: 'Issue it', asks: [] },
    // Each is an entry in the books of its own, with a number of its own.
    ticked: {
      by: 'row',
      together: ['each'],
      says: 'Each row is issued into the books and gets its number. Nothing is sent.',
    },
  },
  // Its button is a page of rows: a document that was open when the books
  // start comes in with its old number and what is left of it.
  carryIn: {
    ...posting('carryIn'),
    family: 'engine',
    on: 'own',
    onlyByYes: 'posts',
    notAStep: 'a person says the number and the amount left of each record',
    button:
      'A person says the number and the amount left of each: it comes with a row of a list.',
    onRow: {
      label: 'Bring in as open when the books start',
      asks: [
        {
          id: 'number',
          label: 'Number',
          type: 'text',
          required: true,
          starts: 'empty',
          maximumLength: 120,
        },
        {
          id: 'outstanding',
          label: 'Amount left',
          type: 'amount',
          required: true,
          starts: 'empty',
        },
      ],
    },
  },
  // The pressing person's own clock, never another person's.
  clockIn: action('clockIn', ['record', 'person']),
  clockOut: action('clockOut', ['record', 'person', 'hours']),
  // TICK-ACT-1. Of ticked rows only: one document for each party and currency,
  // issued and used on the ticked ones.
  settle: {
    kind: 'settle',
    family: 'engine',
    on: 'own',
    shows: ['record', 'figures'],
    right: 'operationInRecordCompany',
    does: 'engine',
    posts: true,
    onlyByYes: 'pays',
    notAStep: 'it pays: a person reads which ones, and says yes to the sums',
    button:
      'It puts several records together: put it over the ticked rows of a list.',
    ticked: {
      by: 'link',
      together: ['all'],
      says: 'One document for each party and currency is made, issued into the books and used on the ticked rows. No money is moved at a bank, and nothing is sent.',
    },
    refusals: [...CHANGED, 'rule'],
  },
  // TICK-ACT-1: BUY-FROM-LIST-1 and MADE-PLAN-1 over ticked items.
  orderItems: drafting(
    'orderItems',
    'Order the ticked items',
    [ORDER_SUPPLIER, ORDER_QUANTITY, ...ORDER_ASKS],
    'One draft order is made for each supplier and currency, with a line for each item. They stay drafts: nothing is sent, received or posted.',
    (def) => {
      const types = needTypes(def);
      return types
        ? [{ entityId: types.itemEntityId, operationIds: types.orderCreates }]
        : [];
    },
  ),
  draftNeeds: drafting(
    'draftNeeds',
    'Draft what the ticked items need: to make, and to buy',
    [
      ORDER_QUANTITY,
      ORDER_SUPPLIER,
      ...ORDER_ASKS,
      {
        id: 'madeAt',
        label: 'Make at',
        type: 'choice',
        required: false,
        starts: 'now',
      },
    ],
    'A draft is made for each item that is made here, with its parts, and one draft order for each supplier and currency for what is bought. They stay drafts: nothing is started, sent, received or posted.',
    (def) => {
      const types = needTypes(def);
      return types?.plan
        ? [
            {
              entityId: types.itemEntityId,
              operationIds: [...types.workCreates, ...types.orderCreates],
            },
          ]
        : [];
    },
  ),
  moveLine: engine('moveLine', ['record', 'value', 'figures'], {
    notAStep: 'a person chooses for each line where it goes',
    button: {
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
      offered: {
        byOperation: ({ lineStock }) => {
          const host = (lineStock as Row | undefined)?.host as Row | undefined;
          const setBy = (host?.costFor as Row | undefined)?.setBy;
          return host && typeof setBy === 'string'
            ? { entityId: String(host.lineEntity), operationIds: [setBy] }
            : null;
        },
      },
      reads: [
        'from which record to which one the line goes',
        'the day it counts from',
        'the cost that goes along, where the person may see it',
      ],
      refusals: {
        ...BUTTON_REFUSALS,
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
      undo: { entry: 'moveLine' },
      compared: 'underLocks',
      keys: 'form',
    },
  }),
  correctTime: engine('correctTime', ['record', 'person', 'hours'], {
    notAStep: BY_NAME,
    button: {
      version: 1,
      on: { row: TIME_ENTRIES_SOURCE },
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
      offered: { byOperation: correctsTime },
      reads: [
        'whose time it is',
        'the times as recorded and what they become',
        'what follows for hours, cost and invoices',
      ],
      refusals: TIME_REFUSALS,
      again:
        'A second press finds the entry changed already and changes nothing.',
      undo: { entry: 'correctTime' },
      compared: TIME_COMPARED,
      keys: 'form',
    },
  }),
  removeTime: engine('removeTime', ['record', 'person', 'hours'], {
    notAStep: BY_NAME,
    button: {
      version: 1,
      on: { row: TIME_ENTRIES_SOURCE },
      label: 'Remove time',
      does: 'It takes one time entry out of the hours and the labour cost of the record, with a reason. The entry stays readable.',
      asks: [REASON],
      offered: { byOperation: correctsTime },
      reads: [
        'whose time it is',
        'the times as recorded',
        'what follows for hours, cost and invoices',
      ],
      refusals: {
        ...TIME_REFUSALS,
        running:
          'This clock is still running. Correct its times first, or let its person clock out.',
      },
      again: 'A second press finds the entry removed and changes nothing.',
      undo: 'Add the time again. The removed entry stays readable.',
      compared: TIME_COMPARED,
      keys: 'form',
    },
  }),
  // CODE-FLOW-1: the answers to a company's own workflow. None of them is ever
  // a step, a company rule's or a workflow's own: only a person's yes says yes.
  sayYes: engine('sayYes', ['record', 'state', 'draft', 'figures'], {
    notAStep: ONLY_A_PERSON,
    // Whatever the act itself pays, posts or sends, its own review says it.
    onlyByYes: 'posts',
    button: {
      version: 1,
      on: { row: WORKFLOW_OPEN_SOURCE },
      label: 'Say yes',
      does: 'It does what a workflow of yours has prepared: the person reads the act’s own review, with its figures as they are now, and does it by their own press and with their own rights. It is a press, not an approval.',
      asks: [],
      rightsByRow: true,
      offered: { byDesign: answersWorkflows(WORKFLOW_OPEN_SOURCE, 'acted') },
      keys: 'derived',
      reads: [
        'which workflow has prepared it, and what it says',
        'what changed since then, where the person may read it',
        'what the act does, worked out now',
      ],
      refusals: WORKFLOW_REFUSALS,
      again:
        'A second press, also of another person, finds it done and changes nothing.',
      undo: 'It is undone as the act itself is, on its record.',
      compared: 'underLocks',
    },
  }),
  sayNo: engine('sayNo', ['record', 'state'], {
    notAStep: ONLY_A_PERSON,
    onlyByYes: 'posts',
    button: {
      version: 1,
      on: { row: WORKFLOW_OPEN_SOURCE },
      label: 'Say no',
      does: 'It tells the workflow no. Nothing is done, and the workflow goes on with that answer.',
      asks: [
        {
          id: 'reason',
          label: 'Reason',
          type: 'text',
          required: false,
          starts: 'empty',
          maximumLength: 500,
        },
      ],
      rightsByRow: true,
      offered: { byDesign: answersWorkflows(WORKFLOW_OPEN_SOURCE, 'acted') },
      keys: 'derived',
      reads: ['which workflow has prepared it, and what it says'],
      refusals: WORKFLOW_REFUSALS,
      again: 'A second press finds it answered and changes nothing.',
      undo: 'Do the act by hand on its record.',
      compared: 'underLocks',
    },
  }),
  stopRun: engine('stopRun', ['record', 'state'], {
    notAStep: ONLY_A_PERSON,
    onlyByYes: 'posts',
    button: {
      version: 1,
      on: { row: WORKFLOW_RUNS_SOURCE },
      label: 'Stop this run',
      does: 'The run takes no further step, and nothing it still proposes can be answered. What was done stays.',
      asks: [],
      rightsByRow: true,
      offered: { byDesign: answersWorkflows(WORKFLOW_RUNS_SOURCE, 'started') },
      keys: 'derived',
      reads: ['which run it is, what it did and what it waits for'],
      refusals: WORKFLOW_REFUSALS,
      again: 'A second press finds it stopped and changes nothing.',
      undo: 'A stopped run does not go on. What it did is undone on its records.',
      compared: 'underLocks',
    },
  }),
  tryAgain: engine('tryAgain', ['record', 'state'], {
    notAStep: ONLY_A_PERSON,
    onlyByYes: 'posts',
    button: {
      version: 1,
      on: { row: WORKFLOW_RUNS_SOURCE },
      label: 'Let it go on',
      does: 'A run that stopped because the design changed goes on where it stood, once that design is live again. Nothing it did is done a second time.',
      asks: [],
      rightsByRow: true,
      offered: { byDesign: answersWorkflows(WORKFLOW_RUNS_SOURCE, 'started') },
      keys: 'derived',
      reads: ['which run it is, what it did and what it waits for'],
      refusals: WORKFLOW_REFUSALS,
      again: 'A second press finds it going on and changes nothing.',
      undo: { entry: 'stopRun' },
      compared: 'underLocks',
    },
  }),
  giveNumbers: engine('giveNumbers', ['record', 'value'], {
    notAStep: 'it goes over all records of the list, a part at a time',
    button: {
      version: 1,
      on: 'list',
      label: 'Give numbers',
      does: 'It gives the records without a number the next ones, the oldest record first. Nothing else on them changes.',
      asks: [],
      offered: {
        byField: ({ lifecycle, numbering, entity }, editOf) => {
          const entityId = String((entity as Row | undefined)?.targetId);
          const edit = editOf(entityId);
          return lifecycle !== 'retired' &&
            (numbering as Row | undefined)?.earlier === 'inOrder' &&
            edit
            ? { entityId, operationIds: [edit] }
            : null;
        },
      },
      reads: [
        'how many records have no number',
        'which numbers they get, where the person may see them',
      ],
      refusals: {
        ...BUTTON_REFUSALS,
        unavailable: 'Records of this kind are not numbered.',
        notAllowed:
          'You may not see and edit all of these records, so you cannot give them numbers. Ask somebody who may.',
        changed:
          'Something changed since you looked, so nothing more was given. Read what comes now, and press again if you want it.',
      },
      again: 'A record that has a number is never asked again.',
      undo: 'A number that was given stays: it is never given to another record.',
      compared: {
        before:
          'The release and the button are compared. How many wait and the first number are only told: other people’s new records move them, and each record gets the number that is next when its turn comes.',
      },
      inParts: true,
      keys: 'derived',
    },
  }),
  moveToCompany: engine('moveToCompany', ['record', 'figures'], {
    notAStep:
      'a person chooses what goes where, and says yes to what is booked in both companies',
    onlyByYes: 'posts',
    also: ['movesStock'],
    button: {
      version: 1,
      on: 'record',
      label: 'Move to another company',
      does: 'It takes goods out of one of your own companies and puts them into another at what they cost, with one stock document and one journal entry in each: both or neither. It is no sale.',
      asks: [
        {
          id: 'from',
          label: 'From company',
          type: 'company',
          required: true,
          starts: 'now',
        },
        {
          id: 'fromPlace',
          label: 'From place',
          type: 'record',
          required: true,
          starts: 'now',
        },
        {
          id: 'to',
          label: 'To company',
          type: 'company',
          required: true,
          starts: 'empty',
        },
        {
          id: 'toPlace',
          label: 'To place',
          type: 'record',
          required: true,
          starts: 'empty',
        },
        {
          id: 'goods',
          label: 'Goods',
          type: 'lines',
          most: 100,
          asks: [
            {
              id: 'item',
              label: 'Product',
              type: 'record',
              required: true,
              starts: 'now',
            },
            {
              id: 'quantity',
              label: 'Quantity',
              type: 'quantity',
              required: true,
              starts: 'empty',
            },
            {
              id: 'number',
              label: 'Lot or serial number',
              type: 'text',
              required: false,
              starts: 'empty',
              maximumLength: 80,
            },
          ],
        },
      ],
      // From any record a company puts it on: the goods are always chosen.
      anywhere: true,
      offered: {
        byDesign: (index) => {
          const { operationIds } = makesMoves(index) ?? {};
          return operationIds
            ? index
                .part('entities')
                .filter(({ lifecycle }) => lifecycle !== 'retired')
                .map(({ entityId }) => ({
                  entityId: String(entityId),
                  operationIds,
                }))
            : [];
        },
      },
      company: { ask: 'from' },
      reads: [
        'which goods leave one company and come to the other',
        'what they cost and the journal entry in each company, where the person may see costs in both',
        'that a cost that comes later stays with the company the goods left',
      ],
      refusals: MOVE_REFUSALS,
      again: 'A second press says what the first one moved and moves nothing.',
      undo: { entry: 'takeMoveBack' },
      compared: 'underLocks',
      keys: 'derived',
    },
  }),
  takeMoveBack: engine('takeMoveBack', ['record', 'figures'], {
    notAStep: 'a person says yes to what goes back in both companies',
    onlyByYes: 'posts',
    also: ['movesStock'],
    button: {
      version: 1,
      on: 'record',
      label: 'Take this move back',
      does: 'It takes a whole move between two of your own companies back, from either of its stock documents, at exactly what it was booked at: in both companies or in neither.',
      asks: [],
      offered: {
        byDesign: (index) => {
          const found = makesMoves(index);
          return found
            ? [
                {
                  entityId: found.documentType,
                  operationIds: found.operationIds,
                },
              ]
            : [];
        },
      },
      reads: [
        'which goods go back',
        'the journal entry in each company, where the person may see costs in both',
      ],
      refusals: MOVE_REFUSALS,
      again: 'A second press says what the first one did and does nothing.',
      undo: 'Move the goods again. A move that took another one back is not taken back itself.',
      compared: 'underLocks',
      keys: 'derived',
    },
  }),
  makeBillThere: engine('makeBillThere', ['record', 'draft', 'figures'], {
    notAStep: 'a person reads the bill that is made in the other company',
    button: {
      version: 1,
      on: 'record',
      label: 'Make the bill at the other company',
      does: 'It makes the bill for an issued invoice to one of your own companies, as a draft in that company, with the same lines, amounts and dates. It is made once. Nothing is posted or paid, and no stock moves.',
      asks: [
        {
          id: 'company',
          label: 'Company that gets the bill',
          type: 'company',
          required: true,
          starts: 'now',
        },
      ],
      offered: {
        byDesign: (index) =>
          billsThere(index).map(({ invoice, operationIds }) => ({
            entityId: invoice,
            operationIds,
          })),
      },
      company: { ask: 'company' },
      reads: [
        'the bill as it will stand in the other company, with what its own design fills in',
        'what was credited of the invoice already',
      ],
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed: NO_BILL_THERE,
        notFound: NO_BILL_THERE,
        changed:
          'Something changed since you read this. Read it again before you say yes. Nothing was made.',
        billStands:
          'This invoice has its bill in the other company already. It is made once.',
        notIssued:
          'Only an issued invoice becomes a bill. Issue it first; one that was voided makes none.',
        taxed:
          'This invoice was worked out for tax, or one of the two companies is registered for sales tax. How tax between your own companies is treated is for your accountant to say, so no bill is made.',
        otherCurrency:
          'This invoice is in another currency than the books of the two companies. Nothing is converted, so no bill is made.',
        noLines: 'This invoice has no lines to copy.',
        tooManyLines: 'This invoice has more lines than one press copies.',
        supplierMissing:
          'Nobody has said yet which supplier in the other company stands for this company, so no bill is made.',
      },
      again: 'A second press finds the bill there already and makes none.',
      undo: 'Remove the draft in the other company. Once it is issued, void it there.',
      compared: 'underLocks',
      keys: 'derived',
    },
  }),
  nameOwnCompany: engine('nameOwnCompany', ['record', 'value'], {
    notAStep: 'a person says which record is which company; nothing guesses it',
    button: {
      version: 1,
      on: 'record',
      label: 'This is our own company',
      does: 'It says that this customer or supplier is one of your own companies, in the books of the company you choose. An invoice to it can then become a bill there. Nothing else changes.',
      asks: [
        {
          id: 'books',
          label: 'In the books of',
          type: 'company',
          required: true,
          starts: 'now',
        },
        {
          id: 'is',
          label: 'This record is',
          type: 'choice',
          required: true,
          starts: 'now',
          after: 'books',
        },
        {
          id: 'as',
          label: 'As',
          type: 'choice',
          required: true,
          starts: 'now',
        },
      ],
      offered: {
        byDesign: (index) =>
          billsThere(index)
            .flatMap(({ parties }) => parties)
            .flatMap(({ party, edit }) =>
              edit ? [{ entityId: party, operationIds: [edit] }] : [],
            ),
      },
      company: { ask: 'books' },
      reads: ['which record stood for that company, and which one will'],
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed: NOT_NAMED_HERE,
        notFound: NOT_NAMED_HERE,
        changed:
          'Somebody named another record since you read this. Read it again. Nothing was changed.',
        taken:
          'This record stands for another company in these books already, or it was removed. Nothing was changed.',
        same: 'That is how it stands already. Nothing was changed.',
      },
      again: 'A second press finds it named already and changes nothing.',
      undo: { entry: 'nameOwnCompany' },
      compared: 'underLocks',
      keys: 'derived',
    },
  }),
  // TICK-ACT-1: a reminder of an unpaid document, as SEND-MAIL-1 sends one.
  sendReminder: {
    ...engine('sendReminder', ['record', 'value'], {
      notAStep: 'a person reads each email before it goes',
      button: {
        version: 1,
        on: 'record',
        label: 'Send a reminder',
        does: 'It sends the customer a reminder by email, with the PDF of the document, on one of the days your company chose. The person reads the address, the words and the PDF first.',
        asks: [
          {
            id: 'address',
            label: 'Email address',
            type: 'text',
            required: true,
            starts: 'now',
            maximumLength: EMAIL_ADDRESS_MAXIMUM,
          },
          {
            id: 'subject',
            label: 'Subject',
            type: 'text',
            required: true,
            starts: 'now',
            maximumLength: EMAIL_SUBJECT_MAXIMUM,
          },
          {
            id: 'words',
            label: 'Words',
            type: 'text',
            required: true,
            starts: 'now',
            maximumLength: EMAIL_WORDS_MAXIMUM,
          },
        ],
        offered: {
          // A design that sends no email is not walked for it.
          byDesign: ({ part }) =>
            part('documentEmails').length
              ? reminderTypes(
                  Object.fromEntries(
                    REMINDER_PARTS.map((key) => [key, part(key)]),
                  ),
                ).map(({ entityId, operationId, email }) => ({
                  entityId,
                  // Its own, and the Issue whose right it is.
                  operationIds: [operationId, email.operationId],
                }))
              : [],
        },
        reads: [
          'the document, what is still to pay and when it was due',
          'its customer and the customer’s address',
          'the emails it had before',
          'its PDF, made when the email is read',
        ],
        refusals: {
          ...BUTTON_REFUSALS,
          unavailable: 'Reminders of this document are not sent from here.',
          notAllowed: 'Only somebody who may issue this document can send it.',
          changed:
            'This document, its customer or its emails changed since you looked. Nothing was sent. Read it again.',
          notDue:
            'No reminder of this document is due. It is paid, a reminder for this day went already, or its day has not come.',
        },
        again:
          'One document gets one reminder for each of the chosen days. The same form twice sends one.',
        undo: 'An email that went cannot be taken back.',
        compared: 'underLocks',
        keys: 'form',
      },
    }),
    onlyByYes: 'sends',
    ticked: {
      by: 'row',
      together: ['each'],
      most: 20,
      says: 'The customer of each row gets an email with the PDF of the document. An email that went cannot be taken back.',
    },
  },
  // LEDGER-FILE-1: an act that answers with a file.
  ledgerFile: engine('ledgerFile', ['record', 'figures'], {
    notAStep: 'its answer is a file, for the person who asks for it',
    button: {
      version: 1,
      on: 'record',
      label: 'Whole ledger as a file',
      does: 'It makes one file of all accounts of a company between two days: what each stood at, every line and where it ended. Nothing in the books changes.',
      asks: [
        {
          id: 'company',
          label: 'Company',
          type: 'company',
          required: true,
          starts: 'now',
        },
        {
          id: 'from',
          label: 'From',
          type: 'day',
          required: false,
          starts: 'empty',
        },
        {
          id: 'through',
          label: 'Through',
          type: 'day',
          required: false,
          starts: 'empty',
        },
      ],
      // From any record: the company is always chosen.
      anywhere: true,
      readsOnly: true,
      offered: {
        byDesign: ({ part }) => {
          const books = part('queries').find(
            ({ lifecycle, readModel }) =>
              lifecycle !== 'retired' &&
              (readModel as Row | undefined)?.binding ===
                JOURNAL_INQUIRY_BINDING &&
              'trialBalance' in
                (((readModel as Row).resultFields as Row | undefined) ?? {}),
          );
          return books
            ? part('entities')
                .filter(({ lifecycle }) => lifecycle !== 'retired')
                .map(({ entityId }) => ({
                  entityId: String(entityId),
                  operationIds: [String(books.queryId)],
                }))
            : [];
        },
      },
      company: { ask: 'company' },
      reads: ['which company and days it is, and how many lines there are'],
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed: NO_LEDGER_HERE,
        notFound: NO_LEDGER_HERE,
        changed:
          'The days of the books changed since you read this. Read it again. No file was made.',
        days: 'Choose a first day that is not after the last day, both in one financial year.',
        tooMany: 'This period has more lines than one file holds.',
        busy: 'Another ledger file is being made just now. Try again in a minute.',
        slow: 'The file took too long to make. Choose a shorter period, or try again later.',
        failed:
          'The file could not be made just now. Try again; if it keeps happening, ask for help.',
      },
      again: 'A second press reads the books again and makes a new file.',
      undo: 'There is nothing to undo.',
      compared: {
        before:
          'The company and the days are compared. The lines are those of the moment of the press, and the file says how many they are and when they were read.',
      },
      keys: 'form',
    },
  }),
  // AI-BASE-1: what the AI of a company asks first, or never does.
  addAiLimit: engine('addAiLimit', ['record', 'value'], {
    notAStep: BY_AN_OWNER,
    button: {
      version: 1,
      on: 'record',
      label: 'Add an AI limit',
      does: 'It adds one limit for the AI in this company: what it asks a person about first, or never does. A limit only takes away. It gives nobody a right.',
      asks: [
        {
          id: 'how',
          label: 'The AI',
          type: 'choice',
          required: true,
          starts: 'now',
        },
        {
          id: 'deeds',
          label: 'What',
          type: 'choice',
          required: true,
          starts: 'now',
        },
        {
          id: 'records',
          label: 'On',
          type: 'choice',
          required: true,
          starts: 'now',
        },
        {
          id: 'when',
          label: 'When',
          type: 'choice',
          required: true,
          starts: 'now',
        },
        {
          id: 'above',
          label: 'Only above this amount in one chat (empty: any amount)',
          type: 'amount',
          required: false,
          starts: 'empty',
        },
        {
          id: 'currency',
          label: 'Currency of that amount',
          type: 'choice',
          required: false,
          starts: 'now',
        },
      ],
      ownerOnly: true,
      offered: { byDesign: onCompany },
      reads: ['the limit in words', 'from when it holds and for whom'],
      refusals: { ...BUTTON_REFUSALS, notAllowed: NOT_BY_YOU },
      again: 'The same form sent twice adds one limit.',
      undo: { entry: 'liftAiLimit' },
      compared: {
        before:
          'The company and the answers are compared. Nothing else that is there changes what this limit means.',
      },
      keys: 'form',
    },
  }),
  liftAiLimit: engine('liftAiLimit', ['record', 'value'], {
    notAStep: BY_AN_OWNER,
    button: {
      version: 1,
      on: { row: AI_LIMITS_SOURCE },
      label: 'Remove limit',
      does: 'It ends one limit of the AI in this company. The AI may then do again what the person it works for may do. Who set it and who lifted it stays on record.',
      asks: [],
      ownerOnly: true,
      offered: { byDesign: onCompany },
      reads: ['the limit in words', 'what the AI may do afterwards'],
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed: NOT_BY_YOU,
        notFound: 'This limit does not hold any more, or it is not there.',
      },
      again: 'A second press finds the limit lifted and changes nothing.',
      undo: { entry: 'addAiLimit' },
      compared: {
        before:
          'The limit is compared. A limit is never changed, only lifted, and it is lifted once.',
      },
      keys: 'form',
    },
  }),
  // BULK-1: an owner sees what runs in the company, and may stop it.
  stopBulkJob: engine('stopBulkJob', ['record', 'value'], {
    notAStep: BY_AN_OWNER,
    button: {
      version: 1,
      on: { row: BULK_JOBS_SOURCE },
      label: 'Stop this change',
      does: 'It stops one change to many records that somebody began in this company. What was done stays done, and that person can put it back. The rest is not done.',
      asks: [],
      ownerOnly: true,
      offered: { byDesign: onCompany },
      reads: ['whose it is and on what records', 'how far it is'],
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed:
          'Only an owner of the business stops what somebody else began. Nothing was changed.',
        notFound: 'This change does not run any more, or it is not there.',
      },
      again: 'A second press finds it stopped and changes nothing.',
      undo: 'Whoever began it can go on with the rest, after reading it again.',
      compared: {
        before:
          'The change is compared. How far it is may have moved on since it was read.',
      },
      keys: 'form',
    },
  }),
  // TICK-ACT-1: what the daily run of REPEAT-BILL-1 does, pressed by a person.
  prepareDue: engine('prepareDue', ['record', 'draft'], {
    notAStep: 'it goes over all records something is due on, a part at a time',
    button: {
      version: 1,
      on: 'list',
      label: 'Prepare what is due',
      does: 'It makes the draft invoice of every period that is due and not billed yet, one for each period. Nothing is issued or sent.',
      asks: [],
      offered: {
        byDesign: ({ part }) => {
          const design = Object.fromEntries(
            ['billingPlans', 'relations', 'queries'].map((key) => [
              key,
              part(key),
            ]),
          );
          const presses = preparedPresses(design);
          return [...Map.groupBy(presses, (one) => one.documentEntityId)].map(
            ([entityId, own]) => ({
              entityId,
              operationIds: own.map((one) => one.generateOperationId),
            }),
          );
        },
      },
      reads: ['of which records it looks for something that is due'],
      refusals: {
        ...BUTTON_REFUSALS,
        unavailable: 'No invoices of this kind are prepared here.',
        notAllowed:
          'You may not generate these charges, so you cannot prepare them. Ask somebody who may.',
        changed:
          'Something changed since you looked, so nothing more was prepared. Press again if you want it.',
      },
      again:
        'What is drafted or invoiced already is not drafted again: each record looks at its own charges under its lock.',
      undo: 'A draft that is not wanted is removed as any other draft.',
      compared: {
        before:
          'The release and the button are compared. What is due is worked out for each record when its turn comes.',
      },
      inParts: true,
      keys: 'derived',
    },
  }),
};

function engine(
  kind: StepEngineKind,
  shows: StepCatalogEntry['shows'],
  more: Pick<StepCatalogEntry, 'onlyByYes' | 'also'> & {
    readonly notAStep: string;
    readonly button: StepButton;
  },
): StepCatalogEntry {
  return {
    kind,
    family: 'engine',
    on: 'own',
    shows,
    right: 'operationInRecordCompany',
    does: 'engine',
    refusals: CHANGED,
    ...more,
  };
}

/** An act that makes drafts out of several ticked rows. */
function drafting(
  kind: StepEngineKind,
  label: string,
  asks: readonly StepAsk[],
  says: string,
  offered: NonNullable<TickedRows['offered']>,
): StepCatalogEntry {
  return {
    kind,
    family: 'engine',
    on: 'own',
    shows: ['record', 'draft', 'figures'],
    right: 'operationInRecordCompany',
    does: 'engine',
    notAStep: 'a person reads the drafts of several items together',
    button:
      'It puts several records together: put it over the ticked rows of a list.',
    ticked: { by: 'link', together: ['all'], label, asks, says, offered },
    refusals: CHANGED,
  };
}

function action(
  kind: StepActionKind | StepRowKind,
  shows: StepCatalogEntry['shows'],
): StepCatalogEntry {
  return {
    kind,
    family: 'action',
    on: 'ownOrLinked',
    shows,
    right: 'operationInRecordCompany',
    button: AS_TASK,
    does: 'run',
    refusals: [...CHANGED, 'rule'],
  };
}

function posting(kind: StepPostingKind | StepRowKind): StepCatalogEntry {
  return {
    ...action(kind, ['record', 'figures']),
    on: 'madeByStep',
    posts: true,
    button: IN_A_LIST,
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

export type StepButtonEntry = StepCatalogEntry & {
  readonly button: StepButton;
};
/** The entry a stored button names; null where there is none (any more). */
export function buttonEntry(kind: string): StepButtonEntry | null {
  const entry = Object.hasOwn(STEP_CATALOG, kind)
    ? STEP_CATALOG[kind as StepKind]
    : undefined;
  return entry && typeof entry.button !== 'string'
    ? (entry as StepButtonEntry)
    : null;
}

export interface OfferedStep {
  readonly entry: StepButtonEntry;
  readonly offer: StepOffer;
}
/**
 * Which entries each record type (or source) of a design has, in the order of
 * the catalogue: one walk of the design for all entries and all types. Asked afresh
 * for each design, because a change goes on changing it.
 */
export function buttonOffers(
  definition: unknown,
): ReadonlyMap<string, readonly OfferedStep[]> {
  /** Each part is read from the design once, whichever entries ask for it. */
  const parts = new Map<string, readonly Row[]>();
  const rows = (key: string): readonly Row[] => {
    const known = parts.get(key);
    if (known) return known;
    const found = (definition as Row | null | undefined)?.[key];
    const part = Array.isArray(found) ? (found as readonly Row[]) : [];
    parts.set(key, part);
    return part;
  };
  const entries = Object.keys(STEP_CATALOG).flatMap(
    (kind) => buttonEntry(kind) ?? [],
  );
  const operations = new Map<string, Row[]>();
  const byId = new Map<string, Row>();
  const found = new Map<StepKind, Map<string, StepOffer>>(
    entries.map(({ kind }) => [kind, new Map()]),
  );
  const keep = (kind: StepKind, offer: StepOffer | null) => {
    const of = found.get(kind)!;
    const on = offer && (offer.entityId ?? offer.sourceId);
    if (offer && on && !of.has(on)) of.set(on, offer);
  };
  const add = (into: Map<string, Row[]>, key: string, row: Row) => {
    const there = into.get(key);
    if (there) there.push(row);
    else into.set(key, [row]);
  };
  for (const operation of rows('operations')) {
    if (operation.lifecycle === 'retired') continue;
    byId.set(String(operation.operationId), operation);
    const effect = operation.effect as Row | undefined;
    const of = (effect?.entity as Row | undefined)?.targetId;
    if (of) add(operations, `${String(effect!.kind)} ${String(of)}`, operation);
    for (const { kind, button } of entries)
      if (button.offered.byOperation)
        keep(kind, button.offered.byOperation(operation));
  }
  const operationsOf = (entityId: string, effect: string) =>
    operations.get(`${effect} ${entityId}`) ?? [];
  const editOf = (entityId: string) => {
    const [edit] = operationsOf(entityId, 'updateRecordEffect');
    return edit && String(edit.operationId);
  };
  const byDesign = entries.filter(({ button }) => button.offered.byDesign);
  const byField = entries.filter(({ button }) => button.offered.byField);
  const fields = new Map<string, Row[]>();
  if (byField.length || byDesign.length)
    for (const field of rows('fields')) {
      if (byDesign.length && field.lifecycle !== 'retired')
        add(fields, String((field.entity as Row | undefined)?.targetId), field);
      for (const { kind, button } of byField)
        keep(kind, button.offered.byField!(field, editOf));
    }
  const index: DesignIndex = {
    operationsOf,
    fieldsOf: (entityId) => fields.get(entityId) ?? [],
    operation: (operationId) => byId.get(operationId),
    part: rows,
  };
  for (const { kind, button } of byDesign)
    for (const offer of button.offered.byDesign!(index)) keep(kind, offer);
  const offers = new Map<string, OfferedStep[]>();
  for (const entry of entries)
    for (const [on, offer] of found.get(entry.kind)!) {
      const of = offers.get(on) ?? [];
      of.push({ entry, offer });
      offers.set(on, of);
    }
  return offers;
}
