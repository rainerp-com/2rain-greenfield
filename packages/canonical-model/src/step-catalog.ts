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
 *
 * An entry with `byAssistant` the AI of a person may do as well, by its name, for
 * that person and under the limits of the company (`run-rights.ts`): its plan is
 * the very review that a person gets, and the same engine does it.
 * Never by a company rule, and never by code of a company's own.
 */
import type { StepAsk, StepAskLines, StepAskType } from './asked-shape.js';
import {
  DOCUMENT_SEND_REASON_MAXIMUM,
  DOCUMENT_SEND_TO_MAXIMUM,
} from './document-send.js';
import { HELD_MONEY_ROLE } from './held-money-role.js';
import { isItemEntity, isMovementEntity } from './item-costs.js';
import { changeableLinks } from './link-set.js';
import { EMAIL_ADDRESS_MAXIMUM } from './document-email.js';
import {
  EMAIL_SUBJECT_MAXIMUM,
  EMAIL_WORDS_MAXIMUM,
} from './document-email-schema.js';
import type { LinkedStepRefusal } from './linked-step.js';
import { JOURNAL_ENGINE } from './journal-engine.js';
import { JOURNAL_INQUIRY_BINDING } from './ledger-report.js';
import { FIXED_ASSET_CAPABILITY_IDS } from './fixed-asset-capabilities.js';
import { stockDocumentOf } from './stock-document.js';
import {
  STOCK_HOLDS_SOURCE,
  STOCK_TRACE_SOURCE,
  STOCK_USED_SOURCE,
} from './stock-source-ids.js';
import { preparedPresses } from './rate-plans-of.js';
import { personLinks } from './role-reads.js';
import { companyListOf } from './company-lists.js';
import {
  BANK_FITS_SOURCE,
  BANK_LINES_SOURCE,
  BANK_MATCHES_SOURCE,
  BANK_STATEMENTS_SOURCE,
} from './standing-open-sources.js';
import {
  OUTSIDE_FEEDS_SOURCE,
  OUTSIDE_ROWS_SOURCE,
} from './outside-source-ids.js';
import { isCompanyEntity } from './role-choices.js';
import { recordGetOf } from './record-fact.js';
import { recordSourceList } from './record-source-id.js';
import {
  ROW_FITS_SOURCE,
  ROW_MAKES_SOURCE,
  rowMakesListed,
} from './row-make-ids.js';
import { TRAIL_ACTS_SOURCE } from './ai-trail-names.js';
import { ODD_SOURCE } from './odd-names.js';
import { needTypes } from './buying-needs-types.js';
import {
  expectedCreateOf,
  expectedNumbersOf,
  spareOfNumbers,
} from './expected-design.js';
import { REMINDER_PARTS, reminderTypes } from './reminder-emails.js';
import type { GatheredCostAct } from './gathered-cost.js';
import { TAX_RETURNS_SOURCE, taxedDesign } from './tax-sources.js';
import { payWholeOffers } from './settling-document.js';
import { writeOffOffers } from './write-off.js';
import { CLOCK_SOURCE } from './clock-source.js';
import { PROGRAM_SOURCES } from './program-source-ids.js';
import { MAIL_SOURCES } from './mail-source-ids.js';
import {
  engineActTypes,
  flowTypes,
  WORKFLOW_FAILED_SOURCE,
  WORKFLOW_OPEN_SOURCE,
  WORKFLOW_RUNS_SOURCE,
} from './workflow-sources.js';
import { cameraReads, LIVE_CODES_SOURCE } from './record-codes.js';
import { REMEMBERED_SOURCE } from './starting-value-schema.js';
import { wayFor } from './send-ways.js';
import { isLabel } from './label-paper.js';
import { numberedParts } from './numbered-parts.js';
import { BOOKS_ACTS, type BooksAct, type BooksActKind } from './books-acts.js';
import {
  booksStartOperation,
  ISSUED_BEFORE_SOURCE,
} from './older-papers-place.js';
import { ACCOUNT_KIND_CHOICES } from './account-kinds.js';
import {
  PAY_SOURCE,
  PAYOUTS_SOURCE,
  paidOnlineTypes,
} from './online-payment-types.js';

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
export type StepRowKind =
  'carryIn' | 'postJournal' | 'openBooks' | 'oldBooks' | 'putAccounts';
/** BUTTON-ACTS-1: acts of engines, behind a button of a company's own. */
export type StepEngineKind =
  | 'moveLine'
  | 'correctTime'
  | 'removeTime'
  | 'fillInTime'
  | 'putBreakBack'
  | 'approveHours'
  | 'takeHoursBack'
  | 'giveNumbers'
  | 'changeLink'
  | 'mergeDuplicate'
  | 'fillLines'
  | 'copyRecord'
  | 'clockInNamed'
  | 'markSent'
  | 'customerAccess'
  | 'takeBackSent'
  | 'dateLot'
  | 'allowExpiredLot'
  | 'datesForLots'
  | 'expiredLotRule'
  | 'dateLotsFromList'
  | 'takesFromStock'
  | 'holdStock'
  | 'holdTraced'
  | 'releaseStock'
  | 'useBeyond'
  | 'settleBeyond'
  | 'sayWorkCost'
  | 'moveToCompany'
  | 'takeMoveBack'
  | 'makeBillThere'
  | 'nameOwnCompany'
  | 'prepareDue'
  | 'emailPaper'
  | 'sendReminder'
  | 'orderItems'
  | 'draftNeeds'
  | 'keepExpected'
  | 'takeSpare'
  | 'takeOver'
  | 'settle'
  | 'approveRequest'
  | 'sendBackRequest'
  | 'ledgerFile'
  | 'turnBack'
  | 'repeat'
  | 'moveMoney'
  | 'nameStatementAccount'
  | 'bringInStatement'
  | 'takeStatementBack'
  | 'startFromLines'
  | 'sayHolder'
  | 'unsayHolder'
  | 'tieToLine'
  | 'takeOffLine'
  | 'matchLine'
  | 'undoMatch'
  | 'connectRows'
  | 'askRowsNow'
  | 'renewRowsKey'
  | 'endRows'
  | 'rowsKeyGone'
  | 'answerRow'
  | 'payOnline'
  | 'endPayLink'
  | 'bookPayment'
  | 'bookPayments'
  | 'takeBackPayment'
  | 'bringPayout'
  | 'makeFromRow'
  | 'bookByRules'
  | 'undoMake'
  | 'writeOff'
  | 'payWhole'
  | 'fileTaxReturn'
  | 'undoTaxReturn'
  | 'sayYes'
  | 'sayNo'
  | 'stopRun'
  | 'tryAgain'
  | 'setClock'
  | 'startAtMailbox'
  | 'startNow'
  | 'holdClock'
  | 'giveWorkflow'
  | 'giveWorkflowRole'
  | 'answerFailed'
  | 'answerAsk'
  | 'addAiLimit'
  | 'liftAiLimit'
  | 'setCalendar'
  | 'stopBulkJob'
  | 'takeActBack'
  | 'connectApp'
  | 'chooseAppRole'
  | 'newAppKey'
  | 'endAppKeys'
  | 'turnAppOff'
  | 'turnAppOn'
  | 'pauseApp'
  | 'undoAppAct'
  | 'endApp'
  | 'letProgramAct'
  | 'stopPrograms'
  | 'endStandingYes'
  | 'sayRight'
  | 'addCode'
  | 'makeCode'
  | 'takeOffCode'
  | 'moveCode'
  | 'forgetChoice'
  | 'openLabels'
  | 'goTo'
  | 'fitIn'
  | 'bookNewTimes'
  | 'planDay'
  | 'countLine'
  | 'openCamera'
  | 'send'
  | 'connectMailbox'
  | 'renewMailbox'
  | 'connectOutlook'
  | 'signInMailbox'
  | 'wordMailbox'
  | 'testMailbox'
  | 'seeSender'
  | 'takeOverMailbox'
  | 'endMailbox'
  | 'readMailbox'
  | 'readersOfMailbox'
  | 'keepMailbox'
  | 'emptyMailbox'
  | 'blankMail'
  | 'mailWent'
  | 'mailDidNotGo'
  | 'takeBackMail'
  | 'stopAddress'
  | 'allowAddress'
  | 'chooseCosts'
  | 'costsWait'
  | 'costsBack'
  | 'becomeEquipment'
  | 'backToStock'
  | 'addStock'
  | 'takeOffStock'
  | 'draftNoBillYet'
  | 'answerNoBillYet'
  | 'sayNoBillYet'
  | 'chooseWear'
  | 'bringOlderPapersIn'
  | BooksActKind;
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
  | 'moveMade'
  | 'copyDay'
  | StepPostingKind;
/** STEPS-2: the entries that post, on what an earlier step made or (all but a
 * slip) on a record that is there. */
export type StepPostingKind = 'takeStock' | 'issueBill' | 'moveGoods';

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
  /** What a button names it by, where the operation it rests on is that of
   * another act as well. */
  readonly named?: string;
  /** SCAN-1: it only opens a paper of the ticked rows and writes nothing, so it
   * asks for no yes: it says how many there are and which rows are left out,
   * and why. An act that writes anything never says this. */
  readonly opens?: 'paper';
}

/** `design`: harmless on one record type and not on another, so the design
 * decides. Whoever has not looked at the design counts it as yes. */
export type ByNature = boolean | 'design';
/**
 * STANDING-YES-1: what an act is, said once, here. An entry that says nothing
 * counts as money, as stock and as a right, and nobody may prepare it.
 * `money`, `stock` and `givesRight` mean what they mean of a kind of block in the
 * contract of a design. How it is undone a button says itself (`undo`).
 */
export interface ActNature {
  readonly money: ByNature;
  readonly stock: ByNature;
  /** It lets somebody do or see what they could not before. */
  readonly givesRight: ByNature;
  /** All of it, and the mark that it was done, in one transaction; else why not. */
  readonly whole: true | string;
  /** Where the figure comes from that a person reads and a limit counts:
   * `review`, its own review names it; `record`, an amount field of the record it
   * makes or changes; `quantity`; `receivers`; or `none`, it has none. */
  readonly amount: 'review' | 'record' | 'quantity' | 'receivers' | 'none';
  /** How it is taken back, where no button of its own says so. */
  readonly takenBack?: string;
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
  /** STANDING-YES-1: absent, it is not known, and then it cannot be prepared. */
  readonly nature?: ActNature;
  /** STANDING-YES-1: why no program ever does it by itself, whatever an owner
   * signs beforehand. Said here and nowhere else. */
  readonly neverAlone?: string;
  /**
   * The company's assistant may do it for a person, by its name and by the same
   * engine as a button. The closed list is this mark: each act gets it after a
   * review of its own. Absent means never, and never with `ownerOnly`.
   *
   * `withYes` (SAY-ENTRY-1): on a card that the person says yes to, where the
   * design has the act and with the right to the operations it runs.
   * `alone` (AI-SEND-1): under the limits of the company, asked first only where
   * one of them says so. It rests on no operation: its engine alone says who
   * may, and says what it is to those limits (`StepReading.deed`).
   */
  readonly byAssistant?: 'withYes' | 'alone';
  /** BOOKS-START-1: it may stand in a ready-made set, whose one yes covers
   * several acts, and how it is then taken back. Absent means never. Only an act
   * whose review writes nothing, and that leaves a receipt under the key it was
   * pressed with (`keys: 'form'`), has it. */
  readonly inSet?: StepInSet;
}
/** What an act says itself in every set, and how a set takes it back. */
export interface StepInSet {
  /** Review the current list after rehearsing earlier steps. The list
   * makes no writes until the person agrees. Its own final receipt
   * releases the steps that use what it brought in. */
  readonly reviewedList?: {
    readonly asksFor: string;
    /** A first step that makes the list readable. Even an empty list
     * must still be empty when this step is committed. */
    readonly startsWith: StepEngineKind;
    readonly before: readonly StepKind[];
  };
  readonly says?: Readonly<Record<string, string>>;
  /** Done once for a company: a set with it is not done a second time. */
  readonly once?: true;
  /** What it says instead where the plain act is refused, because what it makes
   * is there from before and was taken back: then it is put back. The act itself
   * holds this to what is there, and the person reads it before the yes. */
  readonly again?: Readonly<
    Record<string, { readonly same: string } | { readonly says: string }>
  >;
  readonly takenBack:
    | {
        readonly act: StepEngineKind;
        /** Each answer of that act: that of this one, or fixed. */
        readonly answers: Readonly<
          Record<string, { readonly same: string } | { readonly says: string }>
        >;
        /** Only while nothing uses what it made: its engine is asked
         * (`StepEngine.usedBy`) before the yes and again at the step, under the
         * lock the act holds. In use it stays, and the engine says why. */
        readonly unlessUsed?: true;
        /** Until when it goes, in words that follow "Taken back by …". */
        readonly until?: string;
        readonly keeps?: readonly StepKind[];
      }
    /** It is not taken back: why, as a sentence. `keeps`, in both: the acts
     * whose work cannot go while this stands. It is tried before them. */
    | { readonly stays: string; readonly keeps?: readonly StepKind[] };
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
  /** BOOKS-START-1: a ready-made set may do it with a list that a person gives,
   * under the one yes of the set. The list is then taken back as from its own
   * page (`RowStep.undo`). Absent means never. */
  readonly inSet?: true;
}

export type { StepAsk, StepAskLines, StepAskType } from './asked-shape.js';

/**
 * What a press acts on: the record of the page, a saved line, all records of a
 * list, or one row of a source an engine declares (`engine-sources.ts`), by the
 * source's ID. Never the name of an engine. `page`: on nothing of the page, so
 * it stands on that of a record and of a list alike.
 */
export type StepOn =
  | 'record'
  | 'line'
  | 'list'
  | 'page'
  /** BANK-RULES-1: a row of any source that says what its rows are: beside it in
   * a list, and on its page where it is a record. */
  | 'row'
  | { readonly row: string };

/** Where an entry is there: a record type, or a source whose rows are of none;
 * and the operations it rests on. Their rights are asked again at every press,
 * whoever put the button there. None: its engine alone says who may, and
 * `StepButton.whoMay` says it in words. An act that only reads names the query
 * whose right it takes, and its engine asks that right itself (`readsOnly`). */
