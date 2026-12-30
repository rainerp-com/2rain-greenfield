import { add, equal, ISO_4217_CODES, minusTwice, parseAmount, SYMBOLS, toDecimalString, ZERO, } from './exact-decimal.js';
import { monthOf } from './month.js';
import { fold, isoDateOf, isTotalLabel, profileTables, } from './profile.js';
/** The field types an ordinary signed-in Builder adds from a name and a type. */
export const IMPORT_NEW_FIELD_TYPES = [
    'text',
    'number',
    'date',
    'yesNo',
];
export const IMPORT_FIELD_KINDS = new Set([
    'textFieldType',
    'enumFieldType',
    'booleanFieldType',
    'dateFieldType',
    'integerFieldType',
    'exactDecimalFieldType',
    'moneyFieldType',
    'quantityFieldType',
    'link',
]);
export const NUMERIC_KINDS = new Set([
    'integerFieldType',
    'exactDecimalFieldType',
    'moneyFieldType',
    'quantityFieldType',
]);
/** A CSV's header and rows as the profiler's table: the header is row 1. */
export function csvTable(headers, rows) {
    const line = (cells, row) => ({
        row,
        cells: cells.map((text) => text.trim() === ''
            ? { kind: 'empty' }
            : { kind: 'text', text }),
    });
    return {
        sheet: 'csv',
        headerRow: 1,
        rows: [line(headers, 1), ...rows.map((r, index) => line(r, index + 2))],
    };
}
export function profileCsv(headers, rows, currency) {
    return profileTables([{ id: 'file', table: csvTable(headers, rows) }], {
        companyCurrency: currency,
        // The caller bounded them already.
        rows: rows.length + 1,
    }).tables[0];
}
const key = (value) => fold(value)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
/** The field type a column's own values fit, or why none is proposed. */
function newField(column) {
    if (column.secret)
        return { kind: 'none', reason: 'secret' };
    const label = column.name.replace(/\s+/gu, ' ').trim();
    if (label.length > 80 || !/[\p{L}\p{N}]/u.test(label))
        return { kind: 'none', reason: 'noName' };
    const type = (() => {
        switch (column.type) {
            case 'empty':
                return null;
            case 'integer':
                // A long run of digits is a code, not a count.
                return column.maxLength > 12 ? 'text' : 'number';
            case 'date':
                return column.dateOrder === 'ambiguous' ? 'text' : 'date';
            case 'boolean':
                return 'yesNo';
            case 'decimal':
            case 'money':
                return null;
            default:
                return 'text';
        }
    })();
    if (type === null)
        return {
            kind: 'none',
            reason: column.type === 'empty' ? 'empty' : 'amount',
        };
    return { kind: 'newField', label, type };
}
/**
 * The proposal for every column: the one field of the same name (case, spaces
 * and punctuation aside), else an ordinary added field. A secret-shaped column
 * is never matched or proposed; two fields or two columns of one name match
 * nothing, for the person to choose.
 */
export function proposeColumns(columns, fields) {
    return columns.map((column) => {
        if (column.secret)
            return { kind: 'none', reason: 'secret' };
        const name = key(column.name);
        const labelled = fields.filter((field) => key(field.label) === name);
        const named = labelled.length
            ? labelled
            : fields.filter((field) => key(field.formLabel ?? '') === name);
        const alike = columns.filter((other) => key(other.name) === name);
        if (named.length === 1 && alike.length === 1)
            return {
                kind: 'field',
                fieldId: named[0].fieldId,
                by: labelled.length ? 'name' : 'formName',
            };
        const proposed = newField(column);
        // A field of this name exists: adding a second would be refused.
        return named.length && proposed.kind === 'newField'
            ? { kind: 'none', reason: 'noName' }
            : proposed;
    });
}
const LEFT_OUT = {
    blank: 'blank row',
    title: 'title row',
    groupHeader: 'heading of a group',
    subtotal: 'subtotal row',
    grandTotal: 'total row',
};
/** Ways to write a dollar with its country; "$" alone names none, and the
 * person has said which currency the column is in. */
