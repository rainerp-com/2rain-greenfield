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
  } | null;
}
export interface WorkPlanDay {
  /** Seconds the resource gives this day, all places together. */
  readonly total: number;
  readonly other: number;
  readonly work: readonly {
    readonly recordId: string;
    readonly seconds: number;
  }[];
}
export interface WorkPlanRow {
  readonly recordId: string;
  /** Null: the reader may not read this resource. */
  readonly label: string | null;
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
  /** More open work than one plan takes: nothing is planned or listed. */
  readonly tooMuch: boolean;
  /** More resources without work than are listed. */
  readonly moreRows: boolean;
}
