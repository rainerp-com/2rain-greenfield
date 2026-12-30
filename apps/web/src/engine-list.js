import { figureAsColumn, figuresInList, } from '../../../packages/canonical-model/src/figure-columns.js';
import { hasSource, idleColumns, } from '../../../packages/canonical-model/src/source-list.js';
import { figuresArgument } from '../../../packages/runtime/src/list-figures-argument.js';
import { moneyText } from '../../../packages/canonical-model/src/money-text.js';
/** The source a list's rows come from; null when it is gone, undefined when
 * the list is one of records. */
export function sourceOfList(view, list) {
    if (!list || !hasSource(list))
        return undefined;
    return ((view.engines?.sources ?? []).find(({ sourceId }) => sourceId === list.source.sourceId) ?? null);
}
/** Every value of an engine a list's rows carry, by its declaration: the columns
 * of its source, or the figures beside its records with what goes with them. */
export function engineColumnsOf(view, list) {
    const source = sourceOfList(view, list);
    if (source || !list)
        return source?.columns ?? [];
    const used = figuresInList(list);
    return used.size === 0
        ? []
        : (view.engines?.figures ?? []).flatMap((figure) => used.has(figure.figureId)
            ? [figureAsColumn(figure), ...(figure.beside ?? [])]
            : []);
}
/** The text beside each figure that is read under it, by the figure's ID. */
export const engineNotesOf = (view, list) => {
    const used = list ? figuresInList(list) : new Set();
    return new Map((view.engines?.figures ?? []).flatMap(({ figureId, note }) => note && used.has(figureId) ? [[figureId, note.columnId]] : []));
};
/** Whether this person may open a page's list in a company. Rows an engine
 * gives are asked of the engine's own rights, never of the page's query. */
export async function mayOpenList(view, gateway, page, company) {
    const source = sourceOfList(view, page.list);
    return source && company !== null
        ? await gateway.previewSourceOpens(view, source.sourceId, company)
        : (await gateway.previewEligibility(view, page.dataSourceQueryId, company)) === 'eligible' && mayReadFigures(view, gateway, page, company);
}
/** SMALL-CURES-1: a list whose figures rest on records this person may not
 * read is refused whole, so it is not offered. */
export async function mayReadFigures(view, gateway, page, company) {
    const figures = page.list && figuresArgument(page.list, undefined);
    return (!figures ||
        !gateway.previewListFigures ||
        gateway.previewListFigures(view, page.dataSourceQueryId, figures, company));
}
/** What of a page's list is not this person's to see, or is not there any
 * more: fields of a record, or columns of a source. */
