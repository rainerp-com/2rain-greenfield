/**
 * OUTSIDE-1-B1: what is asked of a person, once and for each line. The buttons of
 * `step-catalog.ts` and the questions of `engine-sources.ts` read the same
 * shape, so one form draws both.
 */
import type { AskList } from './engine-sources.js';

export type StepAskType =
  /** One of what the engine offers. */
  | 'choice'
  /** BOOKS-PARTS-1: as many of what the engine offers as are ticked; the answer
   * is their IDs with a comma between, and none is an answer too. */
  | 'several'
  /** A record, or a person of the company, looked for by its name. */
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
  | 'file';
export interface StepAsk {
  readonly id: string;
  /** Our words; a company may put its own on the button. */
  readonly label: string;
  readonly type: StepAskType;
  readonly required: boolean;
  /** STANDING-YES-1: `states`: what the act is about (an account, an amount, a
   * day). A program that prepares the act may state it, and whoever says yes may
   * change it. `person`: a reason, an acknowledgement, a secret: never from a
   * program. Absent counts as `person`. */
  readonly said?: 'states' | 'person';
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
  /** STANDING-YES-1: another choice of it is another form: what stood beside the
   * former one goes, and every box starts anew. */
  readonly startsAnew?: true;
  /** BUTTON-FORMS-1: what is typed here never stands in an address. */
  readonly private?: true;
  /** BOOKS-EASE-1: it is picked from the rows of a source of
   * `engine-sources.ts`, in the company of the form, as this person may read
   * them. Where they may not, a choice is typed as text. What an engine offers
   * for the same ask goes first; and what is sent is no proof of anything. */
  readonly from?: AskList;
  /** BOOKS-EASE-1: the answer is a number or a code that a person can write as
   * well. Where nothing is offered, or the engine says that its list is not whole
   * (`StepAsking.partly`), it is written, and the engine judges it. */
  readonly written?: true;
  /** Of a `choice` that is the same for everybody: what there is. */
  readonly options?: readonly {
    readonly id: string;
    readonly label: string;
  }[];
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
