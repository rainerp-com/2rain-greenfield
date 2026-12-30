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
import { canonicalizeAndHash } from '@north-star/canonical-model';
import type { RecordChange } from '../../canonical-model/src/change-history.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type {
  TickedHalf,
  TickedPapers,
} from '../../runtime/src/tick-engine.js';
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
  /** Where to put it right. */
  readonly wayOut?: StepRecord;
  /** Everything that stands in the way, where it is more than a sentence. */
  readonly parts?: readonly StepPart[];
}
export interface StepChoice {
  readonly id: string;
  readonly label: string;
  /** What tells two of one name apart. */
  readonly detail?: string;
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
  /** Another act of the catalogue that has to come first, filled in as far as
   * it is known: offered where the page has a button of it for this person. */
  readonly instead?: {
    readonly action: StepEngineKind;
    readonly answers: StepAnswers;
    readonly says: string;
  };
  /** An ask that this person is not asked, each with what stands in its place
   * (empty: nothing does, and it is not shown):
   * whatever is sent for it is the engine's to refuse. */
  readonly closed?: StepAnswers;
  /** Asks whose turn has not come: a column before there is a file. They are not
   * drawn, and none of them is missing. */
  readonly later?: readonly string[];
  /** What an ask holds now that nobody answered it: what the file proposes. */
  readonly fills?: StepAnswers;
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
}
export interface StepByAi {
  readonly chat: string | null;
}
export interface StepDone {
  readonly kind: 'done';
  readonly says: readonly string[];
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
  /** The act answers with a file: the person says which kind with the yes. */
  readonly givesFile?: true;
  /** Everything the yes is given to, in canonical values. */
  readonly agreed: unknown;
  /** SAY-ENTRY-1: what it moves in all, for a limit that goes by an amount. */
  readonly money?: { readonly currency: string; readonly total: string };
  /** What the run locks; null where it cannot be said beforehand, and then the
   * act runs for one thing at a time only. */
  readonly locks: readonly StepLock[] | null;
  /** A grant for the write, where its operation wants one. */
  readonly proof?: () => string;
  /** AI-SEND-1: what the yes to this very thing is called, where that is not
   * what the button says: a message is only read. */
  readonly yes?: string;
  /** AI-SEND-1: what it is to the limits of a company, and whom it tells what.
   * An entry that the AI may do has to say it. */
  readonly deed?: ActDeed;
  readonly run: (yes: StepYes) => Promise<StepDone | StepRefused>;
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
export interface StepEngine {
  readonly kind: string;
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
  ): Promise<readonly StepAlike[]>;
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
      /** TICK-ACT-1: one of several ticked rows, read with the others and not by
       * itself: an act may then do only what needs no look of its own. */
      readonly ticked?: true;
      /** The asks answered by the button itself, and not by who presses it. */
      readonly byButton?: readonly string[];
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
export interface StepEngines {
  readonly of: (kind: string) => StepEngine | null;
}
/** TICK-ACT-1: the same engines but this one, whose acts are then nowhere. */
export const withoutEngine = (
  { of }: StepEngines,
  kind: StepEngineKind,
): StepEngines => ({ of: (one) => (one === kind ? null : of(one)) });
export function stepEngines(engines: readonly StepEngine[]): StepEngines {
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
  return Object.freeze({ of: (kind: string) => byKind.get(kind) ?? null });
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
      readonly digest: string;
      readonly proof: string | null;
      readonly givesFile?: true;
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
}
/** What a person filled in; null while the form only opens. */
export interface StepTyped {
  readonly answers: StepAnswers;
  readonly search: StepAnswers;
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
    case 'file':
      return heldFileOf(value) ? null : `Choose a file for “${label}”.`;
    case 'several':
      return value.length <= 20_000 && /^[\w-]+(?:,[\w-]+)*$/u.test(value)
        ? null
        : `Tick what you mean in “${label}”.`;
    case 'choice':
      return value.length <= 200 ? null : `Choose “${label}” from the list.`;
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
}
/** One ask of a button, in the company's words and order. */
interface Worded {
  readonly ask: StepAsk | StepAskLines;
  readonly binding: string;
  readonly label: string;
  readonly source: PopupRevision['inputs'][number]['source'];
  /** Filled in beforehand, and still asked. */
  readonly open: boolean;
}

/** Whether a person's form with this key did its work before: the receipt one of
 * these operations left. */
export type FormReceipts = (
  view: RequestRuntimeView,
  operationIds: readonly string[],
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
                AND action_id = ANY($4::text[]) AND idempotency_key = $5::uuid`,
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
      revisions: (surface?.popupActions ?? []).map(({ revision }) => revision),
    };
  };
  /** The buttons of a page that start an act and still are what was agreed. */
  const buttonsOf = (view: RequestRuntimeView, surfaceId: string) => {
    const { entityId, revisions } = pageOf(view, surfaceId);
    return revisions.flatMap((revision): Button[] => {
      const { target, status } = revision;
      const entry =
        status === 'active' && target.kind === 'engineAction'
          ? buttonEntry(target.action)
          : null;
      return entry && buttonStands(revision) && engines.of(entry.kind)
        ? [{ revision, entry, entityId }]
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
  const shown = ({ revision, entry }: Button): StepButtonShown => ({
    ...shownAs(revision),
    ...(typeof entry.button.on === 'object' && { source: entry.button.on.row }),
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
    { reason, sentence, wayOut, parts }: Omit<StepRefused, 'kind'>,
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
      ...(wayOut && { wayOut }),
      ...(parts?.length && { parts }),
      ...(before?.length && { before }),
    };
  };

  /** The digest of a yes: the same button of the same release, the same thing,
   * answers and reading. */
  const digestOf = (
    view: RequestRuntimeView,
    { revision, entry }: Button,
    press: StepPress,
    answers: StepAnswers,
    agreed: unknown,
  ) =>
    canonicalizeAndHash({
      schema: 'northstar.step-button/v1',
      releaseId: view.release.releaseId,
      button: [revision.revisionId, buttonContract(entry)],
      press: { ...press },
      answers: { ...answers },
      agreed,
    }).contentHash;

  const thingOf = (
    entityId: string | null,
    place: string,
    press: StepPress,
    // A button of a row acts on that row wherever it stands, in a part too.
    onRow: boolean,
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
        typeof button.entry.button.on === 'object',
      );
    return thing
      ? { button, engine: engines.of(button.entry.kind)!, thing }
      : null;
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
      typeof entry?.button.on === 'object',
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
    const { carry: _carry, ...told } = did;
    void _carry;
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
      revision.inputs.flatMap(({ binding, label, source, asked }) => {
        const path = nameOf(binding);
        if (path.length !== (within ? 2 : 1)) return [];
        if (within && path[0] !== snake(within)) return [];
        const ask = asks.find((one) => snake(one.id) === path.at(-1));
        return ask
          ? [
              {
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
                ask.type === 'yesNo' ? (value === 'yes' ? 'Yes' : 'No') : value,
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

  const problemOf = (
    button: Button,
    answers: StepAnswers,
    closed: StepAnswers = {},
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
        const says = wrongAnswer(ask, label, answers[ask.id] ?? '');
        if (says) return { at: ask.id, says };
      }
    }
    return null;
  };

  const BLANK_LINES = 5;
  const asked = (
    button: Button,
    asking: StepAsking,
    answers: StepAnswers,
    typed: boolean,
    problem: string | null,
    problemAt: string | undefined,
  ): StepAnswer & { readonly kind: 'ask' } => {
    const worded = wordedAsks(button);
    const deciding = new Set(
      flatAsks(button.entry.button.asks).map(({ ask }) =>
        ask.type === 'lines' ? undefined : ask.after,
      ),
    );
    const one = (
      ask: StepAsk,
      label: string,
      key: string,
      choices: readonly StepChoice[] | undefined,
    ): StepAskShown => ({
      id: key,
      label,
      type: ask.type,
      required: ask.required,
      ...(ask.maximumLength && { maximumLength: ask.maximumLength }),
      ...(ask.takes && { takes: ask.takes }),
      ...(key === ask.id && deciding.has(key) && { decides: true as const }),
      // A secret is typed again, never drawn, not even sealed.
      value:
        ask.type === 'secret'
          ? ''
          : ((answers[key] || asking.fills?.[key]) ??
            answers[key] ??
            (!typed && ask.starts === 'now' ? (asking.starts[key] ?? '') : '')),
      ...(['choice', 'record', 'company', 'several'].includes(ask.type) && {
        choices: choices ?? [],
      }),
      ...(asking.of?.[key] && { of: asking.of[key] }),
      // What is secret never stands in an address or goes to another form either.
      ...((ask.private || ask.type === 'secret') && {
        private: true as const,
      }),
    });
    return {
      kind: 'ask',
      button: shown(button),
      parts: asking.parts,
      hints: asking.hints ?? [],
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
            return one(ask, label, ask.id, asking.choices?.[ask.id]);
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
                .map((inner) =>
                  one(
                    inner.ask as StepAsk,
                    inner.label,
                    `${ask.id}.${String(at)}.${inner.ask.id}`,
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
    // Two choices that depend on one another are filled in one after the other.
    let closed: StepAnswers = {};
    let nothingLeft = false;
    for (let turn = 0; ; turn += 1) {
      const problem = filled ? problemOf(button, answers, closed) : null;
      // What the company filled in by a name has to be found before anything is
      // read with it.
      const open = [...byWords].find((id) => !answers[id]);
      const seen = await engine.read(view, thing, answers, {
        filled: filled && problem === null && open === undefined,
        search,
        proof,
        ...(requestKey && UUID.test(requestKey) && { requestKey }),
        byButton: Object.keys(before).filter(
          (id) => before[id] === answers[id],
        ),
      });
      if (seen.kind !== 'ask') {
        // Something is still wrong or missing: it is asked, never run.
        if (
          seen.kind !== 'review' ||
          (!problem && filled && open === undefined)
        )
          return { seen, answers, problem: null, button, act };
        return {
          seen: null,
          answers,
          problem: problem?.says ?? null,
          problemAt: problem?.at,
          button,
          act,
        };
      }
      // AI-SEND-1: of this very thing nothing is asked, so it is read at once.
      if (
        !nothingLeft &&
        !linked &&
        seen.closed &&
        seen.problem === null &&
        wordedAsks(button).top.every(
          ({ ask, open }) => !open || Object.hasOwn(seen.closed!, ask.id),
        )
      ) {
        nothingLeft = filled = true;
        closed = { ...seen.closed };
        // A look and its yes are one, whatever a form sent for what is not asked.
        answers = Object.fromEntries(
          Object.entries(answers).filter(([id]) => !Object.hasOwn(closed, id)),
        );
        continue;
      }
      // What this person is not asked is no answer that is missing.
      if (problem && turn < 8 && seen.closed) {
        const already = Object.keys(closed).length;
        closed = { ...closed, ...seen.closed };
        if (Object.keys(closed).length > already) continue;
      }
      // The engine asks nothing of this person: the button opens on its review.
      if (
        !filled &&
        typed === null &&
        seen.problem === null &&
        seen.closed &&
        wordedAsks(button).top.every(
          ({ ask, open: asks }) => !asks || Object.hasOwn(seen.closed!, ask.id),
        )
      ) {
        filled = true;
        // As its yes will send it: every question, and no answer.
        answers = { ...answers, ...taken(button, {}) };
        closed = { ...closed, ...seen.closed };
        continue;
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
    const button = { revision, entry, entityId: null };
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
    const found = open(view, press)!;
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
              !shown.choices?.some((one) => one.id === shown.value))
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
    typed: StepTyped | null,
    editing: boolean,
    requestKey?: string,
    linked = false,
  ): Promise<StepAnswer | null> {
    const found = open(view, press);
    if (!found) return null;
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
    const { seen, answers, problem, problemAt, button, act } = await reading(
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
    if (seen?.kind === 'refused') return refused(button, settled(seen));
    if (seen?.kind === 'nothing') return { ...seen, button: shown(button) };
    if (seen?.kind === 'opens') {
      if (!button.entry.button.opens)
        throw new Error(`${button.entry.kind} does more than open a page`);
      return { ...seen, button: shown(button) };
    }
    if (seen?.kind === 'ask') {
      const form = asked(button, seen, answers, answered, problem, problemAt);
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
      );
    if (seen.kind === 'onward')
      return { ...seen, button: shown(button), act: act(answers) };
    return {
      kind: 'review' as const,
      button: { ...shown(button), ...(seen.yes && { yes: seen.yes }) },
      act: act(answers),
      parts: seen.parts,
      digest: digestOf(view, button, press, answers, seen.agreed),
      proof: seen.proof?.() ?? null,
      ...(seen.givesFile && { givesFile: true as const }),
    };
  }

  /** One yes, given once: the right, the comparison, and then the engine. */
  async function act(
    view: RequestRuntimeView,
    press: StepPress,
    typed: StepAnswers,
    yes: StepConfirm,
  ): Promise<StepAnswer | null> {
    const found = open(view, press);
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
    const sameAs = (agreed: unknown) =>
      digestOf(view, button, press, answers, agreed) === yes.digest;
    if (!sameAs(seen.agreed)) return stopped({ reason: 'changed' });
    const done = await seen
      .run({
        requestKey: yes.requestKey,
        proof: yes.proof,
        stillAgreed: sameAs,
        carry,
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
