import { compareCodeUnits } from './diagnostics.js';
/** The canonical ID shape, kept local as in `engine-facts.ts`: an engine module
 * imports this file without a cycle through `schemas.ts`. */
const CANONICAL_ID = /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;
/** The lists of which every record counts: who is kept to their own is told
 * nothing of it. */
export const wholeLists = (queryIds) => ({
    queryIds,
    wholeQueryIds: queryIds,
    fieldIds: [],
});
/** BATCH-284: every member of what several things rest on, as one. A member that
 * is added to `EngineRests` and not here does not compile: one left out would
 * tell somebody what they may not read. */
export function restsTogether(all) {
    const every = (of) => [
        ...new Map(all
            .flatMap((rests) => of(rests) ?? [])
            .map((one) => [JSON.stringify(one), one])),
    ]
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([, one]) => one);
    const { queryIds, fieldIds, ...rest } = {
        queryIds: every((one) => one.queryIds),
        fieldIds: every((one) => one.fieldIds),
        wholeQueryIds: every((one) => one.wholeQueryIds),
        readQueryIds: every((one) => one.readQueryIds),
        links: every((one) => one.links),
        nameFieldIds: every((one) => one.nameFieldIds),
        names: every((one) => one.names),
        operationIds: every((one) => one.operationIds),
        permissionIds: every((one) => one.permissionIds),
    };
    return {
        queryIds,
        fieldIds,
        ...Object.fromEntries(Object.entries(rest).filter(([, ids]) => ids.length > 0)),
    };
}
/** By every member, the lists it names; held to all of them as above. */
const LISTS_OF = {
    queryIds: (rests) => rests.queryIds,
    wholeQueryIds: (rests) => rests.wholeQueryIds ?? [],
    readQueryIds: (rests) => rests.readQueryIds ?? [],
    names: (rests) => (rests.names ?? []).map(({ queryId }) => queryId),
    links: (rests) => (rests.links ?? []).map(({ queryId }) => queryId),
    fieldIds: () => [],
    nameFieldIds: () => [],
    operationIds: () => [],
    permissionIds: () => [],
};
/** Every list of which something is told: opened, read through or named. */
export const listsTold = (rests) => [
    ...new Set(Object.values(LISTS_OF).flatMap((of) => of(rests))),
];
/** The sentence of `untold` or `elsewhere`; none where there is nothing to say. */
export const untoldWords = ({ one, many }, count) => count === 0 ? null : `${String(count)} ${count === 1 ? one : many}.`;
/** Ten years: the furthest any source goes back. */
export const MOST_DAYS_BACK = 3_660;
/**
 * What is kept from a person, with the figures that go by it: an amount without
 * its currency, or a quantity without its unit, would tell half of what is kept,
 * and two currencies would be added together. A currency all of whose amounts
 * are kept goes with them. For a list and for a report.
 */
export function keptWithTheirUnits(columns, kept) {
    const all = new Set(kept);
    const besideOf = ({ value }) => {
        const beside = value.kind === 'money'
            ? value.currency
            : value.kind === 'quantity'
                ? value.unit
                : null;
        return typeof beside === 'object' ? beside?.columnId : undefined;
    };
    for (const column of columns) {
        const beside = besideOf(column);
        if (beside !== undefined && all.has(beside))
            all.add(column.columnId);
    }
    for (const { columnId } of columns) {
        const amounts = columns.filter((column) => besideOf(column) === columnId);
        if (amounts.length && amounts.every((one) => all.has(one.columnId)))
            all.add(columnId);
    }
    return all;
}
/** The one sentence for every list, report, card, file and page that tells a
 * person only a part of the whole, because the rest is not theirs to see. It
 * never says what is left out. */
export const NOT_ALL_SHOWN = 'Not everything is shown to you';
/** The same where figures are added up. */
export const NOT_ALL_COUNTED = `${NOT_ALL_SHOWN}. Something else can count here too: you may not see all it is worked out from.`;
const providers = new Map();
export function registerEngineSourceProvider(provider) {
    const prior = providers.get(provider.provider);
    if (prior && prior !== provider)
        throw new Error(`Engine source provider ${provider.provider} is registered twice`);
    providers.set(provider.provider, provider);
}
/** Every provider there is, for a test that none is left out of what holds for
 * all of them. */
