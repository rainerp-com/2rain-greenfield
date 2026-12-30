"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-88 (estimate 579 s)
/**
 * DELIVER-UNIT-1 through Customize on a running application. A step that hands
 * a unit over exists before that unit is stock; then its role begins to move
 * stock. A unit that left before comes back by the step without stock and
 * without an error; the next one moves with it. While one is out, neither the
 * link nor the release before it can be taken back.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = require("node:test");
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const linked_step_js_1 = require("../../packages/customization/src/linked-step.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const delivered_unit_fixture_js_1 = require("../helpers/delivered-unit-fixture.js");
const delivered_unit_world_js_1 = require("../helpers/delivered-unit-world.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
const NS = 'northstar.app';
(0, node_test_1.test)('a step meets a role that becomes stock: what left before returns without, the next one moves with it, and going back waits', async () => {
    await (0, agent_world_js_1.withAgentWorlds)('delivered-unit-publish', async (worlds) => {
        const world = await worlds.fresh('delivered-publish');
        const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
        const opened = await (0, composition_root_js_1.openCustomizeService)({
            databaseUrl: world.databaseUrl,
            tenantSlug: world.tenantSlug,
            compiledApplication: world.compiledApplication,
        });
        try {
            const { service } = opened;
            const publish = async (change) => {
                const drafted = await service.draft(change, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await service.approve(drafted.patchId);
                await service.activate(drafted.patchId);
                return drafted.patchId;
            };
            await publish((0, index_js_1.draftStockedBooking)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')), 'Visit', {
                record: 'Equipment',
                itemLink: 'Stock item',
                homeLink: 'Available at',
                outLink: 'Out at',
            }));
            // It reads the stock tables of this release, which stay the same.
            const u = await (0, unit_stock_world_js_1.unitStockWorld)(world, admin, {
                role: 'equipment',
                values: {},
            });
            const stockTargets = async () => (await service.targets()).bookingSlotStock ?? [];
            const slotId = (await stockTargets()).find((one) => one.linked).slotId;
            const [unlink] = (0, index_js_1.draftSlotStock)(await stockTargets(), {
                action: 'unlinkStock',
                slotId,
            });
            await publish(unlink);
            await publish({ kind: 'changeSet', patches: (0, delivered_unit_fixture_js_1.jobTypes)() });
            // Each step as the form and the assistant draft it, from one list.
            for (const [type, verb] of [
                ['delivery', 'start'],
                ['pickup', 'return'],
            ]) {
                const targets = (await service.targets()).linkedSteps ?? [];
                await publish((0, linked_step_js_1.draftLinkedStep)(targets, {
                    kind: 'addLinkedStep',
                    entity: `${NS}:entity.custom_${type}`,
                    action: 'Complete',
                    link: `${NS}:relation.custom_${type}_visit`,
                    operation: `${NS}:operation.custom_visit_equipment_${verb}`,
                }));
            }
            const j = (0, delivered_unit_world_js_1.jobsWorld)(world, admin);
            const s = await u.stockedUnit();
            const early = await u.confirmedVisit(s.unit);
            const first = await (await j.job('delivery', early.visit)).review();
            strict_1.default.equal(first.review.lines[0].stock, undefined);
            await (await j.job('delivery', early.visit)).press();
            strict_1.default.deepEqual(await u.sides(s), [1, 0], 'no stock is linked yet');
            // The role becomes stock while the step uses it and the unit is out.
            const target = (await stockTargets()).find((one) => one.slotId === slotId);
            strict_1.default.equal(target.problem, undefined, target.problem);
            const [link] = (0, index_js_1.draftSlotStock)(await stockTargets(), {
                action: 'linkStock',
                slotId,
                item: `${NS}:relation.custom_equipment_stock_item`,
                location: `${NS}:relation.custom_equipment_available_at`,
                outLocation: `${NS}:relation.custom_equipment_out_at`,
            });
            await publish(link);
            const pickup = await j.job('pickup', early.visit);
            const back = await pickup.review();
            strict_1.default.equal(back.review.lines[0].stock, null, 'it promises stock');
            await pickup.confirm(back);
            strict_1.default.equal((await u.booked(early.bookingId)).state, 'returned');
            strict_1.default.deepEqual(await u.sides(s), [1, 0], 'stock came from nowhere');
            const next = await u.confirmedVisit(s.unit);
            await (await j.job('delivery', next.visit)).press();
            strict_1.default.deepEqual(await u.sides(s), [0, 1]);
            const refused = { code: 'CUSTOMIZE_STOCK_UNITS_OUT' };
            await strict_1.default.rejects(service.rollback(), refused);
            await (await j.job('pickup', next.visit)).press();
            strict_1.default.deepEqual(await u.sides(s), [1, 0]);
            // Back on the release before the link, the same step moves none again.
            await service.rollback();
            const after = await u.confirmedVisit(s.unit);
            await (await j.job('delivery', after.visit)).press();
            strict_1.default.equal((await u.booked(after.bookingId)).state, 'inUse');
            strict_1.default.deepEqual(await u.sides(s), [1, 0]);
        }
        finally {
            await opened.close();
            await admin.end();
            await world.close();
        }
    });
});
