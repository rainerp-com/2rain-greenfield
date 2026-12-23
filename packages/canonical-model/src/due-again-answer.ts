/** SERVICE-DUE-1: what the Due page and a record's Due part are told. */
export type DueStatus = 'overdue' | 'soon' | 'later' | 'unknown';

/** Why it cannot be said when something is due. */
export type DueGap =
  | 'neverDone'
  | 'noInterval'
  | 'noReading'
  | 'noReadingWhenDone'
  /** The reading when it was last done is higher than a later one. */
  | 'readingHigher'
  /** A new meter's first reading is higher than a later one of that meter. */
  | 'newMeterHigher'
  /** The record's own first date is the day the meter was changed. */
  | 'newMeterThatDay'
  /** A lower reading that day or since that does not say why, stored unasked. */
  | 'lowerUnexplained'
  /** The record's own first figure is lower than an earlier day's reading. */
  | 'startLower'
  /** The record's own first date is still to come. */
  | 'startToCome'
  /** A day whose readings cannot be put in order. */
  | 'doubtfulDay';

/** The names on a type whose records are readings of the meter. */
export interface TellAs {
  readonly label: string;
  readonly dayLabel: string;
  readonly readingLabel: string;
  readonly reasonLabel: string;
  readonly newMeterLabel?: string | undefined;
}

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
  /** Where the gap is: a finished record's title, or a field, and the day. */
  readonly gapAt: {
    readonly title: string | null;
    readonly field: string | null;
    readonly value: string | null;
    readonly day: string | null;
    /** That reading's type has a field that says the meter is new. */
    readonly newMeter?: boolean;
    /** The day of the higher reading a first figure comes after. */
    readonly after?: string | null;
    /** The type on which that first figure is told as a reading. */
    readonly tell?: TellAs | undefined;
  } | null;
  /**
   * Two readings say that the meter is new and the second is not lower than
   * the figure before it: perhaps one change of the meter, said twice.
   */
  readonly newMeterTwice: {
    readonly first: string;
    readonly again: string;
  } | null;
  /** Interval fields that hold a figure nothing can be due after. */
  readonly badIntervals: readonly {
    readonly field: string;
    readonly value: string;
  }[];
  /** A finished one that is not counted: no day, or a day to come. */
  readonly notCounted: {
    readonly entityId: string;
    readonly id: string;
    readonly title: string;
    readonly day: string | null;
    readonly more: number;
  } | null;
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
