/**
 * BUTTON-ACTS-1: the engine half of `STEP_CATALOG`, and the one way in for
 * every act of an engine behind a company's own button. A page names a button
 * of its own release and what it was pressed on; the entry of the catalogue and
 * the engine registered for its kind do the rest. This file knows no engine, no
 * page and no record type by name.
 *
 * A yes, in this order, for one thing:
 * 1. whether this very form of this person did it already: then it says so and
 *    does nothing, also when the act was closed or a right went away since;
 * 2. the right (`may`), asked when a button is drawn, read and pressed;
 * 3. one digest over the release, the button and what its entry was, the thing,
 *    the answers and everything the engine read, against what was shown;
 * 4. the engine, which compares again under its own locks where it says so.
 *
 * Whoever runs an act over many things (the ticked rows) calls the same half
 * for each of them, or once for a group (`readGroup`), and takes what `locks`
 * names before the first one writes. A `run` joins the transaction of an open
 * `commitConfirmedSteps`: all of a list or none, an imported record with its
 * step. An entry that goes on in parts never does: it commits by itself.
 */
import type { Picture } from '../../canonical-model/src/picture.js';
import type { FileCell } from '../../runtime/src/excel-file.js';
import type { Pool } from 'pg';

import {
  paperType,
  type AskedPaper,
  type PaperQuestion,
} from './asked-paper.js';
import {
  buttonContract,
  buttonPlace,
  buttonStands,
  flatAsks,
  stepAskId,
  type CompiledPopup,
  type PopupRevision,
} from '../../canonical-model/src/popup-actions.js';
import {
  BUTTON_REFUSALS,
  buttonEntry,
  stepEffects,
  type StepAsk,
  type StepAskLines,
  type StepAskType,
  type StepButton,
  type StepButtonEntry,
  type StepEngineKind,
} from '../../canonical-model/src/step-catalog.js';
import {
  leftEmpty,
  LINK_NO_FORM,
  LINK_NOT_ASKED,
  LINK_TOO_LONG,
  mayStandInLink,
  typeable,
  type FilledByLink,
  type ReadButtonLink,
} from '../../canonical-model/src/button-link.js';
import {
  pickedByWords,
  pickedOne,
  MOST_SENT,
  tickedIn,
  tickedWords,
} from '../../canonical-model/src/ask-list.js';
import { dayText } from '../../canonical-model/src/day-text.js';
import type { GonePast } from '../../canonical-model/src/ready-before.js';
import {
  holdingBack,
  type ReadyStanding,
} from '../../runtime/src/ready-before-press.js';
import { canonicalizeAndHash } from '@north-star/canonical-model';
import type { RecordChange } from '../../canonical-model/src/change-history.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type {
  TickedHalf,
  TickedPapers,
  TickRun,
} from '../../runtime/src/tick-engine.js';
import { partsHaveWidth } from '../../canonical-model/src/engine-parts.js';
import { duringAct, partAwaySentence } from '../../runtime/src/part-press.js';
import type { SemanticOperationGateway } from '../../runtime/src/semantic-operation-gateway.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  scannedText,
  scannedThing,
  type ScannedThing,
} from '../../runtime/src/record-codes.js';
import {
  choicesFrom,
  MOST_CHOICES,
  readOnce,
  type AskChoices,
} from './ask-choices.js';
import type { SourceRowsOfRecord } from './engine-source-list.js';
import type { RecordFileImportGateway } from '../../runtime/src/record-file-import.js';
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';
import type { ActDeed } from '../../operations-agent/src/step-acts.js';
import { withTrustedRequestTransaction } from './request-context.js';

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;

/** What an act stands on, and nothing about a page. */
export interface StepThing {
  /** Null on a page over a source whose rows are of no record type. */
  readonly entityId: string | null;
  readonly company: string | null;
  /** The record or the line; for a row, the record it stands for; null where
   * the act is on a whole list. */
  readonly recordId: string | null;
  /** The page the button stands on. */
  readonly surfaceId?: string;
  /** The row of the entry's source, by the row's own ID: bounded text, which
   * its engine reads. Such a row may stand for no record. */
  readonly rowId: string | null;
  /** BANK-RULES-1: the source of the list the row stands in. */
  readonly sourceId?: string;
  /** Its version as it was shown, where who asks knows it. */
  readonly version?: string;
}
/** Answers by ask; those of a group as `lines.0.item`, `lines.1.item`. */
export type StepAnswers = Readonly<Record<string, string>>;

/** A record that is named; a page may link to it. */
export interface StepRecord {
  readonly entityId: string;
  readonly recordId: string;
  readonly label: string;
  /** It is archived: its page is reached as such. */
  readonly archived?: true;
  /** Its own company, where that is another than the page's. */
  readonly company?: string;
}
/** A file of a record, which the page opens. */
export interface StepFile {
  readonly kind: 'file';
  readonly label: string;
  readonly surfaceId: string;
  readonly company: string;
  readonly recordId: string;
  readonly linkId: string;
  readonly versionId: string;
}
export type StepValue = string | StepRecord | StepFile;
/** A sentence; one that names records is given in pieces. */
export type StepSentence = string | readonly StepValue[];
/** The same as plain words, for a place that links nothing. */
export const plainSentence = (one: StepSentence): string =>
  typeof one === 'string'
    ? one
    : one
        .map((value) => (typeof value === 'string' ? value : value.label))
        .join('');
/** The general parts everything read and everything done is told in. */
export type StepPart =
  | {
      readonly kind: 'facts';
      readonly rows: readonly {
        readonly label: string;
        readonly value: StepValue;
      }[];
    }
  /** What it is now, and what it becomes. */
  | {
      readonly kind: 'changes';
      readonly rows: readonly {
        readonly label: string;
        readonly now: StepValue;
        readonly becomes: StepValue;
      }[];
    }
  | {
      readonly kind: 'table';
      readonly title?: string;
      readonly columns: readonly {
        readonly label: string;
        readonly figures?: true;
      }[];
      readonly rows: readonly (readonly StepValue[])[];
    }
  /** Never added up over two currencies. */
  | {
      readonly kind: 'totals';
      readonly rows: readonly {
        readonly label: string;
        readonly amount: string;
        readonly currency: string;
      }[];
    }
  /** Sentences under a heading; without one, what happens. */
  | {
      readonly kind: 'follows';
      readonly title?: string;
      readonly sentences: readonly StepSentence[];
      /** CURRENCY-1: a rate that the yes is bound to. A page that puts many
       * records under one yes says every such sentence, however many. */
      readonly rate?: true;
    }
  /** What changes on a record and its lines, told as its history tells it. */
  | {
      readonly kind: 'recordChanges';
      readonly title?: string;
      readonly zone: string;
      readonly changes: readonly RecordChange[];
    }
  /** Two records side by side, field by field, each value as its own page shows
   * it. What this person may not see of one is not shown of either, so nobody
   * learns that the two differ there. */
  | {
      readonly kind: 'sides';
      readonly heads: readonly [string, string];
      readonly records: readonly [StepRecord, StepRecord];
      readonly zone: string;
      /** `from` is the first record's value, `to` the second one's. */
      readonly fields: readonly RecordChange[];
    }
  /** Drawn by the platform, with the same beside it in words. */
  | {
      readonly kind: 'picture';
      readonly title: string;
      readonly says: string | null;
      readonly picture: Picture;
    }
  /** Something the person may not see: said, never shown as nothing. */
  | { readonly kind: 'withheld'; readonly says: string };

export interface StepRefused {
  readonly kind: 'refused';
  /** One of the entry's `refusals`. */
  readonly reason: string;
  /** The engine's own more exact sentence. */
  readonly sentence?: string;
  /** The books' own name for why: a page that has words for it says those. */
  readonly named?: string;
  /** Where to put it right. */
  readonly wayOut?: StepRecord;
  /** BOOKS-IN-1: with `already`: it was not undone by anybody. It ended on a day
   * it had named itself from the start, so it counts as one that is there. */
  readonly planned?: true;
  /** Everything that stands in the way, where it is more than a sentence. */
  readonly parts?: readonly StepPart[];
  /** BOOKS-IN-1: which lines of the record, counted from 1 as it keeps them, and
   * why each, so that a list can name its own rows. */
  readonly lines?: readonly {
    readonly line: number;
    readonly says: string;
    /** What it names and nobody has. */
    readonly missing?: string;
  }[];
}
export interface StepChoice {
  readonly id: string;
  readonly label: string;
  /** What tells two of one name apart, or what stands beside it. */
  readonly detail?: string;
  /** BOOKS-EASE-1: what ticked ones are added up by. */
  readonly amount?: { readonly value: string; readonly currency: string };
  /** BOOKS-EASE-1: the same in columns, where it is a row that is ticked. */
  readonly cells?: readonly {
    readonly label: string;
    readonly value: string;
    readonly figures?: true;
  }[];
}
export interface StepAskedRecord {
  readonly entityId: string;
  readonly linkId: string | null;
}
/** An explanation: under the ask it is about, or under the whole form. */
export type StepHint = string | { readonly ask: string; readonly says: string };
export interface StepAsking {
  readonly kind: 'ask';
  readonly parts: readonly StepPart[];
  /** What an ask that starts with `now` starts with. */
  readonly starts: StepAnswers;
  /** SAY-ENTRY-1: what an ask means that a person left unsaid in words, where
   * that is not what the form starts with. */
  readonly unsaid?: StepAnswers;
  /** What a choice, a record or a company offers, by ask (`lines.item` in a
   * group), for the answers given so far. */
  readonly choices?: Readonly<Record<string, readonly StepChoice[]>>;
  /** NEW-BESIDE-1: of what type a record it asks for is, and the link of the
   * design it goes into, where it is one. */
  readonly of?: Readonly<Record<string, StepAskedRecord>>;
  readonly hints?: readonly StepHint[];
  /** BOOKS-EASE-1: asks whose choices are not all there are. Where a person can
   * write the answer (`StepAsk.written`), what is not found goes on as written. */
  readonly partly?: readonly string[];
  /** Another act of the catalogue that has to come first, filled in as far as
   * it is known: offered where the page has a button of it for this person. */
  readonly instead?: {
    readonly action: StepEngineKind;
    readonly answers: StepAnswers;
    readonly says: string;
  };
  /** An ask that this person is not asked, each with what stands in its place
   * (empty: nothing does, and it is not shown); a box of the lines by its group
   * (`goods.number`):
   * whatever is sent for it is the engine's to refuse. */
  readonly closed?: StepAnswers;
  /** PICK-1: asks that may stay empty here, though the entry says that they are
   * a must: how much is asked is the company's to choose. */
  readonly free?: readonly string[];
  /** Asks whose turn has not come: a column before there is a file. They are not
   * drawn, and none of them is missing. */
  readonly later?: readonly string[];
  /** What an ask holds now that nobody answered it: what the file proposes. */
  readonly fills?: StepAnswers;
  /** What a box holds until somebody had it before them: emptied, it stays empty. */
  readonly first?: StepAnswers;
  /** What is wrong with what was filled in. */
  readonly problem: string | null;
  /** The ask it is about, where it is about one: it is said beside it. */
  readonly problemAt?: string;
}
export interface StepYes {
  readonly requestKey: string;
  readonly proof: string | null;
  /** Whether what is read again, under the engine's own locks, is the same. */
  readonly stillAgreed: (again: unknown) => boolean;
  /** Where the part before stopped, as this engine wrote it. */
  readonly carry: Readonly<Record<string, string>> | null;
  /** The AI of this person does it: in that kept chat of theirs, or in one that
   * is not kept. */
  readonly byAi?: StepByAi;
  /** The lists this person goes past with this yes, and why. */
  readonly past?: readonly GonePast[];
}
export interface StepByAi {
  readonly chat: string | null;
}
export interface StepDone {
  readonly kind: 'done';
  readonly says: readonly string[];
  /** The version its own record has now, where who asks may read it. */
  readonly revision?: number;
  /** What it made, or changed. */
  readonly made?: readonly StepRecord[];
  /** What it was pressed on is archived now, so its page leads nowhere. */
  readonly gone?: true;
  /** What it had to leave out, a sentence each. */
  readonly left?: readonly string[];
  /** It ended on a fault; what was done before stays. */
  readonly stopped?: string;
  /** The same yes goes on in another part, from here. */
  readonly carry?: Readonly<Record<string, string>>;
  /** What is left, that a new press may try. */
  readonly more?: string;
  /** DOOR-1: something the person must take along now, for example a key: it is
   * drawn on this one answer, kept nowhere, and never told again by a second
   * press of the same form. */
  readonly once?: {
    readonly shown: readonly {
      readonly label: string;
      readonly value: string;
    }[];
    readonly says: string;
  };
  /** MAIL-1: it goes on at the sign-in of an outside service: where, by HTTPS
   * only, as the engine's own connector says it. */
  readonly away?: {
    readonly label: string;
    readonly href: `https://${string}`;
  };
  /** BANK-RULES-1: a change of the design that what was done calls for, as a
   * person would have typed it. A page asks it of who may change the
   * application, and it is drafted, reviewed and agreed to like any other. */
  readonly suggests?: {
    readonly says: string;
    readonly label: string;
    readonly change: { readonly kind: string } & Readonly<
      Record<string, unknown>
    >;
  };
  /** The act answers with a file, which the browser saves: a sheet, row by row.
   * It is whole, or the act was refused. */
  readonly file?: {
    readonly name: string;
    /** A cell says what it is, so the file can be CSV or Excel. */
    readonly rows: readonly (readonly FileCell[])[];
  };
}
/** Something the run will hold, said beforehand. Whoever runs several acts in
 * one transaction takes them all first, in one order: keys by their text, then
 * stock, records by ADR-0094 point 9 (a line before its record), and the plan
 * of the entries last. A single press takes them in the same order, or the two
 * could wait for each other. */
export type StepLock =
  | {
      readonly kind: 'record';
      readonly entityId: string;
      readonly recordId: string;
    }
  | {
      readonly kind: 'stock';
      readonly company: string;
      readonly itemId: string;
      readonly locationId: string;
    }
  /** A key that is no row: a party's, a series'. It is the WHOLE text the run
   * itself gives to `hashtextextended(text, 0)`, with the customer and the
   * environment where that has them; any other text is another lock. */
  | { readonly kind: 'key'; readonly key: string }
  /** ONE journal entry, so an act that writes two names two: together they are
   * the plan of `planJournalEntries`. `series` is the number series it takes its
   * number from; without one it is a slip at cost. */
  | {
      readonly kind: 'entry';
      readonly company: string;
      readonly series?: string;
    };
