"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-202 (estimate 425 s)
/**
 * HIRE-CORRECT-1, slice 2, through Customize on a running application: the
 * choice is drafted from the listed roles, approved and made live; a return is
 * put right and the unit is out again; "Roll back the latest change" then takes
 * the buttons off, and the unit still comes back with its stock.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = require("node:test");
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const refusal_sentences_js_1 = require("../../packages/runtime/src/refusal-sentences.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const hire_correct_world_js_1 = require("../helpers/hire-correct-world.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
(0, node_test_1.test)('made live through Customize, used, and rolled back while the unit is out: its Return still brings unit and stock back', async () => {
    await (0, agent_world_js_1.withAgentWorlds)('hire-corrections-rollback', async (worlds) => {
        const world = await worlds.fresh('corrections-rollback');
        const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
        const opened = await (0, composition_root_js_1.openCustomizeService)({
            databaseUrl: world.databaseUrl,
            tenantSlug: world.tenantSlug,
            compiledApplication: world.compiledApplication,
        });
        try {
            const { service } = opened;
            const live = async (change) => {
                const drafted = await service.draft(change, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await service.approve(drafted.patchId);
                strict_1.default.equal((await service.activate(drafted.patchId)).status, 'activated');
            };
            await live((0, index_js_1.draftStockedBooking)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')), 'Visit', {
                record: 'Equipment',
                itemLink: 'Stock item',
                homeLink: 'Available at',
                outLink: 'Out at',
            }));
            const u = await (0, unit_stock_world_js_1.unitStockWorld)(world, admin, {
                role: 'equipment',
                values: {},
            });
            const s = await u.stockedUnit();
            // Out before there is any choice: that hand-over can be put right too.
            const v = await u.confirmedVisit(s.unit);
            const out = await v.handOver();
            const targets = (await service.targets()).bookingSlotCorrections ?? [];
            const [member] = [
                (0, index_js_1.draftSlotCorrections)(targets, {
                    action: 'allowCorrections',
                    slotId: targets[0].slotId,
                }),
            ];
            await live(member);
            const { last, correct } = (0, hire_correct_world_js_1.corrector)(world, 'custom_visit', 'equipment');
            await wait(1200);
            await v.giveBack(out.revision);
            strict_1.default.deepEqual(await u.sides(s), [1, 0]);
            const { returned } = await last(v.visit);
            await correct(v.visit, {
                end: new Date(Date.parse(returned) - 500).toISOString(),
            });
            await correct(v.visit, { takeBack: true });
            const again = await last(v.visit);
            strict_1.default.deepEqual([again.state, await u.sides(s)], ['inUse', [0, 1]]);
            // Another one is taken back while the choice is live, and not out again.
            const s2 = await u.stockedUnit();
            const v2 = await u.confirmedVisit(s2.unit);
            const { bookingId } = await v2.handOver();
            await correct(v2.visit, { takeBack: true });
            strict_1.default.deepEqual(await u.sides(s2), [1, 0]);
            strict_1.default.equal((await service.rollback()).status, 'rolledBack');
            strict_1.default.equal((await service.targets()).bookingSlotCorrections?.[0]?.allowed, undefined);
            const back = await v.giveBack(again.revision);
            strict_1.default.equal(back.state, 'returned');
            strict_1.default.deepEqual(await u.sides(s), [1, 0]);
            // Without the choice nothing tells the second hand-over of the first: it
            // is refused in words, whole, and never counted twice.
            const { revision } = await u.booked(bookingId);
            await strict_1.default.rejects(v2.handOver((0, node_crypto_1.randomUUID)(), revision), (error) => {
                strict_1.default.match((0, refusal_sentences_js_1.personFacingRefusal)(error)?.sentence ?? '', /was handed over on this booking before, and that was taken back\. .* Otherwise book it again; if its hours are not over, cancel this booking first\./u);
                return true;
            });
            strict_1.default.deepEqual([(await u.booked(bookingId)).state, await u.sides(s2)], ['confirmed', [1, 0]]);
        }
        finally {
            await opened.close();
            await admin.end();
            await world.close();
        }
    });
});
