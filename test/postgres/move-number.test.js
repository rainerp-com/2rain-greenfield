"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-607 (estimate 200 s)
/**
 * SMALL-GAPS-275 on PostgreSQL (HIRE S41): a quote has its number, and
 * “Agree” gives the contract number from a series of its own. Going back keeps
 * it, a new agreement gets the next one, and no number is given twice: not to
 * people at the same moment, not after an archive, not when another record's
 * action makes the move. Each company counts for itself. Also in a workshop.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const move_number_fixture_js_1 = require("../helpers/move-number-fixture.js");
const proof2_repair_world_js_1 = require("../helpers/proof2-repair-world.js");
(0, node_test_1.default)('a number that an action gives', { timeout: 900_000 }, (t) => (0, proof2_repair_world_js_1.withRepairWorld)('move-number', [move_number_fixture_js_1.TYPES, move_number_fixture_js_1.STEP, move_number_fixture_js_1.QUOTE_NUMBER, move_number_fixture_js_1.CONTRACT_NUMBER, move_number_fixture_js_1.APPROVAL_NUMBER], async (w) => {
    const hire = (on = w) => on.create(move_number_fixture_js_1.HIRE, { name: 'Pump' });
    const numbers = async (id, on = w) => [
        await on.value(move_number_fixture_js_1.HIRE, id, 'quote_number'),
        await on.value(move_number_fixture_js_1.HIRE, id, 'contract_number'),
    ];
    await t.test('Q-1, then C-1, then C-2 for a new agreement', async () => {
        const id = await hire();
        strict_1.default.deepEqual(await numbers(id), ['Q-1', null]);
        await w.move(move_number_fixture_js_1.HIRE, id, 'agree');
        strict_1.default.deepEqual(await numbers(id), ['Q-1', 'C-1']);
        await w.move(move_number_fixture_js_1.HIRE, id, 'back_to_quote');
        strict_1.default.deepEqual(await numbers(id), ['Q-1', 'C-1']);
        await w.move(move_number_fixture_js_1.HIRE, id, 'agree');
        strict_1.default.deepEqual(await numbers(id), ['Q-1', 'C-2']);
        // Reopening leads to the same stage and is no new agreement.
        await w.move(move_number_fixture_js_1.HIRE, id, 'close');
        await w.move(move_number_fixture_js_1.HIRE, id, 'reopen');
        strict_1.default.deepEqual(await numbers(id), ['Q-1', 'C-2']);
        // Every number it had stays in its history.
        const { rows } = await w.pool.query(`SELECT DISTINCT c#>>'{newState,value}' AS given
             FROM platform.trust_business_change_documents d, jsonb_array_elements(d.changes) c
            WHERE d.record_id=$1 AND c#>>'{newState,value}' LIKE 'C-%' ORDER BY 1`, [id]);
        strict_1.default.deepEqual(rows.map(({ given }) => given), ['C-1', 'C-2']);
    });
    await t.test('nobody types it', async () => {
        const id = await hire();
        strict_1.default.match(await (0, proof2_repair_world_js_1.said)(w.edit(move_number_fixture_js_1.HIRE, id, { contract_number: 'C-99' })), /MODULE_|OPERATION_/u);
        strict_1.default.equal((await numbers(id))[1], null);
    });
    await t.test('twelve people at the same moment', async () => {
        const ids = await Promise.all(Array.from({ length: 12 }, () => hire()));
        await Promise.all(ids.map((id) => w.move(move_number_fixture_js_1.HIRE, id, 'agree')));
        const given = await Promise.all(ids.map((id) => numbers(id)));
        for (const at of [0, 1])
            strict_1.default.equal(new Set(given.map((pair) => pair[at])).size, 12);
        strict_1.default.deepEqual(given
            .map(([, c]) => Number(String(c).slice(2)))
            .sort((a, b) => a - b), Array.from({ length: 12 }, (_, at) => at + 3));
        // Two presses on one record: one agreement, one number.
        const one = await hire();
        const both = await w.onRecord(move_number_fixture_js_1.HIRE, one);
        const done = await Promise.all([1, 2].map(() => w.tried(`${move_number_fixture_js_1.HIRE}_action_agree`, both)));
        strict_1.default.equal(done.filter((said) => said === 'succeeded').length, 1);
        strict_1.default.equal((await numbers(one))[1], 'C-15');
    });
    await t.test('an archived record keeps its number', async () => {
        const id = await hire();
        await w.move(move_number_fixture_js_1.HIRE, id, 'agree');
        strict_1.default.equal((await numbers(id))[1], 'C-16');
        strict_1.default.equal(await w.archive(move_number_fixture_js_1.HIRE, id), 'succeeded');
        const next = await hire();
        await w.move(move_number_fixture_js_1.HIRE, next, 'agree');
        strict_1.default.equal((await numbers(next))[1], 'C-17');
    });
    await t.test('a workshop: two actions, and a visit that does one', async () => {
        const approval = (id) => w.value(move_number_fixture_js_1.JOB, id, 'approval_number');
        const [a, b, c] = await Promise.all(['A', 'B', 'C'].map((name) => w.create(move_number_fixture_js_1.JOB, { name })));
        await w.move(move_number_fixture_js_1.JOB, a, 'approve');
        await w.move(move_number_fixture_js_1.JOB, b, 'approve_by_phone');
        const visit = await w.create(move_number_fixture_js_1.VISIT, { name: 'Visit' }, { job: c });
        await (0, move_number_fixture_js_1.finishVisit)(w.app.runtime, w.company, visit);
        strict_1.default.equal(await w.state(move_number_fixture_js_1.JOB, c), 'approved');
        strict_1.default.deepEqual([await approval(a), await approval(b), await approval(c)], ['A-0101', 'A-0102', 'A-0103']);
    });
    await t.test('another company counts for itself', async () => {
        const other = w.over(await w.secondCompany('Southfield', 'SF'));
        const id = await hire(other);
        await other.move(move_number_fixture_js_1.HIRE, id, 'agree');
        strict_1.default.deepEqual(await numbers(id, other), ['Q-1', 'C-1']);
    });
}));