export type StepOffer = {
  readonly operationIds: readonly string[];
  /**
   * Absent: the right of every one of them is asked. `any`: a person may hold
   * the right to one and not to another, so the engine's own `may` is the whole
   * right: it asks the exact one of what was answered, when the button is
   * drawn, at the review and at the yes. Then there may be no operation.
   */
  readonly needs?: 'any';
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
  /** Live operations that carry a binding of this name (`timeClock`). */
  readonly bound: (binding: string) => readonly Row[];
  /** Live operations of one effect, whatever type they act on. */
  readonly operationsWith: (effect: string) => readonly Row[];
  /** A live operation by its ID. */
  readonly operation: (operationId: string) => Row | undefined;
  /** Another part of the design by its name (`ownCompanyBills`); empty where
   * there is none. */
  readonly part: (name: string) => readonly Row[];
  /** All of it, for what asks the catalogue again. */
  readonly design: unknown;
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
  /** BOOKS-PARTS-1: the engine's own act (its capability) that this button asks
   * the arguments of. No page offers that act as a bare command. */
  readonly asksFor?: string;
  /** BOOKS-EASE-1: the sources its engine betters its offers by, beside those
   * its questions name (`StepAsk.from`). It does without them where the person
   * may not read them, or what they rest on is not placed. */
  readonly offersFrom?: readonly string[];
  /** The company whose rights are asked is the answer to this ask. Until it is
   * answered, the button shows to who holds them in any company of theirs. */
  readonly company?: { readonly ask: string };
  /** It ends in a way onward to the sign-in, where it is done: nothing is
   * agreed to or kept here. */
  readonly onward?: true;
  /**
   * The keys its writes leave receipts under: `form`, the key of the form as it
   * is; `derived`, keys made from it, and then its engine says itself what a
   * form did (`did`). A lost answer never does a thing twice.
   */
  readonly keys: 'form' | 'derived';
  /** Who may, in words, where no operation of the design tells it. */
  readonly whoMay?: string;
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
  /** It also stands on the page of a record that was removed or merged away, to
   * put right what still hangs on it. Any other act is not offered there. */
  readonly onRemoved?: true;
  /** It writes nothing: it rests on a query, whose right its engine asks at the
   * offer, at the review and at the yes. */
  readonly readsOnly?: true;
  /** SCAN-1: all it does is open a page, which writes nothing by itself, so
   * there is nothing to say yes to. An act that writes never says this. */
  readonly opens?: true;
  /** SCAN-1: what it opens is a window of its own beside the page, at this
   * address, in the browser of whoever presses it. It reads and writes nothing
   * here, so whoever sees the page may press it, and it may stand on every page.
   * `there`: whether the release has that window now. */
  readonly window?: {
    readonly address: string;
    readonly there: (surfacePayload: unknown) => boolean;
  };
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
  said: 'person',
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

/** SOURCES-MORE-1: the sources whose rows wait for a person's yes. */
export const APPROVALS_WAITING_SOURCE = 'northstar.approvals:source.waiting';

/** The engine of approvals keeps a reason with every answer. */
const ANSWER_REASON: StepAsk = { ...REASON, maximumLength: 1_000 };
const APPROVER =
  'whoever the company named to approve the request, and who did not ask for it,';
const ANSWER_REFUSALS = {
  ...BUTTON_REFUSALS,
  notAllowed: 'This request is no longer available to you.',
  notFound: 'This request is no longer available to you.',
  selfRefused: 'Another authorized person must decide this request.',
  alreadyDecided: 'This request already has a decision.',
  stale:
    'The record, or the application itself, changed after the request was made, so it cannot be approved any more. Send it back; whoever asked can ask again.',
  notReadable:
    'You cannot approve this request, because you may not see all of it.',
  sameDecider:
    'One person gives one step, and you had a part in another step of this.',
  earlierStep:
    'An earlier step of this approval no longer counts. It is replaced first, on the record.',
  replaced:
    'This was approved before, so it is replaced or asked for again, not sent back.',
} as const;
const ANSWERED_BEFORE =
  'Under its own lock the engine compares the request, the record and what was asked again. The names and the warnings are compared before that.';
/** AI-BASE-1: the source whose rows are the limits a company set on its AI. */
export const AI_LIMITS_SOURCE = 'northstar.ailimits:source.holding';
/** ACCRUE-1: what is expected and not here, one thing at one month-end a row. */
export const NO_BILL_YET_ROWS = 'northstar.nobillyet:source.not_here';
const NO_BILL_YET_BY =
  'whoever may make journal drafts here, and may read everything the row is worked out from,';

/** BULK-1: the source whose rows are the changes to many records that run in a
 * company. */
export const BULK_JOBS_SOURCE = 'northstar.bulkjobs:source.running';
/** On the page of a type, for whoever may read a record of it. */
const byItsRead = (
  is: (entityId: string) => boolean,
  { part, operationsOf }: DesignIndex,
): StepOffer[] =>
  part('entities')
    .filter(({ lifecycle }) => lifecycle !== 'retired')
    .map(({ entityId }) => String(entityId))
    .filter(is)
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
/** On the page of a company, for whoever may read that company. */
const onCompany = (index: DesignIndex): StepOffer[] =>
  byItsRead(isCompanyEntity, index);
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
/** CLOCKS-1: the types on whose records a person may say what they do. */
const namesWork = ({ operationsWith }: DesignIndex): readonly StepOffer[] => {
  const found = new Map<string, string[]>();
  for (const { operationId, timeClock } of operationsWith(
    'registeredCapabilityEffect',
  )) {
    const named = (timeClock as Row | undefined)?.named as Row | undefined;
    if (!named) continue;
    const entityId = String(named.parentEntityId);
    found.set(entityId, [
      ...(found.get(entityId) ?? []),
      String(operationId),
      String(named.createOperationId),
    ]);
  }
  return [...found].map(([entityId, operationIds]) => ({
    entityId,
    operationIds: [...new Set(operationIds)].sort(),
    needs: 'any',
  }));
};
/** MARK-SENT-1: the documents we give to somebody, told as the operations are
 * (`isSentByUs`): the two operations are derived from the Issue of each. */
const documentsWeSend = ({ part }: DesignIndex): readonly StepOffer[] => {
  const held = new Set(
    part('openItemPostings').flatMap(({ openItemEntityId, counterRole }) => {
      const roles = (counterRole as Row | undefined)?.allowedRoleIds;
      return Array.isArray(roles) &&
        roles.length === 1 &&
        roles[0] === HELD_MONEY_ROLE
        ? [String(openItemEntityId)]
        : [];
    }),
  );
  return part('openItems').flatMap(
    ({ entityId, direction, sending, issue }): readonly StepOffer[] =>
      issue &&
      (sending
        ? sending === 'marked'
        : direction === 'receivable' && !held.has(String(entityId)))
        ? [{ entityId: String(entityId), operationIds: [], needs: 'any' }]
        : [],
  );
};
/** The types whose records a customer may be given a link to. */
const opensToCustomers = ({ part }: DesignIndex): readonly StepOffer[] =>
  part('customerLinks').map(({ entityId }) => ({
    entityId: String(entityId),
    operationIds: [],
    needs: 'any',
  }));
/** SEND-MAIL-1: the types whose papers this app sends. A customer's statement is
 * sent from the page of the account. */
const documentsWeEmail = ({ part }: DesignIndex): readonly StepOffer[] =>
  part('documentEmails').flatMap(
    ({ entityId, customerRelationId }): readonly StepOffer[] =>
      customerRelationId
        ? [{ entityId: String(entityId), operationIds: [], needs: 'any' }]
        : [],
  );
/** What a person reads and may change of one email before it goes. */
const EMAIL_ASKS: readonly StepAsk[] = [
  {
    id: 'address',
    said: 'states',
    label: 'Email address',
    type: 'text',
    required: true,
    starts: 'now',
    maximumLength: EMAIL_ADDRESS_MAXIMUM,
  },
  {
    id: 'subject',
    said: 'states',
    label: 'Subject',
    type: 'text',
    required: true,
    starts: 'now',
    maximumLength: EMAIL_SUBJECT_MAXIMUM,
  },
  {
    id: 'words',
    said: 'states',
    label: 'Words',
    type: 'text',
    required: true,
    starts: 'now',
    maximumLength: EMAIL_WORDS_MAXIMUM,
  },
];
const SENT_REFUSALS = {
  ...BUTTON_REFUSALS,
  said: 'Nothing was recorded.',
} as const;
const TIME_REFUSALS = {
  ...BUTTON_REFUSALS,
  notFound: 'This time is not here for you to correct.',
  notAllowed: 'This time is not here for you to correct.',
  changed: 'This entry was changed. Check it and try again.',
  refused: 'Time could not be recorded. Try again.',
} as const;
/** TIME-RULES-1: the types whose clock asks something of this sort (`clock-asks.ts`), and the
 * operation of their clock the act rests on. */
const whereAsked =
  (operation: 'clockOut' | 'correct', asks: (chosen: Row) => boolean) =>
  ({ bound }: DesignIndex): readonly StepOffer[] => {
    const clocks = bound('timeClock').map((one) => ({
      clock: one.timeClock as Row,
      operationId: String(one.operationId),
    }));
    return clocks.flatMap(({ clock }) => {
      const rests = clocks.find(
        (one) =>
          one.clock.operation === operation &&
          one.clock.blockId === clock.blockId,
      );
      return clock.operation === 'clockIn' &&
        rests &&
        clock.asks &&
        asks(clock.asks as Row)
        ? [
            {
              entityId: String(clock.entityId),
              operationIds: [rests.operationId],
            },
          ]
        : [];
    });
  };
const HOURS_REFUSALS = {
  ...BUTTON_REFUSALS,
  notFound: 'These hours are not here for you to approve.',
  notAllowed:
    'You may not approve hours here. Whoever may correct this time approves it.',
  changed:
    'The hours changed since you looked. Read them again; nothing was approved.',
  refused: 'This could not be recorded. Try again.',
} as const;
const TIME_COMPARED = {
  before:
    'The entry itself is compared again under the lock. The stage and the approval of its record, which only the sentences speak of, are compared before that.',
} as const;
/** The types with a link that may change on a saved record, by the operation of
 * each link: who may change one may not change every other. */
const linksThatChange = ({
  operationsWith,
}: DesignIndex): readonly StepOffer[] => {
  const sets = operationsWith('setRelationEffect');
  if (!sets.length) return [];
  const of = new Map<string, string[]>();
  // A posting says which link is the place of a booked record.
  for (const { entityId, operationId } of changeableLinks({
    operations: [...sets, ...operationsWith('registeredCapabilityEffect')],
  }))
    of.set(entityId, [...(of.get(entityId) ?? []), operationId]);
  return [...of].map(([entityId, operationIds]) => ({
    entityId,
    // In one order, however the design holds them: a signed-in person's change
    // is worked out once more from its stored form, and has to come out the same.
    operationIds: [...operationIds].sort(),
    needs: 'any',
  }));
};
/** ROUTES-3B: the stops that can be put into a trip after they were made, by
 * their edit and the change of that one link. */
const stopsToFit = ({
  part,
  operationsOf,
  operationsWith,
}: DesignIndex): readonly StepOffer[] => {
  const plans = part('placePlans');
  if (!plans.length) return [];
  const links = changeableLinks({
    operations: operationsWith('setRelationEffect'),
  });
  return plans.flatMap(({ entityId, tripRelationId }) => {
    const type = String(entityId);
    const link = links.find(
      (one) => one.entityId === type && one.relationId === tripRelationId,
    );
    const [edit] = operationsOf(type, 'updateRecordEffect');
    return link && edit
      ? [
          {
            entityId: type,
            operationIds: [String(edit.operationId), link.operationId],
          },
        ]
      : [];
  });
};
/** ROUTES-3B: what goes out and books what goes along, where the times of that
 * can be changed: each role by its own act, or a set by its. */
const tripsThatBook = ({
  part,
  operationsWith,
}: DesignIndex): readonly StepOffer[] => {
  const slots = new Set(
    part('placePlans').flatMap(({ books }) =>
      ((books ?? []) as readonly Row[]).map(({ slotId }) => slotId),
    ),
  );
  if (!slots.size) return [];
  const of = new Map<string, string[]>();
  for (const { operationId, booking } of operationsWith(
    'registeredCapabilityEffect',
  )) {
    const {
      operation,
      slotId,
      ownerEntity,
      slots: all,
    } = (booking ?? {}) as Row & { readonly slots?: readonly string[] };
    if (
      operation === 'changeInterval' &&
      (all ?? [slotId]).some((one) => slots.has(one))
    )
      of.set(String(ownerEntity), [
        ...(of.get(String(ownerEntity)) ?? []),
        String(operationId),
      ]);
  }
  // Which of them it takes, its bookings say; the engine asks that one.
  return [...of].map(([entityId, operationIds]) => ({
    entityId,
    // In one order, however the design holds them: a signed-in person's change
    // is worked out once more from its stored form, and has to come out the same.
    operationIds: [...operationIds].sort(),
    needs: 'any',
  }));
};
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
/** SCAN-1: the types whose records have codes, with the edit whose right it
 * takes to change them. */
const codedTypes =
  (
    makes = false,
    /** Also a record that names one batch or unit of such a record. */
    ofParts = false,
  ) =>
  ({ part, operationsOf }: DesignIndex): readonly StepOffer[] => {
    const coded = part('recordCodes');
    const numbered = ofParts && coded.length ? numberedParts(part) : [];
    return coded.flatMap((one) => {
      const entityId = String(one.entityId);
      const [edit] = operationsOf(entityId, 'updateRecordEffect')
        .map(({ operationId }) => String(operationId))
        .sort();
      return edit && (!makes || one.makes === true)
        ? [
            entityId,
            ...numbered.flatMap((own) =>
              own.ofEntityId === entityId ? [own.entityId] : [],
            ),
          ].map((on) => ({ entityId: on, operationIds: [edit] }))
        : [];
    });
  };
/** The types with a label in use, and the ones whose records name a batch or a
 * unit of theirs. It rests on their own read. */
const labelledTypes = (def: unknown): readonly StepOffer[] => {
  const all = def as Readonly<Record<string, readonly Row[] | undefined>>;
  const part = (key: string) => all[key] ?? [];
  const live = new Set(
    part('documentTemplatePointers').map((one) => String(one.activeRevisionId)),
  );
  const labelled = new Set(
    part('documentTemplateRevisions').flatMap((one) =>
      live.has(String(one.revisionId)) &&
      isLabel(one as unknown as Parameters<typeof isLabel>[0])
        ? [String(one.entityId)]
        : [],
    ),
  );
  if (!labelled.size) return [];
  return [
    ...labelled,
    ...numberedParts(part).flatMap(({ entityId, ofEntityId }) =>
      labelled.has(ofEntityId) ? [entityId] : [],
    ),
  ].flatMap((entityId) => {
    const read = recordGetOf(def, entityId);
    return read ? [{ entityId, operationIds: [String(read.queryId)] }] : [];
  });
};
/** SCAN-1: whether a list can be looked through for the records that link to
 * one: it is a list of records, with a view a company or we saved. */
const listsRecords = (surface: Row): boolean => {
  const list = surface.list as Row | undefined;
  return (
    surface.lifecycle !== 'retired' &&
    surface.surfaceRole === 'list' &&
    list !== undefined &&
    list.source === undefined &&
    Array.isArray(list.views) &&
    list.views.length > 0
  );
};
const linkedLists = ({ part }: DesignIndex): readonly StepOffer[] => {
  const queries = new Map(
    part('queries').map((one) => [String(one.queryId), one]),
  );
  const listed = new Set(
    part('surfaces').flatMap((surface) =>
      listsRecords(surface)
        ? [idOf(queries.get(idOf(surface.dataSource))?.sourceEntity)]
        : [],
    ),
  );
  const reads = new Map(
    part('queries').flatMap((one) =>
      one.queryType === 'get' && one.lifecycle !== 'retired' && !one.readModel
        ? [[idOf(one.sourceEntity), String(one.queryId)] as const]
        : [],
    ),
  );
  return part('relations').flatMap((one) => {
    const entityId = idOf(one.targetEntity);
    const read = reads.get(entityId);
    return one.lifecycle !== 'retired' &&
      one.cardinality === 'manyToOne' &&
      listed.has(idOf(one.sourceEntity)) &&
      read
      ? [{ entityId, operationIds: [read] }]
      : [];
  });
};
/** The types whose saved records are filled in with lines, on a form of theirs,
 * where a line links to another record. */
const countedLines = ({ part, operationsOf }: DesignIndex) => {
  const relations = new Map(
    part('relations').map((one) => [String(one.relationId), one]),
  );
  return part('surfaces').flatMap((surface): StepOffer[] => {
    const editor = surface.documentEditor as Row | undefined;
    const parent = relations.get(String(editor?.parentRelationId));
    if (surface.lifecycle === 'retired' || !editor || !parent) return [];
    const [add] = operationsOf(
      idOf(parent.sourceEntity),
      'createRecordEffect',
    ).map(({ operationId }) => String(operationId));
    const links = [
      ...((editor.lineFields ?? []) as readonly Row[]),
      ...((editor.lineRelations ?? []) as readonly Row[]),
    ].some((one) => (one.reference as Row | undefined)?.getQueryId);
    return add && links
      ? [{ entityId: idOf(parent.targetEntity), operationIds: [add] }]
      : [];
  });
};
const idOf = (value: unknown) =>
  String((value as Row | undefined)?.targetId ?? '');
/** Every type and every source of rows that has a page. */
const everyPage = (
  { part }: DesignIndex,
  offer: Pick<StepOffer, 'operationIds' | 'needs'>,
): readonly StepOffer[] => {
  const typeOf = new Map(
    part('queries').map((one) => [String(one.queryId), idOf(one.sourceEntity)]),
  );
  return part('surfaces').flatMap((surface): StepOffer[] => {
    if (
      surface.lifecycle === 'retired' ||
      !['record', 'list'].includes(String(surface.surfaceRole))
    )
      return [];
    const entityId = typeOf.get(idOf(surface.dataSource));
    const sourceId = (surface.list as Row | undefined)?.sourceId;
    return entityId
      ? [{ ...offer, entityId }]
      : typeof sourceId === 'string'
        ? [{ ...offer, sourceId }]
        : [];
  });
};
/** SCAN-1: all of them, once the camera may read codes. The query it names is
 * that of the type the camera is for. */
const cameraPages = (index: DesignIndex): readonly StepOffer[] => {
  const { part } = index;
  const queries = part('queries');
  const coded = part('recordCodes').find(({ camera }) => camera === true);
  const read = queries.find(
    (one) =>
      one.queryType === 'get' &&
      one.lifecycle !== 'retired' &&
      !one.readModel &&
      idOf(one.sourceEntity) === coded?.entityId,
  );
  if (!coded || !read) return [];
  return everyPage(index, { operationIds: [String(read.queryId)] });
};
const CODE_REFUSALS = {
  ...BUTTON_REFUSALS,
  notFound: 'That record is not here, or you cannot open it.',
  noPart:
    'This names no batch and no unit by its number, so there is nothing a code could go on. Nothing was changed.',
  notAllowed: 'You do not have the right to change the codes of this record.',
  gone: 'This code is not on this record any more. Nothing was changed.',
  removed:
    'That record was removed, so it takes no code. Restore it first, or choose another one. Nothing was changed.',
} as const;
const CODE_IN_USE = {
  taken:
    'This code is already in use here, on another record. Take it off there first. Nothing was changed.',
  numberOf:
    'This is already the number of another record here, so a scan would have to ask which. Nothing was changed.',
} as const;
const CODE_COMPARED = {
  before:
    'The code, its record and the right are asked again under the lock of the code. Whether it is the number of another record is looked for just before that.',
} as const;
const CODE_OF_PART =
  'Where the record names one batch or unit of a thing, the code is that of the batch or the unit.';
const A_PERSON_READS_IT =
  'a person reads the code from the thing in front of them';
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
/** SHOP-STOCK-1: the type whose stock is kept, where a design keeps any. */
const itemsInStock = ({
  part,
  operationsOf,
}: DesignIndex): readonly StepOffer[] => {
  const types = part('entities').flatMap(({ entityId, lifecycle }) =>
    lifecycle === 'retired' ? [] : [String(entityId)],
  );
  // No operation of the release is its right: the database asks all of it.
  return types.some(isMovementEntity)
    ? types
        .filter(
          (type) =>
            isItemEntity(type) &&
            operationsOf(type, 'updateRecordEffect').length > 0,
        )
        .map((entityId) => ({ entityId, operationIds: [], needs: 'any' }))
    : [];
};
const LOT_COMPANY: StepAsk = {
  id: 'company',
  label: 'Company',
  type: 'company',
  required: true,
  starts: 'now',
};
const LOT: StepAsk = {
  id: 'lot',
  label: 'Lot',
  type: 'choice',
  required: true,
  starts: 'empty',
  after: 'company',
};
/** LOT-TRACE-1: what every act on held stock asks and may answer. */
const HOLD_REASON: StepAsk = { ...REASON, label: 'Why', maximumLength: 300 };
const HOLD_SUPPLIER: StepAsk = {
  id: 'supplier',
  label: 'May it go back to the supplier',
  type: 'yesNo',
  required: false,
  starts: 'now',
};
const HOLD_REFUSALS = {
  ...BUTTON_REFUSALS,
  notAllowed:
    'You may not hold stock in this company. Nothing was held. The owner can tick it on a role: “May hold stock”.',
  notOpen: 'Holding stock is not open here yet. Nothing was held.',
  busy: 'Stock is being booked right now. Nothing was held. Press again.',
  already: 'It is held already. Nothing was changed.',
  changed: 'Something changed since you looked. Nothing was held.',
  said: 'Nothing was held.',
} as const;
const HOLD_UNDO = { entry: 'releaseStock' } as const;
const BEYOND_REASON: StepAsk = { ...REASON, label: 'Why', maximumLength: 300 };
const BEYOND_REFUSALS = {
  ...BUTTON_REFUSALS,
  notAllowed:
    'You may not use more than the list of stock says in this company. Nothing was written down. The owner can tick it on a role: “May use more than the list of stock says there is”.',
  notOpen:
    'Using more than the list of stock says is not open here yet. Nothing was written down.',
  changed:
    'Something changed since you looked. Nothing was written down and nothing was taken.',
  waits:
    'A stock slip of this record waits. Confirm or discard it first. Nothing was written down.',
  said: 'Nothing was written down and nothing was taken.',
} as const;
/** The record types whose lines take stock, each with its own Take. */
const takesStock = (operation: Row): StepOffer | null => {
  const host = (operation.lineStock as Row | undefined)?.host as
    Row | undefined;
  return host
    ? {
        entityId: String(host.entity),
        operationIds: [String(operation.operationId)],
      }
    : null;
};
const someTakeStock = ({ bound }: DesignIndex): boolean =>
  bound('lineStock').length > 0;
/** Where there is stock at all: its movements say what was ever here. */
const whereStockIs = ({ part }: DesignIndex): readonly string[] => {
  const types = part('entities').flatMap(({ entityId, lifecycle }) =>
    lifecycle === 'retired' ? [] : [String(entityId)],
  );
  return types.some(isMovementEntity) ? types : [];
};
const LOT_REFUSALS = {
  ...BUTTON_REFUSALS,
  itemOff:
    'The lots of this item have no expiry date in any company of yours. The owner can turn it on.',
  withheld:
    'You may not see the stock movements of this company, so its lots are not shown to you.',
  said: 'Nothing was changed.',
} as const;
const LOT_SETUP_COMPARED =
  'What it is now and what it becomes are compared before the run. Another change at that very moment is an ordinary later one, and a lot that got another day meanwhile refuses the whole list.';
const LOT_SETUP_REFUSALS = {
  ...LOT_REFUSALS,
  notOpen: 'Expiry dates of lots are not open here yet. Nothing was changed.',
} as const;
/** BOM-1: the types whose lines are added from a linked record. A fill is an
 * action of its own for each link, under the right of the type's edit. */
const fillsLines = ({
  part,
  operationsOf,
}: DesignIndex): readonly StepOffer[] =>
  part('lineFills').flatMap(({ targetEntity }) => {
    const entityId = String(targetEntity);
    const [edit] = operationsOf(entityId, 'updateRecordEffect');
    return edit
      ? [{ entityId, operationIds: [String(edit.operationId)], needs: 'any' }]
      : [];
  });
/** COPY-RECORD-1: the types a company set a copy up for. It rests on the create
 * of the type and of each kind of lines that goes along; which of them, the
 * chosen copy says, so its engine asks for exactly those. */
const copiesRecords = ({
  part,
  operationsOf,
}: DesignIndex): readonly StepOffer[] =>
  [
    ...new Set(part('recordCopies').map(({ entityId }) => String(entityId))),
  ].flatMap((entityId) => {
    const [create, ...more] = operationsOf(entityId, 'createRecordEffect');
    return create && !more.length
      ? [
          {
            entityId,
            operationIds: [String(create.operationId)],
            needs: 'any' as const,
          },
        ]
      : [];
  });
/** MERGE-RECORDS-1: a type whose records are archived and edited by actions of
 * its own. A line belongs to its record, and a company is no record to merge. */
const mergesRecords = ({
  operationsOf,
  operationsWith,
  part,
}: DesignIndex): readonly StepOffer[] => {
  const lines = new Set(
    part('relations')
      .filter(({ ownership }) => ownership === 'parentScopedChild')
      .map(({ sourceEntity }) => String((sourceEntity as Row).targetId)),
  );
  return operationsWith('archiveRecordEffect').flatMap(
    ({ operationId, effect }) => {
      const entityId = String(((effect as Row).entity as Row).targetId);
      const [edit] = operationsOf(entityId, 'updateRecordEffect');
      return edit &&
        !lines.has(entityId) &&
        !entityId.endsWith(':entity.legal_entity')
        ? [
            {
              entityId,
              operationIds: [String(operationId), String(edit.operationId)],
            },
          ]
        : [];
    },
  );
};
/** One sentence for a missing right, another company and no such company. */
const NO_LEDGER_HERE =
  'You cannot take this ledger along. You need the right to the reports of the books in that company. No file was made.';
const NO_MONEY_HERE =
  'You cannot book this here. You need the right to write and post journals in that company. Nothing was booked.';
const BY_NAME =
  'only a person named for it does it, with a reason of their own';
/** One sentence for a missing right, another company and no such return. */
const NO_TAX_HERE =
  'You cannot file here. You need the right to read the posted books and the right to post journals in that company. Nothing was changed.';
/** What writes a journal, marks it ready and posts it, where a design has all of
 * it: the operations an act that posts one rests on. */
function writesJournal(index: DesignIndex): readonly string[] | null {
  const [post] = postsJournal(index);
  const binding = post?.documentPosting as Row | undefined;
  if (!binding) return null;
  const entityId = String((binding.header as Row).entity);
  const state = binding.state as Row;
  const line = index
    .part('relations')
    .find(({ relationId }) => relationId === (binding.lines as Row).relation)
    ?.sourceEntity as Row | undefined;
  const ready = index
    .part('stateMachines')
    .flatMap(({ entity, initialState, transitions }) =>
      (entity as Row | undefined)?.targetId === entityId
        ? (transitions as readonly Row[]).filter(
            (move) =>
              (move.fromState as Row).targetId ===
                (initialState as Row).targetId &&
              (move.toState as Row).targetId === state.from,
          )
        : [],
    )
    .map(({ transitionId }) => transitionId);
  const move = index
    .part('operations')
    .find(
      ({ lifecycle, effect }) =>
        lifecycle !== 'retired' &&
        ready.includes(
          ((effect as Row | undefined)?.transition as Row | undefined)
            ?.targetId,
        ),
    );
  const all = [
    index.operationsOf(entityId, 'createRecordEffect')[0],
    index.operationsOf(String(line?.targetId), 'createRecordEffect')[0],
    move,
    post,
  ];
  return all.every((one) => one !== undefined)
    ? all.map(({ operationId }) => String(operationId))
    : null;
}
/** Every type of a design whose documents are journals of the ledger. */
const postsJournal = ({ part }: DesignIndex): readonly Row[] =>
  part('operations').filter(
    ({ lifecycle, documentPosting }) =>
      lifecycle !== 'retired' &&
      (documentPosting as Row | undefined)?.engine === JOURNAL_ENGINE,
  );

/** Where a company added journals that repeat: what writes one there. */
const repeatsJournals = (index: DesignIndex): readonly StepOffer[] => {
  const writes = writesJournal(index);
  return writes
    ? index
        .part('monthlyBooks')
        .filter(({ part }) => part === 'repeatingJournal')
        .map(({ entityId }) => ({
          entityId: String(entityId),
          operationIds: writes.slice(0, 2),
        }))
    : [];
};
/** TAX-BOXES-1: a design with tax and a journal of its own: a return is filed by
 * the journal's Post, so its right is asked. */
const filesReturns = (index: DesignIndex): readonly string[] | null => {
  const [post] = postsJournal(index);
  return post && taxedDesign(index.part) ? [String(post.operationId)] : null;
};

const ONLY_A_PERSON =
  'a workflow asks a person, and only that person answers, one row at a time';
/** DOOR-1: an act on the apps of a company; its engine says who may, for every
 * row. The database asks the same again. */
const OWNER_CONNECTS = 'Only the owner of the company.';
const appAct = (
  kind: StepEngineKind,
  {
    on,
    label,
    does,
    whoMay = OWNER_CONNECTS,
    asks = [],
    reads,
    again,
    undo,
    of = PROGRAM_SOURCES.apps,
  }: Pick<StepButton, 'label' | 'does' | 'reads' | 'again' | 'undo'> & {
    readonly on?: 'list';
    /** The list whose rows it is on. */
    readonly of?: string;
    readonly whoMay?: string;
    readonly asks?: readonly StepAsk[];
  },
): StepCatalogEntry =>
  engine(kind, ['record', 'state'], {
    notAStep: 'a person says it of one app at a time',
    button: {
      version: 1,
      on: on ?? { row: of },
      label,
      does,
      asks,
      whoMay,
      offered: {
        byDesign: () => [{ sourceId: of, operationIds: [], needs: 'any' }],
      },
      keys: 'derived',
      reads,
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed: 'This is not yours to do here.',
        input: 'Something filled in cannot be used. Nothing was changed.',
      },
      again,
      undo,
      compared: 'underLocks',
    },
  });
const appText = (
  id: string,
  label: string,
  maximumLength: number,
): StepAsk => ({
  id,
  label,
  type: 'text',
  required: true,
  starts: 'empty',
  maximumLength,
});

/** MAIL-1: the lists of the mail of a design that sends papers. MAIL-2: what is
 * read is there in every design. */
const ofMail =
  (sourceId: string, always = false) =>
  ({ part }: DesignIndex): readonly StepOffer[] =>
    (always && part('entities').length > 0) ||
    part('documentEmails').some(({ customerRelationId }) => customerRelationId)
      ? [{ sourceId, operationIds: [], needs: 'any' }]
      : [];
const OWNER_ONLY = 'Only the owner of the company.';
const KEEPS_MAIL: readonly StepAsk[] = [
  {
    id: 'keepDays',
    label: 'Days its mail is kept, from 30 to 3650',
    type: 'quantity',
    required: true,
    starts: 'now',
  },
  {
    id: 'roomGb',
    label: 'Room for it in gigabytes, from 1 to 1000',
    type: 'quantity',
    required: true,
    starts: 'now',
  },
  {
    id: 'startsHour',
    label: 'Workflows its mail may start in an hour, up to 500',
    type: 'quantity',
    required: true,
    starts: 'now',
  },
  {
    id: 'checkedBy',
    label:
      'The name your mail service signs its check of a sender with, if you know it',
    type: 'text',
    required: false,
    starts: 'now',
    maximumLength: 253,
  },
];
const MAY_SEND = 'Who may send that paper by email.';
const MAY_SEND_ANY = 'Who may send papers of this company by email.';
const mailText = (
  id: string,
  label: string,
  maximumLength: number,
  required = true,
): StepAsk => ({
  id,
  label,
  type: 'text',
  required,
  starts: 'now',
  maximumLength,
});
const SECRET: StepAsk = {
  id: 'password',
  label: 'Password of the mailbox',
  type: 'secret',
  required: true,
  starts: 'empty',
  maximumLength: 200,
};
const MAILBOX_WORDS: readonly StepAsk[] = [
  mailText('name', 'Name it comes from', 100, false),
  mailText('signature', 'Signature under every email', 500, false),
  mailText(
    'answersTo',
    'Answers go to, if not here',
    EMAIL_ADDRESS_MAXIMUM,
    false,
  ),
  {
    id: 'dayLimit',
    label: 'Emails a day at most, up to 1500',
    type: 'quantity',
    required: true,
    starts: 'now',
  },
];
const MAIL_REFUSALS = {
  ...BUTTON_REFUSALS,
  notAllowed: 'This is not yours to do here.',
  input: 'Something filled in cannot be used. Nothing was changed.',
  closed:
    'Mailboxes cannot be connected here yet: this server has no key to seal a password with. Nothing was changed.',
} as const;
/** An act of the mail engine; its engine alone says who may, for every row. */
const mailAct = (
  kind: StepEngineKind,
  sourceId: string,
  {
    on,
    label,
    does,
    whoMay,
    always,
    asks = [],
    reads,
    again,
    undo,
    ...more
  }: Pick<StepButton, 'label' | 'does' | 'reads' | 'again' | 'undo'> &
    Pick<StepCatalogEntry, 'onlyByYes' | 'also'> & {
      readonly on?: 'list';
      /** MAIL-2: also where the design sends nothing. */
      readonly always?: true;
      readonly whoMay: string;
      readonly asks?: readonly StepAsk[];
    },
): StepCatalogEntry =>
  engine(kind, ['record', 'state'], {
    notAStep: 'a person says it of one mailbox, email or address at a time',
    ...more,
    button: {
      version: 1,
      on: on ?? { row: sourceId },
      label,
      does,
      asks,
      whoMay,
      offered: { byDesign: ofMail(sourceId, always) },
      keys: 'derived',
      reads,
      refusals: MAIL_REFUSALS,
      again,
      undo,
      compared: 'underLocks',
    },
  });

/** On the pages of the types a row can stand for, and on a list of the rows
 * themselves; the right is of what each row names. */
const answersWorkflows =
  (sourceId: string, of: 'acted' | 'started') =>
  ({ design }: DesignIndex): readonly StepOffer[] => {
    const types = flowTypes(design)[of];
    return types.length
      ? [
          { sourceId, operationIds: [], needs: 'any' },
          ...types.map((entityId) => ({
            entityId,
            operationIds: [],
            needs: 'any' as const,
          })),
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
  closed: 'Answering a workflow or an app is not open in this company yet.',
} as const;
/** MADE-COST-1: where a type's cost is gathered, by the operation of its act. */
const gatheredCost =
  (act: GatheredCostAct) =>
  (index: DesignIndex): readonly StepOffer[] =>
    index.bound('gatheredCost').flatMap(({ operationId, gatheredCost }) => {
      const binding = gatheredCost as Row;
      return binding.act === act
        ? [
            {
              entityId: String(binding.entityId),
              operationIds: [String(operationId)],
            },
          ]
        : [];
    });
/** Every record type that stands for a unit in stock: what hands it over moves
 * that piece. With the actions that post a stock document. */
const unitsInStock = (index: DesignIndex): readonly StepOffer[] => {
  const moves = makesMoves(index);
  if (!moves) return [];
  const units = index.bound('documentPosting').flatMap((one) => {
    const { effect, header } = one.documentPosting as Row;
    return effect === 'transfer'
      ? [[String((header as Row).entity), String(one.operationId)] as const]
      : [];
  });
  return [...new Map(units)].map(([entityId, operationId]) => ({
    entityId,
    operationIds: [operationId, ...moves.operationIds],
  }));
};
/**
 * STOCK-ADD-1: goods are put in or taken off by hand. Every ask is a must, and
 * is drawn only while it has more than one possible answer: its engine closes
 * the others and fills them in (`stock-correct-step.ts`). The button says which
 * way, so no sign, and no "from" or "to", is asked.
 */
const correctsStock = (
  kind: 'addStock' | 'takeOffStock',
  label: string,
  does: string,
  undo: StepKind,
): StepCatalogEntry =>
  engine(kind, ['record', 'figures'], {
    notAStep: 'a person says how many',
    onlyByYes: 'posts',
    also: ['movesStock'],
    button: {
      version: 1,
      on: 'record',
      label,
      does: `${does} It asks for the number, and for nothing that has one possible answer: the one place, the unit of the product and today are filled in. The rights, the closed days and the rules of the company are those of an ordinary stock document, which it makes and posts.`,
      asks: [
        {
          id: 'company',
          label: 'Company',
          type: 'company',
          required: true,
          starts: 'now',
        },
        {
          id: 'item',
          label: 'Product',
          type: 'record',
          required: true,
          starts: 'now',
        },
        {
          id: 'number',
          label: 'Lot or serial number',
          type: 'text',
          required: true,
          starts: 'empty',
          maximumLength: 80,
          after: 'item',
        },
        {
          id: 'quantity',
          label: 'How many',
          type: 'quantity',
          required: true,
          starts: 'empty',
        },
        {
          id: 'place',
          label: 'Place',
          type: 'record',
          required: true,
          starts: 'empty',
        },
        {
          id: 'reason',
          label: 'Reason',
          type: 'choice',
          required: true,
          starts: 'empty',
          written: true,
        },
        {
          id: 'happened',
          label: 'What happened',
          type: 'text',
          required: true,
          starts: 'empty',
          maximumLength: 500,
        },
        {
          id: 'cost',
          label: 'What one costs',
          type: 'text',
          required: true,
          starts: 'empty',
          maximumLength: 40,
        },
      ],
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
      company: { ask: 'company' },
      reads: [
        'which product, where, and how many are there now and then',
        'what it books, where the company keeps its stock in the books',
      ],
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed:
          'You do not have the right to correct the stock of this company.',
        changed:
          'Something changed since you looked. Look again, then confirm. Nothing was changed.',
        refused: 'This cannot be done as it stands. Nothing was changed.',
      },
      again: 'A second press of the same form changes nothing.',
      undo: { entry: undo },
      compared: 'underLocks',
      keys: 'derived',
    },
  });
const EQUIPMENT_REFUSALS = {
  ...BUTTON_REFUSALS,
  notAllowed:
    'You need the rights to move stock, to see what stock costs, and to set up or dispose of fixed assets. Nothing was changed.',
  changed:
    'Something changed since you looked. Look again, then confirm. Nothing was changed.',
  refused: 'This cannot be done as it stands. Nothing was changed.',
} as const;
/** WEAR-1: where a design keeps an asset register: every type, for the company is
 * always chosen. It rests on the operation that puts an asset in service. */
const keepsAssets = (index: DesignIndex): readonly StepOffer[] => {
  const operationIds = index
    .operationsWith('registeredCapabilityEffect')
    .filter(
      ({ effect }) =>
        ((effect as Row).capability as Row | undefined)?.targetId ===
        FIXED_ASSET_CAPABILITY_IDS.register,
    )
    .map(({ operationId }) => String(operationId));
  return operationIds.length
    ? index
        .part('entities')
        .filter(({ lifecycle }) => lifecycle !== 'retired')
        .map(({ entityId }) => ({ entityId: String(entityId), operationIds }))
    : [];
};
const NO_ASSETS_HERE =
  'You need the right to set up fixed assets in this company. Nothing was changed.';
const COST_DAY: StepAsk = {
  id: 'day',
  said: 'states',
  label: 'Up to and on which day',
  type: 'day',
  required: true,
  starts: 'now',
};
const COST_REFUSALS = {
  ...BUTTON_REFUSALS,
  notAllowed:
    'You need the rights to put into stock what this makes, and to add costs to stock. Nothing was posted.',
  refused: 'The books refused it. Nothing was posted.',
  notNow: 'This cannot be booked as it stands. Nothing was posted.',
  nothing: 'There is nothing to book here now.',
  changed:
    'The cost of this record changed since you looked. Look again, then confirm. Nothing was posted.',
} as const;

const LOOKED_AFTER =
  'a person looks after the clocks, one at a time, and no rule or workflow does';
/** On a list of the clocks; who may is the engine's to say for each row. */
const looksAfter = ({ part }: DesignIndex): readonly StepOffer[] =>
  part('workflows').length
    ? [{ sourceId: CLOCK_SOURCE, operationIds: [], needs: 'any' }]
    : [];
/** ROLE-OUTLIVES-2: a role is taken away on the list also after the last workflow
 * is gone, so its button is there as long as the list is. */
const givesRole = (index: DesignIndex): readonly StepOffer[] =>
  index
    .part('surfaces')
    .some(
      (surface) =>
        (surface as { list?: { source?: { sourceId?: string } } }).list?.source
          ?.sourceId === CLOCK_SOURCE,
    )
    ? [{ sourceId: CLOCK_SOURCE, operationIds: [], needs: 'any' }]
    : looksAfter(index);
const CLOCK_REFUSALS = {
  ...BUTTON_REFUSALS,
  notFound: 'This workflow is not here for you to look after.',
  notAllowed:
    'Only who may stop a run, and whoever looks after this workflow, can do this. They also need an account of their own in this company.',
  noCalendar:
    'This company has no time zone yet, so no time can be set. Set it on the company first.',
  noClock:
    'A clock cannot start this workflow: it starts by something else. To let a clock start it, change how it starts in Customize.',
  notYours:
    'A clock goes on in the name of whoever set it, so only they can let it go on. Set the clock yourself, and it is yours.',
} as const;

const ask = (
  id: string,
  label: string,
  type: StepAskType,
  more: Partial<StepAsk> = {},
): StepAsk => ({ id, label, type, required: false, starts: 'empty', ...more });
const NEEDED = { required: true } as const;
const STATEMENT_COMPANY = ask('company', 'Company', 'company', {
  ...NEEDED,
  starts: 'now',
});
const STATEMENT_ACCOUNT = ask('account', 'Account', 'choice', {
  ...NEEDED,
  starts: 'now',
  after: 'company',
});
const STATEMENT_CURRENCY = ask('currency', 'Currency', 'text', {
  ...NEEDED,
  starts: 'now',
  maximumLength: 3,
});
const BALANCES = [
  ask('opening', 'Balance at the start', 'text', { maximumLength: 30 }),
  ask('closing', 'Balance at the end', 'text', { maximumLength: 30 }),
] as const;
const NO_STATEMENTS_HERE =
  'You do not have the right to bring in statements in that company.';
