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
  /** Of these, the IDs that the design is to write itself, as it would today
   * (COPY-RECORD-1): the given one is only told beside it, and never written. */
  readonly anew?: readonly string[];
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
  readonly channel: 'UI' | 'AGENT' | 'IMPORT' | 'WORKFLOW';
  /** So many lines it may have, where the step that follows takes more. */
  readonly mostLines?: number;
}

/** Where something stands, in the company's words. */
export interface GivenPlace {
  /** The kind of lines; null: the record itself. */
  readonly kind: string | null;
  /** From 1, as given; null: the record itself. */
  readonly line: number | null;
  readonly column: string | null;
  /** The same for whoever asks again without it (COPY-RECORD-1): the record
   * type, and the field or link of that column. Never shown. */
  readonly entityId?: string;
  readonly columnId?: string;
}
export interface GivenDoubt extends GivenPlace {
  readonly reason: string;
  /** Not a wrong value but one this person may not give, or not so low: the
   * design's own would do. */
  readonly ownWouldDo?: true;
}
/** What was given, and what this company's design makes of it. */
export interface GivenDifference extends GivenPlace {
  readonly given: string;
  readonly ours: string;
  /** Which of the two is written: a typed value stays, a worked-out one not. */
  readonly kept: 'given' | 'ours';
  /** An amount, a quantity or another number: never left out of what is read. */
  readonly figure?: true;
}
/** A value or a link nobody gave, that the design of the company fills in. */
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
  /** The same for a job (`RecordWithLinesJob`): never shown to anybody. */
  readonly kept: string;
  /** The mark of what follows, where something does. */
  readonly followed?: string;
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
  /** Given values the design would fill in by itself, and finds nothing for
   * today: they stand on what was given alone. */
  readonly unfound: readonly GivenPlace[];
  /** Everything asked `anew`. `empty`: the design wrote nothing there that this
   * person may see, and the two are never told apart. */
  readonly anew: readonly (GivenPlace & { readonly empty?: true })[];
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
  readonly other?: {
    readonly differs: readonly GivenDifference[];
    /** More than these differ. */
    readonly more?: true;
  };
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
  | {
      readonly status: 'busy';
      readonly reason: string;
      /** Its turn did not come: nothing was begun, and that is certain. */
      readonly waiting?: true;
    };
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

/** What was made, in the order it was given. */
export interface GivenRecordMade {
  readonly recordId: string;
  readonly revision: number;
  readonly lines: readonly {
    readonly entityId: string;
    readonly recordId: string;
  }[];
}
/** BOOKS-IN-1: what is done with the record in the transaction that makes it:
 * both stand or neither, and a look tries both. Its mark is part of what a
 * person reads. */
export type RecordWithLinesFollow = (
  view: RequestRuntimeView,
  made: GivenRecordMade,
) => Promise<{ readonly mark: string; readonly revision: number }>;
/** It cannot be done, in words: then the record is not made either. */
export class FollowRefused extends Error {
  override readonly name = 'FollowRefused';
}

/** EXCEL-IN-1: a press for a yes that was given to many records at once. */
export interface RecordWithLinesJob {
  /** Instead of the mark of a look, which only the host that made it knows:
   * what comes out has to have this mark, kept where no person reads it. */
  readonly kept: string;
  /** Written in the transaction that makes the record, or neither is. */
  readonly beside: (client: unknown, made: GivenRecordMade) => Promise<void>;
  /** What follows, and the mark it had when it was read. */
  readonly follow?: {
    readonly run: RecordWithLinesFollow;
    readonly mark: string;
  };
}

export interface RecordWithLinesGateway {
  look(
    view: RequestRuntimeView,
    request: RecordWithLinesRequest,
    follow?: RecordWithLinesFollow,
  ): Promise<RecordWithLinesLook>;
  make(
    view: RequestRuntimeView,
    request: RecordWithLinesRequest,
    seen: string | RecordWithLinesJob,
    /** Asked of what was really written, before it is kept: false undoes it. */
    agrees?: (now: RecordWithLinesReady) => boolean,
  ): Promise<RecordWithLinesMade>;
  /** What this person's own key made here already, or null. It makes nothing
   * and looks at nothing else. */
  made(
    view: RequestRuntimeView,
    request: Pick<RecordWithLinesRequest, 'entityId' | 'company' | 'key'>,
  ): Promise<RecordWithLinesThere | null>;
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
    ...(other?.more ? ['More than this differs.'] : []),
    ...(other ? ['Nothing was made or changed now.'] : []),
  ].join(' ');

/** Each run of line numbers once: "2, 5 to 9". */
export const linesWords = (lines: readonly number[]): string => {
  const runs: [number, number][] = [];
  for (const line of lines) {
    const last = runs.at(-1);
    if (last && line === last[1] + 1) last[1] = line;
    else runs.push([line, line]);
  }
  return runs
    .map(([from, to]) =>
      from === to ? String(from) : `${String(from)} to ${String(to)}`,
    )
    .join(', ');
};
/** What nobody gave: each column once, with the lines it is filled in on. */
export const filledWords = ({
  filled,
}: Pick<RecordWithLinesReady, 'filled'>): readonly string[] => {
  const columns = new Map<string, { at: GivenPlace; lines: number[] }>();
  for (const at of filled) {
    const key = JSON.stringify([at.kind, at.column]);
    const one = columns.get(key) ?? { at, lines: [] };
    if (at.line !== null) one.lines.push(at.line);
    columns.set(key, one);
  }
  return [...columns.values()].map(({ at, lines }) =>
    lines.length
      ? `${at.column ?? ''} (${at.kind ?? ''} ${linesWords(lines)})`
      : (at.column ?? ''),
  );
};
/**
 * The differences as a card tells them: every number that differs and the first
 * of the others at once, and the rest one press away. Nothing is left out.
 */
export const differencesTold = (
  differs: readonly GivenDifference[],
  first = 20,
): { readonly shown: readonly string[]; readonly more: readonly string[] } => {
  let left = first - differs.filter(({ figure }) => figure).length;
  const shown: string[] = [];
  const more: string[] = [];
  for (const one of differs)
    (one.figure || left-- > 0 ? shown : more).push(differenceWords(one));
  return { shown, more };
};
