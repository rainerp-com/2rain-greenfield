const CURRENCIES = [
    ['cad', 'CAD · Canadian dollar'],
    ['usd', 'USD · US dollar'],
    ['eur', 'EUR · Euro'],
];
export function bindCatalogPricing(namespace, { header, line, overridePermissionId }) {
    const id = (kind, local) => `${namespace}:${kind}.${local}`;
    const priceInCurrency = {
        headerFieldId: header.currency,
        cases: CURRENCIES.map(([code]) => ({
            value: code.toUpperCase(),
            sourceFieldId: id('field', `item_price_${code}`),
        })),
    };
    // Price lists: the customer's active lists in the document's
    // currency, highest priority first; in each, the item's price for the
    // largest quantity break at or below the line's quantity. With none, the
    // item's own price in the document's currency applies.
    const priceLists = (pick, constrainStoredCodes = false) => ({
        tables: {
            queryId: id('query', 'price_list_list'),
            assignment: {
                queryId: id('query', 'price_list_assignment_list'),
                relationId: id('relation', 'price_list_assignment_price_list'),
                fieldId: id('field', 'price_list_assignment_party_id'),
                headerFieldId: header.party,
            },
            match: [
                {
                    fieldId: id('field', 'price_list_currency'),
                    ...(constrainStoredCodes
                        ? { allowedValues: priceInCurrency.cases.map((c) => c.value) }
                        : {}),
                    headerFieldId: header.currency,
                },
                {
                    fieldId: id('field', 'price_list_status'),
                    value: id('option', 'price_list_status_active'),
                },
            ],
            rankFieldId: id('field', 'price_list_priority'),
            // A picked list is named by its code.
            ...(pick
                ? {
                    getQueryId: id('query', 'price_list_get'),
                    labelFieldId: id('field', 'price_list_code'),
                }
                : {}),
        },
        rows: {
            queryId: id('query', 'price_list_entry_list'),
            relationId: id('relation', 'price_list_entry_price_list'),
            referenceFieldId: id('field', 'price_list_entry_item_id'),
            minimumFieldId: id('field', 'price_list_entry_minimum_quantity'),
            quantityFieldId: line.quantity,
            valueFieldId: id('field', 'price_list_entry_unit_price'),
        },
        ...(pick ? { pick } : {}),
    });
    const priceDefault = {
        referenceFieldId: line.item,
        sourceByHeader: priceInCurrency,
        tiers: priceLists(),
    };
    return {
        priceDefault,
        listPrice: {
            kind: 'derived',
            referenceFieldId: line.item,
            sourceFieldId: id('field', 'item_price_cad'),
            sourceByHeader: priceInCurrency,
            tiers: priceLists(),
        },
        pickedList: {
            kind: 'derived',
            referenceFieldId: line.item,
            tiers: priceLists('table'),
        },
        // Declare a separate permission for this line. No grants come from here.
        overridePermission: {
            action: 'update',
            kind: 'permissionDefinition',
            label: 'Override price',
            permissionId: overridePermissionId,
            resource: {
                kind: 'entityReference',
                schemaVersion: 'v6',
                targetId: line.entityId,
            },
            schemaVersion: 'v6',
        },
        resolvedValue: (company) => ({
            schemaVersion: 'v6',
            entityId: line.entityId,
            fieldId: line.unitPrice,
            parentRelationId: line.parentRelationId,
            referenceFieldId: line.item,
            referenceQueryId: `${namespace}:query.item_get`,
            sourceByHeader: priceInCurrency,
            tiers: priceLists(undefined, true),
            selectionPolicy: {
                headerDateFieldId: header.date,
                sourceRevisionFieldId: line.priceSourceRevision,
                frozenDateFieldId: header.frozenDate,
                rowRange: {
                    fromFieldId: `${namespace}:field.price_list_entry_valid_from`,
                    toFieldId: `${namespace}:field.price_list_entry_valid_to`,
                },
                assignmentRange: {
                    fromFieldId: `${namespace}:field.price_list_assignment_valid_from`,
                    toFieldId: `${namespace}:field.price_list_assignment_valid_to`,
                },
                companyEntityId: company.entityId,
                restrictFallbackFieldId: company.restrictFallbackFieldId,
                overridePermissionId,
                maximumReductionPercent: 0,
                refusals: {
                    overlap: 'PRICE_ROW_OVERLAP',
                    ambiguous: 'PRICE_ROW_AMBIGUOUS',
                    belowFloor: 'PRICE_BELOW_FLOOR',
                    unresolved: 'PRICE_UNRESOLVED',
                },
            },
            basisFieldId: line.priceBasis,
            sourceRowFieldId: line.priceSourceRowId,
            actorFieldId: line.priceOverrideActor,
            referenceValueFieldId: line.listPrice,
            tableFieldId: line.priceListId,
            basis: { ranked: 'list', fallback: 'item', override: 'override' },
        }),
    };
}
/**
 * What a document that is priced from the catalog lets a person choose: a
 * customer (a party with an active role of that kind), an item, a currency.
 */
