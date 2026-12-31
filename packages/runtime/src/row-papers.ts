/**
 * YEAR-SLIPS-1: what the step between "Make papers" and the yes shows, and what
 * the yes answers. The papers themselves are rows of a source
 * (`row-paper-source.ts`); nothing here knows what they are for.
 */
import type { ApartKind } from '../../canonical-model/src/row-paper-read.js';
import type { DocumentDeadline } from './document-gateway.js';
import type { ReportRequest } from './declared-report.js';
import type { RequestRuntimeView } from './request-runtime-view.js';

export interface RowPapersAsk {
  /** The report, by the query of its page. */
  readonly queryId: string;
  readonly company: string;
  /** As the page of the report is asked; a yes carries the days as they were
   * worked out for the look. */
  readonly parameters: ReportRequest['parameters'];
}
/** What the yes agrees to. */
export interface RowPapersSeen {
  readonly digest: string;
  /** The last set of papers when the person looked. */
  readonly last: string | null;
}
export interface RowPaperSum {
  readonly label: string;
  readonly per: string | null;
  readonly value: string;
}
/** Papers that are printed together, one file for each part. */
export interface RowPapersPart {
  readonly first: number;
  readonly last: number;
  readonly paperIds: readonly string[];
}
/** The question a set of papers answers: its days and answers, worked out. */
export interface RowPapersKey {
  readonly from: string | null;
  readonly through: string | null;
  readonly days: number | null;
  readonly also: readonly string[];
}
export interface RowPapersStanding {
  readonly key: RowPapersKey;
  readonly count: number;
  readonly parts: readonly RowPapersPart[];
}
export interface RowPapersLook extends RowPapersStanding, RowPapersSeen {
  /** When the figures were read, by the company's clock. */
  readonly made: string;
  readonly said: readonly string[];
  readonly papers: number;
  readonly total: readonly RowPaperSum[];
  /** How the papers differ from those that stand. */
  readonly fresh: number;
  readonly figures: number;
  readonly words: number;
  readonly same: number;
  /** Papers that would now say that nothing is reported, by name. */
  readonly gone: readonly string[];
  /** Among them, because the amount below which none is made went up. */
  readonly below: readonly string[];
  readonly apart: readonly {
    readonly kind: ApartKind;
    readonly count: number;
    readonly names: readonly string[];
    readonly sums: readonly RowPaperSum[];
  }[];
  /** Printed fields that are empty, with whose they are. */
  readonly empty: readonly {
    readonly label: string;
    readonly names: readonly string[];
  }[];
  /** What the report counts is another thing than when papers were last made. */
  readonly countsChanged: boolean;
  /** Everything is as it was: there is nothing to make. */
  readonly nothing: boolean;
}
/** `making`: a press of the same person for the same papers, before this one,
 * is still at work. */
export interface RowPapersMade {
  readonly kind: 'made' | 'again' | 'nothing' | 'making';
}

export interface RowPapersGateway {
  look(
    view: RequestRuntimeView,
    ask: RowPapersAsk,
    deadline?: DocumentDeadline,
  ): Promise<RowPapersLook>;
  /** The papers that stand for this question, to print them. */
  standing(
    view: RequestRuntimeView,
    ask: RowPapersAsk,
    deadline?: DocumentDeadline,
  ): Promise<RowPapersStanding>;
  make(
    view: RequestRuntimeView,
    ask: RowPapersAsk,
    seen: RowPapersSeen,
    deadline?: DocumentDeadline,
  ): Promise<RowPapersMade>;
  /** These papers as one PDF, each once. */
  print(
    view: RequestRuntimeView,
    company: string,
    paperIds: readonly string[],
    deadline: DocumentDeadline,
  ): Promise<Buffer>;
}

/** Papers one file holds at most. */
export const MOST_PAPERS_IN_A_FILE = 25;
/** Looks and yeses at one time, of everybody together: each holds a connection
 * and a snapshot for as long as it takes. */
export const MOST_LONG_LOOKS = 4;
/** And of one customer of ours, so that no one of them takes every turn. */
export const MOST_LONG_LOOKS_OF_ONE = 2;
/** The time a look may take, and a yes with keeping the papers. */
export const ROW_PAPERS_MILLISECONDS = 25_000;
