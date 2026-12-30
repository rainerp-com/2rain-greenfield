"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-698 (estimate 120 s)
/**
 * SCAN-1 with MERGE-RECORDS-1 on PostgreSQL: a part bought under two numbers
 * has the maker's bars on the wrong one. Merged with its stock it can never be
 * restored, so its code has to be able to leave: it moves to the part that was
 * kept, and a scan finds that one.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const named_records_js_1 = require("../../packages/runtime/src/named-records.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const own_stock_world_js_1 = require("../helpers/own-stock-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const ITEM = `${part_for_record_designs_js_1.ns}entity.item`;
const BARS = '5901234123457';
const CODES = { kind: 'declareRecordCodes', entity: ITEM, codes: 'add' };
(0, node_test_1.default)('the code of a part that was merged away with its stock goes to the part that was kept', async () => {
    await (0, own_stock_world_js_1.withOwnStock)('codes-merged', (0, own_stock_world_js_1.ownStockDesign)([CODES]), async (w) => {
        const codes = w.runtime.recordCodes;
        const as = (run) => w.runtime.entry.run(w.manager, run);
        const item = async (sku) => ({
            entityId: ITEM,
            recordId: await w.item(sku),
        });
        const old = await item('RC-1-OLD');
        const kept = await item('RC-1');
        // Ten of it came in at 1.50.
        await w.arrives(old.recordId, [[null, '10', '1.5']]);
        await as((view) => codes.add(view, agent_world_js_1.COMPANY, old, BARS));
        const pair = {
            entityId: ITEM,
            duplicateId: old.recordId,
            keepId: kept.recordId,
        };
        const merges = w.runtime.recordMerges;
        // The order it came on is finished before a part is merged away.
        const open = await as((view) => merges.preview(view, pair));
        strict_1.default.ok(open.kind === 'preview' && !open.confirmation);
        const [blocker] = open.blockers;
        strict_1.default.equal(blocker?.entityId, `${part_for_record_designs_js_1.ns}entity.${part_for_record_designs_js_1.ORDER}`);
        await w.move(part_for_record_designs_js_1.ORDER, blocker.shown[0].recordId, 'close');
        const seen = await as((view) => merges.preview(view, pair));
        strict_1.default.ok(seen.kind === 'preview' && seen.confirmation, JSON.stringify(seen));
        const done = await as((view) => merges.confirm(view, {
            ...pair,
            ...seen.confirmation,
            requestKey: (0, node_crypto_1.randomUUID)(),
        }));
        strict_1.default.ok(done.kind === 'merged' && done.stockMoved, JSON.stringify(done));
        const named = () => as(async (view) => {
            const { records } = await (0, named_records_js_1.recordsNamed)({ view, company: agent_world_js_1.COMPANY, queries: w.runtime.queryGateway, codes }, BARS);
            return records.map(({ recordId, archived }) => [recordId, archived]);
        });
        strict_1.default.deepEqual(await named(), [[old.recordId, true]]);
        await strict_1.default.rejects(as((view) => codes.add(view, agent_world_js_1.COMPANY, kept, BARS)), (error) => error.reason === 'taken');
        const found = await as((view) => codes.codesOf(view, agent_world_js_1.COMPANY, old));
        await as((view) => codes.move(view, agent_world_js_1.COMPANY, old, found.codes[0].codeId, kept));
        strict_1.default.deepEqual(await named(), [[kept.recordId, false]]);
    });
});
