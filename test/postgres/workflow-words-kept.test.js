"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-849 (estimate 400 s)
/**
 * BATCH-284 on PostgreSQL: after any change of the design the words of an older
 * run are still there for who may read what it read, a single record or a sum
 * too, and still kept from who may not.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const who_owes_fixture_js_1 = require("../helpers/who-owes-fixture.js");
const workflow_flow_desk_js_1 = require("../helpers/workflow-flow-desk.js");
const workflow_flow_levy_js_1 = require("../helpers/workflow-flow-levy.js");
const workflow_flow_world_js_1 = require("../helpers/workflow-flow-world.js");
const ON_HAND = 'northstar.app:query.inventory_movement_on_hand';
const on = (local) => `northstar.app:parameter.on_hand_${local}`;
const SOMETHING = '00000000-0000-4000-8000-000000000077';
/** What the role may do; what is kept from it is said only later. */
const TOUCHES = ['outing', 'zibbet', 'levy', 'quillon'].flatMap((type) => ['read', 'update', 'create'].map((action) => [type, action]));
const role = (roleKey, label) => ({
    kind: 'saveStaffRole',
    role: {
        roleKey,
        label,
        applicationPermissions: TOUCHES.map(([type, action]) => `northstar.app:permission.custom_${type}_${action}`),
    },
});
(0, node_test_1.default)('the words of an older run stay with who may read what it read', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('workflow-words-kept', async ({ connection, pool }) => {
        const desk = await (0, workflow_flow_desk_js_1.flowDesk)(connection, pool, 'words', [
            'zibbet',
            'outing',
            'levy',
            'quillon',
            'probe',
            'inventory_movement',
        ], [role('yard', 'Yard')]);
        const at = (0, workflow_flow_levy_js_1.trade)(desk);
        const owner = (act) => desk.as('manager', act);
        /** What is told of each act of the runs on a record. */
        const told = async (who, record) => who(async (answers, view) => (await answers.runs(view, { record })).runs.flatMap(({ steps }) => steps
            .filter(({ kind }) => kind === 'propose')
            .map(({ id, says, note, made }) => ({
            id,
            says,
            note,
            made: made !== null,
        }))));
        const unrelated = (label) => desk.publish({
            kind: 'addField',
            entity: (0, workflow_flow_world_js_1.entity)('probe'),
            field: { label, type: 'text' },
        });
        try {
            const yard = await desk.person('yard', TOUCHES, 'yard');
            await desk.automate((0, workflow_flow_levy_js_1.levyOver250)());
            const { outing } = await at.back('Long one', '260');
            const open = await at.open(outing);
            const of = (act) => open.find((one) => one.act === act).proposalId;
            const done = await (0, workflow_flow_levy_js_1.yes)(desk, of(workflow_flow_levy_js_1.RAISE));
            strict_1.default.equal(done?.status, 'answered', JSON.stringify(done));
            for (const one of (await pool.query(`SELECT proposal_id AS id FROM platform.workflow_proposals WHERE tenant_id=$1 AND act=$2 AND status='open'`, [desk.tenantId, workflow_flow_levy_js_1.NEEDS_SERVICE])).rows)
                await owner((answers, view) => answers.no(view, one.id, 'Goodwill'));
            await desk.work();
            const WHOLE = [
                { id: workflow_flow_levy_js_1.NEEDS_SERVICE, says: workflow_flow_levy_js_1.SAYS, note: 'Goodwill', made: false },
                { id: workflow_flow_levy_js_1.RAISE, says: workflow_flow_levy_js_1.SAYS, note: null, made: true },
            ];
            const NOTHING = WHOLE.map(({ id }) => ({
                id,
                says: null,
                note: null,
                made: false,
            }));
            await t.test('it read one record: after a change elsewhere the owner reads the words, the reason and what was made', async () => {
                for (const who of [owner, yard])
                    strict_1.default.deepEqual(await told(who, outing), WHOLE);
                await unrelated('Colour');
                for (const who of [owner, yard])
                    strict_1.default.deepEqual(await told(who, outing), WHOLE);
            });
            await t.test('a field it had read is kept from a role now: it is told nothing of it, and the owner still all', async () => {
                // Beside the workflow that is refused, so it is taken off first.
                await desk.publish({
                    kind: 'saveWorkflow',
                    workflow: { workflowId: 'levy-over-250', takenOff: true },
                });
                await desk.publish({
                    kind: 'declareRoleReads',
                    roleKey: 'yard',
                    entity: (0, workflow_flow_world_js_1.entity)('outing'),
                    hiddenFields: [(0, workflow_flow_world_js_1.field)('outing_hours_used')],
                });
                strict_1.default.deepEqual(await told(yard, outing), NOTHING);
                strict_1.default.deepEqual(await told(owner, outing), WHOLE);
            });
            await t.test('it read a sum: who may not ask for the sum has no words, before and after a change', async () => {
                await desk.automate((0, who_owes_fixture_js_1.callThem)('call-by-sum', ON_HAND, {
                    [on('legal_entity_id')]: agent_world_js_1.COMPANY,
                    [on('item_id')]: SOMETHING,
                    [on('location_id')]: SOMETHING,
                    [on('at_time')]: '2026-12-01T00:00:00.000Z',
                    [on('recorded_at_horizon')]: '2026-12-01T00:00:00.000Z',
                }));
                const { recordId: quillon } = await desk.world.create('custom_quillon', { name: 'Counted' });
                await desk.work();
                const rights = [
                    ['quillon', 'read'],
                    ['quillon', 'update'],
                ];
                const without = await desk.person('counts-not', rights);
                const counts = await desk.person('counts', [
                    ...rights,
                    ['inventory_movement', 'read'],
                ]);
                const ask = async (who) => (await told(who, quillon)).map(({ says }) => says);
                const all = async () => [
                    await ask(owner),
                    await ask(counts),
                    await ask(without),
                ];
                strict_1.default.deepEqual(await all(), [[who_owes_fixture_js_1.CALLS], [who_owes_fixture_js_1.CALLS], [null]]);
                await unrelated('Shade');
                strict_1.default.deepEqual(await all(), [[who_owes_fixture_js_1.CALLS], [who_owes_fixture_js_1.CALLS], [null]]);
            });
        }
        finally {
            await desk.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
