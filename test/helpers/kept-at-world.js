"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.keptAtRelease = exports.CHANGE = exports.PLACE = void 0;
exports.keptAtDesign = keptAtDesign;
exports.withKeptAt = withKeptAt;
/**
 * MOVE-IN-BOOKS-1 (b): a company whose Equipment is booked by a Visit and is
 * stock, made by Customize's own drafts: its three links are required, what was
 * recorded can be put right, and the place it is kept at may be changed later.
 */
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const strict_1 = __importDefault(require("node:assert/strict"));
const pg_1 = __importDefault(require("pg"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const booking_slot_corrections_js_1 = require("../../packages/customization/src/booking-slot-corrections.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const hire_correct_world_js_1 = require("./hire-correct-world.js");
const engine_press_js_1 = require("./engine-press.js");
const transfer_books_js_1 = require("./transfer-books.js");
const unit_stock_world_js_1 = require("./unit-stock-world.js");
const id = (kind, local) => `${agent_world_js_1.NS}:${kind}.${local}`;
const unit = id('entity', 'custom_equipment');
const visit = id('entity', 'custom_visit');
const link = (name) => id('relation', `custom_equipment_${name}`);
exports.PLACE = link('available_at');
exports.CHANGE = id('operation', 'custom_equipment_available_at_change_place');
/** The drafts, one after the other; `changes` false: the place stays fixed. */
function keptAtDesign(changes = true) {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const chain = [];
    const apply = (more) => {
        chain.push(...more);
        const result = (0, index_js_1.applyCustomizationPatches)(base, chain, undefined, true);
        strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
        return result.authored;
    };
    const type = (label) => ({
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
    });
    let app = apply([
        type('Equipment'),
        ...[
            ['Stock item', 'item'],
            ['Available at', 'location'],
            ['Out at', 'location'],
        ].map(([label, target]) => ({
            kind: 'addLink',
            entity: unit,
            label,
            target: id('entity', target),
            required: true,
        })),
        type('Visit'),
    ]);
    const resources = (0, index_js_1.bookableResourceTargets)(app);
    const resource = (0, index_js_1.draftBookableResource)(resources, {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: unit },
    });
    const slot = (0, index_js_1.draftBookingSlot)(resources, (0, index_js_1.bookingOwnerTargets)(app), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: visit,
            resourceEntityId: unit,
            role: 'equipment',
            roleLabel: 'Equipment',
            fulfilment: 'tracked',
            maxBackdateDays: 5,
        },
    }, [resource]);
    app = apply([resource, slot]);
    app = apply([
        (0, booking_slot_corrections_js_1.draftSlotCorrections)((0, booking_slot_corrections_js_1.slotCorrectionsTargets)(app), {
            action: 'allowCorrections',
            slotId: slot.slotId,
        }),
    ]);
    const stocked = (0, index_js_1.draftSlotStock)((0, index_js_1.slotStockTargets)(app), {
        action: 'linkStock',
        slotId: slot.slotId,
        item: link('stock_item'),
        location: exports.PLACE,
        outLocation: link('out_at'),
        ...(changes && { placeChanges: true }),
    });
    // The button the change brings, written into it as Save does.
    const next = apply(stocked);
    chain.splice(-stocked.length);
    app = apply(stocked.map((one) => (0, index_js_1.withEngineButtons)(one, app, next)));
    return { ...app, package: base.package };
}
const keptAtRelease = (changes = true) => {
    const authored = keptAtDesign(changes);
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
};
exports.keptAtRelease = keptAtRelease;
async function withKeptAt(name, run) {
    await (0, agent_world_js_1.withAgentWorlds)(name, async (worlds) => {
        const world = await worlds.fresh(name, (0, exports.keptAtRelease)());
        const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
        try {
            await run(await keptAt(world, admin));
        }
        finally {
            await admin.end();
            await world.close();
        }
    });
}
async function keptAt(world, admin) {
    const u = await (0, unit_stock_world_js_1.unitStockWorld)(world, admin, {
        role: 'equipment',
        values: {},
    });
    const draft = (0, transfer_books_js_1.transfers)({ world, ns: `${agent_world_js_1.NS}:` });
    const { correct } = (0, hire_correct_world_js_1.corrector)(world, 'custom_visit', 'equipment');
    const post = async (step) => {
        const done = await world.invoke('inventory_transaction_post', {
            recordId: step.recordId,
            expectedRevision: 1,
        });
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    };
    const item = async (tracking) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const made = await world.invoke('item_create', {
            recordId,
            relations: {},
            values: {
                [id('field', 'item_sku')]: `S-${recordId.slice(0, 8)}`,
                [id('field', 'item_name')]: 'Pump',
                [id('field', 'item_base_unit')]: 'EA',
                ...(tracking && {
                    [id('field', 'item_tracking')]: id('option', `item_tracking_${tracking}`),
                }),
            },
        });
        strict_1.default.equal(made.outcome, 'succeeded');
        return recordId;
    };
    /** So many pieces of an item found at a place, under a number if it has one. */
    const found = async (of, at, quantity, number) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const now = new Date().toISOString();
        await world.create('inventory_transaction', {
            actor_id: 'fixture',
            recorded_at: now,
            source_id: recordId,
            source_type: 'inventoryTransaction',
            state: id('option', 'inventory_transaction_state_draft'),
            effective_at: now,
            reason_code: 'SETUP',
            reason_narrative: 'Found',
            type: id('option', 'inventory_transaction_type_adjustment'),
        }, {}, recordId);
        await world.create('inventory_transaction_line', {
            item_id: of,
            [quantity.startsWith('-') ? 'from_location_id' : 'to_location_id']: at,
            line_number: '1',
            quantity,
            unit_id: 'EA',
            ...(number && { tracking_number: number }),
        }, { transaction: recordId });
        await post({ recordId });
    };
    const equipment = async (name, of, from, out) => (await world.create('custom_equipment', { name }, { stock_item: of, available_at: from, out_at: out })).recordId;
    /** Two yards, a place for what is out, and `count` units of an item with
     * their pieces in the first yard. */
    const yard = async (count, tracking) => {
        const [main, second, out] = [
            await u.location('Main'),
            await u.location('Second'),
            await u.location('Out'),
        ];
        const of = await item(tracking);
        const units = [];
        const numbers = Array.from({ length: count }, (_, i) => tracking === 'unit' ? `N-${of.slice(0, 4)}-${String(i)}` : 'LOT-1');
        for (const number of numbers)
            units.push(await equipment(tracking ? number : `P-${number}`, of, main, out));
        if (tracking)
            for (const number of numbers)
                await found(of, main, '1', number);
        else if (count)
            await found(of, main, String(count));
        const at = async () => [
            await u.onHand(main, of),
            await u.onHand(second, of),
            await u.onHand(out, of),
        ];
        const transferDraft = (from, to, number) => draft([{ item: of, from, to, ...(number && { number }) }]);
        return {
            main,
            second,
            out,
            item: of,
            units,
            numbers,
            at,
            transferDraft,
            transfer: async (from, to, number) => post(await transferDraft(from, to, number)),
        };
    };
    const change = async (recordId, target, company = agent_world_js_1.COMPANY) => {
        const input = {
            recordId,
            expectedRevision: (await world.read('custom_equipment', recordId))
                .revision,
            target,
        };
        const { entry, operationGateway, operationMediation } = world.runtime;
        return entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: exports.CHANGE,
            input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: operationMediation.issueConfirmationGrant(view, exports.CHANGE, input),
        }, operationMediation.issueInvocation(view, 'UI', company)));
    };
    const keptAtOf = async (recordId) => {
        const relation = u.storage.relations.find((r) => r.relationId === exports.PLACE);
        const { rows } = await admin.query(`SELECT ${pg_1.default.escapeIdentifier(relation.relationColumn.physicalName)}::text AS place FROM ${u.table('custom_equipment')} WHERE record_id=$1`, [recordId]);
        return rows[0].place;
    };
    /** The record's own page, read and pressed as a browser does it. */
    const pageOf = (recordId) => {
        const url = new URL('http://app.test/');
        url.searchParams.set('surface', id('surface', 'custom_equipment_detail'));
        url.searchParams.set('record', recordId);
        url.searchParams.set(id('parameter', 'custom_equipment_get_legal_entity_scope'), agent_world_js_1.COMPANY);
        const path = url.pathname + url.search;
        url.searchParams.set('surface', id('surface', 'custom_equipment_form'));
        const form = url.pathname + url.search;
        const as = { headers: { cookie: 'northstar-demo-actor=manager' } };
        const post = (form) => world.runtime.entry.run(as, (view) => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, path, form, world.runtime));
        const shown = async (at) => (await world.runtime.entry.run(as, (view) => (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, at, world.runtime))).html;
        return {
            page: () => shown(path),
            editForm: () => shown(form),
            /** Reviewed, then confirmed: the last answer, and what was asked. */
            choose: async (newPlace) => {
                const { asked, done } = await (0, engine_press_js_1.pressOnPage)(async (form) => {
                    const { statusCode, html } = await post(form);
                    return { status: statusCode, html };
                }, (0, engine_press_js_1.placedButton)('changeLink', 'custom_equipment', 'detail'), { link: exports.PLACE, to: newPlace });
                return [done.status, done.html, asked.html];
            },
        };
    };
    return {
        pageOf,
        ...u,
        world,
        admin,
        post,
        found,
        equipment,
        yard,
        change,
        keptAtOf,
        correct,
    };
}
