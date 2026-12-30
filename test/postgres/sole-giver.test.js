"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-780 (estimate 185 s)
/**
 * SOLE-GIVER-1 on PostgreSQL: the only person of a company who can give rights
 * gives themself the right to correct time, and nothing else, and corrects a
 * forgotten clock-out with it. Every other role, a second person who can give
 * rights, and a role that later holds more, are refused.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const request_runtime_view_service_js_1 = require("../../packages/postgres-provider/src/request-runtime-view-service.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const sole_giver_fixture_js_1 = require("../helpers/sole-giver-fixture.js");
const staff_role_assignment_js_1 = require("../helpers/staff-role-assignment.js");
const time_billing_fixture_js_1 = require("../helpers/time-billing-fixture.js");
const time_billing_world_js_1 = require("../helpers/time-billing-world.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const time_corrections_fixture_js_1 = require("../helpers/time-corrections-fixture.js");
const time_correctors_js_1 = require("../helpers/time-correctors.js");
const write_fence_race_js_1 = require("../helpers/write-fence-race.js");
const SOMEONE = /^Someone else can give rights in this company, so ask them.*If they cannot give it, because they do not hold it themself, give this role to someone else, who then corrects the time\.$/u;
const ONLY_THIS = /^You can give yourself only a role that holds the right to correct time and nothing else/u;
(0, node_test_1.default)('the only person who can give rights gives themself Correct time, and nothing else', async (t) => {
    const { compiled } = (0, sole_giver_fixture_js_1.soleGiverApplication)();
    await (0, postgres_js_1.withEphemeralPostgres)('sole-giver', async ({ connection, pool }) => {
        const database = String(connection.database);
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${database}`;
        const tenantSlug = 'sole-giver';
        const runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)({
            compiledApplication: compiled,
            databaseUrl,
            tenantSlug,
        });
        const s = await (0, time_billing_world_js_1.timeBillingWorld)(tenantSlug, compiled, Object.assign((0, agent_world_js_1.worldOver)(runtime, database, databaseUrl, tenantSlug), {
            close: () => runtime.close(),
        }));
        const { w } = s;
        const scope = { tenantId: w.tenant, environmentId: w.environment };
        try {
            await (0, staff_role_assignment_js_1.withStaffOwner)(pool, connection, scope, async ({ owner, erpHandle, signedIn, account, give }) => {
                const { identity, handle, sign, apply } = signedIn;
                const versionOf = async (label) => {
                    const role = (await identity.companyRoleChoices(agent_world_js_1.COMPANY, handle)).find((one) => one.label === label);
                    strict_1.default.ok(role, `no role ${label}`);
                    return role.version;
                };
                const toMyself = async (label, company = agent_world_js_1.COMPANY) => ({
                    kind: 'grant',
                    outcome: 'grant',
                    company,
                    targets: [owner, await versionOf(label)],
                });
                /** The review's words, or the sentence of its refusal. */
                const review = async (label, company = agent_world_js_1.COMPANY) => identity
                    .reviewInWords(await toMyself(label, company), handle)
                    .then((reviewed) => String(reviewed.words), (error) => {
                    strict_1.default.equal(error.message, 'decision authority refused');
                    return error.hint ?? 'refused without a word';
                });
                const giveMyself = async (label, company = agent_world_js_1.COMPANY) => {
                    const selection = await toMyself(label, company);
                    return apply(selection, await sign(selection));
                };
                const held = async (company = agent_world_js_1.COMPANY) => (await pool.query(`SELECT split_part(r.role_key,':',2) AS key FROM platform.current_policy_memberships m
                     JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
                    WHERE (m.tenant_id,m.environment_id,m.principal_id,m.legal_entity_id)=($1,$2,$3,$4)
                      AND m.staff_company_assignment AND m.revoked_at IS NULL`, [w.tenant, w.environment, owner, company])).rows.map(({ key }) => key);
                const status = (person, to) => pool.query('UPDATE platform.staff_accounts SET status=$4 WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)', [w.tenant, w.environment, person, to]);
                // Every part starts with the owner alone and without a role.
                t.beforeEach(async () => {
                    await pool.query(`UPDATE platform.staff_accounts SET status='inactive'
                  WHERE (tenant_id,environment_id)=($1,$2) AND principal_id<>ALL($3::uuid[]) AND status<>'inactive'`, [
                        w.tenant,
                        w.environment,
                        [owner, w.ana.principal, w.ben.principal],
                    ]);
                    await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at=now()
                  WHERE principal_id=$1 AND staff_company_assignment AND revoked_at IS NULL`, [owner]);
                });
                // A forgotten clock-out: 2:00 stands where 1:30 was worked.
                const visit = await s.visit('Forgotten clock-out', '64');
                const entryId = await s.clocked(w.ben, time_billing_fixture_js_1.VISIT, visit, '2025-01-06T16:00:00Z', 120);
                const { documentId } = await s.press(time_billing_fixture_js_1.VISIT, visit);
                strict_1.default.equal((await s.issue(documentId, '128')).outcome, 'succeeded');
                const billed = await s.lines(documentId);
                const seconds = async () => (await w.entries('manager', time_billing_fixture_js_1.VISIT, visit)).map((one) => one.seconds);
                const ownerEntry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter((0, request_context_js_1.staffRequestEntry)(w.runtimePool, () => ({
                    ...scope,
                    digest: (0, staff_protocol_js_1.digest)(erpHandle),
                    foreground: true,
                })), new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(w.runtimePool), new current_policy_js_1.PostgresCurrentPolicyGateway(w.runtimePool, []));
                const correct = (reason = 'Forgot to clock out') => (0, time_clock_world_js_1.outcome)(ownerEntry.run({}, async (view) => {
                    const done = await runtime.operationGateway.invoke(view, {
                        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                        operationId: `${agent_world_js_1.NS}:operation.${(0, time_corrections_fixture_js_1.CORRECT)(time_billing_fixture_js_1.VISIT)}`,
                        idempotencyKey: (0, node_crypto_1.randomUUID)(),
                        confirmationGrant: null,
                        input: {
                            recordId: visit,
                            arguments: {
                                act: 'correct',
                                reason,
                                entryId,
                                entryRevision: 2,
                                startedAt: '2025-01-06T09:00',
                                endedAt: '2025-01-06T10:30',
                            },
                        },
                    }, runtime.operationMediation.issueInvocation(view, 'UI'));
                    strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
                }));
                await t.test('no other right can be self-given', async () => {
                    for (const label of [
                        sole_giver_fixture_js_1.FIXES_AND_READS,
                        sole_giver_fixture_js_1.READS,
                        'Admin',
                        'Mechanic/Driver',
                    ])
                        strict_1.default.match(await review(label), ONLY_THIS, `the sole giver was offered ${label} for themself`);
                    strict_1.default.match(await review(sole_giver_fixture_js_1.FIXES_AND_READS), /“Fixes and reads” is not such a role\. In Customize, make a role with only that right/u);
                    await strict_1.default.rejects(identity.review({
                        kind: 'revoke',
                        outcome: 'revoke',
                        company: agent_world_js_1.COMPANY,
                        targets: [owner],
                    }, handle), { message: 'decision authority refused' }, 'a person may take a role from themself');
                    strict_1.default.deepEqual(await held(), []);
                });
                await t.test('a right that opens more is not this right', async () => {
                    const right = `${agent_world_js_1.NS}:permission.visit_correct_time`;
                    const guards = (operation) => ({
                        permission: { targetId: right },
                        timeClock: { operation },
                    });
                    const rights = async (more) => (await pool.query('SELECT north_star_internal.staff_time_rights($1) AS rights', [
                        {
                            permissions: [
                                {
                                    permissionId: right,
                                    lifecycle: 'active',
                                    byNameOnly: true,
                                },
                            ],
                            operations: [guards('correct')],
                            ...more,
                        },
                    ])).rows[0].rights;
                    strict_1.default.deepEqual(await rights({}), [right]);
                    strict_1.default.deepEqual(await rights({
                        operations: [guards('correct'), guards('clockIn')],
                    }), [], 'a right that also opens another action counts as Correct time');
                    strict_1.default.deepEqual(await rights({
                        queries: [{ permission: { targetId: right } }],
                    }), []);
                });
                await t.test('who counts as a second person', async () => {
                    const [manager, invited, robot] = [
                        await account('Mia Manager'),
                        await account('Ina Invited'),
                        await account('Rob Robot'),
                    ];
                    await give(manager, 'Admin');
                    strict_1.default.match(await review(sole_giver_fixture_js_1.FIXES_VISITS), SOMEONE, 'a second person who can give rights was not counted');
                    // She gives rights in this company only: in the other one the
                    // owner is alone.
                    strict_1.default.match(await review(sole_giver_fixture_js_1.FIXES_VISITS, w.companyB), /You are the only one who can give rights here\. This is written in the history\.$/u);
                    await status(manager, 'inactive');
                    strict_1.default.match(await review(sole_giver_fixture_js_1.FIXES_VISITS), /only one who can/u);
                    // Getting a new passkey: still a person of the company.
                    await status(manager, 'pending');
                    await pool.query(`INSERT INTO platform.staff_invitations(tenant_id,environment_id,principal_id,issuer_id,kind,token_digest,expires_at)
                 VALUES($1,$2,$3,$4,'recover',$5,now()+interval '1 hour')`, [w.tenant, w.environment, manager, owner, (0, node_crypto_1.randomBytes)(32)]);
                    strict_1.default.match(await review(sole_giver_fixture_js_1.FIXES_VISITS), SOMEONE, 'a person getting a new passkey was not counted');
                    await status(manager, 'inactive');
                    // A seat nobody signed in to.
                    await give(invited, 'Admin');
                    await status(invited, 'pending');
                    strict_1.default.match(await review(sole_giver_fixture_js_1.FIXES_VISITS), /only one who can/u);
                    await status(invited, 'inactive');
                    // A robot with every right.
                    await give(robot, 'Admin');
                    strict_1.default.match(await review(sole_giver_fixture_js_1.FIXES_VISITS), SOMEONE);
                    // (No path gives a robot a staff account; past the guards.)
                    const client = await pool.connect();
                    try {
                        await client.query('BEGIN');
                        await client.query("SET LOCAL session_replication_role='replica'");
                        await client.query(`INSERT INTO platform.ai_employee_accounts(tenant_id,environment_id,principal_id,display_name,created_by)
                   VALUES($1,$2,$3,'Rob Robot',$4)`, [w.tenant, w.environment, robot, owner]);
                        await client.query('COMMIT');
                    }
                    finally {
                        client.release();
                    }
                    strict_1.default.match(await review(sole_giver_fixture_js_1.FIXES_VISITS), /only one who can/u, 'a robot was counted as a person');
                });
                await t.test('a second person who appears after the press ends it', async () => {
                    const second = await account('Sam Second');
                    await give(second, 'Admin');
                    await status(second, 'inactive');
                    const selection = await toMyself(sole_giver_fixture_js_1.FIXES_VISITS);
                    const proof = await sign(selection);
                    // The second person is let in at the moment the decision is
                    // applied: it waits for them, reads them, and is refused.
                    const client = await pool.connect();
                    try {
                        await client.query('BEGIN');
                        await client.query("UPDATE platform.staff_accounts SET status='active' WHERE principal_id=$1", [second]);
                        const applied = (0, write_fence_race_js_1.settle)(apply(selection, proof));
                        await (0, write_fence_race_js_1.waiters)(pool, 1, applied);
                        await client.query('COMMIT');
                        const done = await applied;
                        strict_1.default.ok(!done.ok &&
                            /decision authority refused/u.test(String(done.error)), 'two people who can give rights, and one gave themself a role');
                    }
                    finally {
                        client.release();
                    }
                    strict_1.default.deepEqual(await held(), []);
                    const receipt = (await identity.receipt(proof, handle));
                    strict_1.default.equal(receipt.refusal, 'role-ceiling-changed');
                });
                await t.test('no other role of the person is lost', async () => {
                    const { rows } = await pool.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id,staff_company_assignment)
                 SELECT $1,$2,gen_random_uuid(),$3,$4,$5,true RETURNING membership_id::text AS id`, [
                        w.tenant,
                        w.environment,
                        owner,
                        await (async () => {
                            const reader = await account('Rita Reader');
                            await give(reader, sole_giver_fixture_js_1.READS);
                            return versionOf(sole_giver_fixture_js_1.READS);
                        })(),
                        agent_world_js_1.COMPANY,
                    ]);
                    strict_1.default.match(await review(sole_giver_fixture_js_1.FIXES_VISITS), /^You already have another role in this company, and this one would take its place\./u, 'a role was offered in the place of another');
                    await pool.query('UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE membership_id=$1', [rows[0].id]);
                });
                await t.test('alone, the owner corrects the time', async () => {
                    strict_1.default.notEqual(await correct(), 'succeeded');
                    strict_1.default.equal(await review(sole_giver_fixture_js_1.FIXES_VISITS), `Give yourself, Olive Owner (Staff ID ${owner}), the role Fixes visit time in the company with ID ${agent_world_js_1.COMPANY} (chosen by ID, so its name is not shown). You are the only one who can give rights here. This is written in the history.`);
                    await giveMyself(sole_giver_fixture_js_1.FIXES_VISITS);
                    strict_1.default.deepEqual(await held(), ['fixes-visit-time']);
                    strict_1.default.deepEqual(await held(w.companyB), []);
                    strict_1.default.notEqual(await correct(''), 'succeeded', 'no reason asked');
                    strict_1.default.equal(await correct(), 'succeeded');
                    strict_1.default.deepEqual(await seconds(), [5400]);
                    strict_1.default.deepEqual(await s.lines(documentId), billed, 'an issued invoice changed');
                    // Two rights to correct time are still only that.
                    await giveMyself(sole_giver_fixture_js_1.FIXES_BOTH);
                    strict_1.default.deepEqual(await held(), ['fixes-all-time']);
                    await giveMyself(sole_giver_fixture_js_1.FIXES_VISITS);
                });
                await t.test('a role edited later to hold more is not gained', async () => {
                    await giveMyself(sole_giver_fixture_js_1.FIXES_VISITS);
                    const before = await versionOf(sole_giver_fixture_js_1.FIXES_VISITS);
                    // Who drafts a role holds what it names (the local designer).
                    const drop = await (0, time_correctors_js_1.named)(w, { ...w.ana, principal: runtime.identity.principalId }, [
                        [(0, time_corrections_fixture_js_1.CORRECT_PERMISSION)(time_billing_fixture_js_1.VISIT), time_billing_fixture_js_1.VISIT],
                        [(0, sole_giver_fixture_js_1.READ)(time_billing_fixture_js_1.VISIT), time_billing_fixture_js_1.VISIT],
                    ], null);
                    const { service, close } = await (0, composition_root_js_1.openCustomizeService)({
                        compiledApplication: compiled,
                        databaseUrl,
                        tenantSlug,
                    });
                    try {
                        const drafted = await service.draft((0, sole_giver_fixture_js_1.roleOf)(sole_giver_fixture_js_1.FIXES_VISITS, [
                            (0, time_corrections_fixture_js_1.CORRECT_PERMISSION)(time_billing_fixture_js_1.VISIT),
                            (0, sole_giver_fixture_js_1.READ)(time_billing_fixture_js_1.VISIT),
                        ]), 'visualBuilder');
                        strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                        await service.approve(drafted.patchId);
                        strict_1.default.equal((await service.activate(drafted.patchId)).status, 'activated');
                    }
                    finally {
                        await close();
                        await drop();
                    }
                    strict_1.default.notEqual(await versionOf(sole_giver_fixture_js_1.FIXES_VISITS), before);
                    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM platform.current_policy_memberships m
                     JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
                    WHERE m.principal_id=$1 AND m.staff_company_assignment AND m.revoked_at IS NULL
                      AND g.permission_id=$2`, [owner, (0, sole_giver_fixture_js_1.READ)(time_billing_fixture_js_1.VISIT)]);
                    strict_1.default.deepEqual(await held(), ['fixes-visit-time']);
                    strict_1.default.equal(rows[0].n, 0, 'the edit widened a self-given role');
                    strict_1.default.match(await review(sole_giver_fixture_js_1.FIXES_VISITS), ONLY_THIS, 'a role that holds more now was offered for oneself');
                });
                await t.test('what was given stays, and a second person reads who gave it', async () => {
                    const other = await account('Nora Next');
                    const history = async (key = handle) => (await identity.selfGiven(key)).given.map(({ name, role, company, held }) => ({
                        name,
                        role,
                        company,
                        held,
                    }));
                    await giveMyself(sole_giver_fixture_js_1.FIXES_BOTH);
                    const all = await history();
                    const line = { name: 'Olive Owner', company: agent_world_js_1.COMPANY };
                    strict_1.default.deepEqual(all[0], {
                        ...line,
                        role: sole_giver_fixture_js_1.FIXES_BOTH,
                        held: true,
                    });
                    strict_1.default.deepEqual(all[1], {
                        ...line,
                        role: sole_giver_fixture_js_1.FIXES_VISITS,
                        held: false,
                    });
                    const session = (0, node_crypto_1.randomBytes)(32).toString('base64url');
                    await pool.query(`INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,application_digest,handoff_deadline,browser_binding)
                   VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`, [
                        w.tenant,
                        w.environment,
                        other,
                        (0, staff_protocol_js_1.digest)(session),
                        (0, node_crypto_1.randomBytes)(32),
                        (0, node_crypto_1.randomBytes)(32),
                    ]);
                    strict_1.default.deepEqual(await history(session), [], 'a person who may not give rights reads who did');
                    await give(other, 'Admin', w.companyB);
                    strict_1.default.deepEqual(await history(session), [], 'the history of one company is read in another');
                    await give(other, 'Admin');
                    strict_1.default.deepEqual(await history(session), all);
                    strict_1.default.deepEqual(await held(), ['fixes-all-time']);
                    strict_1.default.match(await review(sole_giver_fixture_js_1.FIXES_BOTH), SOMEONE, 'beside a second person the owner may give themself a role again');
                });
            });
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
