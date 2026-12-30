"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-279 (estimate 376 s)
/**
 * UNIT-LINK-LATER-1: a record type already in use, with records and with links
 * that may be empty, becomes stock through the Customize screen of a running
 * application. A unit whose links were filled in afterwards ("Set link") goes
 * out and comes back with its stock; one that left before the change returns
 * without any; one with an empty link is refused in words, at the review and at
 * the press, before its booking or any stock changes.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = require("node:test");
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const booked_stock_read_js_1 = require("../../packages/postgres-provider/src/booked-stock-read.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
const [unitType, visitType] = ['equipment', 'visit'].map((local) => `${agent_world_js_1.NS}:entity.custom_${local}`);
const link = (name) => `${agent_world_js_1.NS}:relation.custom_equipment_${name}`;
const LINKS = ['stock_item', 'available_at', 'out_at'];
/** One type that books the other, with hand-over and return tracked. */
function trackedBooking(targets) {
    const resources = targets.bookableResources ?? [];
    const resource = (0, index_js_1.draftBookableResource)(resources, {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: unitType },
    });
    const slot = (0, index_js_1.draftBookingSlot)(resources, targets.bookingOwners ?? [], {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: visitType,
            resourceEntityId: unitType,
            role: 'equipment',
            roleLabel: 'Equipment',
            fulfilment: 'tracked',
        },
    }, [resource]);
    return { kind: 'changeSet', patches: [resource, slot] };
}
/** The application both types are in use in: three links that may be empty,
 * each with its "Set link" operation. */
