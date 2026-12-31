/**
 * CODE-SCREEN-1: a company's own drawing of a saved view, between the page that
 * shows it and the program that draws it. A page names a drawing only by the
 * list and the view it stands for. In this order, always (`company-code.ts`):
 * take a place, read the view's rows as the person looking, close the reading,
 * run the program, check, write. A drawing is handed plain values and gives
 * back a picture; it can change nothing.
 */
import {
  PICTURE_LIMITS,
  type DrawingHeight,
  type Picture,
} from '../../canonical-model/src/index.js';
import type { RequestRuntimeView } from './request-runtime-view.js';

/** A row more than this refuses the drawing; the table still shows them all. */
export const MOST_DRAWN_ROWS = PICTURE_LIMITS.rows;

export interface DrawnColumn {
  readonly columnId: string;
  readonly label: string;
  /** The program can do without the value, and is told where it is kept from
   * the person looking. Otherwise the table is shown instead. */
  readonly canBeHidden: boolean;
}
export interface Drawing {
  readonly programId: string;
  readonly label: string;
  /** Of the program that is live; the frame's address holds it. */
  readonly digest: string;
  readonly height: {
    readonly narrow: DrawingHeight;
    readonly wide: DrawingHeight;
  };
  readonly columns: readonly DrawnColumn[];
  /** The day (UTC) on which it was last approved; null when nobody did. */
  readonly changedOn: string | null;
  /** A recorded change that nobody approved yet, seen before it is. */
  readonly draftId?: string;
}
/** A drawing of a draft, and the view it is of. */
export interface DrawingDraft {
  readonly surfaceId: string;
  readonly viewId: string | null;
  readonly drawing: Drawing;
}

/** One value: as the list shows it, as it is stored, or not shown at all. */
export type DrawnCell =
  | { readonly hidden: true }
  | { readonly hidden: false; readonly text: string | null; raw: unknown };
export interface DrawnRow {
  readonly recordId: string;
  /** What the list calls the record. */
  readonly name: string;
  readonly cells: Readonly<Record<string, DrawnCell>>;
}
export interface DrawnRows {
  readonly drawing: Drawing;
  /** The company's own day, `YYYY-MM-DD`. */
  readonly today: string;
  readonly rows: readonly DrawnRow[];
}

export const DRAWING_WORDS = Object.freeze({
  /** The platform's line; fixed, so that no drawing passes for a paper. */
  line: 'Drawn by your company’s own program. Not an approval, receipt or confirmation.',
  draft: 'A draft: nobody else sees it before it is approved.',
  onlyOwn: 'Only your own records.',
  waiting: 'The drawing is being worked out …',
  hidden:
    'This view has a drawing. It rests on something that is not shown to you, so here is the table.',
  empty: 'There is nothing you can see in this view.',
  notShown: 'This rests on something that is not shown to you.',
  tooManyRows: `This view holds more than ${String(MOST_DRAWN_ROWS)} records, the most a drawing shows. Narrow it with the filters.`,
  tooMuch:
    'This drawing is larger than one may be. Narrow it with the filters.',
  tooLong: 'This drawing took longer than allowed and was stopped.',
  busy: 'Other drawings are being worked out right now. Try again in a moment.',
  noRoom: 'Drawings cannot be worked out right now. Try again in a moment.',
  misfit: 'A value in a record does not fit what the drawing expects.',
  failed: 'The drawing’s program stopped with an error.',
  wrong: 'The program gave something that a drawing may not hold.',
  changed: 'This drawing was changed. Load it again.',
  unreadable: 'This view cannot be read right now.',
});
export type DrawingRefusal = Exclude<
  keyof typeof DRAWING_WORDS,
  'line' | 'draft' | 'onlyOwn' | 'waiting' | 'hidden'
>;
export type DrawingAnswer =
  | { readonly outcome: 'drawn'; readonly picture: Picture }
  | { readonly outcome: 'refused'; readonly reason: DrawingRefusal };

export interface DrawingGateway {
  /** The drawing of a view, or null: the table is what there is. */
  of(
    view: RequestRuntimeView,
    surfaceId: string,
    viewId: string | null,
  ): Promise<Drawing | null>;
  /** The drawing of a recorded change, for a person who may open Customize: it
   * is looked at with the rows that person may see, and nothing is stored. */
  ofDraft(
    view: RequestRuntimeView,
    draftId: string,
  ): Promise<DrawingDraft | null>;
  /** A place to run in, taken while no connection is held; null: all taken. */
  place(view: RequestRuntimeView): Promise<(() => void) | null>;
  /** Runs the program of a drawing that `of` gave. It is handed no view, so
   * there is nothing it could read with. */
  draw(rows: DrawnRows): Promise<DrawingAnswer>;
}
