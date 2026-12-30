import { canonicalize, CONTEXT_OPERAND_IDS, MAXIMUM_LINKED_FILTERS, MAXIMUM_LINKED_VALUES, comparedFieldIds, engineReadsOf, MAXIMUM_VIEW_TOTALS, parseBoundCondition, VIEWER_OPERAND_IDS, } from '@north-star/canonical-model';
import { assertExactKeys, isRecord, malformed, SharedListContractError, } from './contract.js';
import { decodeSharedListCursor, parseNullableCursor, sharedListBindingDigest, } from './cursor.js';
import { parseSharedListFigures, sharedListFigureKinds, sharedListFigureRowFields, } from './figures.js';
import { parseSharedListSupply } from './supply.js';
// The closed-contract primitives and cursor identity moved to siblings; both
// stay part of this module's public surface so no caller import changes.
export { SharedListContractError } from './contract.js';
export { encodeSharedListCursor } from './cursor.js';
export { sharedListFigureKinds, } from './figures.js';
export { sharedListSupplyReads, } from './supply.js';
export const SHARED_LIST_QUERY_VERSION = 'northstar.shared-list-query/v1';
export const SHARED_LIST_RESULT_VERSION = 'northstar.shared-list-result/v1';
const canonicalIdPattern = /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/;
const canonicalRecordIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Whether what a list was asked is rows of an engine (`source-list.ts`) and
 * not records of a type. */
export const asksAnEngine = (list) => typeof list === 'object' &&
    list !== null &&
    list.source !== undefined;
/** Rows of one portion of a list the server reads whole for itself. A size, no
 * bound: the next portion has the rows after these. */
