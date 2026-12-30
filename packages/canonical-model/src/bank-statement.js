export class BankStatementCsvError extends Error {
    row;
    constructor(row, message) {
        super(`bank.statementCsv: row ${String(row)}: ${message}`);
        this.row = row;
    }
}
const MAX_LINES = 2000;
function records(text) {
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    let wasQuoted = false;
    for (let i = 0; i < text.length; i += 1) {
        const ch = text[i];
        if (quoted) {
            if (ch === '"' && text[i + 1] === '"') {
                field += '"';
                i += 1;
            }
            else if (ch === '"')
                quoted = false;
            else
                field += ch;
            continue;
        }
        if (ch === '"' && field === '' && !wasQuoted) {
            quoted = true;
            wasQuoted = true;
        }
        else if (ch === ',') {
            row.push(field);
            field = '';
            wasQuoted = false;
        }
        else if (ch === '\n' || ch === '\r') {
            if (ch === '\r' && text[i + 1] === '\n')
                i += 1;
            row.push(field);
            rows.push(row);
            row = [];
            field = '';
            wasQuoted = false;
        }
        else if (wasQuoted) {
            throw new BankStatementCsvError(rows.length + 1, 'text after a quote');
        }
        else
            field += ch;
    }
    if (quoted)
        throw new BankStatementCsvError(rows.length + 1, 'open quote');
    if (field !== '' || row.length > 0) {
        row.push(field);
        rows.push(row);
    }
    return rows.filter((r) => !(r.length === 1 && r[0].trim() === ''));
}
function civilDate(value, row) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
    const date = match
        ? new Date(Date.UTC(+match[1], +match[2] - 1, +match[3]))
        : undefined;
    if (!date || date.toISOString().slice(0, 10) !== value)
        throw new BankStatementCsvError(row, `date "${value}" is not YYYY-MM-DD`);
    return value;
}
function minorUnits(value, exponent, row) {
    const match = /^([+-]?)(\d{1,13})(?:\.(\d+))?$/u.exec(value);
    if (!match || (match[3] ?? '').length > exponent)
        throw new BankStatementCsvError(row, `amount "${value}" is not a decimal with at most ${String(exponent)} decimals`);
    const fraction = (match[3] ?? '').padEnd(exponent, '0');
    const units = Number(match[2] + fraction);
    if (!Number.isSafeInteger(units))
        throw new BankStatementCsvError(row, 'amount too large');
    if (units === 0)
        throw new BankStatementCsvError(row, 'amount is zero');
    return match[1] === '-' ? -units : units;
}
/** Parse a CSV statement; `exponent` is the currency's minor unit (2 for CAD). */
export function parseBankStatementCsv(text, exponent) {
    return readStatement(text, exponent, false).map((line) => ({
        date: line.date,
        amount: minorUnits(line.amount, exponent, line.row),
        description: line.description,
    }));
}
/**
 * The same file read for the page's "Start bank reconciliation" step: each
 * amount is checked as a decimal of at most four places and kept as its text;
 * the ledger converts it in the statement's currency and refuses more decimals
 * than that currency has. A header-only file is an empty statement (a month
 * without activity), which the ledger accepts when closing equals opening.
 */
export function parseBankStatementCsvText(text) {
    return readStatement(text, 4, true).map((line) => {
        minorUnits(line.amount, 4, line.row);
        return {
            date: line.date,
            amount: line.amount.replace(/^\+/u, ''),
            description: line.description,
        };
    });
}
function readStatement(text, exponent, allowEmpty) {
    if (!Number.isInteger(exponent) || exponent < 0 || exponent > 4)
        throw new RangeError('exponent must be 0-4');
    const rows = records(text.startsWith('\uFEFF') ? text.slice(1) : text);
    const header = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
    const column = (name) => {
        const at = header.indexOf(name);
        if (at < 0 || header.indexOf(name, at + 1) >= 0)
            throw new BankStatementCsvError(1, `needs exactly one "${name}" column`);
        return at;
    };
    const [date, amount, description] = [
        column('date'),
        column('amount'),
        column('description'),
    ];
    const lines = rows.slice(1).map((r, index) => {
        const row = index + 2;
        if (r.length !== header.length)
            throw new BankStatementCsvError(row, `has ${String(r.length)} fields, the header ${String(header.length)}`);
        const text = r[description].trim();
        if (text.length > 500)
            throw new BankStatementCsvError(row, 'description over 500 characters');
        return {
            date: civilDate(r[date].trim(), row),
            amount: r[amount].trim(),
            description: text,
            row,
        };
    });
    if (lines.length === 0 && !allowEmpty)
        throw new BankStatementCsvError(2, 'the file has no statement lines');
    if (lines.length > MAX_LINES)
        throw new BankStatementCsvError(MAX_LINES + 2, `at most ${String(MAX_LINES)} lines per statement`);
    return lines;
}
