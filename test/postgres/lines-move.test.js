"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-763 (estimate 120 s)
/**
 * LINES-MOVE-1 on PostgreSQL: 5 tasks of 326.50 together, 2 of them, 101.25,
 * split off into a new work order or put into one that is open, and taken back.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const lines_move_fixture_js_1 = require("../helpers/lines-move-fixture.js");
const lines_move_world_js_1 = require("../helpers/lines-move-world.js");
const record_follows_fixture_js_1 = require("../helpers/record-follows-fixture.js");
const TASKS = [
    ['Strip', '1', '50.00'],
    ['Clean', '2', '75.25'],
    ['Repair', '3', '100.00'],
    ['Weld', '1.5', '60.00'],
    ['Paint', '0.5', '41.25'],
];
(0, node_test_1.default)('chosen lines go to another record of the type, or into a new one', (t) => (0, lines_move_world_js_1.linesMoveWorld)(async (w) => {
    const customer = await w.customer('Harbour Works');
    const unit = (await w.add('unit', { name: 'Pump 7' })).recordId;
    const alike = { customer, unit };
    await t.test('two of five tasks into a new one: 225.25 and 101.25', async () => {
        const wo = await w.order('W-1', TASKS, alike);
        await w.part(wo.recordId, 1, 'Rod', wo.tasks[3]);
        await w.part(wo.recordId, 2, 'Rag', wo.tasks[1]);
        strict_1.default.equal(await w.cost(wo.recordId), '326.50');
        const offer = await w.offer(wo.recordId);
        strict_1.default.deepEqual(offer.lines.map(({ label, stop }) => [label, stop]), TASKS.map(([task], at) => [`Tasks ${String(at + 1)} ${task}`, null]));
        const choice = {
            lines: [wo.tasks[3], wo.tasks[4]],
            into: 'new',
            name: 'W-2',
        };
        const shown = await w.review(wo.recordId, choice);
        strict_1.default.equal(shown?.kind, 'preview', JSON.stringify(shown));
        strict_1.default.deepEqual(shown.rows, [
            ['Tasks 4 Weld', 'Parts 1 Rod', 'nothing'],
            ['Tasks 5 Paint', 'nothing more', 'nothing'],
        ]);
        strict_1.default.equal(await w.moveLines(wo.recordId, choice), 'Moved: 2 lines to W-2.');
        const [made] = (await w.rows(lines_move_fixture_js_1.WO, customer)).filter((one) => one.recordId !== wo.recordId);
        strict_1.default.equal(await w.cost(wo.recordId), '225.25');
        strict_1.default.equal(await w.cost(made.recordId), '101.25');
        strict_1.default.deepEqual(await w.tasks(wo.recordId), [
            '1 Strip',
            '2 Clean',
            '3 Repair',
        ]);
        strict_1.default.deepEqual(await w.tasks(made.recordId), ['1 Weld', '2 Paint']);
        strict_1.default.deepEqual(await w.parts(wo.recordId), ['Rag']);
        strict_1.default.deepEqual(await w.parts(made.recordId), ['Rod']);
        const { values } = await w.stored(lines_move_fixture_js_1.WO, made.recordId);
        strict_1.default.ok(JSON.stringify(values).includes('open'));
        // The same line: its ID is the one it had.
        strict_1.default.ok((await w.rows(lines_move_fixture_js_1.TASK, made.recordId)).some((one) => one.recordId === wo.tasks[3]));
        const back = await w.offer(wo.recordId);
        strict_1.default.equal(back.back?.label, 'Take the last move back: 2 lines from W-2');
        strict_1.default.equal(await w.moveLines(wo.recordId, { lines: [], into: 'back' }), 'Moved: 2 lines from W-2.');
        strict_1.default.equal(await w.cost(wo.recordId), '326.50');
        strict_1.default.deepEqual(await w.tasks(wo.recordId), TASKS.map(([task], at) => `${String(at + 1)} ${task}`));
        strict_1.default.deepEqual(await w.parts(wo.recordId), ['Rag', 'Rod']);
        strict_1.default.equal((await w.rows(lines_move_fixture_js_1.WO, customer)).length, 1, 'the one that was made is archived');
    });
    const one = async (name, links = alike) => (await w.order(name, [['Look', '1', '10.00']], links)).recordId;
    await t.test('two tasks into one that is open, and back', async () => {
        const from = await w.order('J-1', TASKS, alike);
        const to = await w.order('J-2', [['Look', '1', '10.00']], alike);
        await w.move(lines_move_fixture_js_1.WO, to.recordId, 'start');
        strict_1.default.ok((await w.offer(from.recordId)).records.some(({ label }) => label === 'J-2'));
        const choice = { lines: from.tasks.slice(3), into: to.recordId };
        strict_1.default.equal(await w.moveLines(from.recordId, choice), 'Moved: 2 lines to J-2.');
        strict_1.default.equal(await w.cost(from.recordId), '225.25');
        strict_1.default.equal(await w.cost(to.recordId), '111.25');
        strict_1.default.deepEqual(await w.tasks(to.recordId), [
            '1 Look',
            '2 Weld',
            '3 Paint',
        ]);
        // From the other one's page too.
        strict_1.default.equal(await w.moveLines(to.recordId, { lines: [], into: 'back' }), 'Moved: 2 lines to J-1.');
        strict_1.default.equal(await w.cost(from.recordId), '326.50');
        strict_1.default.equal(await w.cost(to.recordId), '10.00');
    });
    await t.test('only one open record of the same customer and unit', async () => {
        const from = await w.order('O-1', TASKS, alike);
        const others = {
            customer: await one('O-2', {
                ...alike,
                customer: await w.customer('Mill Road Joinery'),
            }),
            unit: await one('O-3', {
                ...alike,
                unit: (await w.add('unit', { name: 'Pump 8' })).recordId,
            }),
            none: await one('O-4', { unit }),
            done: await one('O-5'),
        };
        await w.move(lines_move_fixture_js_1.WO, others.done, 'start');
        await w.move(lines_move_fixture_js_1.WO, others.done, 'finish');
        const { records } = await w.offer(from.recordId);
        strict_1.default.deepEqual(records.filter(({ label }) => label.startsWith('O-')), []);
        for (const into of [...Object.values(others), from.recordId])
            strict_1.default.match(await w.moveLines(from.recordId, { lines: [from.tasks[0]], into }), /that record is not open for these lines\. .*Nothing was moved\./u);
        strict_1.default.equal(await w.cost(from.recordId), '326.50');
        const bare = await w.order('O-6', TASKS, {});
        const twin = await one('O-7', {});
        strict_1.default.match(await w.moveLines(bare.recordId, {
            lines: [bare.tasks[0]],
            into: twin,
        }), /not open for these lines/u, 'a line went between two records without a customer');
    });
    await t.test('a running clock stops it, by name; hours go along', async () => {
        const wo = await w.order('C-1', TASKS, alike);
        const [task] = wo.tasks;
        const entry = await w.clockIn(task);
        const choice = { lines: [task], into: 'new', name: 'C-2' };
        strict_1.default.match(await w.moveLines(wo.recordId, choice), /Tasks 1 Strip: .* is clocked in on it\. Nothing was moved\.$/u);
        await w.clockOut(task, entry);
        const shown = await w.review(wo.recordId, choice);
        strict_1.default.equal(shown?.kind, 'preview', JSON.stringify(shown));
        strict_1.default.deepEqual(shown.rows, [
            ['Tasks 1 Strip', 'its hours', 'nothing'],
        ]);
        strict_1.default.equal(await w.moveLines(wo.recordId, choice), 'Moved: 1 line to C-2.');
        const again = await w.clockIn(task);
        await w.clockOut(task, again);
        strict_1.default.match(await w.moveLines(wo.recordId, { lines: [], into: 'back' }), /Something has happened with a moved line since\. Nothing was moved back/u);
    });
    await t.test('the yes is for what was read, on the page', async () => {
        const wo = await w.order('Y-1', TASKS, alike);
        const choice = { lines: [wo.tasks[0]], into: 'new', name: 'Y-2' };
        const read = async () => {
            const shown = await w.review(wo.recordId, choice);
            strict_1.default.ok(shown?.kind === 'preview', JSON.stringify(shown));
            return String(shown.carries?.read);
        };
        const before = await read();
        for (const channel of ['AGENT', 'API', 'IMPORT'])
            strict_1.default.match(await w.confirm(wo.recordId, choice, { read: before, channel }), /Nothing was moved\./u);
        strict_1.default.match(await w.confirm(wo.recordId, choice), /Read first/u);
        const { revision } = await w.stored(lines_move_fixture_js_1.WO, wo.recordId);
        await w.edit(lines_move_fixture_js_1.TASK, wo.tasks[0], { hours: '9' });
        strict_1.default.match(await w.confirm(wo.recordId, choice, { read: before }), /Something changed since you read this/u);
        strict_1.default.match(await w.confirm(wo.recordId, choice, {
            read: await read(),
            revision: revision + 9,
        }), /Something changed since you read this/u);
        // Sent twice: moved once, answered twice.
        const key = (0, node_crypto_1.randomUUID)();
        const now = {
            read: await read(),
            key,
            revision: (await w.stored(lines_move_fixture_js_1.WO, wo.recordId)).revision,
        };
        strict_1.default.equal(await w.confirm(wo.recordId, choice, now), 'Moved: 1 line to Y-2.');
        strict_1.default.equal(await w.confirm(wo.recordId, choice, now), 'Moved: 1 line to Y-2.');
        strict_1.default.equal((await w.tasks(wo.recordId)).length, 4);
    });
    await t.test('a plain edit never changes the record of a line', async () => {
        const wo = await w.order('E-1', TASKS, alike);
        const to = await one('E-2');
        await strict_1.default.rejects(w.press((0, record_follows_fixture_js_1.id)('operation', `${lines_move_fixture_js_1.TASK}_update`), {
            recordId: wo.tasks[0],
            expectedRevision: 1,
            patch: {},
            relations: { [(0, record_follows_fixture_js_1.id)('relation', `${lines_move_fixture_js_1.TASK}_parent`)]: to },
        }));
        strict_1.default.equal((await w.tasks(wo.recordId)).length, 5);
    });
    await t.test('order lines onto a second delivery', async () => {
        const at = { type: lines_move_fixture_js_1.DELIVERY, operationId: lines_move_fixture_js_1.MOVE_GOODS };
        const make = async (name) => (await w.add(lines_move_fixture_js_1.DELIVERY, { name }, { customer })).recordId;
        const [first, second] = [await make('D-1'), await make('D-2')];
        const lines = [];
        for (const [n, goods] of ['Bolts', 'Nuts', 'Tape'].entries())
            lines.push((await w.add(lines_move_fixture_js_1.GOODS, { line_number: String(n + 1), goods, quantity: '4' }, { parent: first })).recordId);
        strict_1.default.equal(await w.moveLines(first, { lines: lines.slice(1), into: second }, at), 'Moved: 2 lines to D-2.');
        strict_1.default.equal((await w.rows(lines_move_fixture_js_1.GOODS, first)).length, 1);
        strict_1.default.equal((await w.rows(lines_move_fixture_js_1.GOODS, second)).length, 2);
        await w.move(lines_move_fixture_js_1.DELIVERY, second, 'confirm');
        strict_1.default.match(await w.moveLines(first, { lines: [lines[0]], into: second }, at), /not open for these lines/u);
    });
}));
