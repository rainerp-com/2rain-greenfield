"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-771 (estimate 220 s)
/**
 * BATCH-279: LINES-MOVE-1 with LINES-FOLLOW-1, for a repair and for a sale. No
 * stage of these records always holds: “Open” holds, and the record's own hold
 * says so. A held line of 6 goes to another record with its hold. The record it
 * left goes on holding, so a line of 2 added there later is held; what held
 * nothing before the line came does not begin to. (A role held to the
 * lines it made moves none of a colleague's: `lines-follow-own`.)
 *
 * Trades are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const batch_279_lines_js_1 = require("../helpers/batch-279-lines.js");
const postgres_js_1 = require("../helpers/postgres.js");
const lines_follow_designs_js_1 = require("../helpers/lines-follow-designs.js");
const lines_follow_world_js_1 = require("../helpers/lines-follow-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
(0, node_test_1.default)('BATCH-279: a held line leaves, and its record goes on holding', { timeout: 900_000 }, async (t) => {
    const authored = lines_follow_designs_js_1.TRADES.reduce(batch_279_lines_js_1.moving, (0, lines_follow_designs_js_1.withFollowing)({ itemLater: true, neverSure: true }));
    await (0, postgres_js_1.withEphemeralPostgres)('batch-279-lines-move-follow', async ({ connection, pool }) => {
        const w = await (0, lines_follow_world_js_1.linesFollowWorld)(authored, 'batch-279-move-follow', connection, pool);
        try {
            for (const type of lines_follow_designs_js_1.TRADES) {
                const r = w.of(type);
                const { move } = (0, batch_279_lines_js_1.moverOf)(w, authored, type);
                const sku = (name) => w.item(`${name}-${type === part_for_record_designs_js_1.JOB ? 'R' : 'S'}`);
                await t.test(`${type}: the line of 6 goes with its hold; 2 more on the old record are held`, async () => {
                    const item = await sku('SEAL');
                    await w.shelve(item, '8');
                    const from = await r.open('From', [[item, '6']]);
                    const other = await sku('RING');
                    await w.shelve(other, '1');
                    const to = await r.open('To', [[other, '1']]);
                    strict_1.default.deepEqual(await w.shelf(item), {
                        here: 8,
                        held: 6,
                        free: 2,
                    });
                    strict_1.default.equal(await move(from.recordId, {
                        lines: [from.lines[0]],
                        into: to.recordId,
                    }), 'Moved: 1 line to To.');
                    strict_1.default.deepEqual(await w.shelf(item), { here: 8, held: 6, free: 2 }, 'the move held or freed something');
                    const added = await r.add(from.recordId, item, '2', '1');
                    strict_1.default.deepEqual(await w.shelf(item), { here: 8, held: 8, free: 0 }, 'the record that was left forgot that it holds');
                    w.succeeded(await r.remove(added));
                    strict_1.default.deepEqual(await w.shelf(item), {
                        here: 8,
                        held: 6,
                        free: 2,
                    });
                    // The moved line follows on its new record: 6 to 4.
                    await r.need(from.lines[0], '4');
                    strict_1.default.deepEqual(await w.shelf(item), {
                        here: 8,
                        held: 4,
                        free: 4,
                    });
                });
                await t.test(`${type}: into a record that holds nothing, the hold comes along and nothing else begins to hold`, async () => {
                    const item = await sku('HOSE');
                    await w.shelve(item, '9');
                    const from = await r.open('Held', [[item, '6']]);
                    const to = await r.start('Not held', [[item, '1']]);
                    await w.move(type, to.recordId, 'plan');
                    await w.move(type, to.recordId, 'start');
                    strict_1.default.equal(await move(from.recordId, {
                        lines: [from.lines[0]],
                        into: to.recordId,
                    }), 'Moved: 1 line to Not held.');
                    await r.add(to.recordId, item, '2', '7');
                    strict_1.default.deepEqual(await w.shelf(item), { here: 9, held: 6, free: 3 }, 'the new record began to hold for other lines');
                });
            }
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
