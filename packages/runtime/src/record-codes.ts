import type { RecordCodeType } from '../../canonical-model/src/record-codes.js';
import type { RequestRuntimeView } from './request-runtime-view.js';

/**
 * SCAN-1: the codes of records. The gateway knows no page and no record type
 * by name: it answers which record a code belongs to, for the person who asks
 * and in the company they work in, and puts a code on a record or takes it off.
 */
export interface CodedRecord {
  readonly entityId: string;
  readonly recordId: string;
  /** One batch or unit of the record, by its number; none: the record itself.
   * Its codes are of the company whose stock it is, also of a shared record. */
  readonly trackingNumber?: string | null;
}
export interface RecordCode {
  readonly codeId: string;
  readonly code: string;
  /** Made here, and not read from something the thing came with. */
  readonly made: boolean;
  /** The batch or unit of the record the code names; null: the record. */
  readonly trackingNumber: string | null;
  readonly addedAt: string;
  readonly removedAt: string | null;
}

export type RecordCodeRefusalReason =
  /** The record is not there for this person, or its type has no codes. */
  | 'notFound'
  | 'notAllowed'
  /** The type has only the codes its things came with. */
  | 'notMadeHere'
  | 'tooShort'
  | 'tooLong'
  | 'taken'
  /** Another record this person may open has it as its own number. */
  | 'numberOf'
  /** It is not on that record any more. */
  | 'gone'
  /** The record was removed, or merged into another one. */
  | 'removed';

export const RECORD_CODE_REFUSALS: Readonly<
  Record<RecordCodeRefusalReason, string>
> = Object.freeze({
  notFound: 'That record is not here, or you cannot open it.',
  notAllowed: 'You do not have the right to change the codes of this record.',
  notMadeHere: 'Codes are not made here for these records.',
  tooShort: 'A code has at least 3 letters or digits.',
  tooLong: 'A code has at most 120 letters or digits.',
  taken: 'This code is already in use here, on another record.',
  numberOf: 'This is already the number of another record here.',
  gone: 'This code is not on this record any more.',
  removed:
    'That record was removed, so it takes no code. Restore it first, or choose another one.',
});

/** The sentence of a refusal the database raised itself; null for another. */
export function recordCodeSentence(message: string): string | null {
  const [family, reason = ''] = message.split('.');
  if (family !== 'recordCode') return null;
  if (reason === 'kept')
    return 'What was put on or taken off stays readable as it was. Put the code on again, or take it off.';
  return Object.hasOwn(RECORD_CODE_REFUSALS, reason)
    ? RECORD_CODE_REFUSALS[reason as RecordCodeRefusalReason]
    : null;
}

export class RecordCodeRefusal extends Error {
  readonly reason: RecordCodeRefusalReason;
  constructor(reason: RecordCodeRefusalReason) {
    super(RECORD_CODE_REFUSALS[reason]);
    this.name = 'RecordCodeRefusal';
    this.reason = reason;
  }
}

/** The most codes of one record a page tells of; it says when there are more. */
export const RECORD_CODES_SHOWN = 200;
export interface CodesOfRecord {
  readonly codes: readonly RecordCode[];
  /** There are more than these that this person may see. */
  readonly more: boolean;
  /** Whether those of its batches and units are among them. */
  readonly numbers: boolean;
  /** The zone of the company whose days the moments are told in. */
  readonly zone: string;
}
/** What putting a code on a record would answer now. */
export interface CodeStanding {
  readonly standing: 'free' | 'here' | 'taken' | 'tooShort' | 'tooLong';
  /** Where it was taken off last, if this person may open that record. */
  readonly was: (CodedRecord & { readonly until: string }) | null;
  readonly zone: string;
}
/** What a form of this person did: a code it put on or took off. */
export interface CodeDone extends CodedRecord {
  readonly code: string;
  readonly added: boolean;
}

