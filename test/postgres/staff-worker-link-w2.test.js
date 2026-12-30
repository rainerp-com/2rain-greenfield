"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-187 (estimate 12 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const account_link_read_model_js_1 = require("../../packages/postgres-provider/src/account-link-read-model.js");
const staff_link_ceremony_js_1 = require("../helpers/staff-link-ceremony.js");
const definition_js_1 = require("../fixtures/g2/party/definition.js");
const runtime_harness_js_1 = require("../fixtures/g2/party/runtime-harness.js");
const ids = definition_js_1.PARTY_IDS;
const option = (name) => ids.namespace + ':option.' + name;
const refused = { message: 'staff record link refused', code: 'P0001' };
(0, node_test_1.default)('an owner links a worker party written through the real product definition and the page tells eligible from ineligible', async () => {
    await (0, runtime_harness_js_1.withRealPartyRuntime)('staff-worker-link-w2', async (runtime) => {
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
        });
        try {
            const admin = new staff_identity_js_1.StaffIdentity(identity, realm, (0, node_crypto_1.randomBytes)(32));
            async function account(role, name) {
                const principal = (0, node_crypto_1.randomUUID)(), token = (0, staff_protocol_js_1.secret)(), erp = (0, staff_protocol_js_1.secret)();
                await db.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
          VALUES($1,$2,$3,$4,$5,'attended','active')`, [t, e, principal, (0, node_crypto_1.randomBytes)(32), name]);
                await db.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,gen_random_uuid(),$3) ON CONFLICT DO NOTHING', [t, e, role]);
                await db.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id)
          SELECT $1,$2,gen_random_uuid(),$3,role_id FROM platform.current_policy_roles WHERE tenant_id=$1 AND environment_id=$2 AND role_key=$4`, [t, e, principal, role]);
                await db.query(`INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,
          identity_digest,application_digest,handoff_deadline,browser_binding)
          VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`, [t, e, principal, (0, staff_protocol_js_1.digest)(token), (0, staff_protocol_js_1.digest)(erp), (0, node_crypto_1.randomBytes)(32)]);
                return { principal, token, erp };
            }
            const owner = await account('staff-owner', 'Owner Olive'), technician = await account('staff-member', 'Tess Technician'), other = await account('staff-member', 'Other Ode');
            // Every row below is written by the real runtime on the product
            // definition, so the stored role choice is what the release compiled.
            async function party(kind, status = 'active') {
                const recordId = (0, node_crypto_1.randomUUID)();
                const created = await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
                    recordId,
                    values: {
                        [ids.fieldIds.name]: 'Same name',
                        [ids.fieldIds.number]: recordId,
                    },
                });
                strict_1.default.equal(created.outcome, 'succeeded');
                if (kind) {
                    const role = await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_create', {
                        recordId: (0, node_crypto_1.randomUUID)(),
                        values: {
                            [ids.fieldIds.roleKind]: option(kind),
                            [ids.fieldIds.roleStatus]: option(status),
                        },
                        relations: { [ids.relationIds.roleParty]: recordId },
                    });
                    strict_1.default.equal(role.outcome, 'succeeded');
                }
                return recordId;
            }
            const worker = await party('worker'), salesperson = await party('salesperson'), bare = await party(null), retired = await party('worker', 'inactive');
            const link = (who, id, assigning = true) => (0, staff_link_ceremony_js_1.changeRecordLink)(identity, realm, owner.token, who, id, assigning);
            const ceremony = async (action, who, id) => (await (0, staff_link_ceremony_js_1.ownerCeremony)(db, admin, realm, owner, {
                action,
                subject: who,
                record: id,
            }))();
            for (const [name, id] of [
                ['a salesperson', salesperson],
                ['a party with no role', bare],
                ['a worker whose role is inactive', retired],
            ])
                await strict_1.default.rejects(link(technician.principal, id), refused, `${name} was linked as a worker`);
            // The ceremony is the only way in: an intent finished with an
            // assertion that no enrolled passkey signed changes no link.
            {
                const flow = (0, staff_protocol_js_1.secret)();
                await admin.begin(flow, {
                    action: 'link-record',
                    subject: technician.principal,
                    record: worker,
                }, owner.token);
                await strict_1.default.rejects(admin.finish(flow, {
                    id: (0, staff_protocol_js_1.secret)(),
                    rawId: (0, staff_protocol_js_1.secret)(),
                    type: 'public-key',
                    clientExtensionResults: {},
                    response: {
                        clientDataJSON: (0, staff_protocol_js_1.secret)(),
                        authenticatorData: (0, staff_protocol_js_1.secret)(),
                        signature: (0, staff_protocol_js_1.secret)(),
                    },
                }, owner.token), 'a link changed without a passkey ceremony');
                strict_1.default.equal((await db.query('SELECT 1 FROM platform.staff_record_links WHERE principal_id=$1', [technician.principal])).rowCount, 0, 'a link row exists without a passkey ceremony');
            }
            await ceremony('link-record', technician.principal, worker);
            const state = (key, entity = ids.entityIds.party) => (0, staff_identity_js_1.scoped)(serving, realm, async (c) => {
                await c.query('SET TRANSACTION READ ONLY');
                return (await c.query('SELECT * FROM platform.staff_record_link_state($1,$2)', [entity, key])).rows;
            });
            strict_1.default.deepEqual(await state(worker), [
                { eligible: true, holder: 'Tess Technician' },
            ]);
            strict_1.default.deepEqual(await state(salesperson), [{ eligible: false, holder: null }], 'an ineligible party read as eligible in the link state');
            strict_1.default.deepEqual(await state(retired), [
                { eligible: false, holder: null },
            ]);
            const unlinkedWorker = await party('worker');
            strict_1.default.deepEqual(await state(unlinkedWorker), [
                { eligible: true, holder: null },
            ]);
            strict_1.default.deepEqual(await state(worker, ids.entityIds.role), [], 'a record of an undeclared entity stated a link');
            // The page's "Linked to" fact states the same three cases.
            const fact = 'northstar.app:metric.account_link_status';
            const stated = async (recordId) => {
                const run = (0, account_link_read_model_js_1.withAccountLinkState)(serving, async (request) => ({
                    ...request.result,
                }));
                const result = await run({
                    view: runtime.views.a,
                    arguments: {},
                    gateway: runtime.queryGateway,
                    definition: {
                        queryId: 'q',
                        sourceEntityId: ids.entityIds.party,
                        readModel: { resultFields: { account_link_status: fact } },
                    },
                    result: {
                        outcome: 'exact',
                        records: [{ recordId, values: {} }],
                    },
                });
                return result.records[0].values[fact];
            };
            strict_1.default.equal(await stated(worker), 'Tess Technician');
            strict_1.default.equal(await stated(unlinkedWorker), 'Not linked');
            strict_1.default.equal(await stated(salesperson), 'Not eligible', 'an ineligible party read as eligible on the page');
            // A read-only snapshot resolves without locks; the locking resolver
            // cannot run there at all.
            const snapshot = (who) => (0, staff_identity_js_1.scoped)(serving, realm, async (c) => {
                await c.query('SET TRANSACTION READ ONLY');
                await c.query("SELECT set_config('north_star.principal_id',$1,true)", [who]);
                return (await c.query('SELECT * FROM north_star_internal.staff_linked_record_read()')).rows;
            });
            strict_1.default.deepEqual(await snapshot(technician.principal), [
                { entity_id: ids.entityIds.party, record_id: worker },
            ]);
            strict_1.default.deepEqual(await snapshot(other.principal), []);
            await strict_1.default.rejects((0, staff_identity_js_1.scoped)(serving, realm, async (c) => {
                await c.query('SET TRANSACTION READ ONLY');
                await c.query("SELECT set_config('north_star.principal_id',$1,true)", [technician.principal]);
                await c.query('SELECT * FROM platform.staff_linked_record()');
            }), { code: '25006' });
            await db.query("UPDATE platform.staff_accounts SET status='inactive' WHERE principal_id=$1", [technician.principal]);
            strict_1.default.deepEqual(await snapshot(technician.principal), [], 'a deactivated account still resolved a record in a snapshot');
            await db.query("UPDATE platform.staff_accounts SET status='active' WHERE principal_id=$1", [technician.principal]);
            // An owner inside recovery cool-off changes no link.
            await db.query("UPDATE platform.staff_accounts SET decisions_after=now()+interval '24 hours' WHERE principal_id=$1", [owner.principal]);
            await strict_1.default.rejects(link(technician.principal, worker, false), refused, 'an owner in recovery cool-off changed a link');
            await strict_1.default.rejects(ceremony('unlink-record', technician.principal, worker));
            await db.query('UPDATE platform.staff_accounts SET decisions_after=NULL WHERE principal_id=$1', [owner.principal]);
            // An ended assignment is history.
            await link(technician.principal, worker, false);
            await strict_1.default.rejects(db.query('UPDATE platform.staff_record_links SET unlinked_by=$1 WHERE unlinked_at IS NOT NULL', [other.principal]), /append-only/, 'an ended link row was rewritten');
            strict_1.default.deepEqual(await snapshot(technician.principal), []);
        }
        finally {
            await identity.end();
        }
    }, (0, definition_js_1.partyModuleDefinition)(ids.namespace, { salesMasterData: true }));
});
