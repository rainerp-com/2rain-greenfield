import { canonicalize, SavedDateTimeSchema, formatRecordZone, } from '@north-star/canonical-model';
import { DOCUMENT_TEMPLATE_MAX_LINES, DOCUMENT_TEMPLATE_MAX_ROWS, unprintableInPdf, } from '../../canonical-model/src/documents.js';
import { DocumentRequestError, } from '../../runtime/src/document-gateway.js';
import { SHARED_LIST_QUERY_VERSION, } from '../../runtime/src/list-behavior/index.js';
import { registeredQueryFromPinnedView, SEMANTIC_QUERY_REQUEST_VERSION, } from '../../runtime/src/semantic-query-gateway.js';
import { readCivilDate } from '../../runtime/src/civil-date.js';
import { documentDigest } from './document-content.js';
import { ModuleRuntimeInterpreterError } from './module-runtime-interpreter.js';
import { codeAddress, NO_ADDRESS_HERE, drawnCode, NO_CODE_TO_PRINT, } from './paper-code.js';
import { linkedPaperReader, } from './document-linked-sources.js';
import { isLinkedPlace, isOwnPlace, printsLinkedNames, } from '../../canonical-model/src/linked-names.js';
import { linkedNamesReader, } from './document-linked-names.js';
import { printsLinkedRecords, } from '../../canonical-model/src/linked-paper.js';
export function documentSourceQuery(view, context, source, governingEntityId) {
    const query = registeredQueryFromPinnedView(view, source.queryId);
    const entity = context.storage.entities.find((entity) => entity.entityId === query?.sourceEntityId);
    const relation = source.parentRelationId
        ? context.storage.relations.find(({ relationId }) => relationId === source.parentRelationId)
        : null;
    const outer = source.path?.[1]
        ? context.storage.relations.find(({ relationId }) => relationId === source.path?.[1])
        : null;
    const middle = outer
        ? context.storage.entities.find(({ entityId }) => entityId === outer.sourceEntityId)
        : null;
    if (!query ||
        !entity ||
        query.lifecycle !== 'active' ||
        entity.lifecycle !== 'active' ||
        query.tier !== 'q0' ||
        query.readModel ||
        query.filter.kind !== 'booleanPredicate' ||
        query.filter.value !== true ||
        Boolean(query.legalEntityScope) !== Boolean(source.companyId) ||
        Boolean(entity.legalEntity) !== Boolean(source.companyId) ||
        (query.parameters?.length ?? 0) !== (source.companyId ? 1 : 0) ||
        (source.parentRelationId
            ? query.queryType !== 'list' ||
                relation?.sourceEntityId !== entity.entityId ||
                relation.targetEntityId !==
                    (outer ? outer.sourceEntityId : governingEntityId) ||
                // PAPERS-LINKED-1: a path may go through a link as well as a line.
                (relation.ownership !== 'parentScopedChild' &&
                    !(source.path && relation.ownership === 'reference'))
            : query.queryType !== 'get' ||
                query.sourceEntityId !== governingEntityId) ||
        (source.path !== undefined &&
            (source.path[0] !== source.parentRelationId ||
                source.path.length > 2 ||
                (source.path.length === 2 &&
                    (outer?.targetEntityId !== governingEntityId ||
                        middle?.lifecycle !== 'active' ||
                        Boolean(middle.legalEntity) !== Boolean(source.companyId) ||
                        (outer.ownership !== 'parentScopedChild' &&
                            outer.ownership !== 'reference'))))))
        throw unavailableBinding();
    return {
        query,
        entity,
        relation: relation ?? null,
        between: outer && middle ? { entity: middle, relation: outer } : null,
    };
}
export function documentSourceField(context, query, entity, fieldId) {
    const field = context.fields.get(fieldId);
    const column = entity.columns.find(({ canonicalFieldId }) => canonicalFieldId === fieldId);
    if (!field ||
        (field.classification !== 'public' &&
            field.classification !== 'internal') ||
        field.fieldKind !== column?.fieldContract.fieldKind ||
        !query.selections.some((selection) => selection.fieldId === fieldId))
        throw unavailableBinding();
    return { ...field, fieldId };
}
export function documentQueryDigest(query) {
    return documentDigest(Buffer.from(canonicalize({
        filter: query.filter,
        legalEntityScope: query.legalEntityScope ?? null,
        parameters: query.parameters ?? [],
        permissionId: query.permissionId,
        queryId: query.queryId,
        queryType: query.queryType,
        sourceEntityId: query.sourceEntityId,
        tier: query.tier,
    })));
}
export async function readDocumentTemplateSources(view, target, template, context, gateway, preview, signal, 
/** Parsed only for a paper of linked records. */
definition, 
/** LOT-EXPIRY-1: the day of the lot each printed line names. */
lotDays = () => Promise.resolve(null), 
/** PAPER-NAMES-1: what linked records said when a bill was issued. */
asIssued = () => Promise.resolve(null), 
/** SCAN-1: the code of the record, as this person may see it. */
codeOf = () => Promise.resolve(null)) {
    const used = [];
    const read = async (queryId, parentRelationId, fieldIds) => {
        signal.throwIfAborted();
        const { query, entity } = documentSourceQuery(view, context, { queryId, parentRelationId, companyId: target.companyId }, template.entityId);
        const fields = [...new Set(fieldIds)].map((fieldId) => documentSourceField(context, query, entity, fieldId));
        const scope = query.legalEntityScope;
        const page = (cursor) => ({
            ...(parentRelationId
                ? {
                    list: {
                        schemaVersion: SHARED_LIST_QUERY_VERSION,
                        cursor,
                        pageSize: DOCUMENT_TEMPLATE_MAX_ROWS,
                        search: '',
                        matchMode: 'prefix',
                        sort: [],
                        relationLabels: [],
                        parentScope: {
                            relationId: parentRelationId,
                            recordId: target.recordId,
                        },
                    },
                }
                : { recordId: target.recordId }),
            ...(scope && target.companyId
                ? {
                    [scope.operand.parameterId]: scope.cardinality === 'exactlyOne'
                        ? target.companyId
                        : [target.companyId],
                }
                : {}),
        });
        const records = [];
        let cursor = null;
        do {
            const result = await gateway
                .invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId,
                arguments: page(cursor),
            })
                .catch((error) => {
                signal.throwIfAborted();
                if (isDocumentSqlCancellation(error))
                    throw new DocumentRequestError(408, 'The file response expired.');
                throw unavailableBinding();
            });
            signal.throwIfAborted();
            const coverage = result.listCoverage;
            if (result.outcome !== 'exact' ||
                (parentRelationId
                    ? !coverage
                    : result.records.length !== 1 ||
                        result.records[0]?.recordId !== target.recordId) ||
                result.records.some((row) => row.archived || row.entityId !== entity.entityId))
                throw unavailableBinding();
            if (coverage && coverage.totalCount > DOCUMENT_TEMPLATE_MAX_LINES)
                throw new DocumentRequestError(422, `This record has ${String(coverage.totalCount)} lines and a paper prints at most ${String(DOCUMENT_TEMPLATE_MAX_LINES)}, so it was not made.`);
            records.push(...result.records);
            cursor = coverage?.hasMore ? coverage.nextCursor : null;
            if (coverage &&
                (coverage.hasMore ? !cursor : records.length !== coverage.totalCount))
                throw unavailableBinding();
        } while (cursor);
        used.push({
            queryId,
            parentRelationId,
            companyId: target.companyId,
            entityId: entity.entityId,
            queryDigest: documentQueryDigest(query),
            fields,
            rows: records.map(({ recordId, revision }) => ({
                recordId,
                revision,
            })),
        });
        return {
            rows: parentRelationId
                ? await withLotDays(records, entity.entityId, fieldIds)
                : records,
            fields: new Map(fields.map((field) => [field.fieldId, field])),
        };
    };
    const withLotDays = async (rows, entityId, fieldIds) => {
        const found = await lotDays(entityId, fieldIds, rows.map(({ recordId }) => recordId));
        signal.throwIfAborted();
        return found
            ? rows.map((row) => {
                const day = found.days.get(row.recordId);
                const lot = row.values[found.fieldId];
                return day && typeof lot === 'string'
                    ? {
                        ...row,
                        values: {
                            ...row.values,
                            [found.fieldId]: lotDayText(lot, day, template),
                        },
                    }
                    : row;
            })
            : rows;
    };
    const names = printsLinkedNames(template)
        ? linkedNamesReader({
            view,
            target,
            template,
            context,
            gateway,
            signal,
            definition: definition(),
            asIssued,
        })
        : undefined;
    const linkedNames = names?.sources ?? [];
    if (!printsLinkedRecords(template)) {
        const output = await materializeDocumentTemplate(template, preview, read, undefined, names, codeOf);
        return {
            ...output,
            queries: used,
            leftOut: names?.leftOut ?? [],
            linkedNames,
        };
    }
    // A line of the record itself may say its own currency.
    const linked = linkedPaperReader({
        view,
        target,
        template,
        context,
        gateway,
        signal,
        // The release this view is pinned to, parsed when it was loaded; only v6
        // has these blocks.
        definition: definition(),
        used,
        withLotDays,
        names,
    });
    const output = await materializeDocumentTemplate(template, preview, async (queryId, parentRelationId, fieldIds) => {
        const found = await read(queryId, parentRelationId, fieldIds);
        linked.checkCurrencies(parentRelationId, fieldIds, found.rows);
        return found;
    }, linked.block, names, codeOf);
    await linked.recordsBehindFigures();
    return {
        ...output,
        queries: used,
        leftOut: [...linked.leftOut, ...(names?.leftOut ?? [])],
        linkedNames,
    };
}
/** "L-17 (use by Jan 31, 2027)", as this paper writes its days. */
export function lotDayText(lot, day, template) {
    const said = formatField({ values: { day } }, { fieldId: 'day', classification: 'internal', fieldKind: 'dateFieldType' }, template);
    return template.format.locale === 'fr-CA'
        ? `${lot} (bon jusqu’au ${said})`
        : `${lot} (use by ${said})`;
}
export async function materializeDocumentTemplate(template, preview, read, 
/** PAPERS-LINKED-1: the two blocks that read more than one's own lines. */
linked, names, codeOf = () => Promise.resolve(null)) {
    const header = await read(template.headerQueryId, null, [
        ...(!preview && template.identityFieldId !== null
            ? [template.identityFieldId]
            : []),
        ...template.layout.flatMap((block) => block.kind === 'field' && isOwnPlace(block) ? [block.fieldId] : []),
        ...(template.currencyFieldId ? [template.currencyFieldId] : []),
    ]);
    const record = header.rows[0];
    const identity = preview || template.identityFieldId === null
        ? null
        : issueIdentity(record.values[template.identityFieldId]);
    const blocks = [];
    const headerNames = await names?.header();
    for (const [index, block] of template.layout.entries()) {
        if (block.kind === 'worked' || block.kind === 'linkedTable') {
            if (!linked)
                throw unavailableBinding();
            blocks.push(...(await linked(block, index, record)));
        }
        else if (block.kind === 'field') {
            if (isLinkedPlace(block) && !headerNames)
                throw unavailableBinding();
            const value = isLinkedPlace(block)
                ? headerNames(index)
                : formatField(record, header.fields.get(block.fieldId), template);
            blocks.push({
                kind: 'text',
                text: safeDocumentPdfText(block.label + ': ' + value),
            });
        }
        else if (block.kind === 'table') {
            const table = await read(block.queryId, block.parentRelationId, [
                ...block.columns.filter(isOwnPlace).map(({ fieldId }) => fieldId),
                ...(block.currencyFieldId ? [block.currencyFieldId] : []),
            ]);
            const linkedColumns = block.columns.filter(isLinkedPlace);
            if (linkedColumns.length && !names)
                throw unavailableBinding();
            const idOf = (row) => row.recordId;
            const said = linkedColumns.length
                ? await names.table(index, 'whole', `“${block.label}”`, block.queryId, table.rows.map(idOf), linkedColumns)
                : null;
            blocks.push({
                kind: 'table',
                title: safeDocumentPdfText(block.label),
                columns: block.columns.map(({ label }) => safeDocumentPdfText(label)),
                rows: table.rows.map((row) => block.columns.map((column) => isLinkedPlace(column)
                    ? said(idOf(row), column)
                    : safeDocumentPdfText(formatField(row, table.fields.get(column.fieldId), template)))),
            });
        }
        else if (block.kind === 'code') {
            const found = await codeOf();
            if (found === null)
                throw new DocumentRequestError(409, NO_CODE_TO_PRINT);
            const { code, part, origin } = found;
            // Which batch or unit it is, for a person who has no scanner.
            const said = part === null ? null : safeDocumentPdfText(`No. ${part}`);
            if (said && !blocks.some((one) => 'text' in one && one.text === said))
                blocks.push({ kind: 'text', text: said });
            if (block.draw === 'link' && origin === undefined)
                throw new DocumentRequestError(422, NO_ADDRESS_HERE);
            const drawn = block.draw === 'link'
                ? drawnCode('qr', code, codeAddress(origin, code))
                : drawnCode(block.draw, code);
            blocks.push({
                ...drawn,
                // The QR code says every sign; the line under it only what the font has.
                text: unprintableInPdf(code) === null ? code : '',
            });
        }
        else {
            blocks.push({ kind: block.kind, text: safeDocumentPdfText(block.text) });
        }
    }
    return {
        record,
        input: {
            identity,
            paper: template.format.pageSize,
            pageNumbers: template.pageNumbers,
            blocks,
        },
    };
}
export function formatField(record, field, template) {
    const value = record.values[field.fieldId];
    if (value === null && field.absentText)
        return field.absentText;
    const { locale, currency, numberGrouping, dateStyle, timeZone } = template.format;
    switch (field.fieldKind) {
        case 'booleanFieldType':
            if (typeof value !== 'boolean')
                throw unavailableBinding();
            return locale === 'fr-CA'
                ? value
                    ? 'Oui'
                    : 'Non'
                : value
                    ? 'Yes'
                    : 'No';
        case 'integerFieldType':
        case 'exactDecimalFieldType':
        case 'quantityFieldType':
        case 'moneyFieldType': {
            const exact = typeof value === 'number' && Number.isSafeInteger(value)
                ? String(value)
                : value;
            if (typeof exact !== 'string' ||
                !/^-?\d{1,38}(?:\.\d{1,20})?$/u.test(exact))
                throw unavailableBinding();
            const money = field.fieldKind === 'moneyFieldType';
            if (money && field.currencyCode !== currency)
                throw unavailableBinding();
            const fraction = exact.split('.')[1]?.length ?? 0;
            const formatter = new Intl.NumberFormat(locale, {
                useGrouping: numberGrouping,
                maximumFractionDigits: fraction,
                minimumFractionDigits: fraction,
                ...(money
                    ? { style: 'currency', currency, currencyDisplay: 'code' }
                    : {}),
            });
            // Intl takes a decimal string as an exact mathematical value in the pinned Node runtime.
            const formatted = formatter.format(exact);
            return field.negativeLabel && exact.startsWith('-')
                ? formatted + ' (' + field.negativeLabel + ')'
                : formatted;
        }
        case 'dateFieldType':
        case 'dateTimeFieldType': {
            if (field.fieldKind === 'dateTimeFieldType' &&
                typeof value === 'object') {
                const capture = SavedDateTimeSchema.safeParse(value);
                if (!capture.success)
                    throw unavailableBinding();
                // PDFKit's WinAnsi fonts encode the offset sign as ASCII hyphen-minus.
                return formatRecordZone(capture.data).replace('UTC−', 'UTC-');
            }
            if (typeof value !== 'string')
                throw unavailableBinding();
            const civil = readCivilDate(field.fieldKind, value);
            if (!civil && field.fieldKind === 'dateFieldType')
                throw unavailableBinding();
            const date = civil ?? new Date(value);
            if (!Number.isFinite(date.getTime()))
                throw unavailableBinding();
            return new Intl.DateTimeFormat(locale, {
                dateStyle,
                ...(civil ? {} : { timeStyle: 'short' }),
                timeZone: civil ? 'UTC' : timeZone,
            }).format(date);
        }
        default:
            if (typeof value !== 'string')
                throw unavailableBinding();
            return value;
    }
}
/** An exact amount as this paper writes its numbers. */
export function formatDecimal(exact, format) {
    const fraction = exact.split('.')[1]?.length ?? 0;
    return new Intl.NumberFormat(format.locale, {
        useGrouping: format.numberGrouping,
        maximumFractionDigits: fraction,
        minimumFractionDigits: fraction,
    }).format(exact);
}
function issueIdentity(value) {
    if ((typeof value !== 'string' && !Number.isSafeInteger(value)) ||
        String(value).trim().length === 0 ||
        String(value).length > 100)
        throw unavailableBinding();
    return safeDocumentPdfText(String(value));
}
export function safeDocumentPdfText(value) {
    const text = value.normalize('NFC').replaceAll('\u202f', '\u00a0');
    // The built-in PDFKit fonts use WinAnsi. Refuse glyphs they cannot encode.
    if (text.length > 1024 || unprintableInPdf(text) !== null)
        throw new DocumentRequestError(422, 'This template contains text the PDF font cannot render.');
    return text;
}
export function isDocumentSqlCancellation(error) {
    if (error instanceof ModuleRuntimeInterpreterError)
        return error.providerMetadata?.sqlstate === '57014';
    return error instanceof Error && 'code' in error && error.code === '57014';
}
export function unavailableBinding() {
    return new DocumentRequestError(404, 'A required template value or source record is unavailable.');
}
