"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-759 (estimate 150 s)
/**
 * LINES-MOVE-1 on PostgreSQL: who may move a line and what they are told, a
 * second company, two people at once, and until when a move is taken back.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const lines_move_fixture_js_1 = require("../helpers/lines-move-fixture.js");
const lines_move_world_js_1 = require("../helpers/lines-move-world.js");
const record_follows_fixture_js_1 = require("../helpers/record-follows-fixture.js");
const FOUR = [
    ['Strip', '1', '10.00'],
    ['Clean', '1', '20.00'],
    ['Weld', '1', '30.00'],
    ['Paint', '1', '40.00'],
];
const CHANGED = /Something changed since you read this|Something has happened with a moved line since|not on this record any more/u;
(0, node_test_1.default)('who may move a line, and what they are told', (t) => (0, lines_move_world_js_1.linesMoveWorld)(async (w) => {
    const customer = await w.customer('Harbour Works');
    const alike = { customer };
    const pair = async (name) => ({
        a: await w.order(`${name}-1`, FOUR, alike),
        b: await w.order(`${name}-2`, FOUR, alike),
    });
    const read = async (recordId, choice) => {
        const shown = await w.review(recordId, choice);
        strict_1.default.ok(shown?.kind === 'preview', JSON.stringify(shown));
        return {
            read: String(shown.carries?.read),
            revision: (await w.stored(lines_move_fixture_js_1.WO, recordId)).revision,
        };
    };
    const count = async (...ids) => (await Promise.all(ids.map((one) => w.tasks(one)))).map((tasks) => tasks.length);
    await t.test('two people with the same line: one moves it', async () => {
        const { a, b } = await pair('S');
        const c = await w.order('S-3', FOUR, alike);
        const [one, two] = [b, c].map(({ recordId }) => ({
            lines: [a.tasks[0]],
            into: recordId,
        }));
        const seen = [await read(a.recordId, one), await read(a.recordId, two)];
        const said = await Promise.all([
            w.confirm(a.recordId, one, seen[0]),
            w.confirm(a.recordId, two, { ...seen[1], actor: 'buyer' }),
        ]);
        strict_1.default.equal(said.filter((one) => one.startsWith('Moved: 1 line')).length, 1, said.join(' | '));
        strict_1.default.match(said.find((one) => !one.startsWith('Moved')), CHANGED);
        const [left, ...went] = await count(a.recordId, b.recordId, c.recordId);
        strict_1.default.equal(left, 3);
        strict_1.default.equal(went[0] + went[1], 9);
    });
    await t.test('there and here at once: no deadlock is shown', async () => {
        for (let round = 0; round < 5; round += 1) {
            const { a, b } = await pair(`X${String(round)}`);
            const there = { lines: [a.tasks[0]], into: b.recordId };
            const here = { lines: [b.tasks[0]], into: a.recordId };
            const seen = [
                await read(a.recordId, there),
                await read(b.recordId, here),
            ];
            const said = await Promise.all([
                w.confirm(a.recordId, there, seen[0]),
                w.confirm(b.recordId, here, seen[1]),
            ]);
            strict_1.default.ok(said.some((one) => one.startsWith('Moved')), said.join(' | '));
            for (const one of said)
                if (!one.startsWith('Moved'))
                    strict_1.default.match(one, CHANGED);
            const [x, y] = await count(a.recordId, b.recordId);
            strict_1.default.equal(x + y, 8);
        }
    });
    await t.test('a clock that starts at the same time', async () => {
        for (let round = 0; round < 3; round += 1) {
            const { a, b } = await pair(`T${String(round)}`);
            const choice = { lines: [a.tasks[0]], into: b.recordId };
            const seen = await read(a.recordId, choice);
            const [said, clocked] = await Promise.all([
                w.confirm(a.recordId, choice, seen),
                w.clockIn(a.tasks[0]).catch((error) => error),
            ]);
            // Whoever is second sees what the first did.
            if (!said.startsWith('Moved'))
                strict_1.default.match(said, /clocked in on it|Something changed/u);
            if (!(clocked instanceof Error))
                await w.time.settle();
            const [x, y] = await count(a.recordId, b.recordId);
            strict_1.default.equal(x + y, 8);
        }
    });
    await t.test('a second move, or a changed line: no way back', async () => {
        const { a, b } = await pair('B');
        await w.moveLines(a.recordId, {
            lines: [a.tasks[0]],
            into: b.recordId,
        });
        // Something else changes on both records: it can still be taken back.
        await w.edit(lines_move_fixture_js_1.WO, a.recordId, { name: 'B-1 new' });
        await w.edit(lines_move_fixture_js_1.TASK, b.tasks[0], { hours: '7' });
        strict_1.default.ok((await w.offer(a.recordId)).back);
        await w.moveLines(a.recordId, {
            lines: [a.tasks[1]],
            into: b.recordId,
        });
        // The last one goes back; the one before it is not the last any more.
        strict_1.default.equal(await w.moveLines(a.recordId, { lines: [], into: 'back' }), 'Moved: 1 line from B-2.');
        strict_1.default.equal((await w.offer(a.recordId)).back, null);
        strict_1.default.deepEqual(await count(a.recordId, b.recordId), [3, 5]);
        await w.moveLines(a.recordId, {
            lines: [a.tasks[2]],
            into: b.recordId,
        });
        await w.edit(lines_move_fixture_js_1.TASK, a.tasks[2], { hours: '8' });
        strict_1.default.match(await w.moveLines(a.recordId, { lines: [], into: 'back' }), /Something has happened with a moved line since\. Nothing was moved back/u, 'a line that was changed since was moved back');
    });
    await t.test('a new one with a line of its own stays when the move goes back', async () => {
        const { a } = await pair('N');
        await w.moveLines(a.recordId, {
            lines: [a.tasks[3]],
            into: 'new',
            name: 'N-3',
        });
        const made = (await w.rows(lines_move_fixture_js_1.WO, customer)).find(({ values }) => JSON.stringify(values).includes('"N-3"'));
        await w.add(lines_move_fixture_js_1.TASK, { line_number: '9', task: 'Own', cost: '1' }, { parent: made.recordId });
        const shown = await w.review(a.recordId, { lines: [], into: 'back' });
        strict_1.default.ok(shown?.kind === 'preview', JSON.stringify(shown));
        strict_1.default.match(shown.summary, /was changed since and stays\./u);
        await w.moveLines(a.recordId, { lines: [], into: 'back' });
        strict_1.default.deepEqual(await w.tasks(made.recordId), ['9 Own']);
        strict_1.default.equal((await w.tasks(a.recordId)).length, 4);
    });
    await t.test('another company: as if it did not exist', async () => {
        const { a } = await pair('C');
        const { recordId: far } = await w.add(lines_move_fixture_js_1.WO, { name: 'Far' }, alike, {
            company: w.time.companyB,
        });
        const said = async (into) => w.moveLines(a.recordId, { lines: [a.tasks[0]], into });
        strict_1.default.match(await said(far), /not open for these lines/u);
        strict_1.default.equal(await said(far), await said((0, node_crypto_1.randomUUID)()), 'a record of another company could be told from none');
        const { revision } = await w.stored(lines_move_fixture_js_1.WO, a.recordId);
        const shown = await w.as('manager', (view) => w.app.runtime.operationGateway.previewTaskStep(view, (0, record_follows_fixture_js_1.id)('operation', 'work_order_move_work_order_lines_generate'), {
            recordId: a.recordId,
            expectedRevision: revision,
            company: w.time.companyB,
        }));
        strict_1.default.equal(shown?.kind, 'refused');
        strict_1.default.doesNotMatch(JSON.stringify(shown), /Strip|C-1/u, 'the lines were told in a company they do not belong to');
    });
    // From here on the buyer loses one right after the other.
    const asBuyer = (recordId, choice) => w.moveLines(recordId, choice, { actor: 'buyer' });
    await t.test('who may not see clocked time reads no name', async () => {
        const { a, b } = await pair('K');
        const clock = await w.clockIn(a.tasks[0]);
        await w.take('work_order_lines_time_entries');
        const said = await asBuyer(a.recordId, {
            lines: [a.tasks[0]],
            into: b.recordId,
        });
        strict_1.default.match(said, /Tasks 1 Strip: something stands on it that this page may not tell you\. Nothing was moved\./u, 'who is on the clock was told to somebody who may not read it');
        await w.clockOut(a.tasks[0], clock);
    });
    /** Refused at the review, and by force with a manager's own reading. */
    const refusedTo = async (a, choice) => {
        const before = await count(a.recordId);
        const shown = await w
            .review(a.recordId, choice, { actor: 'buyer' })
            .catch((error) => error);
        strict_1.default.ok(shown instanceof Error || shown?.kind === 'refused', JSON.stringify(shown));
        const forced = await w.confirm(a.recordId, choice, {
            ...(await read(a.recordId, choice)),
            actor: 'buyer',
        });
        strict_1.default.doesNotMatch(forced, /^Moved/u, 'a line was moved without the right');
        strict_1.default.deepEqual(await count(a.recordId), before);
    };
    await t.test('tasks but not parts: only a task without one', async () => {
        const { a, b } = await pair('P');
        await w.part(a.recordId, 1, 'Rod', a.tasks[0]);
        await w.take('work_order_parts_update');
        await refusedTo(a, { lines: [a.tasks[0]], into: b.recordId });
        strict_1.default.equal(await asBuyer(a.recordId, {
            lines: [a.tasks[1]],
            into: b.recordId,
        }), 'Moved: 1 line to P-2.');
    });
    await t.test('may not add one: only into one that is there', async () => {
        const { a, b } = await pair('A');
        await w.take('work_order_create');
        await refusedTo(a, { lines: [a.tasks[0]], into: 'new', name: 'A-3' });
        strict_1.default.equal(await asBuyer(a.recordId, {
            lines: [a.tasks[0]],
            into: b.recordId,
        }), 'Moved: 1 line to A-2.');
    });
    await t.test('may not edit the lines, then not the records', async () => {
        const { a, b } = await pair('R');
        const choice = { lines: [a.tasks[0]], into: b.recordId };
        await w.take('work_order_lines_update');
        await refusedTo(a, choice);
        await w.take('work_order_update');
        await refusedTo(a, choice);
    });
}));
