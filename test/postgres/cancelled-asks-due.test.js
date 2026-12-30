"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-795 (estimate 60 s)
/**
 * CANCELLED-ASKS-1: what is due again. A plan last done on 31 January 2024 and
 * due every month is overdue. Dropped, it is due for nothing; taken up again,
 * it is overdue as before.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const due_fixture_js_1 = require("../helpers/due-fixture.js");
const due_world_js_1 = require("../helpers/due-world.js");
(0, node_test_1.default)('CANCELLED-ASKS-1: a dropped record is due for nothing', { timeout: 600_000 }, async () => {
    await (0, due_world_js_1.withDueWorld)('cancelled-asks-due', async (w) => {
        const values = { months: '1', last_done: '2024-01-31' };
        const machine = await w.add('machine', { name: 'M' });
        const links = { machine: machine.recordId };
        const plan = await w.add('plan', { name: 'Mine', ...values }, links);
        await w.add('plan', { name: 'Beside it', ...values }, links);
        const second = await w.secondCompany();
        const theirs = await w.add('machine', { name: 'T' }, {}, { company: second });
        await w.add('plan', { name: 'Theirs', ...values }, { machine: theirs.recordId }, { company: second });
        const due = async (company = w.company) => {
            const { rows, counts } = await w.list({ company });
            return [
                rows
                    .filter(({ status }) => status === 'overdue')
                    .map(({ title }) => title)
                    .sort(),
                counts.overdue,
            ];
        };
        const own = async () => (await w.list({ record: { entityId: due_fixture_js_1.DUE.plan, id: plan.recordId } }))
            .rows.length;
        strict_1.default.deepEqual(await due(), [['Beside it', 'Mine'], 2]);
        const dropped = await w.press('custom_plan_action_drop', plan);
        strict_1.default.deepEqual(await due(), [['Beside it'], 1], 'a dropped record is still due');
        strict_1.default.equal(await own(), 0);
        strict_1.default.deepEqual(await due(second), [['Theirs'], 1]);
        await w.press('custom_plan_action_take_up_again', dropped);
        strict_1.default.deepEqual(await due(), [['Beside it', 'Mine'], 2]);
        strict_1.default.equal(await own(), 1);
    }, (0, due_fixture_js_1.dueRelease)([
        ...(0, due_fixture_js_1.dueChain)(),
        {
            kind: 'declareLifecycle',
            entity: due_fixture_js_1.DUE.plan,
            initial: 'Open',
            states: [{ label: 'Open' }, { label: 'Dropped' }],
            transitions: [
                { label: 'Drop', from: 'Open', to: 'Dropped', cancels: true },
                { label: 'Take up again', from: 'Dropped', to: 'Open' },
            ],
        },
    ]));
});