export const LIST_PORTION = 2_000;
export function parseSharedListArguments(argumentsValue, input) {
    if (!isRecord(argumentsValue) || !Object.hasOwn(argumentsValue, 'list')) {
        return null;
    }
    assertExactKeys(argumentsValue, ['includeArchived', 'list', ...input.declaredParameterIds], true);
    const includeArchived = optionalBoolean(argumentsValue.includeArchived, 'includeArchived');
    const list = argumentsValue.list;
    if (!isRecord(list)) {
        throw malformed('list must be an object');
    }
    // `parentScope` is the one optional member. It is lifted out so the rest of
    // the request keeps its exact closed-key contract: every required key must
    // still be present and any unknown key is still refused. Widening
    // `assertExactKeys` to tolerate absence would have relaxed the whole object.
    const { parentScope: parentScopeValue, fieldFilters: fieldFiltersValue, referenceScope: referenceScopeValue, recordIds: recordIdsValue, afterRecordId: afterRecordIdValue, relatedFilter: relatedFilterValue, referenceLabels: referenceLabelsValue, outputMode: outputModeValue, progress: progressValue, beforeFilters: beforeFiltersValue, viewerFilters: viewerFiltersValue, linkedFilters: linkedFiltersValue, conditions: conditionsValue, source: sourceValue, sourceDays: sourceDaysValue, engine: engineValue, totals: totalsValue, viewCounts: viewCountsValue, sumField, figures: figuresValue, searchChildren: searchChildrenValue, ...closedList } = list;
    assertExactKeys(closedList, [
        'cursor',
        'matchMode',
        'pageSize',
        'relationLabels',
        'schemaVersion',
        'search',
        'sort',
    ]);
    const parentScope = parseParentScope(parentScopeValue);
    const referenceScope = parseParentScope(referenceScopeValue);
    const recordIds = recordIdsValue === undefined
        ? undefined
        : parseRecordIds(recordIdsValue, input.portions ? LIST_PORTION : 100);
    const afterRecordId = afterRecordIdValue === undefined
        ? undefined
        : parseRecordIds([afterRecordIdValue], 1)[0];
    const fieldFilters = fieldFiltersValue === undefined
        ? undefined
        : parseExactFieldFilters(fieldFiltersValue);
    const relatedFilter = relatedFilterValue === undefined
        ? undefined
        : (() => {
            if (!isRecord(relatedFilterValue))
                throw malformed('related filter must be an object');
            assertExactKeys(relatedFilterValue, [
                'fieldFilters',
                'queryId',
                'relationId',
            ]);
            assertCanonicalId(relatedFilterValue.queryId, 'related filter queryId');
            assertCanonicalId(relatedFilterValue.relationId, 'related filter relationId');
            return Object.freeze({
                fieldFilters: parseExactFieldFilters(relatedFilterValue.fieldFilters),
                queryId: relatedFilterValue.queryId,
                relationId: relatedFilterValue.relationId,
            });
        })();
    if (parentScope && referenceScope)
        throw malformed('one exact relation scope is allowed');
    const progress = progressValue === undefined ? undefined : parseProgress(progressValue);
    const figures = figuresValue === undefined
        ? undefined
        : parseSharedListFigures(figuresValue);
    if (progress && figures)
        throw malformed('a list reads progress or figures, not both');
    const beforeFilters = beforeFiltersValue === undefined
        ? undefined
        : parseBeforeFilters(beforeFiltersValue);
    const viewerFilters = viewerFiltersValue === undefined
        ? undefined
        : parseViewerFilters(viewerFiltersValue);
    const linkedFilters = linkedFiltersValue === undefined
        ? undefined
        : parseLinkedFilters(linkedFiltersValue);
    const conditions = conditionsValue === undefined
        ? undefined
        : parseConditions(conditionsValue);
    if (sourceValue !== undefined)
        assertCanonicalId(sourceValue, 'list source');
    const source = sourceValue;
    if (sourceDaysValue !== undefined &&
        (source === undefined ||
            !Number.isSafeInteger(sourceDaysValue) ||
            Number(sourceDaysValue) < 1))
        throw malformed('a list over a source goes back a number of days');
    const sourceDays = sourceDaysValue;
    const engine = engineValue === undefined ? undefined : parseEngine(engineValue);
    if (engine && source !== undefined)
        throw malformed('a list over a source has no figures of records');
    const totals = totalsValue === undefined ? undefined : parseTotals(totalsValue);
    const searchChildren = searchChildrenValue === undefined
        ? undefined
        : parseSearchChildren(searchChildrenValue);
    if (list.schemaVersion !== SHARED_LIST_QUERY_VERSION) {
        throw malformed('list schemaVersion is not supported');
    }
    if (!Number.isSafeInteger(list.pageSize) ||
        Number(list.pageSize) < 1 ||
        Number(list.pageSize) > 10_000) {
        throw malformed('list pageSize must be an integer from 1 through 10000');
    }
    if (typeof list.search !== 'string' ||
        list.search.length > 240 ||
        list.search.includes('\u0000')) {
        throw malformed('list search must be at most 240 characters');
    }
    if (list.matchMode !== 'substring' &&
        list.matchMode !== 'prefix' &&
        list.matchMode !== 'exactly' &&
        list.matchMode !== 'begins' &&
        list.matchMode !== 'nearly') {
        throw malformed('list matchMode must be prefix, substring, exactly, begins or nearly');
    }
    const sort = parseSort(list.sort);
    const relationLabels = parseRelationLabels(list.relationLabels);
    const referenceLabels = referenceLabelsValue === undefined
        ? undefined
        : parseReferenceLabels(referenceLabelsValue, relationLabels);
    if (outputModeValue !== undefined && outputModeValue !== 'export')
        throw malformed('list outputMode must be export');
    const exporting = outputModeValue === 'export';
    if (exporting && input.exportMaximumResultCount === undefined)
        throw new SharedListContractError('LIST_EXPORT_UNSUPPORTED', 'this list query declares no export limit', input.queryId);
    const cursor = parseNullableCursor(list.cursor);
    const viewCounts = viewCountsValue === undefined
        ? undefined
        : parseViewCounts(viewCountsValue);
    // A viewer-bound field takes no literal anywhere in the one request: the
    // union of the main filters and every tab count is checked, not each alone.
    {
        const literal = new Set([
            ...(fieldFilters ?? []).map((filter) => filter.fieldId),
            ...(viewCounts ?? []).flatMap((view) => view.filters.map((filter) => filter.fieldId)),
        ]);
        const bound = [
            ...(viewerFilters ?? []),
            ...(viewCounts ?? []).flatMap((view) => view.viewerFilters ?? []),
        ];
        for (const filter of bound)
            if (literal.has(filter.fieldId))
                throw malformed('a viewer-bound field takes no supplied value');
    }
    // An engine works its rows out once for a page and its tabs, on every page; a
    // list of records counts its tabs apart from a later page.
    if (viewCounts && (exporting || (cursor !== null && source === undefined)))
        throw malformed('view counts are requested without export or a cursor');
    if (sumField !== undefined) {
        assertCanonicalId(sumField, 'list sum field');
        if (exporting ||
            cursor !== null ||
            progress ||
            figures ||
            parentScope ||
            referenceScope ||
            includeArchived)
            throw malformed('a list sum reads active top-level rows without an export or cursor');
    }
    if (exporting && cursor !== null)
        throw malformed('an export reads the whole set and takes no cursor');
    if (afterRecordId !== undefined &&
        (exporting ||
            cursor !== null ||
            recordIds ||
            viewCounts ||
            totals ||
            sumField !== undefined ||
            source !== undefined ||
            sort.length > 0))
        throw malformed('a list is read behind a record in the order of ids, without a cursor or a count');
    const requestedPageSize = Number(list.pageSize);
    const effectivePageSize = Math.min(requestedPageSize, exporting
        ? (input.exportMaximumResultCount ?? 0)
        : input.portions
            ? Math.max(LIST_PORTION, input.maximumResultCount)
            : input.maximumResultCount);
    const bindingDigest = sharedListBindingDigest(input.queryId, {
        includeArchived,
        matchMode: list.matchMode,
        parentScope,
        ...(referenceScope ? { referenceScope } : {}),
        ...(recordIds ? { recordIds } : {}),
        ...(afterRecordId ? { afterRecordId } : {}),
        ...(fieldFilters ? { fieldFilters } : {}),
        ...(relatedFilter ? { relatedFilter } : {}),
        ...(progress ? { progress } : {}),
        ...(figures ? { figures } : {}),
        ...(beforeFilters ? { beforeFilters } : {}),
        ...(viewerFilters ? { viewerFilters } : {}),
        ...(linkedFilters ? { linkedFilters } : {}),
        ...(conditions ? { conditions } : {}),
        ...(source === undefined ? {} : { source }),
        ...(sourceDays === undefined ? {} : { sourceDays }),
        ...(engine ? { engine } : {}),
        relationLabels,
        ...(referenceLabels ? { referenceLabels } : {}),
        search: list.search,
        ...(searchChildren ? { searchChildren } : {}),
        sort,
    });
    const { offset: pageOffset, asOf } = cursor
        ? decodeSharedListCursor(cursor, bindingDigest)
        : { offset: 0 };
    return Object.freeze({
        cursor,
        effectivePageSize,
        includeArchived,
        matchMode: list.matchMode,
        pageOffset,
        ...(asOf === undefined ? {} : { asOf }),
        parentScope,
        ...(referenceScope ? { referenceScope } : {}),
        ...(recordIds ? { recordIds } : {}),
        ...(afterRecordId ? { afterRecordId } : {}),
        ...(fieldFilters ? { fieldFilters } : {}),
        ...(relatedFilter ? { relatedFilter } : {}),
        ...(progress ? { progress } : {}),
        ...(figures ? { figures } : {}),
        ...(beforeFilters ? { beforeFilters } : {}),
        ...(viewerFilters ? { viewerFilters } : {}),
        ...(linkedFilters ? { linkedFilters } : {}),
        ...(conditions ? { conditions } : {}),
        ...(source === undefined ? {} : { source }),
        ...(sourceDays === undefined ? {} : { sourceDays }),
        ...(engine ? { engine } : {}),
        ...(totals ? { totals } : {}),
        ...(viewCounts ? { viewCounts } : {}),
        ...(typeof sumField === 'string' ? { sumField } : {}),
        relationLabels,
        ...(referenceLabels ? { referenceLabels } : {}),
        ...(exporting ? { outputMode: 'export' } : {}),
        requestedPageSize,
        schemaVersion: SHARED_LIST_QUERY_VERSION,
        search: list.search,
        ...(searchChildren ? { searchChildren } : {}),
        sort,
        truncatedByMaximum: requestedPageSize > effectivePageSize,
    });
}
export function authorizeSharedListFields(query, input) {
    // SMART-LIST-1: a figure that is kept from the person, one that is not there
    // and one that is known for shown rows only are refused in the same words,
    // whether rows, an order, a sum or the count of a tab would go by it.
    const everyFigure = new Set();
    const added = new Set();
    for (const { figure } of input.engine?.figures ?? []) {
        if (figure.known !== 'every')
            continue;
        everyFigure.add(figure.figureId);
        for (const { columnId } of figure.beside ?? [])
            everyFigure.add(columnId);
        if (['money', 'quantity', 'count'].includes(figure.value.kind))
            added.add(figure.figureId);
    }
    const goesBy = (valueId, of = everyFigure) => {
        if (!of.has(valueId))
            throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', 'a list goes by a figure its engine declares', valueId);
    };
    if (query.source === undefined) {
        for (const { conditions } of [query, ...(query.viewCounts ?? [])])
            if (conditions)
                engineReadsOf(conditions).forEach((id) => goesBy(id));
        (query.totals ?? []).forEach((id) => goesBy(id, added));
    }
    // LIST-FILTERS: "mine" through a LINK names a relation of the listed record
    // type, which no selection carries. Only the linked-record operand may name a
    // field the query does not select; the executor resolves it against the
    // pinned compiled relations (to-one, from this entity, to the account-link
    // entity) and refuses anything else, so the filter needs no read of the
    // linked list. A current-user filter still reads a selected field.
    const readsSelectedField = (filter) => filter.operand !== CONTEXT_OPERAND_IDS.currentRecord;
    const fieldOf = (filter) => filter.fieldId;
    const relationIds = new Set([
        ...query.relationLabels.map((relation) => relation.relationId),
        ...(query.referenceLabels ?? []).map((reference) => reference.referenceId),
    ]);
    for (const reference of query.referenceLabels ?? []) {
        if (!input.selectedFieldIds.has(reference.sourceFieldId)) {
            throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', 'a reference label reads a field the list query selects', reference.sourceFieldId);
        }
    }
    for (const sort of query.sort) {
        if (!input.selectedFieldIds.has(sort.fieldId) &&
            !relationIds.has(sort.fieldId) &&
            !everyFigure.has(sort.fieldId)) {
            throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', 'list sort field is not an authorized server projection', sort.fieldId);
        }
    }
    // A progress state and a before-today date compare stored values the query
    // selects; the figures come back under ids that shadow nothing it projects.
    const compared = [
        ...(query.progress?.openIn ? [query.progress.openIn.fieldId] : []),
        ...(query.progress?.supply?.shortIn
            ? [query.progress.supply.shortIn.fieldId]
            : []),
        ...(query.beforeFilters ?? []).map((filter) => filter.fieldId),
        ...(query.viewerFilters ?? []).filter(readsSelectedField).map(fieldOf),
        ...(query.viewCounts ?? []).flatMap((view) => [
            ...view.filters.map((filter) => filter.fieldId),
            ...(view.viewerFilters ?? []).filter(readsSelectedField).map(fieldOf),
        ]),
        // SMART-LIST-1: a field kept from the person is not selected, so nothing
        // is told by it, nor by the currency beside it.
        ...[query, ...(query.viewCounts ?? [])].flatMap(({ conditions }) => conditions ? comparedFieldIds(conditions) : []),
    ];
    for (const fieldId of compared) {
        if (!input.selectedFieldIds.has(fieldId)) {
            throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', 'a progress state, before filter or view count reads a field the list query selects', fieldId);
        }
    }
    for (const output of [
        ...Object.values(query.progress?.outputs ?? {}),
        ...Object.values(query.progress?.supply?.outputs ?? {}),
    ]) {
        if (input.selectedFieldIds.has(output) || relationIds.has(output)) {
            throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', 'a progress output would shadow a projected field or label', output);
        }
    }
    // A figure adds or compares the listed row's own exact decimals, which the
    // query selects; its id shadows nothing the query projects.
    if (query.figures) {
        for (const fieldId of sharedListFigureRowFields(query.figures))
            if (!input.selectedFieldIds.has(fieldId))
                throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', 'a figure adds or compares a field the list query selects', fieldId);
        for (const figureId of sharedListFigureKinds(query.figures).keys())
            if (input.selectedFieldIds.has(figureId) || relationIds.has(figureId))
                throw new SharedListContractError('LIST_FIELD_NOT_AUTHORIZED', 'a figure would shadow a projected field or label', figureId);
    }
}
/**
 * The executor must report the progress and before filters it applied, and
 * they must be the ones asked for: a figure missing from a row reads as an
 * unstated value, but a count taken without the open or before filter would be
 * a wrong number presented as exact. Checked by the gateway on every answer.
 */
