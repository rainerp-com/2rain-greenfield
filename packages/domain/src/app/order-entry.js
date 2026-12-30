import { isWorklist, worklistPlacement } from './list-declarations.js';
/** Each document List's own name; any other editor's List keeps its label. */
const DOCUMENT_LIST_LABELS = {
    inventory_transaction: 'Inventory transactions',
    stock_count: 'Stock counts',
    bookkeeping_draft: 'Journal drafts',
};
/** Product declarations for the shared draft document renderer. */
export function orderEntrySurfaces(namespace, surfaces, queries = []) {
    const id = (type, local) => `${namespace}:${type}.${local}`;
    // Whether the item's get reads a field: the replenishment fields exist only
    // where the application mounts Catalog with them (REPLENISHMENT).
    const itemGet = queries.find((query) => query.queryId === id('query', 'item_get'));
    const itemReads = (name) => (itemGet?.selections ?? []).some((selection) => selection.field?.targetId === id('field', name));
    // A location's inventory status changes only through its page's "Change
    // status", with a reason (LOCATIONS): the generic form leaves it out.
    const locationGet = queries.find((query) => query.queryId === id('query', 'location_get'));
    const locationStatus = [
        'location_status',
        'location_status_reason',
        'location_status_changed_at',
    ].filter((name) => (locationGet?.selections ?? []).some((selection) => selection.field?.targetId === id('field', name)));
    // A product picker also finds an item by an alias -- another SKU, a
    // barcode or a supplier's code -- where Catalog is mounted with them
    // (CATALOG-EXTRAS).
    const aliasSearch = queries.some((query) => query.queryId === id('query', 'item_alias_list'))
        ? {
            searchChildren: [
                {
                    queryId: id('query', 'item_alias_list'),
                    relationId: id('relation', 'item_alias_item'),
                    fieldId: id('field', 'item_alias_value'),
                },
            ],
        }
        : {};
    const company = {
        companyQueryId: id('query', 'legal_entity_list'),
        companyNameFieldId: id('field', 'legal_entity_name'),
        companyStateFieldId: id('field', 'legal_entity_status'),
        activeStateId: id('option', 'legal_entity_status_active'),
        policy: 'authorizedSingleOrPreference',
    };
    /**
     * A stock document (INVENTORY-PARITY): an adjustment or a transfer, entered
     * like an order. The server numbers it STK-000001 on its first save, which
     * also writes its draft state, names the document itself as its posting
     * source and records when and by whom; Post stays the existing confirmed
     * command on the saved record.
     */
    const stockDocument = () => {
        const field = (name, label, declared = {}) => ({ fieldId: id('field', name), label, ...declared });
        const option = (name) => id('option', `inventory_transaction_${name}`);
        const choice = (options, defaultValue) => ({
            presentation: {
                kind: 'choice',
                options: options.map(([value, label]) => ({ value, label })),
                ...(defaultValue ? { defaultValue } : {}),
            },
        });
        const location = {
            reference: {
                queryId: id('query', 'location_list'),
                getQueryId: id('query', 'location_get'),
                labelFieldIds: [id('field', 'location_name')],
                detailFieldIds: [id('field', 'location_code')],
            },
        };
        return {
            kind: 'draftDocumentEditor',
            headerLabel: 'Stock document',
            linesLabel: 'Lines',
            saveDescription: 'Saving keeps the document as a draft; stock does not change until you post it.',
            saveMode: 'sequential',
            headerFormSurfaceId: id('surface', 'inventory_transaction_form'),
            recordSurfaceId: id('surface', 'inventory_transaction_detail'),
            lineFormSurfaceId: id('surface', 'inventory_transaction_line_form'),
            lineQueryId: id('query', 'inventory_transaction_line_list'),
            parentRelationId: id('relation', 'inventory_transaction_line_transaction'),
            stateFieldId: id('field', 'inventory_transaction_state'),
            editableStateIds: [option('state_draft')],
            lineNumberFieldId: id('field', 'inventory_transaction_line_line_number'),
            headerFields: [
                // Of the stored types, only these two post through this document.
                field('inventory_transaction_type', 'Type', choice([
                    [option('type_adjustment'), 'Adjustment'],
                    [option('type_transfer'), 'Transfer'],
                ], option('type_adjustment'))),
                // Opening stock is an adjustment with the reason OPENING (ruling R3).
                field('inventory_transaction_reason_code', 'Reason', choice([
                    ['DAMAGED', 'Damaged'],
                    ['FOUND', 'Found'],
                    ['LOST', 'Lost'],
                    ['COUNT_ERROR', 'Count error'],
                    ['SCRAP', 'Scrap'],
                    ['OPENING', 'Opening stock'],
                    ['RELOCATION', 'Relocation'],
                ])),
                field('inventory_transaction_reason_narrative', 'Narrative', {
                    presentation: { kind: 'multiline' },
                }),
                // Now, not midnight (ruling INV-A): stock received earlier today is
                // on hand at that instant, so taking or moving it is not refused as
                // negative stock. The posting window admits no earlier day.
                field('inventory_transaction_effective_at', 'Effective date', {
                    defaultNow: true,
                }),
            ],
            createValues: [
                {
                    fieldId: id('field', 'inventory_transaction_state'),
                    value: { source: 'literal', value: option('state_draft') },
                },
                {
                    fieldId: id('field', 'inventory_transaction_source_type'),
                    value: { source: 'literal', value: 'inventoryTransaction' },
                },
                {
                    fieldId: id('field', 'inventory_transaction_source_id'),
                    value: { source: 'record', field: 'recordId' },
                },
                // When and by whom the document was first recorded; the movements
                // carry their own posting time and actor.
                {
                    fieldId: id('field', 'inventory_transaction_recorded_at'),
                    value: { source: 'generated', value: 'instant' },
                },
                {
                    fieldId: id('field', 'inventory_transaction_actor_id'),
                    value: { source: 'actor', field: 'principalId' },
                },
            ],
            lineFields: [
                // Products are chosen, never created here: a stock document does not
                // mint masters.
                field('inventory_transaction_line_item_id', 'Product', {
                    reference: {
                        queryId: id('query', 'item_list'),
                        getQueryId: id('query', 'item_get'),
                        labelFieldIds: [id('field', 'item_name')],
                        detailFieldIds: [
                            id('field', 'item_sku'),
                            id('field', 'item_base_unit'),
                        ],
                        ...aliasSearch,
                    },
                }),
                // A negative adjustment takes stock from its From location, a
                // positive one adds it at its To location; a transfer names both.
                field('inventory_transaction_line_from_location_id', 'From location', location),
                field('inventory_transaction_line_to_location_id', 'To location', location),
                // LOT-SERIAL-2: one number to a line; the same product again on
                // another line for another number.
                field('inventory_transaction_line_tracking_number', 'Lot or serial number'),
                field('inventory_transaction_line_quantity', 'Quantity'),
                // The posting kernel takes the product's base unit and no other.
                field('inventory_transaction_line_unit_id', 'Unit', {
                    presentation: {
                        kind: 'derived',
                        referenceFieldId: id('field', 'inventory_transaction_line_item_id'),
                        sourceFieldId: id('field', 'item_base_unit'),
                    },
                }),
            ],
        };
    };
    /**
     * A stock count (STOCK-COUNTS): one location, entered like a document. The
     * server numbers it CNT-000001 on its first save, which also writes its
     * draft state, its kind and a provisional counted instant. Start counting
     * adds a line for every product posted at the location; the counter enters
     * what was found, adding products found there. Review sets the counted
     * instant and reads each line's expected from posted stock as of it, so
     * expected, counted and variance are never typed: a new line starts them at
     * zero for Review to replace.
     */
    const stockCount = () => {
        const field = (name, label, declared = {}) => ({ fieldId: id('field', name), label, ...declared });
        const option = (name) => id('option', `stock_count_${name}`);
        const zero = (name) => ({
            fieldId: id('field', `stock_count_line_${name}`),
            value: { source: 'literal', value: '0' },
        });
        return {
            kind: 'draftDocumentEditor',
            headerLabel: 'Stock count',
            linesLabel: 'Count lines',
            saveDescription: 'Save commits the count and each line. Start counting adds every product posted at the location; enter what you find and add anything found that is not listed. Review reads what is expected from posted stock, and Post is a separate, confirmed action: nothing changes stock until then.',
            saveMode: 'sequential',
            headerFormSurfaceId: id('surface', 'stock_count_form'),
            recordSurfaceId: id('surface', 'stock_count_detail'),
            lineFormSurfaceId: id('surface', 'stock_count_line_form'),
            lineQueryId: id('query', 'stock_count_line_list'),
            parentRelationId: id('relation', 'stock_count_line_session'),
            stateFieldId: id('field', 'stock_count_state'),
            editableStateIds: [option('state_draft'), option('state_counting')],
            lineNumberFieldId: id('field', 'stock_count_line_line_number'),
            headerFields: [
                // One location per count (ruling SC-1).
                field('stock_count_location_id', 'Location', {
                    reference: {
                        queryId: id('query', 'location_list'),
                        getQueryId: id('query', 'location_get'),
                        labelFieldIds: [id('field', 'location_name')],
                        detailFieldIds: [id('field', 'location_code')],
                    },
                }),
                field('stock_count_reason_code', 'Reason', {
                    presentation: {
                        kind: 'choice',
                        options: [
                            { value: 'PHYSICAL_COUNT', label: 'Physical count' },
                            { value: 'FOUND', label: 'Found in an adjacent bay' },
                            { value: 'DAMAGE', label: 'Unrecorded damage' },
                            { value: 'COUNT_ERROR', label: 'Counting error confirmed' },
                            { value: 'SCRAP', label: 'Unrecorded scrap' },
                            { value: 'RECEIVED', label: 'Received but not posted' },
                            { value: 'SHIPPED', label: 'Shipped but not posted' },
                            { value: 'LOSS', label: 'Theft or loss under investigation' },
                        ],
                        defaultValue: 'PHYSICAL_COUNT',
                    },
                }),
                field('stock_count_reason_narrative', 'Narrative', {
                    presentation: { kind: 'multiline' },
                }),
                // A label for the count; a quick correction or an opening count
                // starts empty, the others list the location's products.
                field('stock_count_count_type', 'Count type', {
                    presentation: {
                        kind: 'choice',
                        options: [
                            { value: option('count_type_cycle'), label: 'Cycle count' },
                            { value: option('count_type_annual'), label: 'Annual stocktake' },
                            {
                                value: option('count_type_correction'),
                                label: 'Quick correction',
                            },
                            {
                                value: option('count_type_opening'),
                                label: 'Opening inventory',
                            },
                        ],
                        defaultValue: option('count_type_cycle'),
                    },
                }),
                // Blind (ruling SC-4): expected stays hidden until the count is
                // reviewed.
                field('stock_count_counting_mode', 'Counting mode', {
                    presentation: {
                        kind: 'choice',
                        options: [
                            {
                                value: option('counting_mode_open'),
                                label: 'Open: show what is expected while counting',
                            },
                            {
                                value: option('counting_mode_blind'),
                                label: 'Blind: hide what is expected until review',
                            },
                        ],
                        defaultValue: option('counting_mode_open'),
                    },
                }),
            ],
            createValues: [
                {
                    fieldId: id('field', 'stock_count_state'),
                    value: { source: 'literal', value: option('state_draft') },
                },
                {
                    fieldId: id('field', 'stock_count_kind'),
                    value: { source: 'literal', value: option('kind_initial') },
                },
                // Provisional: Review sets the instant the count speaks for.
                {
                    fieldId: id('field', 'stock_count_counted_at'),
                    value: { source: 'generated', value: 'instant' },
                },
            ],
            lineCreateValues: [
                zero('expected_quantity'),
                zero('counted_quantity'),
                zero('variance_quantity'),
            ],
            lineFields: [
                // Products are chosen, never created here.
                field('stock_count_line_item_id', 'Product', {
                    reference: {
                        queryId: id('query', 'item_list'),
                        getQueryId: id('query', 'item_get'),
                        labelFieldIds: [id('field', 'item_name')],
                        detailFieldIds: [
                            id('field', 'item_sku'),
                            id('field', 'item_base_unit'),
                        ],
                    },
                }),
                // LOT-SERIAL-2: each number of a followed product is a line of its own.
                field('stock_count_line_tracking_number', 'Lot or serial number'),
                field('stock_count_line_physical_quantity', 'Physical count'),
                // The posting kernel takes the product's base unit and no other.
                field('stock_count_line_unit_id', 'Unit', {
                    presentation: {
                        kind: 'derived',
                        referenceFieldId: id('field', 'stock_count_line_item_id'),
                        sourceFieldId: id('field', 'item_base_unit'),
                    },
                }),
            ],
        };
    };
    /**
     * A staged journal (DOCUMENT-POSTING slice 1): kind, currency, date and
     * memo, and its lines -- account code, side and amount. Editable while
     * Draft; Mark ready freezes it, Post is the ledger's confirmed command.
     */
    const journalDraft = () => {
        const field = (name, label, declared = {}) => ({ fieldId: id('field', name), label, ...declared });
        const option = (name) => id('option', name);
        const choice = (options, defaultValue) => ({
            presentation: {
                kind: 'choice',
                options: options.map(([value, label]) => ({ value, label })),
                ...(defaultValue ? { defaultValue } : {}),
            },
        });
        return {
            kind: 'draftDocumentEditor',
            headerLabel: 'Journal draft',
            linesLabel: 'Lines',
            saveDescription: 'Saving keeps the journal as a draft; the books do not change until it is marked ready and posted.',
            saveMode: 'sequential',
            headerFormSurfaceId: id('surface', 'bookkeeping_draft_form'),
            recordSurfaceId: id('surface', 'bookkeeping_draft_detail'),
            lineFormSurfaceId: id('surface', 'bookkeeping_draft_line_form'),
            lineQueryId: id('query', 'bookkeeping_draft_line_list'),
            parentRelationId: id('relation', 'bookkeeping_draft_line_draft'),
            stateFieldId: id('derived_state_field', 'machine.bookkeeping_draft_lifecycle'),
            editableStateIds: [id('state', 'bookkeeping_draft_state_draft')],
            lineNumberFieldId: id('field', 'bookkeeping_draft_line_number'),
            headerFields: [
                // Opening balances post in slice 2; slice 1 offers manual only.
                field('bookkeeping_draft_kind', 'Kind', choice([[option('bookkeeping_draft_kind_manual'), 'Manual']], option('bookkeeping_draft_kind_manual'))),
                field('bookkeeping_draft_currency', 'Currency (CAD, USD, EUR)'),
                field('bookkeeping_draft_date', 'Date'),
                field('bookkeeping_draft_memo', 'Memo', {
                    presentation: { kind: 'multiline' },
                }),
                // REVERSE-1 fix round 3: no Reverse on here. The plain journal has no
                // review card, so Post would refuse it (ledger.reverseOnNeedsReview);
                // only a carded (cost-object) journal may carry the date.
            ],
            lineFields: [
                field('bookkeeping_draft_line_account_code', 'Account code'),
                field('bookkeeping_draft_line_side', 'Side', choice([
                    [option('bookkeeping_draft_line_side_debit'), 'Debit'],
                    [option('bookkeeping_draft_line_side_credit'), 'Credit'],
                ], option('bookkeeping_draft_line_side_debit'))),
                field('bookkeeping_draft_line_amount', 'Amount'),
            ],
        };
    };
    const documents = new Map([
        ['inventory_transaction', stockDocument()],
        ['bookkeeping_draft', journalDraft()],
        ['stock_count', stockCount()],
    ]);
    // A List whose declared query is scoped to exactly one company enters with
    // the caller's authorized company, like the document workspaces do.
    const companyScoped = new Set(queries.flatMap((query) => {
        const scope = query.legalEntityScope;
        return query.queryType === 'list' && scope?.cardinality === 'exactlyOne'
            ? [String(query.queryId)]
            : [];
    }));
    // Line tables belong inside the document that owns them; navigation lists
    // the documents. Each remains a contextual, deep-linkable surface.
    const lineOwners = {
        inventory_transaction_line: 'inventory_transaction',
        stock_count_line: 'stock_count',
        // A journal's lines belong to its draft (DOCUMENT-POSTING).
        bookkeeping_draft_line: 'bookkeeping_draft',
        // Goods held for a record stand with the stock documents.
        reservation: 'inventory_transaction',
        reservation_balance: 'inventory_transaction',
    };
    // A tenant-level child belongs to its master's workspace, such as a
    // customer's ship-to addresses or an item's aliases (CATALOG-EXTRAS); it
    // has no company entry to resolve.
    const masterOwners = {
        item_alias: 'item',
        party_address: 'party',
        // A price list's prices and customers belong to its page (SALES-EXTRAS).
        price_list_entry: 'price_list',
        price_list_assignment: 'price_list',
    };
    return surfaces.map((surface) => {
        const name = String(surface.surfaceId).split(':surface.')[1];
        const role = surface.surfaceRole;
        const local = name.replace(/_(list|detail|form)$/, '');
        const editor = documents.get(local);
        const owner = lineOwners[local] ?? null;
        const master = masterOwners[local] ?? null;
        // A worklist beside another List (the Buying worklist beside Items) is a
        // business destination of its own, entered with the caller's company and
        // authorized by its own query.
        const worklist = role === 'list' && isWorklist(name);
        // An item is shared by every company; its page shows one company's stock
        // and movements, entered like the Posted stock List and authorized by
        // that List's query (INVENTORY-PARITY).
        const stockPage = role === 'record' && local === 'item';
        // A List over shared items read in one company (REPLENISHMENT): listed
        // in another module's group and entered like the Posted stock List.
        const placement = role === 'list' ? worklistPlacement(name) : null;
        // Three Lists read items now; the Items List keeps the item's page and
        // form as their workspace -- the picker, breadcrumb and navigation
        // authority for an item (REPLENISHMENT).
        const itemOwned = role !== 'list' && local === 'item';
        const listQueryId = String(surface.dataSource?.targetId);
        return {
            ...surface,
            ...(editor && role !== 'list' ? { documentEditor: editor } : {}),
            ...(editor && role === 'form'
                ? {
                    slots: surface.slots.map((slot) => ({
                        ...slot,
                        ...(slot.slot === 'commandBar' ? { orderKey: 90 } : {}),
                    })),
                }
                : {}),
            workspace: {
                membership: role === 'list'
                    ? editor ||
                        worklist ||
                        local === 'posted_stock_balance' ||
                        local === 'inventory_value'
                        ? 'operational'
                        : owner || master
                            ? 'contextual'
                            : 'setup'
                    : 'contextual',
                ...(placement
                    ? { navigationModuleId: id('module', placement.navigationModule) }
                    : {}),
                ...(owner || master
                    ? { ownerSurfaceId: id('surface', `${owner ?? master}_list`) }
                    : itemOwned
                        ? { ownerSurfaceId: id('surface', 'item_list') }
                        : {}),
                ...(editor ||
                    owner ||
                    worklist ||
                    stockPage ||
                    local === 'posted_stock_balance' ||
                    local === 'inventory_value' ||
                    (role === 'list' && companyScoped.has(listQueryId))
                    ? {
                        entry: {
                            ...company,
                            authorizationQueryId: id('query', stockPage
                                ? 'posted_stock_balance_list'
                                : (placement?.authorization ?? `${owner ?? local}_list`)),
                        },
                    }
                    : {}),
            },
            // The item's preferred location is chosen from the locations by name;
            // the field keeps the location's id (REPLENISHMENT).
            ...(role === 'form' &&
                local === 'item' &&
                itemReads('item_preferred_location_id')
                ? {
                    form: {
                        kind: 'surfaceForm',
                        schemaVersion: 'v6',
                        references: [
                            {
                                field: id('field', 'item_preferred_location_id'),
                                query: {
                                    kind: 'queryReference',
                                    schemaVersion: 'v6',
                                    targetId: id('query', 'location_list'),
                                },
                                labelField: {
                                    kind: 'fieldReference',
                                    schemaVersion: 'v6',
                                    targetId: id('field', 'location_name'),
                                },
                            },
                        ],
                    },
                }
                : {}),
            ...(role === 'form' && local === 'location' && locationStatus.length
                ? {
                    form: {
                        kind: 'surfaceForm',
                        schemaVersion: 'v6',
                        omit: locationStatus.map((name) => id('field', name)),
                    },
                }
                : {}),
            ...(editor && role === 'list' && DOCUMENT_LIST_LABELS[local]
                ? { label: DOCUMENT_LIST_LABELS[local] }
                : {}),
        };
    });
}
