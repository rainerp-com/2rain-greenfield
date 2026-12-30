"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.VISIT_LINES = exports.UNIT_LINKS = exports.MOVE_PERMISSION = exports.MOVE = exports.RETURN = exports.START = void 0;
exports.unitStockDefinition = unitStockDefinition;
exports.unitStockRelease = unitStockRelease;
exports.costedUnitStock = costedUnitStock;
/**
 * UNIT-STOCK-1 slice 1: a compiled fixture release whose Visit books one
 * Equipment unit in a tracked "Rental unit" role, and that unit is also stock.
 * The role and both record types come from the Customize members; the stock
 * declaration is authored here because its form and drafter are slice 2.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const booking_rule_fixture_js_1 = require("./booking-rule-fixture.js");
const document_stock_fixture_js_1 = require("./document-stock-fixture.js");
const line_stock_fixture_js_1 = require("./line-stock-fixture.js");
const id = (kind, local) => `northstar.app:${kind}.${local}`;
exports.START = id('operation', 'custom_visit_rental_start');
exports.RETURN = id('operation', 'custom_visit_rental_return');
exports.MOVE = id('operation', 'custom_equipment_move_stock');
exports.MOVE_PERMISSION = id('permission', 'custom_equipment_move_stock');
exports.UNIT_LINKS = {
    item: id('relation', 'custom_equipment_stock_item'),
    location: id('relation', 'custom_equipment_available_at'),
    outLocation: id('relation', 'custom_equipment_out_at'),
};
/**
 * The Visit also takes stock on its own lines ("Take from stock" and "Put
 * back") and holds it from Start on: the one record both sides of a lock order
 * race on the same item.
 */
