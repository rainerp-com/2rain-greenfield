/**
 * PAPERS-LINKED-1: reads the two layout blocks that show what stands on linked
 * records (`linked-paper.ts`), with the rights of the person who makes the
 * paper. What that person may not see is left out whole and named; a part of a
 * table or of a sum is never printed as if it were all of it. The records
 * behind every printed table and figure are kept with the paper.
 */
import { inspectValidation, } from '../../canonical-model/src/formula-validation.js';
import { isLinkedPlace, isOwnPlace, } from '../../canonical-model/src/linked-names.js';
import { LINKED_PAPER_MAX_RECORDS, LINKED_PAPER_MAX_ROWS, fieldCurrency, leftOutKey, paperPathKey, paperPathsOf, stagesOf, workedCurrency, workedScale, } from '../../canonical-model/src/linked-paper.js';
import { DocumentRequestError, } from '../../runtime/src/document-gateway.js';
import { SHARED_LIST_QUERY_VERSION, } from '../../runtime/src/list-behavior/index.js';
import { registeredQueryFromPinnedView, SEMANTIC_QUERY_REQUEST_VERSION, SemanticQueryPolicyDeniedError, } from '../../runtime/src/semantic-query-gateway.js';
import { hasAddress } from './address-storage.js';
import { addressColumnId, addressComponents, } from '../../canonical-model/src/address.js';
import { dateTimeCheck } from './date-time-storage.js';
import { DATE_TIME_COMPONENTS, dateTimeComponentId, } from '../../canonical-model/src/date-time-field.js';
import { documentQueryDigest, documentSourceField, documentSourceQuery, formatField, isDocumentSqlCancellation, safeDocumentPdfText, unavailableBinding, } from './document-template-sources.js';
/** Said before the paper is made, and on its preview. */
export const leftOutSentence = (parts) => `This paper leaves out what you may not see: ${parts.map(({ name }) => name).join(', ')}.`;
const EMPTY = '-';
/** An amount as a page shows it: no long tail of zeros. */
function shortDecimal(text) {
    const [whole = '', fraction = ''] = text.split('.');
    if (fraction.length <= 2)
        return text;
    const kept = fraction.replace(/0+$/u, '');
    return kept ? `${whole}.${kept}` : whole;
}
/** The exact sum of the stored amounts, empty ones apart. */
export function exactSum(values, scale) {
    const amounts = values
        .filter((value) => value !== null)
        .map((value) => {
        const match = /^(-?)(\d{1,38})(?:\.(\d{1,20}))?$/u.exec(typeof value === 'number' && Number.isSafeInteger(value)
            ? String(value)
            : typeof value === 'string'
                ? value
                : '');
        if (!match)
            throw unavailableBinding();
        return match;
    });
    const places = Math.max(scale, ...amounts.map(([, , , fraction]) => fraction?.length ?? 0));
    const total = amounts.reduce((sum, [, sign, whole, fraction = '']) => sum + BigInt(`${sign}${whole}${fraction.padEnd(places, '0')}`), 0n);
    const digits = String(total < 0n ? -total : total).padStart(places + 1, '0');
    return ((total < 0n ? '-' : '') +
        (places ? `${digits.slice(0, -places)}.${digits.slice(-places)}` : digits));
}
const tooMany = (label, count, most) => new DocumentRequestError(422, `“${label}” takes in ${String(count)} records and a paper shows or adds up at most ${String(most)}, so this paper was not made.`);
/** In a row's `was`: the record it stands under. */
export const PAPER_PARENT = '@parent';
/** The stored columns that hold a field: one, or the parts of a value. */
function columnsOf(entity, fieldId) {
    const own = entity.columns.some(({ canonicalFieldId }) => canonicalFieldId === fieldId)
        ? [fieldId]
        : [];
    if (hasAddress(entity, fieldId))
        return [
            ...own,
            ...addressComponents.map((part) => addressColumnId(fieldId, part)),
        ];
    if (!dateTimeCheck(entity, fieldId))
        return own;
    const parts = new Set(DATE_TIME_COMPONENTS.map((part) => dateTimeComponentId(fieldId, part)));
    return [
        ...own,
        ...entity.columns
            .map(({ canonicalFieldId }) => canonicalFieldId)
            .filter((id) => parts.has(id)),
    ];
}
/** Whether a total's filter counts this record, as if it were in `stage`. */
function filterHolds(filter, row, stages, stage) {
    const outcome = inspectValidation(filter.predicate, (operand) => {
        if (operand.kind !== 'field')
            return {
                status: 'refused',
                reason: 'validation-comparison-failed',
            };
        const type = filter.fields[operand.fieldId];
        const value = stage !== null && operand.fieldId === stages?.fieldId
            ? stage
            : row.values[operand.fieldId];
        if (value === null || value === undefined)
            return type?.kind === 'boolean'
                ? { status: 'absent', of: 'boolean' }
                : { status: 'absent' };
        return {
            status: 'present',
            scalar: type?.kind === 'boolean'
                ? { kind: 'boolean', value: value === true }
                : {
                    kind: type?.kind ?? 'text',
                    value: String(value),
                    ...(type?.kind === 'decimal' && {
                        scale: type.scale,
                        currency: type.currency,
                        unit: type.unit,
                    }),
                },
        };
    });
    return outcome.status === 'evaluated' ? outcome.value === 'true' : null;
}
/** The stages a total never counts, when its filter asks for nothing else. */
function uncounted(filter, stages) {
    if (!filter ||
        !stages ||
        Object.keys(filter.fields).some((id) => id !== stages.fieldId))
        return null;
    const stateIds = stages.states
        .map(({ stateId }) => stateId)
        .filter((stateId) => filterHolds(filter, { values: {} }, stages, stateId) === false);
    return stateIds.length ? { fieldId: stages.fieldId, stateIds } : null;
}
/** Which stages count a record of a total's list just as it is counted now. */
function countedAs(total, row, stages) {
    const { filter } = total;
    if (!filter)
        return { counted: true, stateIds: [] };
    const readsStage = stages !== null && Object.hasOwn(filter.fields, stages.fieldId);
    const holds = (stage) => filterHolds(filter, row, stages, stage);
    const now = holds(null);
    if (now === null)
        return null;
    return {
        counted: now,
        stateIds: readsStage
            ? stages.states
                .map(({ stateId }) => stateId)
                .filter((stateId) => holds(stateId) === now)
            : [],
    };
}
export function linkedPaperReader({ view, target, template, context, gateway, signal, definition, used, withLotDays, names, }) {
    const paper = template.format.currency;
    const leftOut = [];
    const printed = [];
    const companies = target.companyId ? [target.companyId] : [];
    const fieldsById = new Map(definition.fields.map((field) => [String(field.fieldId), field]));
    const header = registeredQueryFromPinnedView(view, template.headerQueryId);
    if (!header)
        throw unavailableBinding();
    let headerRow;
    /** The person sees some of these records only, or none. */
    const partial = (queryId) => gateway.previewOwnRecordsOnly(view, queryId, companies);
    /** An amount in another currency than the paper is never printed bare. */
    const inPaperCurrency = (label, currency, chain, value) => {
        if (currency === undefined)
            throw unavailableBinding();
        if (currency === null || value === null)
            return;
        const said = currency.kind === 'fixed'
            ? currency.code
            : chain[currency.up]?.values[currency.fieldId];
        if (said === undefined)
            throw unavailableBinding();
        if (said !== paper)
            throw new DocumentRequestError(422, `“${label}” holds an amount ${typeof said === 'string' ? `in ${said}` : 'without a currency'} and this paper is in ${paper}, so it was not made.`);
    };
    /** Lists already read, by link: a table and a figure may share one. */
    const known = new Map();
    /** Every live record of one link; null when the person may not read them. */
    const read = async (queryId, relationId, recordId, order, most, label) => {
        const key = [queryId, relationId, recordId].join(' ');
        const before = order ? undefined : known.get(key);
        if (before) {
            if (before.length > most)
                throw tooMany(label, before.length, most);
            return before;
        }
        const relation = context.storage.relations.find((one) => one.relationId === relationId);
        const query = registeredQueryFromPinnedView(view, queryId);
        if (!relation || !query)
            throw unavailableBinding();
        const scope = query.legalEntityScope;
        const rows = [];
        let cursor = null;
        do {
            signal.throwIfAborted();
            const result = await gateway
                .invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId,
                arguments: {
                    list: {
                        schemaVersion: SHARED_LIST_QUERY_VERSION,
                        cursor,
                        pageSize: 100,
                        search: '',
                        matchMode: 'prefix',
                        sort: order
                            ? [{ fieldId: order.fieldId, direction: order.direction }]
                            : [],
                        relationLabels: [],
                        [relation.ownership === 'reference'
                            ? 'referenceScope'
                            : 'parentScope']: { relationId, recordId },
                    },
                    ...(scope && target.companyId
                        ? {
                            [scope.operand.parameterId]: scope.cardinality === 'exactlyOne'
                                ? target.companyId
                                : [target.companyId],
                        }
                        : {}),
                },
            })
                .catch((error) => {
                signal.throwIfAborted();
                if (error instanceof SemanticQueryPolicyDeniedError)
                    return null;
                if (isDocumentSqlCancellation(error))
                    throw new DocumentRequestError(408, 'The file response expired.');
                throw unavailableBinding();
            });
            if (!result)
                return null;
            const coverage = result.listCoverage;
            if (result.outcome !== 'exact' ||
                !coverage ||
                result.records.some((row) => row.archived || row.entityId !== query.sourceEntityId))
                throw unavailableBinding();
            if (coverage.totalCount > most)
                throw tooMany(label, coverage.totalCount, most);
            rows.push(...result.records);
            cursor = coverage.hasMore ? coverage.nextCursor : null;
            if (coverage.hasMore && !cursor)
                throw unavailableBinding();
            if (!cursor && rows.length !== coverage.totalCount)
                throw unavailableBinding();
        } while (cursor);
        known.set(key, rows);
        return rows;
    };
    const keep = (queryId, path, fieldIds, leaveOut, compared, rows) => {
        const { query, entity } = documentSourceQuery(view, context, {
            queryId,
            companyId: target.companyId,
            parentRelationId: path[0],
            path,
        }, template.entityId);
        const fields = [...new Set(fieldIds)].map((fieldId) => documentSourceField(context, query, entity, fieldId));
        const columns = (ids) => [...new Set(ids.flatMap((id) => columnsOf(entity, id)))].sort();
        used.push({
            queryId,
            parentRelationId: path[0],
            path,
            ...(leaveOut.some((one) => one !== null) && { leaveOut }),
            compare: columns([
                ...compared,
                ...rows.flatMap(({ stages }) => (stages ? [stages.fieldId] : [])),
            ]),
            companyId: target.companyId,
            entityId: entity.entityId,
            queryDigest: documentQueryDigest(query),
            fields,
            rows: rows.map(({ row, only, stages }) => ({
                recordId: row.recordId,
                revision: row.revision,
                // The values follow when the records are locked, from the same store
                // that is asked again before a customer signs.
                was: Object.fromEntries([
                    ...columns(only ?? compared),
                    // Under which record it stands, when it stands under one.
                    ...(path.length > 1 ? [PAPER_PARENT] : []),
                ].map((column) => [column, null])),
                ...(stages && { stages }),
            })),
        });
        return new Map(fields.map((field) => [field.fieldId, field]));
    };
    const cell = (row, field, 
    /** An amount of money says its currency on a paper for others. */
    money = false) => {
        const value = row.values[field.fieldId];
        if (value === undefined)
            throw unavailableBinding();
        if (value === null)
            return EMPTY;
        const type = fieldsById.get(field.fieldId)?.fieldType;
        if (type?.kind === 'enumFieldType')
            return safeDocumentPdfText(type.options.find(({ optionId }) => optionId === value)?.label ??
                String(value));
        const text = typeof value === 'string' &&
            /^-?\d+\.\d{3,}$/u.test(value) &&
            field.fieldKind !== 'textFieldType'
            ? shortDecimal(value)
            : value;
        return safeDocumentPdfText(formatField({ values: { [field.fieldId]: text } }, money
            ? { ...field, fieldKind: 'moneyFieldType', currencyCode: paper }
            : field, template));
    };
    /** What of these rows the person sees: the columns, or null for none. */
    const visible = async (rows, links) => {
        if (await partial(rows.queryId))
            return null;
        const hidden = await gateway.previewWithheldFields(view, rows.queryId, companies);
        const query = registeredQueryFromPinnedView(view, rows.queryId);
        const stages = query && stagesOf(definition, query.sourceEntityId);
        const own = rows.columns.filter(isOwnPlace);
        const currencies = own.map(({ fieldId }) => fieldCurrency(definition, fieldId, links));
        const needed = [
            // An order nobody sees the reason of would tell something of it.
            ...(rows.order ? [rows.order.fieldId] : []),
            ...(stages ? [stages.fieldId] : []),
            ...currencies.flatMap((one) => one?.kind === 'stored' && one.up === 0 ? [one.fieldId] : []),
        ];
        if (needed.some((fieldId) => hidden.has(fieldId)))
            return null;
        const columns = own.filter(({ fieldId }) => !hidden.has(fieldId));
        return columns.length
            ? {
                columns: columns.map((column) => ({
                    ...column,
                    currency: fieldCurrency(definition, column.fieldId, links),
                })),
                /** As the design has them, with those of further records. */
                inOrder: rows.columns.filter((column) => isLinkedPlace(column) || !hidden.has(column.fieldId)),
                without: own.filter(({ fieldId }) => hidden.has(fieldId)),
                stages: stages ?? null,
            }
            : null;
    };
    /** The stages this table leaves out, as its design names them. */
    const leaves = (rows, { stages }) => rows.leaveOut && stages
        ? { fieldId: stages.fieldId, stateIds: rows.leaveOut }
        : null;
    const stays = (out) => (row) => out === null || !out.stateIds.includes(String(row.values[out.fieldId]));
    /** The stage stands beside each record when none of them is left out. */
    const stageShown = (out, { stages }) => out === null ? stages : null;
    const stageName = (stages, row) => {
        const value = row.values[stages.fieldId];
        if (value === undefined)
            throw unavailableBinding();
        return safeDocumentPdfText(stages.states.find(({ stateId }) => stateId === value)?.label ?? EMPTY);
    };
    const stageHeading = template.format.locale === 'fr-CA' ? 'Étape' : 'Stage';
    /** One printed row; every amount in it is in the paper's currency. */
    const cells = (seen, shown, fields, chain, row, said) => [
        ...seen.inOrder.map((column) => {
            if (isLinkedPlace(column))
                return said(row.recordId, column);
            const { fieldId, label } = column;
            const { currency } = seen.columns.find((one) => one.fieldId === fieldId);
            inPaperCurrency(label, currency, chain, row.values[fieldId]);
            return cell(row, fields.get(fieldId), currency !== null);
        }),
        ...(shown ? [stageName(shown, row)] : []),
    ];
    const headings = (seen, shown) => [
        ...seen.inOrder.map(({ label }) => safeDocumentPdfText(label)),
        ...(shown ? [stageHeading] : []),
    ];
    /** What a customer reads of a row, its stage too: each may be refused. */
    const printedOf = (seen, shown) => [
        ...seen.columns.map(({ fieldId }) => fieldId),
        ...(shown ? [shown.fieldId] : []),
    ];
    const comparedOf = (seen, shown) => [
        ...seen.columns.flatMap(({ fieldId, currency }) => [
            fieldId,
            ...(currency?.kind === 'stored' && currency.up === 0
                ? [currency.fieldId]
                : []),
        ]),
        ...(shown ? [shown.fieldId] : []),
    ];
    const dated = (queryId, seen, rows) => withLotDays(rows, registeredQueryFromPinnedView(view, queryId).sourceEntityId, seen.columns.map(({ fieldId }) => fieldId));
    /** The columns of further records, beside rows already read. */
    const beside = (index, part, where, { queryId, columns }, rows) => {
        const linked = columns.filter(isLinkedPlace);
        if (linked.length && !names)
            throw unavailableBinding();
        return names
            ? names.table(index, part, where, queryId, rows.map(({ recordId }) => recordId), linked)
            : Promise.resolve(() => EMPTY);
    };
    const linkedTable = async (block, index) => {
        const name = `“${block.label}”`;
        const whole = () => {
            leftOut.push({ key: leftOutKey(index), name });
            return [];
        };
        const seen = await visible(block, [block.relationId]);
        if (!seen)
            return whole();
        const all = await read(block.queryId, block.relationId, target.recordId, block.order, LINKED_PAPER_MAX_RECORDS, block.label);
        if (!all)
            return whole();
        const out = leaves(block, seen);
        const shown = stageShown(out, seen);
        const rows = await dated(block.queryId, seen, all.filter(stays(out)));
        // A line may say its currency through the record it stands under.
        const lineCurrencies = (block.lines?.columns ?? []).flatMap(({ fieldId }) => {
            const one = block.lines &&
                fieldCurrency(definition, fieldId, [
                    block.lines.relationId,
                    block.relationId,
                ]);
            return one?.kind === 'stored' && one.up === 1 ? [one.fieldId] : [];
        });
        const fields = keep(block.queryId, [block.relationId], printedOf(seen, shown), [out], [...comparedOf(seen, shown), ...lineCurrencies], rows.map((row) => ({ row })));
        for (const { fieldId, label } of seen.without)
            leftOut.push({
                key: leftOutKey(index, 'whole', fieldId),
                name: `“${label}” in ${name}`,
            });
        const said = await beside(index, 'whole', name, block, rows);
        let under;
        if (block.lines) {
            const { lines } = block;
            const links = [lines.relationId, block.relationId];
            const inner = await visible(lines, links);
            const groups = [];
            let refused = !inner;
            let room = LINKED_PAPER_MAX_ROWS;
            for (const row of refused ? [] : rows) {
                const found = await read(lines.queryId, lines.relationId, row.recordId, lines.order, room, block.label);
                if (!found) {
                    refused = true;
                    break;
                }
                room -= found.length;
                groups.push([...found]);
            }
            if (refused || !inner)
                leftOut.push({
                    key: leftOutKey(index, 'lines'),
                    name: `the lines under ${name}`,
                });
            else {
                const innerOut = leaves(lines, inner);
                const innerShown = stageShown(innerOut, inner);
                const kept = [];
                for (const group of groups)
                    kept.push(await dated(lines.queryId, inner, group.filter(stays(innerOut))));
                const lineFields = keep(lines.queryId, links, printedOf(inner, innerShown), [innerOut, out], comparedOf(inner, innerShown), kept.flat().map((row) => ({ row })));
                for (const { fieldId, label } of inner.without)
                    leftOut.push({
                        key: leftOutKey(index, 'lines', fieldId),
                        name: `“${label}” in the lines under ${name}`,
                    });
                const innerSaid = await beside(index, 'lines', `the lines under ${name}`, lines, kept.flat());
                under = {
                    columns: headings(inner, innerShown),
                    rows: kept.map((group, at) => group.map((row) => cells(inner, innerShown, lineFields, [row, rows[at], headerRow], row, innerSaid))),
                };
            }
        }
        const body = rows.map((row) => cells(seen, shown, fields, [row, headerRow], row, said));
        let total;
        const { sum } = block;
        const at = seen.inOrder.findIndex((column) => isOwnPlace(column) && column.fieldId === sum?.fieldId);
        if (sum && at >= 0) {
            const type = fieldsById.get(sum.fieldId)?.fieldType;
            const amount = cell({
                values: {
                    [sum.fieldId]: exactSum(rows.map((row) => row.values[sum.fieldId]), type && 'scale' in type ? Math.min(Number(type.scale), 2) : 0),
                },
            }, fields.get(sum.fieldId), seen.columns.find(({ fieldId }) => fieldId === sum.fieldId)
                .currency !== null);
            total = headings(seen, shown).map((_, column) => column === at
                ? at === 0
                    ? safeDocumentPdfText(`${sum.label}: ${amount}`)
                    : amount
                : column === 0
                    ? safeDocumentPdfText(sum.label)
                    : '');
        }
        return [
            {
                kind: 'table',
                title: safeDocumentPdfText(block.label),
                columns: headings(seen, shown),
                rows: body,
                ...(total ? { total } : {}),
                ...(under ? { under } : {}),
            },
        ];
    };
    const worked = (block, index, record) => {
        if (record.withheldFieldIds?.includes(block.fieldId)) {
            leftOut.push({ key: leftOutKey(index), name: `“${block.label}”` });
            return [];
        }
        const value = record.values[block.fieldId];
        if (value === undefined)
            throw unavailableBinding();
        printed.push(block);
        const currency = workedCurrency(definition, block.fieldId);
        inPaperCurrency(block.label, currency, [record], value);
        let text = EMPTY;
        if (value !== null) {
            const scale = workedScale(header, block.fieldId) ??
                definition.calculatedDisplayFields?.find(({ fieldId }) => fieldId === block.fieldId)?.resultType.scale ??
                0;
            text = formatField({
                values: {
                    [block.fieldId]: shortDecimal(exactSum([value], Math.min(scale, 2))),
                },
            }, {
                fieldId: block.fieldId,
                classification: 'internal',
                ...(currency === null
                    ? { fieldKind: 'exactDecimalFieldType' }
                    : { fieldKind: 'moneyFieldType', currencyCode: paper }),
            }, template);
        }
        return [
            { kind: 'text', text: safeDocumentPdfText(`${block.label}: ${text}`) },
        ];
    };
    /** One set of records behind a figure, whole; null when not readable. */
    const behind = async ({ queryId, path }, label) => {
        const [nearest, outer] = path;
        if (await partial(queryId))
            return null;
        if (outer === undefined)
            return read(queryId, nearest, target.recordId, undefined, LINKED_PAPER_MAX_ROWS, label);
        // The totals of a total name the outer records first.
        const parents = [...known].find(([key]) => key.endsWith(` ${outer} ${target.recordId}`))?.[1];
        if (!parents)
            throw unavailableBinding();
        const found = [];
        for (const { recordId } of parents) {
            const rows = await read(queryId, nearest, recordId, undefined, LINKED_PAPER_MAX_ROWS - found.length, label);
            if (!rows)
                return null;
            found.push(...rows);
        }
        return found;
    };
    return {
        leftOut: leftOut,
        block: (block, index, record) => {
            headerRow = record;
            return block.kind === 'linkedTable'
                ? linkedTable(block, index)
                : Promise.resolve(worked(block, index, record));
        },
        /** The record's own fields and lines on such a paper. */
        checkCurrencies: (parentRelationId, fieldIds, rows) => {
            if (parentRelationId === null)
                headerRow = rows[0];
            for (const fieldId of fieldIds) {
                const currency = fieldCurrency(definition, fieldId, parentRelationId === null ? [] : [parentRelationId]);
                for (const row of rows)
                    inPaperCurrency(String(fieldsById.get(fieldId)?.label ?? fieldId), currency, parentRelationId === null ? [row] : [row, headerRow], row.values[fieldId] ?? null);
            }
        },
        /**
         * Keeps the records every printed figure was added up from, with what was
         * counted of each, so that a change of one of those is seen.
         */
        recordsBehindFigures: async () => {
            const kept = new Set();
            for (const { fieldId, label } of printed)
                for (const one of paperPathsOf(header, fieldId)) {
                    const key = paperPathKey(one);
                    if (kept.has(key))
                        continue;
                    kept.add(key);
                    const rows = await behind(one, label);
                    // The figure was read a moment ago in this same snapshot.
                    if (!rows)
                        throw unavailableBinding();
                    const { total } = one;
                    const stages = stagesOf(definition, total.lineEntityId);
                    const asked = [
                        ...Object.keys(total.filter?.fields ?? {}),
                        ...(total.window ? [total.window.fieldId] : []),
                    ];
                    // A record in a stage that is never counted is none of its records:
                    // a new one there changes nothing, one that leaves it is seen.
                    const out = uncounted(total.filter, stages);
                    const added = total.aggregandFieldId ? [total.aggregandFieldId] : [];
                    keep(one.queryId, one.path, [], one.path.map((_, hop) => (hop === 0 ? out : null)), [...added, ...asked], rows.filter(stays(out)).map((row) => {
                        const as = countedAs(total, row, stages);
                        const fields = [
                            ...(as?.counted === false ? [] : added),
                            ...asked,
                        ];
                        // Only the stage itself may change, among those that count alike.
                        return as?.stateIds.length && stages
                            ? {
                                row,
                                only: fields.filter((id) => id !== stages.fieldId),
                                stages: { fieldId: stages.fieldId, stateIds: as.stateIds },
                            }
                            : { row, only: fields };
                    }));
                }
            if (printed.length)
                used[0] = {
                    ...used[0],
                    worked: [...new Set(printed.map(({ fieldId }) => fieldId))],
                };
        },
    };
}
