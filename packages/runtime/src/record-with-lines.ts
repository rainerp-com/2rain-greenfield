/**
 * LINES-AT-ONCE-1: one record with its lines, made from given values in one
 * transaction, for whoever has values and a person who says yes: a plan of the
 * assistant today; a file, an outside system or a basket later. It names no
 * record type. A look writes nothing and says what would be made; the press
 * does the same again and keeps it only if it came out as it was read.
 */
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from './request-runtime-view.js';

export const RECORD_WITH_LINES_LIMITS = Object.freeze({
  /** Every kind together (measured: the record of LINES-AT-ONCE-1). */
  lines: 500,
  /** Of them, lines on which a program of the company runs, each time in a
   * process of its own. */
  programmedLines: 50,
  kinds: 12,
  /** The values of the whole request, as they are sent. */
  bytes: 1024 * 1024,
});

/** Values and links as somebody outside gave them: data, never obeyed. */
export interface GivenRecord {
  /** By field ID. */
  readonly values?: Readonly<Record<string, ImmutableJsonValue>>;
  /** By link ID: the record's ID, or its name or code. */
  readonly links?: Readonly<Record<string, ImmutableJsonValue>>;
}
export interface GivenLines {
  /** The record type of these lines. */
  readonly entityId: string;
  /** Their link to the record, where the type has more than one. */
  readonly parentRelationId?: string;
  readonly rows: readonly GivenRecord[];
}
export interface RecordWithLinesRequest extends GivenRecord {
  readonly entityId: string;
  readonly company: string;
  /** The form's or the plan's own: the same key makes one record. */
  readonly key: string;
  readonly lines: readonly GivenLines[];
  /** What it is made from; one source gives one record. */
  readonly source?: { readonly kind: string; readonly id: string };
  readonly channel: 'UI' | 'AGENT';
}

/** Where something stands, in the company's words. */
export interface GivenPlace {
  /** The kind of lines; null: the record itself. */
  readonly kind: string | null;
  /** From 1, as given; null: the record itself. */
  readonly line: number | null;
  readonly column: string | null;
}
export interface GivenDoubt extends GivenPlace {
  readonly reason: string;
}
/** What was given, and what this company's design makes of it. */
export interface GivenDifference extends GivenPlace {
  readonly given: string;
  readonly ours: string;
  /** Which of the two is written: a typed value stays, a worked-out one not. */
  readonly kept: 'given' | 'ours';
}
/** A value nobody gave, that the form writes by itself. */
export interface GivenFilled extends GivenPlace {
  readonly value: string;
}
/** One record as it would stand, in the order of what was given. */
export interface GivenMade {
  readonly cells: readonly {
    readonly column: string;
    readonly value: string;
  }[];
}

export interface RecordWithLinesReady {
  readonly status: 'ready';
  /** The mark of exactly this; the press takes it back. */
  readonly seen: string;
  readonly type: string;
  /** The ID it is made under. */
  readonly recordId: string;
  readonly record: GivenMade;
  readonly lines: readonly {
    readonly kind: string;
    readonly rows: readonly GivenMade[];
  }[];
  readonly differs: readonly GivenDifference[];
  readonly filled: readonly GivenFilled[];
}
export interface RecordWithLinesThere {
  readonly status: 'there';
  readonly type: string;
  /** This very key made it; else another press about the same source. */
  readonly by: 'key' | 'source';
  /** Null: this person may not open it. */
  readonly record: { readonly recordId: string; readonly label: string } | null;
  /** It was made from other values than these, and what differs from what
   * stands there now, as far as this person may open it. */
  readonly other?: { readonly differs: readonly GivenDifference[] };
}
export type RecordWithLinesRefused =
  | {
      readonly status: 'doubts';
      readonly type: string;
      readonly doubts: readonly GivenDoubt[];
    }
  /** Nothing can be made here by this person, or at all; said in words. */
  | { readonly status: 'refused'; readonly reason: string }
  /** Somebody is making it, or the answer was lost: look again. */
  | { readonly status: 'busy'; readonly reason: string };
export type RecordWithLinesLook =
  RecordWithLinesReady | RecordWithLinesThere | RecordWithLinesRefused;
export type RecordWithLinesMade =
  | {
      readonly status: 'made';
      readonly type: string;
      readonly recordId: string;
      readonly label: string;
      readonly revision: number;
      readonly lines: readonly {
        readonly entityId: string;
        readonly recordIds: readonly string[];
      }[];
    }
  | RecordWithLinesThere
  | RecordWithLinesRefused
  /** It would no longer be what was read; nothing was made. */
  | {
      readonly status: 'changed';
      readonly now: RecordWithLinesReady;
      /** Only what a rule of the company reads: the look shows the same. */
      readonly rules?: true;
    };

export interface RecordWithLinesGateway {
  look(
    view: RequestRuntimeView,
    request: RecordWithLinesRequest,
  ): Promise<RecordWithLinesLook>;
  make(
    view: RequestRuntimeView,
    request: RecordWithLinesRequest,
    seen: string,
  ): Promise<RecordWithLinesMade>;
}

/** "Line 17 of Parts, Quantity: …", for whoever has no page of its own. */
export const placeWords = (place: GivenPlace): string =>
  [
    ...(place.line === null
      ? []
      : [`Line ${String(place.line)}${place.kind ? ` of ${place.kind}` : ''}`]),
    ...(place.column === null ? [] : [place.column]),
  ].join(', ');
export const doubtWords = (doubt: GivenDoubt): string => {
  const at = placeWords(doubt);
  return at ? `${at}: ${doubt.reason}` : doubt.reason;
};
export const differenceWords = (one: GivenDifference): string =>
  one.kept === 'given'
    ? `${placeWords(one)}: ${one.given} as given; your own setup says ${one.ours}.`
    : `${placeWords(one)}: given ${one.given}, but it is worked out as ${one.ours}.`;
/** What is there, in words. */
export const thereWords = ({
  type,
  record,
  other,
}: RecordWithLinesThere): string =>
  [
    `This was made already${other ? ', from other values' : ''}: ${record ? `${type} ${record.label}` : `a ${type} you may not open`}.`,
    ...(other?.differs ?? []).map(
      (one) =>
        `${placeWords(one) || type}: given ${one.given}, there ${one.ours}.`,
    ),
    ...(other ? ['Nothing was made or changed now.'] : []),
  ].join(' ');
