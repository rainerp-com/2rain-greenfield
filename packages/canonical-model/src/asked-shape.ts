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
  | 'text'
  /** MAIL-1: a password or a key. It is sealed when it arrives (`StepEngine.seal`):
   * what a page carries after that is only the sealed text, no page draws it, and a
   * company can fill none in on a button. */
  | 'secret'
  /** BANK-LINES-1: a file. The page sends it, it is read off the server's own
   * thread and its rows are held for a while; the answer is the ID they are held
   * under and the file's name, never the file. */
  | 'file'
  /** Ticks on some of what the engine offers: their IDs, by commas. None is an
   * answer too. */
  | 'several';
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
  /** What it offers depends on the answer to this one, asked before it: beside
   * that one stands a button that brings what is offered up to date. */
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
  /** It may be left empty; without this one line at least is filled in. */
  readonly optional?: true;
  readonly asks: readonly StepAsk[];
}
