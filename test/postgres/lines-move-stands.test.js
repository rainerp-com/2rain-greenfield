"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-761 (estimate 120 s)
/**
 * LINES-MOVE-1 on PostgreSQL, the code review of slice 1: nothing is made or
 * bought twice, nothing is left behind in silence, a record that a move made
 * stays while something of its own stands on it, and a move goes back only
 * between records that still agree.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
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
const BACK = { lines: [], into: 'back' };
(0, node_test_1.default)('what stands on lines and records stays true after a move', (t) => (0, lines_move_world_js_1.linesMoveWorld)(async (w) => {
    const customer = await w.customer('Harbour Works');
    const alike = { customer };
    /** The live record of this name, and its tasks moved there. */
    const named = async (name) => (await w.rows(lines_move_fixture_js_1.WO, customer)).find(({ values }) => values[(0, record_follows_fixture_js_1.id)('field', `${lines_move_fixture_js_1.WO}_name`)] === name)?.recordId;
    const split = async (name) => {
        const from = await w.order(`${name}-1`, TASKS, alike);
        strict_1.default.equal(await w.moveLines(from.recordId, {
            lines: from.tasks.slice(3),
            into: 'new',
            name: `${name}-2`,
        }), `Moved: 2 lines to ${name}-2.`);
        return { ...from, made: (await named(`${name}-2`)) };
    };
    await t.test('bought once for each task: 326.50 before and after', async () => {
        const buy = async (recordId) => w.press(lines_move_fixture_js_1.BUY, {
            recordId,
            expectedRevision: (await w.stored(lines_move_fixture_js_1.WO, recordId)).revision,
        });
        /** What is bought and not called off, for these work orders. */
        const bought = async (...orders) => {
            const live = (await Promise.all(orders.map((one) => w.rows(lines_move_fixture_js_1.PURCHASE, one))))
                .flat()
                .filter(({ values }) => !JSON.stringify(values).includes('called_off'));
            return [
                live.length,
                live
                    .reduce((sum, { values }) => sum + Number(values[(0, record_follows_fixture_js_1.id)('field', `${lines_move_fixture_js_1.PURCHASE}_cost`)]), 0)
                    .toFixed(2),
            ];
        };
        const one = await w.order('B-1', TASKS, alike);
        await buy(one.recordId);
        strict_1.default.deepEqual(await bought(one.recordId), [5, '326.50']);
        const choice = {
            lines: one.tasks.slice(3),
            into: 'new',
            name: 'B-2',
        };
        strict_1.default.match(await w.moveLines(one.recordId, choice), /Tasks 4 Weld: a record was made from it\. Tasks 5 Paint: a record was made from it\. Nothing was moved\./u, 'a task that was bought for went where it is bought again');
        // Called off, its task goes, and is bought once where it stands.
        for (const { recordId, values } of await w.rows(lines_move_fixture_js_1.PURCHASE, one.recordId))
            if (/"(?:Weld|Paint)"/u.test(JSON.stringify(values)))
                await w.move(lines_move_fixture_js_1.PURCHASE, recordId, 'call_off');
        strict_1.default.deepEqual(await bought(one.recordId), [3, '225.25']);
        strict_1.default.equal(await w.moveLines(one.recordId, choice), 'Moved: 2 lines to B-2.');
        const other = (await named('B-2'));
        await buy(other);
        strict_1.default.deepEqual(await bought(one.recordId, other), [5, '326.50']);
        // And what was made since keeps the move from being taken back.
        strict_1.default.match(await w.moveLines(one.recordId, BACK), /Something has happened with a moved line since/u);
    });
    await t.test('somebody is clocked in on the new one: it stays open', async () => {
        const one = await split('C');
        await w.time.clockIn(w.time.ana, `custom_${lines_move_fixture_js_1.WO}`, one.made);
        const shown = await w.review(one.recordId, BACK);
        strict_1.default.ok(shown?.kind === 'preview', JSON.stringify(shown));
        strict_1.default.match(shown.summary, /has something of its own now and stays/u);
        await w.moveLines(one.recordId, BACK);
        strict_1.default.equal(await w.cost(one.recordId), '326.50');
        strict_1.default.equal(await named('C-2'), one.made, 'a record with a running clock was archived');
    });
    await t.test('a cost of 40.00 names the new one: it stays', async () => {
        const one = await split('F');
        await w.add(lines_move_fixture_js_1.COST, { name: 'Freight', amount: '40' }, { [lines_move_fixture_js_1.WO]: one.made });
        await w.moveLines(one.made, BACK);
        strict_1.default.equal(await w.cost(one.recordId), '326.50');
        strict_1.default.equal(await named('F-2'), one.made, 'a record that carries a cost was archived');
        // Without either it is archived, from its own page too.
        const plain = await split('G');
        strict_1.default.equal(await w.moveLines(plain.made, BACK), 'Moved: 2 lines to G-1.');
        strict_1.default.equal(await named('G-2'), undefined);
    });
    await t.test('part 550 of a ticked task is not left behind', async () => {
        const one = await w.order('P-1', TASKS, alike);
        const [first, second] = one.tasks;
        const part = await w.part(one.recordId, 1, 'Bolt', first);
        const last = await w.part(one.recordId, 550, 'Rod', second);
        const table = `north_star_module."${w.tableOf(lines_move_fixture_js_1.PARTS)}"`;
        const { rows } = await w.admin.query(`SELECT string_agg(quote_ident(column_name), ',') AS columns
             FROM information_schema.columns
            WHERE (table_schema, table_name) = ('north_star_module', $1) AND is_generated = 'NEVER'`, [w.tableOf(lines_move_fixture_js_1.PARTS)]);
        const { columns } = rows[0];
        await w.admin.query(`INSERT INTO ${table} (${columns}) SELECT ${columns}
             FROM (SELECT (jsonb_populate_record(p, jsonb_build_object('record_id', gen_random_uuid(), $2::text, n))).*
                     FROM ${table} p, generate_series(2, 549) n WHERE p.record_id = $1) more`, [
            part,
            (0, storage_js_1.physicalNameFor)('column', (0, record_follows_fixture_js_1.id)('field', `${lines_move_fixture_js_1.PARTS}_line_number`)),
        ]);
        const TOO_MANY = /more than 500 lines of Parts/u;
        strict_1.default.match(await w.moveLines(one.recordId, {
            lines: [second],
            into: 'new',
            name: 'P-2',
        }), TOO_MANY, 'a part of a moved task was left behind');
        await strict_1.default.rejects(w.offer(one.recordId), TOO_MANY);
        strict_1.default.ok((await w.rows(lines_move_fixture_js_1.PARTS, one.recordId)).some(({ recordId }) => recordId === last));
    });
    await t.test('given to another customer since: no way back', async () => {
        const one = await split('S');
        const south = await w.customer('Mill Road Joinery');
        // As the action that changes a customer leaves it.
        const column = (0, storage_js_1.physicalNameFor)('column', `${(0, record_follows_fixture_js_1.id)('relation', `${lines_move_fixture_js_1.WO}_customer`)}/target-record-id`);
        await w.admin.query(`UPDATE north_star_module."${w.tableOf(lines_move_fixture_js_1.WO)}" SET "${column}" = $2, revision = revision + 1 WHERE record_id = $1`, [one.recordId, south]);
        strict_1.default.equal((await w.offer(one.recordId)).back, null, 'lines of one customer went back to an order of another');
        for (const page of [one.recordId, one.made])
            strict_1.default.match(await w.moveLines(page, BACK), /One of the two records has moved on since\. Nothing was moved back/u, 'lines of one customer went back to an order of another');
        strict_1.default.equal(await w.cost(one.recordId), '225.25');
        strict_1.default.equal(await w.cost(one.made), '101.25');
    });
    await t.test('a job without a customer: split, and back to 326.50', async () => {
        const bare = await w.order('U-1', TASKS, {});
        strict_1.default.equal(await w.moveLines(bare.recordId, {
            lines: bare.tasks.slice(3),
            into: 'new',
            name: 'U-2',
        }), 'Moved: 2 lines to U-2.');
        strict_1.default.equal(await w.cost(bare.recordId), '225.25');
        strict_1.default.ok((await w.offer(bare.recordId)).back);
        strict_1.default.equal(await w.moveLines(bare.recordId, BACK), 'Moved: 2 lines from U-2.');
        strict_1.default.equal(await w.cost(bare.recordId), '326.50');
    });
    await t.test('the number of the new one is taken before any row is held', async () => {
        const at = { type: lines_move_fixture_js_1.DELIVERY, operationId: lines_move_fixture_js_1.MOVE_GOODS };
        const { recordId } = await w.add(lines_move_fixture_js_1.DELIVERY, { name: 'D' }, alike);
        const { recordId: line } = await w.add(lines_move_fixture_js_1.GOODS, { line_number: '1', goods: 'Bolts', quantity: '4' }, { parent: recordId });
        const choice = { lines: [line], into: 'new', name: 'D, second' };
        const shown = await w.review(recordId, choice, at);
        strict_1.default.ok(shown?.kind === 'preview', JSON.stringify(shown));
        const series = await w.as('manager', (view) => {
            const { operations } = view.projections.operation
                .payload;
            const [given] = operations.find((op) => op.operationId === (0, record_follows_fixture_js_1.id)('operation', `${lines_move_fixture_js_1.DELIVERY}_create`)).inputContract.assignedFields;
            return Promise.resolve([view.tenantId, view.environmentId, given.sequenceId].join(':'));
        });
        // Somebody who has the series, and then wants this delivery.
        const other = await w.admin.connect();
        try {
            await other.query('BEGIN');
            await other.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [series]);
            const moved = w.confirm(recordId, choice, {
                ...at,
                read: String(shown.carries?.read),
            });
            for (let waits = false; !waits;) {
                const { rows } = await w.admin.query("SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND NOT granted");
                waits = rows.length > 0;
                if (!waits)
                    await new Promise((next) => setTimeout(next, 20));
            }
            const free = async (type, one) => other
                .query(`SELECT 1 FROM north_star_module."${w.tableOf(type)}" WHERE record_id = $1 FOR UPDATE NOWAIT`, [one])
                .then(() => 'free', (error) => error.message);
            const said = [
                await free(lines_move_fixture_js_1.DELIVERY, recordId),
                await free(lines_move_fixture_js_1.GOODS, line),
            ];
            await other.query('ROLLBACK');
            strict_1.default.equal(await moved, 'Moved: 1 line to D, second.');
            strict_1.default.deepEqual(said, ['free', 'free'], 'rows were held before the number was taken');
        }
        finally {
            await other.query('ROLLBACK').catch(() => undefined);
            other.release();
        }
    });
}, 'lines-move-stands', (0, lines_move_fixture_js_1.linesStandRelease)()));
