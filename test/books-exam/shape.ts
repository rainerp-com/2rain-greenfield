/**
 * BOOKS-EXAM-1: what a reading of the books looks like. By itself, so that the
 * marker and its unit test bring no database along.
 */
import type { Legs } from './month.js';

export interface Paper {
  readonly type: 'bill' | 'invoice' | 'pay' | 'receive';
  /** The name it was given. */
  readonly name: string;
  /** The number of the customer or supplier, and the name. */
  readonly party: string;
  readonly partyName: string;
  readonly jobs: readonly string[];
  /** Of money: the papers it settles, in cents. */
  readonly settles: Legs;
  /** Of money: what it was put on and taken off again, each in cents. */
  readonly tookOff: readonly (readonly [string, number])[];
}
export interface Entry {
  readonly number: number;
  readonly date: string;
  readonly legs: Legs;
  /** The number of the entry this one takes back. */
  readonly takesBack?: number;
  readonly memo: string;
  readonly paper?: Paper;
}
export interface Reading {
  /** What was booked in the sitting, oldest first. */
  readonly entries: readonly Entry[];
  readonly standing: Legs;
  /** What is still open of each paper, in cents. */
  readonly open: Legs;
  readonly bank: {
    readonly linesTakenIn: number;
    readonly linesMatched: number;
    readonly completed: boolean;
  };
  /** Of each planted mistake: the entries a person may name for it. */
  readonly mistakes: Readonly<Record<string, readonly number[]>>;
}