const STATEMENT_REFUSALS = {
  ...BUTTON_REFUSALS,
  notAllowed: NO_STATEMENTS_HERE,
  notFound: NO_STATEMENTS_HERE,
  changed:
    'Somebody changed the lines of this account since you read this. Read it again. Nothing was done.',
  refused: 'The books refused it. Nothing was done.',
} as const;
const statementEntry = (
  kind: StepEngineKind,
  button: Pick<
    StepButton,
    'label' | 'does' | 'asks' | 'reads' | 'again' | 'undo'
  > &
    Partial<StepButton>,
): StepCatalogEntry =>
  engine(kind, ['record', 'figures'], {
    notAStep:
      'a person reads which lines are new, and says what nobody can tell',
    button: {
      version: 1,
      on: 'record',
      offered: { byDesign: statementsAnywhere },
      // On a row its company is known; anywhere else it is asked.
      ...(button.on === undefined && {
        anywhere: true as const,
        company: { ask: 'company' },
      }),
      refusals: STATEMENT_REFUSALS,
      compared: 'underLocks',
      keys: 'form',
      ...button,
    },
  });
/** BANK-LINES-1: statements of any account that a company says has them. */
const STATEMENT_ENTRIES = {
  nameStatementAccount: statementEntry('nameStatementAccount', {
    label: 'Statement lines for an account',
    does: 'It says that an account has statements, as a bank account or a card has, or that it takes no more of them. Nothing is posted.',
    asks: [
      STATEMENT_COMPANY,
      STATEMENT_ACCOUNT,
      ask('takes', 'It takes statement lines', 'yesNo', NEEDED),
    ],
    reads: ['the accounts of what the company has and owes'],
    again: 'Saying the same again changes nothing.',
    undo: 'Say the other answer. Lines that came stay.',
  }),
  bringInStatement: statementEntry('bringInStatement', {
    label: 'Bring in a statement',
    does: 'It reads a file of a bank or of a card and keeps the lines that are not here yet. Nothing is posted to the books, and the file itself is not kept.',
    asks: [
      STATEMENT_COMPANY,
      STATEMENT_ACCOUNT,
      STATEMENT_CURRENCY,
      ask(
        'file',
        'Statement (CSV, Excel, OFX or QFX, up to 4 MB)',
        'file',
        NEEDED,
      ),
      ask('sheet', 'Sheet', 'choice'),
      ask('columns', 'Choose the columns again', 'yesNo'),
      ask('day', 'Column of the day', 'choice'),
      ask('days', 'How days are written', 'choice'),
      ask('amount', 'Column of the amount, if there is one', 'choice'),
      ask('sign', 'An amount without a minus is', 'choice'),
      ask('out', 'Or: column of money out', 'choice'),
      ask('in', 'And column of money in', 'choice'),
      ask('numbers', 'How amounts are written', 'choice'),
      ask('words', 'Column of the words', 'choice'),
      ask('words2', 'More words', 'choice'),
      ask('number', 'Column with the bank’s own number of each line', 'choice'),
      ask(
        'opening',
        'Balance at the start, or “none” if the file prints none',
        'text',
        { maximumLength: 30 },
      ),
      BALANCES[1],
      ask('again', 'Lines that look like lines that are here', 'choice'),
      ask('againBut', 'But the other way round for', 'several'),
      ask(
        'changed',
        'Lines that may be a line here with another day or amount',
        'choice',
      ),
      ask('changedBut', 'The other way round for these of them', 'several'),
      ask(
        'missing',
        'Lines that are here and that this file does not show',
        'choice',
      ),
      ask('missingBut', 'And the other way round for', 'several'),
    ],
    reads: [
      'the lines of the file, and the lines of this account that are here',
    ],
    again: 'The same file again brings nothing in twice.',
    undo: 'Take the statement back, on its row under “Statements and balances”.',
  }),
  takeStatementBack: statementEntry('takeStatementBack', {
    on: { row: BANK_STATEMENTS_SOURCE },
    label: 'Take a statement back',
    does: 'It withdraws every line that this statement brought, and puts back what it had replaced. Nothing is posted.',
    asks: [REASON],
    offered: {
      byDesign: ({ part }) => {
        const operationIds = takesStatements(part('operations'));
        return operationIds.length
          ? [
              {
                sourceId: BANK_STATEMENTS_SOURCE,
                operationIds,
                needs: 'any' as const,
              },
            ]
          : [];
      },
    },
    reads: ['its lines, and which of them something rests on'],
    again: 'A statement is taken back once.',
    undo: 'Bring the file in again.',
  }),
  startFromLines: statementEntry('startFromLines', {
    label: 'Start a reconciliation from the lines',
    does: 'It starts to compare an account with its statement, on the lines that came in for those days. Nothing is posted.',
    asks: [
      STATEMENT_COMPANY,
      STATEMENT_ACCOUNT,
      STATEMENT_CURRENCY,
      ask('from', 'First day of the statement', 'day', NEEDED),
      ask('to', 'Last day of the statement', 'day', NEEDED),
      ask('opening', 'Balance at the start', 'text', {
        ...NEEDED,
        maximumLength: 30,
      }),
      ask('closing', 'Balance at the end', 'text', {
        ...NEEDED,
        maximumLength: 30,
      }),
      ask(
        'late',
        'Lines of finished days that came later: which does this statement show?',
        'several',
      ),
    ],
    reads: ['the lines of those days, and the last reconciliation'],
    again: 'One is open for an account at a time.',
    undo: 'Discard the reconciliation. Its lines stay.',
  }),
} as const;

const matchEntry = (
  kind: StepEngineKind,
  /** The first is the one its button names itself by. */
  sourceIds: readonly [string, ...string[]],
  button: Pick<
    StepButton,
    'label' | 'does' | 'asks' | 'reads' | 'again' | 'undo'
  >,
  ticked?: TickedRows,
): StepCatalogEntry =>
  engine(kind, ['record', 'figures'], {
    onlyByYes: 'posts',
    ...(ticked && { ticked }),
    notAStep: 'a person reads what a line of a statement is tied to',
    button: {
      version: 1,
      on: { row: sourceIds[0] },
      offered: {
        byDesign: ({ part }) => {
          const operationIds = matchesLines(part('operations'));
          return operationIds.length
            ? sourceIds.map((sourceId) => ({
                sourceId,
                operationIds,
                needs: 'any' as const,
              }))
            : [];
        },
      },
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed:
          'You do not have the right to match statements in this company.',
        notFound: 'This is not there any more. Look again.',
        changed:
          'Something changed since you looked. Look again. Nothing was matched.',
        refused: 'The books refused it. Nothing was changed.',
      },
      compared: 'underLocks',
      keys: 'form',
      ...button,
    },
  });
/** BANK-MATCH-1: a line of a statement and what it stands for in the books. */
const MATCH_ENTRIES = {
  matchLine: matchEntry(
    'matchLine',
    [BANK_LINES_SOURCE, BANK_FITS_SOURCE],
    {
      label: 'Match with the books',
      does: 'It ties a line of a statement to what it stands for: entries of the books, open invoices and bills, for which it books the payment, or the same money on another account of your own, for which it books the move. A small difference is booked with it, where the company said in Customize how much and on which account.',
      asks: [
        ask('entries', 'What this line stands for', 'several', {
          starts: 'now',
        }),
        ask(
          'part',
          'More of that entry is still to come, so nothing of it is a difference',
          'yesNo',
        ),
      ],
      reads: [
        'the line, what is open in the books of its account, and the open papers it may pay',
      ],
      again: 'A line is matched once.',
      undo: 'Undo the match, on its row under “Matches with the bank”. A payment that was made with it goes too.',
    },
    {
      by: 'row',
      together: ['each'],
      most: 20,
      says: 'Each ticked line that fits exactly is matched by itself, with the payment or the move it stands for. A line that needs a look is left out, and why is said.',
    },
  ),
  undoMatch: matchEntry('undoMatch', [BANK_MATCHES_SOURCE], {
    label: 'Undo a match',
    does: 'It takes a match apart, all of it at once, and turns back in the books what was booked with it. A payment it made is taken off its papers and made void.',
    asks: [],
    reads: ['the lines and entries of the match'],
    again: 'A match is undone once.',
    undo: 'Match the line again.',
  }),
} as const;

/** BANK-LINK-1: connections that bring rows for a source. Its engine alone says who
 * may: the owner of the company, who also holds what the source asks. */
const rowsAct = (
  kind: StepEngineKind,
  {
    on,
    ...button
  }: Pick<StepButton, 'label' | 'does' | 'reads' | 'again' | 'undo'> & {
    readonly on?: 'list';
    readonly asks?: readonly StepAsk[];
  },
  more: Pick<StepCatalogEntry, 'also'> = {},
): StepCatalogEntry =>
  engine(kind, ['record', 'state'], {
    notAStep: 'the owner says it of one connection at a time',
    ...more,
    button: {
      version: 1,
      on: on ?? { row: OUTSIDE_FEEDS_SOURCE },
      asks: [],
      whoMay: 'Only the owner of the company.',
      offered: {
        byDesign: ({ part }) =>
          part('entities').some(({ entityId }) =>
            String(entityId).endsWith(':entity.legal_entity'),
          )
            ? [answers(OUTSIDE_FEEDS_SOURCE)]
            : [],
      },
      keys: 'derived',
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed: 'This is not yours to do here.',
        notFound: 'This connection is not there any more. Look again.',
        changed: 'Somebody changed it since you looked. Nothing was changed.',
        refused: 'This cannot be done now. Nothing was changed.',
        closed:
          'No service can be connected here yet. Nothing was changed. Lines come in by file as before.',
      },
      compared: 'underLocks',
      ...button,
    },
  });
const ROWS_KEY = ask('key', 'Key that may only read', 'secret', {
  ...NEEDED,
  maximumLength: 2_000,
});
const ROWS_ENTRIES = {
  connectRows: rowsAct(
    'connectRows',
    {
      on: 'list',
      label: 'Connect a service',
      does: 'It fills in a service that brings rows by itself, such as the movements of an account. It only reads, and it asks nothing before you signed it with your passkey.',
      asks: [
        ask('service', 'Service', 'choice', NEEDED),
        ask('there', 'Account there, as the service writes it', 'text', {
          ...NEEDED,
          maximumLength: 100,
        }),
        ask('account', 'Account here that it fills', 'choice'),
        ask('currency', 'Currency, such as CAD', 'text', { maximumLength: 3 }),
        ask('from', 'From which day', 'day', NEEDED),
        ask('label', 'What you call it', 'text', { maximumLength: 100 }),
        ROWS_KEY,
      ],
      reads: ['what it will read, and that it needs your passkey'],
      again:
        'A second press finds the account taken and connects nothing twice.',
      undo: { entry: 'endRows' },
    },
    { also: ['givesAccess'] },
  ),
  askRowsNow: rowsAct('askRowsNow', {
    label: 'Ask now',
    does: 'The service is asked for new rows at once and not only in some hours.',
    reads: ['when it answered last'],
    again: 'It is asked once in ten minutes at most.',
    undo: 'Nothing is to be taken back.',
  }),
  renewRowsKey: rowsAct('renewRowsKey', {
    label: 'Give a new key',
    does: 'The connection goes on with another key for the same account.',
    asks: [ROWS_KEY],
    reads: ['which connection it is and why it stands still'],
    again: 'A second press with the same form changes nothing.',
    undo: 'Give another key, or end the connection.',
  }),
  endRows: rowsAct('endRows', {
    label: 'End this connection',
    does: 'It stops at once and its key is thrown away here. Every line it brought stays.',
    reads: ['what waits for an answer, and where the key is taken away'],
    again: 'A second press finds it ended.',
    undo: 'Connect the service again.',
  }),
  rowsKeyGone: rowsAct('rowsKeyGone', {
    label: 'The key is taken away there',
    does: 'It writes down that you took the old key away at the service. The list then no longer reminds you.',
    reads: ['where the key is taken away'],
    again: 'A second press changes nothing.',
    undo: 'Nothing is to be taken back.',
  }),
  answerRow: statementEntry('answerRow', {
    on: { row: OUTSIDE_ROWS_SOURCE },
    label: 'Answer a row that waits',
    does: 'It says what becomes of a row of a connection that nobody can tell: whether it is a line that is here, or what counts where the two differ. Nothing is posted.',
    asks: [
      ask('answer', 'What is it?', 'choice', NEEDED),
      ask('more', 'The same answer for these too', 'several'),
    ],
    offered: {
      byDesign: ({ part }) => {
        const operationIds = takesStatements(part('operations'));
        return operationIds.length
          ? [
              {
                sourceId: OUTSIDE_ROWS_SOURCE,
                operationIds,
                needs: 'any' as const,
              },
            ]
          : [];
      },
    },
    reads: ['the row, and the line that is here'],
    again:
      'A row is answered once, until the service says something new of it.',
    undo: 'Take the line back by its own acts, or bring in a file.',
  }),
} as const;

/** What an act that a workflow may prepare is: harmless unless it says more. */
const nature = (
  amount: ActNature['amount'],
  more: Partial<ActNature> = {},
): ActNature => ({
  money: false,
  stock: false,
  givesRight: false,
  whole: true,
  amount,
  ...more,
});
const BY_DESIGN = { money: 'design', stock: 'design' } as const;

/** What every record type has without a button of the catalogue. A workflow may
 * prepare the first two, an app may ask for the third. */
export const RECORD_ACTS = {
  archiveRecordEffect: nature('none', {
    ...BY_DESIGN,
    takenBack: 'Restore it.',
  }),
  restoreRecordEffect: nature('none', {
    ...BY_DESIGN,
    takenBack: 'Archive it.',
  }),
  createRecordEffect: nature('record', {
    ...BY_DESIGN,
    takenBack: 'Archive it.',
  }),
} as const satisfies Readonly<Record<string, ActNature>>;
const PAY_WHO_MAY =
  'Who has the right to ask for a payment online in the company, and may open the paper.';
const PAY_REFUSALS = {
  ...BUTTON_REFUSALS,
  notAllowed: 'You do not have the right to ask for payments online here.',
  changed: 'The paper changed since you looked. Look again. Nothing was asked.',
  refused: 'This cannot be paid online now. Nothing was asked.',
} as const;
const BOOK_WHO_MAY =
  'Who has the right to ask for a payment online in the company, and there makes, issues and uses such a payment.';
const BOOK_REFUSALS = {
  ...BUTTON_REFUSALS,
  notAllowed: 'You do not have the right to book such a payment here.',
  notFound: 'This is no payment that came, or you may not see it.',
  changed:
    'The payment or its paper changed since you looked. Look again. Nothing was booked.',
  refused: 'This cannot be booked now. Nothing was booked.',
} as const;
/** PAY-ONLINE-1: a customer pays a paper online, at whatever service is connected. */
const PAY_ENTRIES = {
  payOnline: engine('payOnline', ['record', 'figures'], {
    onlyByYes: 'sends',
    notAStep: 'a person reads how much is asked for, and until when',
    button: {
      version: 1,
      on: 'record',
      label: 'Pay online',
      does: 'It has the connected payment service open a page where the customer can pay this paper, whole or in part. The link stands on the paper then; whoever has it can pay. It moves no money and books nothing: what comes is booked by a person.',
      asks: [
        ask('amount', 'How much', 'amount', { ...NEEDED, starts: 'now' }),
        ask('until', 'Open until', 'day', { ...NEEDED, starts: 'now' }),
        ask('connection', 'Which account there', 'choice', { starts: 'now' }),
      ],
      offered: {
        byDesign: ({ part }) =>
          paidOnlineTypes(part).map((entityId) => ({
            entityId,
            operationIds: [],
            needs: 'any' as const,
          })),
      },
      whoMay: PAY_WHO_MAY,
      reads: [
        'the paper and what is left to pay of it',
        'what was asked for online already, and what came',
      ],
      refusals: PAY_REFUSALS,
      again: 'One form asks once.',
      undo: { entry: 'endPayLink' },
      compared: 'underLocks',
      keys: 'derived',
    },
  }),
  endPayLink: engine('endPayLink', ['record', 'figures'], {
    notAStep: 'a person ends what a person asked for',
    button: {
      version: 1,
      on: { row: PAY_SOURCE },
      label: 'End the link',
      does: 'It has the service close the page where the customer could pay. Until the service says that it is closed, the amount counts as asked for. If somebody paid meanwhile, that is a payment that came.',
      asks: [],
      offered: {
        byDesign: ({ part }) =>
          paidOnlineTypes(part).length ? [answers(PAY_SOURCE)] : [],
      },
      whoMay: PAY_WHO_MAY,
      reads: ['the link and how it stands'],
      refusals: PAY_REFUSALS,
      again: 'A link is ended once.',
      undo: 'Ask for the payment again.',
      compared: 'underLocks',
      keys: 'derived',
    },
  }),
  bookPayment: engine('bookPayment', ['record', 'figures'], {
    onlyByYes: 'posts',
    notAStep: 'a person says whose it is and what it is used on',
    button: {
      version: 1,
      on: { row: PAY_SOURCE },
      label: 'Book it',
      does: 'It books a payment that came online, whole: it makes the payment of the customer and uses it on the paper it was asked for, as far as that goes. It waits to be brought to the bank then. What the service keeps for itself is booked with the payout.',
      asks: [
        ask('customer', 'Whose payment it is', 'record'),
        ask('kind', 'Which kind of payment', 'choice'),
        ask('use', 'Use it on the paper it was asked for', 'yesNo', {
          starts: 'now',
        }),
      ],
      offered: {
        byDesign: ({ part }) =>
          paidOnlineTypes(part).length ? [answers(PAY_SOURCE)] : [],
      },
      whoMay: BOOK_WHO_MAY,
      reads: ['what the service confirmed, and the paper as it stands'],
      refusals: BOOK_REFUSALS,
      again: 'A payment is booked once.',
      undo: 'Make the payment void on its own page. Then it waits here again.',
      compared: 'underLocks',
      keys: 'derived',
    },
  }),
  takeBackPayment: engine('takeBackPayment', ['record', 'figures'], {
    onlyByYes: 'posts',
    notAStep: 'a person reads what is made void',
    button: {
      version: 1,
      on: { row: PAY_SOURCE },
      label: 'Take back what came back',
      does: 'It follows in the books what the payment service gave back: the payment comes off its papers and is made void, and what stayed of it is booked anew on the same papers. The paper is open again for what went back. It gives no money back.',
      asks: [],
      offered: {
        byDesign: ({ part }) =>
          paidOnlineTypes(part).length ? [answers(PAY_SOURCE)] : [],
      },
      whoMay:
        'Who has the right to ask for a payment online in the company, and there makes such a payment void.',
      reads: ['what the service says went back, and the payment as it stands'],
      refusals: BOOK_REFUSALS,
      again: 'What went back is taken back once.',
      undo: 'It is not undone: the money is not here any more. If the customer pays again, that is a new payment.',
      compared: 'underLocks',
      keys: 'derived',
    },
  }),
  bringPayout: engine('bringPayout', ['record', 'figures'], {
    onlyByYes: 'posts',
    notAStep: 'a person says into which account it came',
    button: {
      version: 1,
      on: { row: PAYOUTS_SOURCE },
      label: 'Bring to the bank',
      does: 'It books that a payout of the payment service came to a bank account: all its payments at once, less what went back in it. What the service kept is booked when you match the line of the bank. It moves no money.',
      asks: [
        ask('account', 'Into which account', 'choice', {
          ...NEEDED,
          starts: 'now',
        }),
      ],
      offered: {
        byDesign: ({ part }) => {
          const operationIds = runsCapability(
            part('operations'),
            'northstar.ledger:capability.bank_deposit',
          );
          return operationIds.length && paidOnlineTypes(part).length
            ? [
                {
                  sourceId: PAYOUTS_SOURCE,
                  operationIds,
                  needs: 'any' as const,
                },
              ]
            : [];
        },
      },
      whoMay:
        'Who has the right to bring money to the bank in the company, and may see its payouts.',
      reads: [
        'the payout as the service confirmed it, and its parts in the books',
      ],
      refusals: BOOK_REFUSALS,
      again: 'A payout is brought once.',
      undo: 'Void the deposit on the page of the company. Then the payout waits again.',
      compared: 'underLocks',
      keys: 'derived',
    },
  }),
  bookPayments: engine('bookPayments', ['record', 'figures'], {
    onlyByYes: 'posts',
    notAStep: 'a person ticks what is booked',
    button: {
      version: 1,
      on: 'record',
      anywhere: true,
      company: { ask: 'company' },
      label: 'Book what came online',
      does: 'It books several payments that came online at once: all that you tick, each for its customer and on its own paper, or none of them. Only what fits its paper whole is offered.',
      asks: [
        ask('company', 'Company', 'company', { ...NEEDED, starts: 'now' }),
        ask('payments', 'What came', 'several', { starts: 'now' }),
      ],
      offered: {
        byDesign: ({ part }) =>
          paidOnlineTypes(part).length
            ? part('entities')
                .filter(({ lifecycle }) => lifecycle !== 'retired')
                .map(({ entityId }) => ({
                  entityId: String(entityId),
                  operationIds: [],
                  needs: 'any' as const,
                }))
            : [],
      },
      whoMay: BOOK_WHO_MAY,
      reads: ['what the service confirmed, and the papers as they stand'],
      refusals: BOOK_REFUSALS,
      again: 'A payment is booked once.',
      undo: 'Make a payment void on its own page. Then it waits here again.',
      compared: 'underLocks',
      keys: 'derived',
    },
  }),
} as const;

