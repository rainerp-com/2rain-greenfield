/**
 * BILL-CONTROL-1: a saved view of a list that is a file for another program: a
 * company's bank, a carrier, a bookkeeper. Which columns, in which order and
 * under which headings the view says already; this says how a day is written.
 * No format of a bank or a country stands here: only the ways to write a day.
 */
export const LIST_FILE_DATES = [
    'YYYY-MM-DD',
    'YYYYMMDD',
    'DD.MM.YYYY',
    'DD/MM/YYYY',
    'DD-MM-YYYY',
    'DDMMYYYY',
    'MM/DD/YYYY',
];
/** An older reader refuses the view's key. Provisional number. */
export const LIST_FILE_SURFACE_READER = 286;
/** A day as the file writes it; anything that is no plain day stays as it is. */
export function fileDay(value, dates) {
    const day = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
    return day
        ? dates
            .replace('YYYY', day[1])
            .replace('MM', day[2])
            .replace('DD', day[3])
        : value;
}
/** Rows of one file at most; more is refused, never cut off. */
export const LIST_FILE_ROWS = 5_000;
/** Whether this list, or this one view of it, may be downloaded. */
export const writesFile = (list, viewId) => list.export !== undefined ||
    list.views.some((view) => view.viewId === viewId && view.file !== undefined);
const rows = (value) => Array.isArray(value) ? value : [];
/** Whether any List of these surfaces has a view that is a file. */
export const surfacesWriteFiles = (surfaces) => rows(surfaces).some(({ list }) => rows(list?.views).some((view) => view.file !== undefined));