export function catalogPickers(namespace) {
    const id = (kind, local) => `${namespace}:${kind}.${local}`;
    return {
        // Only parties with an active role of this kind. A party holding both
        // roles is offered to both documents.
        party: (role) => ({
            queryId: id('query', 'party_list'),
            getQueryId: id('query', 'party_get'),
            labelFieldIds: [id('field', 'party_name')],
            detailFieldIds: [id('field', 'party_number')],
            eligibility: {
                queryId: id('query', 'party_role_list'),
                relationId: id('relation', 'party_role_party'),
                filters: [
                    {
                        fieldId: id('field', 'party_role_kind'),
                        value: id('option', role),
                    },
                    {
                        fieldId: id('field', 'party_role_status'),
                        value: id('option', 'active'),
                    },
                ],
            },
        }),
        item: {
            queryId: id('query', 'item_list'),
            getQueryId: id('query', 'item_get'),
            labelFieldIds: [id('field', 'item_name')],
            detailFieldIds: [id('field', 'item_sku'), id('field', 'item_base_unit')],
        },
        // The stored field stays text; these are the offered codes, and CAD is
        // the declared default.
        currency: {
            kind: 'choice',
            options: CURRENCIES.map(([code, label]) => ({
                value: code.toUpperCase(),
                label,
            })),
            defaultValue: 'CAD',
        },
    };
}
/**
 * PRICES-HOME-1: the same prices, declared by the catalog for an application
 * in which no document of its own prices lines. The roles of a document are
 * left out: whoever adds priced lines brings the fields.
 */
export function catalogPricing(namespace, company) {
    const id = (kind, local) => `${namespace}:${kind}.${local}`;
    // The declaration is taken from the one binding there is, so the two never
    // differ; these names are left out again below.
    const bound = bindCatalogPricing(namespace, {
        header: { party: '', currency: '', date: '', frozenDate: '' },
        line: {
            entityId: '',
            parentRelationId: '',
            item: '',
            quantity: '',
            unitPrice: '',
            listPrice: '',
            priceBasis: '',
            priceSourceRowId: '',
            priceSourceRevision: '',
            priceOverrideActor: '',
            priceListId: '',
        },
        overridePermissionId: '',
    });
    const rule = bound.resolvedValue(company);
    const { tables, rows } = rule.tiers;
    const { getQueryId, labelFieldId } = bound.pickedList.tiers.tables;
    const { queryId, relationId, fieldId } = tables.assignment;
    const { rowRange, assignmentRange, maximumReductionPercent, refusals } = rule.selectionPolicy;
    const pickers = catalogPickers(namespace);
    return {
        schemaVersion: rule.schemaVersion,
        customer: pickers.party('customer'),
        item: pickers.item,
        currency: {
            options: pickers.currency.options.map((option, index) => ({
                ...option,
                sourceFieldId: rule.sourceByHeader.cases[index].sourceFieldId,
            })),
            defaultValue: pickers.currency.defaultValue,
            sourceFieldId: id('field', 'party_default_currency'),
        },
        tables: {
            queryId: tables.queryId,
            getQueryId,
            labelFieldId,
            currencyFieldId: tables.match[0].fieldId,
            match: tables.match.slice(1),
            rankFieldId: tables.rankFieldId,
            assignment: { queryId, relationId, fieldId },
        },
        rows: {
            queryId: rows.queryId,
            relationId: rows.relationId,
            referenceFieldId: rows.referenceFieldId,
            minimumFieldId: rows.minimumFieldId,
            valueFieldId: rows.valueFieldId,
        },
        selectionPolicy: {
            rowRange,
            assignmentRange,
            companyEntityId: company.entityId,
            restrictFallbackFieldId: company.restrictFallbackFieldId,
            maximumReductionPercent,
            refusals,
        },
        basis: rule.basis,
    };
}