export function requireSharedListEcho(query, listCoverage) {
    const same = (left, right) => left === undefined || right === undefined
        ? left === right
        : canonicalize(left) === canonicalize(right);
    if (query.source !== listCoverage.source ||
        !same(query.engine, listCoverage.engine) ||
        query.sumField !== listCoverage.sum?.fieldId ||
        !same(query.totals, listCoverage.totals?.map(({ fieldId }) => fieldId)) ||
        (listCoverage.sum &&
            !/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/u.test(listCoverage.sum.value)))
        throw new SharedListContractError('LIST_RESULT_MALFORMED', 'the list result did not read the requested rows or exact sums');
    if (!same(query.viewCounts, listCoverage.viewCounts?.map(({ viewId, filters, viewerFilters, linkedFilters, conditions }) => ({
        viewId,
        filters,
        ...(viewerFilters ? { viewerFilters } : {}),
        ...(linkedFilters ? { linkedFilters } : {}),
        ...(conditions ? { conditions } : {}),
        ...(conditions ? { conditions } : {}),
    })))) {
        throw new SharedListContractError('LIST_RESULT_MALFORMED', 'the list result did not apply the requested view counts');
    }
    if (!same(query.progress, listCoverage.progress) ||
        !same(query.beforeFilters, listCoverage.beforeFilters) ||
        !same(query.viewerFilters, listCoverage.viewerFilters) ||
        !same(query.linkedFilters, listCoverage.linkedFilters) ||
        !same(query.conditions, listCoverage.conditions) ||
        !same(query.figures, listCoverage.figures) ||
        !same(query.searchChildren, listCoverage.searchChildren)) {
        throw new SharedListContractError('LIST_RESULT_MALFORMED', 'the list result did not apply the requested progress, figures, before filters, viewer filters or searched children');
    }
}
export function requireSharedListResult(result) {
    if (!result.listCoverage) {
        throw new SharedListContractError('LIST_RESULT_MALFORMED', 'semantic query did not return shared list coverage');
    }
    assertSharedListResult(result.listCoverage, result.records.length);
    return Object.freeze({
        listCoverage: result.listCoverage,
        records: result.records,
    });
}
export function assertSharedListResult(listCoverage, recordCount) {
    if (listCoverage.schemaVersion !== SHARED_LIST_RESULT_VERSION ||
        !Number.isSafeInteger(listCoverage.returnedCount) ||
        listCoverage.returnedCount !== recordCount ||
        !Number.isSafeInteger(listCoverage.totalCount) ||
        listCoverage.totalCount < listCoverage.returnedCount ||
        listCoverage.viewCounts?.some((view) => !Number.isSafeInteger(view.totalCount) || view.totalCount < 0) === true ||
        !Number.isSafeInteger(listCoverage.pageOffset) ||
        listCoverage.pageOffset < 0 ||
        !Number.isSafeInteger(listCoverage.projectedSearchValueCount) ||
        listCoverage.projectedSearchValueCount < 0 ||
        listCoverage.hasMore !==
            listCoverage.pageOffset + listCoverage.returnedCount <
                listCoverage.totalCount ||
        (listCoverage.hasMore && listCoverage.nextCursor === null) ||
        (!listCoverage.hasMore && listCoverage.nextCursor !== null)) {
        throw new SharedListContractError('LIST_RESULT_MALFORMED', 'shared list result coverage is internally inconsistent');
    }
}
function parseSort(value) {
    if (!Array.isArray(value) || value.length > 3) {
        throw malformed('list sort must contain at most three entries');
    }
    const fieldIds = new Set();
    const result = value.map((entry) => {
        if (!isRecord(entry))
            throw malformed('list sort entry must be an object');
        assertExactKeys(entry, ['direction', 'fieldId']);
        assertCanonicalId(entry.fieldId, 'list sort fieldId');
        if (entry.direction !== 'ascending' && entry.direction !== 'descending') {
            throw malformed('list sort direction is not supported');
        }
        if (fieldIds.has(entry.fieldId)) {
            throw malformed('list sort fieldIds must be unique');
        }
        fieldIds.add(entry.fieldId);
        return Object.freeze({
            direction: entry.direction,
            fieldId: entry.fieldId,
        });
    });
    return Object.freeze(result);
}
function parseExactFieldFilters(value) {
    if (!Array.isArray(value) || value.length === 0 || value.length > 4)
        throw malformed('one to four exact field filters required');
    return Object.freeze(value.map((entry) => {
        if (!isRecord(entry))
            throw malformed('field filter must be an object');
        assertExactKeys(entry, ['fieldId', 'value']);
        if (typeof entry.fieldId !== 'string' ||
            !canonicalIdPattern.test(entry.fieldId) ||
            typeof entry.value !== 'string' ||
            entry.value.length > 240)
            throw malformed('invalid exact field filter');
        // The reserved operands are bound by the server; one is never a value.
        if (VIEWER_OPERAND_IDS.includes(entry.value))
            throw malformed('a viewer operand is requested as a viewer filter');
        return Object.freeze({ fieldId: entry.fieldId, value: entry.value });
    }));
}
function parseViewCounts(value) {
    if (!Array.isArray(value) || value.length < 1 || value.length > 8)
        throw malformed('list view counts contain one to eight views');
    const ids = new Set();
    return Object.freeze(value.map((entry) => {
        if (!isRecord(entry))
            throw malformed('a view count is an object');
        const { viewerFilters: viewerValue, linkedFilters: linkedValue, conditions: comparedValue, ...closed } = entry;
        assertExactKeys(closed, ['viewId', 'filters']);
        assertCanonicalId(entry.viewId, 'view count id');
        if (ids.has(entry.viewId))
            throw malformed('view count ids must be distinct');
        ids.add(entry.viewId);
        const filters = Array.isArray(entry.filters) && entry.filters.length === 0
            ? Object.freeze([])
            : parseExactFieldFilters(entry.filters);
        return Object.freeze({
            viewId: entry.viewId,
            filters,
            ...(viewerValue === undefined
                ? {}
                : { viewerFilters: parseViewerFilters(viewerValue) }),
            ...(linkedValue === undefined
                ? {}
                : { linkedFilters: parseLinkedFilters(linkedValue) }),
            ...(comparedValue === undefined
                ? {}
                : { conditions: parseConditions(comparedValue) }),
        });
    }));
}
/** At most this many figures stand beside the records of one request. */
export const MAXIMUM_ENGINE_FIGURES = 8;
function parseEngine(value) {
    if (!Array.isArray(value) ||
        value.length < 1 ||
        value.length > MAXIMUM_ENGINE_FIGURES ||
        new Set(value).size !== value.length)
        throw malformed('one to eight distinct figures stand beside records');
    return Object.freeze(value.map((figureId) => {
        assertCanonicalId(figureId, 'list figure');
        return figureId;
    }));
}
function parseTotals(value) {
    if (!Array.isArray(value) ||
        value.length < 1 ||
        value.length > MAXIMUM_VIEW_TOTALS ||
        new Set(value).size !== value.length)
        throw malformed('one to four distinct columns are added up');
    return Object.freeze(value.map((fieldId) => {
        assertCanonicalId(fieldId, 'list total');
        return fieldId;
    }));
}
function parseConditions(value) {
    const parsed = parseBoundCondition(value);
    if (parsed === null)
        throw malformed('a condition in the one language of conditions required');
    return Object.freeze(parsed);
}
function parseLinkedFilters(value) {
    if (!Array.isArray(value) ||
        value.length < 1 ||
        value.length > MAXIMUM_LINKED_FILTERS)
        throw malformed('one or two conditions on a linked record required');
    return Object.freeze(value.map((entry) => {
        if (!isRecord(entry))
            throw malformed('a condition on a linked record is an object');
        const { except, ...closed } = entry;
        assertExactKeys(closed, ['fieldId', 'queryId', 'relationId', 'values']);
        assertCanonicalId(entry.fieldId, 'linked filter fieldId');
        assertCanonicalId(entry.queryId, 'linked filter queryId');
        assertCanonicalId(entry.relationId, 'linked filter relationId');
        const { values } = entry;
        if (!Array.isArray(values) ||
            values.length < 1 ||
            values.length > MAXIMUM_LINKED_VALUES ||
            new Set(values).size !== values.length ||
            values.some((v) => typeof v !== 'string' || !canonicalIdPattern.test(v)))
            throw malformed('a condition on a linked record names its values');
        if (except !== undefined && except !== true)
            throw malformed('linked filter except is true when present');
        return Object.freeze({
            fieldId: entry.fieldId,
            queryId: entry.queryId,
            relationId: entry.relationId,
            values: Object.freeze([...values]),
            ...(except === true ? { except: true } : {}),
        });
    }));
}
function parseProgressSource(value, name) {
    if (!isRecord(value))
        throw malformed(`list progress ${name} must be an object`);
    assertExactKeys(value, ['fieldId', 'queryId', 'relationId']);
    assertCanonicalId(value.fieldId, `list progress ${name} fieldId`);
    assertCanonicalId(value.queryId, `list progress ${name} queryId`);
    assertCanonicalId(value.relationId, `list progress ${name} relationId`);
    return Object.freeze({
        fieldId: value.fieldId,
        queryId: value.queryId,
        relationId: value.relationId,
    });
}
function parseProgress(value) {
    if (!isRecord(value))
        throw malformed('list progress must be an object');
    const { openIn, openOnly, supply: supplyValue, ...closed } = value;
    assertExactKeys(closed, ['done', 'lines', 'outputs']);
    const outputs = closed.outputs;
    if (!isRecord(outputs))
        throw malformed('list progress outputs must be an object');
    assertExactKeys(outputs, ['done', 'open', 'ordered']);
    assertCanonicalId(outputs.done, 'list progress done output');
    assertCanonicalId(outputs.open, 'list progress open output');
    assertCanonicalId(outputs.ordered, 'list progress ordered output');
    if (new Set([outputs.done, outputs.open, outputs.ordered]).size !== 3)
        throw malformed('list progress outputs must be three distinct ids');
    const supply = supplyValue === undefined ? undefined : parseSharedListSupply(supplyValue);
    if (supply &&
        [supply.outputs.covered, supply.outputs.short].some((output) => [outputs.done, outputs.open, outputs.ordered].includes(output)))
        throw malformed('list supply outputs are not progress outputs');
    if (openOnly !== undefined && openOnly !== true)
        throw malformed('list progress openOnly is true when present');
    const states = openIn === undefined
        ? undefined
        : (() => {
            if (!isRecord(openIn))
                throw malformed('list progress openIn must be an object');
            assertExactKeys(openIn, ['fieldId', 'values']);
            assertCanonicalId(openIn.fieldId, 'list progress openIn fieldId');
            const values = openIn.values;
            if (!Array.isArray(values) ||
                values.length === 0 ||
                values.length > 8 ||
                values.some((entry) => typeof entry !== 'string' ||
                    entry.length === 0 ||
                    entry.length > 240) ||
                new Set(values).size !== values.length)
                throw malformed('list progress openIn holds one to eight values');
            return Object.freeze({
                fieldId: openIn.fieldId,
                values: Object.freeze([...values]),
            });
        })();
    return Object.freeze({
        done: parseProgressSource(closed.done, 'done'),
        lines: parseProgressSource(closed.lines, 'lines'),
        ...(states ? { openIn: states } : {}),
        ...(openOnly === true ? { openOnly: true } : {}),
        outputs: Object.freeze({
            done: outputs.done,
            open: outputs.open,
            ordered: outputs.ordered,
        }),
        ...(supply ? { supply } : {}),
    });
}
/** One or two children, each through its own relation. */
function parseSearchChildren(value) {
    if (!Array.isArray(value) || value.length === 0 || value.length > 2)
        throw malformed('one or two searched children required');
    const relationIds = new Set();
    return Object.freeze(value.map((entry) => {
        if (!isRecord(entry))
            throw malformed('searched child must be an object');
        assertExactKeys(entry, ['fieldId', 'queryId', 'relationId']);
        assertCanonicalId(entry.fieldId, 'searched child fieldId');
        assertCanonicalId(entry.queryId, 'searched child queryId');
        assertCanonicalId(entry.relationId, 'searched child relationId');
        if (relationIds.has(entry.relationId))
            throw malformed('searched child relationIds must be unique');
        relationIds.add(entry.relationId);
        return Object.freeze({
            fieldId: entry.fieldId,
            queryId: entry.queryId,
            relationId: entry.relationId,
        });
    }));
}
/**
 * A viewer filter names its field and a reserved operand and nothing else: a
 * `value` key is refused as an unknown member, so a caller cannot name the
 * person. One field is bound once, and never also compared with a literal.
 */
