import { catalogPricingOf, catalogPricingProblem, } from '../../../canonical-model/src/catalog-pricing.js';
import { pricedValues } from '../../../canonical-model/src/starting-value-schema.js';
import { unsupported } from '../patch.js';
import { addLineTable } from './line-table.js';
import { addRecordType } from './record-type.js';
import { isTenantId, lineTableEntityId, list, localOf, namespaceOf, push, recordTypeEntityId, slug, version, } from './shared.js';
// Take only the catalog read contract. A picker on the supplied form may
// also offer creation and navigation actions, which do not come with it.
function picker(field) {
    if (!field?.reference?.getQueryId)
        return null;
    const { queryId, getQueryId, labelFieldIds, detailFieldIds, eligibility } = field.reference;
    return {
        queryId,
        getQueryId,
        labelFieldIds,
        ...(detailFieldIds ? { detailFieldIds } : {}),
        ...(eligibility ? { eligibility } : {}),
    };
}
/** A platform upgrade may change its editor, but cannot quietly point a
 * previously priced document at a different catalog or override policy. */
export function pricedRecordBinding(authored, label) {
    const ns = namespaceOf(authored);
    const entity = recordTypeEntityId(ns, label);
    const line = lineTableEntityId(entity);
    const rule = pricedValues(authored.resolvedValues).find((r) => r.entityId === line);
    const editor = list(authored, 'surfaces').find((s) => s.surfaceId === ns + ':surface.' + localOf(entity) + '_form')?.documentEditor;
    if (!rule || !editor)
        return null;
    const customer = picker(editor.headerFields.find((f) => f.fieldId === rule.tiers.tables.assignment.headerFieldId));
    const item = picker(editor.lineFields.find((f) => f.fieldId === rule.referenceFieldId));
    const currency = editor.headerFields.find((f) => f.fieldId === rule.sourceByHeader.headerFieldId);
    return {
        rule,
        customer,
        item,
        currency: currency?.presentation ?? null,
        defaultFrom: currency?.defaultFrom ?? null,
    };
}
/** Whether a form of the platform's own prices its lines from price lists. */
const pricesLines = (authored) => list(authored, 'surfaces').some((s) => {
    const editor = s.documentEditor;
    return (editor !== undefined &&
        !isTenantId(editor.parentRelationId) &&
        editor.lineFields.some(({ presentation, defaultFrom }) => (presentation && 'tiers' in presentation && presentation.tiers) ||
            (defaultFrom && 'tiers' in defaultFrom && defaultFrom.tiers)));
});
/**
 * PRICES-HOME-1: the catalog's own declaration, for a release in which no
 * supplied document prices lines. The fields of the document stay empty here:
 * the record type that is made fills in every one of them.
 */
function catalogPrices(authored) {
    const catalog = catalogPricingOf(authored);
    if (!catalog || catalogPricingProblem(authored))
        return null;
    const { options, defaultValue, sourceFieldId } = catalog.currency;
    const { getQueryId, labelFieldId, currencyFieldId, match, ...tables } = catalog.tables;
    const cases = options.map(({ value, sourceFieldId }) => ({
        value,
        sourceFieldId,
    }));
    return {
        source: {
            schemaVersion: catalog.schemaVersion,
            referenceQueryId: catalog.item.getQueryId,
            basis: catalog.basis,
            sourceByHeader: { headerFieldId: '', cases },
            tiers: {
                tables: {
                    ...tables,
                    match: [
                        {
                            fieldId: currencyFieldId,
                            allowedValues: cases.map(({ value }) => value),
                            headerFieldId: '',
                        },
                        ...match,
                    ],
                },
                rows: catalog.rows,
            },
        },
        selectionPolicy: catalog.selectionPolicy,
        customer: catalog.customer,
        item: catalog.item,
        currency: {
            kind: 'choice',
            options: options.map(({ value, label }) => ({ value, label })),
            defaultValue,
        },
        currencySourceFieldId: sourceFieldId,
        referenceFieldId: cases.find(({ value }) => value === defaultValue)
            ?.sourceFieldId,
        schedule: { getQueryId, labelFieldId },
        amount: list(authored, 'fields').find((f) => f.fieldId === catalog.rows.valueFieldId)?.fieldType,
    };
}
/**
 * Reuse the one supplied dated price declaration in this release. Its
 * catalog queries, exact price type, date policy, fallback restrictions and
 * floor are platform choices. A tenant copy is never itself a source. Where
 * no supplied document prices lines at all, the catalog's own is used.
 */
