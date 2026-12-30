/**
 * BOOKS-REPORT-1: one run of a report over what an engine lists: which days it
 * reads, what it answers, and the same figures as a file. It knows no engine.
 */
import { workedOutWords, } from '../../canonical-model/src/company-code.js';
import { SOURCE_REPORT_VERSION } from '../../canonical-model/src/source-report.js';
import { hasPeriod, } from '../../canonical-model/src/source-report.js';
import { daysOf } from '../../canonical-model/src/source-condition.js';
import { sourceColumn } from '../../canonical-model/src/source-report-read.js';
import { csvCell } from './report-csv-cell.js';
import { isReportDay } from './report-period.js';
/** The choices of a report over a source, or null for every other report. */
export const sourceChoicesOf = (report) => {
    const { body } = report.revision;
    return body.version === SOURCE_REPORT_VERSION ? body.engine : null;
};
/** The days a report asks for beside its own choice, or null. */
export const daysAskedBy = (choices) => daysOf(choices.keep);
/** Answers one reader may choose at a time. */
const MOST_CHOSEN = 60;
/** What the reader asked, checked; null when it is no days or no number. */
export function sourceReportAsk({ choices, source }, parameters) {
    const own = daysAskedBy(choices);
    const ask = choices.rows.kind === 'by' ? (choices.rows.ask ?? []) : [];
    const many = (name) => {
        const value = parameters[name];
        const all = value === undefined ? [] : [value].flat();
        return all.length <= MOST_CHOSEN &&
            all.every((one) => typeof one === 'string' && one.length <= 600)
            ? all
            : null;
    };
    const only = new Map();
    for (const [i, columnId] of ask.entries()) {
        const chosen = many(`only${String(i)}`);
        if (!chosen)
            return null;
        if (chosen.length)
            only.set(columnId, chosen);
    }
    const also = many('also');
    if (!also?.every((id) => source.asks?.some(({ askId }) => askId === id)))
        return null;
    const allowed = new Set([
        ...(hasPeriod(source, choices) ? ['from', 'through'] : []),
        ...(own === null ? [] : ['days']),
    ]);
    const listed = new Set([
        ...ask.map((_, i) => `only${String(i)}`),
        ...(source.asks?.length ? ['also'] : []),
    ]);
    for (const [name, value] of Object.entries(parameters))
        if (!listed.has(name) && (!allowed.has(name) || typeof value !== 'string'))
            return null;
    const { from, through, days } = parameters;
    // A last day before the first one is no refusal: the run moves the first.
    if ([from, through].some((day) => day !== undefined && !isReportDay(day)))
        return null;
    if (days !== undefined && (!/^\d{1,4}$/u.test(days) || Number(days) > 3650))
        return null;
    return {
        ...(from !== undefined && { from }),
        ...(through !== undefined && { through }),
        days: days === undefined ? own : Number(days),
        only,
        also: new Set(also),
    };
}
/** What stands beside the figures, on the page and in the file. */
export const saidWith = ({ said, chosen, workedOut }) => [
    ...(workedOut ? [workedOutWords(workedOut)] : []),
    ...said,
    ...(chosen
        ? ['Only what was chosen is listed; what is said here speaks of all of it.']
        : []),
];
export const ENDS_DISAGREE = 'The start and the movement do not make the end.';
const KIND_WORDS = {
    line: 'Line',
    sum: 'Sum',
    own: 'Line',
    rest: 'Not sorted',
    total: 'Total',
    group: 'Row',
};
/** The report as a file: every figure of the page, one row for each. */
export function sourceReportCsv({ choices, source }, page, company) {
    const label = (id) => sourceColumn(source, id).label;
    const names = choices.rows.kind === 'by'
        ? choices.rows.columns.map((c) => c.label ?? label(c.columnId))
        : ['Line'];
    const header = [
        'Row',
        'Company',
        'From',
        'Through',
        ...names,
        ...choices.figures.flatMap((f) => [
            f.label,
            `${f.label}: currency or unit`,
            `${f.label}: rows not known`,
        ]),
    ];
    const at = (period) => [
        period?.from ?? '',
        period?.through ?? page.today,
    ];
    const numeric = (text) => ({ text, numeric: true });
    const cells = (row, index) => {
        // A figure in two currencies takes two rows; nothing is added together.
        const deep = Math.max(1, ...row.cells[index].map((cell) => cell.amounts.length));
        return Array.from({ length: deep }, (_, i) => row.cells[index].flatMap((cell) => [
            numeric(cell.hidden && !i
                ? 'Not shown to you'
                : (cell.amounts[i]?.value ?? '')),
            cell.amounts[i]?.per ?? '',
            numeric(i ? '' : String(cell.unknown)),
        ]));
    };
    const text = [];
    const push = (row) => text.push(row
        .map((c) => typeof c === 'string' ? csvCell(c) : csvCell(c.text, c.numeric))
        .join(','));
    push(header);
    const blanks = (count) => Array.from({ length: count }, () => '');
    const note = (words, period) => push([
        'Note',
        company,
        ...at(period),
        words,
        ...blanks(names.length - 1 + choices.figures.length * 3),
    ]);
    for (const part of page.parts) {
        const width = 4 + names.length + choices.figures.length * 3;
        const periods = page.times.length ? page.times : [undefined];
        periods.forEach((period, index) => {
            for (const row of part.rows) {
                for (const line of cells(row, index))
                    push([
                        KIND_WORDS[row.kind],
                        company,
                        ...at(period),
                        ...row.keys.map((key) => key ?? ''),
                        ...line,
                    ]);
                for (const one of row.bundles?.[index]?.listed ?? [])
                    push([
                        'Not sorted, one by one',
                        company,
                        one.day ?? '',
                        one.day ?? '',
                        `${source.together ? label(source.together.columnId) : ''} ${one.number}`,
                        ...blanks(names.length - 1),
                        numeric(one.value),
                        part.per ?? '',
                        ...blanks(width - 6 - names.length),
                    ]);
            }
            for (const one of part.balances?.[index] ?? [])
                for (const [name, value] of [
                    [choices.balance.opening, one.opening],
                    [choices.balance.movement, one.movement],
                    [choices.balance.closing, one.closing],
                ])
                    push([
                        name,
                        company,
                        ...at(period),
                        one.keys?.map((key) => key ?? '').join(' ') ?? '',
                        ...blanks(names.length - 1),
                        numeric(value),
                        part.per ?? '',
                        ...blanks(width - 6 - names.length),
                    ]);
            if (part.balances?.[index]?.some((one) => !one.ties))
                note(ENDS_DISAGREE, period);
        });
    }
    for (const one of saidWith(page))
        note(one, page.times[0]);
    return `${text.join('\r\n')}\r\n`;
}
