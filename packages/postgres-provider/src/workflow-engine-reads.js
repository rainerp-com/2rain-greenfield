import { narrowsTo, } from '../../canonical-model/src/engine-sources.js';
import { COMPANY_QUERY_PROVIDER } from '../../canonical-model/src/company-query.js';
import { workflowReadsOf } from '../../canonical-model/src/workflow-rests.js';
import { restsAsker } from '../../runtime/src/engine-rests.js';
import { storageOf } from './charge-so-far.js';
import { figuresOfRecord } from './engine-figure-read.js';
import { SourceListRefusal } from './engine-read-common.js';
import { createSourceListReader } from './engine-source-list.js';
import { CompanyQueryRefusal } from './company-query-source.js';
import { WorkflowEffectRefusal } from './workflow-execution.js';
import './engine-readers.js';
const QUERY_LIMITS = new Set([
    'tooManyRows',
    'tooMuch',
    'tooLong',
]);
/** Rows one read gives a body; what is more is an answer, not a part. */
export const WORKFLOW_SOURCE_ROWS = 500;
/** What the live design's engines give (`enginesInUse`); a draft hands in its
 * own design's. */
export const pinnedReads = ({ engines, }) => workflowReadsOf(engines?.sources ?? [], engines?.figures ?? []);
export const catalogueReads = ({ sources, figures, }) => workflowReadsOf(sources.values(), figures.values());
/** How many of them the assistant is shown at once. */
const OFFERED_READS = 32;
/** What the assistant is offered to read: first what the request names, then the
 * company's own queries; and what the rest is called, which is said and never
 * only left out. */
export function offeredReads({ sources, figures }, request) {
    const asked = request.toLowerCase();
    const all = [
        ...[...sources.values()].map(({ sourceId, label, provider }) => ({
            id: sourceId,
            label,
            own: provider === COMPANY_QUERY_PROVIDER,
        })),
        ...[...figures.values()].map(({ figureId, label }) => ({
            id: figureId,
            label,
            own: false,
        })),
    ];
    const rank = ({ label, own }) => asked.includes(label.toLowerCase()) ? 0 : own ? 1 : 2;
    const sorted = all.sort((a, b) => rank(a) - rank(b));
    return {
        offered: sorted.slice(0, OFFERED_READS).map(({ id }) => id),
        left: sorted.slice(OFFERED_READS).map(({ label }) => label),
    };
}
/** For the assistant, and for the person who asked it. */
export function unreadWords(left) {
    const named = left
        .slice(0, 20)
        .map((one) => `“${one.replaceAll(/\s+/gu, ' ')}”`);
    const more = left.length - named.length;
    return `Only ${String(OFFERED_READS)} of the lists and figures a workflow may read were looked at. Not looked at: ${named.join(', ')}${more ? ` and ${String(more)} more` : ''}. To use one of them, ask again and name it.`;
}
const valueWords = (value) => value.kind === 'choice'
    ? value.options.map(({ optionId }) => JSON.stringify(optionId)).join(' | ')
    : 'string';
const valueNote = (label, value) => {
    const kind = value.kind === 'count' ||
        (value.kind === 'quantity' && typeof value.unit === 'string')
        ? `${value.kind}, ${String(value.unit)}`
        : value.kind === 'record'
            ? 'record: its type ID, a space, its ID'
            : value.kind === 'yesNo'
                ? '"true" or "false"'
                : value.kind;
    return `/** ${`${label} (${kind})`.replaceAll('*/', '')} */ `;
};
/** The record types whose record a source can be asked about. */
const typesOf = (source) => [
    ...new Set(source.columns.flatMap(({ value }) => value.kind === 'record' ? value.typeIds : [])),
]
    .filter((typeId) => narrowsTo(source, typeId) !== undefined)
    .sort();