/** What an engine has read; only this can be run. */
export interface StepReading {
  readonly kind: 'review';
  readonly parts: readonly StepPart[];
  /** Companies the engine found in the records it reviewed, even where
   * the form asks for none. All must admit the act through the write. */
  readonly affectedCompanies?: readonly string[];
  /** The act answers with a file: the person says which kind with the yes. */
  readonly givesFile?: true;
  /** Everything the yes is given to, in canonical values. */
  readonly agreed: unknown;
  /** SAY-ENTRY-1: what it moves in all, for a limit that goes by an amount. */
  readonly money?: { readonly currency: string; readonly total: string };
  /** What the run locks; null where it cannot be said beforehand, and then the
   * act runs for one thing at a time only. */
  readonly locks: readonly StepLock[] | null;
  /** What somebody should read before the yes, beside the figures. It stands in the
   * parts as well; whoever acts without a reader stops where there is any. */
  readonly warnings?: readonly string[];
  /** What it books, where that is one amount: what a limit with an amount is
   * asked about. Absent: it books none, or nobody can say one. */
  readonly moves?: { readonly currency: string; readonly amount: string };
  /** A grant for the write, where its operation wants one. */
  readonly proof?: () => string;
  /** AI-SEND-1: what the yes to this very thing is called, where that is not
   * what the button says: a message is only read. */
  readonly yes?: string;
  /** AI-SEND-1: what it is to the limits of a company, and whom it tells what.
   * An entry that the AI may do has to say it. */
  readonly deed?: ActDeed;
  /** STANDING-YES-1: the version of its record that was read. A program goes on only
   * where it is the one that it took. */
  readonly revision?: number;
  /** STANDING-YES-1: the act of the design it does. The page says beside it what
   * that act's own page says before the press, from the same place. */
  readonly ordinary?: StepOrdinary;
  /** CLOSE-LIST-1: the press this act makes waits for lists, and what each says
   * now. What is still open is shown before any yes, and the press itself asks
   * everything again. */
  readonly waits?: StepWaits;
  readonly run: (yes: StepYes) => Promise<StepDone | StepRefused>;
}
export interface StepWaits {
  readonly operationId: string;
  readonly company: string;
  readonly ready: ReadyStanding;
}
export interface StepOrdinary {
  readonly operationId: string;
  readonly entityId: string;
  readonly recordId: string;
  readonly company: string;
  /** The version of the record that was read. */
  readonly revision: number;
}
/** Nothing is to be done here now. */
export interface StepNothing {
  readonly kind: 'nothing';
  readonly says: string;
}

/** The act goes on at the sign-in's own address, with all of this filled in:
 * nothing was done here, so there is no yes, no key and no receipt. */
export interface StepOnward {
  readonly kind: 'onward';
  readonly parts: readonly StepPart[];
  readonly says: string;
  readonly to: {
    readonly path: `/${string}`;
    readonly values: Readonly<Record<string, string>>;
  };
}
/**
 * SCAN-1: the act only opens a page: a record, or a record to be filled in with
 * one more of something on its lines, which nobody has saved yet. Only an entry
 * that says `opens` may answer so; nothing was written and nothing is asked.
 */
export interface StepOpens {
  readonly kind: 'opens';
  readonly record: StepRecord;
  /** SCAN-1: one more of this on that box of its lines. */
  readonly count?: { readonly field: string } & ScannedThing;
}

/** One of several things a person's words may mean. */
export interface StepAlike {
  readonly recordId: string;
  readonly says: string;
  /** What tells it from the others by itself: its number, amount, whole name. */
  readonly tells: readonly string[];
}

/** The half an engine registers for its entry. */
/** BOOKS-IN-1: a word of somebody's list that stands for nothing here by itself:
 * why it is asked, and what it may stand for. */
export interface StepWord {
  readonly word: string;
  readonly says: string;
  readonly choices: readonly { readonly id: string; readonly label: string }[];
}
/** BOOKS-START-1: what a list that is not in yet would put on an account of one
 * kind: an amount with its sign, credit below nothing. */
export interface StepComing {
  readonly accountKind: string;
  readonly currency: string;
  readonly amount: string;
}
/** BOOKS-START-1: a whole list of two sides in one currency, credit below
 * nothing: where each account stands once it is in. */
export interface StepStood {
  readonly currency: string;
  readonly rows: readonly { readonly of: string; readonly amount: string }[];
}
/** A whole list of two sides, held against what is there and what is still to
 * come before it. */
export interface StepHeldAgainst {
  /** What does not agree, a sentence each. */
  readonly problems: readonly string[];
  /** What stands there and this list does not name, credit below nothing. */
  readonly unnamed: readonly {
    readonly of: string;
    readonly amount: string;
    readonly says: string;
  }[];
  /** What takes the rest of a list that was typed; null where nobody can say. */
  readonly rest: string | null;
}
/** Stored with a set's review. The type IDs are needed to check the
 * original rights even if a later design drops a type from the list. */
export interface StepListReview {
  readonly types: readonly string[];
  readonly checks: readonly {
    readonly digest: string;
    readonly changed: string;
  }[];
}
export interface StepEngine {
  readonly kind: string;
  /** A list the act itself reads after the earlier steps of a set.
   * Review has no request key and cannot write. Only the last receipt
   * counts as completion, even when a list takes several presses. */
  readonly reviewedList?: {
    may(
      view: RequestRuntimeView,
      company: string,
      types: readonly string[],
    ): Promise<boolean>;
    read(
      view: RequestRuntimeView,
      company: string,
      answers: StepAnswers,
      requestKey?: string,
    ): Promise<
      | StepRefused
      | StepNothing
      | {
          readonly kind: 'review';
          readonly digest: string;
          readonly review: StepListReview;
          readonly parts: readonly StepPart[];
          readonly coming: readonly StepComing[];
          readonly run?: () => Promise<'more' | 'done' | StepRefused>;
        }
    >;
  };
  /** STANDING-YES-1A: what this very thing asks beside the asks of the entry: an
   * act that stands behind a row asks of whoever does it what its own button
   * asks. Empty for who may not be told of the thing. Lines with the ID of a
   * group of the entry bring that group more boxes. */
  asks?(
    view: RequestRuntimeView,
    thing: StepThing,
  ): Promise<readonly (StepAsk | StepAskLines)[]>;
  /** The whole right, beyond that of the operations it rests on: in the other
   * company too, on this very record. It names no reason to who may not. Where
   * its offer says `any`, nothing else asks: with an answer it asks the exact
   * operation of that answer, without one whether there is any for them. */
  may(
    view: RequestRuntimeView,
    thing: StepThing,
    answers: StepAnswers,
  ): Promise<boolean>;
  /** SAY-ENTRY-1: what somebody who names this thing in words may mean as well:
   * the others of its day the act is there for, and the thing itself first. A
   * thing may have several days; `means` says which of them their words name. */
  alike?(
    view: RequestRuntimeView,
    thing: StepThing,
    means: (day: string) => boolean,
  ): Promise<readonly StepAlike[] | 'tooMany'>;
  /** What it acts on is called, where the record it was pressed on has no name of
   * its own (goods that came in are their item and number). */
  called?(view: RequestRuntimeView, thing: StepThing): Promise<string | null>;
  /** Null: no button here now. A count is told where there are many. */
  there?(
    view: RequestRuntimeView,
    thing: StepThing,
  ): Promise<{ readonly count?: number } | null>;
  read(
    view: RequestRuntimeView,
    thing: StepThing,
    answers: StepAnswers,
    given: {
      /** False while the form opens: what is missing is asked, not refused. */
      readonly filled: boolean;
      /** What was typed to look for a record, by ask. */
      readonly search: StepAnswers;
      /** BOOKS-EASE-1: what the answers picked from a list are called there. */
      readonly named?: StepAnswers;
      /** TICK-ACT-1: one of several ticked rows, read with the others and not by
       * itself: an act may then do only what needs no look of its own. */
      readonly ticked?: true;
      /** The asks answered by the button itself, and not by who presses it. */
      readonly byButton?: readonly string[];
      /** STANDING-YES-1: the asks that still hold what a program stated: nobody
       * typed them. */
      readonly stated?: readonly string[];
      /** STANDING-YES-1: the boxes that stood on the page that was sent, empty or
       * not. What a form starts with is put into the others alone. */
      readonly seenBefore?: readonly string[];
      /** An act of a ready-made set: what it says is final, also where it says
       * nothing (an account that is new has no name yet), so what the act knows
       * is not filled in over it. */
      readonly settled?: true;
      /** The form's own key, the same at its review and at its yes, for an
       * act that says beforehand what it will be made under. */
      readonly requestKey?: string;
      /** Only at the yes: the proof its review gave, to read the same thing
       * again. It came back from a browser, so nothing in it is believed. */
      readonly proof?: string | null;
      readonly byAi?: StepByAi;
    },
  ): Promise<
    | StepRefused
    | StepNothing
    | StepAsking
    | StepReading
    | StepOnward
    | StepOpens
  >;
  /** BANK-LINES-1: what it asks of a paper (a PDF or a picture) that is given to
   * its ask for a file; without it such a file is no answer. */
  readonly paper?: PaperQuestion;
  /** BOOKS-IN-1: of the words of a list in the one column it asks about
   * (`RowStep.once`), those that a person has to say something of first. */
  words?(
    view: RequestRuntimeView,
    thing: StepThing,
    words: readonly string[],
  ): Promise<readonly StepWord[]>;
  /** BOOKS-IN-1: a whole list of records with lines, before any of them is made:
   * what each comes to (`RowStep.turned`). One stands on the others, so nothing
   * of a list with a mistake is left as if it were right. */
  turns?(
    view: RequestRuntimeView,
    thing: StepThing,
    list: StepList,
    /** BOOKS-START-1: before the yes: where each account will stand once a list
     * that comes before this one is in. */
    before?: readonly StepStood[],
  ): Promise<StepTurned>;
  /** BOOKS-IN-1: what in this company rests on what it did to such records, so
   * that a list of them is not taken back from under it; in words, with what to
   * do first. Asked with the currency it moved, where it moved an amount. `own`:
   * the records of the whole list, before the yes; without it one is asked of
   * alone, at its turn. */
  holds?(
    view: RequestRuntimeView,
    thing: StepThing,
    currency: string | null,
    own?: ReadonlySet<string>,
  ): Promise<string | null>;
  /** BOOKS-START-1: why what it did has to stay, although all of `going` goes
   * back in the same yes; null: nothing that is known by now. `own`: the records
   * of its list that stand; none where it is an act on the company. Asked before
   * the yes and before anything goes, so that nothing goes where not all can. */
  stays?(
    view: RequestRuntimeView,
    thing: StepThing,
    own: readonly string[],
    going: ReadonlySet<string>,
  ): Promise<string | null>;
  /** BOOKS-START-1: why what lists brought in has to stay, where that would rest
   * on what this act set and that itself is not taken back, because it was done
   * by hand or before; null: nothing stands on them. For an act on which all
   * lists that post rest. `run`: the run of the set, whose own lists are no
   * reason. Asked where `stays` is not. */
  staysUnder?(
    view: RequestRuntimeView,
    thing: StepThing,
    run: string,
  ): Promise<string | null>;
  /** BOOKS-START-1: what the rows of a list rest on here that the list itself
   * does not say: it is read before the yes, and a list that would rest on
   * something else by then does not come in, with `moved`. */
  restsOn?(
    view: RequestRuntimeView,
    thing: StepThing,
  ): Promise<{
    readonly rows: readonly {
      readonly label: string;
      readonly value: string;
    }[];
    readonly moved: string;
  } | null>;
  /** BOOKS-START-1: why a list in these currencies cannot come in under a yes that
   * covers more than it: what it comes to at home could not be told exactly
   * beforehand. Null: it can. */
  notBeside?(
    view: RequestRuntimeView,
    thing: StepThing,
    currencies: readonly string[],
  ): Promise<string | null>;
  /** BOOKS-START-1: what records worth these amounts would put where, before any
   * of them is made. */
  comes?(
    view: RequestRuntimeView,
    thing: StepThing,
    sums: readonly { readonly currency: string; readonly amount: string }[],
  ): readonly StepComing[];
  /** BOOKS-START-1: such a list before it is brought in, where other lists come
   * before it. The act itself compares again when it is done. */
  against?(
    view: RequestRuntimeView,
    thing: StepThing,
    list: {
      readonly currency: string;
      readonly rows: readonly {
        readonly of: string;
        readonly amount: string;
      }[];
      readonly coming: readonly StepComing[];
    },
  ): Promise<StepHeldAgainst | null>;
  /** SCAN-1: whether a scanned record can answer this ask here. */
  takes?(
    view: RequestRuntimeView,
    thing: StepThing,
    ask: string,
    record: { readonly entityId: string } & ScannedThing,
  ): Promise<boolean>;
  /** Several things put together in one act (one payment of three bills), read
   * and run as one. They are known by their records and their company. */
  readGroup?(
    view: RequestRuntimeView,
    things: readonly {
      readonly thing: StepThing;
      readonly answers: StepAnswers;
    }[],
    given: Parameters<StepEngine['read']>[3],
  ): ReturnType<StepEngine['read']>;
  /** What THIS PERSON'S form with this key did already; null where it did
   * nothing. It is asked also when the right or the act is gone since. An
   * act whose keys are derived from the form's has to say it. For a group it
   * gets the group's first thing and the group's own key. */
  did?(
    view: RequestRuntimeView,
    thing: StepThing,
    requestKey: string,
  ): Promise<StepDone | null>;
  /** BANK-MATCH-1: what the act would find on these rows of a source, as columns
   * of the rows of one page (`known: 'shown'`), by the column's ID. It reads as
   * this person, writes nothing, and says of a row it had no time for that it
   * was not looked at. */
  tells?(
    view: RequestRuntimeView,
    company: string,
    rowIds: readonly string[],
  ): Promise<ReadonlyMap<string, Readonly<Record<string, string | null>>>>;
  /** MAIL-1: what a `secret` is answered with from now on, on every page and at
   * the yes: the sealed text, for exactly this thing. */
  seal?(
    view: RequestRuntimeView,
    thing: StepThing,
    ask: string,
    value: string,
  ): Promise<string>;
  /** Why what it made with these answers cannot go now, because something uses
   * it by now, as a sentence; null while nothing does. Asked inside the open
   * transaction, once the act that takes it back holds its lock. */
  usedBy?(
    view: RequestRuntimeView,
    thing: StepThing,
    answers: StepAnswers,
  ): Promise<string | null>;
  /** BOOKS-START-1: whether what it would make is there already, just as these
   * answers say, in words; null where it is not. A set then passes over it: it
   * was made by hand, or stayed when the set was taken back. */
  standsAlready?(
    view: RequestRuntimeView,
    thing: StepThing,
    answers: StepAnswers,
  ): Promise<string | null>;
  /** The companies this person may act in: for an entry that asks for one. */
  companies?(view: RequestRuntimeView): Promise<readonly string[]>;
  /** What the parts before did, where a yes that goes on is stopped. */
  soFar?(carry: Readonly<Record<string, string>>): readonly string[];
  /** TICK-ACT-1: how it is done over ticked rows that are put together, inside
   * the one transaction of the runner (`tick-run.ts`). */
  readonly ticked?: TickedHalf;
  /** SCAN-1: how it opens papers of ticked rows, where that is all it does. */
  readonly papers?: TickedPapers;
}
/** TICK-ACT-1: an engine that is only there over ticked rows. */
export const tickedOnly = (
  kind: string,
  half: TickedHalf | { readonly papers: TickedPapers },
): StepEngine => ({
  kind,
  ...('papers' in half ? half : { ticked: half }),
  may: () => Promise.resolve(false),
  read: () => Promise.resolve({ kind: 'refused', reason: 'unavailable' }),
});
/** The engines by kind: one half for a button, the ticked rows and an import. */
export interface StepList {
  readonly way: string | null;
  readonly records: readonly {
    readonly day: string;
    readonly currency: string;
    /** Its rows can be read. */
    readonly good: boolean;
    readonly lines: readonly {
      /** What the column holds that the step asks about once. */
      readonly of: string;
      readonly side: 0 | 1;
      /** A plain number above nothing. */
      readonly amount: string;
    }[];
  }[];
}
export interface StepTurned {
  /** What whoever says yes reads of the whole list. */
  readonly says: readonly string[];
  /** In the order in which they are made. Which one of the list each is; one that
   * is not named makes no record, and `says` tells why. */
  readonly records: readonly ({ readonly at: number } & (
    | { readonly why: string }
    | {
        readonly day: string;
        readonly lines: readonly {
          /** The record and the line of the list that it comes from. */
          readonly from: readonly [number, number];
          readonly side: 0 | 1;
          readonly amount: string;
        }[];
        /** The text of the record (`RowStep.memo`). */
        readonly memo?: string;
        /** What the step is told of it again at the check and at the yes. */
        readonly told: Readonly<Record<string, string>>;
      }
  ))[];
}
export interface StepEngines {
  readonly of: (kind: string) => StepEngine | null;
}
/** TICK-ACT-1: the same engines but this one, whose acts are then nowhere. */
export const withoutEngine = (
  { of }: StepEngines,
  kind: StepEngineKind,
): StepEngines => ({ of: (one) => (one === kind ? null : of(one)) });
/** STANDING-YES-1: whoever is asked for a yes reads what stops a program. A page draws
 * the parts alone, so a warning that an engine left out of them comes first here. */
