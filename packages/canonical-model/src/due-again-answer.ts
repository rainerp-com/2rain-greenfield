/** SERVICE-DUE-1: what the Due page and a record's Due part are told. */
export type DueStatus = 'overdue' | 'soon' | 'later' | 'unknown';

/** Why it cannot be said when something is due. */
export type DueGap =
  'neverDone' | 'noInterval' | 'noReading' | 'noReadingWhenDone';

export interface DueRow {
  readonly ruleId: string;
  readonly label: string;
  readonly status: DueStatus;
  readonly record: { readonly entityId: string; readonly id: string };
  readonly title: string;
  readonly about: {
    readonly entityId: string;
    readonly id: string;
    readonly title: string;
  } | null;
  /** The day it was last done, and the record that did it when there is one. */
  readonly lastDay: string | null;
  readonly lastRecordId: string | null;
  /** The first day it is due; the day after it is overdue. */
  readonly dueOn: string | null;
  readonly daysLeft: number | null;
  readonly use: {
    readonly meter: string;
    readonly every: string;
    /** Use since it was last done; null when it cannot be counted. */
    readonly used: string | null;
    readonly left: string | null;
    /** The reading, on the meter as it is now, at which it is due. */
    readonly dueAt: string | null;
    readonly reading: string | null;
    readonly readingDay: string | null;
  } | null;
  readonly gap: DueGap | null;
  /** The one that is not finished yet. */
  readonly open: {
    readonly entityId: string;
    readonly id: string;
    readonly title: string;
  } | null;
}

export type DueAnswer =
  | {
      readonly kind: 'due';
      readonly today: string;
      readonly company: string;
      readonly counts: Readonly<Record<DueStatus, number>>;
      readonly rows: readonly DueRow[];
      /** Rows that match but are not in `rows`. */
      readonly more: number;
      /** Rules left out: this person may not open every list they read. */
      readonly withheld: number;
    }
  | { readonly kind: 'undeclared' | 'unavailable' | 'narrow' | 'failed' };

export interface DueRequest {
  readonly company: string;
  readonly show?: readonly DueStatus[] | undefined;
  /** Only what is due on, or about, this one record. */
  readonly record?:
    { readonly entityId: string; readonly id: string } | undefined;
  /** Only what is about (or is) one of these records. */
  readonly subjects?: readonly string[] | undefined;
  /** Only what is due on one record type. */
  readonly type?: string | undefined;
  /**
   * Only what falls due by this day: overdue, due on or before it, or near by
   * use (use to come cannot be known, so what is near is named).
   */
  readonly until?: string | undefined;
}
