"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-797 (estimate 80 s)
/**
 * CANCELLED-ASKS-1: a stage is cancelled only where the owner marked it. The
 * same design without the mark asks for everything, as before.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const cancelled_asks_world_js_1 = require("../helpers/cancelled-asks-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('CANCELLED-ASKS-1: without the mark nothing changes', { timeout: 600_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('cancelled-asks-plain', async ({ connection, pool }) => {
        const w = await (0, cancelled_asks_world_js_1.cancelledAsksWorld)('cancelled-asks-plain', connection, pool, (0, cancelled_asks_world_js_1.cancelledAsksDesign)(false));
        try {
            const bar = await w.item('BAR');
            for (const type of cancelled_asks_world_js_1.ASKING) {
                const one = await w.make(type, 'Unmarked', [[bar, '16']]);
                await w.moved(type, one.recordId, 'drop');
                const page = await w.page(type, one.recordId);
                strict_1.default.deepEqual((0, cancelled_asks_world_js_1.toOrder)(page), ['16 BAR'], 'a stage nobody marked was taken for cancelled');
                strict_1.default.ok(!page.includes(cancelled_asks_world_js_1.CANCELLED));
            }
            strict_1.default.deepEqual(await w.planned(bar), ['48', '0']);
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