const PAPER_REFUSALS = {
  ...BUTTON_REFUSALS,
  notThere: 'This line is not there any more, or it is not yours to see.',
  there: 'This record is on that line already.',
  notOn: 'This record is on no line that you can see.',
  twice:
    'This line and this record would both count in the books. Take one of them back first.',
} as const;
/** CARD-1: whose an account is, and the papers of its lines. */
const HOLDER_ENTRIES = {
  sayHolder: statementEntry('sayHolder', {
    on: 'record',
    label: 'Whose account this is',
    does: 'It says that this record holds an account from a day on. The person whom the record names now sees the lines of that account from that day: day, words and amount, and no balance. If the record names somebody else later, nobody sees them until it is said again. It can also say that nobody holds the account from a day on, as when a card is handed back. Nothing is posted.',
    asks: [
      ask('account', 'Account', 'choice', { ...NEEDED, starts: 'now' }),
      ask('link', 'The person is the one under', 'choice', {
        ...NEEDED,
        starts: 'now',
      }),
      ask('from', 'From day', 'day', NEEDED),
    ],
    offered: { byDesign: holdsAccounts },
    reads: ['the accounts with statements, and who holds each of them'],
    again: 'An account has one holder from a day.',
    undo: { entry: 'unsayHolder' },
  }),
  unsayHolder: statementEntry('unsayHolder', {
    on: 'record',
    label: 'Take the account back',
    does: 'It takes back that this record holds an account. Its person no longer sees the lines. The lines and their papers stay.',
    asks: [ask('held', 'Account', 'choice', { ...NEEDED, starts: 'now' })],
    offered: { byDesign: holdsAccounts },
    reads: ['the accounts that this record holds'],
    again: 'It is taken back once.',
    undo: { entry: 'sayHolder' },
  }),
  tieToLine: paperEntry('tieToLine', {
    on: 'record',
    label: 'Find its line',
    does: 'It puts this record on the line of a statement it belongs to. Nothing is booked, and nothing is matched.',
    asks: [ask('line', 'Line', 'choice', { ...NEEDED, starts: 'now' })],
    offered: { byDesign: tiesToLines },
    reads: [
      'the amounts, days and words of this record, and the lines this person may see',
    ],
    again: 'A record stands on a line once.',
    undo: { entry: 'takeOffLine' },
  }),
  takeOffLine: paperEntry('takeOffLine', {
    on: 'record',
    label: 'Take it off its line',
    does: 'It takes this record off a line of a statement. The record and the line stay as they are.',
    asks: [ask('line', 'Line', 'choice', { ...NEEDED, starts: 'now' })],
    offered: { byDesign: tiesToLines },
    reads: ['the lines this record is on'],
    again: 'It is taken off once.',
    undo: { entry: 'tieToLine' },
  }),
} as const;
const ROW_REFUSALS = {
  ...BUTTON_REFUSALS,
  notAllowed:
    'You need the right to make what this makes, and to do each step of it here. Nothing was done.',
  notFound: 'This is not there any more. Look again.',
  changed: 'Something changed since you looked. Look again. Nothing was done.',
  refused: 'It was refused. Nothing was done.',
  taken: 'Somebody did this just now. Look again. Nothing was done.',
} as const;
/** BANK-RULES-1: what a company makes of a row of a source, and its undo. */
const ROW_ENTRIES = {
  makeFromRow: engine('makeFromRow', ['record', 'figures'], {
    onlyByYes: 'posts',
    notAStep: 'a person reads what is made of a row',
    button: {
      version: 1,
      on: 'row',
      label: 'Book',
      does: 'It makes of this row what one of your rules says: a record with its lines, and the steps the rule names. Where the row is a line of a statement and the record is posted on its account, the line is matched with it at once.',
      asks: [
        ask('rule', 'What it is', 'choice', { required: true, starts: 'now' }),
        ask('day', 'On which day', 'day', { required: true, starts: 'now' }),
        {
          id: 'parts',
          label: 'What it goes to',
          type: 'lines',
          most: 20,
          asks: [
            ask('to', 'To', 'text', { required: true }),
            ask('beside', 'For', 'record'),
            ask('how', 'How much', 'choice', { required: true }),
            ask('much', 'Amount or percent', 'quantity'),
          ],
        },
      ],
      offered: {
        byDesign: ({ part, operationsOf }) => rowRuleOffers(part, operationsOf),
      },
      reads: [
        'the row, your rules for it, and which of them fit',
        'what is made, line by line, and what the books answer to it',
      ],
      refusals: ROW_REFUSALS,
      again: 'A row is booked once.',
      undo: { entry: 'undoMake' },
      compared: 'underLocks',
      keys: 'derived',
    },
  }),
  bookByRules: engine('bookByRules', ['record', 'figures'], {
    onlyByYes: 'posts',
    notAStep:
      'a person reads every row that is booked and every one that is left',
    button: {
      version: 1,
      on: 'list',
      label: 'Book what the rules know',
      does: 'It goes over all rows that are not done, of this list or, on the list of all rows and their rules, of every list. Each row that exactly one of your rules fits, and that nothing else could be, is booked as that rule says, each by itself. The page shows before the yes what it books, and what it leaves and why.',
      asks: [],
      offered: {
        // Where a rule fits rows by itself, and on the list of all of them.
        byDesign: ({ part, operationsOf }) =>
          rowRuleOffers(
            (key) =>
              key === 'rowRules' ? part(key).filter(rowRuleFits) : part(key),
            operationsOf,
          ),
      },
      reads: [
        'every row that is not done, and which of your rules fit it',
        'what is open and could be one of them: entries, bills and invoices, money between your own accounts',
      ],
      refusals: ROW_REFUSALS,
      again: 'A row is booked once, whoever presses and however often.',
      undo: { entry: 'undoMake' },
      compared: 'underLocks',
      keys: 'derived',
    },
  }),
  undoMake: engine('undoMake', ['record', 'figures'], {
    onlyByYes: 'posts',
    notAStep: 'a person reads what is taken back',
    button: {
      version: 1,
      on: { row: ROW_MAKES_SOURCE },
      label: 'Undo the booking',
      does: 'It takes back in one step all that was made of a row: the match, the entry in the books on the day of the press, or the record itself. The row is then open again.',
      asks: [],
      offered: {
        // Wherever its list can stand: what a rule made is taken back also
        // when that rule, or every rule, is gone. Its engine asks the rights.
        byDesign: ({ part }) =>
          rowMakesListed(part('surfaces')) || part('rowRules').length
            ? [{ sourceId: ROW_MAKES_SOURCE, operationIds: [], needs: 'any' }]
            : [],
      },
      reads: ['what was made of the row, and what happened with it since'],
      refusals: ROW_REFUSALS,
      again: 'It is undone once.',
      undo: 'Book the row again. A rule never does that by itself.',
      compared: 'underLocks',
      keys: 'derived',
    },
  }),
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
    nature: nature('record', {
      ...BY_DESIGN,
      givesRight: 'design',
      takenBack: 'The opposite move.',
    }),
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
    nature: nature('record', {
      ...BY_DESIGN,
      givesRight: 'design',
      takenBack: 'The value of before.',
    }),
  },
  // Its button: Take. The slip is Ready, never taken: a person confirms it.
  makeSlip: {
    ...action('makeSlip', ['record', 'draft']),
    workflowMayPrepare: true,
    nature: nature('none', { takenBack: 'Discard the slip.' }),
  },
  // Its button: the one that makes a record from this one.
  makeRecord: {
    ...action('makeRecord', ['record', 'draft']),
    takesRevision: true,
    // Only a button that makes its record once (`companyRuleProblem`), and so
    // for a workflow (`proposalProblem`).
    proposable: true,
    workflowMayPrepare: true,
    nature: nature('record', {
      ...BY_DESIGN,
      takenBack: 'Archive what it made.',
    }),
  },
  // Its button: Bill lines. The invoice stays a draft unless the list
  // also issues it (`issueBill`).
  billLines: {
    ...action('billLines', ['record', 'draft']),
    takesRevision: true,
    workflowMayPrepare: true,
    nature: nature('record', {
      takenBack:
        'Archive its lines, then the draft: what it billed is free again.',
    }),
  },
  // LOST-UNIT-1B. Its button: Generate charges, for every period that is due.
  // Like `billLines` it drafts only.
  billTime: {
    ...action('billTime', ['record', 'draft']),
    takesRevision: true,
    workflowMayPrepare: true,
    nature: nature('record', {
      takenBack:
        'Archive its lines, then the draft: what it billed is free again.',
    }),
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
  // BILL-FIRST-1. A move of what an earlier step made, by its own button: with
  // its rules, and what it counts on an order.
  moveMade: {
    ...action('moveMade', ['record', 'state']),
    on: 'madeByStep',
    takesRevision: true,
  },
  // A date of what an earlier step made, copied from a date of the record.
  copyDay: {
    ...action('copyDay', ['record', 'value']),
    on: 'madeByStep',
    takesRevision: true,
  },
  // Its button: the one of the document that brings goods in, sends them back
  // or moves them.
  moveGoods: {
    ...posting('moveGoods'),
    also: ['movesStock'],
    workflowMayPrepare: true,
    nature: nature('quantity', {
      money: true,
      stock: true,
      takenBack: 'The document that moves them back.',
    }),
  },
  // Its button: Confirm on the slip.
  takeStock: {
    ...posting('takeStock'),
    also: ['movesStock'],
    workflowMayPrepare: true,
    nature: nature('quantity', {
      money: true,
      stock: true,
      takenBack: 'Put back.',
    }),
  },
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
    workflowMayPrepare: true,
    // The price of a supplier's bill may follow the goods into stock (0348).
    nature: nature('review', {
      money: true,
      stock: 'design',
      takenBack: 'Void.',
    }),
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
      inSet: true,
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
  // BOOKS-IN-1. By itself a journal is posted by the button of its own Post; here
  // it is posted in the transaction that makes it and its lines from a list.
  postJournal: {
    ...posting('postJournal'),
    family: 'engine',
    on: 'own',
    onlyByYes: 'posts',
    notAStep: 'a person reads what it posts and says yes',
    button:
      'It comes with the rows of a list. One journal is posted by the button of its own page.',
    onRow: {
      label: 'Post it with its lines',
      inSet: true,
      asks: [
        {
          id: 'entry',
          label: 'Entry number',
          type: 'text',
          required: false,
          starts: 'empty',
          maximumLength: 120,
        },
      ],
    },
  },
  // The balances of the day before the books start, whole, as one journal.
  openBooks: {
    ...posting('openBooks'),
    family: 'engine',
    on: 'own',
    onlyByYes: 'posts',
    notAStep: 'a person reads the whole list and says yes',
    button: 'It comes with the rows of a list of balances.',
    onRow: {
      label: 'Bring in as the balances when the books start',
      inSet: true,
      asks: [
        {
          id: 'what',
          label: 'What it is',
          type: 'text',
          required: false,
          starts: 'empty',
          maximumLength: 120,
        },
      ],
    },
  },
  // What the old books said at the end of each month, a journal for each.
  oldBooks: {
    ...posting('oldBooks'),
    family: 'engine',
    on: 'own',
    onlyByYes: 'posts',
    notAStep: 'a person reads the whole list and says yes',
    button: 'It comes with the rows of a list of old books by month.',
    onRow: {
      label: 'Bring in as old books, month by month',
      asks: [],
      inSet: true,
    },
  },
  // By itself an account is put by the button of the company's page; here one for
  // each row of a list. It makes no record: it acts on the company.
  putAccounts: {
    ...action('putAccounts', ['record']),
    family: 'engine',
    on: 'own',
    notAStep: 'a person says the number, name and kind of each account',
    button:
      'It comes with the rows of a list. One account is put by the button of the company’s page.',
    onRow: {
      label: 'Add an account for each row',
      inSet: true,
      asks: [
        {
          id: 'code',
          label: 'Number of the account',
          type: 'text',
          required: true,
          starts: 'empty',
          maximumLength: 32,
        },
        {
          id: 'name',
          label: 'Name of the account',
          type: 'text',
          required: true,
          starts: 'empty',
          maximumLength: 200,
        },
        {
          id: 'kind',
          label: 'Kind of account',
          type: 'choice',
          required: true,
          starts: 'empty',
          options: ACCOUNT_KIND_CHOICES,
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
  // DEMAND-1: what is likely of the ticked things, kept as ordinary records.
  keepExpected: drafting(
    'keepExpected',
    'Keep what is likely of the ticked ones as expected',
    [],
    'Each number becomes an ordinary record of the type that holds expected numbers. A number a person typed or changed stands as it is, and no earlier record is changed. Nothing is ordered, made, sent or posted.',
    (def) =>
      expectedNumbersOf(def).flatMap((one) => {
        const create = expectedCreateOf(def, one.entityId);
        return create
          ? [{ entityId: one.thingEntityId, operationIds: [create] }]
          : [];
      }),
  ),
  // DEMAND-1: how far off the numbers were, taken as the spare amount.
  takeSpare: drafting(
    'takeSpare',
    'Take what was most short as the spare amount',
    [
      {
        id: 'spare',
        label: 'Spare amount',
        type: 'quantity',
        required: true,
        starts: 'now',
      },
    ],
    'The spare amount of each ticked one becomes the number you read, in place of the one that stands there. What must be ordered counts it from then on. Nothing is ordered, sent or posted.',
    (def) => {
      const spare = spareOfNumbers(def);
      return spare
        ? [
            {
              entityId: spare.planned.thingEntityId,
              operationIds: [spare.update],
            },
          ]
        : [];
    },
    'northstar.app:act.take_spare',
  ),
  // DEMAND-1: a plan that comes true.
  takeOver: drafting(
    'takeOver',
    'Take over the numbers of the ticked plan',
    [],
    'Each expected number that is only tried in the plan becomes a real one of the person who presses, and the plan is archived. No number that stands there is changed: the newest counts. Nothing is ordered, sent or posted.',
    (def) =>
      expectedNumbersOf(def).flatMap((one) => {
        const create = expectedCreateOf(def, one.entityId);
        const { planEntityId } = one;
        return create && planEntityId !== null
          ? [
              {
                entityId: planEntityId,
                operationIds: [
                  create,
                  `${planEntityId.replace(':entity.', ':operation.')}_archive`,
                ],
              },
            ]
          : [];
      }),
    'northstar.app:act.take_over',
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
  fillInTime: engine('fillInTime', ['record', 'person', 'value'], {
    notAStep:
      'only the person whose time it is, or who may correct it, says it',
    button: {
      version: 1,
      on: { row: TIME_ENTRIES_SOURCE },
      label: 'Fill in',
      does: 'It answers what is still to be filled in on one time entry: what was done, or a reason. The hours do not change.',
      asks: [
        {
          id: 'about',
          label: 'What is to be filled in',
          type: 'choice',
          required: true,
          starts: 'now',
        },
        {
          id: 'words',
          label: 'In words',
          type: 'text',
          required: false,
          starts: 'empty',
          maximumLength: 500,
        },
        {
          id: 'picked',
          label: 'Or one of its choices',
          type: 'choice',
          required: false,
          starts: 'empty',
          after: 'about',
        },
      ],
      offered: {
        byDesign: whereAsked('clockOut', (asks) =>
          Boolean(asks.atEnd ?? asks.late ?? asks.over),
        ),
      },
      reads: ['whose time it is', 'the time', 'what is asked and the answer'],
      refusals: TIME_REFUSALS,
      again: 'A second press finds it filled in and changes nothing.',
      undo: 'What was said stays. Say more in the note of the record.',
      compared: 'underLocks',
      keys: 'form',
    },
  }),
  putBreakBack: engine('putBreakBack', ['record', 'person', 'hours'], {
    notAStep: BY_NAME,
    button: {
      version: 1,
      on: { row: TIME_ENTRIES_SOURCE },
      label: 'Count the break',
      does: 'It counts the break of one time entry as worked time again, with a reason. The hours, the labour cost and the next bill follow at once.',
      asks: [REASON],
      offered: {
        byDesign: whereAsked('correct', (asks) => Boolean(asks.breaks)),
      },
      reads: [
        'whose time it is',
        'the hours without the break and what they become',
        'what follows for hours, cost and invoices',
      ],
      refusals: {
        ...TIME_REFUSALS,
        running:
          'This clock is still running. Its break is taken off once it ends.',
        noBreak: 'No break is taken off this time.',
      },
      again: 'A second press finds the break counted and changes nothing.',
      undo: 'Remove the time and add it again: then the break is taken off anew.',
      compared: TIME_COMPARED,
      keys: 'form',
    },
  }),
  approveHours: engine('approveHours', ['record', 'person', 'hours'], {
    notAStep: BY_NAME,
    button: {
      version: 1,
      on: 'list',
      label: 'Approve hours',
      does: 'It approves the hours of one person or of several for one period. After that nobody can add, change or remove any of them until the approval is taken back.',
      asks: [
        {
          id: 'period',
          label: 'Period',
          type: 'choice',
          required: true,
          starts: 'now',
        },
        {
          id: 'people',
          label: 'Whose hours: everybody’s, or of these people',
          type: 'lines',
          most: 50,
          asks: [
            {
              id: 'person',
              label: 'Person',
              type: 'choice',
              required: true,
              starts: 'empty',
            },
          ],
        },
      ],
      offered: {
        byDesign: whereAsked('correct', (asks) => Boolean(asks.approve)),
      },
      reads: [
        'the hours of each person in the period',
        'what of them is still to be filled in',
        'who is left out, and why',
      ],
      refusals: HOURS_REFUSALS,
      again:
        'A second press finds the hours approved and approves nothing twice.',
      undo: { entry: 'takeHoursBack' },
      compared: 'underLocks',
      keys: 'form',
    },
  }),
  takeHoursBack: engine('takeHoursBack', ['record', 'person', 'hours'], {
    notAStep: BY_NAME,
    button: {
      version: 1,
      on: 'list',
      label: 'Take an approval of hours back',
      does: 'It opens the approved hours of one person for one period again, with a reason. Who approved them and why it was taken back stays readable.',
      asks: [
        {
          id: 'period',
          label: 'Period',
          type: 'choice',
          required: true,
          starts: 'now',
        },
        {
          id: 'approval',
          label: 'Whose hours of that period',
          type: 'choice',
          required: true,
          starts: 'empty',
          after: 'period',
        },
        REASON,
      ],
      offered: {
        byDesign: whereAsked('correct', (asks) =>
          Boolean(asks.approve ?? asks.wasApproved),
        ),
      },
      reads: ['whose hours and which period', 'who approved them and when'],
      refusals: HOURS_REFUSALS,
      again:
        'A second press finds the approval taken back and changes nothing.',
      undo: { entry: 'approveHours' },
      compared: 'underLocks',
      keys: 'form',
    },
  }),
  changeLink: engine('changeLink', ['record', 'value', 'figures'], {
    workflowMayPrepare: true,
    nature: nature('none', { ...BY_DESIGN, givesRight: 'design' }),
    notAStep: 'a person reads what follows from it before it changes',
    button: {
      version: 1,
      on: 'record',
      label: 'Change a link',
      does: 'It makes a link of the saved record name another one, or none. What is filled in from that link follows in the same moment.',
      asks: [
        {
          id: 'link',
          said: 'states',
          label: 'Which link',
          type: 'choice',
          required: true,
          starts: 'now',
        },
        {
          id: 'to',
          said: 'states',
          label: 'Which one it should be',
          type: 'record',
          required: false,
          starts: 'empty',
          after: 'link',
        },
        {
          id: 'empty',
          said: 'states',
          label: 'Leave it empty',
          type: 'yesNo',
          required: false,
          starts: 'empty',
        },
        {
          id: 'others',
          said: 'states',
          label: 'Change what is suggested with it too',
          type: 'yesNo',
          required: false,
          starts: 'now',
        },
      ],
      offered: { byDesign: linksThatChange },
      reads: [
        'which one the link names now and which one after',
        'the values, lines and totals that follow, as far as the person may see them',
        'customer links, papers and approvals that end with it',
        'the other links, which stay',
      ],
      refusals: {
        ...BUTTON_REFUSALS,
        unavailable: 'This link cannot be changed on a saved record.',
        notFound: 'That record does not exist, or you cannot open it.',
        notAllowed:
          'You cannot change this link. Ask somebody who may edit this record, or the owner.',
        stage: 'This link cannot be changed at the stage the record is in.',
        changed: 'Something changed since you looked. Nothing was changed.',
        already: 'It points there already. Nothing was changed.',
        rests: 'It cannot be changed now. Nothing was changed.',
        said: 'It cannot be changed now. Nothing was changed.',
      },
      again: 'A second press finds the link there already and changes nothing.',
      undo: { entry: 'changeLink' },
      compared: 'underLocks',
      keys: 'form',
    },
  }),
  fillLines: engine('fillLines', ['record', 'value', 'figures'], {
    workflowMayPrepare: true,
    nature: nature('record', BY_DESIGN),
    notAStep: 'a person reads the lines before they are added',
    button: {
      version: 1,
      on: 'record',
      label: 'Fill lines',
      does: 'It adds lines to the record from the lines of a record it is linked with, as many of each as the record says.',
      asks: [
        {
          id: 'from',
          said: 'states',
          label: 'From',
          type: 'choice',
          required: true,
          starts: 'now',
        },
      ],
      offered: { byDesign: fillsLines },
      reads: [
        'every line that will be added, and how much of each',
        'amounts that stay empty, and why',
        'the records that follow the new lines',
      ],
      refusals: {
        ...BUTTON_REFUSALS,
        stalePreview: 'The records changed. Review the lines again.',
        claimMismatch: 'The records changed. Review the lines again.',
        targetNotEmpty: 'This fill already has live lines on the record.',
        sourceAlreadyFilled:
          'These lines were already added from this source. Remove them first, or add again after the source changes.',
        unknownSourceFilled:
          'This record has lines from an earlier fill that did not record its source. Remove the lines that fill added first.',
        stateRefused: 'The record is no longer in an editable state.',
        roundsToZero: 'A nonzero quantity would round to zero.',
        nonpositiveBatch: 'The template batch must be positive.',
        missingOperand: 'A quantity needed for this fill is missing.',
        sourceUnavailable: 'The lines are unavailable for this fill.',
        unwritableTarget: 'The lines are unavailable for this fill.',
        requiresReadCommitted: 'The lines are unavailable for this fill.',
        follows: 'A record that follows these lines cannot be made.',
        leavesOut:
          'A line cannot be saved without something that is not filled in. Nothing was added.',
      },
      again:
        'The same lines are never added twice from one state of their source.',
      undo: 'Remove the lines that were added.',
      compared: 'underLocks',
      keys: 'form',
    },
  }),
  copyRecord: engine('copyRecord', ['record', 'value', 'figures'], {
    notAStep: 'a person reads the new record before it is made',
    button: {
      version: 1,
      on: 'record',
      label: 'Make a copy',
      does: 'It makes a new record of the same type, with its lines, from what this one says now. The first one is not changed. Numbers, stages, days and what must be different on each start anew; nothing that was posted, signed, paid or sent goes along.',
      asks: [
        {
          id: 'copy',
          label: 'Which copy',
          type: 'choice',
          required: true,
          starts: 'now',
        },
        {
          id: 'to',
          label: 'For which one',
          type: 'record',
          required: false,
          starts: 'empty',
          after: 'copy',
        },
        {
          id: 'name',
          label: 'What it is called',
          type: 'text',
          required: false,
          starts: 'now',
          maximumLength: 200,
        },
      ],
      offered: { byDesign: copiesRecords },
      reads: [
        'the new record and every line of it, as it will stand',
        'what differs from the first one, or from what your setup says today',
        'what starts anew, and what is left out because the person may not see it',
      ],
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed: 'You may not add this in this company.',
        doubts: 'It cannot be made like this. Nothing was made.',
        said: 'It cannot be made like this. Nothing was made.',
      },
      again:
        'The same form makes one record, however often it is sent. Another form makes another copy.',
      undo: 'Archive the new record. The first one was not changed.',
      compared: 'underLocks',
      keys: 'derived',
    },
  }),
  clockInNamed: engine('clockInNamed', ['record', 'value'], {
    notAStep: 'a person clocks in on what they do themselves',
    button: {
      version: 1,
      on: 'record',
      label: 'Clock in on something else',
      does: 'It writes down work on the record that nobody has written down yet, without a price, and starts the clock of the person who presses on it.',
      asks: [
        {
          id: 'type',
          label: 'Added to',
          type: 'choice',
          required: true,
          starts: 'now',
        },
        {
          id: 'text',
          label: 'What do you do?',
          type: 'text',
          required: true,
          starts: 'empty',
          maximumLength: 200,
        },
      ],
      offered: { byDesign: namesWork },
      reads: ['whose clock starts, and on what', 'what charges it'],
      refusals: {
        ...BUTTON_REFUSALS,
        stateRefused: 'No clock may start here at the stage this is in.',
        said: 'Time could not be recorded. Try again.',
      },
      again:
        'The same form makes one record and starts one clock, however often it is sent.',
      undo: 'Clock out. The record that was made is archived like any other.',
      compared: 'underLocks',
      keys: 'form',
    },
  }),
  customerAccess: engine('customerAccess', ['record', 'value'], {
    notAStep: 'a person confirms it with their passkey',
    also: ['givesAccess'],
    button: {
      version: 1,
      on: 'record',
      label: 'Customer access',
      does: 'It leads to the page of the sign-in where a person enrolls the customer’s contact, sends a link, asks for a signature, or takes one back, with the record and the paper filled in. It does nothing before that person confirms it there with their passkey.',
      asks: [
        {
          id: 'act',
          label: 'What do you want to do?',
          type: 'choice',
          required: true,
          starts: 'empty',
        },
        {
          id: 'on',
          label: 'For which one',
          type: 'choice',
          required: false,
          starts: 'empty',
          after: 'act',
        },
      ],
      offered: { byDesign: opensToCustomers },
      reads: ['what is offered on the record now, and for whom'],
      refusals: BUTTON_REFUSALS,
      again: 'Nothing is done here, so nothing is done twice.',
      undo: 'An invitation is revoked and a signature voided the same way.',
      compared: {
        before:
          'Nothing is written here; the page of the sign-in asks it all again.',
      },
      onward: true,
      keys: 'form',
    },
  }),
  markSent: engine('markSent', ['record', 'value'], {
    workflowMayPrepare: true,
    neverAlone: 'only whoever sent it can say that they did',
    nature: nature('none'),
    notAStep: 'a person says what they did themselves',
    button: {
      version: 1,
      on: 'record',
      label: 'Mark as sent',
      does: 'It records that a person sent the document, on which day, how and to whom. It sends nothing itself. Who may issue the document may do it.',
      asks: [
        {
          id: 'sentOn',
          said: 'states',
          label: 'Sent on',
          type: 'day',
          required: true,
          starts: 'now',
        },
        {
          id: 'way',
          said: 'states',
          label: 'How it was sent',
          type: 'choice',
          required: true,
          starts: 'empty',
        },
        {
          id: 'sentTo',
          said: 'states',
          label: 'Sent to',
          type: 'text',
          required: true,
          starts: 'empty',
          maximumLength: DOCUMENT_SEND_TO_MAXIMUM,
        },
      ],
      offered: { byDesign: documentsWeSend },
      reads: ['the document', 'the day, how, and to whom'],
      refusals: SENT_REFUSALS,
      again: 'A document that is marked already is not marked a second time.',
      undo: { entry: 'takeBackSent' },
      compared: 'underLocks',
      keys: 'form',
    },
  }),
  takeBackSent: engine('takeBackSent', ['record', 'value'], {
    workflowMayPrepare: true,
    neverAlone: 'only a person knows that it was not sent after all',
    nature: nature('none'),
    notAStep: 'a person says what they know',
    button: {
      version: 1,
      on: 'record',
      label: 'Not sent after all',
      does: 'It records that the document was not sent after all, with a reason. What was recorded before stays in its history. Who may issue the document and may see to whom it went may do it.',
      asks: [
        {
          ...REASON,
          label: 'Why it was not sent',
          maximumLength: DOCUMENT_SEND_REASON_MAXIMUM,
        },
      ],
      offered: { byDesign: documentsWeSend },
      reads: ['the document', 'the day, how, to whom, and who recorded it'],
      refusals: SENT_REFUSALS,
      again: 'What was taken back is not taken back a second time.',
      undo: { entry: 'markSent' },
      compared: 'underLocks',
      keys: 'form',
    },
  }),
  dateLot: engine('dateLot', ['record', 'value'], {
    notAStep: 'a person reads the day off the goods',
    button: {
      version: 1,
      on: 'record',
      label: 'Date of a lot',
      does: 'It says until which day a lot of the item is good, changes that day with a reason, or takes it off.',
      asks: [
        LOT_COMPANY,
        LOT,
        {
          id: 'expires',
          label: 'Good to',
          type: 'day',
          required: false,
          starts: 'now',
          after: 'lot',
        },
        {
          id: 'reason',
          label: 'Why it changes',
          type: 'text',
          required: false,
          starts: 'empty',
          maximumLength: 300,
        },
      ],
      offered: { byDesign: itemsInStock },
      company: { ask: 'company' },
      reads: [
        'the lot, how much of it is on hand and where',
        'its day now and after',
      ],
      refusals: {
        ...LOT_REFUSALS,
        denied:
          'You may not do this in this company. Nothing was changed. A lot gets its date from a person who may bring stock in there.',
        already: 'It has that day already. Nothing was changed.',
      },
      again: 'A second press finds the day there already and changes nothing.',
      undo: { entry: 'dateLot' },
      compared: 'underLocks',
      keys: 'form',
    },
  }),
  allowExpiredLot: engine('allowExpiredLot', ['record', 'value'], {
    neverAlone: 'somebody has to look at the goods',
    notAStep: 'a person looks at the goods and says why',
    button: {
      version: 1,
      on: 'record',
      label: 'Take an expired lot',
      does: 'It gives the yes of the person who presses to take so many of an expired lot, on one paper that they confirm themselves within a day. It takes nothing from stock by itself.',
      asks: [
        LOT_COMPANY,
        LOT,
        {
          id: 'quantity',
          label: 'How many',
          type: 'quantity',
          required: true,
          starts: 'empty',
        },
        { ...REASON, label: 'Why', maximumLength: 300 },
      ],
      offered: { byDesign: itemsInStock },
      company: { ask: 'company' },
      reads: [
        'the lot, how much of it is on hand and where',
        'the day it was good to',
      ],
      refusals: {
        ...LOT_REFUSALS,
        refusedHere:
          'This company does not let an expired lot go out, so there is no yes to give. Nothing was changed.',
      },
      again: 'The same form gives one yes, however often it is sent.',
      undo: 'A yes that is not used ends after a day by itself.',
      compared: 'underLocks',
      keys: 'form',
    },
  }),
  // HAND-SCREENS-1: what the page of the lots asked by hand. The database asks
  // for the owner's own hand, or the right to bring stock in, at the write.
  datesForLots: engine('datesForLots', ['record', 'value'], {
    notAStep: BY_AN_OWNER,
    button: {
      version: 1,
      on: 'record',
      label: 'Expiry dates for its lots',
      does: 'It says whether the lots of an item have an expiry date in a company. Then the day is asked when a lot comes in, the lot that ends first is offered first, and an expired one does not leave without a yes.',
      asks: [
        LOT_COMPANY,
        {
          id: 'on',
          label: 'Its lots have an expiry date',
          type: 'yesNo',
          required: false,
          starts: 'now',
          after: 'company',
        },
      ],
      ownerOnly: true,
      offered: {
        byDesign: (index) => {
          const items = new Set(
            itemsInStock(index).map(({ entityId }) => entityId),
          );
          return byItsRead((entityId) => items.has(entityId), index);
        },
      },
      company: { ask: 'company' },
      reads: ['whether its lots have a date now, and after'],
      refusals: LOT_SETUP_REFUSALS,
      again: 'A second press finds it so and changes nothing.',
      undo: { entry: 'datesForLots' },
      compared: { before: LOT_SETUP_COMPARED },
      keys: 'form',
    },
  }),
  expiredLotRule: engine('expiredLotRule', ['record', 'value'], {
    notAStep: BY_AN_OWNER,
    button: {
      version: 1,
      on: 'record',
      label: 'What happens with an expired lot',
      does: 'It says for this company whether an expired lot may leave after a yes with a reason, or not at all.',
      asks: [
        {
          id: 'expired',
          label: 'An expired lot',
          type: 'choice',
          required: true,
          starts: 'now',
        },
      ],
      ownerOnly: true,
      offered: { byDesign: onCompany },
      reads: ['what counts in this company now, and after'],
      refusals: LOT_SETUP_REFUSALS,
      again: 'A second press finds it so and changes nothing.',
      undo: { entry: 'expiredLotRule' },
      compared: { before: LOT_SETUP_COMPARED },
      keys: 'form',
    },
  }),
  dateLotsFromList: engine('dateLotsFromList', ['record', 'value'], {
    notAStep: 'a person reads the days off a list of their own',
    button: {
      version: 1,
      on: 'record',
      label: 'Dates of lots from a list',
      does: 'It gives lots on hand of this company the last day they are good, from rows copied out of a spreadsheet. A lot that has another day already refuses the whole list.',
      asks: [
        {
          id: 'rows',
          label: 'One row for each lot: item, lot, day',
          type: 'text',
          required: true,
          starts: 'empty',
          maximumLength: 60_000,
        },
      ],
      whoMay: 'a person who may bring stock into the company',
      offered: {
        byDesign: (index) =>
          itemsInStock(index).length
            ? onCompany(index).map(({ entityId }) => ({
                entityId: entityId!,
                operationIds: [],
                needs: 'any' as const,
              }))
            : [],
      },
      reads: ['every lot of the list, with its day now and after'],
      refusals: {
        ...LOT_SETUP_REFUSALS,
        denied:
          'You may not do this in this company. Nothing was changed. A lot gets its date from a person who may bring stock in there.',
      },
      again: 'A second press finds the days there already and changes nothing.',
      undo: { entry: 'dateLot' },
      compared: { before: LOT_SETUP_COMPARED },
      keys: 'form',
    },
  }),
  takesFromStock: engine('takesFromStock', ['record', 'value'], {
    notAStep: BY_AN_OWNER,
    button: {
      version: 1,
      on: 'record',
      label: 'What is to be taken from stock',
      does: 'It says for this company which kinds of record take goods from stock, in which stages, by which of their dates, and where the units they book are kept. The reports on what is still to be taken from stock read it.',
      asks: [
        {
          id: 'type',
          label: 'Kind of record',
          type: 'choice',
          required: true,
          starts: 'empty',
        },
        {
          id: 'on',
          label: 'What it needs is taken from stock',
          type: 'yesNo',
          required: false,
          starts: 'now',
          after: 'type',
        },
        {
          id: 'stages',
          label: 'Its open lines are picked in these stages',
          type: 'several',
          required: false,
          starts: 'now',
          after: 'type',
        },
        {
          id: 'by',
          label: 'By this date (empty: every open one, on any day)',
          type: 'choice',
          required: false,
          starts: 'now',
          after: 'type',
        },
        {
          id: 'places',
          label:
            'Where the units it books are kept (none: they stand under “No place known”)',
          type: 'several',
          required: false,
          starts: 'now',
          after: 'type',
        },
      ],
      ownerOnly: true,
      offered: {
        byDesign: (index) =>
          itemsInStock(index).length ? onCompany(index) : [],
      },
      reads: ['what counts for that kind of record now, and after'],
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed:
          'Only an owner says what is to be taken from stock. Nothing was changed.',
        notOpen: 'This is not open here yet. Nothing was changed.',
      },
      again: 'A second press finds it so and changes nothing.',
      undo: { entry: 'takesFromStock' },
      compared: {
        before:
          'What counts now and what will count are compared before the run. Another change at that very moment is an ordinary later one.',
      },
      keys: 'form',
    },
  }),
  // LOT-TRACE-1: from any record a company puts it on, as goods are moved to
  // another company; the item or the place of the page is filled in.
  holdStock: engine('holdStock', ['record', 'value'], {
    notAStep: 'a person says what is wrong with the goods',
    button: {
      version: 1,
      on: 'record',
      label: 'Hold stock',
      does: 'It holds a lot or serial number of a company wherever it lies, or a place with all that lies in it, with a reason. Nothing of it can leave by any way until somebody releases it. It moves nothing.',
      asks: [
        LOT_COMPANY,
        {
          id: 'item',
          label: 'Item',
          type: 'record',
          required: false,
          starts: 'now',
        },
        {
          id: 'number',
          label: 'Lot or serial number',
          type: 'text',
          required: false,
          starts: 'empty',
          maximumLength: 160,
        },
        {
          id: 'place',
          label: 'Or a whole place',
          type: 'record',
          required: false,
          starts: 'now',
        },
        HOLD_REASON,
        HOLD_SUPPLIER,
      ],
      anywhere: true,
      offered: {
        byDesign: (index) =>
          whereStockIs(index).map((entityId) => ({
            entityId,
            operationIds: [],
            needs: 'any' as const,
          })),
      },
      company: { ask: 'company' },
      whoMay:
        'a person with a role on which the company ticked “May hold stock”',
      reads: [
        'what is held, how much of it lies where, and what is reserved of it',
        'that nothing of it can leave until it is released',
      ],
      refusals: HOLD_REFUSALS,
      again: 'What is held already stays held as it is.',
      undo: HOLD_UNDO,
      compared: {
        before:
          'What is held is decided under the lock of the holds; how much lies where is read before the yes and does not change what is held.',
      },
      keys: 'form',
    },
  }),
  holdTraced: engine('holdTraced', ['record', 'value'], {
    notAStep: 'a person looks at what was found before it is stopped',
    button: {
      version: 1,
      on: { row: STOCK_TRACE_SOURCE },
      label: 'Hold',
      does: 'It holds the lot or number of a row of “Follow a number”, or every number that was found on that side of it, all in one press, with a reason. Nothing of them can leave by any way until somebody releases them.',
      asks: [
        {
          id: 'which',
          label: 'What to hold',
          type: 'choice',
          required: true,
          starts: 'now',
        },
        HOLD_REASON,
        HOLD_SUPPLIER,
      ],
      offered: {
        byDesign: (index) =>
          whereStockIs(index).length ? [answers(STOCK_TRACE_SOURCE)] : [],
      },
      whoMay:
        'a person with a role on which the company ticked “May hold stock”',
      reads: [
        'every lot and number that is held, how much of it lies where',
        'which of them are held already',
        'how many numbers of how many items it is, and how many rows name a record the person may not open',
      ],
      refusals: {
        ...HOLD_REFUSALS,
        notFollowed:
          'These goods have no lot or serial number, so they cannot be held by it. Hold the place where they lie.',
        cut: 'This is not all, so not everything can be held at once. Hold what is shown one by one, or start from a later number.',
      },
      again: 'What is held already stays held as it is.',
      undo: HOLD_UNDO,
      compared: 'underLocks',
      keys: 'form',
    },
  }),
  releaseStock: engine('releaseStock', ['record', 'value'], {
    notAStep: 'a person says why the goods are good again',
    button: {
      version: 1,
      on: { row: STOCK_HOLDS_SOURCE },
      label: 'Release',
      does: 'It lets go of a hold, or of all that one press held, with a reason. The stock can leave again. Who held it, who released it and why stay to be read.',
      asks: [
        {
          id: 'which',
          label: 'What to release',
          type: 'choice',
          required: true,
          starts: 'now',
        },
        { ...REASON, label: 'Why', maximumLength: 300 },
      ],
      offered: {
        byDesign: (index) =>
          whereStockIs(index).length ? [answers(STOCK_HOLDS_SOURCE)] : [],
      },
      whoMay:
        'a person with a role on which the company ticked “May release held stock”',
      reads: ['what is released, since when it is held, by whom and why'],
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed:
          'You may not release stock in this company. Nothing was released. The owner can tick it on a role: “May release held stock”.',
        changed:
          'It is not held any more, or not as you read it. Nothing was released.',
        already: 'It is not held any more. Nothing was released.',
        busy: 'Stock is being booked right now. Nothing was released. Press again.',
        said: 'Nothing was released.',
      },
      again: 'A second press finds it released and changes nothing.',
      undo: { entry: 'holdStock' },
      compared: 'underLocks',
      keys: 'form',
    },
  }),
  // GOODS-ODD-1: goods the list of stock does not have, and what a used thing
  // counts on one record.
  useBeyond: {
    // The slip it prepares moves stock once a person confirms it.
    ...engine('useBeyond', ['record', 'value', 'draft'], {
      notAStep: 'a person says how many were used, and why more than there are',
      button: {
        version: 1,
        on: 'record',
        label: 'Used more than the list says',
        does: 'It is for goods that were used although the list of stock does not have them all. What is there goes on an ordinary stock slip, which a person confirms as always. The rest is written down on the record at an estimated cost, with a reason, and stays on a list until somebody settles it. The rest moves no stock and is in no books.',
        asks: [
          {
            id: 'line',
            label: 'Line',
            type: 'choice',
            required: true,
            starts: 'now',
          },
          {
            id: 'used',
            label: 'How many of it were used now, all together',
            type: 'quantity',
            required: true,
            starts: 'empty',
            after: 'line',
          },
          {
            id: 'cost',
            label: 'What one costs, estimated',
            type: 'text',
            required: false,
            starts: 'now',
            maximumLength: 20,
            after: 'line',
          },
          BEYOND_REASON,
        ],
        offered: { byOperation: takesStock },
        whoMay:
          'a person with a role on which the company ticked “May use more than the list of stock says there is”, and who may take stock for the record,',
        reads: [
          'how many are there and go on a slip, and how many the list does not have',
          'what those are estimated to cost',
        ],
        refusals: BEYOND_REFUSALS,
        again: 'The same form writes it down once, however often it is sent.',
        undo: { entry: 'settleBeyond' },
        compared: 'underLocks',
        keys: 'form',
      },
    }),
    also: ['movesStock'],
  },
  settleBeyond: {
    // The slip it prepares moves stock once a person confirms it.
    ...engine('settleBeyond', ['record', 'value', 'draft'], {
      notAStep: 'a person says what became of it',
      button: {
        version: 1,
        on: { row: STOCK_USED_SOURCE },
        label: 'Settle',
        does: 'It settles goods that were used and that the list of stock did not have. They came in after all, or the list was counted wrong: then they are on the list by now, and an ordinary stock slip takes them for the record; the estimate ends when a person confirms that slip. Or they were not used, and the estimate ends at once.',
        asks: [
          {
            id: 'answer',
            label: 'What became of it',
            type: 'choice',
            required: true,
            starts: 'empty',
          },
          {
            id: 'quantity',
            label: 'How many',
            type: 'quantity',
            required: true,
            starts: 'now',
          },
          {
            id: 'number',
            label: 'Lot or serial number, where the item has one',
            type: 'text',
            required: false,
            starts: 'empty',
            maximumLength: 160,
          },
          BEYOND_REASON,
        ],
        offered: {
          byDesign: (index) =>
            someTakeStock(index) ? [answers(STOCK_USED_SOURCE)] : [],
        },
        whoMay:
          'a person with a role on which the company ticked “May use more than the list of stock says there is”',
        reads: [
          'what was used, on which record, and why',
          'whether as many are on the list now, and what is taken',
        ],
        refusals: {
          ...BEYOND_REFUSALS,
          already: 'It is settled already. Nothing was changed.',
          fromStock:
            'These goods were taken from stock, so there is nothing to settle.',
        },
        again: 'The same form settles it once, however often it is sent.',
        undo: 'A slip that is not confirmed yet can be discarded, and it stands on the list again. Said “not used” by mistake: write it down once more.',
        compared: 'underLocks',
        keys: 'form',
      },
    }),
    also: ['movesStock'],
  },
  sayWorkCost: engine('sayWorkCost', ['record', 'value', 'figures'], {
    notAStep: 'a person says what it counts on this record, and why',
    button: {
      version: 1,
      on: { row: STOCK_USED_SOURCE },
      label: 'Another cost for this record',
      does: 'It says what one of the goods that were taken for a record counts there, with a reason. Only that record counts it so. The value of the stock and the books stay as they are, and both figures are shown side by side. Left empty, the cost of the books counts again.',
      asks: [
        {
          id: 'cost',
          label: 'What one counts here (empty: as in the books)',
          type: 'text',
          required: false,
          starts: 'now',
          maximumLength: 20,
        },
        BEYOND_REASON,
      ],
      offered: {
        byDesign: (index) =>
          someTakeStock(index) ? [answers(STOCK_USED_SOURCE)] : [],
      },
      whoMay:
        'a person with a role on which the company ticked “May say another cost of used goods, for one record only”, and who may see what goods cost,',
      reads: [
        'what it cost in the books, what it counts on the record now, and what it will count',
      ],
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed:
          'You may not say another cost here. Nothing was changed. It takes the right to see what goods cost, and a role on which the owner ticked “May say another cost of used goods, for one record only”.',
        notOpen:
          'Another cost for one record is not open here yet. Nothing was changed.',
        changed: 'Something changed since you looked. Nothing was changed.',
        notTaken:
          'This was not taken from stock, so the books have no cost of it. Settle it first.',
        noOneCost:
          'The cost of these goods is not known yet, or is in two currencies, so no other one can be said. Nothing was changed.',
        already: 'It counts so already. Nothing was changed.',
        said: 'Nothing was changed.',
      },
      again: 'The same form says it once, however often it is sent.',
      undo: { entry: 'sayWorkCost' },
      compared: 'underLocks',
      keys: 'form',
    },
  }),
  mergeDuplicate: {
    ...engine('mergeDuplicate', ['record', 'value', 'figures'], {
      notAStep: 'a person looks at both records before one of them goes away',
      button: {
        version: 1,
        on: 'record',
        label: 'Merge duplicate',
        does: 'It puts away one of two records that were made for the same thing. It is archived and leads to the one that stays, and its stock moves there.',
        asks: [
          {
            id: 'other',
            label: 'The other record',
            type: 'record',
            required: true,
            starts: 'empty',
          },
          {
            id: 'stays',
            label: 'Which one stays',
            type: 'choice',
            required: true,
            starts: 'now',
          },
        ],
        offered: { byDesign: mergesRecords },
        reads: [
          'both records side by side, as far as the person may see them',
          'what is open on the one that goes away',
          'its stock and what that is worth',
          'every effect, one by one',
        ],
        refusals: {
          ...BUTTON_REFUSALS,
          unavailable: 'Records of this type cannot be merged.',
          notFound: 'That record does not exist, or you cannot open it.',
          sameRecord: 'Choose another record: this is the same one.',
          otherCompany:
            'These records belong to different companies, so they cannot be merged.',
          archived:
            'This record is archived. Restore it first if it still has to be merged.',
          keepArchived:
            'The record that would stay is archived. Restore it or choose another one.',
          mergedElsewhere:
            'This record was already merged into another record.',
          notAllowed:
            'You need the right to edit and to archive records of this type to merge them.',
          changed:
            'Something changed since you looked. Nothing was merged. Check the preview again.',
          stockPeriod:
            'Today is in a closed stock period, so no stock can move. Nothing was merged.',
          stockReserved:
            'Some of this stock is held for something else. Release it first. Nothing was merged.',
          stockBooks:
            "This company's books do not accept the stock move today. Check that the books are open and that every receipt of both items is posted. Nothing was merged.",
          stockApproval:
            'This much stock may only be moved with an approval, which a merge cannot ask for. Nothing was merged.',
          stage:
            'A record of this type cannot be archived at its present stage, so it cannot be merged. Nothing was merged.',
          stockRefused: 'The stock could not be moved. Nothing was merged.',
          open: 'It cannot be merged yet: something on it is not finished.',
        },
        again: 'A second press finds the record merged already and says so.',
        undo: 'Restore the record that went away. Once its stock has moved it cannot be restored; the review says so before the yes.',
        compared: {
          before:
            'Both records, what is open on them and the stock are compared again under their locks. Credits that are still owed to the customer are compared before that only.',
        },
        keys: 'form',
      },
    }),
    also: ['movesStock', 'posts'],
  },
  // CODE-FLOW-1: the answers to a company's own workflow. None of them is ever
  // a step, a company rule's or a workflow's own: only a person's yes says yes.
  // ASK-PERSON-1: the answer to a question that something that runs asked.
  answerAsk: engine('answerAsk', ['record', 'value'], {
    notAStep: 'a question waits for one person, who answers it by hand',
    button: {
      version: 1,
      on: { row: WORKFLOW_OPEN_SOURCE },
      label: 'Answer',
      does: 'It gives the answer to a question that the assistant of somebody asked this person. The assistant goes on with it. It is never a yes to anything that the assistant has planned. Of a message it only says that this person has read it.',
      asks: [
        {
          id: 'how',
          label: 'How it went',
          type: 'choice',
          required: true,
          starts: 'now',
        },
        {
          id: 'pick',
          label: 'Your choice',
          type: 'choice',
          required: false,
          starts: 'empty',
        },
        {
          id: 'day',
          label: 'The day',
          type: 'day',
          required: false,
          starts: 'empty',
        },
        // Typed as a number, 0 with them: `quantity` begins above nothing.
        {
          id: 'number',
          label: 'Your number',
          type: 'text',
          required: false,
          starts: 'empty',
          maximumLength: 40,
        },
        {
          id: 'answer',
          label: 'Your answer',
          type: 'text',
          required: false,
          starts: 'empty',
          maximumLength: 4_000,
        },
        {
          id: 'why',
          label: 'If not: why, or who should',
          type: 'text',
          required: false,
          starts: 'empty',
          maximumLength: 240,
        },
      ],
      offered: {
        byDesign: () => [
          { sourceId: WORKFLOW_OPEN_SOURCE, operationIds: [], needs: 'any' },
        ],
      },
      whoMay: 'the person who was asked',
      keys: 'derived',
      reads: ['what is asked, by whose assistant', 'the answer as it is given'],
      refusals: {
        ...BUTTON_REFUSALS,
        notFound: 'This is not here for you to answer.',
        notAllowed: 'This is not here for you to answer.',
        refused: 'It can no longer be answered. You need do nothing.',
        closed: 'Answering a question is not open in this company yet.',
      },
      again: 'A second press finds it answered and changes nothing.',
      undo: 'An answer that was given is not changed. Tell who asked.',
      compared: 'underLocks',
    },
  }),
  sayYes: engine('sayYes', ['record', 'state', 'draft', 'figures'], {
    notAStep: ONLY_A_PERSON,
    // Whatever the act itself pays, posts or sends, its own review says it.
    onlyByYes: 'posts',
    button: {
      version: 1,
      on: { row: WORKFLOW_OPEN_SOURCE },
      label: 'Say yes',
      does: 'It does what a workflow of yours has prepared or an app of yours asks for: the person reads the act’s own review, with its figures as they are now, and does it by their own press and with their own rights. It is a press, not an approval.',
      asks: [],
      rightsByRow: true,
      offered: { byDesign: answersWorkflows(WORKFLOW_OPEN_SOURCE, 'acted') },
      keys: 'derived',
      reads: [
        'which workflow has prepared it or which app asks, and what it says',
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
      does: 'It says no to the workflow or the app that asks. Nothing is done, and a workflow goes on with that answer.',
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
      reads: [
        'which workflow has prepared it or which app asks, and what it says',
      ],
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
  // START-1: the clock of a workflow is a row that a person looks after.
  setClock: engine('setClock', ['record', 'state'], {
    notAStep: LOOKED_AFTER,
    onlyByYes: 'posts',
    button: {
      version: 1,
      on: { row: CLOCK_SOURCE },
      label: 'Set the clock',
      does: 'It says when a workflow of your own starts by itself: on which days and at what time, in the company’s time zone. It then works with the rights of whoever set the clock, as they are on that day, within what was approved for the workflow. Another clock of the same workflow ends.',
      asks: [
        {
          id: 'days',
          label: 'Days',
          type: 'choice',
          required: true,
          starts: 'now',
        },
        {
          id: 'at',
          label: 'Time, such as 07:00',
          type: 'text',
          required: true,
          starts: 'now',
          maximumLength: 5,
        },
        {
          id: 'from',
          label: 'From this day on',
          type: 'day',
          required: false,
          starts: 'empty',
        },
        {
          id: 'late',
          label: 'If the server was down then',
          type: 'choice',
          required: true,
          starts: 'now',
        },
        {
          id: 'overlap',
          label: 'If the last one still runs',
          type: 'choice',
          required: true,
          starts: 'now',
        },
      ],
      rightsByRow: true,
      offered: { byDesign: looksAfter },
      keys: 'derived',
      reads: [
        'which workflow it is and what became of its last time',
        'the next three times, in the company’s time zone',
      ],
      refusals: CLOCK_REFUSALS,
      again: 'A second press finds the clock set and changes nothing.',
      undo: { entry: 'holdClock' },
      compared: 'underLocks',
    },
  }),
  // MAIL-2, BILL-IN-1: a workflow begins that an email, at which mailbox, or a
  // handed-in file may start.
  startAtMailbox: engine('startAtMailbox', ['record', 'state'], {
    notAStep: LOOKED_AFTER,
    onlyByYes: 'posts',
    button: {
      version: 1,
      on: { row: CLOCK_SOURCE },
      label: 'Let it begin',
      does: 'It says at which mailbox of the company an email starts a workflow of your own, or that a file somebody hands in starts it. It then works with the rights of whoever said so, as they are on that day, within what was approved for the workflow. Another start of the same workflow ends.',
      asks: [
        {
          id: 'mailbox',
          label: 'Mailbox',
          type: 'choice',
          required: true,
          starts: 'now',
        },
      ],
      rightsByRow: true,
      offered: { byDesign: looksAfter },
      keys: 'derived',
      reads: ['which workflow it is and which mailboxes you read'],
      refusals: CLOCK_REFUSALS,
      again: 'A second press finds it chosen and changes nothing.',
      undo: { entry: 'holdClock' },
      compared: 'underLocks',
    },
  }),
  startNow: engine('startNow', ['record', 'state'], {
    notAStep: LOOKED_AFTER,
    onlyByYes: 'posts',
    button: {
      version: 1,
      on: { row: CLOCK_SOURCE },
      label: 'Start now',
      does: 'It starts the workflow once, now, also when its clock is paused or not set. It works with the rights of whoever presses, within what was approved for the workflow.',
      asks: [],
      rightsByRow: true,
      offered: { byDesign: looksAfter },
      keys: 'derived',
      reads: ['which workflow it is and what became of its last time'],
      refusals: CLOCK_REFUSALS,
      again: 'One press starts it once, however often it is sent.',
      undo: 'Stop the run on the list of what your workflows did.',
      compared: 'underLocks',
    },
  }),
  holdClock: engine('holdClock', ['record', 'state'], {
    notAStep: LOOKED_AFTER,
    onlyByYes: 'posts',
    button: {
      version: 1,
      on: { row: CLOCK_SOURCE },
      label: 'Pause, go on or end',
      does: 'It pauses a clock, lets it go on, or ends it. What was started stays as it is, and the times in between are not made up for.',
      asks: [
        {
          id: 'what',
          label: 'What should happen',
          type: 'choice',
          required: true,
          starts: 'now',
        },
      ],
      rightsByRow: true,
      offered: { byDesign: looksAfter },
      keys: 'derived',
      reads: ['which clock it is, whose, and when it comes next'],
      refusals: CLOCK_REFUSALS,
      again: 'A second press finds it done and changes nothing.',
      undo: { entry: 'setClock' },
      compared: 'underLocks',
    },
  }),
  giveWorkflow: engine('giveWorkflow', ['record', 'person'], {
    notAStep: LOOKED_AFTER,
    onlyByYes: 'posts',
    button: {
      version: 1,
      on: { row: CLOCK_SOURCE },
      label: 'Give it to somebody',
      does: 'It names one person for a workflow. They are told when it fails, may let it go on, and may set, pause and end its clock. They get no right to do what the workflow does.',
      asks: [
        {
          id: 'person',
          label: 'Who looks after it',
          type: 'choice',
          required: true,
          starts: 'now',
        },
      ],
      rightsByRow: true,
      offered: { byDesign: looksAfter },
      keys: 'derived',
      reads: ['who looks after it now'],
      refusals: CLOCK_REFUSALS,
      again: 'A second press names the same person and changes nothing.',
      undo: 'Give it to somebody else.',
      compared: 'underLocks',
    },
  }),
  // PROGRAMS-ROLE-1: what a record starts works with a role of its own.
  giveWorkflowRole: engine('giveWorkflowRole', ['record', 'state'], {
    notAStep: LOOKED_AFTER,
    button: {
      version: 1,
      on: { row: CLOCK_SOURCE },
      label: 'Give it a role',
      does: 'It gives a workflow that a record starts a role that you made for programs in Customize, or takes its role away. Either counts after your passkey, not sooner. The workflow then does what it was approved for, as far as that role and whoever approved it allow.',
      asks: [
        {
          id: 'role',
          label: 'Role for the workflow',
          type: 'choice',
          required: true,
          starts: 'empty',
        },
      ],
      whoMay: OWNER_CONNECTS,
      offered: { byDesign: givesRole },
      keys: 'derived',
      reads: [
        'which role the workflow has now, what it needs, and what the role lets it read and do',
      ],
      refusals: {
        ...CLOCK_REFUSALS,
        notAllowed: 'Only an owner of the company gives a workflow a role.',
      },
      again: 'A second press chooses the same role and gives nothing more.',
      undo: { entry: 'giveWorkflowRole' },
      compared: 'underLocks',
    },
  }),
  answerFailed: engine('answerFailed', ['record', 'state'], {
    notAStep: LOOKED_AFTER,
    onlyByYes: 'posts',
    button: {
      version: 1,
      on: { row: WORKFLOW_FAILED_SOURCE },
      label: 'Go on or put away',
      does: 'It lets a run that failed go on from the step that failed, or puts it away. Nothing it did is done a second time. Where the program itself is wrong it cannot go on, and says so.',
      asks: [
        {
          id: 'what',
          label: 'What should happen',
          type: 'choice',
          required: true,
          starts: 'now',
        },
      ],
      rightsByRow: true,
      offered: {
        byDesign: ({ part }) =>
          part('workflows').length
            ? [
                {
                  sourceId: WORKFLOW_FAILED_SOURCE,
                  operationIds: [],
                  needs: 'any',
                },
              ]
            : [],
      },
      keys: 'derived',
      reads: ['which run it is, why it failed and what it did before'],
      refusals: {
        ...CLOCK_REFUSALS,
        notFound: 'This run is not here for you to look after.',
        notAllowed: 'This run is not here for you to look after.',
        changed:
          'Something changed since you looked: the run went on or was put away, or a new version is live. Nothing was done.',
      },
      again: 'A second press finds it done and changes nothing.',
      undo: 'A run that goes on can be stopped. One that was put away stays so.',
      compared: 'underLocks',
    },
  }),
  // DOOR-1: a company's own programs, each an act on the list of its apps.
  connectApp: appAct('connectApp', {
    on: 'list',
    label: 'Connect an app',
    does: 'It writes down an app that may read lists of your company. The app gets nothing by it: it needs a role of its own, your passkey and a key.',
    asks: [
      appText('name', 'Name of the app', 80),
      appText('madeBy', 'Who made it and looks after it', 120),
      appText('dataGoes', 'Where what it reads goes', 200),
    ],
    reads: ['the name, who made it, where the data goes, and what comes next'],
    again: 'A second press finds it there and makes no second one.',
    undo: { entry: 'endApp' },
  }),
  chooseAppRole: appAct('chooseAppRole', {
    label: 'What it may read',
    does: 'It gives this app a role that you made for apps in Customize. What is more than you signed before counts after your passkey, not sooner.',
    asks: [
      {
        id: 'role',
        label: 'Role for the app',
        type: 'choice',
        required: true,
        starts: 'empty',
      },
      {
        id: 'aDay',
        label: 'How many changes a day may it make by itself?',
        type: 'quantity',
        required: false,
        starts: 'now',
      },
    ],
    reads: [
      'what the app reads now, and what the role lets it read',
      'how many changes a day it may make by itself: a new app starts with 1,000; left empty: no limit',
    ],
    again: 'A second press chooses the same role and gives nothing more.',
    undo: { entry: 'chooseAppRole' },
  }),
  newAppKey: appAct('newAppKey', {
    label: 'New key',
    does: 'It makes a key for this app and shows it once. The key before it ends, now or after some days.',
    asks: [
      {
        id: 'oldKey',
        label: 'How long the old key still works',
        type: 'choice',
        required: true,
        starts: 'now',
      },
    ],
    reads: ['which app it is, and until when its old key works'],
    again: 'A second press makes no second key and shows none.',
    undo: { entry: 'endAppKeys' },
  }),
  endAppKeys: appAct('endAppKeys', {
    label: 'End its keys',
    does: 'Every key of this app ends now, also one that was to end later. Its next call is refused.',
    reads: ['which app it is, and when its key was last used'],
    again: 'A second press finds no key and changes nothing.',
    undo: 'An ended key never counts again. Make a new one.',
  }),
  turnAppOff: appAct('turnAppOff', {
    label: 'Turn off',
    does: 'The app reads and does nothing from now on, also in the middle of a call. What it did stays, and its keys stay.',
    whoMay: 'The owner of the company, and who manages its connections.',
    reads: ['which app it is, and when its key was last used'],
    again: 'A second press finds it off and changes nothing.',
    undo: { entry: 'turnAppOn' },
  }),
  turnAppOn: appAct('turnAppOn', {
    label: 'Turn on again',
    does: 'The app reads again what you signed for it, with the key it had. What was ticked since then waits for your passkey.',
    reads: ['which app it is, and since when it is off'],
    again: 'A second press finds it on and changes nothing.',
    undo: { entry: 'turnAppOff' },
  }),
  pauseApp: appAct('pauseApp', {
    of: PROGRAM_SOURCES.unusual,
    label: 'Pause',
    does: 'The app reads and does nothing from now on, also in the middle of a call. What it did stays, and its keys stay.',
    whoMay: 'The owner of the company, and who manages its connections.',
    reads: ['which app it is, and when its key was last used'],
    again: 'A second press finds it off and changes nothing.',
    undo: { entry: 'turnAppOn' },
  }),
  undoAppAct: {
    ...appAct('undoAppAct', {
      of: PROGRAM_SOURCES.did,
      label: 'Undo',
      does: 'A record that the app made is put away. Of a record that it changed, the fields get the values back that stood there before. It is done by the person, with their own right, and stands in the history as theirs.',
      whoMay:
        'The owner of the company, who also has to hold the right to do it by hand.',
      reads: [
        'what the app wrote, and what stands there now',
        'whether somebody changed it since',
      ],
      again: 'What is undone already is not undone a second time.',
      undo: 'A record that was put away can be restored on its own page. A value is typed again.',
    }),
    ticked: {
      by: 'row',
      together: ['each'],
      most: 50,
      says: 'Each ticked change is undone by itself. One that somebody worked on since is left as it is, and you are told which.',
    },
  },
  // STANDING-YES-1: what a program may have done with nobody asked, up to a limit.
  letProgramAct: appAct('letProgramAct', {
    on: 'list',
    of: PROGRAM_SOURCES.yeses,
    label: 'Let a program do something by itself',
    does: 'It writes down what one program of your company may do by itself, and up to which numbers. Nothing is allowed by it: it counts after your passkey, in Decisions.',
    asks: [
      {
        id: 'what',
        label: 'Which program, and what it may do',
        type: 'choice',
        required: true,
        starts: 'now',
        startsAnew: true,
      },
      {
        id: 'howMany',
        label: 'How many a day',
        type: 'quantity',
        required: true,
        starts: 'empty',
      },
      {
        id: 'amount',
        label: 'Counted by which amount',
        type: 'choice',
        required: false,
        starts: 'empty',
        after: 'what',
      },
      {
        id: 'currency',
        label: 'In which currency',
        type: 'choice',
        required: false,
        starts: 'empty',
        after: 'what',
      },
      {
        id: 'unit',
        label: 'Counted in which unit',
        type: 'choice',
        required: false,
        starts: 'empty',
        after: 'what',
      },
      {
        id: 'mostOne',
        label: 'The most for one',
        type: 'quantity',
        required: false,
        starts: 'empty',
      },
      {
        id: 'mostDay',
        label: 'The most for a day in all',
        type: 'quantity',
        required: false,
        starts: 'empty',
      },
      {
        id: 'fields',
        label: 'What it may fill in',
        type: 'several',
        required: false,
        starts: 'empty',
        after: 'what',
      },
      {
        id: 'reason',
        label: 'The words to give where a reason is asked',
        type: 'text',
        required: false,
        starts: 'empty',
        maximumLength: 240,
      },
      {
        id: 'leaves',
        label: 'It leaves a record alone where this says yes',
        type: 'choice',
        required: false,
        starts: 'empty',
        after: 'what',
      },
      {
        id: 'lastDay',
        label: 'Its last day',
        type: 'day',
        required: false,
        starts: 'empty',
      },
      {
        id: 'daysBack',
        label: 'Up to how many days back it may be dated',
        type: 'quantity',
        required: false,
        starts: 'empty',
      },
      {
        id: 'nextDay',
        label: 'What does not fit in a day goes on the next day',
        type: 'yesNo',
        required: false,
        starts: 'empty',
      },
      {
        id: 'waiting',
        label: 'What waits already goes as well',
        type: 'yesNo',
        required: false,
        starts: 'empty',
      },
    ],
    reads: [
      'what each program of your company prepares, and which of it stays a person’s whatever is signed, with why',
      'what works with each field it may fill in, and what the act sets off',
    ],
    again:
      'Each press writes down one more, and none of them allows anything. The newest is the one you sign.',
    undo: { entry: 'endStandingYes' },
  }),
  stopPrograms: appAct('stopPrograms', {
    on: 'list',
    of: PROGRAM_SOURCES.yeses,
    label: 'Stop all of them',
    does: 'Nothing is done by any program of this company by itself from now on. What is under way ends whole. Everything waits for people, until an owner lets them go on with their passkey, in Decisions.',
    reads: ['what each program may do by itself now, and what it did today'],
    again: 'A second press finds them stopped and changes nothing.',
    undo: 'Open Decisions and choose “Let the programs of a company go on”.',
  }),
  endStandingYes: appAct('endStandingYes', {
    of: PROGRAM_SOURCES.yeses,
    label: 'End it',
    does: 'This program does this no more by itself. What is under way ends whole, and everything after it waits for people.',
    reads: ['which program, what it may do and what it did today'],
    again: 'A second press finds it ended and changes nothing.',
    undo: 'Sign a new one.',
  }),
  endApp: appAct('endApp', {
    label: 'End',
    does: 'The app is ended for good, with all its keys. What was refused of it stays in the list.',
    reads: ['which app it is, and that it cannot come back'],
    again: 'A second press finds it ended and changes nothing.',
    undo: 'An ended app does not come back. Connect it again as a new one.',
  }),
  // MAIL-1: a company's own mailbox, and what became of its emails. Each is an act
  // of the mail engine on a list over what it lets others list.
  connectMailbox: mailAct('connectMailbox', MAIL_SOURCES.mailboxes, {
    on: 'list',
    label: 'Connect a mailbox',
    does: 'It fills in the mailbox your company sends its papers from. Nothing goes from it before you signed it with your passkey.',
    whoMay: OWNER_ONLY,
    asks: [
      mailText('address', 'Email address', EMAIL_ADDRESS_MAXIMUM),
      mailText('host', 'Mail server, for example mail.your-company.com', 253),
      {
        id: 'port',
        label: 'How it is reached',
        type: 'choice',
        required: true,
        starts: 'now',
      },
      mailText('user', 'User name', 200),
      SECRET,
      ...MAILBOX_WORDS,
    ],
    reads: ['the address, the mail server, and that it needs your passkey'],
    again: 'A second press finds it there and connects nothing twice.',
    undo: { entry: 'endMailbox' },
  }),
  connectOutlook: mailAct('connectOutlook', MAIL_SOURCES.mailboxes, {
    on: 'list',
    label: 'Connect Outlook',
    does: 'It leads to the sign-in of Microsoft, where the mailbox is chosen that your company sends its papers from. Nothing goes from it before you signed it with your passkey, and no paper before you saw a test.',
    whoMay: OWNER_ONLY,
    asks: MAILBOX_WORDS,
    reads: ['what Microsoft will ask you for, and that it needs your passkey'],
    again: 'A second press begins the sign-in anew; only the last one counts.',
    undo: { entry: 'endMailbox' },
  }),
  signInMailbox: mailAct('signInMailbox', MAIL_SOURCES.mailboxes, {
    label: 'Sign in again at Outlook',
    also: ['sends'],
    does: 'It leads to the sign-in of Microsoft for the same mailbox, which then goes on with what waits. Another mailbox does not take its place.',
    whoMay: OWNER_ONLY,
    reads: ['which mailbox it is and why it is paused'],
    again: 'A second press begins the sign-in anew.',
    undo: { entry: 'endMailbox' },
  }),
  renewMailbox: mailAct('renewMailbox', MAIL_SOURCES.mailboxes, {
    label: 'Give the new password',
    also: ['sends'],
    does: 'The mailbox goes on with a new password, with what waits. Another address or mail server is another mailbox.',
    whoMay: OWNER_ONLY,
    asks: [SECRET],
    reads: ['which mailbox it is and why it is paused'],
    again: 'A second press changes nothing.',
    undo: 'Give another password.',
  }),
  wordMailbox: mailAct('wordMailbox', MAIL_SOURCES.mailboxes, {
    label: 'Name, signature and limit',
    does: 'It changes the name an email comes from, what stands under every email, where answers go and how many may go in a day.',
    whoMay: OWNER_ONLY,
    asks: MAILBOX_WORDS,
    reads: ['what it is now and what it becomes'],
    again: 'A second press changes nothing.',
    undo: 'Change it back.',
  }),
  testMailbox: mailAct('testMailbox', MAIL_SOURCES.mailboxes, {
    label: 'Send a test',
    does: 'It sends one email with fixed words to the mailbox itself, and to nobody else.',
    whoMay: OWNER_ONLY,
    onlyByYes: 'sends',
    reads: ['to which address it goes, and how many may still go today'],
    again: 'The same press sends one test, however often it is sent.',
    undo: 'An email that went cannot be taken back.',
  }),
  seeSender: mailAct('seeSender', MAIL_SOURCES.mailboxes, {
    label: 'Say who the test is from',
    does: 'It writes down which sender you saw on the test. Papers may go from this mailbox after that, and only when it is the address of the mailbox.',
    whoMay: OWNER_ONLY,
    asks: [
      mailText(
        'sender',
        'The address the test came from',
        EMAIL_ADDRESS_MAXIMUM,
      ),
    ],
    reads: ['which mailbox it is and which address you saw'],
    again: 'A second press finds it written down and changes nothing.',
    undo: { entry: 'endMailbox' },
  }),
  takeOverMailbox: mailAct('takeOverMailbox', MAIL_SOURCES.mailboxes, {
    label: 'Take over',
    does: 'The mailbox of a person who is no longer here becomes yours. It goes on, with what waits, once you signed it with your passkey.',
    whoMay: OWNER_ONLY,
    also: ['givesAccess'],
    reads: ['who connected it'],
    again: 'A second press changes nothing.',
    undo: { entry: 'endMailbox' },
  }),
  endMailbox: mailAct('endMailbox', MAIL_SOURCES.mailboxes, {
    label: 'End this mailbox',
    does: 'Its password is thrown away and nothing goes from it any more. What waits is stopped.',
    whoMay: OWNER_ONLY,
    reads: ['how many emails wait and are stopped by it'],
    again: 'A second press finds it ended.',
    undo: 'Connect it again.',
  }),
  // MAIL-2: a mailbox that is read, and what came to it.
  readMailbox: mailAct('readMailbox', MAIL_SOURCES.mailboxes, {
    on: 'list',
    always: true,
    label: 'Read a mailbox',
    does: 'It fills in a mailbox whose mail then stands in a list here. Nothing is read before you signed it with your passkey, and nothing at the mail server is changed. It sends nothing. Its password is kept here: take a mailbox made for this alone, or a password that can only read, if your mail service has one.',
    whoMay: OWNER_ONLY,
    asks: [
      mailText('address', 'Email address', EMAIL_ADDRESS_MAXIMUM),
      mailText('host', 'Mail server, for example imap.your-company.com', 253),
      mailText('user', 'User name', 200),
      SECRET,
      ...KEEPS_MAIL,
    ],
    reads: [
      'the address, the mail server, how long mail is kept and who sees it',
    ],
    again: 'A second press finds it there and connects nothing twice.',
    undo: { entry: 'endMailbox' },
  }),
  readersOfMailbox: mailAct('readersOfMailbox', MAIL_SOURCES.mailboxes, {
    always: true,
    label: 'Who reads it',
    also: ['givesAccess'],
    does: 'It names somebody who sees everything that came to this mailbox, or takes that back.',
    whoMay: 'Only whoever connected the mailbox.',
    asks: [
      {
        id: 'person',
        label: 'Who',
        type: 'choice',
        required: true,
        starts: 'now',
      },
      {
        id: 'may',
        label: 'They read this mailbox',
        type: 'yesNo',
        required: true,
        starts: 'now',
      },
    ],
    reads: ['who reads it now'],
    again: 'A second press changes nothing.',
    undo: 'Press it again and take the name off.',
  }),
  keepMailbox: mailAct('keepMailbox', MAIL_SOURCES.mailboxes, {
    always: true,
    label: 'How long mail is kept',
    does: 'It changes how long the mail of a mailbox is kept here and how much room it has. What is over its time is taken away.',
    whoMay: OWNER_ONLY,
    asks: KEEPS_MAIL,
    reads: ['what it is now and what it becomes'],
    again: 'A second press changes nothing.',
    undo: 'Change it back. What was taken away does not come back.',
  }),
  emptyMailbox: mailAct('emptyMailbox', MAIL_SOURCES.mailboxes, {
    always: true,
    label: 'Take away what came',
    does: 'It takes away the words and files of everything that came to a mailbox that has ended.',
    whoMay: OWNER_ONLY,
    reads: ['which mailbox it is'],
    again: 'A second press finds nothing left.',
    undo: 'What is taken away does not come back here. At the mail server nothing is changed.',
  }),
  blankMail: mailAct('blankMail', MAIL_SOURCES.received, {
    always: true,
    label: 'Take its words away',
    does: 'It takes away sender, subject, text and files of an email, or of everything one sender wrote to this mailbox. That something came, and when, stays.',
    whoMay: 'Who reads this mailbox.',
    asks: [
      {
        id: 'what',
        label: 'Of what',
        type: 'choice',
        required: true,
        starts: 'now',
      },
    ],
    reads: ['which email it is, and what stays'],
    again: 'A second press changes nothing.',
    undo: 'What is taken away does not come back here. At the mail server nothing is changed.',
  }),
  mailWent: mailAct('mailWent', MAIL_SOURCES.open, {
    label: 'It went',
    does: 'It writes down that an email went, of which nobody knew. The paper counts as sent.',
    whoMay: MAY_SEND,
    reads: ['which email it is and when it was tried'],
    again: 'A second press changes nothing.',
    undo: 'Take back on the paper that it was sent.',
  }),
  mailDidNotGo: mailAct('mailDidNotGo', MAIL_SOURCES.open, {
    label: 'It did not go',
    does: 'It writes down that an email did not go, of which nobody knew. It is not sent again by itself: send a new one.',
    whoMay: MAY_SEND,
    reads: ['which email it is and when it was tried'],
    again: 'A second press changes nothing.',
    undo: 'What the mail service still says is written beside it.',
  }),
  takeBackMail: mailAct('takeBackMail', MAIL_SOURCES.open, {
    label: 'Do not send it',
    does: 'An email that still waits is stopped and never goes.',
    whoMay: MAY_SEND,
    reads: ['which email it is and what it waits for'],
    again: 'A second press changes nothing.',
    undo: 'Send a new one.',
  }),
  stopAddress: mailAct('stopAddress', MAIL_SOURCES.stops, {
    on: 'list',
    label: 'Stop an address',
    does: 'An address gets no more mail from this company, whoever sends it.',
    whoMay: MAY_SEND_ANY,
    asks: [mailText('address', 'Email address', EMAIL_ADDRESS_MAXIMUM), REASON],
    reads: ['the address and the reason'],
    again: 'A second press finds it stopped.',
    undo: { entry: 'allowAddress' },
  }),
  allowAddress: mailAct('allowAddress', MAIL_SOURCES.stops, {
    label: 'Send there again',
    does: 'A stopped address gets mail from this company again.',
    whoMay: MAY_SEND_ANY,
    asks: [REASON],
    reads: ['the address, and why it was stopped'],
    again: 'A second press changes nothing.',
    undo: { entry: 'stopAddress' },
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
  emailPaper: {
    ...engine('emailPaper', ['record', 'value'], {
      notAStep: 'a person reads the email before it goes',
      button: {
        version: 1,
        on: 'record',
        label: 'Send by email',
        does: 'It sends the customer the PDF of the document by email. The person reads the address, the words and the PDF first, and may change the address and the words; a role that may send papers sends to the address on the customer’s record only.',
        asks: EMAIL_ASKS,
        offered: { byDesign: documentsWeEmail },
        reads: [
          'the document, its customer and the customer’s address',
          'the emails it had before, and how it was sent otherwise',
          'its PDF, made when the email is read',
        ],
        refusals: {
          ...BUTTON_REFUSALS,
          unavailable: 'This document is not sent by email from here.',
          notAllowed:
            'Only somebody who may issue this document, or whose role sends its papers, can send it.',
          changed:
            'This document, its customer or its emails changed since you looked. Nothing was sent. Read it again.',
        },
        again:
          'The same form sends one email. Another form of the same document says first that one went, and is refused where one went since it was read.',
        undo: 'An email that went cannot be taken back.',
        compared: 'underLocks',
        keys: 'form',
      },
    }),
    onlyByYes: 'sends',
    workflowMayPrepare: true,
    nature: nature('receivers'),
  },
  sendReminder: {
    ...engine('sendReminder', ['record', 'value'], {
      notAStep: 'a person reads each email before it goes',
      button: {
        version: 1,
        on: 'record',
        label: 'Send a reminder',
        does: 'It sends the customer a reminder by email, with the PDF of the document, on one of the days your company chose. The person reads the address, the words and the PDF first.',
        asks: EMAIL_ASKS,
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
    workflowMayPrepare: true,
    nature: nature('receivers'),
  },
  // SOURCES-MORE-1: an answer to a request, by the approval engine's own rule.
  // A change of a record is made by the very yes that approves it, so every
  // request is answered by itself, also where several are ticked.
  approveRequest: {
    ...engine('approveRequest', ['record', 'person', 'value', 'figures'], {
      notAStep: 'a person reads what was asked and answers for it by name',
      button: {
        version: 1,
        on: { row: APPROVALS_WAITING_SOURCE },
        label: 'Approve',
        does: 'It approves what was asked for on a record. A change of the record that waits for it is made at once; an action that waits for it can then be done.',
        asks: [ANSWER_REASON],
        offered: { byDesign: () => [answers(APPROVALS_WAITING_SOURCE)] },
        whoMay: APPROVER,
        reads: [
          'what was asked, on which record and by whom',
          'the values, the line and the amount, as far as they may see them',
          'what else the action does, with its figures',
          'what the business wants looked at first',
        ],
        refusals: ANSWER_REFUSALS,
        again: 'A request that has its answer is not answered again.',
        undo: 'An answer stays. What was changed by it is changed back as any other change.',
        compared: { before: ANSWERED_BEFORE },
        keys: 'derived',
      },
    }),
    ticked: {
      by: 'row',
      together: ['each'],
      most: 20,
      says: 'Each ticked request is approved by itself, with the reason you give. A change of a record is made at once by your yes.',
    },
  },
  sendBackRequest: {
    ...engine('sendBackRequest', ['record', 'person', 'value'], {
      notAStep: 'a person reads what was asked and answers for it by name',
      button: {
        version: 1,
        on: { row: APPROVALS_WAITING_SOURCE },
        label: 'Send back',
        does: 'It says no to what was asked for on a record, with a reason. Nothing on the record changes, and it can be asked for again.',
        asks: [ANSWER_REASON],
        offered: { byDesign: () => [answers(APPROVALS_WAITING_SOURCE)] },
        whoMay: APPROVER,
        reads: [
          'what was asked, on which record and by whom',
          'the values, the line and the amount, as far as they may see them',
        ],
        refusals: ANSWER_REFUSALS,
        again: 'A request that has its answer is not answered again.',
        undo: 'An answer stays. Whoever asked can ask again.',
        compared: { before: ANSWERED_BEFORE },
        keys: 'derived',
      },
    }),
    ticked: {
      by: 'row',
      together: ['each'],
      most: 20,
      says: 'Each ticked request is sent back by itself, with the reason you give. Nothing on the records changes.',
    },
  },
  // SCAN-1: the codes of a record.
  addCode: engine('addCode', ['record', 'value'], {
    notAStep: A_PERSON_READS_IT,
    ticked: {
      by: 'row',
      together: ['each'],
      named: 'northstar.codes:act.add_code',
      says: `The code you scan or type beside each row goes on it. ${CODE_OF_PART}`,
    },
    onRow: {
      label: 'Put its code on it',
      asks: [
        {
          id: 'code',
          label: 'Code',
          type: 'text',
          takes: 'code',
          required: true,
          starts: 'empty',
          maximumLength: 120,
        },
      ],
    },
    button: {
      version: 1,
      on: 'record',
      label: 'Add a code',
      does: 'It puts a barcode, a QR code or a tag that a thing came with on this record. Scanning or typing the code then finds the record. Nothing else on the record changes.',
      asks: [
        {
          id: 'code',
          label: 'Code (scan it, or type it)',
          type: 'text',
          takes: 'code',
          required: true,
          starts: 'empty',
          maximumLength: 120,
        },
      ],
      offered: { byDesign: codedTypes(false, true) },
      reads: [
        'which code goes on which record',
        'the record it was on before, where the person may open that one',
      ],
      refusals: {
        ...CODE_REFUSALS,
        ...CODE_IN_USE,
        tooShort: 'A code has at least 3 letters or digits.',
        tooLong: 'A code has at most 120 letters or digits.',
      },
      again: 'A second press finds the code there already and changes nothing.',
      undo: { entry: 'takeOffCode' },
      compared: CODE_COMPARED,
      keys: 'derived',
    },
  }),
  makeCode: engine('makeCode', ['record', 'value'], {
    notAStep: 'its code is for a label a person puts on the thing',
    ticked: {
      by: 'row',
      together: ['each'],
      named: 'northstar.codes:act.make_code',
      says: `Each row gets a new code of its own. ${CODE_OF_PART}`,
    },
    button: {
      version: 1,
      on: 'record',
      label: 'Make a code',
      does: 'It makes a new code for this record, for a thing that came without one. Scanning or typing the code then finds the record. Nothing else on the record changes.',
      asks: [],
      offered: { byDesign: codedTypes(true, true) },
      reads: ['which record gets a code, and how many it has'],
      refusals: {
        ...CODE_REFUSALS,
        notMadeHere: 'Codes are not made here for these records.',
        has: 'This batch or unit has a code already. Print its label.',
      },
      again:
        'The same form makes one code, however often it is sent. Another press of the button makes another code.',
      undo: { entry: 'takeOffCode' },
      compared: {
        before:
          'The record and the right are asked again when the code is made. How many codes it has is only told.',
      },
      keys: 'derived',
    },
  }),
  takeOffCode: engine('takeOffCode', ['record', 'value'], {
    notAStep: A_PERSON_READS_IT,
    button: {
      version: 1,
      on: { row: LIVE_CODES_SOURCE },
      onRemoved: true,
      label: 'Take off',
      does: 'It takes one code off its record. Scanning the code then finds nothing, and it can go on another record. That it was here stays readable.',
      asks: [],
      offered: { byDesign: codedTypes() },
      reads: ['which code goes off which record'],
      refusals: CODE_REFUSALS,
      again: 'A second press finds the code off already and changes nothing.',
      undo: { entry: 'addCode' },
      compared: 'underLocks',
      keys: 'derived',
    },
  }),
  moveCode: engine('moveCode', ['record', 'value'], {
    notAStep: A_PERSON_READS_IT,
    button: {
      version: 1,
      on: { row: LIVE_CODES_SOURCE },
      onRemoved: true,
      label: 'Move to another record',
      does: 'It takes one code off this record and puts it on another one, both at once or neither. Scanning the code then finds the other record.',
      asks: [
        {
          id: 'to',
          label: 'To',
          type: 'record',
          required: true,
          starts: 'empty',
        },
      ],
      offered: { byDesign: codedTypes() },
      reads: ['which code goes from which record to which one'],
      refusals: {
        ...CODE_REFUSALS,
        ...CODE_IN_USE,
        notTo:
          'That record cannot have codes, or you may not open it or change its codes. Nothing was changed.',
        same: 'The code is on that record already. Nothing was changed.',
        ofPart:
          'This code names a batch or a unit of its record, so it cannot go to another one. Take it off and put it on again there.',
      },
      again:
        'A second press finds the code on the other record and changes nothing.',
      undo: { entry: 'moveCode' },
      compared: CODE_COMPARED,
      keys: 'derived',
    },
  }),
  // CHOICE-MEMORY-1: what people chose before is not proposed any more.
  forgetChoice: engine('forgetChoice', ['record', 'value'], {
    notAStep: A_PERSON_READS_IT,
    button: {
      version: 1,
      on: { row: REMEMBERED_SOURCE },
      label: 'Forget',
      does: 'It stops one earlier choice from being proposed when the same fields are the same. The records that have it stay as they are, and it counts again once somebody chooses it again.',
      asks: [],
      offered: { byDesign: () => [answers(REMEMBERED_SOURCE)] },
      whoMay:
        'whoever sees all records of the type and every field the choice goes by, and may change the field,',
      reads: ['which choice, for which values, how often and when it was made'],
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed:
          'You cannot forget this for the company: it takes the right to see all these records and to change this field.',
        again:
          'This was chosen again since you looked. Nothing was forgotten. Look again.',
      },
      again: 'A second press finds it forgotten already and changes nothing.',
      undo: 'Choose it again on a record: then it is proposed again.',
      compared: 'underLocks',
      keys: 'form',
    },
  }),
  // SCAN-1: an act that only opens a paper.
  openLabels: {
    ...engine('openLabels', ['record'], {
      notAStep: 'its answer is a paper, for the person who asks for it',
      button:
        'It opens the labels of several records together: put it over the ticked rows of a list. The page of one record has its labels under Files.',
    }),
    ticked: {
      by: 'row',
      together: ['each'],
      named: 'northstar.codes:act.open_labels',
      opens: 'paper',
      label: 'Print labels',
      says: 'It opens one paper with a label for each ticked row. A row that names a batch or a unit of a thing gets the label of that batch or unit. Nothing is changed, kept or sent, so it asks for no yes.',
      offered: labelledTypes,
    },
  },
  // SCAN-1: from one record on to another, and one more on a line.
  goTo: engine('goTo', ['record'], {
    notAStep: 'it opens a page, for the person who asks for it',
    button: {
      version: 1,
      on: 'record',
      label: 'Go to a linked record',
      does: 'It looks through one saved view of a list for the record that links to this one, and opens it. Where there are several, it asks which; where there is none, it says so. Nothing is changed.',
      asks: [
        {
          id: 'where',
          label: 'Look in',
          type: 'choice',
          required: true,
          starts: 'empty',
        },
        {
          id: 'which',
          label: 'Which one',
          type: 'choice',
          required: false,
          starts: 'empty',
          after: 'where',
        },
      ],
      anywhere: true,
      readsOnly: true,
      opens: true,
      offered: { byDesign: linkedLists },
      reads: ['the records of that view that link to this one'],
      refusals: {
        ...BUTTON_REFUSALS,
        none: 'No record of that view links to this one, or none you can open.',
        tooMany:
          'Many records of that view link to this one. Open the list and choose there.',
      },
      again: 'A second press looks again.',
      undo: 'There is nothing to undo.',
      compared: { before: 'Nothing is written, so nothing is compared.' },
      keys: 'form',
    },
  }),
  countLine: engine('countLine', ['record'], {
    notAStep: 'a person reads the lines before they are saved',
    button: {
      version: 1,
      on: 'record',
      label: 'Count one on the lines',
      does: 'It opens this record to be filled in, with one more on the line that has what was scanned or chosen, or a new line with 1. Nothing is saved until the person presses Save there. What stands for one unit by its number is not counted twice. It takes nothing out of stock.',
      asks: [
        {
          id: 'what',
          label: 'What',
          type: 'record',
          required: true,
          starts: 'empty',
          scanned: true,
        },
        {
          id: 'where',
          label: 'Which box of the line',
          type: 'choice',
          required: false,
          starts: 'empty',
          after: 'what',
        },
      ],
      anywhere: true,
      opens: true,
      offered: { byDesign: countedLines },
      reads: ['what the lines of this record can have'],
      refusals: {
        ...BUTTON_REFUSALS,
        noPlace: 'The lines of this record have no place for that.',
      },
      again:
        'A second press counts one more, and that too is saved only there.',
      undo: 'Nothing was saved. Leave the form, or press Undo there.',
      compared: { before: 'Nothing is written, so nothing is compared.' },
      keys: 'form',
    },
  }),
  // SCAN-1: the window that reads codes with the camera of a phone.
  openCamera: engine('openCamera', ['record'], {
    notAStep: 'it opens a window, for the person who asks for it',
    button: {
      version: 1,
      on: 'page',
      label: 'Scan with the camera',
      does: 'It opens a small window that reads codes with the camera of the phone. Each code it reads does on the page what a scanner does there. The pictures stay on the phone. Nothing is changed by opening it.',
      asks: [],
      anywhere: true,
      readsOnly: true,
      opens: true,
      window: { address: '/scan-camera', there: cameraReads },
      offered: { byDesign: cameraPages },
      reads: ['nothing: it opens at once'],
      refusals: {
        ...BUTTON_REFUSALS,
        unavailable: 'The camera reads no codes here.',
      },
      again: 'A second press opens it again.',
      undo: 'There is nothing to undo.',
      compared: { before: 'Nothing is written, so nothing is compared.' },
      keys: 'form',
    },
  }),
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
  // BOOKS-GAPS-1: the opposite of a posted journal, on a day a person names.
  turnBack: {
    ...engine('turnBack', ['record', 'figures'], {
      notAStep: 'a person reads the opposite entry and names its day',
      button: {
        version: 1,
        on: 'record',
        label: 'Turn back this journal',
        does: 'It posts the exact opposite of a posted journal, once, on a day the person names. Both entries stay in the books and name each other.',
        asks: [
          {
            id: 'day',
            said: 'states',
            label: 'On which day',
            type: 'day',
            required: true,
            starts: 'now',
          },
        ],
        offered: {
          byDesign: (index) =>
            postsJournal(index).map(({ operationId, documentPosting }) => ({
              entityId: String(
                ((documentPosting as Row).header as Row | undefined)?.entity,
              ),
              operationIds: [String(operationId)],
            })),
        },
        reads: [
          'the posted entry, its day and every line of it',
          'today at the company and the day its books are closed through',
        ],
        refusals: {
          ...BUTTON_REFUSALS,
          notAllowed:
            'You need the right to post journals here. Nothing was posted.',
          refused: 'The books refused it. Nothing was posted.',
          notPosted:
            'This journal is not in the books yet. Change it or remove it instead.',
          already:
            'This journal was turned back already. That happens once. Nothing was posted now.',
          named:
            'This journal names a day of its own to be reversed on, and it is turned back on that day.',
          closed: 'The books are closed for that day. Nothing was posted.',
          day: 'Name a day from the day of the journal up to today.',
          changed:
            'The journal changed since you read this. Read it again. Nothing was posted.',
        },
        again: 'A second press finds it turned back already and posts nothing.',
        undo: 'Write the journal again: an entry is never taken out of the books.',
        compared: 'underLocks',
        keys: 'form',
      },
    }),
    onlyByYes: 'posts',
    byAssistant: 'withYes',
    ticked: {
      by: 'row',
      together: ['each'],
      most: 20,
      says: 'The exact opposite of each ticked journal is posted on the day that is named. Each happens once.',
    },
    workflowMayPrepare: true,
    nature: nature('review', { money: true }),
  },
  // SAY-ENTRY-1: a journal that stands ready again each month (BOOKS-MONTH-1),
  // where the company added that part to its journals.
  repeat: {
    ...engine('repeat', ['record', 'figures'], {
      notAStep: 'a person says until when it repeats, and reads every line',
      button: {
        version: 1,
        on: 'record',
        label: 'Repeat this journal',
        does: 'Its lines stand ready again each month, until the last month a person names. It posts nothing.',
        asks: [
          {
            id: 'first',
            label: 'First day it repeats on',
            type: 'day',
            required: true,
            starts: 'now',
          },
          {
            id: 'last',
            label: 'Not after this day',
            type: 'day',
            required: true,
            starts: 'empty',
          },
          {
            id: 'prepared',
            label: 'Prepare each draft by itself on its day',
            type: 'yesNo',
            required: false,
            starts: 'empty',
          },
        ],
        offered: { byDesign: repeatsJournals },
        reads: ['the journal and every line of it, and what repeats already'],
        refusals: {
          ...BUTTON_REFUSALS,
          notAllowed:
            'You need the right to read and make journals here. Nothing was set up.',
          refused: 'The books refused it. Nothing was set up.',
          already: 'This journal repeats already. Change or stop that one.',
          days: 'Name a first day, and a last one after it.',
        },
        again: 'A second press finds it set up and says so.',
        undo: 'Stop it on the page of the journals that repeat.',
        compared: {
          before:
            'The lines are compared before the yes; the ledger checks accounts and sums again.',
        },
        keys: 'derived',
      },
    }),
    byAssistant: 'withYes',
  },
  // BOOKS-GAPS-1: money that went from one own account to another. It is an
  // ordinary journal of two lines, so all that knows a journal knows it.
  fitIn: engine('fitIn', ['record', 'value', 'figures'], {
    notAStep: 'a person chooses the place and reads the new plan',
    also: ['books'],
    button: {
      version: 1,
      on: 'record',
      label: 'Fit in',
      does: 'It puts this into the order of something that goes out already: a person chooses among up to five places, the least minutes more first, and reads the old and the new plan. One yes changes the order and what is booked, or nothing.',
      asks: [
        {
          id: 'place',
          label: 'Where',
          type: 'choice',
          required: true,
          starts: 'now',
        },
      ],
      offered: { byDesign: stopsToFit },
      reads: [
        'up to five places, with the minutes more, leaving and coming back',
        'where it does not fit, and why',
        'when each place is reached now and then, and what is on board',
        'what is booked now and then',
      ],
      refusals: {
        ...BUTTON_REFUSALS,
        inTrip: 'It is in a plan already. Nothing was changed.',
        missing:
          'Something of it is not known yet, so nobody can say where it fits.',
        noPlace: 'It fits nowhere as things stand.',
        doesNotHold: 'It would not hold. Nothing was changed.',
        notFree: 'What goes along is not free then. Nothing was changed.',
        noTimes:
          'What goes along cannot get other times here. Nothing was changed.',
        held: 'Somebody else is changing this at this moment. Nothing was changed. Try again.',
        tooMany:
          'There is more planned ahead than one look may work out. Nothing was changed.',
        refused: 'It cannot be changed now. Nothing was changed.',
      },
      again: 'A second press finds it in its place and changes nothing.',
      undo: 'Take it out by changing its link, and book the new times of what went out: for what it needs then.',
      compared: 'underLocks',
      keys: 'derived',
    },
  }),
  bookNewTimes: engine('bookNewTimes', ['record', 'value', 'figures'], {
    notAStep: 'a person reads which times are booked now and which then',
    also: ['books'],
    button: {
      version: 1,
      on: 'record',
      label: 'Book the new times',
      does: 'It changes what this has booked to the time from leaving to coming back, as its plan stands now: all that is booked together or nothing.',
      asks: [],
      offered: { byDesign: tripsThatBook },
      reads: [
        'when it leaves and is back',
        'what is booked now and then',
        'what does not hold even so',
      ],
      refusals: {
        ...BUTTON_REFUSALS,
        missing: 'When it is back is not known, so nothing can be booked.',
        notBooked:
          'Nothing is booked for it yet. Hold what goes along first. Nothing was changed.',
        doesNotHold: 'It would not hold. Nothing was changed.',
        notFree: 'What goes along is not free then. Nothing was changed.',
        noTimes:
          'What goes along cannot get other times here. Nothing was changed.',
        held: 'Somebody else is changing this at this moment. Nothing was changed. Try again.',
        refused: 'It cannot be changed now. Nothing was changed.',
      },
      again: 'A second press finds it booked for what it needs.',
      undo: 'Change the plan back and press it again.',
      compared: 'underLocks',
      keys: 'derived',
    },
  }),
  planDay: engine('planDay', ['record', 'value', 'figures'], {
    notAStep: 'a person names the day and reads the whole plan',
    button: {
      version: 1,
      on: 'list',
      label: 'Plan a day',
      does: 'It looks for the best way to put the work of one day into what goes out on that day: which one goes with which, and in what order. A person reads it beside how it stands now. One yes writes all of it or nothing. Nothing is booked, and nothing that is booked changes.',
      asks: [
        {
          id: 'day',
          label: 'Which day',
          type: 'day',
          required: true,
          starts: 'now',
        },
      ],
      offered: { byDesign: stopsToFit },
      reads: [
        'who goes where then and in what order, and where each one is now',
        'when each place is reached, and what is on board',
        'what was not placed, and why',
        'what is left as it is, and why',
      ],
      refusals: {
        ...BUTTON_REFUSALS,
        past: 'That day is over. Choose today or a later day.',
        noTrips: 'Nothing goes out on that day. Nothing was changed.',
        nothingBetter:
          'No better plan was found than what stands. Nothing was changed.',
        inTrip: 'Something is in a plan already. Nothing was changed.',
        doesNotHold: 'It would not hold. Nothing was changed.',
        busy: 'Other days are being planned at this moment. Nothing was changed. Try again in a minute.',
        held: 'Somebody else is changing this at this moment. Nothing was changed. Try again.',
        tooMany:
          'There is more on that day than one plan may work out. Nothing was changed.',
        refused: 'It cannot be changed now. Nothing was changed.',
      },
      again: 'A second press finds the plan in place and changes nothing.',
      undo: 'Put each one back by its link and its number, as the plan showed where it was. Nothing booked and no date of what goes out has changed.',
      compared: 'underLocks',
      keys: 'derived',
    },
  }),
  moveMoney: engine('moveMoney', ['record', 'figures'], {
    workflowMayPrepare: true,
    nature: nature('review', { money: true }),
    notAStep: 'a person names both accounts, the amount and the day',
    onlyByYes: 'posts',
    button: {
      version: 1,
      on: 'record',
      label: 'Move money between own accounts',
      does: 'It books that money went from one own account of a company that has statements to another, also to or from one that owes, as one posted journal. No bank is told.',
      asks: [
        {
          id: 'company',
          said: 'states',
          label: 'Company',
          type: 'company',
          required: true,
          starts: 'now',
        },
        {
          id: 'from',
          said: 'states',
          label: 'From account',
          type: 'choice',
          required: true,
          starts: 'empty',
          after: 'company',
        },
        {
          id: 'to',
          said: 'states',
          label: 'To account',
          type: 'choice',
          required: true,
          starts: 'empty',
          after: 'company',
        },
        {
          id: 'amount',
          said: 'states',
          label: 'Amount',
          type: 'amount',
          required: true,
          starts: 'empty',
        },
        {
          id: 'currency',
          said: 'states',
          label: 'Currency',
          type: 'text',
          required: true,
          starts: 'now',
          maximumLength: 3,
        },
        {
          id: 'day',
          said: 'states',
          label: 'Day',
          type: 'day',
          required: true,
          starts: 'now',
        },
        {
          id: 'words',
          said: 'states',
          label: 'Words',
          type: 'text',
          required: false,
          starts: 'empty',
          maximumLength: 200,
        },
      ],
      // From any record: the company is always chosen.
      anywhere: true,
      offered: {
        byDesign: (index) => {
          const operationIds = writesJournal(index);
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
      company: { ask: 'company' },
      reads: [
        'the accounts of the company that have statements and the currencies each one holds',
        'today at the company and the day its books are closed through',
      ],
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed: NO_MONEY_HERE,
        notFound: NO_MONEY_HERE,
        changed:
          'Something changed since you read this. Read it again. Nothing was booked.',
        refused: 'The books refused it. Nothing was posted.',
        same: 'Choose two different accounts.',
        account:
          'One of these is no account with statements in use here. Choose both from the list.',
        currency:
          'Both accounts have to hold the currency of the amount. Nothing was booked.',
        amount: 'This is no amount in that currency.',
        closed: 'The books are closed for that day. Nothing was booked.',
        day: 'Name a day up to today, not before the books start.',
      },
      again:
        'The same form sent twice books it once. A new form books it again.',
      undo: 'Turn its journal back.',
      compared: 'underLocks',
      keys: 'derived',
    },
  }),
  ...STATEMENT_ENTRIES,
  ...MATCH_ENTRIES,
  ...ROWS_ENTRIES,
  ...PAY_ENTRIES,
  ...HOLDER_ENTRIES,
  ...ROW_ENTRIES,
  // BOOKS-GAPS-1: what is left of an invoice that will never be paid, through the
  // credit note its company made for that and the account it named.
  writeOff: {
    ...engine('writeOff', ['record', 'figures'], {
      notAStep: 'a person reads what is left and gives the reason',
      button: {
        version: 1,
        on: 'record',
        label: 'Write off what is left',
        does: 'It makes one credit note for all that is left of an issued invoice, posts it to the account your company named for that, and uses it on the invoice. Nothing is owed on the invoice any more.',
        asks: [
          REASON,
          {
            id: 'day',
            said: 'states',
            label: 'On which day',
            type: 'day',
            required: true,
            starts: 'now',
          },
          {
            id: 'account',
            said: 'states',
            label: 'Account it goes to',
            type: 'choice',
            required: true,
            starts: 'now',
          },
        ],
        offered: { byDesign: writeOffOffers },
        reads: [
          'the invoice and what is left of it',
          'whether it bears sales tax',
          'the accounts of the kind your credit note goes to',
        ],
        refusals: {
          ...BUTTON_REFUSALS,
          notAllowed:
            'You cannot write this off. You need the rights to make, issue and use such a credit note, and the right to post journals here. Nothing was written off.',
          refused: 'The books refused it. Nothing was posted.',
          notOpen: 'Nothing is left to pay of this invoice.',
          needsApproval:
            'Your company asks for an approval before a credit note like this is issued, so one press cannot do it. Nothing was written off. Make the credit note on its own page, ask for its approval there, issue it once it is approved, and use it on this invoice.',
          taxed:
            'There is sales tax on this invoice. What becomes of that tax when a customer never pays is for your accountant to decide, so it is not written off here. Nothing was written off.',
          account:
            'Choose an account that is in use, of the kind your credit note goes to.',
          closed: 'The books are closed for that day. Nothing was written off.',
          day: 'Name a day from the day of the invoice up to today.',
          changed:
            'The invoice changed since you read this. Read it again. Nothing was written off.',
        },
        again: 'A second press finds nothing left to pay and does nothing.',
        undo: 'Take the credit note off the invoice and void it: then the invoice is owed again, and a payment that came after all is used on it. What stays unpaid is written off once more.',
        compared: 'underLocks',
        keys: 'derived',
      },
    }),
    onlyByYes: 'posts',
    ticked: {
      by: 'row',
      together: ['each'],
      most: 20,
      says: 'All that is left of each ticked invoice is written off, each with a credit note of its own. No customer is told.',
    },
    workflowMayPrepare: true,
    nature: nature('review', { money: true }),
  },
  // STANDING-YES-1: `settle` for one document, on its own page.
  payWhole: engine('payWhole', ['record', 'figures'], {
    notAStep: 'it pays: a person reads what is left and says yes to it',
    onlyByYes: 'pays',
    workflowMayPrepare: true,
    nature: nature('review', { money: true }),
    button: {
      version: 1,
      on: 'record',
      label: 'Book its payment',
      does: 'It makes one payment for all that is left to pay of this document, issues it into the books and uses it on the document. No bank is told, and nothing is sent: make the payment at your bank yourself.',
      asks: [
        {
          id: 'day',
          said: 'states',
          label: 'On which day',
          type: 'day',
          required: true,
          starts: 'now',
        },
        {
          id: 'account',
          said: 'states',
          label: 'Cash account it leaves',
          type: 'choice',
          required: false,
          starts: 'now',
        },
      ],
      offered: { byDesign: payWholeOffers },
      reads: [
        'the document and what is left to pay of it',
        'the cash accounts of the company',
      ],
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed:
          'You cannot book this payment. You need the rights to make, issue and use a payment here. Nothing was booked.',
        refused: 'The books refused it. Nothing was booked.',
        needsApproval:
          'Your company asks for an approval before a payment like this is issued, so one press cannot do it. Nothing was booked. Make the payment on its own page, ask for its approval there, issue it once it is approved, and use it on this document.',
        notOpen: 'Nothing is left to pay of this document.',
        account:
          'This company has more than one cash account. Choose the one that this payment leaves.',
        day: 'Name a day up to today.',
        changed:
          'The document changed since you read this. Read it again. Nothing was booked.',
      },
      again: 'A second press finds nothing left to pay and does nothing.',
      undo: 'Take the payment off the document and void it: then the document is open again.',
      compared: 'underLocks',
      keys: 'derived',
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
          id: 'steps',
          label: 'Only these steps (empty: every step)',
          type: 'lines',
          most: 1000,
          optional: true,
          asks: [
            {
              id: 'step',
              label: 'Step',
              type: 'choice',
              required: true,
              starts: 'empty',
              after: 'records',
            },
          ],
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
        // AI-SEND-1: in place of an amount, never beside one.
        {
          id: 'many',
          label:
            'Only above so many in one chat: records, or people who are told something (empty: any number)',
          type: 'quantity',
          required: false,
          starts: 'empty',
        },
        {
          id: 'goesBy',
          label:
            'That amount goes by (empty: only by an amount that the step itself names or books)',
          type: 'choice',
          required: false,
          starts: 'empty',
          after: 'records',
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
  // AI-SEND-1: a message, by the first way that fits who receives it
  // (`send-ways.ts`). Today that is a person of the company, in the program.
  send: {
    ...engine('send', ['record', 'person', 'value'], {
      notAStep: 'a person writes the words and reads them before they go',
      button: {
        version: 1,
        on: 'page',
        label: 'Send a message',
        does: 'It puts a message into the list of what is asked of one person of this company. That person marks it as read; nothing else follows from it. On the page of a record the message names that record, and only who may open the record can open it from there.',
        asks: [
          {
            id: 'to',
            label: 'To',
            type: 'record',
            required: true,
            starts: 'empty',
          },
          {
            id: 'words',
            label: 'Message',
            type: 'text',
            required: true,
            starts: 'empty',
            maximumLength: wayFor('colleague', 'words')!.longest,
          },
        ],
        anywhere: true,
        offered: {
          byDesign: (index) =>
            everyPage(index, { operationIds: [], needs: 'any' }),
        },
        whoMay: 'a person who works in this company',
        reads: [
          'who gets it and from whom',
          'the words',
          'the record it names',
        ],
        refusals: {
          ...BUTTON_REFUSALS,
          notAllowed:
            'Only somebody who works in this company can send a message here.',
          notFound: 'The record is not here, or you cannot open it.',
          gone: 'This person cannot be sent anything in this company now. Nothing was sent.',
          closed: 'Messages are not open in this company yet.',
        },
        again:
          'The same form sends one message. Another form sends another one.',
        undo: 'A message that went cannot be taken back.',
        compared: {
          before:
            'Who gets it, the words and the record are compared. Whether that person still works here is asked again when it is sent.',
        },
        keys: 'derived',
      },
    }),
    byAssistant: 'alone',
  },
  // CALENDAR-SET-1: in which time zone a business lives, and when its day begins.
  setCalendar: engine('setCalendar', ['record', 'value'], {
    notAStep: BY_AN_OWNER,
    button: {
      version: 1,
      on: 'record',
      label: 'Set the time zone and the start of the day',
      does: 'It sets the time zone of the business and the hour its day begins, for all its companies, from a day on that is still to come. What is dated already keeps its day.',
      asks: [
        {
          id: 'zone',
          label: 'Time zone',
          type: 'choice',
          required: true,
          starts: 'now',
        },
        {
          id: 'dayBegins',
          label: 'The day begins at',
          type: 'choice',
          required: true,
          starts: 'now',
        },
        {
          id: 'from',
          label: 'From this day on',
          type: 'day',
          required: true,
          starts: 'now',
        },
      ],
      ownerOnly: true,
      offered: { byDesign: onCompany },
      reads: [
        'the time zone and the start of the day now and from then on',
        'what goes on by the old ones',
      ],
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed:
          'Only an owner of the business sets its time zone and the start of its day. Nothing was changed.',
        changed:
          'The time zone or the start of the day was changed since you looked. Nothing was changed by you. Look at it again.',
        ownCalendar:
          'This company has a time zone and a day of its own, so it cannot be set here. Nothing was changed.',
        sharedPlace:
          'This business has more than one place to work in, such as one to try things out, and they share one time zone. It cannot be set here. Nothing was changed.',
      },
      again: 'The same form sent twice sets it once.',
      undo: 'Set it back, from a later day on. The days between keep what held then.',
      compared: 'underLocks',
      keys: 'form',
    },
  }),
  // ACCRUE-1: what is expected and not here. A draft, and two words of a person.
  draftNoBillYet: engine('draftNoBillYet', ['record', 'draft', 'figures'], {
    notAStep: 'a person reads why it is expected, and says yes to the draft',
    button: {
      version: 1,
      on: { row: NO_BILL_YET_ROWS },
      label: 'Draft the entry',
      does: 'It makes one journal draft for what is missing: the cost of the month on its last day, against costs that are owed. The journal says itself that it is turned back on the day after. Where the paper has come in the same month, it drafts the opposite of the entry that stands. Nothing is posted.',
      asks: [
        {
          id: 'account',
          label: 'Account on the other side',
          type: 'choice',
          required: true,
          starts: 'now',
        },
        {
          id: 'cost',
          label: 'Account of the cost',
          type: 'choice',
          required: false,
          starts: 'now',
        },
      ],
      whoMay: NO_BILL_YET_BY,
      offered: { byDesign: () => [answers(NO_BILL_YET_ROWS)] },
      keys: 'form',
      reads: [
        'why it is expected, and every paper behind the amount',
        'both lines of the draft, its day and the day it is turned back',
      ],
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed:
          'You need to read everything this is worked out from, and to make journal drafts here. Nothing was made.',
        notFound:
          'This is not expected any more, or you may not read all it is worked out from.',
        notNow: 'Nothing can be drafted for this now.',
        noWayBack:
          'The journal of this company cannot turn itself back. In Customize, give its lines a job or another mark, so that its Post is read first, and put “Reverse on” on its form.',
      },
      again: 'A second press opens the draft of the first one.',
      undo: 'Archive the draft. It can be drafted again then.',
      compared: 'underLocks',
    },
  }),
  answerNoBillYet: engine('answerNoBillYet', ['record', 'value'], {
    notAStep: 'a person says what they know of it',
    button: {
      version: 1,
      on: { row: NO_BILL_YET_ROWS },
      label: 'Say what it is',
      does: 'It keeps what a person says of something expected: that it does not come this month or any more, that an entry by hand was it or was not, for which month a paper is, that two things that may be one are both owed. It is kept with the name and the reason, and can be said another way later. Nothing is drafted or posted.',
      asks: [
        {
          id: 'answer',
          label: 'What it is',
          type: 'choice',
          required: true,
          starts: 'empty',
        },
        { ...REASON, required: false },
      ],
      whoMay: NO_BILL_YET_BY,
      offered: { byDesign: () => [answers(NO_BILL_YET_ROWS)] },
      keys: 'form',
      reads: ['what is expected and why', 'what follows from the answer'],
      refusals: {
        ...BUTTON_REFUSALS,
        notFound:
          'This is not expected any more, or you may not read all it is worked out from.',
      },
      again: 'The same form sent twice is one answer.',
      undo: 'Say it another way: the newest answer counts.',
      compared: 'underLocks',
    },
  }),
  sayNoBillYet: engine('sayNoBillYet', ['record', 'value'], {
    notAStep: 'a person says what counts as regular in this company',
    button: {
      version: 1,
      on: { row: NO_BILL_YET_ROWS },
      label: 'What is regular here',
      does: 'It keeps what this company counts as regular: how many months are looked at, in how many of them it came, after how many without it nothing is expected, and from which amount on. Of something that is counted, such as hours, it keeps what one costs on average, and up to which day it stood in the books at the end of the month. Nothing is drafted or posted.',
      asks: [
        {
          id: 'scope',
          label: 'For',
          type: 'choice',
          required: true,
          starts: 'now',
        },
        ...(
          [
            ['months', 'Months that are looked at'],
            ['least', 'It came in at least this many of them'],
            ['stopAfter', 'No longer expected after this many without it'],
          ] as const
        ).map(([id, label]): StepAsk => ({
          id,
          label,
          type: 'text',
          required: true,
          starts: 'now',
          maximumLength: 2,
        })),
        {
          id: 'from',
          label: 'Only from this amount on (0: any)',
          type: 'text',
          required: true,
          starts: 'now',
          maximumLength: 19,
        },
        {
          id: 'rate',
          label: 'What one costs on average',
          type: 'amount',
          required: false,
          starts: 'now',
        },
        {
          id: 'currency',
          label: 'Currency',
          type: 'choice',
          required: false,
          starts: 'now',
        },
        {
          id: 'through',
          label: 'In the books at that month-end, up to and with',
          type: 'day',
          required: false,
          starts: 'now',
        },
      ],
      whoMay: NO_BILL_YET_BY,
      offered: { byDesign: () => [answers(NO_BILL_YET_ROWS)] },
      keys: 'form',
      reads: ['what counts now, and what will count', 'for what it counts'],
      refusals: {
        ...BUTTON_REFUSALS,
        notFound:
          'This is not expected any more, or you may not read all it is worked out from.',
      },
      again: 'The same form sent twice is one answer.',
      undo: 'Say other numbers: the newest ones count.',
      compared: 'underLocks',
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
  // TAX-BOXES-1: a report whose named lines are the boxes of a form, kept as it
  // stands, with one entry for what is owed; and the way back.
  fileTaxReturn: engine('fileTaxReturn', ['record', 'figures'], {
    notAStep: 'a person reads every box, the days and what is booked',
    onlyByYes: 'posts',
    button: {
      version: 1,
      on: 'page',
      label: 'File a tax return',
      does: 'It keeps the boxes of a tax form for a period as they stand, books what is owed as one entry, and no other return can hold these days. It sends nothing to the tax office.',
      asks: [
        {
          id: 'company',
          label: 'Company',
          type: 'company',
          required: true,
          starts: 'now',
        },
        {
          id: 'form',
          label: 'Form',
          type: 'choice',
          required: true,
          starts: 'now',
        },
        {
          id: 'box',
          label: 'The box that says what is owed',
          type: 'choice',
          required: true,
          starts: 'empty',
          after: 'form',
        },
        {
          id: 'office',
          label: 'Tax office',
          type: 'choice',
          required: true,
          starts: 'now',
          after: 'company',
        },
        {
          id: 'from',
          label: 'First day',
          type: 'day',
          required: true,
          starts: 'now',
        },
        {
          id: 'through',
          label: 'Last day',
          type: 'day',
          required: true,
          starts: 'empty',
        },
        {
          id: 'account',
          label: 'Account for what is owed',
          type: 'choice',
          required: true,
          starts: 'now',
          after: 'company',
        },
        {
          id: 'day',
          label: 'Day of the entry',
          type: 'day',
          required: false,
          starts: 'empty',
        },
        // Asked only where the tax of the office stands in more than one.
        {
          id: 'currency',
          label: 'Currency of the return',
          type: 'choice',
          required: false,
          starts: 'now',
          after: 'office',
        },
      ],
      // From any page: the company is always chosen.
      anywhere: true,
      offered: {
        byDesign: (index) => {
          const operationIds = filesReturns(index);
          return operationIds
            ? [
                { sourceId: TAX_RETURNS_SOURCE, operationIds },
                ...index
                  .part('entities')
                  .filter(({ lifecycle }) => lifecycle !== 'retired')
                  .map(({ entityId }) => ({
                    entityId: String(entityId),
                    operationIds,
                  })),
              ]
            : [];
        },
      },
      company: { ask: 'company' },
      reads: [
        'every box of the form for these days, and the tax accounts of that tax office',
        'the papers that come late: their day is in a return that was filed',
        'which entry is booked',
      ],
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed: NO_TAX_HERE,
        notFound: NO_TAX_HERE,
        changed:
          'Something changed in the books since you read this. Read it again. Nothing was filed.',
        noForm:
          'There is no tax form here yet. Save a report over “Tax in the books” whose named lines are the boxes, then file it here. Nothing was filed.',
        form: 'This form cannot be read now. Open the report itself and see what it says. Nothing was filed.',
        office: 'Choose a tax office from the list. Nothing was filed.',
        days: 'Give a first and a last day, the first not after the last and not before the books start. Nothing was filed.',
        notOver:
          'A return is filed when its last day is over. Nothing was filed.',
        notNext:
          'A return starts on the day after the last one that was filed. Nothing was filed.',
        day: 'The entry stands on the last day of the return or later, up to today. Nothing was filed.',
        closed: 'The books are closed for that day. Nothing was filed.',
        account:
          'Choose an account in use of the kind “Other current debts” or “Other current assets” that is no account of a tax. Nothing was filed.',
        currency:
          'Choose one of the currencies the tax of this office stands in; a return follows the currency of the last one that booked something. Nothing was filed.',
        currencies:
          'These days hold tax in another currency than the return. Take it back first, by a void or by turning the entry back. Nothing was filed.',
        notTied:
          'The tax of a paper is not what the books hold for it. Put it right first. Nothing was filed.',
        box: 'That box is not what the tax accounts say, so nothing was filed.',
        refused: 'The books refused it. Nothing was filed.',
      },
      again:
        'The same form sent twice files once. A new form finds these days filed.',
      undo: { entry: 'undoTaxReturn' },
      compared: 'underLocks',
      keys: 'derived',
    },
  }),
  undoTaxReturn: engine('undoTaxReturn', ['record', 'figures'], {
    notAStep: 'a person reads which return it is',
    onlyByYes: 'posts',
    button: {
      version: 1,
      on: { row: TAX_RETURNS_SOURCE },
      label: 'Take the return back',
      does: 'It turns the entry of the last return of a tax office back, and what it held counts for the next one again. The return stays on the list as taken back.',
      asks: [
        {
          id: 'day',
          label: 'Day the entry is turned back',
          type: 'day',
          required: true,
          starts: 'now',
        },
      ],
      offered: {
        byDesign: (index) => {
          const operationIds = filesReturns(index);
          return operationIds
            ? [{ sourceId: TAX_RETURNS_SOURCE, operationIds }]
            : [];
        },
      },
      reads: ['the return and its entry', 'whether a later one was filed'],
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed: NO_TAX_HERE,
        notFound: NO_TAX_HERE,
        changed:
          'Something changed since you read this. Read it again. Nothing was taken back.',
        later:
          'A later return of this tax office was filed. Take that one back first. Nothing was taken back.',
        undone: 'This return was taken back already.',
        day: 'Name a day from the day of its entry up to today. Nothing was taken back.',
        closed: 'The books are closed for that day. Nothing was taken back.',
        refused: 'The books refused it. Nothing was taken back.',
      },
      again: 'A second press finds it taken back.',
      undo: 'File it again.',
      compared: 'underLocks',
      keys: 'derived',
    },
  }),
  // BOOKS-PROOF-1: an act of the assistant, taken back from the list of them.
  // What takes it back is said for every step in `takes-back.ts`.
  takeActBack: engine('takeActBack', ['record', 'value', 'figures'], {
    notAStep: 'a person reads what is taken back, and says yes to exactly that',
    onlyByYes: 'posts',
    button: {
      version: 1,
      on: { row: TRAIL_ACTS_SOURCE },
      label: 'Take it back',
      does: 'It takes back one act of the assistant, by the step the design names for it and with the right of whoever presses: old values are written again, a record is restored or moved back, a journal is turned back on a day. Where a step has a review of its own, it says on which page that is done.',
      asks: [
        {
          id: 'day',
          label: 'On which day, where it is turned back in the books',
          type: 'day',
          required: false,
          starts: 'now',
        },
      ],
      rightsByRow: true,
      offered: { byDesign: () => [answers(TRAIL_ACTS_SOURCE)] },
      keys: 'form',
      reads: [
        'what the assistant did, and on which record',
        'whether the record was changed since',
        'what is written, or posted, when it is taken back',
      ],
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed:
          'You need the right to the step that takes this back. Nothing was changed.',
        notFound: 'This act is not here, or you may not open its record.',
        changed:
          'The record was changed after the assistant did this, so taking it back would undo that as well. Nothing was changed.',
        elsewhere: 'This is taken back on the page of its record.',
        nowhere:
          'No step of the design takes this back by itself. Open the record and correct it there.',
      },
      again:
        'A second press finds the record changed by the first one, and changes nothing.',
      undo: 'Do it again on the record, as any other change.',
      // The step itself compares the version of the record, or the books.
      compared: 'underLocks',
    },
  }),
  // EXPLAIN-1: a row that a rule calls worth a look is right: one record of the
  // type the rule names, made by that type's own create step.
  sayRight: engine('sayRight', ['record', 'draft'], {
    notAStep: 'a person looks at one entry and says that it is right',
    button: {
      version: 1,
      on: { row: ODD_SOURCE },
      label: 'It is right',
      does: 'It makes one record that says this entry is right, of the record type the rule names, with the right to make such a record. The entry leaves “Worth a look” and stands under “Said to be right”, with name and reason. The entry itself is not changed.',
      asks: [
        {
          id: 'why',
          label: 'Why it is right',
          type: 'text',
          required: false,
          starts: 'empty',
          maximumLength: 240,
        },
      ],
      offered: {
        // The right is that of making the record; which one, the rule says.
        byDesign: ({ part, operationsOf }) => {
          const operationIds = [
            ...new Set(
              part('oddRules').flatMap(({ right }) =>
                right
                  ? operationsOf(
                      String((right as Row).entityId),
                      'createRecordEffect',
                    ).map(({ operationId }) => String(operationId))
                  : [],
              ),
            ),
          ].sort();
          return operationIds.length
            ? [{ sourceId: ODD_SOURCE, operationIds, needs: 'any' }]
            : [];
        },
      },
      keys: 'form',
      reads: ['the entry, its rule and what it was compared with'],
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed:
          'You need the right to make the record that says so. Nothing was changed.',
        notFound:
          'This entry is not worth a look any more, or you may not read all its rule goes by.',
        already: 'It was said already that this entry is right.',
        nowhere:
          'This rule names no record type on which it can be written down. It is said in Customize.',
        unavailable: 'The record could not be made. Nothing was changed.',
      },
      again: 'A second press finds it said already and changes nothing.',
      undo: 'Archive the record that says so; the entry is worth a look again.',
      // The database keeps one live record for each mark in a company.
      compared: 'underLocks',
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
  // MADE-COST-1: what goes into the cost of what a record makes, company by
  // company and from a day on. Nothing that is booked changes.
  chooseCosts: engine('chooseCosts', ['record', 'value'], {
    notAStep: 'a person names every account',
    button: {
      version: 1,
      on: 'record',
      label: 'How cost is gathered',
      does: 'It says for the company of this record which costs go into what this kind of record makes, from a day on: the account each one leaves, how much an hour or how many percent, and the account it waits on meanwhile. Entries before that day are not touched.',
      asks: [
        {
          id: 'from',
          label: 'From which day',
          type: 'day',
          required: true,
          starts: 'now',
        },
        {
          id: 'lines',
          label: 'What goes into the cost',
          type: 'lines',
          most: 9,
          asks: [
            {
              id: 'line',
              label: 'Cost',
              type: 'choice',
              required: true,
              starts: 'now',
            },
            {
              id: 'account',
              label: 'It leaves this account (none for parts and bills)',
              type: 'choice',
              required: false,
              starts: 'now',
            },
            {
              id: 'value',
              label: 'How much an hour, or how many percent',
              type: 'amount',
              required: false,
              starts: 'now',
            },
            {
              id: 'currency',
              label: 'Currency of an amount',
              type: 'text',
              required: false,
              starts: 'now',
              maximumLength: 3,
            },
            {
              id: 'waits',
              label: 'While it is being made it waits on (empty: it does not)',
              type: 'choice',
              required: false,
              starts: 'now',
            },
          ],
        },
      ],
      offered: { byDesign: gatheredCost('choose') },
      reads: [
        'what this company chose before, and from which day',
        'its cost accounts and its other current assets',
      ],
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed:
          'You need the right to set up the stock accounts of this company. Nothing was changed.',
        refused: 'The books refused it. Nothing was changed.',
        line: 'Name each cost once, with its account.',
        value: 'This is no amount or percentage.',
        day: 'Name a later day.',
      },
      again:
        'The same choice from the same day is written again and says the same.',
      undo: 'Choose again, from the same day or a later one.',
      compared: {
        before:
          'The version of the record is compared, and each account is checked again as it is written.',
      },
      keys: 'form',
    },
  }),
  costsWait: {
    ...engine('costsWait', ['record', 'figures'], {
      workflowMayPrepare: true,
      nature: nature('review', { money: true }),
      notAStep: 'a person reads the amount and names the day',
      button: {
        version: 1,
        on: 'record',
        label: 'Put the cost so far on its account',
        does: 'It posts what this record cost up to a day on the account where its cost waits while it is being made, so an unfinished one is an asset and no cost of the month. What was corrected since goes back the same way.',
        asks: [COST_DAY],
        offered: { byDesign: gatheredCost('wait') },
        reads: [
          'the parts, bills, hours and other costs of the record up to that day',
          'what waits already and what finished goods took',
        ],
        refusals: COST_REFUSALS,
        again: 'A second press finds nothing new and posts nothing.',
        undo: { entry: 'costsBack' },
        compared: 'underLocks',
        keys: 'form',
      },
    }),
    onlyByYes: 'posts',
    ticked: {
      by: 'row',
      together: ['each'],
      most: 20,
      says: 'For each ticked record what it cost up to that day goes to its waiting account, one journal entry each. A record with nothing new is left as it is.',
    },
  },
  costsBack: {
    ...engine('costsBack', ['record', 'figures'], {
      workflowMayPrepare: true,
      nature: nature('review', { money: true }),
      notAStep: 'a person reads the amount and names the day',
      button: {
        version: 1,
        on: 'record',
        label: 'Take waiting cost back',
        does: 'It posts what waits of this record back to the accounts it came from, all of it or an amount. What finished goods took stays in them.',
        asks: [
          COST_DAY,
          {
            id: 'much',
            said: 'states',
            label: 'How much (empty: all that waits)',
            type: 'amount',
            required: false,
            starts: 'empty',
          },
        ],
        offered: { byDesign: gatheredCost('wait') },
        reads: ['what waits of the record now, and where it came from'],
        refusals: COST_REFUSALS,
        again: 'A second press finds nothing left to take back.',
        undo: { entry: 'costsWait' },
        compared: 'underLocks',
        keys: 'form',
      },
    }),
    onlyByYes: 'posts',
  },
  // MADE-COST-1: a piece you made or bought to sell stays with you.
  becomeEquipment: engine('becomeEquipment', ['record', 'figures'], {
    workflowMayPrepare: true,
    nature: nature('review', { money: true, stock: true }),
    notAStep: 'a person reads the amount and says how long it will be used',
    onlyByYes: 'posts',
    also: ['movesStock'],
    button: {
      version: 1,
      on: 'record',
      label: 'Becomes own equipment',
      does: 'It takes one piece out of stock at what the books hold for it and registers it as equipment of the company, in one journal entry: no profit and no cost of sales. From then on it goes out and comes back without moving stock.',
      asks: [
        {
          id: 'ready',
          said: 'states',
          label: 'Ready for use on',
          type: 'day',
          required: true,
          starts: 'now',
        },
        {
          id: 'months',
          said: 'states',
          label: 'How many months it will be used',
          type: 'quantity',
          required: true,
          starts: 'empty',
        },
        {
          id: 'residual',
          said: 'states',
          label: 'What it is worth at the end (empty: nothing)',
          type: 'amount',
          required: false,
          starts: 'empty',
        },
        {
          id: 'account',
          said: 'states',
          label: 'Account of this equipment',
          type: 'choice',
          required: true,
          starts: 'now',
        },
      ],
      offered: { byDesign: unitsInStock },
      reads: [
        'what the books hold for one piece of its item',
        'the fixed asset accounts of the company',
      ],
      refusals: EQUIPMENT_REFUSALS,
      again: 'A second press finds that it is own equipment already.',
      undo: { entry: 'backToStock' },
      compared: 'underLocks',
      keys: 'derived',
    },
  }),
  backToStock: engine('backToStock', ['record', 'figures'], {
    workflowMayPrepare: true,
    nature: nature('review', { money: true, stock: true }),
    notAStep: 'a person reads at which amount it comes back',
    onlyByYes: 'posts',
    also: ['movesStock'],
    button: {
      version: 1,
      on: 'record',
      label: 'Back into stock',
      does: 'It puts own equipment that came out of stock back into stock, at what it cost less its wear, and closes it in the asset register, in one journal entry: no profit and no loss.',
      asks: [],
      offered: { byDesign: unitsInStock },
      reads: ['what it cost and what is worn of it'],
      refusals: EQUIPMENT_REFUSALS,
      again: 'A second press finds that it is no own equipment any more.',
      undo: { entry: 'becomeEquipment' },
      compared: 'underLocks',
      keys: 'derived',
    },
  }),
  addStock: correctsStock(
    'addStock',
    'Add',
    'It puts goods into stock.',
    'takeOffStock',
  ),
  takeOffStock: correctsStock(
    'takeOffStock',
    'Take off',
    'It takes goods off the stock.',
    'addStock',
  ),
  // WEAR-1: another way of wear, for one asset or for what is new on an account.
  chooseWear: engine('chooseWear', ['record', 'figures'], {
    notAStep: 'a person reads what each month becomes',
    button: {
      version: 1,
      on: 'record',
      label: 'Choose how equipment wears',
      does: 'It sets the way equipment loses its value in the books: for one asset, from its first month that is not booked, or for everything put in service on an account from now on. It books nothing.',
      asks: [
        {
          id: 'company',
          label: 'Company',
          type: 'company',
          required: true,
          starts: 'now',
        },
        {
          id: 'account',
          label: 'For new equipment on this account',
          type: 'choice',
          required: false,
          starts: 'empty',
          after: 'company',
        },
        {
          id: 'asset',
          label: 'Or for one asset: its number',
          type: 'text',
          required: false,
          starts: 'now',
          maximumLength: 9,
        },
        {
          id: 'way',
          label: 'How it wears',
          type: 'choice',
          required: true,
          starts: 'empty',
          after: 'company',
        },
        {
          id: 'rate',
          label: 'Percent a year, for a way that falls',
          type: 'quantity',
          required: false,
          starts: 'empty',
        },
        {
          id: 'half',
          label: 'Half in the first financial year of the company',
          type: 'yesNo',
          required: false,
          starts: 'empty',
        },
      ],
      // From any record: the company is always chosen.
      anywhere: true,
      offered: { byDesign: keepsAssets },
      company: { ask: 'company' },
      reads: [
        'the ways there are and the equipment accounts of the company',
        'what the asset wears in each month that is not booked, now and then',
      ],
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed: NO_ASSETS_HERE,
        notFound: NO_ASSETS_HERE,
        changed:
          'Something changed since you read this. Read it again. Nothing was changed.',
        refused: 'This cannot be done as it stands. Nothing was changed.',
      },
      again: 'A second press finds it chosen already and changes nothing.',
      undo: 'For an asset: “As before the last change”, while no month is booked under it. For an account: choose what it had.',
      compared: 'underLocks',
      keys: 'form',
    },
  }),
  // ADOPT-1: it names no kind of paper: the list says which there are, and the
  // design of each how it is booked. One yes, and then a part at a time.
  bringOlderPapersIn: engine('bringOlderPapersIn', ['record', 'figures'], {
    inSet: {
      reviewedList: {
        asksFor: 'northstar.ledger:capability.ledger_books_start',
        startsWith: 'setBooksStart',
        before: ['carryIn', 'openBooks', 'oldBooks'],
      },
      takenBack: {
        stays:
          'Papers that came in stay in the books. Void an incorrect paper separately.',
        keeps: ['setBooksStart', 'putAccount', 'putAccounts'],
      },
    },
    notAStep:
      'it goes over all older papers of a company, a part at a time, under one yes',
    onlyByYes: 'posts',
    neverAlone:
      'a person reads which papers come in and which stay out, and answers for both',
    button: {
      version: 1,
      on: 'list',
      label: 'Bring older papers into the books',
      does: 'It brings the papers that were issued before the books began into them: each whole, on the day before they begin, against “Opening balances”, together with the papers that hold its money. No income, cost or tax is counted again.',
      asks: [
        {
          id: 'tax',
          label:
            'Was sales tax typed as an ordinary line on one of these papers',
          type: 'yesNo',
          required: true,
          starts: 'empty',
        },
        {
          id: 'same',
          label:
            'Is one of the accounts named under “Balances that were typed” the same debt as one of these papers',
          type: 'yesNo',
          required: true,
          starts: 'empty',
        },
      ],
      offered: {
        byDesign: ({ part }) => {
          const start = booksStartOperation(part('operations'));
          return start
            ? [{ sourceId: ISSUED_BEFORE_SOURCE, operationIds: [start] }]
            : [];
        },
      },
      reads: [
        'every paper that comes in, and every one that stays out with its reason',
        'what customers owe and suppliers are owed on the papers and on the accounts, before and after',
        'what typed balances hold beside them',
      ],
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed:
          'You do not have the right to set the first day of the books, or to issue these papers, so nothing was brought in now. Ask whoever gives out access. A yes you gave goes on once you have the right again, until its day is over.',
        changed:
          'Something changed since you read this. Read the list again. What is in the books stays there.',
        refused: 'The books refused it. Nothing more was brought in.',
        tax: 'The program cannot tell such a line from any other. Ask your accountant first how that tax comes into the books. Nothing was brought in.',
        same: 'That debt would stand in the books twice. Take the balances back first, and leave that account out when you type them again. Nothing was brought in.',
        none: 'None of these papers can come into the books now.',
      },
      again:
        'A paper that is in the books is not brought in again: a second press goes on with those that are not.',
      undo: 'Make a paper void: the exact opposite is booked on the same day. The first day of the books then stays where it is.',
      compared: 'underLocks',
      inParts: true,
      keys: 'derived',
    },
  }),
  ...(Object.fromEntries(
    BOOKS_ACTS.map((act) => [act.kind, companyAct(act)]),
  ) as Record<BooksActKind, StepCatalogEntry>),
};

/** Whether a rule fits rows by itself (`fitsRows`), as a design holds it. */
const rowRuleFits = ({ direction, amount, when }: Row): boolean =>
  direction !== undefined || amount !== undefined || when !== undefined;
/** BANK-RULES-1: each source, or type of record, that a rule is for. Its engine
 * asks every right a rule takes, so none is asked for all of them here. */
function rowRuleOffers(
  part: DesignIndex['part'],
  operationsOf: DesignIndex['operationsOf'],
): StepOffer[] {
  const found = new Map<string, Set<string>>();
  for (const rule of part('rowRules')) {
    const { entityId, then } = rule.make as {
      readonly entityId: string;
      readonly then: readonly string[];
    };
    const [create] = operationsOf(entityId, 'createRecordEffect');
    const list = recordSourceList(String(rule.sourceId));
    const on =
      list === null
        ? String(rule.sourceId)
        : listedType(part('surfaces'), part('queries'), list);
    if (!create || !on) continue;
    const all = found.get(on) ?? new Set<string>();
    [String(create.operationId), ...then].forEach((one) => all.add(one));
    found.set(on, all);
  }
  // Beside its own list each row stands on the one of all rows and their rules.
  const every = new Set(
    part('rowRules')
      .filter(rowRuleFits)
      .flatMap((rule) => {
        const { entityId, then } = rule.make as {
          readonly entityId: string;
          readonly then: readonly string[];
        };
        const [create] = operationsOf(entityId, 'createRecordEffect');
        return create ? [String(create.operationId), ...then] : [];
      }),
  );
  if (every.size) found.set(ROW_FITS_SOURCE, every);
  return [...found].map(([on, all]) => ({
    ...(on.includes(':entity.') ? { entityId: on } : { sourceId: on }),
    operationIds: [...all].sort(),
    needs: 'any' as const,
  })) as StepOffer[];
}
/** The record type whose records a list shows. */
function listedType(
  surfaces: readonly Row[],
  queries: readonly Row[],
  listSurfaceId: string,
): string | null {
  const id = (value: unknown) =>
    (value as { readonly targetId?: string } | undefined)?.targetId;
  const surface = surfaces.find((one) => one.surfaceId === listSurfaceId);
  const query = queries.find((one) => one.queryId === id(surface?.dataSource));
  return id(query?.sourceEntity) ?? null;
}

/** Whether a button of the catalogue asks what this act needs. */
let asked: ReadonlySet<string> | undefined;
export const askedByButton = (capabilityId: string): boolean =>
  (asked ??= new Set(
    Object.values(STEP_CATALOG).flatMap(({ button }) =>
      typeof button === 'object' && button.asksFor ? [button.asksFor] : [],
    ),
  )).has(capabilityId);

/** BOOKS-PARTS-1: an act of an engine on a company as a whole. It stands on the
 * page of any record type: the company is always asked, and starts with that of
 * the page. */
function companyAct({
  kind,
  capabilityId,
  label,
  does,
  asks,
  posts,
  undo,
  offersFrom,
  prepared,
  neverAlone,
  inSet,
}: BooksAct): StepCatalogEntry {
  return engine(kind, ['record', 'figures'], {
    notAStep: 'a person fills it in and reads what it does to the company',
    ...(posts && { onlyByYes: 'posts' }),
    ...(neverAlone && { neverAlone }),
    ...(prepared && {
      workflowMayPrepare: true,
      nature: nature('review', { money: true }),
    }),
    ...(inSet && { inSet }),
    button: {
      version: 1,
      on: 'record',
      label,
      does,
      asks: [
        {
          id: 'company',
          label: 'Company',
          type: 'company',
          required: true,
          ...(prepared && { said: 'states' as const }),
          starts: 'now',
        },
        ...asks.map(
          ({
            id,
            label: words,
            type = 'text' as const,
            optional,
            most,
            from,
            options,
            after = 'company',
          }): StepAsk => ({
            id,
            label: words,
            type,
            required: !optional,
            ...(prepared && { said: 'states' as const }),
            starts: 'now',
            ...(type === 'text' && { maximumLength: most ?? 200 }),
            ...((type === 'choice' || type === 'several') && { after }),
            ...(from && { from }),
            // The same for everybody: a ready-made set asks from these too.
            ...(options && {
              options: Object.entries(options).map(([one, words]) => ({
                id: one,
                label: words,
              })),
            }),
            ...((type === 'choice' || type === 'several') &&
              !options && { written: true as const }),
          }),
        ),
      ],
      anywhere: true,
      asksFor: capabilityId,
      ...(offersFrom && { offersFrom }),
      offered: {
        byDesign: ({ part: rows }) => {
          const operation = rows('operations').find(
            ({ lifecycle, effect }) =>
              lifecycle !== 'retired' &&
              ((effect as Row | undefined)?.capability as Row | undefined)
                ?.targetId === capabilityId,
          );
          return operation
            ? rows('entities')
                .filter(({ lifecycle }) => lifecycle !== 'retired')
                .map(({ entityId }) => ({
                  entityId: String(entityId),
                  operationIds: [String(operation.operationId)],
                  // A role's tick may open it for one company alone.
                  needs: 'any' as const,
                }))
            : [];
        },
      },
      company: { ask: 'company' },
      reads: ['the company, what was filled in and what it comes to'],
      refusals: {
        ...BUTTON_REFUSALS,
        notAllowed: 'You do not have the right to do this in that company.',
        refused: 'The books refused it. Nothing was done.',
      },
      again: 'A second press of the same form does nothing.',
      undo,
      compared: 'underLocks',
      keys: 'form',
    },
  });
}

/** The live operations of the ledger that run one of its capabilities. */
function runsCapability(
  operations: readonly Row[],
  capabilityId: string,
): readonly string[] {
  return operations.flatMap(({ lifecycle, effect, operationId }) =>
    lifecycle !== 'retired' &&
    ((effect as Row | undefined)?.capability as Row | undefined)?.targetId ===
      capabilityId
      ? [String(operationId)]
      : [],
  );
}
/** BANK-LINES-1: the operation of the ledger that takes statements in. */
const takesStatements = (operations: readonly Row[]) =>
  runsCapability(operations, 'northstar.ledger:capability.bank_statement');
/** BANK-MATCH-1: the one that ties their lines to the books. */
const matchesLines = (operations: readonly Row[]) =>
  runsCapability(operations, 'northstar.ledger:capability.bank_match');
/** CARD-1: an act on what a line of a statement is proved by. */
function paperEntry(
  kind: StepEngineKind,
  button: Pick<
    StepButton,
    'on' | 'label' | 'does' | 'asks' | 'offered' | 'reads' | 'again' | 'undo'
  >,
): StepCatalogEntry {
  return engine(kind, ['record', 'figures'], {
    notAStep: 'a person looks which line a paper belongs to',
    button: {
      version: 1,
      refusals: PAPER_REFUSALS,
      compared: 'underLocks',
      keys: 'derived',
      ...button,
    },
  });
}
/** The types of a company whose records name somebody who can sign in. */
function holdsAccounts({ part }: DesignIndex): readonly StepOffer[] {
  const operationIds = takesStatements(part('operations'));
  const def = Object.fromEntries(
    ['entities', 'relations', 'queries', 'surfaces', 'fields'].map((key) => [
      key,
      part(key),
    ]),
  );
  return operationIds.length
    ? part('entities').flatMap(({ entityId, lifecycle }) =>
        lifecycle !== 'retired' &&
        companyListOf(def, String(entityId), true) !== undefined &&
        personLinks(def, String(entityId)).length
          ? [{ entityId: String(entityId), operationIds }]
          : [],
      )
    : [];
}
/** Every type of a company whose records can be changed. */
function tiesToLines({
  part,
  operationsOf,
}: DesignIndex): readonly StepOffer[] {
  if (!takesStatements(part('operations')).length) return [];
  const def = Object.fromEntries(
    ['entities', 'queries', 'surfaces', 'fields'].map((key) => [
      key,
      part(key),
    ]),
  );
  return part('entities').flatMap(({ entityId, lifecycle }) => {
    const [edit] = operationsOf(String(entityId), 'updateRecordEffect')
      .map(({ operationId }) => String(operationId))
      .sort();
    return edit &&
      lifecycle !== 'retired' &&
      companyListOf(def, String(entityId), true) !== undefined
      ? [{ entityId: String(entityId), operationIds: [edit] }]
      : [];
  });
}
/** On the page of any record type: the company is asked, starting with that of the
 * page. A role's tick may open it for one company alone, so its engine asks. */
function statementsAnywhere({ part }: DesignIndex): readonly StepOffer[] {
  const operationIds = takesStatements(part('operations'));
  return operationIds.length
    ? part('entities')
        .filter(({ lifecycle }) => lifecycle !== 'retired')
        .map(({ entityId }) => ({
          entityId: String(entityId),
          operationIds,
          needs: 'any' as const,
        }))
    : [];
}

function engine(
  kind: StepEngineKind,
  shows: StepCatalogEntry['shows'],
  more: Pick<
    StepCatalogEntry,
    | 'onlyByYes'
    | 'also'
    | 'ticked'
    | 'onRow'
    | 'inSet'
    | 'workflowMayPrepare'
    | 'nature'
    | 'neverAlone'
  > & {
    readonly notAStep: string;
    readonly button: StepButton | string;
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

/** An act on a row of a source whose engine alone says who may. */
const answers = (sourceId: string): StepOffer => ({
  sourceId,
  operationIds: [],
  needs: 'any',
});

/** An act that makes drafts out of several ticked rows. */
function drafting(
  kind: StepEngineKind,
  label: string,
  asks: readonly StepAsk[],
  says: string,
  offered: NonNullable<TickedRows['offered']>,
  /** Where its operation is that of another act too. */
  named?: string,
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
    ticked: {
      by: 'link',
      together: ['all'],
      label,
      asks,
      says,
      offered,
      ...(named && { named }),
    },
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
  kind === 'billTime' ||
  kind === 'collect' ||
  // BILL-FIRST-1: each of these stands on a record, made or there already.
  kind === 'moveMade' ||
  kind === 'copyDay' ||
  kind === 'makeRecord' ||
  stepPosts(kind);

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

/** AI-SEND-1: what stands for an operation where an entry was done by itself: in
 * a plan, in a limit and on its receipt. */
export const catalogueActId = (kind: string): string =>
  `northstar.steps:act.${kind.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`)}`;

/** The entry that such a name stands for; null: it is an operation's, or gone. */
export const entryOfActId = (actId: string): StepButtonEntry | null =>
  buttonEntry(
    Object.keys(STEP_CATALOG).find((kind) => catalogueActId(kind) === actId) ??
      '',
  );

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
  /** Only these entries. */
  only?: (entry: StepButtonEntry) => boolean,
): ReadonlyMap<string, readonly OfferedStep[]> {
  // Each part of the design is taken out of it once, however many entries ask.
  const parts = new Map<string, readonly Row[]>();
  const rows = (key: string): readonly Row[] => {
    const known = parts.get(key);
    if (known) return known;
    const found = (definition as Row | null | undefined)?.[key];
    const part = Array.isArray(found) ? (found as readonly Row[]) : [];
    parts.set(key, part);
    return part;
  };
  const entries = Object.keys(STEP_CATALOG).flatMap((kind) => {
    const entry = buttonEntry(kind);
    return entry && (!only || only(entry)) ? [entry] : [];
  });
  const operations = new Map<string, Row[]>();
  const byId = new Map<string, Row>();
  const bindings = new Map<string, Row[]>();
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
    for (const key of Object.keys(operation))
      if (operation[key] && typeof operation[key] === 'object')
        add(bindings, key, operation);
    const effect = operation.effect as Row | undefined;
    const of = (effect?.entity as Row | undefined)?.targetId;
    if (of) add(operations, `${String(effect!.kind)} ${String(of)}`, operation);
    if (effect) add(operations, String(effect.kind), operation);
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
    bound: (binding) => bindings.get(binding) ?? [],
    operationsWith: (effect) => operations.get(effect) ?? [],
    operation: (operationId) => byId.get(operationId),
    part: rows,
    design: definition,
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

// STANDING-YES-1: which types the prepared acts of a design are about. Only
// those entries are asked, or the answers to a workflow would ask for themselves.
engineActTypes((revision, acts) => {
  const named = ({ kind, workflowMayPrepare }: StepButtonEntry) =>
    workflowMayPrepare === true && acts.has(catalogueActId(kind));
  return Object.keys(STEP_CATALOG).some((kind) => {
    const entry = buttonEntry(kind);
    return entry !== null && named(entry);
  })
    ? [...buttonOffers(revision, named)].flatMap(([on, offers]) =>
        offers.some(({ offer }) => offer.entityId) ? [on] : [],
      )
    : [];
});

/** PARTS-2: the acts whose button asks what this act of an engine takes. */
export const actsAskingFor = (capabilityId: string): readonly StepKind[] =>
  Object.values(STEP_CATALOG).flatMap(({ kind, button }) =>
    typeof button === 'object' && button.asksFor === capabilityId ? [kind] : [],
  );
