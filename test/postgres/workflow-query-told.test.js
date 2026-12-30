"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-846 (estimate 480 s)
/**
 * BATCH-284 on PostgreSQL: a workflow that reads a company's own query is told
 * of to nobody who may not read everything under it, also what only NAMES a row
 * (customers that every company shares); and one that reads a source which grows
 * by itself refuses no change: it rests, does nothing, and goes on again.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const monthly_books_designs_js_1 = require("../helpers/monthly-books-designs.js");
const postgres_js_1 = require("../helpers/postgres.js");
const who_owes_fixture_js_1 = require("../helpers/who-owes-fixture.js");
const workflow_flow_desk_js_1 = require("../helpers/workflow-flow-desk.js");
const workflow_flow_world_js_1 = require("../helpers/workflow-flow-world.js");
const DUE = 'northstar.steps:source.due';
const BILLS = ['office_bill', 'office_payment'];
const CALLER = [
    ['quillon', 'read'],
    ['quillon', 'update'],
    ...BILLS.map((type) => [type, 'read']),
];
const deskRole = {
    kind: 'saveStaffRole',
    role: {
        roleKey: 'desk',
        label: 'Desk',
        applicationPermissions: ['outing', 'quillon'].flatMap((type) => [
            `northstar.app:permission.custom_${type}_read`,
            `northstar.app:permission.custom_${type}_update`,
        ]),
    },
};
const hideHours = {
    kind: 'declareRoleReads',
    roleKey: 'desk',
    entity: (0, workflow_flow_world_js_1.entity)('outing'),
    hiddenFields: [(0, workflow_flow_world_js_1.field)('outing_hours_used')],
};
(0, node_test_1.default)('who may not read all that stands under it is not told; a workflow rests and stops no change', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('workflow-query-told', async ({ connection, pool }) => {
        const desk = await (0, workflow_flow_desk_js_1.flowDesk)(connection, pool, 'told', ['zibbet', 'quillon', 'probe', 'outing', 'party', ...BILLS], [(0, monthly_books_designs_js_1.supplierTypes)(), deskRole, hideHours]);
        const query = { kind: 'saveLogicBlock', block: (0, who_owes_fixture_js_1.whoOwes)() };
        const make = async (name) => (await desk.world.create('custom_quillon', { name })).recordId;
        const told = async (who, record) => who(async (answers, view) => (await answers.open(view, { record })).rows);
        const manager = (act) => desk.as('manager', act);
        /** The words of the runs on a record, at every door that tells them:
         * its list of runs, and what was proposed by itself. */
        const words = async (who, record, workflowId) => who(async (answers, view) => {
            const { runs } = await answers.runs(view, { record });
            const run = runs.find((one) => one.workflowId === workflowId);
            const step = run?.steps.find(({ kind }) => kind === 'propose');
            const alone = step?.about &&
                (await pool.query('SELECT proposal_id AS id FROM platform.workflow_proposals WHERE run_id=$1', [run.runId])).rows[0];
            return {
                listed: run !== undefined,
                says: step?.says ?? null,
                alone: alone
                    ? ((await answers.told(view, alone.id))?.shown.says ?? null)
                    : null,
            };
        });
        const WHOLE = { listed: true, says: who_owes_fixture_js_1.CALLS, alone: who_owes_fixture_js_1.CALLS };
        const NO_WORDS = { listed: true, says: null, alone: null };
        const proposed = async (record) => {
            const { rows } = await pool.query(`SELECT proposal_id AS id, plan_digest AS digest FROM platform.workflow_proposals
              WHERE tenant_id=$1 AND record_id=$2 AND status='open' ORDER BY workflow_id`, [desk.tenantId, record]);
            return rows;
        };
        try {
            await desk.publish(query);
            await t.test('without the customers: not told and no yes, by the query as by the engine itself', async () => {
                await desk.automate((0, who_owes_fixture_js_1.callThem)('call-by-query', who_owes_fixture_js_1.WHO_OWES_SOURCE), [
                    query,
                ]);
                await desk.automate((0, who_owes_fixture_js_1.callThem)('call-by-engine', index_js_1.OPEN_DOCUMENTS_SOURCE), [query]);
                const quillon = await make('Call them');
                await desk.work();
                const open = await proposed(quillon);
                strict_1.default.equal(open.length, 2);
                const without = await desk.person('caller', CALLER);
                const whole = await desk.person('caller-too', [
                    ...CALLER,
                    ['party', 'read'],
                ]);
                strict_1.default.equal((await told(whole, quillon)).length, 2);
                strict_1.default.doesNotMatch(JSON.stringify(await told(without, quillon)), new RegExp(who_owes_fixture_js_1.CALLS, 'u'));
                for (const { id, digest } of open) {
                    const yes = await without((answers, view) => answers.yes(view, id, digest));
                    strict_1.default.notEqual(yes?.status, 'answered', JSON.stringify(yes));
                }
                strict_1.default.equal((await proposed(quillon)).length, 2);
                const [one] = open;
                const review = await whole((answers, view) => answers.read(view, one.id));
                strict_1.default.match(JSON.stringify(review), new RegExp(who_owes_fixture_js_1.CALLS, 'u'));
            });
            await t.test('the query is saved again without the customers: what was said of them before stays untold, and the owner still reads it', async () => {
                const quillon = await make('Said before');
                await desk.work();
                const without = await desk.person('reader', CALLER);
                const whole = await desk.person('reader-too', [
                    ...CALLER,
                    ['party', 'read'],
                ]);
                const by = (who) => words(who, quillon, 'call-by-query');
                strict_1.default.deepEqual(await by(without), NO_WORDS);
                strict_1.default.deepEqual(await by(whole), WHOLE);
                await desk.publish({
                    kind: 'saveLogicBlock',
                    block: (0, who_owes_fixture_js_1.whoOwes)(true),
                });
                strict_1.default.deepEqual(await by(without), NO_WORDS);
                strict_1.default.deepEqual(await by(whole), WHOLE);
                strict_1.default.deepEqual(await by(manager), WHOLE);
                // What it says from now on rests on quillons alone.
                const later = await make('Said after');
                await desk.work();
                strict_1.default.deepEqual(await words(without, later, 'call-by-query'), WHOLE);
            });
            await t.test('outings get a day to be done by: that goes live, what reads the days rests and does nothing, and goes on when the role sees all', async () => {
                await desk.automate((0, who_owes_fixture_js_1.callThem)('call-by-day', DUE), [query]);
                const before = await make('Before');
                await desk.work();
                const mine = async (record) => (await desk.runs(record, 'call-by-day')).map(({ status }) => status);
                strict_1.default.deepEqual(await mine(before), ['WAITING']);
                await desk.publish({
                    kind: 'declareStepDeadline',
                    entity: (0, workflow_flow_world_js_1.entity)('outing'),
                    state: (0, workflow_flow_world_js_1.state)('outing_out'),
                    dayField: (0, workflow_flow_world_js_1.field)('outing_back_on'),
                });
                const rests = async () => {
                    const card = (await desk.service.workflows()).find(({ workflowId }) => workflowId === 'call-by-day');
                    return 'rests' in card ? card.rests : null;
                };
                strict_1.default.match(String(await rests()), /may tell “Hours used” of Outings?, which “Desk” does not see/u);
                // What it proposed before cannot be answered, and its words are told only
                // to who may read all of it.
                await desk.work();
                const [old] = (await pool.query(`SELECT proposal_id AS id, plan_digest AS digest FROM platform.workflow_proposals
                    WHERE tenant_id=$1 AND record_id=$2 AND workflow_id='call-by-day'`, [desk.tenantId, before])).rows;
                const yes = await manager((answers, view) => answers.yes(view, old.id, old.digest));
                strict_1.default.notEqual(yes?.answer, 'done', JSON.stringify(yes));
                const outings = await desk.person('outings', [
                    ...CALLER,
                    ['outing', 'read'],
                ]);
                const quillons = await desk.person('quillons', CALLER);
                // It had read quillons alone; today the days tell outings too.
                for (const [who, told] of [
                    [quillons, NO_WORDS],
                    [outings, WHOLE],
                    [manager, WHOLE],
                ])
                    strict_1.default.deepEqual(await words(who, before, 'call-by-day'), told);
                const after = await make('After');
                await desk.work();
                strict_1.default.deepEqual(await mine(after), [], 'it began although it rests');
                strict_1.default.equal((await proposed(after)).length, 2, 'the others go on');
                // The role is given everything back.
                await desk.publish({ ...hideHours, hiddenFields: [] });
                strict_1.default.equal(await rests(), null);
                const again = await make('Again');
                await desk.work();
                strict_1.default.deepEqual(await mine(again), ['WAITING']);
                // The day comes off the outings: what was said while it stood
                // there stays untold to who may not read them.
                await desk.publish({
                    kind: 'declareStepDeadline',
                    entity: (0, workflow_flow_world_js_1.entity)('outing'),
                    state: (0, workflow_flow_world_js_1.state)('outing_out'),
                    remove: 'yes',
                });
                for (const [who, told] of [
                    [quillons, NO_WORDS],
                    [outings, WHOLE],
                    [manager, WHOLE],
                ])
                    strict_1.default.deepEqual(await words(who, again, 'call-by-day'), told);
            });
        }
        finally {
            await desk.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
