import type { WorkMark, WorkNotPlanned, WorkPhase } from './work-plan.js';

/** SHOP-PLAN-1: what one reader may see of a plan. Work they may not read has
 * no line here: its hours are in `other`, per resource and day. */
export interface WorkPlanLine {
  readonly recordId: string;
  readonly label: string;
  readonly phase: WorkPhase;
  readonly resourceId: string | null;
  readonly start: string | null;
  readonly end: string | null;
  /** Seconds still to do; null when nobody said how many. */
  readonly remaining: number | null;
  readonly due: string | null;
  readonly spare: number | null;
  readonly marks: readonly WorkMark[];
  readonly notPlanned: WorkNotPlanned | null;
  /** The unfinished work it waits for; no label when it may not be read. */
  readonly after: {
    readonly recordId: string | null;
    readonly label: string | null;
    /** When it ends, only for work the reader may read. */
    readonly end: string | null;
  } | null;
}
export interface WorkPlanDay {
  /** Seconds the resource gives this day, all places together. */
  readonly total: number;
  /** One sum: bookings and every piece of work the reader has no line for. */
  readonly other: number;
  readonly work: readonly {
    readonly recordId: string;
    readonly seconds: number;
  }[];
  /** Only on a day with more bookings at one time than there are places: whose
   * they are, as far as this reader may read them, and whether any is not named. */
  readonly twice?: {
    readonly work: readonly WorkPlanName[];
    readonly other: boolean;
  };
}
export interface WorkPlanName {
  readonly recordId: string;
  readonly label: string;
}
export interface WorkPlanRow {
  readonly recordId: string;
  readonly label: string;
  readonly down: boolean;
  /** One per shown day. */
  readonly days: readonly WorkPlanDay[];
}
export interface WorkPlanPage {
  readonly today: string;
  readonly days: readonly string[];
  readonly rows: readonly WorkPlanRow[];
  readonly lines: readonly WorkPlanLine[];
  readonly quotedLeftOut: boolean;
  /** Some clocked hours may not be read, so the full hours are planned. */
  readonly fullHours: boolean;
  /** The type records time: clocks that still run are not taken off. */
  readonly clocked: boolean;
  /** Why there is no plan at all. A part is never shown as the whole. */
  readonly noPlan:
    | 'tooMuchWork'
    | 'tooManyBookings'
    | 'bookingsHidden'
    | 'bookingsChanged'
    | null;
  /** How many resources without work are not listed. */
  readonly unlisted: number;
  /** How many records this reader may read stand in stages outside the plan;
   * `more` when there are more than were counted. */
  readonly outside: { readonly count: number; readonly more: boolean };
  /** Some booked time may be the own booking of work planned here, and this
   * reader is not told so: that work can count twice, once booked and once planned. */
  readonly someBookingsHidden: boolean;
}
