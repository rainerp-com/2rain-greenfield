import { monthOf } from './month.js';
import { fold } from './profile.js';
/** Fits the form a page may send, whatever it is made of. */
export const MOST_PASTED_LETTERS = 200_000;
const key = (text) => fold(text)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
const csvLine = (cells) => cells.map((cell) => '"' + cell.replaceAll('"', '""') + '"').join(',');
/** Lines of cells; a cell in quotes may hold the separator and line breaks. */
function cellsOf(text, separator) {
    const lines = [];
    let line = [];
    let cell = '';
    let quoted = false;
    const push = () => {
        line.push(cell.trim());
        cell = '';
    };
    for (let at = 0; at < text.length; at++) {
        const letter = text[at];
        if (quoted) {
            if (letter !== '"')
                cell += letter;
            else if (text[at + 1] === '"') {
                cell += '"';
                at++;
            }
            else
                quoted = false;
        }
        else if (letter === '"' && cell === '')
            quoted = true;
        else if (letter === separator)
            push();
        else if (letter === '\n') {
            push();
            lines.push(line);
            line = [];
        }
        else
            cell += letter;
    }
    push();
    lines.push(line);
    return lines;
}
export function pastedCsv(pasted, { labels, known, months }) {
    if (pasted.length > MOST_PASTED_LETTERS)
        return {
            problem: 'This is more than one page can take. Paste fewer rows.',
        };
    const text = pasted
        .replaceAll('\u00a0', ' ')
        .replace(/\r\n?/gu, '\n')
        .replace(/\n+$/u, '');
    const separator = text.includes('\t') ? '\t' : ';';
    const lines = cellsOf(text, separator)
        .map((cells, index) => ({ line: index + 1, cells }))
        .filter(({ cells }) => cells.some((cell) => cell !== ''));
    const [first] = lines;
    if (!first)
        return { problem: 'Paste the rows first.' };
    if (lines.every(({ cells }) => cells.length < 2) && labels?.length !== 1)
        return {
            problem: 'No columns were found. Copy the cells in the spreadsheet and paste them here, so that the columns stay apart.',
        };
    const names = new Set(known.map(key));
    const heads = first.cells.some((cell) => cell !== '' && names.has(key(cell))) ||
        (months &&
            first.cells.filter((cell, at) => at > 0 && monthOf(cell)).length > 1) ||
        !first.cells.some((cell) => /\d/u.test(cell));
    if (!heads) {
        if (!labels)
            return {
                problem: 'The first line has to name the columns. Copy the headings too.',
            };
        // Cells copied past the end of the table are empty and nothing.
        const rows = lines.map(({ line, cells }) => {
            const own = [...cells];
            while (own.length > labels.length && own.at(-1) === '')
                own.pop();
            return { line, cells: own };
        });
        const odd = rows.find(({ cells }) => cells.length !== labels.length);
        if (odd)
            return {
                problem: `Pasted line ${String(odd.line)} has ${String(odd.cells.length)} ${odd.cells.length === 1 ? 'column' : 'columns'}, not ${String(labels.length)}. Copy these columns, in this order: ${labels.join(', ')}. Or copy the headings too.`,
            };
        return {
            named: true,
            csv: [labels, ...rows.map(({ cells }) => cells)].map(csvLine).join('\r\n') +
                '\r\n',
        };
    }
    const width = Math.max(...lines.map(({ cells }) => cells.length));
    const kept = [];
    for (let column = 0; column < width; column++) {
        const head = first.cells[column] ?? '';
        const filled = lines
            .slice(1)
            .find(({ cells }) => (cells[column] ?? '') !== '');
        if (head) {
            const twice = first.cells.findIndex((cell) => key(cell) === key(head));
            if (twice < column && key(head))
                return { problem: `Heading: “${head}” stands there twice.` };
            kept.push(column);
        }
        else if (filled)
            return {
                problem: `Heading: column ${String(column + 1)} has none, and line ${String(filled.line)} has “${filled.cells[column]}” in it. Give it its name, or leave the column out.`,
            };
    }
    return {
        csv: lines
            .map(({ cells }) => csvLine(kept.map((at) => cells[at] ?? '')))
            .join('\r\n') + '\r\n',
    };
}
const EMPTY = new Set(['', '-', '–', '—']);
const TOTAL = /^(?:grand |sub)?-?total\b/iu;
/** One row for each month, or null: the table has a row for each already. */
export function spread(headers, rows, { label, value, month, choices }) {
    if (headers.some((head) => key(head) === key(label)))
        return null;
    const choice = new Map((choices ?? []).map((one) => [key(one), one]));
    // The first column says what a row is about; 4000-01 is a code, no month.
    const heads = headers.map((head, column) => column === 0
        ? null
        : month
            ? monthOf(head)
            : choice.has(key(head))
                ? { month: choice.get(key(head)) }
                : null);
    if (!heads.some(Boolean))
        return null;
    const stops = [];
    const notes = [];
    const seen = new Set();
    const across = heads.flatMap((head, column) => {
        if (!head)
            return [];
        if ('unsure' in head) {
            stops.push(`Heading: ${head.unsure}.`);
            return [];
        }
        if (seen.has(head.month))
            stops.push(`Heading: ${head.month} stands there twice.`);
        seen.add(head.month);
        return [{ column, value: head.month }];
    });
    const own = headers.flatMap((_, column) => (heads[column] ? [] : [column]));
    const table = [];
    const origins = [];
    const bare = [];
    const totals = [];
    for (const [index, cells] of rows.entries()) {
        const row = index + 2;
        if (TOTAL.test(cells[0] ?? '')) {
            totals.push(row);
            continue;
        }
        for (const { column, value: one } of across) {
            const cell = cells[column];
            if (EMPTY.has(cell.trim())) {
                if ((cells[0] ?? '') !== '')
                    bare.push(`row ${String(row)} (${cells[0]}), ${one}`);
                continue;
            }
            table.push([...own.map((at) => cells[at]), one, cell]);
            origins.push({ row, heading: headers[column] });
        }
    }
    if (bare.length)
        notes.push(`${String(bare.length)} ${bare.length === 1 ? 'cell is' : 'cells are'} empty or “-” and not taken, so nothing is saved for: ${bare.slice(0, 10).join('; ')}${bare.length > 10 ? `; and ${String(bare.length - 10)} more` : ''}. Write 0 where it is nothing.`);
    if (totals.length)
        notes.push(`Not taken, because it is a total: row ${totals.join(', ')}.`);
    return {
        headers: [...own.map((at) => headers[at]), label, value],
        rows: table,
        origins,
        notes,
        stops,
    };
}
/** Rows typed on the page itself, under the company's own columns. */
export const typedCsv = (labels, rows) => [labels, ...rows].map((cells) => csvLine(cells)).join('\r\n') + '\r\n';
