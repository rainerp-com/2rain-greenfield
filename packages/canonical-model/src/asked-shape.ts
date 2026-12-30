/**
 * OUTSIDE-1-B1: what is asked of a person, once and for each line. The buttons of
 * `step-catalog.ts` and the questions of `engine-sources.ts` read the same
 * shape, so one form draws both.
 */
export type StepAskType =
  /** One of what the engine offers. */
  | 'choice'
  /** A record, looked for by its name. */
  | 'record'
  /** A company this person works in. */
  | 'company'
  /** An exact decimal above nothing. */
  | 'quantity'
  | 'amount'
  /** `YYYY-MM-DD`. */
  | 'day'
  /** A minute of the wall clock, `YYYY-MM-DDTHH:MM`. */
  | 'minute'
  | 'yesNo'
  | 'text';
export interface StepAsk {
  readonly id: string;
  /** Our words; a company may put its own on the button. */
  readonly label: string;
  readonly type: StepAskType;
  readonly required: boolean;
  /** `now`: it starts with what the thing has. */
  readonly starts: 'now' | 'empty';
  readonly maximumLength?: number;
  /** SCAN-1: a text that is a code: a scanner may type it and end with Enter. */
  readonly takes?: 'code';
  /** SCAN-1: a scanned record may answer it, where a company says so. */
  readonly scanned?: true;
  /** What it offers depends on the answer to this one, asked before it. */
  readonly after?: string;
  /** BUTTON-FORMS-1: what is typed here never stands in an address. */
  readonly private?: true;
}
/** A group of asks that repeats: the lines of a transfer. */
export interface StepAskLines {
  readonly id: string;
  readonly label: string;
  readonly type: 'lines';
  /** More is a refusal in words, never a cut. */
  readonly most: number;
  readonly asks: readonly StepAsk[];
}
