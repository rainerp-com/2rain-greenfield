"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-187 (estimate 13 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const staff_link_ceremony_js_1 = require("../helpers/staff-link-ceremony.js");
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/runtime/src/list-behavior/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const definition_js_1 = require("../fixtures/g2/party/definition.js");
const runtime_harness_js_1 = require("../fixtures/g2/party/runtime-harness.js");
const ids = definition_js_1.PARTY_IDS;
const option = (name) => ids.namespace + ':option.' + name;
const holder = ids.fieldIds.defaultSalespersonPartyId;
(0, node_test_1.default)('a view bound to the viewer lists each signed-in person their own rows, refuses a client value and tells an unlinked person why it is empty', async () => {
    await (0, runtime_harness_js_1.withRealPartyRuntime)('viewer-filters', async (runtime) => {
        const db = runtime.adminPool;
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
                return { principal, token };
            }
            const owner = await account('staff-owner', 'Owner'), bea = await account('staff-member', 'Bea'), ivo = await account('staff-member', 'Ivo'), una = await account('staff-member', 'Una');
            async function party(name, values = {}, kind) {
                const recordId = (0, node_crypto_1.randomUUID)();
                const created = await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
                    recordId,
                    values: {
                        [ids.fieldIds.name]: name,
                        [ids.fieldIds.number]: recordId,
                        ...values,
                    },
                });
                strict_1.default.equal(created.outcome, 'succeeded');
                if (kind)
                    strict_1.default.equal((await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_create', {
                        recordId: (0, node_crypto_1.randomUUID)(),
                        values: {
                            [ids.fieldIds.roleKind]: option(kind),
                            [ids.fieldIds.roleStatus]: option('active'),
                        },
                        relations: { [ids.relationIds.roleParty]: recordId },
                    })).outcome, 'succeeded');
                return recordId;
            }
            const workerBea = await party('Bea Worker', {}, 'worker'), workerIvo = await party('Ivo Worker', {}, 'worker');
            const mineOfBea = [
                await party('Bea one', { [holder]: workerBea }),
                await party('Bea two', { [holder]: workerBea }),
            ];
            const mineOfIvo = [await party('Ivo one', { [holder]: workerIvo })];
            const nobody = await party('Unassigned');
            await (0, staff_link_ceremony_js_1.changeRecordLink)(identity, realm, owner.token, bea.principal, workerBea, true);
            await (0, staff_link_ceremony_js_1.changeRecordLink)(identity, realm, owner.token, ivo.principal, workerIvo, true);
            const list = async (who, extra) => runtime.queryGateway.invoke(await (0, runtime_harness_js_1.viewForPrincipal)(runtime, who), {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `${ids.namespace}:query.party_list`,
                arguments: {
                    includeArchived: false,
                    list: {
                        cursor: null,
                        matchMode: 'substring',
                        pageSize: 50,
                        relationLabels: [],
                        schemaVersion: index_js_2.SHARED_LIST_QUERY_VERSION,
                        search: '',
                        sort: [],
                        ...extra,
                    },
                },
            });
            const mine = [
                { fieldId: holder, operand: index_js_1.CONTEXT_OPERAND_IDS.currentRecord },
            ];
            const rows = (result) => result.records.map((row) => row.recordId).sort();
            // The caller never names the person.
            await strict_1.default.rejects(list(bea.principal, {
                viewerFilters: [{ ...mine[0], value: workerIvo }],
            }), /./, 'a client value was accepted for a viewer-bound field');
            await strict_1.default.rejects(list(bea.principal, {
                viewerFilters: mine,
                fieldFilters: [{ fieldId: holder, value: workerIvo }],
            }), /./, 'a literal was compared on a viewer-bound field');
            await strict_1.default.rejects(list(bea.principal, {
                fieldFilters: [
                    { fieldId: holder, value: index_js_1.CONTEXT_OPERAND_IDS.currentRecord },
                ],
            }), /./, 'a viewer operand was accepted as a literal value');
            const forBea = await list(bea.principal, { viewerFilters: mine });
            strict_1.default.deepEqual(rows(forBea), [...mineOfBea].sort(), 'Bea saw rows that are not hers');
            // Nothing the viewer resolved to comes back in the answer.
            strict_1.default.ok(!JSON.stringify(forBea.listCoverage).includes(workerBea) &&
                !JSON.stringify(forBea.listCoverage).includes(bea.principal), 'the resolved viewer leaked into the list answer');
            strict_1.default.deepEqual(forBea.listCoverage?.viewer, { linked: true });
            const forIvo = await list(ivo.principal, { viewerFilters: mine });
            strict_1.default.deepEqual(rows(forIvo), [...mineOfIvo].sort());
            // The tab count follows the same binding.
            const counted = await list(bea.principal, {
                viewCounts: [
                    {
                        viewId: 'northstar.app:view.mine',
                        filters: [],
                        viewerFilters: mine,
                    },
                ],
            });
            strict_1.default.equal(counted.listCoverage?.viewCounts?.[0]?.totalCount, 2, 'a Mine tab counted other people’s rows');
            const forUna = await list(una.principal, { viewerFilters: mine });
            strict_1.default.deepEqual(rows(forUna), [], 'an unlinked person was shown rows');
            strict_1.default.deepEqual(forUna.listCoverage?.viewer, { linked: false }, 'an unlinked person was not told they are not linked');
            // Unfiltered access is untouched: the filter only narrows.
            const everyone = await list(una.principal, {});
            strict_1.default.ok(rows(everyone).includes(nobody));
            strict_1.default.equal(everyone.listCoverage?.viewer, undefined);
            // LIST-FILTERS-1: "mine" through a LINK. The role list is filtered to the
            // roles whose party link is the person looking; no role names a person
            // the request supplied, and the answer never carries one.
            const roleParty = ids.relationIds.roleParty;
            const roleList = async (who, extra) => runtime.queryGateway.invoke(await (0, runtime_harness_js_1.viewForPrincipal)(runtime, who), {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `${ids.namespace}:query.party_role_list`,
                arguments: {
                    includeArchived: false,
                    list: {
                        cursor: null,
                        matchMode: 'substring',
                        pageSize: 50,
                        relationLabels: [],
                        schemaVersion: index_js_2.SHARED_LIST_QUERY_VERSION,
                        search: '',
                        sort: [],
                        ...extra,
                    },
                },
            });
            // A second role for Bea, so the counts tell her rows from Ivo's.
            strict_1.default.equal((await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                values: {
                    [ids.fieldIds.roleKind]: option('worker'),
                    [ids.fieldIds.roleStatus]: option('active'),
                },
                relations: { [roleParty]: workerBea },
            })).outcome, 'succeeded');
            const mineByLink = [
                { fieldId: roleParty, operand: index_js_1.CONTEXT_OPERAND_IDS.currentRecord },
            ];
            const linkForBea = await roleList(bea.principal, {
                viewerFilters: mineByLink,
            });
            const linkForIvo = await roleList(ivo.principal, {
                viewerFilters: mineByLink,
            });
            strict_1.default.equal(linkForBea.records.length, 2, 'C1: Bea lost or gained roles');
            strict_1.default.equal(linkForIvo.records.length, 1, 'C1: Ivo lost or gained roles');
            strict_1.default.ok(!rows(linkForBea).some((id) => rows(linkForIvo).includes(id)), 'C1: a worker saw another worker’s rows through the link');
            strict_1.default.deepEqual(linkForBea.listCoverage?.viewer, { linked: true });
            strict_1.default.ok(!JSON.stringify(linkForBea.listCoverage).includes(workerBea) &&
                !JSON.stringify(linkForBea.listCoverage).includes(bea.principal), 'C3: the resolved person leaked into the link answer');
            // C2: an unlinked person gets nothing, and is told why.
            const linkForUna = await roleList(una.principal, {
                viewerFilters: mineByLink,
            });
            strict_1.default.deepEqual(rows(linkForUna), [], 'C2: an unlinked person saw roles');
            strict_1.default.deepEqual(linkForUna.listCoverage?.viewer, { linked: false });
            strict_1.default.ok((await roleList(una.principal, {})).records.length >= 3, 'the filter changed what the list shows without it');
            // C5: the tab count follows the same predicate as the list.
            const linkCounted = await roleList(bea.principal, {
                viewCounts: [
                    {
                        viewId: 'northstar.app:view.mine_by_link',
                        filters: [],
                        viewerFilters: mineByLink,
                    },
                ],
            });
            strict_1.default.equal(linkCounted.listCoverage?.viewCounts?.[0]?.totalCount, 2, 'C5: a Mine tab counted other people’s roles');
            // C3: the caller never names the person, on a link either.
            await strict_1.default.rejects(roleList(bea.principal, {
                viewerFilters: [{ ...mineByLink[0], value: workerIvo }],
            }), (error) => {
                strict_1.default.equal(error.code, 'LIST_INPUT_MALFORMED', 'C3: a client value was accepted for a viewer-bound link');
                return true;
            });
            // A link that is not from this record type to the worker entity, and the
            // current-user operand on a link, are refused rather than ignored.
            await strict_1.default.rejects(roleList(bea.principal, {
                viewerFilters: [
                    {
                        fieldId: ids.relationIds.addressParty,
                        operand: index_js_1.CONTEXT_OPERAND_IDS.currentRecord,
                    },
                ],
            }), (error) => {
                strict_1.default.equal(error.code, 'MODULE_LIST_FIELD_INVALID', 'C9: a link of another record type must be refused by the provider relation check');
                return true;
            });
            await strict_1.default.rejects(roleList(bea.principal, {
                viewerFilters: [
                    { fieldId: roleParty, operand: index_js_1.CONTEXT_OPERAND_IDS.currentUser },
                ],
            }), (error) => {
                strict_1.default.equal(error.code, 'LIST_FIELD_NOT_AUTHORIZED', 'C10: the current-user operand was accepted on a link');
                return true;
            });
            // Relinking re-resolves for the same viewer, never a stale record.
            await (0, staff_link_ceremony_js_1.changeRecordLink)(identity, realm, owner.token, bea.principal, workerBea, false);
            strict_1.default.deepEqual(rows(await list(bea.principal, { viewerFilters: mine })), []);
        }
        finally {
            await identity.end();
        }
    }, (0, definition_js_1.partyModuleDefinition)(ids.namespace, { salesMasterData: true }));
});
