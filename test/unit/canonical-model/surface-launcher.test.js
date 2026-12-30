"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const use_orders_design_js_1 = require("../../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../../packages/canonical-model/src/index.js");
const ns = 'northstar.app';
const warehouse = `${ns}:surface.inventory_warehouse`;
const id = (kind, local) => `${ns}:${kind}.${local}`;
(0, node_test_1.default)("INTERACT-1 queue previews use the listed entity's active record page", () => {
    const app = application();
    const today = surfaceOf(app, id('surface', 'inventory_today')).launcher;
    strict_1.default.equal(today.tiles[0]?.preview?.recordSurface, id('surface', 'purchase_order_detail'));
    (0, index_js_1.normalizeApplicationPackage)(app);
    strict_1.default.match(refused((value) => {
        const launcher = surfaceOf(value, id('surface', 'inventory_today'))
            .launcher;
        launcher.tiles[0].preview.recordSurface = id('surface', 'sales_order_detail');
    }), /a queue preview opens an active record page of its listed entity/u);
});
(0, node_test_1.default)('INTERACT-1 saveThen binds an active operation of the editor document', () => {
    const app = application();
    const form = surfaceOf(app, id('surface', 'purchase_order_form'));
    const editor = form.documentEditor;
    strict_1.default.equal(editor.saveThen.operationId, id('operation', 'purchase_order_release'));
    (0, index_js_1.normalizeApplicationPackage)(app);
    strict_1.default.match(refused((value) => {
        const other = surfaceOf(value, id('surface', 'purchase_order_form'))
            .documentEditor;
        other.saveThen.operationId = id('operation', 'sales_order_release');
    }), /saveThen requires one active document operation and declared scalar record arguments/u);
});
function application() {
    return structuredClone((0, use_orders_design_js_1.ordersDesign)());
}
function surfaceOf(app, surfaceId) {
    return app.surfaces.find((value) => value.surfaceId === surfaceId);
}
function launcherOf(app) {
    return surfaceOf(app, warehouse).launcher;
}
(0, node_test_1.default)('INTERACT-1 picker details name readable prices and existing stock figures', () => {
    const app = application();
    (0, index_js_1.normalizeApplicationPackage)(app);
    const editor = surfaceOf(app, id('surface', 'sales_order_form'))
        .documentEditor;
    const product = editor.lineFields.find((field) => field.reference?.details);
    strict_1.default.ok(product.reference?.details?.values.some((value) => value.label === 'Available'));
    strict_1.default.match(refused((candidate) => {
        const entry = surfaceOf(candidate, id('surface', 'sales_order_form'))
            .documentEditor;
        const reference = entry.lineFields.find((field) => field.reference?.details).reference;
        reference.details.listSurfaceId = id('surface', 'sales_order_list');
    }), /picker details require/u);
    strict_1.default.match(refused((candidate) => {
        const entry = surfaceOf(candidate, id('surface', 'sales_order_form'))
            .documentEditor;
        const detail = entry.lineFields.find((field) => field.reference?.details)
            .reference.details.values[0];
        detail.fieldId = id('field', 'unread_price');
    }), /picker details require/u);
});
/** The refusal's reasons, or a failure when the declaration is accepted. */
function refused(mutate) {
    const app = application();
    mutate(app);
    try {
        (0, index_js_1.normalizeApplicationPackage)(app);
    }
    catch (error) {
        strict_1.default.ok(error instanceof index_js_1.CanonicalModelError, String(error));
        return error.diagnostics.map((diagnostic) => diagnostic.rule).join(' ');
    }
    strict_1.default.fail('the declaration was accepted');
}
(0, node_test_1.default)('WAREHOUSE-MODE, frozen design: the Warehouse is a launcher Task in navigation, its tiles open declared List views and its scan opens documents by number, then items by SKU', () => {
    const normalized = (0, index_js_1.normalizeApplicationPackage)((0, use_orders_design_js_1.ordersDesign)());
    const surface = normalized.surfaces.find((value) => value.surfaceId === warehouse);
    strict_1.default.equal(surface.archetype, 'task');
    strict_1.default.equal(surface.label, 'Warehouse');
    strict_1.default.equal(surface.dataSource.targetId, id('query', 'inventory_movement_on_hand'));
    const workspace = index_js_1.SurfaceWorkspaceSchema.parse('workspace' in surface && surface.workspace);
    strict_1.default.equal(workspace.membership, 'operational');
    strict_1.default.equal(workspace.entry?.authorizationQueryId, id('query', 'posted_stock_balance_list'));
    const launcher = index_js_1.SurfaceLauncherSchema.parse('launcher' in surface && surface.launcher);
    strict_1.default.deepEqual(launcher.tiles.map((tile) => [tile.label, tile.surface, tile.view]), [
        [
            'Receive',
            id('surface', 'expected_receipt_list'),
            id('list_view', 'expected_receipt_list_to_receive'),
        ],
        [
            'Put away',
            id('surface', 'inventory_transaction_list'),
            id('list_view', 'inventory_transaction_list_transfers'),
        ],
        [
            'Pick and ship',
            id('surface', 'sales_order_list'),
            id('list_view', 'sales_order_list_to_ship'),
        ],
    ]);
    // Documents by their numbers first, in this order, then items by SKU; a
    // stock count waits for STOCK-COUNTS, so it has no tile or target.
    strict_1.default.deepEqual(launcher.scan?.targets.map((target) => [target.query, target.surface]), [
        'purchase_order',
        'sales_order',
        'goods_receipt',
        'shipment',
        'inventory_transaction',
        'item',
    ].map((local) => [
        id('query', `${local}_resolve`),
        id('surface', `${local}_detail`),
    ]));
    // The on-hand lookup it reads stays the contextual lookup it was.
    const lookup = normalized.surfaces.find((value) => value.surfaceId === id('surface', 'inventory_on_hand_lookup'));
    strict_1.default.equal(index_js_1.SurfaceWorkspaceSchema.parse('workspace' in lookup && lookup.workspace)
        .membership, 'contextual');
    strict_1.default.equal('launcher' in lookup, false);
});
(0, node_test_1.default)('WAREHOUSE-MODE: a launcher is refused by name off a Task, over an undeclared List view, or with a scan target that cannot open exactly one record of its entity', () => {
    // Only a Task launches; only a launcher Task is a navigation member.
    strict_1.default.match(refused((app) => {
        const list = surfaceOf(app, id('surface', 'inventory_transaction_list'));
        list.launcher = surfaceOf(app, warehouse).launcher;
    }), /a launcher belongs to a Task surface/u);
    strict_1.default.match(refused((app) => {
        const lookup = surfaceOf(app, id('surface', 'inventory_on_hand_lookup'));
        lookup.workspace = { membership: 'operational' };
    }), /navigation members must be Lists or launcher Tasks/u);
    // Tiles: unique, each an active declared List, at a view it declares.
    strict_1.default.match(refused((app) => {
        const launcher = launcherOf(app);
        launcher.tiles[1].tileId = launcher.tiles[0].tileId;
    }), /launcher tile ids must be unique/u);
    for (const target of [
        id('surface', 'item_detail'),
        id('surface', 'inventory_period_lock_list'),
        id('surface', 'missing_list'),
    ])
        strict_1.default.match(refused((app) => {
            const tile = launcherOf(app).tiles[0];
            tile.surface = target;
            delete tile.view;
        }), /a launcher tile opens an active declared List/u, target);
    strict_1.default.match(refused((app) => {
        launcherOf(app).tiles[0].view = id('list_view', 'sales_order_list_to_ship');
    }), /a launcher tile's view is one its List declares/u);
    // Scan targets: an active resolve query with an identifier key, opening a
    // record page of the same entity, one target per entity.
    for (const query of [
        id('query', 'item_list'),
        // Its only key is advisory: a label, never an exact code.
        id('query', 'party_address_resolve'),
    ])
        strict_1.default.match(refused((app) => {
            launcherOf(app).scan.targets[5].query = query;
        }), /a scan target resolves an exact identifier through an active resolve query/u, query);
    for (const page of [
        id('surface', 'sales_order_detail'),
        id('surface', 'purchase_order_list'),
    ])
        strict_1.default.match(refused((app) => {
            launcherOf(app).scan.targets[0].surface = page;
        }), /a scan target opens a record page of the entity it resolves/u, page);
    strict_1.default.match(refused((app) => {
        const targets = launcherOf(app).scan.targets;
        targets.push({ ...targets[0] });
    }), /launcher scan targets \(one per entity\) must be unique/u);
});
(0, node_test_1.default)('WAREHOUSE-MODE, frozen design: the period lock page offers Close and Reopen as its own operations, Reopen only while a period is closed', () => {
    const normalized = (0, index_js_1.normalizeApplicationPackage)((0, use_orders_design_js_1.ordersDesign)());
    const page = normalized.surfaces.find((value) => value.surfaceId === id('surface', 'inventory_period_lock_detail'));
    const composition = index_js_1.SurfaceCompositionSchema.parse('composition' in page && page.composition);
    strict_1.default.deepEqual(page.slots.map((slot) => slot.slot), [
        'breadcrumb',
        'titleStatus',
        'commandBar',
        'sections',
        'childTables',
        'keyFacts',
    ]);
    const closedThrough = id('field', 'inventory_period_lock_closed_through');
    strict_1.default.deepEqual(composition.actions.map((action) => ({
        label: action.label,
        inputs: action.inputs.map((input) => [
            input.label,
            input.type,
            input.required,
        ]),
        operations: action.steps.map((step) => step.operation.targetId),
        conditions: action.conditions,
    })), [
        {
            label: 'Close period through',
            inputs: [['Close through', 'instant', true]],
            operations: [id('operation', 'advance_period_lock')],
            conditions: [],
        },
        {
            label: 'Reopen to',
            inputs: [['Reopen to', 'instant', true]],
            operations: [id('operation', 'reopen_period')],
            conditions: [
                {
                    value: { source: 'record', field: closedThrough },
                    operator: 'notEquals',
                    compare: null,
                },
            ],
        },
    ]);
});
(0, node_test_1.default)('LOOK-1: icons come from the closed set on a module, a destination and a queue', () => {
    const app = application();
    const today = app.surfaces.find((surface) => surface.surfaceId === id('surface', 'inventory_today'));
    const launcher = today.launcher;
    // Accepted as the composed application declares them.
    strict_1.default.deepEqual(launcher.tiles.map((tile) => tile.icon), ['inbox', 'truck', 'invoice', 'alert']);
    strict_1.default.equal(today.workspace.icon, 'home');
    const modules = app.modules;
    strict_1.default.ok(modules.every((module) => typeof module.icon === 'string'));
    (0, index_js_1.normalizeApplicationPackage)(app);
    // A name outside the set is refused wherever it is declared.
    strict_1.default.equal(index_js_1.SurfaceLauncherSchema.safeParse({
        ...launcher,
        tiles: [{ ...launcher.tiles[0], icon: 'rocket' }],
    }).success, false);
    strict_1.default.equal(index_js_1.SurfaceWorkspaceSchema.safeParse({
        ...today.workspace,
        icon: 'rocket',
    }).success, false);
    const unknownModuleIcon = application();
    unknownModuleIcon.modules[0].icon = 'rocket';
    strict_1.default.throws(() => (0, index_js_1.normalizeApplicationPackage)(unknownModuleIcon), index_js_1.CanonicalModelError);
    // Absent, the key is absent: an undeclared icon falls back in the renderer.
    const plain = application();
    delete plain.modules[0].icon;
    (0, index_js_1.normalizeApplicationPackage)(plain);
});
(0, node_test_1.default)('LOOK-1 round 2: More details never hides a required field; a date-only entry is a UTC date-time', () => {
    const editorFields = (app) => app.surfaces.find((surface) => surface.surfaceId === id('surface', 'purchase_order_form')).documentEditor.headerFields;
    const field = (app, local) => editorFields(app).find((value) => value.fieldId === id('field', `purchase_order_${local}`));
    // Accepted as declared: the expected date behind More details, the order
    // date entered as a day.
    const app = application();
    strict_1.default.equal(field(app, 'expected_date').disclosure, 'more');
    strict_1.default.equal(field(app, 'order_date').dateOnly, true);
    (0, index_js_1.normalizeApplicationPackage)(app);
    // The vendor is required: never behind More details.
    const hidden = application();
    field(hidden, 'supplier_party_id').disclosure = 'more';
    strict_1.default.throws(() => (0, index_js_1.normalizeApplicationPackage)(hidden), (error) => error instanceof index_js_1.CanonicalModelError &&
        /a required field is never behind More details/u.test(JSON.stringify(error.diagnostics)));
    // A text field is not a date-time.
    const notDate = application();
    field(notDate, 'notes').dateOnly = true;
    strict_1.default.throws(() => (0, index_js_1.normalizeApplicationPackage)(notDate), (error) => error instanceof index_js_1.CanonicalModelError &&
        /a date-only entry is a UTC date-time field/u.test(JSON.stringify(error.diagnostics)));
});