export const warnedInside = <T extends Pick<StepReading, 'parts' | 'warnings'>>(
  seen: T,
): T => {
  const told = JSON.stringify(seen.parts);
  const untold = (seen.warnings ?? []).filter(
    (one) => !told.includes(JSON.stringify(one).slice(1, -1)),
  );
  return untold.length
    ? {
        ...seen,
        parts: [{ kind: 'follows', sentences: untold }, ...seen.parts],
      }
    : seen;
};
export function stepEngines(
  engines: readonly StepEngine[],
  stands?: ActStands,
): StepEngines {
  const byKind = new Map(engines.map((one) => [one.kind, one]));
  if (byKind.size !== engines.length) throw new Error('A step has two engines');
  for (const { kind, did, companies } of engines) {
    const button = buttonEntry(kind)?.button;
    // In parts it finds by itself what is done; any other would do it twice.
    if (button?.keys === 'derived' && !button.inParts && !did)
      throw new Error(`${kind} does not say what a form did already`);
    if (button?.company && !companies)
      throw new Error(`${kind} does not say which companies a person has`);
  }
  // PARTS-2: whoever finds an engine here, does its act under its part.
  return Object.freeze({
    of: (kind: string) => {
      const engine = byKind.get(kind);
      return engine ? underItsPart(engine, stands) : null;
    },
  });
}

/** PARTS-2: whether no part keeps this act from being done in this company. */
export type ActStands = (
  view: RequestRuntimeView,
  kind: string,
  company: string | null,
) => Promise<boolean>;

/** The companies of the thing, the form and the records read by the engine. */
const companiesOf = (
  kind: string,
  thing: Pick<StepThing, 'company'>,
  answers: StepAnswers,
  affected: readonly string[] = [],
): readonly string[] => [
  ...new Set([
    ...(thing.company ? [thing.company] : []),
    ...affected,
    ...(buttonEntry(kind)?.button.asks ?? []).flatMap(({ id, type }) =>
      type === 'company' && answers[id] ? [answers[id]] : [],
    ),
  ]),
];

/** The same engine: all it writes is written by its act, for these companies,
 * and no button of it is drawn where its part does not let it through. */
function underItsPart(engine: StepEngine, stands?: ActStands): StepEngine {
  if (!partsHaveWidth()) return engine;
  const { kind, reviewedList } = engine;
  const unavailable = (error: unknown): StepRefused => {
    const sentence = partAwaySentence(error);
    if (sentence === null) throw error;
    return { kind: 'refused', reason: 'unavailable', sentence };
  };
  const under = async (
    view: RequestRuntimeView,
    thing: Pick<StepThing, 'company'>,
    answers: StepAnswers,
    reading: ReturnType<StepEngine['read']>,
  ) => {
    const seen = await reading;
    if (seen.kind !== 'review') return seen;
    const companies = companiesOf(kind, thing, answers, seen.affectedCompanies);
    // A company that was chosen on the form: that it lacks a right would be a
    // wrong word for it, and the yes would be refused anyway.
    for (const company of companies)
      if (
        company !== thing.company &&
        stands &&
        !(await stands(view, kind, company))
      )
        return {
          kind: 'refused',
          reason: 'unavailable',
          sentence: companiesOf(kind, thing, answers).includes(company)
            ? 'A company you chose does not have what this belongs to, or is ending it. Nothing was done. Choose another company, or ask the owner.'
            : 'Another company involved in this step does not have what this belongs to, or is ending it. Nothing was done. Ask the owner.',
        } satisfies StepRefused;
    return {
      ...seen,
      run: (yes: StepYes) =>
        duringAct({ acts: [kind], view, companies }, () => seen.run(yes)).catch(
          unavailable,
        ),
    };
  };
  return {
    ...engine,
    may: async (
      view: RequestRuntimeView,
      thing: StepThing,
      answers: StepAnswers,
    ) =>
      (await engine.may(view, thing, answers)) &&
      (!stands ||
        // Of the company it stands in alone: one that an answer names is told in
        // its own words where it is read.
        (await stands(view, kind, thing.company ?? null))),
    read: (
      view: RequestRuntimeView,
      thing: StepThing,
      answers: StepAnswers,
      given: Parameters<StepEngine['read']>[3],
    ) => under(view, thing, answers, engine.read(view, thing, answers, given)),
    // The set asks for this list directly, without going through the button.
    // Each batch joins the transaction that checks the part again at commit.
    ...(reviewedList && {
      reviewedList: {
        may: async (view, company, types) =>
          !!(await stands?.(view, kind, company)) &&
          reviewedList.may(view, company, types),
        async read(view, company, answers, requestKey) {
          if (!(await stands?.(view, kind, company)))
            return {
              kind: 'refused',
              reason: 'unavailable',
              sentence:
                'This company does not have what this list belongs to, or is ending it. The list cannot go on. Ask the owner.',
            };
          const seen = await reviewedList.read(
            view,
            company,
            answers,
            requestKey,
          );
          if (seen.kind !== 'review' || !seen.run) return seen;
          const { run } = seen;
          return {
            ...seen,
            run: () =>
              duringAct(
                { acts: [kind], view, companies: [company] },
                run,
              ).catch(unavailable),
          };
        },
      } satisfies NonNullable<StepEngine['reviewedList']>,
    }),
    ...(engine.readGroup && {
      readGroup: (
        view: RequestRuntimeView,
        things: Parameters<NonNullable<StepEngine['readGroup']>>[1],
        given: Parameters<StepEngine['read']>[3],
      ) => {
        const [first] = things;
        return under(
          view,
          first?.thing ?? { company: null },
          first?.answers ?? {},
          engine.readGroup!(view, things, given),
        );
      },
    }),
    ...(engine.ticked && {
      ticked: {
        ...engine.ticked,
        run: (run: TickRun, prepared: unknown) =>
          duringAct(
            {
              acts: [kind],
              view: run.view,
              companies: run.company ? [run.company] : null,
            },
            () => engine.ticked!.run(run, prepared),
          ),
      } satisfies TickedHalf,
    }),
  };
}

/** What a button was pressed on. */
export interface StepPress {
  readonly surfaceId: string;
  readonly actionId: string;
  readonly company: string | null;
  readonly recordId: string | null;
  readonly rowId: string | null;
}
export interface StepButtonShown {
  readonly actionId: string;
  readonly label: string;
  readonly title: string;
  readonly yes: string;
  readonly place: string;
  /** The part of the page it stands in, with the place `part`. */
  readonly part?: string;
  /** The source whose rows it acts on, one at a time, beside them or in a part. */
  readonly source?: string;
  readonly count?: number;
  /** It goes on at the sign-in: no button where the app has none. */
  readonly onward?: true;
  /** All it does is open this window beside the page: nothing is asked here. */
  readonly window?: string;
}
/** What the act really is, in the platform's own words: a company may call its
 * button and the yes anything. */
export interface StepActShown {
  readonly label: string;
  readonly does: string;
  /** That it pays, posts, sends, books or moves stock. */
  readonly effects: readonly string[];
  /** What the company filled in, also where the form does not show it. */
  readonly fixed: readonly { readonly label: string; readonly value: string }[];
}
export interface StepAskShown {
  readonly id: string;
  readonly label: string;
  readonly type: StepAskType;
  readonly required: boolean;
  readonly maximumLength?: number;
  readonly takes?: 'code';
  readonly value: string;
  readonly choices?: readonly StepChoice[];
  readonly of?: StepAskedRecord;
  /** What is typed here stands on no other page and in no address. */
  readonly private?: true;
  /** What others offer depends on it, so it can be brought up to date. */
  readonly decides?: true;
  /** The page sends back what it was (`BEFORE`): another one is another form. */
  readonly startsAnew?: true;
  /** BOOKS-EASE-1: how many there are, where that is more than a form carries:
   * `choices` then holds the one that is chosen, and letters find the others. */
  readonly many?: number;
  /** The list it is picked from, which several lines of a group share. */
  readonly list?: string;
  /** BOOKS-EASE-1: letters that were typed for it and name no one yet; the
   * choices are then those that have them, or all where none has. */
  readonly letters?: string;
  /** BOOKS-EASE-1: what others offer hangs on it, and is not there yet. */
  readonly leads?: true;
  /** BOOKS-EASE-1: not all there is stands on its list: another can be written. */
  readonly open?: true;
}
export interface StepAskLinesShown {
  readonly id: string;
  readonly label: string;
  readonly type: 'lines';
  readonly most: number;
  readonly lines: readonly (readonly StepAskShown[])[];
}
interface Named {
  readonly button: StepButtonShown;
}
export type StepAnswer =
  | (Named & {
      readonly kind: 'refused';
      readonly reason: string;
      readonly sentence: string;
      readonly named?: string;
      readonly wayOut?: StepRecord;
      readonly parts?: readonly StepPart[];
      /** What was done before it was stopped, and stays. */
      readonly before?: readonly string[];
    })
  | (Named &
      StepNothing & {
        /** What the parts before did, and stays. */
        readonly before?: readonly string[];
      })
  /** A wait ran out, a connection broke, or the answer was lost: nobody knows
   * yet whether it was done, so the SAME yes is offered again, under its key. */
  | (Named & {
      readonly kind: 'unknown';
      readonly act: StepActShown | null;
      readonly sentence: string;
      readonly yes: StepConfirm;
      readonly before?: readonly string[];
    })
  | (Named & StepOnward & { readonly act: StepActShown })
  | (Named & {
      readonly kind: 'ask';
      readonly parts: readonly StepPart[];
      readonly asks: readonly (StepAskShown | StepAskLinesShown)[];
      readonly hints: readonly StepHint[];
      readonly instead?: Named & {
        readonly answers: StepAnswers;
        readonly says: string;
      };
      /** What is not asked of this person, and what stands in its place. */
      readonly closed?: readonly {
        readonly label: string;
        readonly says: string;
      }[];
      readonly problem: string | null;
      /** The ask it is about (`lines.0.item` in a group), where it is one. */
      readonly problemAt?: string;
      /** BUTTON-FORMS-1: a link opened it: what came from there. */
      readonly link?: FilledByLink;
    })
  | (Named & StepOpens)
  | (Named & {
      readonly kind: 'review';
      readonly act: StepActShown;
      readonly parts: readonly StepPart[];
      /** BOOKS-EASE-1: the answers as they were read: what was found by its
       * letters stands by its ID, so the yes is to that one. */
      readonly answers: StepAnswers;
      readonly digest: string;
      readonly proof: string | null;
      readonly givesFile?: true;
      readonly ordinary?: StepOrdinary;
      /** CLOSE-LIST-1: what the yes goes past, by the name of its list. */
      readonly past?: readonly (GonePast & { readonly label: string })[];
    })
  /** CLOSE-LIST-1: lists that are not empty hold it back: there is no yes yet. */
  | (Named &
      StepWaits & {
        readonly kind: 'waits';
        readonly answers: StepAnswers;
        readonly past: readonly GonePast[];
        /** Each may be gone past, with a reason. */
        readonly mayGoOn: boolean;
      })
  | (Named &
      Omit<StepDone, 'carry'> & {
        /** From where the same yes goes on, and that yes; what it does stands
         * beside it again. */
        readonly goesOn: string | null;
        readonly act?: StepActShown;
        readonly digest: string;
        /** This very form did it before, and nothing was done now. */
        readonly earlier?: true;
      });

