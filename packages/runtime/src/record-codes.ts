import type { RequestRuntimeView } from './request-runtime-view.js';

/**
 * SCAN-1: the codes of records. The gateway knows no page and no record type
 * by name: it answers which record a code belongs to, for the person who asks
 * and in the company they work in, and puts a code on a record or takes it off.
 */
export interface CodedRecord {
  readonly entityId: string;
  readonly recordId: string;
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
  | 'numberOf';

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
});

export class RecordCodeRefusal extends Error {
  readonly reason: RecordCodeRefusalReason;
  constructor(reason: RecordCodeRefusalReason) {
    super(RECORD_CODE_REFUSALS[reason]);
    this.name = 'RecordCodeRefusal';
    this.reason = reason;
  }
}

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
  /** The codes of one record, live ones first; null when its type has none. */
  codesOf(
    view: RequestRuntimeView,
    company: string | null,
    record: CodedRecord,
  ): Promise<readonly RecordCode[] | null>;
  /** The same code on the same record again changes nothing. */
  add(
    view: RequestRuntimeView,
    company: string | null,
    record: CodedRecord,
    code: string,
  ): Promise<void>;
  /** Answers with the code that was made. */
  make(
    view: RequestRuntimeView,
    company: string | null,
    record: CodedRecord,
  ): Promise<string>;
  /** False when it was off already. */
  takeOff(
    view: RequestRuntimeView,
    company: string | null,
    record: CodedRecord,
    codeId: string,
  ): Promise<boolean>;
}
