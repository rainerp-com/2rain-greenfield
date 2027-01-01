import type {
  WorkMark,
  WorkNotPlanned,
  WorkPhase,
  WorkStart,
} from './work-plan.js';

/** SHOP-PLAN-1: what one reader may see of a plan. Work they may not read has
 * no line here: its hours are in `other`, per resource and day. */
export interface WorkPlanNames {
  /** Those the reader may read, by name. */
  readonly work: readonly WorkPlanName[];
  /** Some may not be read: that there are any is all that is said. */
  readonly other: boolean;
}
/** A day and the time of it, such as `12:00`. */
export interface WorkPlanMoment {
  readonly day: string;
  readonly at: string;
}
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
    /** Only on agreed work that waits for a quote the reader may read. */
    readonly quoted?: true;
    /** SHOP-PLAN-3: the time that must pass after it, and until when. */
    readonly passes?: {
      readonly seconds: number;
      readonly until: WorkPlanMoment;
      /** It is done, since then. */
      readonly done?: WorkPlanMoment;
      /** Its hours are used and it is not done: counted from now. */
      readonly unsure?: true;
    };
  } | null;
  /** SHOP-PLAN-3, only where the plan has such links: `after` is that of all it
   * waits for which lets it go last. How many of them the reader may read, and
   * whether there are others. */
  readonly waits?: { readonly count: number; readonly other: boolean };
  /** It starts later after this work than that allows, both in seconds; only of
   * work the reader may read. */
  readonly tooLate?: readonly (WorkPlanName & {
    readonly within: number;
    readonly after: number;
  })[];
  /** Quotes that go into this agreed work: a quote never holds it. */
  readonly quotes?: WorkPlanNames;
  /** PLAN-DATES-1: which day decided the start; only for work with a typed day
   * beside work before it, and for work that starts together with other work. */
  readonly begins?: WorkStart;
  readonly together?: {
    readonly names: WorkPlanNames;
    /** Those that have begun already. */
    readonly begun: WorkPlanNames;
    /** Whose day, earlier work or booking decided. Of a cause that lies with
     * work the reader may not read, only that: no kind, day or hour of it. */
    readonly of: WorkPlanNames;
    /** Who had no free hours then. */
    readonly room: WorkPlanNames;
    /** The common time of day, such as `12:00`. */
    readonly at: string | null;
    /** Those it does not start with, one of them being booked; also every
     * other the reader may not read, without the reason. */
    readonly apart: WorkPlanNames;
    /** Those it does not start with because a quote never holds agreed work. */
    readonly unheld: WorkPlanNames;
  };
  /** The records of the circle, or the partners that stop it. */
  readonly stoppedBy?: WorkPlanNames;
  /** SHOP-PLAN-2: its time of day and all who do it; `resourceId` is a row. */
  readonly places?: {
    readonly startsAt: string;
    readonly endsAt: string;
    readonly chosen: boolean;
    readonly also: readonly {
      readonly resourceId: string;
      readonly chosen: boolean;
      readonly seconds: number;
    }[];
    readonly waited: boolean;
    readonly heldBy: readonly string[];
    readonly missing: readonly string[];
    readonly short: number;
  };
  /** SHOP-PLAN-3: where it stands afterwards. `missing`: not all of it has a
   * place; `waited`: it starts later, so that there is one. */
  readonly stands?: {
    readonly at: readonly {
      readonly resourceId: string;
      readonly chosen: boolean;
      readonly places: number;
      readonly from: WorkPlanMoment;
      readonly until: WorkPlanMoment;
    }[];
    readonly missing?: true;
    readonly waited?: true;
  };
  /** The dates "Use these dates" writes, as they stand now; absent where the
   * plan writes none. `fits`: those filled in are what the plan says. */
  readonly written?: {
    readonly start?: string | null;
    readonly end?: string | null;
    /** The record as it was read. */
    readonly revision: number;
    /** Its stage is closed for editing. */
    readonly closed?: true;
    /** It has begun, so its start is neither compared nor written: `yes` by its
     * stage or its own clock; `below`: time stands on what belongs to it, or
     * this reader may not see whether; `unseen`, in any stage: this reader may
     * not see its time, so its end is not known here either. */
    readonly begun?: 'yes' | 'below' | 'unseen';
    /** All its hours are used: there is no date to compare or to write. */
    readonly used?: true;
    readonly fits: boolean;
  };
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
  /** SHOP-PLAN-3: what stands there on this day after its own end. */
  readonly stands?: WorkPlanNames;
}
/** SHOP-PLAN-3: done work that still stands in a place. */
export interface WorkPlanStanding extends WorkPlanName {
  /** Null: no such place has room for it as far as the plan can tell. */
  readonly resourceId: string | null;
  readonly until: WorkPlanMoment;
  /** Nothing says in which place it stands: the plan counts it in this one. */
  readonly unknown?: true;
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
    | 'tooManyChoices'
    /** SHOP-PLAN-3: more links between open work than are read. */
    | 'tooManyLinks'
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
  /** SHOP-PLAN-3: done work that still stands, as far as the reader may read
   * it; absent where none does. */
  readonly standing?: readonly WorkPlanStanding[];
}

/** SHOP-PLAN-2: "Use these dates": which work, of which plan. */
export interface PlanDatesAsk {
  readonly surfaceId: string;
  readonly company: string;
  readonly recordIds: readonly string[];
  readonly withoutQuoted: boolean;
}
export type PlanDateStays =
  /** It says already what the plan says. */
  | 'same'
  /** Somebody typed it, or something else than this press set it. */
  | 'typed'
  /** The record is in a stage in which it is not edited. */
  | 'closed'
  /** It has begun: its start stays. */
  | 'begun'
  /** It may have begun: time stands on what belongs to it, or is not seen. */
  | 'maybeBegun'
  /** This person may not see its time, so nobody can say from here. */
  | 'timeUnseen'
  /** All its hours are used. */
  | 'hoursUsed'
  /** An amount, a booking or another rule goes by this date. */
  | 'held';
export interface PlanDate {
  readonly from: string | null;
  readonly to: string;
  readonly stays: PlanDateStays | null;
}
export interface PlanDatesRow {
  readonly recordId: string;
  readonly label: string;
  /** Null: it is not planned, so there is nothing to write. */
  readonly start: PlanDate | null;
  readonly end: PlanDate | null;
  readonly planned: { readonly start: string; readonly end: string } | null;
  readonly due: string | null;
  readonly spare: number | null;
}
export interface PlanDatesReview {
  readonly rows: readonly PlanDatesRow[];
  /** What is to be written, and what was read, as one token. */
  readonly digest: string;
  readonly changes: number;
  /** What the records that follow would do; `read` stands for these words. */
  readonly follows: {
    readonly sentences: readonly string[];
    readonly read: string;
  };
}
export type PlanDatesAnswer =
  | { readonly status: 'noPlan'; readonly plan: WorkPlanPage }
  | { readonly status: 'tooMany' }
  | { readonly status: 'notAllowed' }
  /** Shown, or shown again because something changed since it was read. */
  | {
      readonly status: 'review' | 'changed';
      readonly review: PlanDatesReview;
    }
  | {
      readonly status: 'refused';
      /** Null: it was refused before the first of them. */
      readonly label: string | null;
      readonly error: unknown;
      readonly review: Omit<PlanDatesReview, 'follows'>;
    }
  | {
      readonly status: 'written';
      readonly review: Omit<PlanDatesReview, 'follows'>;
      readonly told: readonly string[];
    };
