"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-447 (estimate 295 s)
/**
 * BOOKING-SLOT-1 (§8, E1): the drafted BS01 change set goes through the
 * in-app Customize path (draft -> a person approves -> a person activates)
 * and stays unpublished until activated; then a served Hold reaches Booking.
 * BS05 (handyman, two roles on one type) is scored by the eval harness
 * (`runBuildCase`); its member output is in test/unit/customization-booking-slot.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const build_eval_suite_js_1 = require("../helpers/build-eval-suite.js");
const ent = (local) => `${build_eval_suite_js_1.NS}:entity.custom_${local}`;
const resource = (local) => ({
    kind: 'declareBookableResource',
    bookableResource: { action: 'declare', entityId: ent(local) },
});
const role = (owner, local, key, roleLabel) => ({
    kind: 'declareBookingSlot',
    bookingSlot: {
        action: 'declare',
        ownerEntityId: ent(owner),
        resourceEntityId: ent(local),
        role: key,
        roleLabel,
    },
});
const drafts = {
    BS01: {
        kind: 'changeSet',
        patches: [
            resource('equipment'),
            role('rental_order', 'equipment', 'equipment', 'Equipment'),
        ],
    },
};
(0, node_test_1.default)('drafted slot change set stays a draft until a person publishes it', async () => {
    await (0, agent_world_js_1.withAgentWorlds)('slot-customize', async (worlds) => {
        const world = await worlds.fresh('slot-draft');
        const opened = await (0, composition_root_js_1.openCustomizeService)({
            databaseUrl: world.databaseUrl,
            compiledApplication: world.compiledApplication,
            tenantSlug: world.tenantSlug,
            draftingProvider: () => Promise.resolve((0, drafting_kind_choice_js_1.scriptedDrafter)([(0, build_eval_suite_js_1.draft)(drafts.BS01)])),
        });
        const holdId = `${build_eval_suite_js_1.NS}:operation.custom_rental_order_equipment_hold`;
        const holds = () => world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).filter((op) => op.operationId === holdId).length);
        try {
            for (const change of (0, build_eval_suite_js_1.byId)('BS01').base ?? []) {
                const base = await opened.service.draft(change, 'declarativeEditor');
                strict_1.default.equal(base.status, 'drafted');
                await opened.service.approve(base.patchId);
                await opened.service.activate(base.patchId);
            }
            const drafted = await opened.service.draftFromRequest((0, build_eval_suite_js_1.byId)('BS01').request);
            strict_1.default.equal(drafted.status, 'drafted', JSON.stringify(drafted));
            const patchId = drafted.patchId;
            strict_1.default.equal(await holds(), 0, 'a drafted role was published');
            await opened.service.approve(patchId);
            strict_1.default.equal(await holds(), 0, 'an approved role was published');
            const activation = await opened.service.activate(patchId);
            strict_1.default.equal(activation.status, 'activated');
            strict_1.default.equal(await holds(), 1);
            // The published role holds a named unit through the released command.
            const unit = await world.create('custom_equipment', { name: 'U-7' });
            const order = await world.create('custom_rental_order', { name: 'A' });
            const held = await world.invoke('custom_rental_order_equipment_hold', {
                recordId: order.recordId,
                expectedRevision: order.revision,
                arguments: {
                    resourceId: unit.recordId,
                    quantity: '1',
                    interval: {
                        kind: 'time',
                        start: '2031-03-06T09:00',
                        end: '2031-03-06T10:00',
                    },
                },
            });
            strict_1.default.equal(held.capabilityResult.state, 'hold');
        }
        finally {
            await opened.close?.();
            await world.close();
        }
    });
});