function parseViewerFilters(value) {
    if (!Array.isArray(value) || value.length === 0 || value.length > 2)
        throw malformed('one or two viewer filters required');
    const fieldIds = new Set();
    return Object.freeze(value.map((entry) => {
        if (!isRecord(entry))
            throw malformed('viewer filter must be an object');
        assertExactKeys(entry, ['fieldId', 'operand']);
        assertCanonicalId(entry.fieldId, 'viewer filter fieldId');
        if (typeof entry.operand !== 'string' ||
            !VIEWER_OPERAND_IDS.includes(entry.operand))
            throw malformed('viewer filter operand is not a viewer operand');
        if (fieldIds.has(entry.fieldId))
            throw malformed('a viewer filter names a field once');
        fieldIds.add(entry.fieldId);
        return Object.freeze({
            fieldId: entry.fieldId,
            operand: entry.operand,
        });
    }));
}
/** Only a canonical UTC instant, so the digest and the SQL see one spelling. */
function parseBeforeFilters(value) {
    if (!Array.isArray(value) || value.length === 0 || value.length > 4)
        throw malformed('one to four before filters required');
    const fieldIds = new Set();
    return Object.freeze(value.map((entry) => {
        if (!isRecord(entry))
            throw malformed('before filter must be an object');
        assertExactKeys(entry, ['before', 'fieldId']);
        assertCanonicalId(entry.fieldId, 'before filter fieldId');
        const before = entry.before;
        if (typeof before !== 'string' ||
            !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(before) ||
            !Number.isFinite(Date.parse(before)) ||
            new Date(before).toISOString() !== before)
            throw malformed('before filter must be a canonical UTC instant');
        if (fieldIds.has(entry.fieldId))
            throw malformed('before filter fieldIds must be unique');
        fieldIds.add(entry.fieldId);
        return Object.freeze({ before, fieldId: entry.fieldId });
    }));
}
function parseRelationLabels(value) {
    if (!Array.isArray(value) || value.length > 8) {
        throw malformed('list relationLabels must contain at most eight entries');
    }
    const relationIds = new Set();
    return Object.freeze(value.map((entry) => {
        if (!isRecord(entry)) {
            throw malformed('list relation label entry must be an object');
        }
        assertExactKeys(entry, ['fieldId', 'queryId', 'relationId']);
        assertCanonicalId(entry.fieldId, 'list relation label fieldId');
        assertCanonicalId(entry.queryId, 'list relation label queryId');
        assertCanonicalId(entry.relationId, 'list relation label relationId');
        if (relationIds.has(entry.relationId)) {
            throw malformed('list relation label relationIds must be unique');
        }
        relationIds.add(entry.relationId);
        return Object.freeze({
            fieldId: entry.fieldId,
            queryId: entry.queryId,
            relationId: entry.relationId,
        });
    }));
}
function parseReferenceLabels(value, relationLabels) {
    if (!Array.isArray(value) || value.length > 8) {
        throw malformed('list referenceLabels must contain at most eight entries');
    }
    const ids = new Set(relationLabels.map((relation) => relation.relationId));
    return Object.freeze(value.map((entry) => {
        if (!isRecord(entry)) {
            throw malformed('list reference label entry must be an object');
        }
        assertExactKeys(entry, [
            'fieldId',
            'queryId',
            'referenceId',
            'sourceFieldId',
        ]);
        assertCanonicalId(entry.fieldId, 'list reference label fieldId');
        assertCanonicalId(entry.queryId, 'list reference label queryId');
        assertCanonicalId(entry.referenceId, 'list reference label referenceId');
        assertCanonicalId(entry.sourceFieldId, 'list reference label sourceFieldId');
        if (ids.has(entry.referenceId)) {
            throw malformed('list label ids must be unique');
        }
        ids.add(entry.referenceId);
        return Object.freeze({
            fieldId: entry.fieldId,
            queryId: entry.queryId,
            referenceId: entry.referenceId,
            sourceFieldId: entry.sourceFieldId,
        });
    }));
}
function optionalBoolean(value, name) {
    if (value === undefined)
        return false;
    if (typeof value !== 'boolean')
        throw malformed(`${name} must be boolean`);
    return value;
}
function assertCanonicalId(value, name) {
    if (typeof value !== 'string' ||
        value.length < 5 ||
        value.length > 180 ||
        !canonicalIdPattern.test(value)) {
        throw malformed(`${name} must be a canonical ID`);
    }
}
function parseRecordIds(value, most) {
    if (!Array.isArray(value) ||
        value.length < 1 ||
        value.length > most ||
        value.some((id) => typeof id !== 'string' || !canonicalRecordIdPattern.test(id)) ||
        new Set(value).size !== value.length)
        throw malformed(`list recordIds are one to ${most === 100 ? 'a hundred' : String(most)} distinct record ids`);
    return Object.freeze([...value]);
}
function parseParentScope(value) {
    if (value === undefined || value === null)
        return null;
    if (!isRecord(value)) {
        throw malformed('list parentScope must be an object');
    }
    assertExactKeys(value, ['recordId', 'relationId']);
    const { recordId, relationId } = value;
    if (typeof relationId !== 'string' || !canonicalIdPattern.test(relationId)) {
        throw malformed('list parentScope relationId must be a canonical id');
    }
    if (typeof recordId !== 'string' ||
        !canonicalRecordIdPattern.test(recordId)) {
        throw malformed('list parentScope recordId must be a canonical uuid');
    }
    return Object.freeze({ recordId, relationId });
}
