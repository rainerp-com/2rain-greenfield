"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-478 (estimate 276 s)
/**
 * UNIT-STOCK-2 through Customize on a running application: the booking that
 * moves stock is drafted, approved and activated, and one unit goes out and
 * comes back with its stock. Removing what its role moves is refused in words,
 * before approval and again before it goes live, while the unit is out.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = require("node:test");
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
(0, node_test_1.test)('a booking that moves stock goes live through Customize; the change that would strand a unit waits for it, in words', async () => {
    await (0, agent_world_js_1.withAgentWorlds)('unit-stock-publish', async (worlds) => {
        const world = await worlds.fresh('unit-publish');
        const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
        const opened = await (0, composition_root_js_1.openCustomizeService)({
            databaseUrl: world.databaseUrl,
            tenantSlug: world.tenantSlug,
            compiledApplication: world.compiledApplication,
        });
        try {
            const { service } = opened;
            const draft = async (change) => {
                const drafted = await service.draft(change, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                return drafted.patchId;
            };
            const design = await draft((0, index_js_1.draftStockedBooking)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')), 'Visit', {
                record: 'Equipment',
                itemLink: 'Stock item',
                homeLink: 'Available at',
                outLink: 'Out at',
            }));
            await service.approve(design);
            await service.activate(design);
            const u = await (0, unit_stock_world_js_1.unitStockWorld)(world, admin, {
                role: 'equipment',
                values: {},
            });
            const s = await u.stockedUnit();
            const v = await u.confirmedVisit(s.unit);
            // Approved while the unit is in; then the unit goes out.
            const targets = (await service.targets()).bookingSlotStock ?? [];
            const slotId = targets.find((target) => target.linked).slotId;
            const [member] = (0, index_js_1.draftSlotStock)(targets, {
                action: 'unlinkStock',
                slotId,
            });
            const removal = await draft(member);
            await service.approve(removal);
            const out = await v.handOver();
            strict_1.default.deepEqual(await u.sides(s), [0, 1]);
            const refused = {
                code: 'CUSTOMIZE_STOCK_UNITS_OUT',
                message: '1 record is handed over now, and this change removes or changes the stock it moves when returned, so it could not come back into stock. Press Return on its booking, then publish this change again.',
            };
            await strict_1.default.rejects(service.approve(removal), refused);
            // Going back to the release before the link is refused the same way.
            await strict_1.default.rejects(service.rollback(), refused);
            await strict_1.default.rejects(service.activate(removal), refused);
            // The way out it names: take the unit back, then the change goes live,
            // and the next hand-over moves no stock.
            await v.giveBack(out.revision);
            strict_1.default.deepEqual(await u.sides(s), [1, 0]);
            await service.approve(removal);
            await service.activate(removal);
            const after = await u.confirmedVisit(s.unit);
            await after.handOver();
            strict_1.default.deepEqual(await u.sides(s), [1, 0]);
        }
        finally {
            await opened.close();
            await admin.end();
            await world.close();
        }
    });
});