const DOLLARS = {
    US$: 'USD',
    CA$: 'CAD',
    C$: 'CAD',
    CDN$: 'CAD',
    AU$: 'AUD',
    A$: 'AUD',
    NZ$: 'NZD',
};
/** Currencies written with a plain "$". */
const DOLLAR_CODES = new Set([
    'CAD',
    'USD',
    'AUD',
    'NZD',
    'MXN',
    'HKD',
    'SGD',
]);
/**
 * The one reader of "which currencies does this text name", for cells,
 * headings and the labels of totals. Upper and lower case and separators do
 * not matter: `Fee (USD)`, `monthly_fee_usd` and `Total US$` all name USD.
 */
export function currenciesNamed(text) {
    const named = new Set();
    for (const [word] of text.matchAll(/\p{L}+\$?|[^\p{L}\p{N}\s]/gu)) {
        const upper = word.toUpperCase();
        const code = Object.hasOwn(DOLLARS, upper)
            ? DOLLARS[upper]
            : upper.replace(/\$$/u, '');
        if (ISO_4217_CODES.has(code))
            named.add(code);
        const symbol = Object.hasOwn(SYMBOLS, word) ? SYMBOLS[word] : undefined;
        if (symbol)
            named.add(symbol);
    }
    return named;
}
/** The currency a cell of a currency column names, or why it names none. */
function cellCurrency(cell) {
    const text = cell.trim();
    if (!text)
        return 'blank';
    const [code, ...more] = currenciesNamed(text);
    return code && !more.length && text.length <= 12 ? code : 'unreadable';
}
/** As codes are written, `USD` or `usd`: "Top" and "All" are names. */
const isCode = (cell) => {
    const one = cellCurrency(cell);
    const text = cell.trim();
    return (one !== 'blank' &&
        one !== 'unreadable' &&
        (text === text.toUpperCase() || text === text.toLowerCase()));
};
/**
 * The columns that say which currency each row is in, whether or not the
 * person matched them to a field: by their heading, or by their values. One
 * unreadable cell never makes such a column an ordinary one; its row is
 * refused instead. A column that goes to a list of choices, a link or a number
 * is one only by its heading: "cup" is a unit there, and no Cuban peso.
 */
function currencyColumnsOf(headers, source, choices) {
    return headers.flatMap((header, column) => {
        const values = source.map((r) => r[column].trim()).filter(Boolean);
        if (!values.length)
            return [];
        const codes = values.filter(isCode).length;
        const name = key(header);
        if (/^(?:currency(?: code)?|ccy|curr?)$/u.test(name))
            return [column];
        if (/currency|\b(?:ccy|curr?)\b/u.test(name)) {
            // "Currency rate" holds numbers, not currencies.
            const numbers = values.filter((v) => parseAmount(v, 'dot')).length;
            return codes || numbers * 2 < values.length ? [column] : [];
        }
        const kind = choices[column]?.kind;
        if (kind !== undefined && kind !== 'textFieldType')
            return [];
        return codes * 2 >= values.length ? [column] : [];
    });
}
/** Whether the person has to say the currency of a column that goes here. */
export const asksCurrency = (field) => field?.currency !== undefined;
/** What the file and the person say of one column of amounts, compared once
 * for the whole file: a difference stops it. */