/** The call as the body's author sees it. */
export function readDeclaration(reads, id) {
    const source = reads.sources.get(id);
    const figure = reads.figures.get(id);
    if (!source && !figure)
        throw new Error(`Workflow read grant does not resolve: ${id}`);
    const columns = source
        ? source.columns.map(({ columnId, label, value }) => ({
            columnId,
            label,
            value,
        }))
        : [
            { columnId: id, label: figure.label, value: figure.value },
            ...(figure.beside ?? []),
        ];
    const types = source ? typesOf(source) : [];
    const input = figure
        ? 'recordId: string'
        : types.length
            ? `/** The rows about one record; all of them without it. */ of?: Readonly<{ recordTypeId: ${types.map((one) => JSON.stringify(one)).join(' | ')}; recordId: string }>`
            : '';
    return `/** ${(source?.label ?? figure.label).replaceAll('*/', '')}. */ query(id: ${JSON.stringify(id)}, input: Readonly<{ ${input} }>): Readonly<{ outcome: "exact" | "unsupported"; records: readonly Readonly<{ recordId: string; values: Readonly<{ ${columns.map(({ columnId, label, value }) => `${valueNote(label, value)}${JSON.stringify(columnId)}: ${valueWords(value)} | null`).join('; ')} }> }>[] }>;`;
}
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
/** Which record a call asks about; undefined: all rows of the source. */
function askedOf(reads, id, input) {
    const refuse = () => new Error(`Invalid workflow input for ${id}`);
    if (reads.figures.has(id)) {
        const { recordId, ...more } = input;
        if (typeof recordId !== 'string' ||
            !UUID.test(recordId) ||
            Object.keys(more).length)
            throw refuse();
        return { recordId, recordTypeId: reads.figures.get(id).ofTypeId };
    }
    const { of, ...more } = input;
    if (Object.keys(more).length)
        throw refuse();
    if (of === undefined)
        return undefined;
    const { recordTypeId, recordId, ...rest } = (of ?? {});
    if (typeof recordTypeId !== 'string' ||
        typeof recordId !== 'string' ||
        !UUID.test(recordId) ||
        Object.keys(rest).length ||
        !typesOf(reads.sources.get(id)).includes(recordTypeId))
        throw refuse();
    return { recordTypeId, recordId };
}
export const assertReadInput = (reads, id, input) => void askedOf(reads, id, input);
/** All that one read rests on, every part and column of it; null: it is no
 * engine's read. */
export function restsOfRead({ sources, figures }, id) {
    const source = sources.get(id);
    const figure = figures.get(id);
    return source
        ? [
            ...source.parts.map(({ rests }) => rests),
            ...source.columns.flatMap(({ rests }) => (rests ? [rests] : [])),
        ]
        : figure
            ? [figure.rests]
            : null;
}
/** Whether a reader may be told all of these: nothing of it, no name and no
 * record of it, is kept from them. */
export async function mayReadRestsWhole(asker, view, all, company) {
    const ask = restsAsker(asker, view, company);
    for (const rests of all) {
        const may = await ask(rests);
        if (!may || may.hidden.size)
            return false;
        for (const plans of may.own.values())
            if (plans.length)
                return false;
    }
    return true;
}
/**
 * Whether a reader may be told ALL that a read can give in one company: every
 * part, column and name of it, and of every record. A body is never given a
 * part that looks like the whole, so whoever is kept to their own records, or
 * from one name, is not told at all. Null: it is no engine's read.
 */
export async function mayReadEngine(asker, view, id, company) {
    const all = restsOfRead(pinnedReads(view), id);
    return all && mayReadRestsWhole(asker, view, all, company);
}
/** `withheld`: the robot or whoever approved it may not be told all of it. */
export async function readEngine(options, view, company, id, input) {
    const reads = pinnedReads(view);
    const asker = { gateway: options.queryGateway, policy: options.policy };
    if (!(await mayReadEngine(asker, view, id, company)))
        return 'withheld';
    const asked = askedOf(reads, id, input);
    const host = {
        pool: options.pool,
        queryGateway: options.queryGateway,
        policy: () => Promise.resolve(options.policy),
        storage: () => storageOf(options.pool, view),
    };
    if (reads.figures.has(id)) {
        const { recordId } = asked;
        const [found] = await figuresOfRecord(host)(view, {
            company,
            recordId,
            figureIds: [id],
        });
        if (!found || found.state === 'withheld')
            return 'withheld';
        return found.state === 'unread'
            ? { outcome: 'unsupported', records: [] }
            : {
                outcome: 'exact',
                records: Object.values(found.values).some((one) => one !== null)
                    ? [{ recordId, values: found.values }]
                    : [],
            };
    }
    try {
        const found = await createSourceListReader(host).rowsOfRecord(view, {
            sourceId: id,
            company,
            ...(asked && { entityId: asked.recordTypeId, recordId: asked.recordId }),
            most: WORKFLOW_SOURCE_ROWS,
        });
        if (!found || found.withheld.length)
            return 'withheld';
        return found.more
            ? { outcome: 'unsupported', records: [] }
            : {
                outcome: 'exact',
                records: found.rows.map(({ rowId, values }) => ({
                    recordId: rowId,
                    values,
                })),
            };
    }
    catch (error) {
        if (error instanceof CompanyQueryRefusal) {
            // A limit is an answer; what may be otherwise in a moment is tried again;
            // everything else stops the run in words.
            if (QUERY_LIMITS.has(error.reason))
                return { outcome: 'unsupported', records: [] };
            if (error.reason === 'notShown')
                return 'withheld';
            if (error.reason === 'busy' || error.reason === 'changed')
                throw error;
            throw new WorkflowEffectRefusal('company-query-gave-no-rows');
        }
        if (error instanceof SourceListRefusal &&
            error.code === 'SOURCE_LIST_TOO_MANY')
            return { outcome: 'unsupported', records: [] };
        throw error;
    }
}
