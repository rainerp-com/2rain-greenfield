/**
 * BOOKS-REPORT-1: a report over a source of the shared catalogue, as a body of
 * the one report block. It stands beside a list of records, which gives it its
 * page, its company and who may open it.
 */
import { canonicalize } from './canonicalize.js';
import { engineSourceIndex, } from './engine-sources.js';
import { ReportBodyV5Schema } from './schemas.js';
import { perOf, SOURCE_REPORT_VERSION, sourceReportMisfit, sourceReportProblem, } from './source-report.js';
import { conditionColumns } from './source-condition.js';
/** A lower runtime does not know the body and could not run the report. */
export const SOURCE_REPORT_SURFACE_READER = 275;
/** CASH-BASIS-1: a report that says which answer of its source it goes by. */
export const SOURCE_CHOICE_SURFACE_READER = 292;
/** Whether a stored body makes such a choice. */
export const makesSourceChoice = (body) => body?.engine?.chosen !==
    undefined;
/** The body, or what the author has to change, in words. */
export function resolveSourceReport(sources, host, choices) {
    return (sourceReportProblem(choices, (id) => sources.of(id)) ??
        ReportBodyV5Schema.parse(bodyOf(host, choices)));
}
/** The body holds the choices and nothing that was read for them. */
const bodyOf = (host, choices) => ({
    version: SOURCE_REPORT_VERSION,
    source: host,
    engine: choices,
    dimensions: [],
    filters: [],
    measures: [],
    outputs: [{ kind: 'table' }, ...(choices.csv ? [{ kind: 'csv' }] : [])],
    links: [],
    operands: [],
});
/**
 * A stored body on another base: the same list, and choices that still hold.
 * What an engine of ours lists may change or go: that report alone is idle and
 * its page says so (`openedSourceReport`), and nothing else of the company
 * stops. What the company's own design took away is refused, as for any report.
 */
export function sourceReportBindingProblem(definition, host, body, sources = engineSourceIndex(definition)) {
    if (!host ||
        canonicalize(host) !== canonicalize(body.source) ||
        canonicalize(bodyOf(host, body.engine)) !== canonicalize(body))
        return body.source.queryId;
    // No engine is asked: what its source is today does not matter here.
    return sources.ofCompany(body.engine.sourceId)
        ? sourceReportProblem(body.engine, (id) => sources.of(id))
        : null;
}
/** The columns a report uses, and those their figures cannot do without. */
export function usedSourceColumns(source, { keep, rows, figures, balance, day }) {
    const used = new Set([
        ...conditionColumns(keep),
        ...figures.map((one) => one.columnId),
        ...(balance?.by ?? []),
        ...(day === undefined ? [] : [day]),
        ...(rows.kind === 'by'
            ? rows.columns.map((one) => one.columnId)
            : [
                ...rows.lines.flatMap((line) => line.kind === 'sorted' ? conditionColumns(line.when) : []),
                ...(rows.restBy ? [rows.restBy] : []),
            ]),
        ...(source.together ? [source.together.columnId] : []),
        ...(source.takesBack ? [source.takesBack.columnId] : []),
        ...source.order.map((one) => one.columnId),
    ]);
    for (const column of source.columns) {
        if (!used.has(column.columnId))
            continue;
        const per = perOf(column);
        if (per !== null && typeof per !== 'string')
            used.add(per.columnId);
        if (column.value.kind === 'record')
            if (column.value.title)
                used.add(column.value.title.columnId);
    }
    return used;
}
const only = (source, choices) => {
    const used = usedSourceColumns(source, choices);
    return {
        ...source,
        columns: source.columns.filter((c) => used.has(c.columnId)),
    };
};
/** The report with its source as it is today, no more of it than the report
 * uses; null: what it reads is not there any more. The release itself holds
 * nothing of a source, so that a name of ours can change without it. */
export function openedSourceReport(sources, choices) {
    const source = sources.of(choices.sourceId);
    if (!source || sourceReportMisfit(choices, (id) => sources.of(id)) !== null)
        return null;
    const stood = choices.balance && source.stoodAt !== undefined
        ? sources.of(source.stoodAt)
        : undefined;
    return {
        choices,
        source: only(source, choices),
        ...(stood && { stood: only(stood, choices) }),
    };
}