export interface StepConfirm {
  readonly digest: string;
  readonly proof: string | null;
  readonly requestKey: string;
  readonly carry: string | null;
  /** CLOSE-LIST-1: what this yes goes past, with the reason of who gave it. */
  readonly past?: readonly GonePast[];
}
/** What a person filled in; null while the form only opens. */
export interface StepTyped {
  readonly answers: StepAnswers;
  readonly search: StepAnswers;
  readonly past?: readonly GonePast[];
}
/** SCAN-1: a button of a page that a scan starts there. */
export interface StepScanStart {
  readonly actionId: string;
  readonly label: string;
  /** What the scanned record answers. */
  readonly answers: StepAnswers;
}
export interface StepButtonGateway {
  /** MAIL-1: what was posted, with every secret sealed. Whoever takes a form
   * calls this before anything else is done with it. */
  sealed(
    view: RequestRuntimeView,
    press: StepPress,
    answers: StepAnswers,
  ): Promise<StepAnswers>;
  /** SCAN-1: the buttons of this page that a scanned record starts, by an ask it
   * answers; only those this person may press here. */
  scanned(
    view: RequestRuntimeView,
    at: Pick<StepPress, 'surfaceId' | 'company' | 'recordId'>,
    record: { readonly entityId: string } & ScannedThing,
  ): Promise<readonly StepScanStart[]>;
  /** MAIL-1: what was posted, with every secret sealed. Whoever takes a form
   * calls this before anything else is done with it. */
  sealed(
    view: RequestRuntimeView,
    press: StepPress,
    answers: StepAnswers,
  ): Promise<StepAnswers>;
  /** The buttons of a page this person may press, in the design's order. */
  offered(
    view: RequestRuntimeView,
    at: Pick<StepPress, 'surfaceId' | 'company' | 'recordId'> & {
      /** The record was removed: only what puts it right is offered. */
      readonly archived?: boolean;
    },
  ): Promise<readonly StepButtonShown[]>;
  /** The form, or what follows from it; null for no such button. */
  read(
    view: RequestRuntimeView,
    press: StepPress,
    typed: StepTyped | null,
    /** The form again, with what was filled in. */
    editing?: boolean,
    /** What this form was sent with before; a `digest` where a yes was given. */
    sent?: StepConfirm,
    /** The key this form will give its yes under. */
    requestKey?: string,
  ): Promise<StepAnswer | null>;
  /**
   * BUTTON-FORMS-1: the form as a link opens it (`button-link.ts`). Each value
   * is checked as if it was typed; what is none, or what this person may not
   * choose, is left empty and said. It never gives a review, whatever is filled
   * in, and it writes nothing. A right that is missing answers as a press does.
   * Where the form with this key did its work before, that is the answer.
   */
  fill(
    view: RequestRuntimeView,
    press: StepPress,
    link: Pick<ReadButtonLink, 'answers' | 'tooLong'>,
    sent?: Pick<StepConfirm, 'requestKey' | 'digest'>,
  ): Promise<StepAnswer | null>;
  confirm(
    view: RequestRuntimeView,
    press: StepPress,
    answers: StepAnswers,
    yes: StepConfirm,
  ): Promise<StepAnswer | null>;
  /** Whether any page of this release has a button that asks for a file: only
   * then is one taken in at all. */
  takesFiles(view: RequestRuntimeView): boolean;
  /** Holds a file for an ask of this button: its answer, or why not, in words.
   * Null for no such button or ask, and for who may not press it. */
  hold(
    view: RequestRuntimeView,
    press: StepPress,
    answers: StepAnswers,
    ask: string,
    file: { readonly name: string; readonly bytes: Uint8Array },
  ): Promise<{ readonly answer: string } | { readonly problem: string } | null>;
}

const carried = (
  text: string | null,
): Readonly<Record<string, string>> | null => {
  if (!text || text.length > 4_000) return null;
  try {
    const value: unknown = JSON.parse(text);
    return value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.values(value).every((one) => typeof one === 'string')
      ? (value as Record<string, string>)
      : null;
  } catch {
    return null;
  }
};

/** The answer to an ask for a file: where its rows are held, and its name. */
export const heldFileOf = (
  answer: string,
): { readonly id: string; readonly name: string } | null => {
  const [, id, name] = /^([0-9a-f-]{36}) (.{1,200})$/u.exec(answer) ?? [];
  return id && name && UUID.test(id) ? { id, name } : null;
};
/** BANK-LINES-1: where the rows of a file are held from the page that sends it to
 * the yes. Only its own person reads it back, in the company it was given for. */
export type StepFiles = Pick<
  NonNullable<RecordFileImportGateway['jobs']>,
  'keep' | 'held'
>;
export const STEP_FILE_BYTES = 4 * 1024 * 1024;

/** How a sealed answer begins (`StepEngine.seal`). */
export const SEALED_ANSWER = 'sealed.';
/** After the name of an ask: what it held on the page that was sent. */
export const BEFORE = '.before';
const DECIMAL = /^\d{1,24}(?:\.\d{1,12})?$/u;
const realDay = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/u.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);
/** Why an answer is none of its type, in words; null where it is one. */
export function wrongAnswer(
  { type, required, maximumLength, scanned }: StepAsk,
  label: string,
  value: string,
): string | null {
  if (!value) return required ? `Fill in “${label}”.` : null;
  switch (type) {
    case 'quantity':
    case 'amount':
      return DECIMAL.test(value) && Number(value) > 0
        ? null
        : `“${label}” is a number above 0, for example 12.50.`;
    case 'day':
      return realDay(value) ? null : `“${label}” is a day that exists.`;
    case 'minute':
      // The time as such is the engine's to judge, in the zone it knows.
      return /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/u.test(
        value,
      ) && realDay(value.slice(0, 10))
        ? null
        : `“${label}” is a day and a time.`;
    case 'yesNo':
      return value === 'yes' || value === 'no'
        ? null
        : `Say yes or no to “${label}”.`;
    case 'record':
    case 'company':
      // A scan may name one batch or unit of a record.
      return UUID.test(value) || (scanned && scannedThing(value))
        ? null
        : `Choose “${label}” from the list.`;
    case 'several':
      return value.length <= 20_000
        ? null
        : `Tick fewer of “${label}”: do it in parts.`;
    case 'file':
      return heldFileOf(value) ? null : `Choose a file for “${label}”.`;
    case 'choice':
      return value.length <= (maximumLength ?? 200)
        ? null
        : `Choose “${label}” from the list.`;
    case 'secret':
      // It is sealed by now; one that was too long was not taken.
      return value.startsWith(SEALED_ANSWER)
        ? null
        : `Keep “${label}” within ${String(maximumLength ?? 2_000)} characters.`;
    case 'text':
      return value.length <= (maximumLength ?? 2_000)
        ? null
        : `Keep “${label}” within ${String(maximumLength ?? 2_000)} characters.`;
  }
}
/** The lines of a group that say anything at all, by their number. */
const linesIn = ({ id, asks }: StepAskLines, answers: StepAnswers) =>
  [
    ...new Set(
      Object.keys(answers).flatMap((key) => {
        const [, group, at, ask] =
          /^([^.]+)\.(\d{1,4})\.([^.]+)$/u.exec(key) ?? [];
        return group === id &&
          answers[key] &&
          asks.some((one) => one.id === ask)
          ? [Number(at)]
          : [];
      }),
    ),
  ].sort((a, b) => a - b);

interface Button {
  readonly revision: PopupRevision;
  readonly entry: StepButtonEntry;
  readonly entityId: string | null;
  /** Of a page that is a list over a source. */
  readonly sourceId: string | null;
}
/** Whether a button acts on one row of a list, and not on the page's record. */
const actsOnRow = (
  entry: Pick<StepButtonEntry, 'button'> | null,
  revision: PopupRevision,
): boolean =>
  typeof entry?.button.on === 'object' ||
  (entry?.button.on === 'row' && buttonPlace(revision) === 'row');
/** One ask of a button, in the company's words and order. */
interface Worded {
  readonly ask: StepAsk | StepAskLines;
  readonly binding: string;
  readonly label: string;
  readonly source: PopupRevision['inputs'][number]['source'];
  /** Filled in beforehand, and still asked. */
  readonly open: boolean;
  /** BOOKS-EASE-1: the company lets it be picked from a list: only what this
   * person sees on that list is taken, and nothing is typed in its place. */
  readonly listed?: true;
}

/** Whether a person's form with this key did its work before: the receipt one of
 * these operations left. `null`: whichever it was, by the key alone. */
export type FormReceipts = (
  view: RequestRuntimeView,
  operationIds: readonly string[] | null,
  requestKey: string,
) => Promise<boolean>;
export const formReceipts =
  (pool: Pool): FormReceipts =>
  (view, operationIds, requestKey) =>
    withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        ((
          await client.query(
            `SELECT 1 FROM platform.semantic_operation_receipts
              WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3)
                AND ($4::text[] IS NULL OR action_id = ANY($4::text[]))
                AND idempotency_key = $5::uuid`,
            [
              view.tenantId,
              view.environmentId,
              view.principalId,
              operationIds,
              requestKey,
            ],
          )
        ).rowCount ?? 0) > 0,
      'read committed',
    );

/** Never "nothing was done": another press of the same form may still be at
 * work. An engine has no words of its own for this. */
const NOT_KNOWN =
  'It is not known yet whether this was done: somebody else is working on the same records, or the answer got lost. “Look again” only looks whether it was done. The other button does it, if it was not done; however often you press, it is done once at most.';
const notSettled = (cause?: unknown) =>
  Object.assign(new Error('step.notKnown', { cause }), { code: 'STEP_BUSY' });
/** An engine that found out itself that it cannot know (it catches the errors of
 * the database) answers with the reason `notKnown`; every other one throws. */
const settled = <T extends { readonly reason: string }>(why: T): T => {
  if (why.reason === 'notKnown') throw notSettled();
  return why;
};
const YES_RAN_OUT: ReadonlySet<string> = new Set([
  'SEMANTIC_OPERATION_CONFIRMATION_INVALID',
  'SEMANTIC_OPERATION_CONFIRMATION_STALE',
]);
const BUSY =
  'Somebody else is working on the same records just now. Look again in a moment.';

