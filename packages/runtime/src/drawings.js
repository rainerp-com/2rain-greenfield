/**
 * CODE-SCREEN-1: a company's own drawing of a saved view, between the page that
 * shows it and the program that draws it. A page names a drawing only by the
 * list and the view it stands for. In this order, always (`company-code.ts`):
 * take a place, read the view's rows as the person looking, close the reading,
 * run the program, check, write. A drawing is handed plain values and gives
 * back a picture; it can change nothing.
 */
import { PICTURE_LIMITS, } from '../../canonical-model/src/index.js';
/** A row more than this refuses the drawing; the table still shows them all. */
export const MOST_DRAWN_ROWS = PICTURE_LIMITS.rows;
export const DRAWING_WORDS = Object.freeze({
    /** The platform's line; fixed, so that no drawing passes for a paper. */
    line: 'Drawn by your company’s own program. Not an approval, receipt or confirmation.',
    draft: 'A draft: nobody else sees it before it is approved.',
    onlyOwn: 'Only your own records.',
    waiting: 'The drawing is being worked out …',
    hidden: 'This view has a drawing. It rests on something that is not shown to you, so here is the table.',
    empty: 'There is nothing you can see in this view.',
    notShown: 'This rests on something that is not shown to you.',
    tooManyRows: `This view holds more than ${String(MOST_DRAWN_ROWS)} records, the most a drawing shows. Narrow it with the filters.`,
    tooMuch: 'This drawing is larger than one may be. Narrow it with the filters.',
    tooLong: 'This drawing took longer than allowed and was stopped.',
    busy: 'Other drawings are being worked out right now. Try again in a moment.',
    misfit: 'A value in a record does not fit what the drawing expects.',
    failed: 'The drawing’s program stopped with an error.',
    wrong: 'The program gave something that a drawing may not hold.',
    changed: 'This drawing was changed. Load it again.',
    unreadable: 'This view cannot be read right now.',
});
