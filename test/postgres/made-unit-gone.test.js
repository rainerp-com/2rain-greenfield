"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-624 (estimate 200 s)
/**
 * MADE-UNIT-1: a kind of record that came with the choice is gone after a roll
 * back. The undo of a finish that made one is refused, because nobody could
 * archive it; with the kind back, both go together. Also: a kind that is not
 * booked and is no stock of its own, a tool with its own number.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const finish_world_js_1 = require("../helpers/finish-world.js");
const made_unit_world_js_1 = require("../helpers/made-unit-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const TOOL = 'custom_tool';
(0, node_test_1.default)('MADE-UNIT-1: a kind that is gone keeps its piece in stock', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('made-unit-gone', async ({ connection, pool }) => {
        const base = (0, made_unit_world_js_1.unitsBase)();
        const kind = [
            {
                kind: 'addRecordType',
                label: 'Tool',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Tag', type: 'text', required: true }],
            },
            {
                kind: 'addLink',
                entity: (0, part_for_record_designs_js_1.entity)(TOOL),
                label: 'Finish',
                target: (0, part_for_record_designs_js_1.entity)(finish_world_js_1.FINISHED),
            },
        ];
        const choice = (0, index_js_1.draftOpenedRecord)((0, index_js_1.openedRecordTargets)((0, three_in_one_setup_js_1.normalized)((0, part_for_record_designs_js_1.changed)(base, { kind: 'changeSet', patches: kind }))), finish_world_js_1.IDS.finish, {
            record: (0, part_for_record_designs_js_1.entity)(TOOL),
            link: (0, part_for_record_designs_js_1.relation)(`${TOOL}_finish`),
            copies: [
                {
                    to: (0, part_for_record_designs_js_1.field)(`${TOOL}_tag`),
                    from: (0, part_for_record_designs_js_1.field)(`${finish_world_js_1.FINISHED}_lines_lot_or_serial_number`),
                },
            ],
        });
        const change = { kind: 'changeSet', patches: [...kind, choice] };
        const w = await (0, made_unit_world_js_1.unitsSteps)(await (0, finish_world_js_1.finishSteps)(await (0, part_for_record_world_js_1.partForRecordService)(base, change, 'made-unit-gone', connection, pool), pool), pool);
        try {
            const saw = await w.byUnit('SAW');
            const finish = await w.piece(await w.job('Job', saw, '1'), saw, 'T-1');
            await w.putIn(finish);
            const tools = async () => (await w.world.list('northstar.app:query.custom_tool_list')).map(({ values }) => values[(0, part_for_record_designs_js_1.field)(`${TOOL}_tag`)]);
            strict_1.default.deepEqual(await tools(), ['T-1']);
            strict_1.default.equal((await w.service.rollback()).status, 'rolledBack');
            const undo = await w.undone(finish, '1');
            const gone = /a record was made of this piece, of a kind this application no longer has\. Bring that kind back first\./u;
            await strict_1.default.rejects(w.review(finish_world_js_1.IDS.undoFinish, undo), gone);
            await strict_1.default.rejects(w.takeOut(undo), gone);
            strict_1.default.deepEqual(await w.held(saw), ['1', '80.00']);
            await w.publish(change);
            strict_1.default.deepEqual(await tools(), ['T-1']);
            await w.takeOut(undo);
            strict_1.default.deepEqual(await tools(), []);
            strict_1.default.deepEqual(await w.held(saw), ['0', '0.00']);
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
