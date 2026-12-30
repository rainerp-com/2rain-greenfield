"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-226 (estimate 409 s)
/**
 * BOOKING-SLOT-UI slice 1 (docs/design-notes/BOOKING-SLOT-UI.md §3.1, §3.5,
 * §3.7, §4 P): booking from the record page through the generic Task, on the
 * Visit -> Equipment role built by the Customize members. A busy record keeps
 * its buttons (C9), a refused Hold returns to the entry step (T6), and an
 * owner's placed button shows while no booking is live (C5).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = require("node:test");
const pg_1 = __importDefault(require("pg"));
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const popup_revision_js_1 = require("../../packages/customization/src/popup-revision.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const popup_actions_js_1 = require("../../packages/runtime/src/popup-actions.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const booking_rule_fixture_js_1 = require("../helpers/booking-rule-fixture.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
(0, node_test_1.test)('a record with more than 512 past bookings, and one with more than 4,096 history rows, still offers Cancel (and Confirm of a live hold)', async () => {
    const { world, unit } = await (0, booking_slot_ui_world_js_1.visitWorld)('booking-busy-record');
    const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
    try {
        const u7 = await unit('U-7');
        const u9 = await unit('U-9');
        const window = {
            from: '0001-01-01T00:00:00Z',
            until: '9999-12-30T00:00:00Z',
        };
        const busy = async (name, resource, past) => {
            const visit = await world.create('custom_visit', { name });
            const first = await (0, booking_slot_ui_world_js_1.hold)(world, visit, resource, '06:00', '07:00');
            await (0, booking_slot_ui_world_js_1.verb)(world, 'cancel', visit.recordId, first.bookingId, 1);
            await (0, booking_slot_ui_world_js_1.pastBookings)(admin, first.bookingId, past);
            // Full mode refuses this record whatever its window.
            await strict_1.default.rejects((0, booking_slot_ui_world_js_1.liveRead)(world, visit.recordId, window), {
                message: 'booking.usageLimit',
            });
            return visit;
        };
        const many = await busy('Order 600', u7.recordId, 600);
        const long = await busy('Order 4100', u9.recordId, 4100);
        // Order 600 holds U-7; Order 4100 holds and confirms U-9.
        await (0, booking_slot_ui_world_js_1.hold)(world, await world.read('custom_visit', many.recordId), u7.recordId, '09:00', '12:00');
        const held = await (0, booking_slot_ui_world_js_1.hold)(world, await world.read('custom_visit', long.recordId), u9.recordId, '09:00', '12:00');
        await (0, booking_slot_ui_world_js_1.verb)(world, 'confirm', long.recordId, held.bookingId, 1);
        const manyPage = await (0, booking_slot_ui_world_js_1.taskDriver)(world, many.recordId).page();
        strict_1.default.match(manyPage, /Confirm Equipment/u, 'a record with more than 512 past bookings lost Confirm');
        strict_1.default.match(manyPage, /Cancel Equipment/u);
        strict_1.default.doesNotMatch(manyPage, /Hold Equipment/u);
        const longDriver = (0, booking_slot_ui_world_js_1.taskDriver)(world, long.recordId);
        const longPage = await longDriver.page();
        strict_1.default.match(longPage, /Cancel Equipment/u, 'a record with more than 4,096 history rows lost Cancel');
        strict_1.default.doesNotMatch(longPage, /Confirm Equipment|Hold Equipment/u);
        // And the Cancel runs, with its booking id from the live answer.
        await longDriver.post({ compositionAction: (0, booking_slot_ui_world_js_1.task)('cancel') });
        const review = await longDriver.post({
            compositionAction: (0, booking_slot_ui_world_js_1.task)('cancel'),
            taskStage: 'prepare',
        });
        strict_1.default.match(review, /U-9/u);
        const done = await longDriver.post({
            compositionAction: (0, booking_slot_ui_world_js_1.task)('cancel'),
            taskStage: 'confirm',
            preparedId: (0, booking_slot_ui_world_js_1.preparedId)(review),
        });
        strict_1.default.match(done, /Cancel Equipment: done/u);
    }
    finally {
        await admin.end();
        await world.close();
    }
});
(0, node_test_1.test)('staff hold, confirm and cancel through the record Tasks; an overlapping hold returns to the entry step', async () => {
    const { world, unit } = await (0, booking_slot_ui_world_js_1.visitWorld)('booking-task-walkthrough');
    try {
        const u7 = await unit('U-7');
        const first = await world.create('custom_visit', { name: 'Order A' });
        const second = await world.create('custom_visit', { name: 'Order B' });
        const a = (0, booking_slot_ui_world_js_1.taskDriver)(world, first.recordId);
        const before = await a.page();
        strict_1.default.match(before, /Hold Equipment/u);
        strict_1.default.doesNotMatch(before, /Confirm Equipment|Cancel Equipment/u);
        const entry = await a.post({ compositionAction: (0, booking_slot_ui_world_js_1.task)('hold') });
        strict_1.default.match(entry, /Times are in [A-Za-z_/]+, the business calendar\./u);
        const holdFields = (start, end) => ({
            compositionAction: (0, booking_slot_ui_world_js_1.task)('hold'),
            [`${booking_slot_ui_world_js_1.WHEN}:start`]: `${booking_slot_ui_world_js_1.day}T${start}`,
            [`${booking_slot_ui_world_js_1.WHEN}:end`]: `${booking_slot_ui_world_js_1.day}T${end}`,
            [booking_slot_ui_world_js_1.WHICH]: u7.recordId,
        });
        const review = await a.post({
            ...holdFields('09:00', '12:00'),
            taskStage: 'prepare',
        });
        strict_1.default.match(review, /U-7/u);
        const held = await a.post({
            compositionAction: (0, booking_slot_ui_world_js_1.task)('hold'),
            taskStage: 'confirm',
            preparedId: (0, booking_slot_ui_world_js_1.preparedId)(review),
        });
        strict_1.default.match(held, /Hold Equipment: done/u);
        const after = await (0, booking_slot_ui_world_js_1.taskDriver)(world, first.recordId).page();
        strict_1.default.match(after, /Confirm Equipment/u);
        strict_1.default.match(after, /Cancel Equipment/u);
        strict_1.default.doesNotMatch(after, /Hold Equipment/u);
        // Order B: the same unit for overlapping hours.
        const b = (0, booking_slot_ui_world_js_1.taskDriver)(world, second.recordId);
        await b.post({ compositionAction: (0, booking_slot_ui_world_js_1.task)('hold') });
        const reviewB = await b.post({
            ...holdFields('11:00', '13:00'),
            taskStage: 'prepare',
        });
        const refused = await b.post({
            compositionAction: (0, booking_slot_ui_world_js_1.task)('hold'),
            taskStage: 'confirm',
            preparedId: (0, booking_slot_ui_world_js_1.preparedId)(reviewB),
        });
        strict_1.default.match(refused, /U-7 was taken for part of these hours while you were choosing\./u);
        // Back at "1 · Enter details", the hours kept.
        strict_1.default.match(refused, new RegExp(`value="${booking_slot_ui_world_js_1.day}T11:00"`, 'u'));
        strict_1.default.doesNotMatch(refused, /Retry same request/u);
        // Confirm, then Cancel, on Order A.
        a.reset();
        await a.post({ compositionAction: (0, booking_slot_ui_world_js_1.task)('confirm') });
        const confirmReview = await a.post({
            compositionAction: (0, booking_slot_ui_world_js_1.task)('confirm'),
            taskStage: 'prepare',
        });
        strict_1.default.match(confirmReview, /U-7/u);
        const confirmed = await a.post({
            compositionAction: (0, booking_slot_ui_world_js_1.task)('confirm'),
            taskStage: 'confirm',
            preparedId: (0, booking_slot_ui_world_js_1.preparedId)(confirmReview),
        });
        strict_1.default.match(confirmed, /Confirm Equipment: done/u);
        a.reset();
        await a.post({ compositionAction: (0, booking_slot_ui_world_js_1.task)('cancel') });
        const cancelReview = await a.post({
            compositionAction: (0, booking_slot_ui_world_js_1.task)('cancel'),
            taskStage: 'prepare',
            [`${agent_world_js_1.NS}:input.custom_visit_equipment_cancel_reason`]: 'Customer called off',
        });
        const cancelled = await a.post({
            compositionAction: (0, booking_slot_ui_world_js_1.task)('cancel'),
            taskStage: 'confirm',
            preparedId: (0, booking_slot_ui_world_js_1.preparedId)(cancelReview),
        });
        strict_1.default.match(cancelled, /Cancel Equipment: done/u);
        strict_1.default.match(await (0, booking_slot_ui_world_js_1.taskDriver)(world, first.recordId).page(), /Hold Equipment/u);
    }
    finally {
        await world.close();
    }
});
/** The rental release with the owner's "Reserve excavator" button placed on Hold. */
function placedButtonRelease() {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const authored = (0, booking_rule_fixture_js_1.bookingRuleBase)(base);
    const options = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(authored))
        .popupActions ?? [];
    const option = options.find((o) => o.target.kind === 'operation' &&
        o.target.operationId === booking_rule_fixture_js_1.holdId &&
        o.label === 'Hold Equipment');
    strict_1.default.ok(option, `Customize offers Hold Equipment as a button: ${JSON.stringify(options.map((o) => o.label))}`);
    const button = (0, popup_revision_js_1.popupCommand)([option], {
        option: (0, popup_revision_js_1.popupOptionId)(option),
        label: 'Reserve excavator',
        inputs: [
            { binding: booking_slot_ui_world_js_1.WHEN, source: 'entry' },
            { binding: booking_slot_ui_world_js_1.WHICH, source: 'entry' },
        ],
    });
    const placed = (0, index_js_2.applyCustomizationPatches)(authored, [button]);
    strict_1.default.equal(placed.status, 'applied', JSON.stringify(placed).slice(0, 800));
    const d = placed.authored;
    d.package = base.package;
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), d, (0, apply_js_1.customPermissionBindings)(d));
}
(0, node_test_1.test)('placed Reserve excavator popup is available when no booking is live', async () => {
    const { world, unit } = await (0, booking_slot_ui_world_js_1.visitWorld)('booking-placed-button', placedButtonRelease());
    try {
        const u7 = await unit('U-7');
        const visit = await world.create('custom_visit', { name: 'Order P' });
        const offered = (recordId) => (0, booking_slot_ui_world_js_1.run)(world, async (view) => {
            const surface = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find((s) => s.surfaceId === booking_slot_ui_world_js_1.PAGE);
            const record = await world.read('custom_visit', recordId);
            const gateways = {
                queryGateway: world.runtime.queryGateway,
                operationGateway: world.runtime.operationGateway,
                operationMediation: world.runtime.operationMediation,
            };
            const data = await (0, surface_composition_js_1.loadSurfaceComposition)(view, surface, record, `/?surface=${booking_slot_ui_world_js_1.PAGE}&record=${recordId}`, agent_world_js_1.COMPANY, gateways);
            const popups = await (0, popup_actions_js_1.availablePopups)(view, surface.popupActions ?? [], record, agent_world_js_1.COMPANY, world.runtime.operationGateway, (0, surface_composition_js_1.compositionValueResolver)(data));
            return popups.map((p) => p.revision.label.text);
        });
        strict_1.default.deepEqual(await offered(visit.recordId), ['Reserve excavator'], "the owner's placed booking button is not shown");
        // The same through the page the web serves (surface-runtime's call site),
        // not only through the resolver this test hands to availablePopups.
        const served = (recordId) => (0, booking_slot_ui_world_js_1.run)(world, (view) => (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, `/?surface=${encodeURIComponent(booking_slot_ui_world_js_1.PAGE)}&record=${recordId}&${encodeURIComponent(booking_slot_ui_world_js_1.SCOPE)}=${agent_world_js_1.COMPANY}`, {
            queryGateway: world.runtime.queryGateway,
            operationGateway: world.runtime.operationGateway,
            operationMediation: world.runtime.operationMediation,
        })).then((page) => page.html);
        strict_1.default.match(await served(visit.recordId), />Reserve excavator</u, "the served page does not show the owner's placed booking button");
        // Once the role holds a unit, Hold's condition no longer holds.
        await (0, booking_slot_ui_world_js_1.hold)(world, visit, u7.recordId, '09:00', '12:00');
        strict_1.default.deepEqual(await offered(visit.recordId), []);
        strict_1.default.doesNotMatch(await served(visit.recordId), />Reserve excavator</u, 'the served page offers the placed button with a booking live');
    }
    finally {
        await world.close();
    }
});
(0, node_test_1.test)('a person who cannot read the unit gets a refusal at Confirm and no confirm button', async () => {
    const { world, unit } = await (0, booking_slot_ui_world_js_1.visitWorld)('booking-review-unit-unreadable');
    const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
    try {
        const u7 = await unit('U-7');
        const visit = await world.create('custom_visit', { name: 'Order U' });
        await (0, booking_slot_ui_world_js_1.hold)(world, visit, u7.recordId, '09:00', '12:00');
        // The person keeps the bookings read and the Confirm permission, and loses
        // the read of the Equipment record itself.
        const revoked = await admin.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=statement_timestamp()
       WHERE tenant_id=$1 AND permission_id=$2 AND revoked_at IS NULL`, [
            world.runtime.identity.tenantId,
            `${agent_world_js_1.NS}:permission.custom_equipment_read`,
        ]);
        strict_1.default.ok((revoked.rowCount ?? 0) > 0, 'no role held the unit read to revoke');
        const page = (0, booking_slot_ui_world_js_1.taskDriver)(world, visit.recordId);
        await page.post({ compositionAction: (0, booking_slot_ui_world_js_1.task)('confirm') });
        const review = await page.post({
            compositionAction: (0, booking_slot_ui_world_js_1.task)('confirm'),
            taskStage: 'prepare',
        });
        strict_1.default.match(review, /data-booking-refusal/u, 'a booking was offered for confirmation without its unit');
        strict_1.default.match(review, /cannot see which/u);
        strict_1.default.doesNotMatch(review, /name="preparedId"|name="taskStage" value="confirm"/u, 'the refused review still offers a confirm button');
    }
    finally {
        await admin.end();
        await world.close();
    }
});
