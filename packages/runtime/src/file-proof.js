/**
 * FILL-FROM-FILE-2: the one rule that lets a value read "From file".
 *
 * Nothing here lists what may be wrong. A value is certain only when all of
 * this is shown, for every kind of field and of file:
 *   (a) every word of its heading is a word of the field's own label, its
 *       currency or its unit;
 *   (b) the reader's own answer is the cell's value;
 *   (c) it can be read one way (file-cell.ts, file-quote.ts) and nothing beside
 *       it may say what it counts;
 *   (d) the upload holds one place it can come from: one file, one sheet or
 *       page, one row, so that all certain values share it.
 * Whatever is not shown is a note, in words, and a note means "Check this".
 */
import { clip, textOf, valued } from './file-cell.js';
/** A heading longer than this is a sentence: no field is called that. */
const HEADING_MAX = 200;
/**
 * The words of a text: split at spaces, marks and capitals ("weightLbs"), each
 * figure and sign ("000", "%", "$") a word of its own.
 */
const WORD = /\p{Lu}+(?!\p{Ll})|\p{Lu}?[\p{Ll}\p{M}]+|[\p{Lo}\p{Lm}\p{M}]+|\p{N}+|(?<![\p{L}\p{M}\p{N}\s])[-–—]|[-–—](?![\p{L}\p{M}\p{N}\s])|[^\p{L}\p{M}\p{N}\s_.,:;()[\]{}/'"’‘“”&?\-–—]/gu;
const wordsOf = (text) => text.normalize('NFKC').match(WORD) ?? [];
const low = (words) => words.map((word) => word.toLowerCase());
const SIGN_OF = { '€': 'EUR', '£': 'GBP' };
function readFor(field, words) {
    const label = new Set(low(wordsOf(field.label)));
    const unit = wordsOf(field.unit ?? '');
    const met = new Set();
    let strange = false;
    for (let at = 0; at < words.length; at += 1) {
        const word = words[at];
        const small = word.toLowerCase();
        if (label.has(small))
            met.add(small);
        // A unit is matched whole and as written: "m" is not "m2", "mW" not "MW".
        else if (unit.length > 0 && unit.every((part, i) => words[at + i] === part))
            at += unit.length - 1;
        else if (field.currency === null ||
            (SIGN_OF[word] ?? word.toUpperCase()) !== field.currency)
            strange = true;
    }
    return { strange, named: met.size > 0, whole: met.size === label.size };
}
const forms = new WeakMap();
function formOf(fields) {
    const known = forms.get(fields);
    if (known)
        return known;
    const read = memo((text) => {
        const words = text.length > HEADING_MAX ? ['…'] : wordsOf(text);
        return new Map(fields.map((field) => [field, readFor(field, words)]));
    });
    const fitting = memo((text) => fields.filter((field) => {
        const { strange, named, whole } = read(text).get(field);
        // "Paid" is not the answer to "Not paid": a yes or no needs it all.
        return !strange && (field.kind === 'booleanFieldType' ? whole : named);
    }));
    const layout = memo((table) => {
        const rows = table.rows.filter((row) => valued(row).length > 0);
        const top = Math.max(0, rows.findIndex((row) => valued(row).length > 1));
        const columns = new Set(rows.flatMap((row) => row.cells.flatMap((cell, at) => (cell.kind === 'empty' ? [] : at))));
        const [left = 0, right = 0] = [...columns].sort((a, b) => a - b);
        const names = columns.size === 2 &&
            rows.slice(top).every((row) => textOf(row.cells[left]).trim()) &&
            fitting(textOf(rows[top].cells[right])).length === 0
            ? left
            : null;
        // Proven from all rows below the first, which may be a row of headings.
        const isName = (text) => /:\s*$/u.test(text) || [...read(text).values()].some((one) => one.named);
        const stray = names === null
            ? undefined
            : rows
                .slice(top + 1)
                .filter((row) => valued(row).length > 1)
                .map((row) => textOf(row.cells[left]))
                .find((text) => !isName(text));
        return { rows, top, names, stray: stray ?? null };
    });
    const form = { read, fitting, layout };
    forms.set(fields, form);
    return form;
}
function memo(answer) {
    const known = new Map();
    return (key) => {
        const found = known.get(key);
        if (found !== undefined)
            return found;
        const value = answer(key);
        known.set(key, value);
        return value;
    };
}
/** (a): why this heading does not prove that the value is this field's. */
export function headingNotes(fields, field, heading) {
    const form = formOf(fields);
    if (!/[^\s\p{P}]/u.test(heading))
        return ['no heading says what it is'];
    const fitting = form.fitting(heading);
    if (!fitting.includes(field))
        return [`its heading is “${clip(heading)}”`];
    // "Fee" on a form with a monthly and a setup fee names neither.
    const { whole } = form.read(heading).get(field);
    const other = fitting.find((one) => one !== field && (!whole || form.read(heading).get(one).whole));
    return other ? [`“${clip(heading)}” could also be ${clip(other.label)}`] : [];
}
/** (d): why the upload holds more than one place a value can come from. */
export function placeNotes(files, file, at) {
    const sheets = (file.tables?.tables ?? []).filter((table) => table.rows.some((row) => valued(row).length > 0));
    return [
        ...(files.length > 1 ? [`from one of ${String(files.length)} files`] : []),
        ...(sheets.length > 1
            ? [
                `from sheet ${clip(at.table.sheet)}, one of ${String(sheets.length)} sheets`,
            ]
            : []),
        ...(file.pages > 1
            ? [
                `from ${at.page ? `page ${String(at.page)}, one` : 'one'} of ${String(file.pages)} pages`,
            ]
            : []),
        ...(file.tables?.skippedSheets.some((one) => one.reason === 'hidden')
            ? ['a hidden sheet was not read']
            : []),
        ...(at.table &&
            at.table.skippedRows.length + at.table.skippedColumns.length > 0
            ? ['hidden rows or columns were not read']
            : []),
    ];
}
/** Headings that say what the figures beside them count, in a form's words too. */
const UNIT_HEADING = /^\W*(?:units?|uom|units? of (?:measure(?:ment)?|issue)|einheit|unité|unidad|unità|eenheid)\W*$/iu;
/** (a), (c) and (d) of one spreadsheet cell, whatever the field's kind. */
export function cellNotes(fields, field, place, counts) {
    const form = formOf(fields);
    const { rows, top, names, stray } = form.layout(place.table);
    const at = place.column - 1;
    const index = rows.findIndex((row) => row.row === place.row);
    const row = rows[index];
    const fits = (text) => form.fitting(text).includes(field);
    const over = index > top ? textOf(rows[top].cells[at]) : '';
    const strange = (text) => form.read(text).get(field).strange;
    // A title or a remark: a row with one text, which may be about every value.
    const remarks = rows.flatMap((one, i) => {
        const [only, ...more] = valued(one);
        return i === top || one === row || more.length > 0 ? [] : textOf(only);
    });
    const said = remarks
        .filter((text) => text.trim() && strange(text))
        .slice(0, 2)
        .map((text) => `the file also says “${clip(text)}”`);
    if (names !== null && at !== names) {
        const name = textOf(row.cells[names]);
        if (!fits(name))
            return [...headingNotes(fields, field, over || name), ...said];
        const named = rows.filter((one) => fits(textOf(one.cells[names]))).length;
        return [
            ...headingNotes(fields, field, name),
            ...(stray === null ? [] : [`the file also has a row “${clip(stray)}”`]),
            ...(named > 1 ? [`${String(named)} rows could be it`] : []),
            ...said,
        ];
    }
    const headings = rows[top].cells;
    const { whole } = form.read(over).get(field);
    const twin = headings.find((cell, i) => {
        const text = textOf(cell);
        return (i !== at && fits(text) && (!whole || form.read(text).get(field).whole));
    });
    // Another column of the row may say what a figure counts ("Unit", "Basis"):
    // harmless only when it is another field of this form, or says our own unit.
    const beside = !counts
        ? []
        : row.cells.flatMap((cell, i) => {
            if (i === at || cell.kind === 'empty')
                return [];
            const heading = textOf(headings[i]);
            const text = cell.kind === 'date' ? cell.iso : String(valueOf(cell));
            if (cell.kind === 'text' && !strange(text))
                return [];
            // A figure under another field's name is that field's own, whatever
            // else its heading says; words there may still be about this one.
            if (cell.kind === 'number' &&
                [...form.read(heading)].some(([one, { named }]) => one !== field && named))
                return [];
            return form.fitting(heading).some((one) => one !== field) &&
                !UNIT_HEADING.test(heading.slice(0, 60))
                ? []
                : [
                    `${heading.trim() && index > top ? `“${clip(heading)}”` : 'the cell'} beside it says ${clip(text)}`,
                ];
        });
    const records = rows.length - top - 1;
    return [
        ...headingNotes(fields, field, over),
        ...(twin && fits(over)
            ? [`the column “${clip(textOf(twin))}” could also be it`]
            : []),
        ...(records > 1
            ? [`${rowName(place)}, one of ${String(records)} rows with values`]
            : []),
        ...beside.slice(0, 2),
        ...said,
    ];
}
/**
 * (a), once every value of the form is known: a text above a value of a list
 * is that column's heading ("Weekly", "Grams") unless the form really took it
 * as the value of the field named beside it.
 */
export function aboveNotes(fields, field, place, filled) {
    const form = formOf(fields);
    const { rows, top, names } = form.layout(place.table);
    const at = place.column - 1;
    const index = rows.findIndex((row) => row.row === place.row);
    // Without a fitting name beside it, cellNotes has judged the heading already.
    if (names === null ||
        at === names ||
        !form.fitting(textOf(rows[index].cells[names])).includes(field))
        return [];
    const heading = rows.slice(top, index).find((row) => {
        const text = textOf(row.cells[at]).trim().toLowerCase();
        return (text !== '' &&
            text !== 'value' &&
            !filled.some(([other, from]) => from.table === place.table &&
                from.row === row.row &&
                from.column === place.column &&
                form.fitting(textOf(row.cells[names])).includes(other)));
    });
    return heading
        ? [`“${clip(textOf(heading.cells[at]))}” stands above it`]
        : [];
}
const valueOf = (cell) => cell.text ?? cell.value ?? '';
/** "row 3 (Leeds)": the row by its number and its first words. */
export const rowName = ({ table, row, }) => {
    const found = table.rows.find((one) => one.row === row);
    const label = clip(found?.cells.map(textOf).find((text) => text.trim()) ?? '');
    return `row ${String(row)}${label ? ` (${label})` : ''}`;
};