export const engineProviderKeys = () => [...providers.keys()].sort(compareCodeUnits);
const sound = (id) => CANONICAL_ID.test(id) && id.length <= 180;
const distinct = (ids) => new Set(ids).size === ids.length;
/** Why a set of columns is not well formed, or null. */
function columnsProblem(columns) {
    const byId = new Map(columns.map((column) => [column.columnId, column]));
    if (byId.size !== columns.length)
        return 'names a column twice';
    for (const { columnId, value, adds } of columns) {
        if (!sound(columnId))
            return `has no canonical ID for ${columnId}`;
        const beside = value.kind === 'money'
            ? value.currency
            : value.kind === 'quantity'
                ? value.unit
                : value.kind === 'record'
                    ? value.title
                    : undefined;
        if (typeof beside === 'object' &&
            byId.get(beside.columnId)?.value.kind !== 'text')
            return `${columnId} goes with a text column that is not there`;
        if (value.kind === 'choice' &&
            !distinct(value.options.map(({ optionId }) => optionId)))
            return `${columnId} names a choice twice`;
        if (adds && !['money', 'quantity', 'count'].includes(value.kind))
            return `${columnId} cannot be added up`;
    }
    return null;
}
const limitProblem = ({ rows }) => Number.isSafeInteger(rows) && rows > 0 ? null : 'has no limit';
function figureProblem(figure) {
    if (!sound(figure.figureId) || !sound(figure.ofTypeId))
        return 'has no canonical ID';
    if (figure.rests.queryIds.length === 0)
        return 'rests on no right';
    if (figure.note &&
        figure.beside?.find(({ columnId }) => columnId === figure.note.columnId)
            ?.value.kind !== 'text')
        return 'has a note that is no text beside it';
    return (limitProblem(figure.limits) ??
        columnsProblem([
            {
                columnId: figure.figureId,
                label: figure.label,
                value: figure.value,
            },
            ...(figure.beside ?? []),
        ]));
}
function sourceProblem(source) {
    if (!sound(source.sourceId))
        return 'has no canonical ID';
    const { parts, columns, standsFor, order } = source;
    if (parts.length === 0 ||
        !distinct(parts.map(({ partId }) => partId)) ||
        parts.some(({ rests }) => rests.queryIds.length === 0))
        return 'rests on no right';
    const kindOf = (columnId) => columns.find((column) => column.columnId === columnId)?.value.kind;
    if (standsFor && kindOf(standsFor.columnId) !== 'record')
        return 'stands for a record that no column names';
    if (source.actsWhen && kindOf(source.actsWhen.columnId) !== 'yesNo')
        return 'keeps acts from rows by a column that says neither yes nor no';
    if (source.inTurn && kindOf(source.inTurn.columnId) === undefined)
        return 'has turns by a column it does not have';
    if (order.some(({ columnId }) => kindOf(columnId) === undefined))
        return 'is ordered by a column it does not have';
    const { reaches } = source;
    if (reaches &&
        (!['date', 'instant'].includes(String(kindOf(reaches.column.columnId))) ||
            !Number.isSafeInteger(reaches.days) ||
            !Number.isSafeInteger(reaches.most) ||
            reaches.days < 1 ||
            reaches.days > reaches.most ||
            reaches.most > MOST_DAYS_BACK))
        return 'reaches back by no day, or by no number of days';
    if ([
        ...(source.narrowedBy ?? []),
        ...[source.together, source.takesBack].flatMap((one) => one ? [one.columnId] : []),
    ].some((columnId) => kindOf(columnId) === undefined))
        return 'is narrowed or held together by a column it does not have';
    if (source.stoodAt !== undefined && source.speaksOf !== 'period')
        return 'speaks of no period, so it did not stand anywhere';
    if (source.asks && !distinct(source.asks.map(({ askId }) => askId)))
        return 'can be asked for the same thing twice';
    if (source.chooses &&
        (!distinct(source.chooses.map(({ choiceId }) => choiceId)) ||
            source.chooses.some(({ choiceId, options }) => !sound(choiceId) ||
                options.length < 2 ||
                !distinct(options.map(({ optionId }) => optionId)))))
        return 'offers a choice that is none, or one twice';
    if (order.some(({ columnId }) => columns.find((column) => column.columnId === columnId)?.known ===
        'shown'))
        return 'is ordered by a column that is known for one page only';
    return limitProblem(source.limits) ?? columnsProblem(columns);
}
export function engineCatalogue(revision) {
    const problems = [];
    const collected = (what, read, idOf, problemOf) => {
        const found = new Map();
        const all = [...providers.values()]
            .flatMap((provider) => (read(provider) ?? []).map((one) => ({
            ...one,
            provider: provider.provider,
        })))
            // Code-point order: no locale is an input to a canonical contract.
            .sort((a, b) => compareCodeUnits(idOf(a), idOf(b)));
        for (const one of all) {
            const id = idOf(one);
            const problem = found.has(id) ? 'is declared twice' : problemOf(one);
            if (problem === null)
                found.set(id, one);
            else
                problems.push(`Engine ${what} ${id} ${problem}`);
        }
        return found;
    };
    const figures = collected('figure', (provider) => provider.figures?.(revision), ({ figureId }) => figureId, figureProblem);
    const sources = collected('source', (provider) => provider.sources?.(revision), ({ sourceId }) => sourceId, sourceProblem);
    const figuresOf = new Map();
    for (const figure of figures.values())
        figuresOf.set(figure.ofTypeId, [
            ...(figuresOf.get(figure.ofTypeId) ?? []),
            figure,
        ]);
    return { figures, figuresOf, sources, problems };
}
/** The column, last part of its ID, that names the one record a source is asked
 * about (`sourceOfOneRecord`): it says nothing on that record's own page. */
