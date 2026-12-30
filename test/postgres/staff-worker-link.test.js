"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-338 (estimate 134 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_http_1 = require("node:http");
const staff_identity_http_js_1 = require("../../apps/api/src/staff-identity-http.js");
const promises_1 = require("node:timers/promises");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const definition_js_1 = require("../fixtures/g2/party/definition.js");
const runtime_harness_js_1 = require("../fixtures/g2/party/runtime-harness.js");
const staff_link_ceremony_js_1 = require("../helpers/staff-link-ceremony.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const archived_billing_probes_js_1 = require("../helpers/archived-billing-probes.js");
const archived_runtime_process_js_1 = require("../helpers/archived-runtime-process.js");
const booking_release_js_1 = require("../helpers/booking-release.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const ids = definition_js_1.PARTY_IDS;
const option = (name) => ids.namespace + ':option.' + name;
// The first-party declaration is real. The fixture adds W2's future choice to
// its domain so W1 can exercise eligible and ineligible records independently.
function linkedDefinition() {
    const definition = (0, definition_js_1.partyModuleDefinition)();
    const product = (0, definition_js_1.partyModuleDefinition)(ids.namespace, {
        salesMasterData: true,
    });
    const target = product.entities.find((e) => e.entityId === ids.entityIds.party);
    strict_1.default.ok(target.accountLinkTarget);
    definition.entities.find((e) => e.entityId === ids.entityIds.party).accountLinkTarget = target.accountLinkTarget;
    const kind = definition.fields.find((f) => f.fieldId === ids.fieldIds.roleKind);
    kind.fieldType.options.push({
        ...kind.fieldType.options[0],
        optionId: option('worker'),
        label: 'Worker',
        orderKey: 40,
    });
    return definition;
}
(0, node_test_1.default)('an owner links one live scoped account and record with durable attribution', async () => {
    await (0, runtime_harness_js_1.withRealPartyRuntime)('staff-record-link', async (runtime) => {
        const db = runtime.adminPool, serving = runtime.runtimePool;
        const { tenantId: t, environmentId: e } = runtime_harness_js_1.PARTY_TEST_SCOPE.a;
        const realm = {
            tenantId: t,
            environmentId: e,
            rpId: 'localhost',
            identityOrigin: 'https://localhost:6100',
            erpOrigin: 'https://erp.localhost:6101',
        };
        const identity = new pg_1.default.Pool({
            ...db.options,
            user: 'north_star_identity',
            application_name: 'link-owner-test',
        });
        const worker = new pg_1.default.Pool({
            ...db.options,
            user: 'north_star_workflow_worker',
        });
        try {
            const admin = new staff_identity_js_1.StaffIdentity(identity, realm, (0, node_crypto_1.randomBytes)(32));
            async function account(role) {
                const principal = (0, node_crypto_1.randomUUID)(), token = (0, staff_protocol_js_1.secret)(), erp = (0, staff_protocol_js_1.secret)();
                await db.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
          VALUES($1,$2,$3,$4,'Staff','attended','active')`, [t, e, principal, (0, node_crypto_1.randomBytes)(32)]);
                await db.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,gen_random_uuid(),$3) ON CONFLICT DO NOTHING', [t, e, role]);
                await db.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id)
          SELECT $1,$2,gen_random_uuid(),$3,role_id FROM platform.current_policy_roles WHERE tenant_id=$1 AND environment_id=$2 AND role_key=$4`, [t, e, principal, role]);
                await db.query(`INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,
          identity_digest,application_digest,handoff_deadline,browser_binding)
          VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`, [t, e, principal, (0, staff_protocol_js_1.digest)(token), (0, staff_protocol_js_1.digest)(erp), (0, node_crypto_1.randomBytes)(32)]);
                return { principal, token, erp };
            }
            const owner = await account('staff-owner'), member = await account('staff-member');
            const subject = member.principal;
            const plan = runtime.storage.accountLinkTarget;
            strict_1.default.ok(plan?.eligibility, 'the active release must compile the target and its eligibility');
            const qualifier = plan.eligibility;
            const table = runtime.storage.entities.find((x) => x.entityId === ids.entityIds.party);
            const related = runtime.storage.entities.find((x) => x.entityId === ids.entityIds.role);
            const column = (entity, id) => entity.columns.find((c) => c.canonicalFieldId === id).physicalName;
            const kind = column(related, ids.fieldIds.roleKind), status = column(related, ids.fieldIds.roleStatus);
            async function record(tenant = t, env = e, role = 'worker') {
                const id = (0, node_crypto_1.randomUUID)();
                await db.query(`INSERT INTO north_star_module.${table.physicalTableName}(tenant_id,environment_id,${table.recordIdentity.column},
          ${column(table, ids.fieldIds.number)},${column(table, ids.fieldIds.name)}) VALUES($1,$2,$3,$3::uuid::text,'Same name')`, [tenant, env, id]);
                await db.query(`INSERT INTO north_star_module.${related.physicalTableName}(tenant_id,environment_id,${related.recordIdentity.column},${kind},${status},${qualifier.relation})
          VALUES($1,$2,gen_random_uuid(),$3,$4,$5)`, [tenant, env, option(role), option('active'), id]);
                return id;
            }
            const first = await record(), second = await record();
            const foreignEnv = (0, node_crypto_1.randomUUID)();
            await db.query("INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,'other-link-env')", [t, foreignEnv]);
            const foreign = await record(t, foreignEnv), other = await record(runtime_harness_js_1.PARTY_TEST_SCOPE.b.tenantId, runtime_harness_js_1.PARTY_TEST_SCOPE.b.environmentId);
            const assign = (who, recordId, session = owner.token) => (0, staff_link_ceremony_js_1.changeRecordLink)(identity, realm, session, who, recordId, true);
            const unlink = (who, recordId, session = owner.token) => (0, staff_link_ceremony_js_1.changeRecordLink)(identity, realm, session, who, recordId, false);
            const refused = { message: 'staff record link refused', code: 'P0001' };
            const resolveSql = 'SELECT * FROM platform.staff_linked_record()';
            const resolve = (principal = subject) => (0, staff_identity_js_1.scoped)(serving, realm, async (c) => {
                await c.query("SELECT set_config('north_star.principal_id',$1,true)", [principal]);
                return (await c.query(resolveSql)).rows;
            });
            const expected = [{ entity_id: ids.entityIds.party, record_id: first }];
            strict_1.default.deepEqual(await resolve(), []);
            for (const pool of [serving, worker]) {
                const access = await pool.query(`SELECT has_any_column_privilege(current_user,'platform.staff_record_links','INSERT') AS insert,
          has_any_column_privilege(current_user,'platform.staff_record_links','UPDATE') AS update,
          has_table_privilege(current_user,'platform.staff_record_links','DELETE,TRUNCATE') AS remove`);
                strict_1.default.equal(access.rows[0].insert, false, 'a serving or workflow login can insert assignments');
                strict_1.default.equal(access.rows[0].update, false);
                strict_1.default.equal(access.rows[0].remove, false);
                await strict_1.default.rejects(pool.query('INSERT INTO platform.staff_record_links DEFAULT VALUES'), { code: '42501' });
                await strict_1.default.rejects(pool.query('SELECT platform.staff_change_record_link($1,$2,$3,true)', [(0, staff_protocol_js_1.digest)(owner.token), subject, first]), { code: '42501' });
            }
            const companyOwner = await account('staff-owner');
            await db.query('UPDATE platform.current_policy_memberships SET legal_entity_id=$1 WHERE principal_id=$2', [(0, node_crypto_1.randomUUID)(), companyOwner.principal]);
            await strict_1.default.rejects(assign(subject, first, companyOwner.token), refused);
            await strict_1.default.rejects(assign(subject, first, member.token), refused);
            await strict_1.default.rejects(assign(subject, first, (0, staff_protocol_js_1.secret)()), refused);
            await strict_1.default.rejects(assign(subject, (0, node_crypto_1.randomUUID)()), refused);
            await strict_1.default.rejects(assign(subject, foreign), refused, 'a target from another environment was admitted');
            await strict_1.default.rejects(assign(subject, other), refused);
            await strict_1.default.rejects(assign(subject, await record(t, e, 'supplier')), refused);
            // The owner's act is a finished passkey ceremony, not a bare request.
            const ceremony = async (action, who, recordId, actor = owner) => (await (0, staff_link_ceremony_js_1.ownerCeremony)(db, admin, realm, actor, {
                action,
                subject: who,
                record: recordId,
            }))();
            const server = (0, node_http_1.createServer)((0, staff_identity_http_js_1.identityHandler)(admin));
            try {
                await new Promise((done) => server.listen(0, '127.0.0.1', done));
                const address = server.address();
                strict_1.default.ok(address && typeof address === 'object');
                const flow = (0, staff_protocol_js_1.secret)();
                const direct = await new Promise((done, reject) => {
                    const req = (0, node_http_1.request)({
                        hostname: '127.0.0.1',
                        port: address.port,
                        path: '/link-record',
                        method: 'POST',
                        headers: {
                            host: new URL(realm.identityOrigin).host,
                            origin: realm.identityOrigin,
                            'content-type': 'application/json',
                            cookie: `__Host-identity-flow=${flow}; __Host-identity-session=${owner.token}`,
                            'x-erp-csrf': (0, staff_protocol_js_1.csrf)(flow),
                        },
                    }, (res) => {
                        res.resume();
                        res.on('end', () => done(res.statusCode));
                    });
                    req.on('error', reject);
                    req.end(JSON.stringify({ subject, record: first }));
                });
                strict_1.default.notEqual(direct, 200, 'a bare request linked a record without a passkey ceremony');
            }
            finally {
                await new Promise((done) => server.close(() => done()));
            }
            strict_1.default.deepEqual((await db.query('SELECT 1 FROM platform.staff_record_links')).rows, []);
            await strict_1.default.rejects(ceremony('link-record', subject, first, member), () => true, 'a member completed an owner ceremony');
            await ceremony('link-record', subject, first);
            await strict_1.default.rejects(assign(subject, second), refused, 'a second live assignment for the account was admitted');
            await strict_1.default.rejects(assign(owner.principal, first), refused, 'a second live assignment for the record was admitted');
            await strict_1.default.rejects(unlink(subject, first, member.token), refused);
            strict_1.default.deepEqual(await resolve(), expected);
            await db.query("UPDATE platform.staff_accounts SET status='inactive' WHERE principal_id=$1", [subject]);
            strict_1.default.deepEqual(await resolve(), [], 'a deactivated account still resolved a record');
            await db.query("UPDATE platform.staff_accounts SET status='active',decisions_after=now()+interval '24 hours' WHERE principal_id=$1", [subject]);
            const signed = await (0, request_context_js_1.staffRequestEntry)(serving, () => ({
                tenantId: t,
                environmentId: e,
                digest: (0, staff_protocol_js_1.digest)(member.erp),
                foreground: false,
            })).enter({});
            strict_1.default.deepEqual(await (0, request_context_js_1.withTrustedRequestTransaction)(serving, signed, async (c) => (await c.query(resolveSql)).rows), expected, 'ordinary work lost its record during recovery cool-off');
            await db.query(`UPDATE north_star_module.${related.physicalTableName} SET ${status}=$1 WHERE ${qualifier.relation}=$2`, [option('inactive'), first]);
            strict_1.default.deepEqual(await resolve(), []);
            await db.query(`UPDATE north_star_module.${related.physicalTableName} SET ${status}=$1 WHERE ${qualifier.relation}=$2`, [option('active'), first]);
            await db.query(`UPDATE north_star_module.${table.physicalTableName} SET ${table.archive.archivedAtColumn}=now() WHERE ${table.recordIdentity.column}=$1`, [first]);
            strict_1.default.deepEqual(await resolve(), []);
            await db.query(`UPDATE north_star_module.${table.physicalTableName} SET ${table.archive.archivedAtColumn}=NULL WHERE ${table.recordIdentity.column}=$1`, [first]);
            // Observe the blocked backend itself before letting the resolver commit.
            let pending;
            try {
                await (0, staff_identity_js_1.scoped)(serving, realm, async (c) => {
                    await c.query("SELECT set_config('north_star.principal_id',$1,true)", [subject]);
                    strict_1.default.deepEqual((await c.query(resolveSql)).rows, expected);
                    const pid = (await c.query('SELECT pg_backend_pid() AS pid'))
                        .rows[0].pid;
                    pending = unlink(subject, first);
                    void pending.catch(() => undefined);
                    const deadline = performance.now() + 10000;
                    while (!(await db.query("SELECT FROM pg_stat_activity WHERE application_name='link-owner-test' AND $1=ANY(pg_blocking_pids(pid))", [pid])).rowCount) {
                        strict_1.default.ok(performance.now() < deadline, 'unlink did not wait for the resolving transaction');
                        await (0, promises_1.setTimeout)(20);
                    }
                });
            }
            finally {
                await pending;
            }
            strict_1.default.deepEqual(await resolve(), []);
            await assign(owner.principal, first);
            strict_1.default.deepEqual(await resolve(), []);
            strict_1.default.deepEqual(await resolve(owner.principal), expected);
            const history = await db.query(`SELECT principal_id,previous_principal_id,linked_by,unlinked_by,unlinked_at IS NOT NULL AS ended
        FROM platform.staff_record_links ORDER BY link_id`);
            strict_1.default.deepEqual(history.rows, [
                {
                    principal_id: subject,
                    previous_principal_id: null,
                    linked_by: owner.principal,
                    unlinked_by: owner.principal,
                    ended: true,
                },
                {
                    principal_id: owner.principal,
                    previous_principal_id: subject,
                    linked_by: owner.principal,
                    unlinked_by: null,
                    ended: false,
                },
            ]);
            await db.query('UPDATE platform.staff_sessions SET revoked_at=now() WHERE identity_digest=$1', [(0, staff_protocol_js_1.digest)(owner.token)]);
            await strict_1.default.rejects(unlink(owner.principal, first), refused);
        }
        finally {
            await Promise.all([identity.end(), worker.end()]);
        }
    }, linkedDefinition());
});
(0, node_test_1.default)('the preceding server answers an item query and refuses the release that declares the account link', async () => {
    const release = (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled');
    // After a pre-tenant re-baseline (ADR-0066) the first entry declares it, and
    // no released application without it is left for the older server to answer.
    const lineage = release.applications ?? [release.application];
    const first = lineage.findIndex((application) => {
        const definition = JSON.parse(Buffer.from(application.normalizedDefinitionBytesBase64, 'base64').toString('utf8'));
        return definition.entities.some((entity) => Object.hasOwn(entity, 'accountLinkTarget'));
    });
    strict_1.default.ok(first >= 0, 'the release declares the account link');
    await (0, archived_runtime_process_js_1.withArchivedCustomizationRuntime)('eb688b9fe4c57b146a673ee63ce00b5aedc6adbb', async (run) => {
        for (const [end, expected] of [
            [first, { outcome: 'exact', recordIds: [booking_release_js_1.demoItem] }],
            [
                first + 1,
                release.applications
                    ? {
                        outcome: 'refused',
                        code: 'UNSUPPORTED_RUNTIME_CAPABILITY',
                        message: `runtime capability northstar.runtime:capability.semantic-model requires version ${index_js_1.ACCOUNT_LINK_TARGET_MODEL_READER} and this runtime supports 1`,
                    }
                    : // The one entry of a re-baselined release holds every declaration
                        // since; that server refuses it at an earlier check.
                        {
                            outcome: 'refused',
                            code: 'MALFORMED_REQUIRED_PROJECTION',
                            message: 'document-posting operations disagree with the released declarations',
                        },
            ],
        ]) {
            if (end === 0)
                continue;
            await (0, booking_release_js_1.withBookingApplication)(release.applications
                ? { ...release, applications: lineage.slice(0, end) }
                : release, async ({ app, databaseUrl }) => {
                const result = await run(archived_billing_probes_js_1.archivedBillingQuery, {
                    databaseUrl,
                    identity: app.runtime.identity,
                    item: booking_release_js_1.demoItem,
                });
                strict_1.default.deepEqual(result, expected);
            });
        }
    });
});