/** `form`: the key of the form that asks, which does its work once. */
export interface RecordCodesGateway {
  /** The records a code belongs to: none, one, or two when a shared record and
   * one of this company have it. None also when no record this person may open
   * has it; the two are never told apart. */
  find(
    view: RequestRuntimeView,
    company: string | null,
    code: string,
  ): Promise<
    readonly (CodedRecord & { readonly trackingNumber: string | null })[]
  >;
  /** What a record stands for where codes are meant: itself, or the batch or
   * unit it names (goods that came in). Null: this person may not open it, or
   * nothing here has codes. `noPart`: it names no number. */
  meant(
    view: RequestRuntimeView,
    company: string | null,
    record: CodedRecord,
  ): Promise<CodedRecord | 'noPart' | null>;
  /** The codes of one record, live ones first; null when its type has none. Of a
   * batch or unit that is named, only its own; without one, all: its own, and
   * after them those of its batches and units, where this person may see stock
   * numbers. Every one can be reached: by its ID, or by what stands on it. */
  codesOf(
    view: RequestRuntimeView,
    company: string | null,
    record: CodedRecord,
    only?: { readonly codeId?: string; readonly looked?: string },
  ): Promise<CodesOfRecord | null>;
  /** The types whose codes this person may change, for a record of `company`;
   * of this one type alone, where it is named. */
  mayChange(
    view: RequestRuntimeView,
    company: string | null,
    entityId?: string | null,
  ): Promise<readonly RecordCodeType[]>;
  standing(
    view: RequestRuntimeView,
    company: string | null,
    record: CodedRecord,
    code: string,
  ): Promise<CodeStanding>;
  /** Another record, not this one, that has the text as its own number. */
  numberOf(
    view: RequestRuntimeView,
    company: string | null,
    record: CodedRecord,
    code: string,
  ): Promise<CodedRecord | null>;
  /** The same code on the same record again changes nothing. */
  add(
    view: RequestRuntimeView,
    company: string | null,
    record: CodedRecord,
    code: string,
    form?: string,
  ): Promise<void>;
  /** Answers with the code that was made. */
  make(
    view: RequestRuntimeView,
    company: string | null,
    record: CodedRecord,
    form?: string,
  ): Promise<string>;
  /** False when it was off already. */
  takeOff(
    view: RequestRuntimeView,
    company: string | null,
    record: CodedRecord,
    codeId: string,
    form?: string,
  ): Promise<boolean>;
  /** Off this record and on that one, or neither. */
  move(
    view: RequestRuntimeView,
    company: string | null,
    record: CodedRecord,
    codeId: string,
    to: CodedRecord,
    form?: string,
  ): Promise<void>;
  /** What this person's own form did, whatever happened since. */
  did(view: RequestRuntimeView, form: string): Promise<readonly CodeDone[]>;
}

/** What a scan named, as one text: a record, or one batch or unit of it. */
export const scannedText = ({ recordId, trackingNumber }: ScannedThing) =>
  `${recordId}${trackingNumber ? `:${encodeURIComponent(trackingNumber)}` : ''}`;
export type ScannedThing = Pick<CodedRecord, 'recordId' | 'trackingNumber'>;
export function scannedThing(text: string): ScannedThing | null {
  const found =
    /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?::(.+))?$/u.exec(text);
  if (!found) return null;
  try {
    const number = decodeURIComponent(found[2] ?? '').trim();
    return {
      recordId: found[1]!,
      ...(number && { trackingNumber: number }),
    };
  } catch {
    return null;
  }
}

/** The code a paper prints of a record: the newest one made here, else the
 * newest one it came with; never that of another batch or unit than the one it
 * is of. Null: it has none. */
export function codeToPrint(
  codes: readonly RecordCode[],
  part: string | null = null,
): string | null {
  const own = codes
    .filter(
      ({ removedAt, trackingNumber }) =>
        removedAt === null && trackingNumber === part,
    )
    .sort((a, b) =>
      a.addedAt < b.addedAt ? 1 : a.addedAt > b.addedAt ? -1 : 0,
    );
  return (own.find(({ made }) => made) ?? own[0])?.code ?? null;
}