function typesInUse() {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const apply = (chain) => {
        const result = (0, index_js_1.applyCustomizationPatches)(base, chain, undefined, true);
        strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
        return result.authored;
    };
    const types = [
        ...['Equipment', 'Visit'].map((label) => ({
            kind: 'addRecordType',
            label,
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text' }],
        })),
        ...[
            ['Stock item', 'item'],
            ['Available at', 'location'],
            ['Out at', 'location'],
        ].map(([label, target]) => ({
            kind: 'addLink',
            entity: unitType,
            label,
            target: `${agent_world_js_1.NS}:entity.${target}`,
            required: false,
        })),
    ];
    const authored = apply(types);
    authored.package = base.package;
    // As test/helpers/link-set-fixture.ts: no Customize change makes these yet.
    const operations = authored.operations;
    const update = structuredClone(operations.find((o) => o.operationId === `${agent_world_js_1.NS}:operation.custom_equipment_update`));
    delete update.precondition;
    for (const name of LINKS)
        operations.push({
            ...structuredClone(update),
            operationId: `${agent_world_js_1.NS}:operation.custom_equipment_set_${name}`,
            label: 'Set link',
            confirmation: 'humanRequired',
            effect: {
                entity: update.effect.entity,
                kind: 'setRelationEffect',
                relationId: link(name),
                schemaVersion: update.effect.schemaVersion,
            },
        });
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
}
(0, node_test_1.test)('a type in use, whose links may be empty, is linked to stock on the Customize screen; an empty link is refused before anything is booked out', async () => {
    await (0, agent_world_js_1.withAgentWorlds)('unit-link-later', async (worlds) => {
        const world = await worlds.fresh('unit-link', typesInUse());
        const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
        const opened = await (0, composition_root_js_1.openCustomizeService)({
            databaseUrl: world.databaseUrl,
            tenantSlug: world.tenantSlug,
            compiledApplication: world.compiledApplication,
        });
        try {
            const { service } = opened;
            const publish = async (patchId) => {
                await service.approve(patchId);
                await service.activate(patchId);
            };
            const booking = await service.draft(trackedBooking((await service.targets())), 'visualBuilder');
            strict_1.default.ok(booking.status === 'drafted', JSON.stringify(booking));
            await publish(booking.patchId);
            const made = { role: 'equipment', values: {} };
            let u = await (0, unit_stock_world_js_1.unitStockWorld)(world, admin, made);
            const [from, out] = [
                await u.location('Yard'),
                await u.location('Out with customers'),
            ];
            const place = { from, out };
            await (0, arrange_js_1.openingStock)(world, u.item, from, '3');
            const targets = {
                stock_item: u.item,
                available_at: from,
                out_at: out,
            };
            const make = async (name) => (await world.create('custom_equipment', { name })).recordId;
            const setLink = async (recordId, name, target) => {
                const operationId = `${agent_world_js_1.NS}:operation.custom_equipment_set_${name}`;
                const input = {
                    recordId,
                    expectedRevision: (await world.read('custom_equipment', recordId))
                        .revision,
                    target,
                };
                const { entry, operationGateway, operationMediation } = world.runtime;
                const done = await entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => operationGateway.invoke(view, {
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId,
                    input,
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                    confirmationGrant: operationMediation.issueConfirmationGrant(view, operationId, input),
                }, 
                // A link is changed in the record's own company.
                operationMediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY)));
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            };
            const fill = async (recordId) => {
                for (const name of LINKS)
                    await setLink(recordId, name, targets[name]);
            };
            // Records exist, with every link empty; one of them is already out.
            const [filled, empty, away] = [
                await make('Filled in later'),
                await make('Never filled in'),
                await make('Out before the change'),
            ];
            const before = await u.confirmedVisit(away);
            const left = await before.handOver();
            await fill(filled);
            await fill(away);
            // The owner links the booking to stock on the screen.
            const screen = (form) => (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', form);
            const catalog = (await service.targets()).bookingSlotStock ?? [];
            strict_1.default.equal(catalog.length, 1);
            strict_1.default.equal(catalog[0].problem, undefined);
            const review = await screen({
                action: 'draft',
                kind: 'addBookingSlotTasks',
                slotId: catalog[0].slotId,
                stockAction: 'linkStock',
                stockItem: link('stock_item'),
                stockLocation: link('available_at'),
                stockOutLocation: link('out_at'),
            });
            strict_1.default.match(review.html, /An? Equipment with an empty “Stock item” or “Available at” or “Out at” cannot be handed over until it is filled in\./u);
            strict_1.default.match(review.html, /already handed over when this goes live is not moved/u);
            const drafted = (await service.status()).patches.find((p) => p.state === 'drafted');
            strict_1.default.ok(drafted, 'the screen drafted no change');
            await publish(drafted.patchId);
            // Read again: only the release that is live now has the stock plan.
            u = await (0, unit_stock_world_js_1.unitStockWorld)(world, admin, made);
            // Filled in: out with its stock, and back.
            const v = await u.confirmedVisit(filled);
            const sent = await v.handOver();
            strict_1.default.deepEqual(await u.sides(place), [2, 1]);
            await v.giveBack(sent.revision);
            strict_1.default.deepEqual(await u.sides(place), [3, 0]);
            // It left before the change: it comes back, and moves no stock.
            strict_1.default.equal(await u.review(before.visit, 'return', before.bookingId), null);
            await before.giveBack(left.revision);
            strict_1.default.equal((await u.booked(before.bookingId)).state, 'returned');
            strict_1.default.deepEqual(await u.transfers(before.bookingId), []);
            strict_1.default.deepEqual(await u.sides(place), [3, 0]);
            // Each empty link is named, at the review and at the press. The booking
            // stays as it was, and no stock moves.
            const w = await u.confirmedVisit(empty);
            const args = { bookingId: w.bookingId, bookingRevision: w.revision };
            const claimed = { stockItem: u.item, stockFrom: from, stockTo: out };
            const unmoved = async () => {
                strict_1.default.deepEqual(await u.booked(w.bookingId), {
                    state: 'confirmed',
                    revision: w.revision,
                });
                strict_1.default.deepEqual(await u.transfers(w.bookingId), []);
                strict_1.default.deepEqual(await u.sides(place), [3, 0]);
            };
            const refusedAs = async (code) => {
                await strict_1.default.rejects(u.review(w.visit, 'start', w.bookingId), {
                    message: code,
                });
                await strict_1.default.rejects(w.press('start', { ...args, ...claimed }), {
                    message: code,
                });
                await unmoved();
            };
            // BOOKED-STOCK-1: a booked unit with an empty link holds no stock, is
            // named beside the table, and never takes the table away.
            const other = await u.confirmedVisit(filled);
            const booked = async (item) => {
                const stock = await world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => (0, booked_stock_read_js_1.bookedStockRead)(world.runtime.queryGateway)(view, agent_world_js_1.COMPANY, item));
                strict_1.default.ok(stock?.status === 'ready', JSON.stringify(stock));
                return [
                    ...stock.rows.map((r) => [
                        r.onHand,
                        r.booked,
                        r.reserved,
                        r.free,
                        r.units.map((unit) => unit.name),
                    ]),
                    stock.uncounted,
                ];
            };
            const one = ['3', '1', '0', '2', ['Filled in later']];
            const loose = { count: 1, names: ['Never filled in'] };
            strict_1.default.deepEqual(await booked(null), [one, loose]);
            strict_1.default.deepEqual(await booked(u.item), [one, { count: 0, names: [] }]);
            await refusedAs('booking.stockItemEmpty');
            await setLink(empty, 'stock_item', u.item);
            strict_1.default.deepEqual(await booked(u.item), [one, loose]);
            await refusedAs('booking.stockLocationEmpty');
            await setLink(empty, 'available_at', from);
            strict_1.default.deepEqual(await booked(null), [
                ['3', '2', '0', '1', ['Filled in later', 'Never filled in']],
                { count: 0, names: [] },
            ]);
            await other.press('cancel', {
                bookingId: other.bookingId,
                bookingRevision: other.revision,
                reason: 'released',
            });
            await refusedAs('booking.stockOutLocationEmpty');
            await setLink(empty, 'out_at', out);
            // Reviewed complete, then cleared before the press.
            const shown = (await u.review(w.visit, 'start', w.bookingId));
            strict_1.default.deepEqual(shown.arguments, claimed);
            await setLink(empty, 'out_at', null);
            await strict_1.default.rejects(w.press('start', { ...args, ...claimed }), {
                message: 'booking.stockOutLocationEmpty',
            });
            await unmoved();
            await setLink(empty, 'out_at', out);
            // Cleared after the press read it, while the press waits for the unit.
            const column = pg_1.default.escapeIdentifier(u.storage.relations.find((r) => r.relationId === link('out_at'))
                .relationColumn.physicalName);
            const editor = await admin.connect();
            try {
                await editor.query('BEGIN');
                await editor.query(`UPDATE ${u.table('custom_equipment')} SET ${column}=NULL, revision=revision+1 WHERE record_id=$1 AND legal_entity_id=$2`, [empty, agent_world_js_1.COMPANY]);
                const pressed = w.press('start', { ...args, ...claimed }).then(() => 'moved', (error) => error.message);
                for (let i = 0;; i++) {
                    const { rows } = await admin.query(`SELECT EXISTS (SELECT FROM pg_stat_activity WHERE wait_event_type='Lock' AND datname=current_database()) AS waits`);
                    if (rows[0].waits)
                        break;
                    strict_1.default.ok(i < 400, 'the hand-over never waited for the unit');
                    await new Promise((done) => setTimeout(done, 25));
                }
                await editor.query('COMMIT');
                strict_1.default.equal(await pressed, 'booking.stockOutLocationEmpty');
            }
            finally {
                editor.release();
            }
            await unmoved();
            // Filled in again, the same booking goes out with its stock.
            await setLink(empty, 'out_at', out);
            await w.handOver();
            strict_1.default.deepEqual(await u.sides(place), [2, 1]);
        }
        finally {
            await opened.close();
            await admin.end();
            await world.close();
        }
    });
});