exports.VISIT_LINES = 'custom_visit_lines';
const visitTakesStock = () => [
    {
        kind: 'addLineTable',
        entity: booking_rule_fixture_js_1.visitId,
        label: 'Lines',
        fields: [
            { label: 'Description', type: 'text' },
            { label: 'Qty', type: 'decimal', scale: 2 },
        ],
    },
    ...[
        { label: 'Item', target: id('entity', 'item') },
        { label: 'Take from', target: id('entity', 'location') },
    ].map((link) => ({
        kind: 'addLink',
        entity: id('entity', exports.VISIT_LINES),
        ...link,
    })),
    {
        kind: 'declareLifecycle',
        entity: booking_rule_fixture_js_1.visitId,
        initial: 'Planned',
        states: [
            { label: 'Planned' },
            { label: 'Started', role: 'inProgress' },
            { label: 'Cancelled', role: 'blocked' },
        ],
        transitions: [
            { label: 'Begin', from: 'Planned', to: 'Started' },
            { label: 'Cancel', from: 'Started', to: 'Cancelled' },
        ],
    },
    {
        kind: 'declareLineStock',
        schemaVersion: 'v6',
        recordType: booking_rule_fixture_js_1.visitId,
        lines: id('relation', `${exports.VISIT_LINES}_parent`),
        noun: 'parts',
        item: id('relation', `${exports.VISIT_LINES}_item`),
        quantity: id('field', `${exports.VISIT_LINES}_qty`),
        location: {
            on: 'line',
            link: id('relation', `${exports.VISIT_LINES}_take_from`),
        },
        take: { when: 'button' },
        costing: 'quantityOnly',
        hold: {
            on: [id('operation', 'custom_visit_action_begin')],
            releaseOn: [id('operation', 'custom_visit_action_cancel')],
        },
    },
].map(line_stock_fixture_js_1.parse);
/** The authored definition, before any mutation a compile test makes. */
function unitStockDefinition(linked = true, itemRole = false, takesStock = false, 
/** BATCH-266: more choices on the unit's role, made with it. */
more = []) {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const chain = (0, booking_rule_fixture_js_1.bookingRuleChain)(base);
    const before = (0, index_js_1.applyCustomizationPatches)(base, chain);
    strict_1.default.equal(before.status, 'applied');
    const a = before.authored;
    const slot = (0, index_js_1.draftBookingSlot)((0, index_js_1.bookableResourceTargets)(a), (0, index_js_1.bookingOwnerTargets)(a), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: booking_rule_fixture_js_1.visitId,
            resourceEntityId: booking_rule_fixture_js_1.equipmentId,
            role: 'rental',
            roleLabel: 'Rental unit',
            fulfilment: 'tracked',
            maxBackdateDays: 1,
        },
    }, [chain.at(-2)]);
    // The stocked item is itself bookable, by the same record, in a role that is
    // tracked as the unit's is and linked to no stock.
    const items = () => {
        const resource = (0, index_js_1.draftBookableResource)((0, index_js_1.bookableResourceTargets)(a), {
            kind: 'declareBookableResource',
            bookableResource: { action: 'declare', entityId: id('entity', 'item') },
        });
        return [
            resource,
            (0, index_js_1.draftBookingSlot)((0, index_js_1.bookableResourceTargets)(a), (0, index_js_1.bookingOwnerTargets)(a), {
                kind: 'declareBookingSlot',
                bookingSlot: {
                    action: 'declare',
                    ownerEntityId: booking_rule_fixture_js_1.visitId,
                    resourceEntityId: id('entity', 'item'),
                    role: 'spare',
                    roleLabel: 'Spare part',
                    fulfilment: 'tracked',
                    maxBackdateDays: 1,
                },
            }, [resource]),
        ];
    };
    const result = (0, index_js_1.applyCustomizationPatches)(base, [
        ...chain,
        slot,
        ...more,
        ...(itemRole ? items() : []),
        ...(takesStock ? visitTakesStock() : []),
    ]);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 600));
    const app = result.authored;
    app.package = base.package;
    const find = (collection, key, value) => {
        const found = app[collection].find((r) => r[key] === value);
        strict_1.default.ok(found, value);
        return found;
    };
    const pattern = app.relations.find((r) => r.ownership === 'reference' && r.required === true);
    for (const [index, [role, relationId]] of Object.entries(exports.UNIT_LINKS).entries())
        app.relations.push({
            ...structuredClone(pattern),
            relationId,
            orderKey: 700 + index,
            sourceEntity: { ...pattern.sourceEntity, targetId: booking_rule_fixture_js_1.equipmentId },
            targetEntity: {
                ...pattern.targetEntity,
                targetId: id('entity', role === 'item' ? 'item' : 'location'),
            },
        });
    // The unit's editor has no picker for the three links (slice 2 adds them).
    for (const surface of app.surfaces)
        if (surface.documentEditor?.parentRelationId?.includes('custom_equipment'))
            delete surface.documentEditor;
    if (!linked)
        return app;
    const start = find('operations', 'operationId', exports.START);
    const back = find('operations', 'operationId', exports.RETURN);
    const post = find('operations', 'operationId', id('operation', 'inventory_transaction_post'));
    app.permissions.push({
        ...structuredClone(find('permissions', 'permissionId', id('permission', 'inventory_transaction_post'))),
        permissionId: exports.MOVE_PERMISSION,
        label: 'Move equipment stock',
        resource: { ...pattern.targetEntity, targetId: booking_rule_fixture_js_1.equipmentId },
    });
    // The unit has no lifecycle state to compare: its booking is the guard.
    const { precondition: _state, ...pressed } = structuredClone(post);
    void _state;
    app.operations.push({
        ...pressed,
        operationId: exports.MOVE,
        module: structuredClone(start.module),
        permission: { ...post.permission, targetId: exports.MOVE_PERMISSION },
        label: 'Move equipment stock',
        readBack: {
            ...post.readBack,
            targetId: id('query', 'custom_equipment_get'),
        },
        documentPosting: {
            bindingVersion: 'documentStock/v6',
            engine: 'northstar.inventory:capability.posting',
            effect: 'transfer',
            costing: 'quantityOnly',
            header: { entity: booking_rule_fixture_js_1.equipmentId },
            roles: { ...exports.UNIT_LINKS },
            options: {},
            custody: {
                slotId: start.booking.slotId,
                out: exports.START,
                back: exports.RETURN,
            },
        },
    });
    start.booking.stock = { operationId: exports.MOVE };
    back.booking.stock = { operationId: exports.MOVE };
    return app;
}
function unitStockRelease(app = unitStockDefinition(), previous = (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')) {
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)(previous, app, (0, apply_js_1.customPermissionBindings)(app));
}
/**
 * The same link beside a costed "take from stock" and its full return, with the
 * item itself bookable by the same record, whose own lines also take stock.
 * `after` is the release that follows:
 * the same application with the unit's role no longer linked to stock.
 */
function costedUnitStock(books) {
    const definition = (linked, places = false) => {
        const app = unitStockDefinition(linked, true, true);
        // UNIT-STOCK-2: the supplied receipt also books its cost, as a company in
        // stock accounting needs (`withReceiptBooks`, given by the caller: its
        // file starts databases and this one is also read by a unit test);
        // `places` swaps the unit's two locations.
        if (books)
            app.operations = books(app).operations;
        if (places) {
            const { roles } = app.operations.find((o) => o.operationId === exports.MOVE).documentPosting;
            [roles.location, roles.outLocation] = [roles.outLocation, roles.location];
        }
        const take = (0, document_stock_fixture_js_1.addValuedIssue)(app);
        const back = (0, document_stock_fixture_js_1.addFullReturn)({ app, block: take.block, operation: take.operation }, take.name);
        back.block.bindingVersion = 'documentStock/v3';
        back.block.costing = 'movingAverage';
        return { app, take, back };
    };
    const { app, take, back } = definition(true);
    const release = unitStockRelease(app);
    const after = () => unitStockRelease(definition(false).app, release);
    const swapped = () => unitStockRelease(definition(true, true).app, release);
    return { app, release, after, swapped, take, back };
}