function currencyStops(field, header, stated, choices, filled) {
    const column = `the amounts of "${shown(header)}"`;
    if (!stated)
        return [`Say in which currency ${column} are.`];
    const stops = [];
    if (field.currency && field.currency !== stated)
        stops.push(`You said ${column} are in ${stated}, and ${field.label} is in ${field.currency}. Amounts are never converted: choose another field, or leave the column out.`);
    if (field.currency === null &&
        !filled.has(field.currencyFieldId ?? '') &&
        !choices.some((choice) => field.currencyFieldId !== undefined &&
            choice?.fieldId === field.currencyFieldId))
        stops.push(`Each of these records names its own currency. Add a column with the currency code of every row and match it, or leave "${shown(header)}" out.`);
    const other = [...currenciesNamed(header)].filter((code) => code !== stated);
    if (other.length)
        stops.push(`You said ${column} are in ${stated}, and the heading names ${other.join(' and ')}. If the heading is wrong, change it in the file.`);
    return stops;
}
/** Compares everything one row says about the currency of one amount. */
function currencyReasons(stated, headers, cells, column, currencyColumns) {
    const reasons = [];
    const differs = (code) => reasons.push(`The file says ${code} here, and you said these amounts are in ${stated}. Amounts are never converted.`);
    for (const other of currencyColumns) {
        if (other === column)
            continue;
        const named = cellCurrency(cells[other]);
        if (named === 'blank')
            reasons.push(`The "${shown(headers[other])}" column is empty in this row, so the currency of this amount is not known. Write its currency code.`);
        else if (named === 'unreadable') {
            // "$" names no country; the person has said which currency it is.
            if (cells[other].trim() !== '$')
                reasons.push(`"${shown(cells[other].trim())}" in the "${shown(headers[other])}" column is not a currency code, so the currency of this amount is not known. Write a code, for example CAD.`);
        }
        else if (named !== stated)
            differs(named);
    }
    for (const code of currenciesNamed(cells[column]))
        if (code !== stated)
            differs(code);
    // "$" names no one currency, but it is no sign of the euro.
    if (/(?:^|[^\p{L}])\$/u.test(cells[column]) && !DOLLAR_CODES.has(stated))
        reasons.push(`"${shown(cells[column].trim())}" has a sign that does not belong to ${stated}. Amounts are never converted.`);
    return reasons;
}
/** The data rows numbered 1, 2, 3: a row that carries the count on is a line. */
function numberedRows(source, excluded) {
    const numbered = new Set();
    for (const column of source[0]?.keys() ?? []) {
        let next = 1;
        for (const [index, cells] of source.entries()) {
            if (excluded.has(index + 2))
                continue;
            if (cells[column].trim() !== String(next))
                break;
            numbered.add(index + 2);
            next++;
        }
    }
    return numbered;
}
/**
 * Read every data row for the chosen fields (`choices[i]`: a field, or null to
 * leave the column out). A cell that does not read exactly refuses its row
 * with a reason; nothing is rounded, converted or guessed.
 */