export function createStepButtonGateway(options: {
  readonly receipts: FormReceipts;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'previewTaskEligibility'
  >;
  readonly queryGateway: Pick<SemanticQueryGateway, 'invoke'>;
  readonly engines: StepEngines;
  /** The one reader of every source; without it no question has a list. */
  readonly rowsOfRecord?: SourceRowsOfRecord;
  /** Null where files are not taken: behind the real sign-in, for now. */
  readonly files?: () => StepFiles | null;
  /** Null where nothing reads a paper. */
  readonly paper?: AskedPaper | null;
}): StepButtonGateway {
  const { engines } = options;

  /** A page of the release, its record type and every button it was given. */
  const pageOf = (view: RequestRuntimeView, surfaceId: string) => {
    const surface = (
      view.projections.surface.payload as {
        readonly surfaces?: readonly {
          readonly surfaceId: string;
          readonly lifecycle?: string;
          readonly dataSourceQueryId?: string;
          readonly popupActions?: readonly CompiledPopup[];
          readonly list?: { readonly source?: { readonly sourceId: string } };
        }[];
      }
    ).surfaces?.find(
      (one) => one.surfaceId === surfaceId && one.lifecycle !== 'retired',
    );
    const entityId = (
      view.projections.query.payload as {
        readonly queries?: readonly {
          readonly queryId: string;
          readonly sourceEntityId: string;
        }[];
      }
    ).queries?.find(
      ({ queryId }) => queryId === surface?.dataSourceQueryId,
    )?.sourceEntityId;
    return {
      entityId: entityId ?? null,
      sourceId: surface?.list?.source?.sourceId ?? null,
      revisions: (surface?.popupActions ?? []).map(({ revision }) => revision),
    };
  };
  /** The buttons of a page that start an act and still are what was agreed. */
  const buttonsOf = (view: RequestRuntimeView, surfaceId: string) => {
    const { entityId, sourceId, revisions } = pageOf(view, surfaceId);
    return revisions.flatMap((revision): Button[] => {
      const { target, status } = revision;
      const entry =
        status === 'active' && target.kind === 'engineAction'
          ? buttonEntry(target.action)
          : null;
      return entry && buttonStands(revision) && engines.of(entry.kind)
        ? [{ revision, entry, entityId, sourceId }]
        : [];
    });
  };

  const shownAs = (revision: PopupRevision): StepButtonShown => ({
    actionId: revision.actionId,
    label: revision.label.text,
    title: revision.words?.title?.text ?? revision.label.text,
    yes: revision.words?.yes?.text ?? revision.label.text,
    place: buttonPlace(revision),
    ...(revision.part && { part: revision.part }),
  });
  const shown = ({ revision, entry, sourceId }: Button): StepButtonShown => ({
    ...shownAs(revision),
    ...(typeof entry.button.on === 'object'
      ? { source: entry.button.on.row }
      : actsOnRow(entry, revision) && sourceId && { source: sourceId }),
    ...(entry.button.onward && { onward: true as const }),
    ...(entry.button.window && { window: entry.button.window.address }),
  });

  const mayPress = async (
    view: RequestRuntimeView,
    { revision, entry }: Button,
    thing: StepThing,
    answers: StepAnswers,
  ) => {
    const { target } = revision;
    if (target.kind !== 'engineAction') return false;
    const engine = engines.of(entry.kind)!;
    const { company, readsOnly, ownerOnly } = entry.button;
    // Its engine asks the exact right of what was answered; and no operation
    // carries the right to read, or an owner's own.
    if (target.needs === 'any' || readsOnly || ownerOnly)
      return engine.may(view, thing, answers);
    // The company answered, or before that any the person has.
    const asked = !company
      ? [thing.company]
      : answers[company.ask]
        ? [answers[company.ask]!]
        : await engine.companies!(view);
    for (const one of asked)
      if (
        (await options.operationGateway.previewTaskEligibility(
          view,
          target.operationIds,
          one,
        )) === 'eligible'
      )
        return engine.may(view, thing, answers);
    return false;
  };

  const refused = (
    button: Button,
    { reason, sentence, named, wayOut, parts }: Omit<StepRefused, 'kind'>,
    before?: readonly string[],
  ): StepAnswer => {
    const { refusals } = button.entry.button;
    return {
      kind: 'refused',
      button: shown(button),
      // An entry that says the same of both does not tell them apart at all.
      reason:
        reason === 'notAllowed' && refusals.notAllowed === refusals.notFound
          ? 'notFound'
          : reason,
      sentence: sentence ?? refusals[reason] ?? BUTTON_REFUSALS.unavailable,
      ...(named && { named }),
      ...(wayOut && { wayOut }),
      ...(parts?.length && { parts }),
      ...(before?.length && { before }),
    };
  };

  /** The digest of a yes: the same button of the same release, the same thing,
   * answers and reading. */
  /** Of what was typed, only what a list that is open now is gone past with. */
  const pastHere = (
    waits: StepWaits | undefined,
    past: readonly GonePast[] = [],
  ) =>
    past.filter(({ key }) =>
      waits?.ready.checks.some(
        (one) => one.key === key && one.standing.state === 'open',
      ),
    );
  /** The yes is to what is gone past as well, and to the reasons. */
  const agreedPast = (agreed: unknown, past: readonly GonePast[]) =>
    past.length
      ? { agreed, readyPast: past.map((one) => ({ ...one })) }
      : agreed;
  const digestOf = (
    view: RequestRuntimeView,
    { revision, entry }: Button,
    press: StepPress,
    answers: StepAnswers,
    agreed: unknown,
    /** What was ticked, as it was read: another amount is another yes. */
    ticked: readonly StepChoice[] = [],
  ) =>
    canonicalizeAndHash({
      schema: 'northstar.step-button/v1',
      releaseId: view.release.releaseId,
      button: [revision.revisionId, buttonContract(entry)],
      press: { ...press },
      answers: { ...answers },
      agreed,
      ...(ticked.length && {
        ticked: ticked.map(({ id, amount }) => [id, amount ?? null]),
      }),
    }).contentHash;

  const thingOf = (
    entityId: string | null,
    place: string,
    press: StepPress,
    // A button of a row acts on that row wherever it stands, in a part too.
    onRow: boolean,
    sourceId: string | null,
  ): StepThing | null => {
    const named = (value: string | null) => value !== null && UUID.test(value);
    const rowNamed = (value: string | null) =>
      value !== null && /^[\x21-\x7e]{1,200}$/u.test(value);
    if (
      (press.company !== null && !UUID.test(press.company)) ||
      (place === 'list'
        ? press.recordId !== null
        : onRow
          ? press.recordId !== null && !named(press.recordId)
          : !named(press.recordId)) ||
      (onRow ? !rowNamed(press.rowId) : press.rowId !== null)
    )
      return null;
    return {
      entityId,
      company: press.company,
      recordId: press.recordId,
      surfaceId: press.surfaceId,
      rowId: press.rowId,
      ...((onRow || place === 'list') && sourceId && { sourceId }),
    };
  };
  const open = (view: RequestRuntimeView, press: StepPress) => {
    const button = buttonsOf(view, press.surfaceId).find(
      ({ revision }) => revision.actionId === press.actionId,
    );
    const thing =
      button &&
      thingOf(
        button.entityId,
        buttonPlace(button.revision),
        press,
        actsOnRow(button.entry, button.revision),
        button.sourceId,
      );
    return thing
      ? { button, engine: engines.of(button.entry.kind)!, thing }
      : null;
  };

  /** The same with what this very thing asks. No company worded those asks or
   * filled one in, so each is open to the person and starts empty. */
  const opened = async (
    view: RequestRuntimeView,
    press: StepPress,
  ): Promise<ReturnType<typeof open>> => {
    const found = open(view, press);
    const own = (await found?.engine.asks?.(view, found.thing)) ?? [];
    if (!found || !own.length) return found;
    const { entry, revision } = found.button;
    const button: StepButton = entry.button;
    const more = own.filter(
      (one): one is StepAskLines =>
        one.type === 'lines' && button.asks.some(({ id }) => id === one.id),
    );
    const asks = [
      ...button.asks.map((ask) => {
        const boxes = more.find(({ id }) => id === ask.id);
        return ask.type === 'lines' && boxes
          ? { ...ask, asks: [...ask.asks, ...boxes.asks] }
          : ask;
      }),
      ...own.filter((one) => !more.some(({ id }) => id === one.id)),
    ];
    const paths = [
      ...own
        .filter((one) => !more.some(({ id }) => id === one.id))
        .map(({ id }) => [id]),
      ...more.flatMap(({ id, asks: boxes }) =>
        boxes.map((box) => [id, box.id]),
      ),
    ];
    return {
      ...found,
      button: {
        ...found.button,
        entry: {
          ...entry,
          button: { ...button, asks },
        },
        revision: {
          ...revision,
          inputs: [
            ...revision.inputs,
            ...paths.map((path) => ({
              binding: stepAskId(revision.surface, ...path),
              source: { kind: 'userEntry' as const },
            })),
          ],
        } as PopupRevision,
      },
    };
  };

  /** What this very form of this person did already, however things stand now:
   * the act may be closed, the button taken off, a right gone. An act in parts
   * finds by itself what is done. */
  const already = async (
    view: RequestRuntimeView,
    press: StepPress,
    { requestKey, digest }: Pick<StepConfirm, 'requestKey' | 'digest'>,
  ): Promise<StepAnswer | null> => {
    const page = pageOf(view, press.surfaceId);
    const revision = page.revisions.find(
      ({ actionId }) => actionId === press.actionId,
    );
    if (!UUID.test(requestKey) || revision?.target.kind !== 'engineAction')
      return null;
    const { action, operationIds } = revision.target;
    const entry = buttonEntry(action);
    const thing = thingOf(
      page.entityId,
      buttonPlace(revision),
      press,
      actsOnRow(entry, revision),
      page.sourceId,
    );
    if (!thing || entry?.button.inParts) return null;
    const engine = engines.of(action);
    let did: StepDone | null = null;
    if (engine?.did)
      try {
        did = await engine.did(view, thing, requestKey);
      } catch (error) {
        // Under the form's own key the receipt below says whether it was done;
        // only what is said of the thing is out of reach. Keys made from it are
        // known to the engine alone: then a fault is never a "no".
        if (uncertainFailure(error)) throw error;
        if (entry?.button.keys !== 'form') throw notSettled(error);
      }
    if (!did && (await options.receipts(view, operationIds, requestKey)))
      did = { kind: 'done', says: [] };
    if (!did) return null;
    const { carry: _carry, once: _once, ...told } = did;
    void _carry;
    void _once;
    return {
      ...told,
      button: shownAs(revision),
      says: [
        'This was done already by this very form. Nothing was done a second time.',
        ...did.says,
      ],
      goesOn: null,
      digest,
      earlier: true,
    };
  };

  /** What is asked, in the company's order; the asks of a group in theirs. */
  const wordedAsks = ({ revision, entry }: Button) => {
    const nameOf = (binding: string) =>
      binding.slice(binding.indexOf(':ask.') + 5).split('.');
    const snake = (value: string) =>
      value.replace(/[A-Z]/gu, (c) => `_${c.toLowerCase()}`);
    const worded = (
      asks: readonly (StepAsk | StepAskLines)[],
      within?: string,
    ): Worded[] =>
      revision.inputs.flatMap(({ binding, label, source, asked, from }) => {
        const path = nameOf(binding);
        if (path.length !== (within ? 2 : 1)) return [];
        if (within && path[0] !== snake(within)) return [];
        const own = asks.find((one) => snake(one.id) === path.at(-1));
        const listed = from !== undefined && own?.type === 'text';
        const ask = listed
          ? {
              ...own,
              type: 'choice' as const,
              from: {
                sourceId: from.sourceId,
                answer: from.columnId,
                says: [from.columnId],
                ...(from.beside && { beside: [from.beside] }),
              },
            }
          : own;
        return ask
          ? [
              {
                ...(listed && { listed }),
                ask,
                binding,
                label: label?.text ?? ask.label,
                source,
                open: source.kind === 'userEntry' || asked === true,
              },
            ]
          : [];
      });
    return {
      top: worded(entry.button.asks),
      of: (group: StepAskLines) => worded(group.asks, group.id),
    };
  };

  /** What the company filled in, as words; a value of the record is read as
   * this person may read it, and is left to them where they may not. */
  const filledBefore = async (
    view: RequestRuntimeView,
    button: Button,
    press: StepPress,
  ): Promise<StepAnswers> => {
    const before: Record<string, string> = {};
    const top = wordedAsks(button).top;
    let values: Readonly<Record<string, unknown>> | null | undefined;
    for (const { ask, source } of top) {
      if (source.kind === 'constant') before[ask.id] = source.value;
      if (source.kind !== 'recordField') continue;
      values ??= await recordValues(view, press);
      const value = values?.[source.fieldId];
      if (typeof value === 'string' || typeof value === 'number')
        before[ask.id] = String(value);
    }
    return before;
  };
  const recordValues = async (view: RequestRuntimeView, press: StepPress) => {
    const surfaces = (
      view.projections.surface.payload as {
        surfaces: { surfaceId: string; dataSourceQueryId: string }[];
      }
    ).surfaces;
    const queryId = surfaces.find(
      ({ surfaceId }) => surfaceId === press.surfaceId,
    )!.dataSourceQueryId;
    const query = (
      view.projections.query.payload as {
        queries: {
          queryId: string;
          legalEntityScope?: {
            cardinality: string;
            operand: { parameterId: string };
          };
        }[];
      }
    ).queries.find((one) => one.queryId === queryId);
    const scope = query?.legalEntityScope;
    const read = await options.queryGateway
      .invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId,
        arguments: {
          recordId: press.recordId,
          ...(scope &&
            press.company && {
              [scope.operand.parameterId]:
                scope.cardinality === 'exactlyOne'
                  ? press.company
                  : [press.company],
            }),
        },
      } as never)
      .catch((error: unknown) => {
        // Not allowed or not there is empty, and is asked; a lost connection is
        // no answer at all.
        if (uncertainFailure(error)) throw error;
        return null;
      });
    return read?.records[0]?.values ?? null;
  };

  /** A value the record does not have, or that this person may not read, is
   * asked where the act needs it: else there would be no way on. */
  const askingWhatIsMissing = (button: Button, before: StepAnswers): Button => {
    const missing = new Set(
      wordedAsks(button).top.flatMap(({ ask, binding, source, open }) =>
        !open &&
        source.kind === 'recordField' &&
        ask.type !== 'lines' &&
        ask.required &&
        !before[ask.id]?.trim()
          ? [binding]
          : [],
      ),
    );
    if (!missing.size) return button;
    return {
      ...button,
      revision: {
        ...button.revision,
        inputs: button.revision.inputs.map((input) =>
          missing.has(input.binding)
            ? { ...input, asked: true as const }
            : input,
        ),
      },
    };
  };

  /** What the act is and what the company filled in, for the review. */
  const actOf = (
    button: Button,
    before: StepAnswers,
    answers: StepAnswers,
  ): StepActShown => ({
    label: button.entry.button.label,
    does: button.entry.button.does,
    effects: stepEffects(button.entry),
    fixed: wordedAsks(button).top.flatMap(({ ask, label, source, open }) => {
      if (ask.type === 'lines' || source.kind === 'userEntry') return [];
      // A name was looked up; where the person could change it, they chose it
      // on the form themselves.
      const byName = ['choice', 'record', 'company'].includes(ask.type);
      const value = byName
        ? open
          ? undefined
          : before[ask.id]
        : answers[ask.id];
      return value
        ? [
            {
              label:
                label === ask.label ? ask.label : `${ask.label} (“${label}”)`,
              value:
                ask.type === 'yesNo'
                  ? value === 'yes'
                    ? 'Yes'
                    : 'No'
                  : ask.type === 'day'
                    ? dayText(value)
                    : value,
            },
          ]
        : [];
    }),
  });

  /** Only what the entry asks for; the rest of a form is none of its business. */
  const taken = (button: Button, answers: StepAnswers) => {
    const { top } = wordedAsks(button);
    const found: Record<string, string> = {};
    for (const { ask, open } of top) {
      if (ask.type === 'lines') {
        for (const at of linesIn(ask, answers))
          for (const { id } of ask.asks)
            found[`${ask.id}.${String(at)}.${id}`] = (
              answers[`${ask.id}.${String(at)}.${id}`] ?? ''
            ).trim();
      } else if (open) found[ask.id] = (answers[ask.id] ?? '').trim();
    }
    return found;
  };

  /** What is left of a form in which another one was chosen of what all the rest is
   * about: that choice alone. Where none was chosen before, what somebody typed stays. */
  const startedAnew = (button: Button, typed: StepTyped | null) => {
    const ask = wordedAsks(button).top.find(
      (one) => one.ask.type !== 'lines' && one.ask.startsAnew,
    )?.ask;
    const before = ask && typed?.answers[`${ask.id}${BEFORE}`];
    if (!typed || before === undefined) return { typed, anew: false };
    if (before === (typed.answers[ask!.id] ?? ''))
      return { typed, anew: false };
    return {
      typed: {
        ...typed,
        answers: Object.fromEntries(
          Object.entries(typed.answers).filter(
            ([id, value]) => id === ask!.id || (before === '' && value !== ''),
          ),
        ),
      },
      anew: before !== '',
    };
  };

  const problemOf = (
    button: Button,
    answers: StepAnswers,
    closed: StepAnswers = {},
    free: readonly string[] = [],
  ): { readonly at: string; readonly says: string } | null => {
    const worded = wordedAsks(button);
    for (const { ask, label, open } of worded.top) {
      if (Object.hasOwn(closed, ask.id)) continue;
      if (ask.type === 'lines') {
        const lines = linesIn(ask, answers);
        if (!lines.length && ask.optional) continue;
        if (!lines.length)
          return {
            at: ask.id,
            says: `Fill in at least one line of “${label}”.`,
          };
        if (lines.length > ask.most)
          return {
            at: ask.id,
            says: `“${label}” takes ${String(ask.most)} lines at most; these are ${String(lines.length)}. Do it in parts.`,
          };
        for (const at of lines)
          for (const one of worded.of(ask)) {
            const id = `${ask.id}.${String(at)}.${one.ask.id}`;
            const says = wrongAnswer(
              one.ask as StepAsk,
              `${one.label}, line ${String(at + 1)}`,
              answers[id] ?? '',
            );
            if (says) return { at: id, says };
          }
      } else if (open || answers[ask.id]) {
        const says = wrongAnswer(
          free.includes(ask.id) ? { ...ask, required: false } : ask,
          label,
          answers[ask.id] ?? '',
        );
        if (says) return { at: ask.id, says };
      }
    }
    return null;
  };

  /** A question that names a source which tells this person nothing, or one with
   * nothing to pick whose answer a person can write as well. */
  const untold = (
    ask: StepAsk,
    choices: readonly StepChoice[] | undefined,
    /** What it hangs on is not answered yet: then its list is still to come. */
    waits = false,
  ) =>
    ask.type !== 'record' &&
    ask.type !== 'several' &&
    ((ask.from !== undefined && choices === undefined) ||
      (ask.written === true && !waits && !choices?.length));
  /** Whether what a question hangs on has no answer yet. */
  const waiting = (
    { after }: StepAsk,
    answers: StepAnswers,
    starts: StepAnswers,
  ) => after !== undefined && !(answers[after] || starts[after]);
  const narrowed = (
    choices: readonly StepChoice[],
    letters: string | undefined,
  ): readonly StepChoice[] => {
    const having = letters ? pickedByWords(choices, letters) : [];
    return having.length ? having : choices;
  };
  /** No form carries a list of thousands: the server looks the letters up. */
  const sent = (choices: readonly StepChoice[], chosen: string) =>
    choices.length <= MOST_SENT
      ? { choices }
      : {
          choices: choices.filter(({ id }) => id === chosen),
          many: choices.length,
        };
  /** Rows to tick have no letters: the first of them stand there, and all that
   * are ticked. */
  const rowsSent = (choices: readonly StepChoice[], chosen: string) => {
    if (choices.length <= MOST_SENT) return { choices };
    const ticked = new Set(tickedIn(chosen));
    return {
      choices: choices.filter(({ id }, at) => at < MOST_SENT || ticked.has(id)),
      many: choices.length,
    };
  };
  const BLANK_LINES = 5;
  const asked = (
    button: Button,
    asking: StepAsking,
    answers: StepAnswers,
    typed: boolean,
    problem: string | null,
    problemAt: string | undefined,
    letters: StepAnswers = {},
    /** What the form before did not ask starts as in a new one. */
    fresh: ReadonlySet<string> = new Set(),
  ): StepAnswer & { readonly kind: 'ask' } => {
    const worded = wordedAsks(button);
    const deciding = new Set(
      flatAsks(button.entry.button.asks).map(({ ask }) =>
        ask.type === 'lines' ? undefined : ask.after,
      ),
    );
    const said = (key: string) =>
      fresh.has(key) ? answers[key] || undefined : answers[key];
    const one = (
      ask: StepAsk,
      label: string,
      key: string,
      offeredAs: string,
      choices: readonly StepChoice[] | undefined,
      waits = waiting(ask, answers, asking.starts),
    ): StepAskShown => ({
      id: key,
      label,
      // Without a list for this person it is typed.
      type: untold(ask, choices, waits) ? 'text' : ask.type,
      required: ask.required && !asking.free?.includes(key),
      ...(ask.maximumLength && { maximumLength: ask.maximumLength }),
      ...(ask.takes && { takes: ask.takes }),
      ...(key === ask.id && deciding.has(key) && { decides: true as const }),
      ...(ask.startsAnew && { startsAnew: true as const }),
      // A secret is typed again, never drawn, not even sealed.
      value:
        ask.type === 'secret'
          ? ''
          : ((said(key) || asking.fills?.[key]) ??
            said(key) ??
            (typed && !fresh.has(key)
              ? ''
              : (asking.first?.[key] ??
                (ask.starts === 'now' ? asking.starts[key] : undefined) ??
                // The only one there is to pick stands there already.
                (ask.from && ask.type === 'choice' && ask.required
                  ? choices?.length === 1
                    ? choices[0]!.id
                    : ''
                  : '')))),
      ...(['choice', 'several', 'record', 'company'].includes(ask.type) &&
        !untold(ask, choices, waits) &&
        (ask.type === 'several' ? rowsSent : sent)(
          narrowed(choices ?? [], letters[key]),
          answers[key] ?? asking.starts[key] ?? '',
        )),
      ...(ask.written &&
        (asking.partly?.includes(ask.id) ||
          (ask.type === 'several' &&
            !waits &&
            (!choices?.length || choices.length > MOST_SENT))) && {
          open: true as const,
        }),
      list: offeredAs,
      ...(letters[key] && { letters: letters[key] }),
      ...(worded.top.some(
        ({ ask: other }) =>
          'after' in other &&
          other.after === ask.id &&
          !Object.hasOwn(asking.closed ?? {}, other.id) &&
          !asking.choices?.[other.id]?.length,
      ) && { leads: true as const }),
      ...(asking.of?.[key] && { of: asking.of[key] }),
      // What is secret never stands in an address or goes to another form either.
      ...((ask.private || ask.type === 'secret') && {
        private: true as const,
      }),
      // A text may be typed all the same: these are what it is likely to be.
      ...(ask.type === 'text' && choices?.length && sent(choices, '')),
    });
    return {
      kind: 'ask',
      button: shown(button),
      parts: asking.parts,
      hints: [
        ...(asking.hints ?? []),
        // Never an empty menu: it is written, and that is said.
        ...worded.top.flatMap(({ ask, open }) =>
          open &&
          ask.type !== 'lines' &&
          ask.written &&
          !Object.hasOwn(asking.closed ?? {}, ask.id) &&
          !asking.choices?.[ask.id]?.length &&
          !waiting(ask, answers, asking.starts) &&
          !asking.hints?.some(
            (one) => typeof one !== 'string' && one.ask === ask.id,
          )
            ? [
                {
                  ask: ask.id,
                  says: 'Nothing is listed here for you. Write it if you know it.',
                },
              ]
            : [],
        ),
      ],
      problem,
      ...(problem !== null && problemAt !== undefined && { problemAt }),
      ...(asking.closed && {
        closed: worded.top.flatMap(({ ask, label }) =>
          asking.closed![ask.id]
            ? [{ label, says: asking.closed![ask.id]! }]
            : [],
        ),
      }),
      asks: worded.top
        .filter(
          ({ ask, open }) =>
            open &&
            !Object.hasOwn(asking.closed ?? {}, ask.id) &&
            !asking.later?.includes(ask.id),
        )
        .map(({ ask, label }): StepAskShown | StepAskLinesShown => {
          if (ask.type !== 'lines')
            return one(ask, label, ask.id, ask.id, asking.choices?.[ask.id]);
          const last = linesIn(ask, answers).at(-1) ?? -1;
          const count = Math.min(ask.most, last + 1 + BLANK_LINES);
          return {
            id: ask.id,
            label,
            type: 'lines',
            most: ask.most,
            lines: Array.from({ length: count }, (_, at) =>
              worded
                .of(ask)
                .filter(
                  (inner) =>
                    !Object.hasOwn(
                      asking.closed ?? {},
                      `${ask.id}.${inner.ask.id}`,
                    ),
                )
                .map((inner) =>
                  one(
                    inner.ask as StepAsk,
                    inner.label,
                    `${ask.id}.${String(at)}.${inner.ask.id}`,
                    `${ask.id}.${inner.ask.id}`,
                    asking.choices?.[`${ask.id}.${inner.ask.id}`],
                  ),
                ),
            ),
          };
        }),
    };
  };

  /** What a company filled in by its name, as the engine's own choice of it. */
  const byName = (
    button: Button,
    before: StepAnswers,
    { choices }: StepAsking,
    answers: StepAnswers,
  ): StepAnswers | null => {
    let next: Record<string, string> | null = null;
    for (const { ask, source } of wordedAsks(button).top) {
      const words = before[ask.id];
      if (
        source.kind !== 'constant' ||
        !words ||
        !['choice', 'record', 'company'].includes(ask.type) ||
        answers[ask.id]
      )
        continue;
      const named = (choices?.[ask.id] ?? []).filter(
        ({ label }) =>
          label.trim().toLowerCase() === words.trim().toLowerCase(),
      );
      if (named.length === 1)
        next = { ...(next ?? answers), [ask.id]: named[0]!.id };
    }
    return next;
  };

  const choicesOf = (
    all: readonly { readonly id: string; readonly offered: AskChoices }[],
  ) =>
    Object.fromEntries(
      all.flatMap(({ id, offered }) =>
        offered.kind === 'offered' ? [[id, offered.choices]] : [],
      ),
    );
  /** The same words whatever was sent: they never tell what is on the list. */
  const noListWords = (label: string, why: 'kept' | 'tooMany' | 'empty') =>
    why === 'empty'
      ? `“${label}” is picked from a list with nothing on it that you may see, so it cannot be answered here yet.`
      : why === 'kept'
        ? `“${label}” is picked from a list that you may not see, or that is not there any more, so it cannot be answered here.`
        : `“${label}” is picked from a list with more than ${String(MOST_CHOICES)} rows, which is too long to pick from.`;

  /** BOOKS-EASE-1: the lists the questions of a button name, read once for one
   * press and company; an engine's own offer for the same ask goes first. */
  const listsOf = (view: RequestRuntimeView, button: Button) => {
    const read = options.rowsOfRecord && readOnce(options.rowsOfRecord);
    const known = new Map<string, Promise<AskChoices>>();
    const { top, of: within } = wordedAsks(button);
    const asks = top.flatMap(({ ask, listed = false, label }) =>
      ask.type === 'lines'
        ? within(ask).map((one) => ({
            id: `${ask.id}.${one.ask.id}`,
            ask: one.ask as StepAsk,
            listed: one.listed === true,
            label: one.label,
          }))
        : [{ id: ask.id, ask, listed, label }],
    );
    const lists = async (
      company: string | null | undefined,
      answers: StepAnswers,
    ) =>
      !read
        ? []
        : Promise.all(
            asks.flatMap(({ id, listed, label, ask: { from } }) => {
              const of = from?.company ? answers[from.company] : company;
              if (!from || !of || !UUID.test(of)) return [];
              const question = JSON.stringify([of, from]);
              const asked =
                known.get(question) ?? choicesFrom(read, view, of, from);
              known.set(question, asked);
              return [
                asked.then((offered) => ({ id, listed, label, offered })),
              ];
            }),
          );
    return async (
      seen: StepAsking,
      company: string | null | undefined,
      answers: StepAnswers,
    ): Promise<StepAsking> => {
      const all = (await lists(company, answers)).filter(
        ({ id, listed }) =>
          (listed || !seen.choices?.[id]) &&
          !Object.hasOwn(seen.closed ?? {}, id),
      );
      if (!all.length) return seen;
      return {
        ...seen,
        // What a company lets be picked goes before what its engine offers.
        choices: {
          ...choicesOf(all.filter(({ listed }) => !listed)),
          ...seen.choices,
          ...choicesOf(all.filter(({ listed }) => listed)),
        },
        closed: {
          ...seen.closed,
          ...Object.fromEntries(
            all.flatMap(({ id, listed, label, offered }) =>
              !listed
                ? []
                : offered.kind !== 'offered'
                  ? [[id, noListWords(label, offered.kind)]]
                  : offered.choices.length
                    ? []
                    : [[id, noListWords(label, 'empty')]],
            ),
          ),
        },
        hints: [
          ...(seen.hints ?? []),
          ...all.flatMap(({ id, listed, offered }) =>
            offered.kind === 'offered'
              ? offered.said.map((says) => ({ ask: id, says }))
              : listed
                ? []
                : [
                    {
                      ask: id,
                      says:
                        offered.kind === 'kept'
                          ? 'You may not see the list this is picked from, or it is not there yet. Type it.'
                          : `The list this is picked from has more than ${String(MOST_CHOICES)} rows. Type it.`,
                    },
                  ],
          ),
        ],
      };
    };
  };

  /** What was typed to find one of a list: the one it means, or what is wrong.
   * It is looked for among what this person is offered and nowhere else. */
  const foundByWords = async (
    button: Button,
    answers: StepAnswers,
    typed: StepAnswers,
    offers: (answers: StepAnswers) => Promise<StepAsking | null>,
  ) => {
    const { top, of } = wordedAsks(button);
    const boxes = top.flatMap(({ ask, label, open }) =>
      !open
        ? []
        : ask.type !== 'lines'
          ? [{ key: ask.id, offeredAs: ask.id, ask, label }]
          : [
              ...new Set(
                Object.keys(typed).flatMap((key) => {
                  const [group, at] = key.split('.');
                  return group === ask.id && /^\d{1,4}$/u.test(at ?? '')
                    ? [Number(at)]
                    : [];
                }),
              ),
            ].flatMap((at) =>
              of(ask).map((one) => ({
                key: `${ask.id}.${String(at)}.${one.ask.id}`,
                offeredAs: `${ask.id}.${one.ask.id}`,
                ask: one.ask as StepAsk,
                label: `${one.label}, line ${String(at + 1)}`,
              })),
            ),
    );
    let next = answers;
    let seen: StepAsking | null = null;
    const letters: Record<string, string> = {};
    let problem: { at: string; says: string } | null = null;
    for (const { key, offeredAs, ask, label } of boxes) {
      const words = typed[key]?.trim();
      if (!words || next[key] || !['choice', 'company'].includes(ask.type))
        continue;
      seen ??= await offers(next);
      if (!seen) break;
      const choices = seen.choices?.[offeredAs] ?? [];
      const partly =
        ask.written === true &&
        (!choices.length || seen.partly?.includes(offeredAs) === true);
      // A number that is not on a list of a part is that number: no other one
      // that begins like it is taken in its place.
      const same = choices.find(({ id }) => id === words);
      const { one, having } =
        partly && /^\d[\d:-]*$/u.test(words)
          ? { one: same, having: [] }
          : pickedOne(choices, words);
      if (one || (partly && !having.length)) {
        next = { ...next, [key]: one?.id ?? words };
        // What hangs on it is offered anew.
        if (top.some(({ ask: one }) => 'after' in one && one.after === ask.id))
          seen = null;
        continue;
      }
      letters[key] = words;
      problem ??= {
        at: key,
        says:
          having.length === 1
            ? `Nothing on the list is “${words}”. If you mean ${having[0]!.label}, choose it.`
            : having.length
              ? `${String(having.length)} have “${words}”. Choose “${label}” from them.`
              : `Nothing on the list has “${words}”. Choose “${label}” from the list.`,
      };
    }
    return { answers: next, letters, problem };
  };

  /** Everything up to the comparison: the same for a look and for a yes. */
  const reading = async (
    view: RequestRuntimeView,
    { button: stored, engine, thing }: NonNullable<ReturnType<typeof open>>,
    press: StepPress,
    typed: StepTyped | null,
    editing: boolean,
    proof: string | null = null,
    requestKey?: string,
    /** From a link: what it does not say starts as it does without one. */
    linked = false,
  ) => {
    const before = await filledBefore(view, stored, press);
    const button = askingWhatIsMissing(stored, before);
    const act = (answers: StepAnswers) => actOf(button, before, answers);
    const byWords = new Set(
      wordedAsks(button)
        .top.filter(
          ({ ask, source }) =>
            source.kind === 'constant' &&
            ['choice', 'record', 'company'].includes(ask.type),
        )
        .map(({ ask }) => ask.id),
    );
    const start = Object.fromEntries(
      Object.entries(before).filter(([id]) => !byWords.has(id)),
    );
    let answers: StepAnswers = typed
      ? { ...start, ...(linked ? typed.answers : taken(button, typed.answers)) }
      : start;
    // Nothing is left to ask: the button opens on its review, or on its page
    // where only a question is left that may stay without an answer.
    const nothingAsked = !wordedAsks(button).top.some(
      ({ ask, open }) =>
        open &&
        (ask.type === 'lines' || ask.required || !button.entry.button.opens),
    );
    let filled = nothingAsked || (!editing && typed !== null);
    // A record the company named itself is looked for by that name.
    const search: StepAnswers = {
      ...Object.fromEntries(
        wordedAsks(button).top.flatMap(({ ask }) =>
          ask.type === 'record' && byWords.has(ask.id)
            ? [[ask.id, before[ask.id]!]]
            : [],
        ),
      ),
      ...typed?.search,
    };
    const withLists = listsOf(view, button);
    const companyOf = (now: StepAnswers, starts: StepAnswers = {}) => {
      const ask = button.entry.button.company?.ask;
      return ask ? now[ask] || starts[ask] : thing.company;
    };
    const ask = async (
      now: StepAnswers,
      given: Parameters<StepEngine['read']>[3],
    ) => {
      const seen = await engine.read(view, thing, now, given);
      return seen.kind === 'ask'
        ? withLists(seen, companyOf(now, seen.starts), now)
        : seen.kind === 'review'
          ? warnedInside(seen)
          : seen;
    };
    const found = typed
      ? await foundByWords(button, answers, typed.search, async (now) => {
          const seen = await ask(now, { filled: false, search, proof });
          return seen.kind === 'ask' ? seen : null;
        })
      : null;
    answers = found?.answers ?? answers;
    const letters = found?.letters ?? {};
    /** What was picked is called on its list. */
    const namesNow = async (): Promise<StepAnswers> => {
      const { choices = {} } = await withLists(
        { kind: 'ask', parts: [], starts: {}, problem: null },
        companyOf(answers),
        answers,
      );
      return Object.fromEntries(
        Object.entries(choices).flatMap(([id, all]) => {
          const one = all.find((each) => each.id === answers[id]);
          return one ? [[id, one.label]] : [];
        }),
      );
    };
    /** Every row that is ticked, as it stands on its list now. */
    const tickedNow = async () => {
      const several = wordedAsks(button).top.flatMap((one) =>
        one.ask.type === 'several' && one.ask.from && answers[one.ask.id]
          ? [{ ...one, ask: one.ask }]
          : [],
      );
      if (!several.length) return { rows: [], parts: [], gone: null };
      const { choices = {} } = await withLists(
        { kind: 'ask', parts: [], starts: {}, problem: null },
        companyOf(answers),
        answers,
      );
      const rows: StepChoice[] = [];
      const facts: { label: string; value: string }[] = [];
      for (const { ask: of, label } of several) {
        const all = choices[of.id];
        // Typed by who may not see the list: the engine alone judges it.
        if (!all) continue;
        const ids = tickedIn(answers[of.id]!);
        const those = all.filter(({ id }) => ids.includes(id));
        if (those.length < ids.length && !of.written)
          return {
            rows: [],
            parts: [],
            gone: {
              at: of.id,
              says: `Something you ticked in “${label}” is not on the list any more. Look at it again.`,
            },
          };
        rows.push(...those);
        facts.push({ label, value: tickedWords(all, ids) });
      }
      return {
        rows,
        parts: facts.length ? [{ kind: 'facts' as const, rows: facts }] : [],
        gone: null,
      };
    };
    /** What the company lets be picked, as it stands on its list now: only that
     * is an answer, and where this person has no list nothing is. */
    const listedNow = async () => {
      const { top, of } = wordedAsks(button);
      const listed = top.flatMap((one) =>
        one.ask.type === 'lines'
          ? of(one.ask).flatMap((inner) =>
              inner.listed
                ? linesIn(one.ask as StepAskLines, answers).map((at) => ({
                    id: `${one.ask.id}.${String(at)}.${inner.ask.id}`,
                    offeredAs: `${one.ask.id}.${inner.ask.id}`,
                    ask: inner.ask as StepAsk,
                    label: `${inner.label}, line ${String(at + 1)}`,
                  }))
                : [],
            )
          : one.listed
            ? [
                {
                  id: one.ask.id,
                  offeredAs: one.ask.id,
                  ask: one.ask as StepAsk,
                  label: one.label,
                },
              ]
            : [],
      );
      if (!listed.length) return null;
      const { choices = {}, closed: none = {} } = await withLists(
        { kind: 'ask', parts: [], starts: {}, problem: null },
        companyOf(answers),
        answers,
      );
      let wrong: { at: string; says: string } | null = null;
      const kept: Record<string, string> = {};
      for (const { id, offeredAs, ask: of, label } of listed) {
        const value = answers[id] ?? '';
        if (none[offeredAs] !== undefined) {
          if (value) kept[id] = '';
          if (of.required || value) wrong ??= { at: id, says: none[offeredAs] };
        } else if (
          value &&
          !choices[offeredAs]?.some((one) => one.id === value)
        )
          wrong ??= {
            at: id,
            says: choices[offeredAs]
              ? `What was chosen for “${label}” is not on the list, or not any more. Choose from the list.`
              : `Choose the company first, then “${label}” from its list.`,
          };
      }
      if (Object.keys(kept).length) answers = { ...answers, ...kept };
      return wrong;
    };
    // Two choices that depend on one another are filled in one after the other.
    let closed: StepAnswers = {};
    let free: readonly string[] = [];
    let nothingLeft = false;
    let unlisted: Awaited<ReturnType<typeof listedNow>> = null;
    for (let turn = 0; ; turn += 1) {
      const ticked = await tickedNow();
      // What was sent and may not be is refused, though it was taken off.
      unlisted = (await listedNow()) ?? unlisted;
      const problem = filled
        ? (unlisted ??
          found?.problem ??
          problemOf(button, answers, closed, free) ??
          ticked.gone)
        : null;
      // What the company filled in by a name has to be found before anything is
      // read with it.
      const open = [...byWords].find((id) => !answers[id]);
      const seen = await ask(answers, {
        filled: filled && problem === null && open === undefined,
        search,
        proof,
        ...(requestKey && UUID.test(requestKey) && { requestKey }),
        ...(filled && { named: await namesNow() }),
        byButton: Object.keys(before).filter(
          (id) => before[id] === answers[id],
        ),
        ...(typed && { seenBefore: Object.keys(typed.answers) }),
      });
      if (seen.kind !== 'ask') {
        // Something is still wrong or missing: it is asked, never run.
        if (
          seen.kind !== 'review' ||
          (!problem && filled && open === undefined)
        )
          return {
            seen:
              seen.kind === 'review'
                ? { ...seen, parts: [...ticked.parts, ...seen.parts] }
                : seen,
            answers,
            problem: null,
            button,
            act,
            letters,
            ticked: ticked.rows,
          };
        return {
          seen: null,
          letters,
          ticked: [],
          answers,
          problem: problem?.says ?? null,
          problemAt: problem?.at,
          button,
          act,
        };
      }
      // The engine asks nothing of this person: the button opens on its review.
      if (
        !filled &&
        typed === null &&
        seen.problem === null &&
        seen.closed &&
        wordedAsks(button).top.every(
          ({ ask, open: asks }) =>
            !asks ||
            (Object.hasOwn(seen.closed!, ask.id) &&
              // BOOKS-EASE-1: a list this person may not see closes a question
              // that is asked: that is said, and nothing goes on by itself.
              (ask.type === 'lines' || !ask.from)),
        )
      ) {
        filled = true;
        // As its yes will send it: every question, and no answer.
        answers = { ...answers, ...taken(button, {}) };
        closed = { ...closed, ...seen.closed };
        continue;
      }
      // AI-SEND-1: of this very thing nothing is asked, so it is read at once.
      if (
        !nothingLeft &&
        !linked &&
        seen.closed &&
        seen.problem === null &&
        wordedAsks(button).top.every(
          ({ ask, open }) =>
            !open ||
            (Object.hasOwn(seen.closed!, ask.id) &&
              // BOOKS-EASE-1: a list this person may not see is said, not skipped.
              (ask.type === 'lines' || !ask.from)),
        )
      ) {
        nothingLeft = filled = true;
        closed = { ...seen.closed };
        // A look and its yes are one, whatever a form sent for what is not asked:
        // the same answers as the rule before this one leaves.
        answers = { ...answers, ...taken(button, {}) };
        continue;
      }
      // What this person is not asked, or may leave empty, is no answer that is missing.
      if (problem && turn < 8 && (seen.closed || seen.free)) {
        const already = Object.keys(closed).length + free.length;
        closed = { ...closed, ...seen.closed };
        free = [...new Set([...free, ...(seen.free ?? [])])];
        if (Object.keys(closed).length + free.length > already) continue;
      }
      const named = turn < 8 ? byName(button, before, seen, answers) : null;
      if (!named) {
        const lost =
          open === undefined
            ? undefined
            : wordedAsks(button).top.find(({ ask }) => ask.id === open);
        return {
          seen,
          answers,
          button,
          act,
          letters,
          ticked: [],
          // Beside a box only where the sentence is about it.
          problemAt: problem
            ? problem.at
            : seen.problem === null
              ? undefined
              : seen.problemAt,
          problem:
            problem?.says ??
            seen.problem ??
            (lost && !lost.open
              ? `“${lost.label}” is “${before[lost.ask.id]!}” on this button, and that is not offered to you here.`
              : null),
        };
      }
      answers = named;
    }
  };

  return Object.freeze({
    takesFiles: (view: RequestRuntimeView) =>
      Boolean(options.files?.()) &&
      (
        (
          view.projections.surface.payload as {
            readonly surfaces?: readonly { readonly surfaceId: string }[];
          }
        ).surfaces ?? []
      ).some(({ surfaceId }) =>
        buttonsOf(view, surfaceId).some(({ entry }) =>
          entry.button.asks.some(({ type }) => type === 'file'),
        ),
      ),
    async hold(
      view: RequestRuntimeView,
      press: StepPress,
      answers: StepAnswers,
      asks: string,
      file: { readonly name: string; readonly bytes: Uint8Array },
    ) {
      const found = open(view, press);
      const files = options.files?.();
      if (
        !found ||
        !files ||
        !found.button.entry.button.asks.some(
          ({ id, type }) => id === asks && type === 'file',
        ) ||
        !(await mayPress(
          view,
          found.button,
          found.thing,
          taken(found.button, answers),
        ))
      )
        return null;
      const { company: by } = found.button.entry.button;
      const company = by ? answers[by.ask] : found.thing.company;
      if (!company || !UUID.test(company))
        return { problem: 'Choose the company first, then the file.' };
      if (file.bytes.length > STEP_FILE_BYTES)
        return {
          problem: `This file is larger than ${String(STEP_FILE_BYTES / 1024 / 1024)} MB. Bring it in two parts.`,
        };
      const name =
        file.name
          .replaceAll(/[\p{Cc}\p{Cf}]/gu, '')
          .trim()
          .slice(0, 200) || 'File';
      let bytes = file.bytes;
      if (paperType(bytes)) {
        const question = engines.of(found.button.entry.kind)?.paper;
        if (!question || !options.paper)
          return {
            problem:
              'A PDF or a picture cannot be read here. Choose the file as a table or as data.',
          };
        const said = await options.paper({ name, bytes }, question);
        if ('problem' in said) return said;
        bytes = Buffer.from(said.text);
      }
      const kept = await files.keep(view, company, {
        bytes,
        name,
        asSheet: true,
      });
      return 'problem' in kept
        ? kept
        : { answer: `${kept.job} ${kept.name.trim()}` };
    },
    async scanned(
      view: RequestRuntimeView,
      at: Parameters<StepButtonGateway['scanned']>[1],
      record: Parameters<StepButtonGateway['scanned']>[2],
    ) {
      const found: StepScanStart[] = [];
      for (const button of buttonsOf(view, at.surfaceId)) {
        const { scan, actionId, label } = button.revision;
        const engine = engines.of(button.entry.kind)!;
        if (scan?.on !== 'page' || !engine.takes) continue;
        const ask = wordedAsks(button).top.find(
          ({ binding }) => binding === scan.fills,
        )?.ask;
        const thing = thingOf(
          button.entityId,
          'record',
          { ...at, actionId, rowId: null },
          false,
          null,
        );
        if (!ask || !thing) continue;
        // The number of a batch or unit goes along: it is that very one.
        const answers = { [ask.id]: scannedText(record) };
        if (
          (await engine.takes(view, thing, ask.id, record)) &&
          (await mayPress(view, button, thing, answers))
        )
          found.push({ actionId, label: label.text, answers });
      }
      return found;
    },
    async sealed(
      view: RequestRuntimeView,
      press: StepPress,
      answers: StepAnswers,
    ) {
      const found = open(view, press);
      const secrets = (found?.button.entry.button.asks ?? []).filter(
        (ask): ask is StepAsk => ask.type === 'secret',
      );
      if (!found || !secrets.length) return answers;
      const kept: Record<string, string> = { ...answers };
      for (const { id, maximumLength = 2_000 } of secrets) {
        const value = kept[id];
        if (!value || value.startsWith(SEALED_ANSWER)) continue;
        // Without a seal, or too long, it goes no further than this.
        kept[id] =
          found.engine.seal && value.length <= maximumLength
            ? await found.engine.seal(view, found.thing, id, value)
            : 'x';
      }
      return kept;
    },
    async offered(
      view: RequestRuntimeView,
      at: Parameters<StepButtonGateway['offered']>[1],
    ) {
      const found = await Promise.all(
        buttonsOf(view, at.surfaceId).map(async (button) => {
          if (at.archived && !button.entry.button.onRemoved) return [];
          const engine = engines.of(button.entry.kind)!;
          const thing: StepThing = {
            entityId: button.entityId,
            company: at.company,
            recordId: at.recordId,
            surfaceId: at.surfaceId,
            rowId: null,
            ...(buttonPlace(button.revision) === 'list' &&
              button.sourceId && { sourceId: button.sourceId }),
          };
          if (!(await mayPress(view, button, thing, {}))) return [];
          if (!engine.there) return [shown(button)];
          const there = await engine.there(view, thing);
          return there
            ? [
                {
                  ...shown(button),
                  ...(there.count !== undefined && { count: there.count }),
                },
              ]
            : [];
        }),
      );
      return found.flat();
    },
    async read(
      view: RequestRuntimeView,
      press: StepPress,
      typed: StepTyped | null,
      editing = false,
      sent?: StepConfirm,
      requestKey: string | undefined = sent?.requestKey,
    ) {
      try {
        // "Look again" first says whether this form has done it by now.
        const told = sent && (await already(view, press, sent));
        return told ?? (await look(view, press, typed, editing, requestKey));
      } catch (error) {
        if (!uncertainFailure(error)) throw error;
        const found = open(view, press);
        if (!found) return null;
        return sent?.digest
          ? notKnown(found.button.revision, sent)
          : refused(found.button, { reason: 'busy', sentence: BUSY });
      }
    },
    async fill(
      view: RequestRuntimeView,
      press: StepPress,
      link: Pick<ReadButtonLink, 'answers' | 'tooLong'>,
      sent?: Pick<StepConfirm, 'requestKey' | 'digest'>,
    ) {
      try {
        const told = sent && (await already(view, press, sent));
        return told ?? (await fill(view, press, link));
      } catch (error) {
        const found = uncertainFailure(error) ? open(view, press) : null;
        if (!found) throw error;
        return refused(found.button, { reason: 'busy', sentence: BUSY });
      }
    },
    async confirm(
      view: RequestRuntimeView,
      press: StepPress,
      typed: StepAnswers,
      yes: StepConfirm,
    ) {
      if (!UUID.test(yes.requestKey)) return null;
      const before = () => {
        const found = open(view, press);
        const carry = found && carried(yes.carry);
        return found?.button.entry.button.inParts && carry
          ? found.engine.soFar?.(carry)
          : undefined;
      };
      const unknown = (error: unknown) => {
        const revision = pageOf(view, press.surfaceId).revisions.find(
          ({ actionId }) => actionId === press.actionId,
        );
        if (!revision || !uncertainFailure(error)) throw error;
        return notKnown(revision, yes, before());
      };
      try {
        // Sent again because an answer was lost: what it did is told, and
        // nothing is done a second time, however things stand now.
        const told = await already(view, press, yes);
        if (told) return told;
        const answer = await act(view, press, typed, yes);
        // The same form pressed twice at the same moment: what the later press
        // finds changed is the work of the other, so it is asked once more.
        if (answer?.kind === 'refused' || answer?.kind === 'nothing')
          return (await already(view, press, yes)) ?? answer;
        return answer;
      } catch (error) {
        // The other press may have gone through; if nobody can say, that is the
        // answer.
        try {
          const told = await already(view, press, yes);
          if (told) return told;
        } catch (again) {
          return unknown(again);
        }
        return unknown(error);
      }
    },
  });

  /** What an act is, where nothing was read: what the company fixed itself. */
  function plainAct(revision: PopupRevision): StepActShown | null {
    const entry =
      revision.target.kind === 'engineAction'
        ? buttonEntry(revision.target.action)
        : null;
    if (!entry) return null;
    const button = { revision, entry, entityId: null, sourceId: null };
    const fixed = Object.fromEntries(
      wordedAsks(button).top.flatMap(({ ask, source, open }) =>
        source.kind === 'constant' && !open ? [[ask.id, source.value]] : [],
      ),
    );
    return actOf(button, fixed, fixed);
  }

  function notKnown(
    revision: PopupRevision,
    yes: StepConfirm,
    before?: readonly string[],
  ): StepAnswer {
    return {
      kind: 'unknown',
      button: shownAs(revision),
      act: plainAct(revision),
      sentence: NOT_KNOWN,
      yes,
      ...(before?.length && { before }),
    };
  }

  /** The form with what a link says, as far as this person could choose it. */
  async function fill(
    view: RequestRuntimeView,
    press: StepPress,
    link: Pick<ReadButtonLink, 'answers' | 'tooLong'>,
  ): Promise<StepAnswer | null> {
    const plain = await look(view, press, null, true);
    // A missing right, a record that is not there: the answer of a press.
    if (!plain || plain.kind === 'refused' || plain.kind === 'nothing')
      return plain;
    if (plain.kind !== 'ask')
      return { kind: 'nothing', button: plain.button, says: LINK_NO_FORM };
    const found = (await opened(view, press))!;
    const before = await filledBefore(view, found.button, press);
    const worded = wordedAsks(askingWhatIsMissing(found.button, before));
    /** What the form of this very person asks, in its order. */
    const asks = plain.asks.flatMap((shown) => {
      const { ask, label } = worded.top.find(({ ask }) => ask.id === shown.id)!;
      return ask.type === 'lines'
        ? Array.from({ length: ask.most }, (_, at) =>
            worded.of(ask).map((one) => ({
              ask: one.ask as StepAsk,
              id: `${ask.id}.${String(at)}.${one.ask.id}`,
              offeredAs: `${ask.id}.${one.ask.id}`,
              label: `${one.label}, line ${String(at + 1)}`,
            })),
          ).flat()
        : [{ ask, id: ask.id, offeredAs: ask.id, label }];
    });
    const given = asks.filter(({ id }) => link.answers[id]?.trim());
    const names = new Set(asks.map(({ id }) => id));
    let kept = given.filter(
      ({ ask, id, label }) =>
        mayStandInLink(ask) &&
        typeable(link.answers[id]!) &&
        wrongAnswer(ask, label, link.answers[id]!.trim()) === null,
    );
    const answersOf = (some: typeof kept): StepAnswers =>
      Object.fromEntries(some.map(({ id }) => [id, link.answers[id]!.trim()]));
    const named = ['choice', 'record', 'company'];
    let form = plain;
    for (let turn = 0; kept.length; turn += 1) {
      const answer = await look(
        view,
        press,
        { answers: answersOf(kept), search: {} },
        true,
        undefined,
        true,
      );
      let wrong: typeof kept;
      if (answer?.kind === 'ask') {
        // Only what the form itself offers this person was chosen by them.
        const offered = new Map(
          answer.asks
            .flatMap((one) => (one.type === 'lines' ? one.lines.flat() : [one]))
            .map((one) => [one.id, one]),
        );
        wrong = kept.filter(({ ask, id }) => {
          const shown = offered.get(id);
          return (
            !shown ||
            (named.includes(ask.type) &&
              !shown.choices?.some((one) => one.id === shown.value)) ||
            (ask.type === 'several' &&
              !tickedIn(shown.value).every((id) =>
                shown.choices?.some((one) => one.id === id),
              ))
          );
        });
        if (!wrong.length) {
          form = answer;
          break;
        }
        // One that hangs on a wrong one is offered again without it, so the
        // first goes alone; an address full of them is not read for ever.
        if (turn < 4) wrong = wrong.slice(0, 1);
      } else {
        // The right hangs on an answer: it is one this person may not give.
        wrong = [];
        for (const one of kept)
          if (
            named.includes(one.ask.type) &&
            !(await mayPress(view, found.button, found.thing, answersOf([one])))
          )
            wrong.push(one);
        if (!wrong.length) wrong = kept;
      }
      kept = kept.filter((one) => !wrong.includes(one));
    }
    return {
      ...form,
      link: {
        filled: kept.map(({ id }) => id),
        leftAt: given.filter((one) => !kept.includes(one)).map(({ id }) => id),
        left: [
          ...(link.tooLong ? [LINK_TOO_LONG] : []),
          ...given
            .filter((one) => !kept.includes(one))
            .map(({ label }) => leftEmpty(label)),
          ...(Object.entries(link.answers).some(
            ([id, value]) => value.trim() && !names.has(id),
          )
            ? [LINK_NOT_ASKED]
            : []),
        ],
      },
    };
  }

  /** The form, or what follows from it. */
  async function look(
    view: RequestRuntimeView,
    press: StepPress,
    sent: StepTyped | null,
    edits: boolean,
    requestKey?: string,
    linked = false,
  ): Promise<StepAnswer | null> {
    const found = await opened(view, press);
    if (!found) return null;
    const { anew, typed } = startedAnew(found.button, sent);
    const editing = edits || anew;
    const { thing } = found;
    // With what was answered so far, and again with all of it below: a right in
    // another company is known only once that company is.
    if (
      !(await mayPress(
        view,
        found.button,
        thing,
        typed ? taken(found.button, typed.answers) : {},
      ))
    )
      return refused(found.button, { reason: 'notAllowed' });
    const { seen, answers, problem, problemAt, button, act, letters, ticked } =
      await reading(
        view,
        found,
        press,
        typed,
        editing,
        null,
        requestKey,
        linked,
      );
    const answered = typed !== null && !linked;
    const fresh = new Set(
      typed && !linked
        ? wordedAsks(button).top.flatMap(({ ask }) =>
            ask.type !== 'lines' &&
            typed.answers[ask.id] === undefined &&
            typed.search[ask.id] === undefined
              ? [ask.id]
              : [],
          )
        : [],
    );
    if (seen?.kind === 'refused') return refused(button, settled(seen));
    if (seen?.kind === 'nothing') return { ...seen, button: shown(button) };
    if (seen?.kind === 'opens') {
      if (!button.entry.button.opens)
        throw new Error(`${button.entry.kind} does more than open a page`);
      return { ...seen, button: shown(button) };
    }
    if (seen?.kind === 'ask') {
      const form = asked(
        button,
        seen,
        answers,
        answered,
        problem,
        problemAt,
        letters,
        fresh,
      );
      const { instead } = seen;
      const other =
        instead &&
        buttonsOf(view, press.surfaceId).find(
          ({ entry, revision }) =>
            entry.kind === instead.action &&
            buttonPlace(revision) === buttonPlace(button.revision),
        );
      return other && (await mayPress(view, other, thing, instead.answers))
        ? ({
            ...form,
            instead: {
              button: shown(other),
              answers: instead.answers,
              says: instead.says,
            },
          } as StepAnswer)
        : form;
    }
    if (seen && !(await mayPress(view, button, thing, answers)))
      return refused(button, { reason: 'notAllowed' });
    if (!seen)
      return asked(
        button,
        { kind: 'ask', parts: [], starts: {}, problem },
        answers,
        answered,
        problem,
        problemAt,
        letters,
        fresh,
      );
    if (seen.kind === 'onward')
      return { ...seen, button: shown(button), act: act(answers) };
    const past = pastHere(seen.waits, typed?.past);
    const holding = seen.waits ? holdingBack(seen.waits.ready, past) : [];
    if (seen.waits && holding.length)
      return {
        kind: 'waits' as const,
        button: shown(button),
        ...seen.waits,
        answers: taken(button, answers),
        past: typed?.past ?? [],
        mayGoOn: holding.every(({ mayPass }) => mayPass),
      };
    return {
      kind: 'review' as const,
      button: { ...shown(button), ...(seen.yes && { yes: seen.yes }) },
      act: act(answers),
      parts: seen.parts,
      answers: taken(button, answers),
      digest: digestOf(
        view,
        button,
        press,
        answers,
        agreedPast(seen.agreed, past),
        ticked,
      ),
      ...(past.length && {
        past: past.map((one) => ({
          ...one,
          label:
            seen.waits?.ready.checks.find(({ key }) => key === one.key)
              ?.label ?? one.key,
        })),
      }),
      proof: seen.proof?.() ?? null,
      ...(seen.givesFile && { givesFile: true as const }),
      ...(seen.ordinary && { ordinary: seen.ordinary }),
    };
  }

  /** One yes, given once: the right, the comparison, and then the engine. */
  async function act(
    view: RequestRuntimeView,
    press: StepPress,
    typed: StepAnswers,
    yes: StepConfirm,
  ): Promise<StepAnswer | null> {
    const found = await opened(view, press);
    if (!found) return null;
    const { button, engine, thing } = found;
    const { inParts } = button.entry.button;
    const carry = inParts ? carried(yes.carry) : null;
    const before = carry ? engine.soFar?.(carry) : undefined;
    if (!(await mayPress(view, button, thing, taken(button, typed))))
      return refused(button, { reason: 'notAllowed' }, before);
    const stopped = (why: Omit<StepRefused, 'kind'>) =>
      refused(button, settled(why), before);
    const {
      seen,
      answers,
      problem,
      act: actNow,
      ticked,
    } = await reading(
      view,
      found,
      press,
      { answers: typed, search: {} },
      false,
      yes.proof,
      yes.requestKey,
    );
    if (seen?.kind === 'refused') return stopped(seen);
    if (seen?.kind === 'nothing')
      return {
        ...seen,
        button: shown(button),
        ...(before?.length && { before }),
      };
    if (!seen || seen.kind === 'ask' || seen.kind === 'opens')
      return stopped({
        reason: 'changed',
        ...(problem && { sentence: problem }),
      });
    if (!(await mayPress(view, button, thing, answers)))
      return refused(button, { reason: 'notAllowed' }, before);
    // There is no yes to it here, however it was sent.
    if (seen.kind === 'onward')
      return { ...seen, button: shown(button), act: actNow(answers) };
    const past = yes.past ?? [];
    const sameAs = (agreed: unknown) =>
      digestOf(
        view,
        button,
        press,
        answers,
        agreedPast(agreed, past),
        ticked,
      ) === yes.digest;
    if (!sameAs(seen.agreed)) return stopped({ reason: 'changed' });
    const done = await seen
      .run({
        requestKey: yes.requestKey,
        proof: yes.proof,
        stillAgreed: sameAs,
        carry,
        past,
      })
      .catch((error: unknown): StepRefused => {
        // The yes ran out while the page stood open: nothing was started.
        const code = String((error as { code?: unknown } | null)?.code);
        if (YES_RAN_OUT.has(code))
          return { kind: 'refused', reason: 'changed' };
        // A right that went away after the comparison: its write was refused.
        if (code === 'SEMANTIC_OPERATION_POLICY_DENIED')
          return { kind: 'refused', reason: 'notAllowed' };
        throw error;
      });
    if (done.kind === 'refused') return stopped(done);
    const { carry: next, ...result } = done;
    return {
      ...result,
      button: shown(button),
      goesOn: next ? JSON.stringify(next) : null,
      ...(next && { act: plainAct(button.revision)! }),
      digest: yes.digest,
    };
  }
}