export const ASKED_RECORD = ':column.of_record';
/** The columns that only say which record was asked for: never shown. */
const asked = ({ narrowedBy }) => new Set((narrowedBy ?? []).filter((columnId) => columnId.endsWith(ASKED_RECORD)));
/** The columns of a source that a reader may show. */
export const shownColumns = (source) => source.columns.filter(({ columnId }) => !asked(source).has(columnId));
/** The column a source that lists many records is narrowed by to one record of
 * a type; undefined where it cannot be. */
export const narrowsTo = ({ columns, narrowedBy = [], speaksOf }, typeId) => speaksOf === 'now'
    ? columns.find(({ columnId, value }) => narrowedBy.includes(columnId) &&
        value.kind === 'record' &&
        value.typeIds.includes(typeId))?.columnId
    : undefined;
/**
 * The sources that can tell of one record, by the record's type. It is given
 * the catalogue of a design and never asks for it again for a page.
 */
export function sourcesByRecordType({ sources, }) {
    const byType = new Map();
    for (const source of sources.values()) {
        const ids = new Set(source.speaksOf === 'now' ? source.narrowedBy : []);
        const types = new Set(source.columns.flatMap(({ columnId, value }) => ids.has(columnId) && value.kind === 'record' ? value.typeIds : []));
        for (const typeId of types)
            byType.set(typeId, [...(byType.get(typeId) ?? []), source]);
    }
    return byType;
}
/** Whether a company's own code can be handed ALL rows of a source: known now,
 * the same for whoever may read them all, as far back as they go, and read on
 * the snapshot of the other reads. A program would take a part for the whole. */
export const readsWhole = (source) => source.speaksOf === 'now' &&
    source.rows !== 'mine' &&
    !source.judged &&
    !source.reaches &&
    !source.ofOneRecord &&
    !source.ownStep;
/** The same of a figure: worked out for every record, not for one page. */
export const figureReadsWhole = (figure) => figure.speaksOf === 'now' && figure.known === 'every' && !figure.judged;
/** What a report adds up is there without anybody typing. */
const reports = ({ ofOneRecord, answersText }) => !ofOneRecord && !answersText;
/** The sources a report can be over: every one that lists rows by itself. */
export const reportable = (sources) => [...sources.values()].filter(reports);
/** The sources a list can be over: what is known now. A day or a period is
 * asked by a report; a list asks for none, so its reader would have no answer. */
export const listable = (sources) => [...sources.values()].filter(({ ofOneRecord, speaksOf }) => !ofOneRecord && speaksOf === 'now');
/**
 * BOOKS-REPORT-1: the sources of ONE design for a form that names them all: the
 * engines' own out of its catalogue, and those a provider only names, each
 * worked out when it is chosen. It is handed on like the catalogue.
 */
export class EngineSourceIndex {
    #revision;
    #catalogue;
    #worked = new Map();
    #read;
    #names;
    constructor(revision, catalogue) {
        this.#revision = revision;
        this.#catalogue = catalogue;
    }
    #all() {
        return (this.#read ??= this.#catalogue()).sources;
    }
    /** Every source by name: the engines' own first, then the named ones. */
    get names() {
        return (this.#names ??= [
            ...reportable(this.#all()).map(({ sourceId, label, row }) => ({
                sourceId,
                label,
                row,
            })),
            ...[...providers.values()].flatMap((provider) => provider.names?.(this.#revision) ?? []),
        ]);
    }
    of(sourceId) {
        if (!this.ofCompany(sourceId)) {
            const own = this.#all().get(sourceId);
            if (own && reports(own))
                return own;
        }
        if (!this.#worked.has(sourceId))
            this.#worked.set(sourceId, this.#named(sourceId));
        return this.#worked.get(sourceId);
    }
    ofCompany(sourceId) {
        return [...providers.values()].some((one) => one.ofCompany?.(sourceId));
    }
    #named(sourceId) {
        for (const provider of providers.values()) {
            const one = provider.named?.(this.#revision, sourceId);
            // One that is not well formed is not there, as in the catalogue.
            if (one && sourceProblem(one) === null)
                return { ...one, provider: provider.provider };
        }
        return undefined;
    }
    /** What it offers, by name. */
    toJSON() {
        return { names: this.names };
    }
}
export const engineSourceIndex = (revision, catalogue = () => engineCatalogue(revision)) => new EngineSourceIndex(revision, catalogue);