export function readRows(headers, source, profile, choices, 
/** Per column: the currency the person said its amounts are in. */
stated = [], 
/** IMPORT-BOOKS-1: the currency fields that take what the person said, when
 * no column names the currency of each row. */
filled = new Set()) {
    const refused = [];
    const amountColumns = [...choices.keys()].filter((i) => asksCurrency(choices[i]));
    const stops = amountColumns.flatMap((i) => currencyStops(choices[i], headers[i], stated[i] ?? null, choices, filled));
    const leftOut = [];
    const excluded = new Map(profile.excludedRows.map((e) => [e.row, e.kind]));
    const disagrees = new Set(profile.columns.flatMap((c) => !c.secret && c.money?.ownTotal && c.money.ownTotal.agrees !== true
        ? [c.money.ownTotal.row]
        : []));
    if (profile.flags.includes('ownTotalDisagrees'))
        for (const [row, kind] of excluded)
            if (kind === 'grandTotal')
                disagrees.add(row);
    const totalLike = new Set(profile.badRows.flatMap((b) => b.reason === 'possibleTotalRow' ? [b.row] : []));
    const currencyColumns = currencyColumnsOf(headers, source, choices);
    const numbered = numberedRows(source, excluded);
    const rows = [];
    for (const [index, cells] of source.entries()) {
        const row = index + 2;
        const kind = excluded.get(row);
        if (kind === 'totalMismatch' || disagrees.has(row)) {
            stops.push(`Row ${String(row)} is a total that does not equal the rows above it. Correct the file, or take that row out.`);
            continue;
        }
        if (kind) {
            // A total is left out, and what it says of the currency is still read.
            const said = new Set(cells.flatMap((c) => [...currenciesNamed(c)]));
            for (const i of kind === 'subtotal' || kind === 'grandTotal'
                ? amountColumns
                : []) {
                const other = [...said].filter((code) => code !== stated[i]);
                if (stated[i] && other.length)
                    stops.push(`Row ${String(row)} is a total in ${other.join(' and ')}, and you said the amounts of "${shown(headers[i])}" are in ${stated[i]}. Correct the file, or take that row out.`);
            }
            leftOut.push({ row, kind: LEFT_OUT[kind] ?? kind });
            continue;
        }
        const labelled = isTotalLabel(cells.find((c) => c.trim()) ?? '');
        if (totalLike.has(row) && labelled) {
            stops.push(`Row ${String(row)} is called a total and is not the sum of the rows above it. Correct the file, take that row out, or change its label if it is a record.`);
            continue;
        }
        if (totalLike.has(row) && !numbered.has(row)) {
            refused.push({
                row,
                header: null,
                reason: 'This row looks like a total of the rows above it. Take it out if it is one, or move it up to be the first row under the headings if it is a record.',
            });
            continue;
        }
        let ok = true;
        const refuse = (column, reason) => {
            ok = false;
            refused.push({ row, header: headers[column], reason });
        };
        const read = choices.map((field, column) => {
            const text = cells[column];
            if (!field || text.trim() === '')
                return '';
            const answer = readCell(field, text, profile.columns[column]);
            if (typeof answer === 'string')
                return answer;
            refuse(column, answer.reason);
            return '';
        });
        for (const column of amountColumns)
            if (cells[column].trim() && stated[column])
                for (const reason of new Set(currencyReasons(stated[column], headers, cells, column, currencyColumns)))
                    refuse(column, reason);
        if (ok)
            rows.push({ row, cells: read });
    }
    return { rows, refused, leftOut, stops: [...new Set(stops)] };
}
function readCell(field, text, column) {
    const value = text.trim();
    const data = column && !column.secret ? column : null;
    if (NUMERIC_KINDS.has(field.kind)) {
        const amount = amountOf(value, data?.numberStyle ?? null);
        if (amount === 'ambiguous')
            return {
                reason: 'It is not clear whether the comma or the point marks the decimals in this column. Write the numbers without separators, for example 1250.00.',
            };
        if (!amount && minusTwice(value) && /\d/u.test(value))
            return {
                reason: `"${shown(value)}" has two signs for less than nothing, and may be meant either way. Write one: -100.00 or (100.00).`,
            };
        if (!amount)
            return { reason: `"${shown(value)}" is not a number.` };
        // The currency an amount names was compared with the person's word.
        if (amount.currency && field.currency === undefined)
            return {
                reason: `"${shown(value)}" is money; ${field.label} is a number.`,
            };
        return toDecimalString(amount.value);
    }
    switch (field.kind) {
        case 'booleanFieldType':
            return /^(?:true|yes)$/iu.test(value)
                ? 'true'
                : /^(?:false|no)$/iu.test(value)
                    ? 'false'
                    : { reason: `"${shown(value)}" is not Yes or No.` };
        case 'dateFieldType':
            if (field.month) {
                const month = monthOf(value);
                return month && 'month' in month
                    ? `${month.month}-01`
                    : {
                        reason: month
                            ? `${month.unsure}.`
                            : `"${shown(value)}" is no month. Write it as 2027-04.`,
                    };
            }
            return (isoDateOf(value, data?.dateOrder ?? null) ?? {
                reason: data?.dateOrder === 'ambiguous'
                    ? 'It is not clear whether the day or the month comes first in this column. Write the dates as YYYY-MM-DD.'
                    : `"${shown(value)}" is not a date. Write it as YYYY-MM-DD.`,
            });
        case 'enumFieldType': {
            const named = (field.options ?? []).filter((option) => option.optionId === value || key(option.label) === key(value));
            return named.length === 1
                ? named[0].optionId
                : {
                    reason: `"${shown(value)}" is not one of the choices of ${field.label}.`,
                };
        }
        default:
            return text;
    }
}
/**
 * One number in its column's proved style. Without one (a column of mixed
 * values) a cell the two styles read differently is never guessed.
 */
