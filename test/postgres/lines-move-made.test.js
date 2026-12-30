"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-757 (estimate 120 s)
/**
 * LINES-MOVE-1 on PostgreSQL: a record that a button made keeps its source
 * while lines that left it stand on another one, so nothing is made twice.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const lines_move_fixture_js_1 = require("../helpers/lines-move-fixture.js");
const lines_move_world_js_1 = require("../helpers/lines-move-world.js");
const record_follows_fixture_js_1 = require("../helpers/record-follows-fixture.js");
(0, node_test_1.default)('what a button made is not made again while its lines stand elsewhere', (t) => (0, lines_move_world_js_1.linesMoveWorld)(async (w) => {
    const customer = await w.customer('Harbour Works');
    const unit = (await w.add('unit', { name: 'Pump 7' })).recordId;
    /** A stage of work with 5 tasks, and the work order its button made. */
    const made = async (name) => {
        const { recordId } = await w.add(lines_move_fixture_js_1.STAGE, { name }, { customer, unit });
        for (const n of [1, 2, 3, 4, 5])
            await w.add(`${lines_move_fixture_js_1.STAGE}_lines`, { line_number: String(n), task: `Job ${String(n)}`, cost: '10' }, { parent: recordId });
        await press(recordId);
        const order = (await w.rows(lines_move_fixture_js_1.WO, recordId))[0].recordId;
        const lines = (await w.offer(order)).lines.map((one) => one.id);
        return { stage: recordId, order, lines };
    };
    const press = async (recordId) => w.press(lines_move_fixture_js_1.MAKE, {
        recordId,
        expectedRevision: (await w.stored(lines_move_fixture_js_1.STAGE, recordId)).revision,
    });
    const count = async (stage) => (await w.rows(lines_move_fixture_js_1.WO, stage)).filter(({ values }) => !JSON.stringify(values).includes('_cancelled')).length;
    await t.test('cancelled with 2 of its 5 tasks elsewhere: the button makes none', async () => {
        const one = await made('Gate');
        strict_1.default.equal(await w.moveLines(one.order, {
            lines: one.lines.slice(3),
            into: 'new',
            name: 'Gate, painting',
        }), 'Moved: 2 lines to Gate, painting.');
        await w.move(lines_move_fixture_js_1.WO, one.order, 'cancel');
        await strict_1.default.rejects(press(one.stage), /already raised one/u, 'the same work was made twice');
        strict_1.default.equal(await count(one.stage), 0);
        // The two come back: then the cancelled one makes room, as ever.
        const [away] = (await w.rows(lines_move_fixture_js_1.WO, customer)).filter(({ values }) => JSON.stringify(values).includes('Gate, painting'));
        await w.move(lines_move_fixture_js_1.WO, away.recordId, 'cancel');
        await press(one.stage);
        strict_1.default.equal(await count(one.stage), 1);
    });
    await t.test('the undo of the press names the record its lines are on', async () => {
        const one = await made('Rail');
        await w.moveLines(one.order, {
            lines: one.lines.slice(3),
            into: 'new',
            name: 'Rail, painting',
        });
        const { revision } = await w.stored(lines_move_fixture_js_1.STAGE, one.stage);
        const shown = await w.as('manager', (view) => w.app.runtime.operationGateway.previewTaskStep(view, lines_move_fixture_js_1.UNDO, {
            recordId: one.stage,
            expectedRevision: revision,
            company: w.company,
        }));
        strict_1.default.equal(shown?.kind, 'refused');
        strict_1.default.match(shown.message, /Work order “Rail” has lines that are on Work order “Rail, painting” now\./u, 'an undo did not see lines on another record');
        strict_1.default.equal(await count(one.stage), 1);
    });
    await t.test('without a move, cancelled makes room as before', async () => {
        const one = await made('Step');
        await w.move(lines_move_fixture_js_1.WO, one.order, 'cancel');
        await press(one.stage);
        strict_1.default.equal(await count(one.stage), 1);
    });
    await t.test('worked out with a value of its record: 108.00 is not left as 120.00', async () => {
        const at = { type: lines_move_fixture_js_1.DELIVERY, operationId: lines_move_fixture_js_1.MOVE_GOODS };
        const make = async (name, charged) => {
            const { recordId } = await w.add(lines_move_fixture_js_1.DELIVERY, { name, part_charged: charged }, { customer });
            const line = await w.add(lines_move_fixture_js_1.GOODS, { line_number: '1', goods: 'Bolts', price: '120' }, { parent: recordId });
            return { recordId, line: line.recordId };
        };
        const amount = async (line) => Number((await w.stored(lines_move_fixture_js_1.GOODS, line)).values[(0, record_follows_fixture_js_1.id)('field', `${lines_move_fixture_js_1.GOODS}_amount`)]).toFixed(2);
        const [ninety, full, same] = [
            await make('D-90', '0.9'),
            await make('D-100', '1'),
            await make('D-91', '0.9'),
        ];
        strict_1.default.equal(await amount(ninety.line), '108.00');
        strict_1.default.match(await w.moveLines(ninety.recordId, { lines: [ninety.line], into: full.recordId }, at), /not open for these lines\. .*whatever else both must have alike/u, 'a line kept an amount that its new record does not give');
        strict_1.default.equal(await w.moveLines(ninety.recordId, { lines: [ninety.line], into: same.recordId }, at), 'Moved: 1 line to D-91.');
        strict_1.default.equal(await amount(ninety.line), '108.00');
    });
}, 'lines-move-made', (0, lines_move_fixture_js_1.linesMadeRelease)()));