function priceDeclaration(authored) {
    const definition = authored;
    const sources = pricedValues(definition.resolvedValues ?? []).filter((r) => !isTenantId(r.entityId) && r.selectionPolicy?.sourceRevisionFieldId);
    if (!sources.length && !pricesLines(authored))
        return catalogPrices(authored);
    const source = sources[0];
    if (!source?.selectionPolicy || sources.length !== 1)
        return null;
    const editors = list(authored, 'surfaces')
        .filter((s) => s.surfaceRole === 'form')
        .map((s) => s.documentEditor)
        .filter((e) => e?.parentRelationId === source.parentRelationId);
    const supplied = editors[0];
    if (!supplied || editors.length !== 1)
        return null;
    const { tiers, selectionPolicy, sourceByHeader } = source;
    const customer = picker(supplied.headerFields.find((f) => f.fieldId === tiers.tables.assignment.headerFieldId));
    const item = picker(supplied.lineFields.find((f) => f.fieldId === source.referenceFieldId));
    const currencyField = supplied.headerFields.find((f) => f.fieldId === sourceByHeader.headerFieldId);
    const currency = currencyField?.presentation;
    const currencyDefault = currencyField?.defaultFrom;
    const reference = supplied.lineFields.find((f) => f.fieldId === source.referenceValueFieldId)?.presentation;
    const schedule = supplied.lineFields.find((f) => f.fieldId === source.tableFieldId)?.presentation;
    const amount = list(authored, 'fields').find((f) => f.fieldId === source.fieldId)?.fieldType;
    if (!customer?.eligibility ||
        !currencyDefault ||
        currencyDefault.referenceFieldId !==
            tiers.tables.assignment.headerFieldId ||
        !item ||
        item.getQueryId !== source.referenceQueryId ||
        currency?.kind !== 'choice' ||
        amount?.kind !== 'exactDecimalFieldType' ||
        reference?.kind !== 'derived' ||
        !reference.tiers ||
        !reference.sourceByHeader ||
        schedule?.kind !== 'derived' ||
        schedule.tiers?.pick !== 'table' ||
        !schedule.tiers.tables.getQueryId ||
        !schedule.tiers.tables.labelFieldId ||
        !customer.labelFieldIds[0] ||
        !item.labelFieldIds[0] ||
        tiers.tables.match.some((m) => 'headerFieldId' in m &&
            m.headerFieldId !== sourceByHeader.headerFieldId))
        return null;
    return {
        source,
        selectionPolicy,
        customer,
        item,
        currency,
        currencySourceFieldId: currencyDefault.sourceFieldId,
        referenceFieldId: reference.sourceFieldId,
        schedule: {
            getQueryId: schedule.tiers.tables.getQueryId,
            labelFieldId: schedule.tiers.tables.labelFieldId,
        },
        amount,
    };
}
export function addPricedRecord(authored, patch, lines) {
    const declared = priceDeclaration(authored);
    if (!declared)
        return unsupported('catalog pricing', 'This release needs one supplied catalog with dated prices and customer and item pickers.');
    const { source, selectionPolicy, customer, item, currency, schedule } = declared;
    const { tiers, sourceByHeader } = source;
    const ns = namespaceOf(authored);
    // FIELD-ID-CHOICE-1 (review F4): a keyed record type builds its line
    // table and price rule on the key, as `addRecordType` does.
    const entity = recordTypeEntityId(ns, patch.label, patch.key);
    const child = lineTableEntityId(entity);
    const id = (name) => ns + ':field.' + localOf(entity) + '_' + slug(name);
    const row = (name) => ns + ':field.' + localOf(child) + '_' + slug(name);
    const added = addRecordType(authored, {
        ...patch,
        fields: [
            ...patch.fields,
            { label: 'Customer', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
            { label: 'Pricing date', type: 'date', required: true },
            { label: 'Captured day', type: 'date' },
        ],
    });
    if (added)
        return added;
    const rates = ['Unit price', 'Reference price'];
    const table = addLineTable(authored, {
        kind: 'addLineTable',
        entity,
        label: lines.label,
        fields: [
            { label: 'Item', type: 'text', required: true },
            {
                label: lines.quantityLabel,
                type: 'decimal',
                scale: 2,
                required: true,
            },
            ...(lines.fields ?? []),
            ...rates.map((label) => ({
                label,
                type: 'decimal',
                scale: 2,
            })),
            { label: 'Price basis', type: 'text' },
            { label: 'Source row', type: 'text' },
            { label: 'Source revision', type: 'number' },
            { label: 'Approved by', type: 'text' },
            { label: 'Schedule', type: 'text' },
        ],
    }, new Map(rates.map((label) => [row(label), declared.amount])));
    if (table)
        return table;
    const surface = (role) => list(authored, 'surfaces').find((s) => s.surfaceId === ns + ':surface.' + localOf(entity) + '_' + role);
    const editor = surface('form').documentEditor;
    const headerFields = editor.headerFields;
    const lineFields = editor.lineFields;
    const quantityFieldId = row(lines.quantityLabel);
    const priceSource = { ...sourceByHeader, headerFieldId: id('Currency') };
    const assignment = {
        ...tiers.tables.assignment,
        headerFieldId: id('Customer'),
    };
    const rows = { ...tiers.rows, quantityFieldId };
    const tables = {
        ...tiers.tables,
        assignment,
        match: tiers.tables.match.map((m) => 'headerFieldId' in m ? { ...m, headerFieldId: id('Currency') } : m),
    };
    // Editor tiers have no storage-only allowedValues on a match.
    const preview = {
        rows,
        tables: {
            ...tables,
            match: tables.match.map((m) => 'headerFieldId' in m
                ? { fieldId: m.fieldId, headerFieldId: m.headerFieldId }
                : m),
        },
    };
    const referenceFieldId = row('Item');
    const fieldId = row('Unit price');
    const tableFieldId = row('Schedule');
    editor.headerFields = headerFields
        .filter((f) => f.fieldId !== id('Captured day'))
        .map((f) => f.fieldId === id('Customer')
        ? { ...f, reference: customer }
        : f.fieldId === id('Currency')
            ? {
                ...f,
                presentation: currency,
                defaultFrom: {
                    referenceFieldId: id('Customer'),
                    sourceFieldId: declared.currencySourceFieldId,
                },
            }
            : f);
    const inputs = new Set([
        referenceFieldId,
        quantityFieldId,
        ...(lines.fields ?? []).map((f) => row(f.label)),
    ]);
    editor.lineFields = [
        ...lineFields
            .filter((f) => inputs.has(String(f.fieldId)))
            .map((f) => f.fieldId === referenceFieldId ? { ...f, reference: item } : f),
        {
            fieldId,
            label: 'Unit price',
            presentation: {
                kind: 'derived',
                referenceFieldId,
                sourceFieldId: declared.referenceFieldId,
                sourceByHeader: priceSource,
                tiers: preview,
            },
        },
        {
            fieldId: tableFieldId,
            label: 'Schedule',
            presentation: {
                kind: 'derived',
                referenceFieldId,
                tiers: {
                    ...preview,
                    pick: 'table',
                    tables: {
                        ...preview.tables,
                        getQueryId: schedule.getQueryId,
                        labelFieldId: schedule.labelFieldId,
                    },
                },
            },
        },
    ];
    // Saved records use the same reference labels as entry. Revision and
    // actor evidence remain queryable, off the everyday record and line grid.
    const referenceTo = (queryId, labelId) => ({
        query: {
            kind: 'queryReference',
            schemaVersion: version,
            targetId: queryId,
        },
        labelField: {
            kind: 'fieldReference',
            schemaVersion: version,
            targetId: labelId,
        },
    });
    const headers = (columns, queryId) => columns
        .filter((c) => c.field !== id('Captured day'))
        .map((c) => c.field === id('Customer')
        ? {
            ...c,
            reference: referenceTo(queryId, customer.labelFieldIds[0]),
        }
        : c);
    const listView = surface('list').list;
    listView.columns = headers(listView.columns, customer.queryId);
    const detail = surface('detail').composition;
    detail.fields = headers(detail.fields, customer.getQueryId);
    const grid = detail.children[0];
    const show = new Set([
        ...inputs,
        row('Line number'),
        fieldId,
        tableFieldId,
        row('Price basis'),
    ]);
    grid.columns = grid.columns
        .filter((c) => show.has(String(c.field)))
        .map((c) => c.field === referenceFieldId
        ? {
            ...c,
            reference: referenceTo(item.getQueryId, item.labelFieldIds[0]),
        }
        : c.field === tableFieldId
            ? {
                ...c,
                reference: referenceTo(schedule.getQueryId, schedule.labelFieldId),
            }
            : c);
    // A saved document must not relabel an already priced line under a
    // different customer, currency or day. Corrections use a new document.
    const fixed = (authored.createOnlyFields ??= []);
    for (const label of ['Customer', 'Currency', 'Pricing date'])
        fixed.push({
            schemaVersion: version,
            entityId: entity,
            fieldId: id(label),
        });
    const overridePermissionId = ns + ':permission.' + localOf(child) + '_catalog_override';
    push(authored, 'permissions', {
        action: 'update',
        kind: 'permissionDefinition',
        label: 'Override catalog price',
        permissionId: overridePermissionId,
        schemaVersion: version,
        resource: {
            kind: 'entityReference',
            schemaVersion: version,
            targetId: child,
        },
    });
    // The first priced line of an application without the built-in order.
    authored.resolvedValues ??= [];
    push(authored, 'resolvedValues', {
        ...source,
        entityId: child,
        fieldId,
        parentRelationId: editor.parentRelationId,
        referenceFieldId,
        sourceByHeader: priceSource,
        tiers: { tables, rows },
        selectionPolicy: {
            ...selectionPolicy,
            headerDateFieldId: id('Pricing date'),
            frozenDateFieldId: id('Captured day'),
            sourceRevisionFieldId: row('Source revision'),
            overridePermissionId,
        },
        basisFieldId: row('Price basis'),
        sourceRowFieldId: row('Source row'),
        actorFieldId: row('Approved by'),
        referenceValueFieldId: row('Reference price'),
        tableFieldId,
    });
    return null;
}