function amountOf(text, style) {
    if (style === 'ambiguous')
        return 'ambiguous';
    if (style)
        return parseAmount(text, style);
    const [dot, comma] = [parseAmount(text, 'dot'), parseAmount(text, 'comma')];
    return dot && comma && !equal(dot.value, comma.value)
        ? 'ambiguous'
        : (dot ?? comma);
}
const shown = (value) => value.length > 40 ? value.slice(0, 40) + '…' : value;
/** IMPORT-BOOKS-1: a number a person typed beside the rows, or why not. */
export function typedNumber(text, style) {
    const read = amountOf(text.trim(), style);
    return read === 'ambiguous' ? read : (read?.value ?? null);
}
const styleOf = (column) => column && !column.secret ? column.numberStyle : null;
/** Whether a column that was chosen for a number can be read two ways. */
export const readsTwoWays = (source, profile, choices) => choices.some((field, column) => field &&
    NUMERIC_KINDS.has(field.kind) &&
    source.some((cells) => amountOf(cells[column], styleOf(profile.columns[column])) ===
        'ambiguous'));
/** Each number column straight from the file's own cells, in the currency the
 * person said it is in. */
export function fileAmounts(headers, source, profile, choices, stated = []) {
    return choices.flatMap((field, column) => {
        if (!field || !NUMERIC_KINDS.has(field.kind))
            return [];
        const data = profile.columns[column];
        const style = data && !data.secret ? data.numberStyle : null;
        const currency = asksCurrency(field) ? (stated[column] ?? null) : null;
        const rows = new Map(source.flatMap((cells, index) => {
            const amount = amountOf(cells[column], style);
            if (!amount || amount === 'ambiguous')
                return [];
            return [[index + 2, { value: amount.value, currency }]];
        }));
        return [{ fieldId: field.fieldId, header: headers[column], rows }];
    });
}
/**
 * The exact sum of each number column over the rows to add, per currency: the
 * figures the stored records must reproduce.
 */
export function sumAmounts(amounts, rows) {
    return amounts.flatMap(({ fieldId, header, rows: cells }) => {
        const sums = new Map();
        for (const [row, { value, currency }] of cells)
            if (rows.has(row))
                sums.set(currency, add(sums.get(currency) ?? ZERO, value));
        return [...sums].map(([currency, sum]) => ({
            fieldId,
            header,
            currency,
            sum,
        }));
    });
}
/** Rows whose every cell is the same, in groups; the person says what they are. */
export function repeatedRows(source, rows) {
    const groups = new Map();
    for (const row of rows) {
        const content = JSON.stringify(source[row - 2]);
        groups.set(content, [...(groups.get(content) ?? []), row]);
    }
    return [...groups.values()].filter((group) => group.length > 1);
}
/** The fields a person chose, or null when a choice is unknown or used twice. */
export function chosenFields(fields, choices, columns) {
    if (!choices || choices.length !== columns)
        return null;
    const used = choices.filter((id) => id !== null);
    const chosen = choices.map((id) => id === null ? null : fields.find((f) => f.fieldId === id));
    return used.length &&
        new Set(used).size === used.length &&
        chosen.every((f) => f !== undefined)
        ? chosen
        : null;
}
export { add, equal, toDecimalString, ZERO };
