"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.nameAndWeigh = exports.KEPT_ROLES = void 0;
exports.keptScenarios = keptScenarios;
/**
 * CODE-FLOW-1 (code review, point 2): somebody from whom the company keeps a
 * value that a workflow's act writes. The bench sees no weight of a quillon and
 * not what a levy is worth.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const agent_world_js_1 = require("../agent/agent-world.js");
const workflow_flow_levy_js_1 = require("./workflow-flow-levy.js");
const workflow_flow_world_js_1 = require("./workflow-flow-world.js");
const SPARE = 'northstar.app:permission.held_by_a_robot';
const UPDATE = (0, workflow_flow_world_js_1.operation)('quillon_update');
const [NAME, WEIGHT] = [(0, workflow_flow_world_js_1.field)('quillon_name'), (0, workflow_flow_world_js_1.field)('quillon_weight')];
const BENCH = [
    ['outing', 'read'],
    ['outing', 'levy_generate', 'levy'],
    ['levy', 'read'],
    ['quillon', 'read'],
    ['quillon', 'update'],
];
const role = (roleKey, label, rights) => ({
    kind: 'saveStaffRole',
    role: {
        roleKey,
        label,
        applicationPermissions: rights
            .map(([type, act]) => `northstar.app:permission.custom_${type}_${act}`)
            .sort(),
    },
});
/** The company's own roles, as its owner makes them in Customize. */
exports.KEPT_ROLES = [
    {
        kind: 'addField',
        entity: (0, workflow_flow_world_js_1.entity)('levy'),
        field: { label: 'Worth', type: 'decimal', scale: 2 },
    },
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: (0, workflow_flow_world_js_1.entity)('levy'),
        value: {
            kind: 'derived',
            fieldId: (0, workflow_flow_world_js_1.field)('levy_worth'),
            expression: {
                kind: 'arithmetic',
                operator: 'multiply',
                left: { kind: 'field', fieldId: (0, workflow_flow_world_js_1.field)('levy_quantity') },
                right: { kind: 'field', fieldId: (0, workflow_flow_world_js_1.field)('levy_price') },
            },
        },
    },
    role('bench', 'Bench', BENCH),
    {
        kind: 'declareRoleReads',
        roleKey: 'bench',
        entity: (0, workflow_flow_world_js_1.entity)('levy'),
        hiddenFields: [(0, workflow_flow_world_js_1.field)('levy_worth')],
    },
    {
        kind: 'declareRoleReads',
        roleKey: 'bench',
        entity: (0, workflow_flow_world_js_1.entity)('quillon'),
        hiddenFields: [WEIGHT],
    },
];
const NAMED = 'Set the name to Checked and the weight to 1.00.';
/** It reads nothing, says what it does, and does it. */
const nameAndWeigh = () => {
    const recordId = (0, node_crypto_1.randomUUID)();
    const patch = { [NAME]: 'Checked', [WEIGHT]: '1' };
    return {
        workflowId: 'name-and-weigh',
        trigger: {
            kind: 'recordCreated',
            triggerVersion: 'v1',
            recordTypeId: (0, workflow_flow_world_js_1.entity)('quillon'),
        },
        grants: { operations: [], queries: [], proposes: [UPDATE] },
        body: `
  const ticket = sdk.propose(${(0, workflow_flow_levy_js_1.J)(UPDATE)}, { recordId: event.recordId, patch: ${(0, workflow_flow_levy_js_1.J)(patch)} }, ${(0, workflow_flow_levy_js_1.J)(NAMED)});
  if (sdk.waitFor([{ milliseconds: ${String(3 * workflow_flow_levy_js_1.DAY)} }, { ticket }]).branch === 0) sdk.withdraw(ticket);
`,
        fixtures: [
            {
                event: {
                    type: 'recordCreated',
                    eventId: (0, node_crypto_1.randomUUID)(),
                    recordTypeId: (0, workflow_flow_world_js_1.entity)('quillon'),
                    recordId,
                    legalEntityId: agent_world_js_1.COMPANY,
                },
                effects: [
                    {
                        call: {
                            kind: 'propose',
                            act: UPDATE,
                            input: { recordId, patch },
                            says: NAMED,
                        },
                        result: 0,
                    },
                    {
                        call: {
                            kind: 'waitFor',
                            branches: [{ milliseconds: 3 * workflow_flow_levy_js_1.DAY }, { ticket: 0 }],
                        },
                        result: {
                            branch: 1,
                            tickets: [{ ticket: 0, answer: 'done', recordId }],
                        },
                    },
                ],
            },
        ],
    };
};
exports.nameAndWeigh = nameAndWeigh;
async function keptScenarios(t, desk) {
    const at = (0, workflow_flow_levy_js_1.trade)(desk);
    const { pool, tenantId, environmentId } = desk;
    /** What they are told of it, and what a yes with the very digest gives. */
    const triedBy = async (who, record, digest) => {
        const [told] = (await who((answers, view) => answers.open(view, { record }))).rows;
        strict_1.default.ok(told, 'they may do the act, so they are told that it waits');
        const review = await who((answers, view) => answers.read(view, told.proposalId));
        const said = await who((answers, view) => answers.yes(view, told.proposalId, digest));
        return [told.act, told.says, review?.status, said?.status];
    };
    const digestOf = async (id) => {
        const review = await (0, workflow_flow_levy_js_1.read)(desk, id);
        strict_1.default.ok(review?.status === 'review', (0, workflow_flow_levy_js_1.J)(review));
        return review.digest;
    };
    await t.test('a value that the act writes and they may not see: no figures and no yes', async () => {
        const bench = await desk.person('bench', BENCH, 'bench');
        const { recordId: quillon } = await desk.world.create('custom_quillon', {
            name: 'Rough',
            weight: '95',
        });
        await desk.work();
        const [change] = await at.open(quillon);
        const whole = await (0, workflow_flow_levy_js_1.read)(desk, change.proposalId);
        strict_1.default.ok(whole?.status === 'review', (0, workflow_flow_levy_js_1.J)(whole));
        strict_1.default.deepEqual(whole.does.changes.map(({ fieldId, was, becomes }) => [
            fieldId,
            was,
            becomes,
        ]), [
            [NAME, 'Rough', 'Checked'],
            [WEIGHT, '95.00', '1.00'],
        ]);
        strict_1.default.deepEqual(await triedBy(bench, quillon, whole.digest), [
            UPDATE,
            null,
            'withheld',
            'withheld',
        ]);
        const now = async () => {
            const { values } = await desk.world.read('custom_quillon', quillon);
            return [values[NAME], values[WEIGHT]];
        };
        strict_1.default.deepEqual(await now(), ['Rough', '95.00']);
        // Who sees all of it may say yes.
        const said = await (0, workflow_flow_levy_js_1.yes)(desk, change.proposalId);
        strict_1.default.ok(said?.status === 'answered' && said.answer === 'done', (0, workflow_flow_levy_js_1.J)(said));
        strict_1.default.deepEqual(await now(), ['Checked', '1.00']);
    });
    await t.test('the runs say no more than the open list: neither the words nor the reason of an act that writes such a value', async () => {
        const bench = await desk.person('bench', BENCH, 'bench');
        const { recordId: quillon } = await desk.world.create('custom_quillon', {
            name: 'Heavy',
            weight: '95',
        });
        await desk.work();
        const [change] = await at.open(quillon);
        const why = 'It weighs 95.00, leave it.';
        const no = await desk.as('manager', (answers, view) => answers.no(view, change.proposalId, why));
        strict_1.default.ok(no?.status === 'answered' && no.answer === 'declined', (0, workflow_flow_levy_js_1.J)(no));
        const story = async (who) => {
            const { runs } = await who((answers, view) => answers.runs(view, { record: quillon }));
            return runs.map(({ steps }) => steps
                .filter(({ kind }) => kind === 'propose')
                .map(({ id, says, note, answer }) => [id, says, note, answer]));
        };
        strict_1.default.deepEqual(await story(bench), [
            [[UPDATE, null, null, 'declined']],
        ]);
        strict_1.default.deepEqual(await story((act) => desk.as('manager', act)), [
            [[UPDATE, NAMED, why, 'declined']],
        ]);
    });
    await t.test('a record that the act makes with a value they may not see: no figures and no yes', async () => {
        const bench = await desk.person('bench', BENCH, 'bench');
        const { outing } = await at.back('Price kept', '260');
        const [levy] = await at.open(outing);
        const digest = await digestOf(levy.proposalId);
        // All that the run had read is shown to them; what it makes is worth is not.
        strict_1.default.deepEqual(await triedBy(bench, outing, digest), [
            workflow_flow_levy_js_1.RAISE,
            workflow_flow_levy_js_1.SAYS,
            'withheld',
            'withheld',
        ]);
        strict_1.default.equal(await at.levies(outing), 0);
        const no = await bench((answers, view) => answers.no(view, levy.proposalId, 'Not mine to say.'));
        strict_1.default.ok(no?.status === 'answered' && no.answer === 'declined', (0, workflow_flow_levy_js_1.J)(no));
    });
    await t.test('before the real sign-in opens: its rows are closed, and who only approves designs stops no run', async () => {
        const { outing } = await at.back('Signed in', '260');
        const [run] = await desk.runs(outing);
        const approver = await desk.approver(async (_, view) => view.principalId);
        /** As the application asks for the approver, in a store that `first`
         * changed; nothing of it stays. */
        const asked = async (first) => {
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                await client.query("SET LOCAL session_replication_role='replica'");
                await client.query(first);
                await client.query("SET LOCAL session_replication_role='origin'");
                await client.query(`SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true),
                    set_config('north_star.principal_id',$3,true)`, [tenantId, environmentId, approver]);
                await client.query('SET LOCAL ROLE north_star_runtime');
                const { rows } = await client.query(`SELECT (SELECT count(*)::int FROM platform.workflow_proposal_rows(NULL,NULL,$1,500)) AS proposals,
                    (SELECT count(*)::int FROM platform.workflow_run_rows(NULL,$1,NULL,500)) AS runs,
                    platform.workflow_may_stop() AS may,
                    (SELECT count(*)::int FROM platform.workflow_held_by_nobody(ARRAY[$2])) AS nobody`, [outing, SPARE]);
                const stopped = await client.query('SELECT platform.workflow_stop_run($1) AS ok', [run.run_id]);
                return {
                    ...rows[0],
                    stopped: stopped.rows[0].ok,
                };
            }
            finally {
                await client.query('ROLLBACK');
                client.release();
            }
        };
        strict_1.default.deepEqual(await asked('SELECT 1'), {
            proposals: 1,
            runs: 1,
            may: true,
            nobody: 1,
            stopped: true,
        });
        // A right that a robot alone holds is held by nobody; one person is enough.
        const robot = (await pool.query('SELECT automation_principal_id AS id FROM platform.workflow_definitions WHERE tenant_id=$1 LIMIT 1', [tenantId])).rows[0].id;
        const holds = (principalId) => `WITH held AS (INSERT INTO platform.current_policy_roles (tenant_id,environment_id,role_id,role_key)
             VALUES ('${tenantId}','${environmentId}',gen_random_uuid(),'spare') RETURNING *),
           given AS (INSERT INTO platform.current_policy_permission_grants (tenant_id,environment_id,role_id,permission_id,resource_id)
             SELECT tenant_id,environment_id,role_id,'${SPARE}','${SPARE}' FROM held)
         INSERT INTO platform.current_policy_memberships (tenant_id,environment_id,membership_id,principal_id,role_id)
           SELECT tenant_id,environment_id,gen_random_uuid(),'${principalId}',role_id FROM held`;
        strict_1.default.equal((await asked(holds(approver))).nobody, 0);
        strict_1.default.equal((await asked(holds(robot))).nobody, 1);
        strict_1.default.deepEqual(await asked(`INSERT INTO north_star_internal.staff_store_mode(mode) VALUES ('pilot') ON CONFLICT (singleton) DO UPDATE SET mode='pilot'`), { proposals: 0, runs: 0, may: false, nobody: 0, stopped: false });
        // The very same caller, were they the robot of a workflow and no person.
        strict_1.default.deepEqual(await asked(`UPDATE platform.workflow_definitions SET automation_principal_id='${approver}' WHERE tenant_id='${tenantId}'`), { proposals: 0, runs: 0, may: false, nobody: 0, stopped: false });
        // The latest word on their right came from a decision on designs alone.
        strict_1.default.deepEqual(await asked(`INSERT INTO platform.staff_decision_proofs (tenant_id,environment_id,principal_id,family_id,session_generation,decision_kind,
               outcome,target_ids,terms,decision_digest,method,assurance,authenticated_at,expires_at,proof_id)
             SELECT e.tenant_id,'${environmentId}',e.principal_id,gen_random_uuid(),'\\x00','reviewer','appoint',ARRAY[e.principal_id],'{}',
               decode(repeat('00',32),'hex'),'webauthn','user-verified-passkey',now(),now()+interval '1 minute',e.authority_event_id
               FROM platform.release_approver_eligibility_events e
              WHERE e.tenant_id='${tenantId}' AND e.principal_id='${approver}' ORDER BY e.policy_version DESC LIMIT 1`), { proposals: 1, runs: 1, may: false, nobody: 0, stopped: false });
    });
}