export async function hiddenInList(view, gateway, page, queryId, companies) {
    const source = sourceOfList(view, page.list);
    if (source === undefined) {
        const withheld = (await gateway.previewWithheldFields?.(view, queryId, companies)) ?? new Set();
        const figures = page.list ? [...figuresInList(page.list)] : [];
        if (figures.length === 0)
            return withheld;
        // A figure is worked out in one company; elsewhere it is not there.
        const [company, ...others] = companies;
        const without = company !== undefined && others.length === 0
            ? await gateway.previewFigures?.(view, figures, company)
            : new Set(figures);
        // Nor is one that is declared as something else by now.
        const other = idleColumns({ columns: page.list.columns.filter(({ figure }) => figure) }, engineColumnsOf(view, page.list));
        return new Set([...withheld, ...(without ?? []), ...other]);
    }
    const gone = source ? idleColumns(page.list, source.columns) : [];
    const [company] = companies;
    const withheld = source && company !== undefined && companies.length === 1
        ? await gateway.previewSourceColumns?.(view, source.sourceId, company)
        : null;
    return new Set([...gone, ...(withheld ?? [])]);
}
/** The value of a column that goes with this one: its currency or its unit. */
const beside = (of, values) => {
    const said = typeof of === 'string' ? of : values[of.columnId];
    return typeof said === 'string' ? said : '';
};
const decimal = (value) => value.includes('.') ? value.replace(/\.?0+$/u, '') : value;
/** A path of the sign-in's own pages, and nothing else. */
const staffPage = (path) => /^\/[a-z][a-z0-9-]*(?:#[\w%=&.+*~:-]*)?$/u.test(path);
/** The staff page a cell opens, where its column is one of those. */
export const staffPageInCell = (columns, columnId, { values }, staffOrigin) => {
    const column = columns.find((one) => one.columnId === columnId);
    const path = values[columnId];
    return column?.value.kind === 'page' &&
        staffOrigin &&
        typeof path === 'string' &&
        staffPage(path)
        ? staffOrigin + path
        : null;
};
/** One value as it is read, by its declared kind; null when it is empty. */
export function engineValueText({ columnId, value }, values, { zone, file, staffOrigin } = {}) {
    const stored = values[columnId];
    if (typeof stored !== 'string')
        return null;
    if (value.kind === 'page')
        return staffOrigin && !file && staffPage(stored) ? value.label : null;
    if (file) {
        if (value.kind === 'date' || value.kind === 'instant')
            return stored;
        const of = value.kind === 'money'
            ? value.currency
            : value.kind === 'quantity'
                ? value.unit
                : null;
        if (of !== null)
            return typeof of === 'object' && file.has(of.columnId)
                ? stored
                : `${stored} ${beside(of, values)}`.trim();
    }
    switch (value.kind) {
        case 'money':
            return `${moneyText(stored)} ${beside(value.currency, values)}`.trim();
        case 'quantity':
            return `${decimal(stored)} ${beside(value.unit, values)}`.trim();
        case 'choice':
            return (value.options.find(({ optionId }) => optionId === stored)?.label ??
                stored);
        case 'yesNo':
            return stored === 'true' ? 'Yes' : 'No';
        case 'date':
        case 'instant': {
            const instant = Date.parse(stored);
            return Number.isFinite(instant)
                ? new Intl.DateTimeFormat('en', {
                    dateStyle: 'medium',
                    ...(value.kind === 'instant' && { timeStyle: 'short' }),
                    timeZone: (value.kind === 'instant' && zone) || 'UTC',
                }).format(new Date(instant))
                : stored;
        }
        case 'record':
            return value.title ? beside(value.title, values) || 'Open' : 'Open';
        default:
            return stored;
    }
}
const NUMBERS = new Set(['money', 'quantity', 'count']);
/** The columns whose values are numbers. */
export const engineNumbers = (columns) => new Set(columns.flatMap(({ columnId, value }) => NUMBERS.has(value.kind) ? [columnId] : []));
/** The rows with every value as it is read. */
export const engineRowsWritten = (columns, records, writing) => columns.length === 0
    ? records
    : records.map((record) => ({
        ...record,
        displayValues: {
            ...record.displayValues,
            ...Object.fromEntries(columns.map((column) => [
                column.columnId,
                engineValueText(column, record.values, writing),
            ])),
        },
    }));
const recordOf = (named) => {
    const [entityId, recordId] = typeof named === 'string' ? named.split(' ') : [];
    return entityId && recordId ? { entityId, recordId } : null;
};
/** The record a row stands for, whose page opens from it. */
export const standsForRecord = ({ standsFor }, { values }) => recordOf(standsFor && values[standsFor.columnId]);
/** TICK-ACT-1: with which rows of this page an act takes this one in turn, and
 * its place in the source's own order, however the page is sorted. */
export function turnInSource({ inTurn, order }, record, records) {
    const of = inTurn && record.values[inTurn.columnId];
    if (typeof of !== 'string')
        return undefined;
    const before = (a, b) => {
        for (const { columnId, direction } of order) {
            const [x, y] = [a, b].map((one) => String(one.values[columnId] ?? ''));
            if (x !== y)
                return direction === 'ascending' ? x < y : x > y;
        }
        return a.recordId < b.recordId;
    };
    return {
        of: of.split(' ').at(-1),
        at: records.filter((one) => before(one, record)).length,
    };
}
/** The record a cell names: a column of records, or the text that names one. */
export const recordInCell = ({ columns }, columnId, { values }) => {
    const column = columns.find(({ columnId: id, value }) => value.kind === 'record' &&
        (id === columnId || value.title?.columnId === columnId));
    return column ? recordOf(values[column.columnId]) : null;
};
/** The totals under a list, one sum for each currency or unit. */
export const totalsWords = (columns, totals) => totals.flatMap(({ fieldId, sums }) => {
    const column = columns.find(({ columnId }) => columnId === fieldId);
    if (!column)
        return [];
    const money = column.value.kind === 'money';
    return [
        {
            label: column.label,
            said: sums
                .map(({ in: unit, value }) => `${money ? moneyText(value) : decimal(value)} ${unit ?? ''}`.trim())
                .join(', ') || (money ? '0.00' : '0'),
        },
    ];
});
