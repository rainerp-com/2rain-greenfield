"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-471 (estimate 201 s)
/**
 * HIRE-CORRECT-1, slice 2, with LINKED-STEP: a hand-over that another record's
 * own action pressed is taken back. Both records say so, and the stage of the
 * one that pressed it stays, for a person to move.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const record_part_pages_js_1 = require("../helpers/record-part-pages.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const booking_slot_corrections_js_1 = require("../../packages/customization/src/booking-slot-corrections.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const booking_rule_fixture_js_1 = require("../helpers/booking-rule-fixture.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const hire_correct_world_js_1 = require("../helpers/hire-correct-world.js");
const linked_step_fixture_js_1 = require("../helpers/linked-step-fixture.js");
(0, node_test_1.test)('a hand-over pressed by another record’s action is taken back: both pages say so, and that record keeps its stage', async () => {
    const authored = (0, linked_step_fixture_js_1.linkedStepAuthored)([
        (0, booking_slot_corrections_js_1.slotCorrectionsMember)(`${agent_world_js_1.NS}:slot.custom_visit_rental`, true),
    ]);
    const { world, unit } = await (0, booking_slot_ui_world_js_1.visitWorld)('hire-corrections-linked', (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored)));
    try {
        const w = (0, booking_edges_world_js_1.edgesOver)(world);
        const machine = await unit('U-1');
        const visit = (await world.create('custom_visit', { name: 'Order' }))
            .recordId;
        const press = async (verb, args) => (await world.invoke(`custom_visit_rental_${verb}`, {
            recordId: visit,
            expectedRevision: (await world.read('custom_visit', visit)).revision,
            arguments: args,
        })).capabilityResult;
        const end = new Date(Date.now() + 86_400_000).toISOString().slice(0, 16);
        const held = await press('hold', {
            resourceId: machine.recordId,
            quantity: '1',
            interval: { kind: 'now', end },
        });
        await press('confirm', {
            bookingId: held.bookingId,
            bookingRevision: held.revision,
        });
        const delivery = (await world.create('custom_delivery', { name: 'D-1' }, { visit })).recordId;
        const complete = await w.review('custom_delivery', delivery, 'complete');
        await w.confirm('custom_delivery', 'complete', complete);
        const { last, correct } = (0, hire_correct_world_js_1.corrector)(world, 'custom_visit', 'rental');
        strict_1.default.equal((await last(visit)).state, 'inUse');
        const page = (entityId, recordId) => world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => (0, record_part_pages_js_1.linkedStepsHtml)(view, entityId, recordId, agent_world_js_1.COMPANY, {
            queryGateway: world.runtime.queryGateway,
            operationGateway: world.runtime.operationGateway,
        }));
        strict_1.default.match(await page(booking_rule_fixture_js_1.visitId, visit), /Handed over by .*D-1\./u);
        strict_1.default.doesNotMatch(await page(linked_step_fixture_js_1.deliveryId, delivery), /taken back/u);
        await correct(visit, { takeBack: true });
        strict_1.default.match(await page(booking_rule_fixture_js_1.visitId, visit), /from Delivery D-1\. That was taken back at .*: it never happened\./u);
        strict_1.default.match(await page(linked_step_fixture_js_1.deliveryId, delivery), /The hand-over this recorded was taken back at .*: it never happened\. The stage of this record did not go back with it; move it yourself/u);
        const { values } = await world.read('custom_delivery', delivery);
        strict_1.default.ok(JSON.stringify(values).includes('completed'));
    }
    finally {
        await world.close().catch(() => undefined);
    }
});
