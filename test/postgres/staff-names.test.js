"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-189 (estimate 11 s)
/**
 * STAFF-PICKERS-1. The refusals behind choosing by name, on the real identity
 * handler and database: a vouched name works for its own ID and person only,
 * the people offered are the ones the Decisions list offers, and the wait is
 * said from the network address's own count and from nothing else.
 * Expected reds: test/evidence/STAFF-PICKERS-1.expected-red.json.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_http_1 = require("node:http");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const staff_identity_http_js_1 = require("../../apps/api/src/staff-identity-http.js");
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const staff_link_ceremony_js_1 = require("../helpers/staff-link-ceremony.js");
const definition_js_1 = require("../fixtures/g2/party/definition.js");
const runtime_harness_js_1 = require("../fixtures/g2/party/runtime-harness.js");
const ids = definition_js_1.PARTY_IDS;
const PLAIN = { message: 'Staff access could not be verified.' };
(0, node_test_1.default)('a chosen name stands for the signed ID and its own person only, and the wait never tells that an account exists', async () => {
    await (0, runtime_harness_js_1.withRealPartyRuntime)('staff-names', async (runtime) => {
        const db = runtime.adminPool;
        const { tenantId: t, environmentId: e } = runtime_harness_js_1.PARTY_TEST_SCOPE.a;
        const realm = {
            tenantId: t,
            environmentId: e,
            rpId: 'localhost',
            identityOrigin: 'https://localhost:6100',
            erpOrigin: 'https://erp.localhost:6101',
        };
        const pool = new pg_1.default.Pool({ ...db.options, user: 'north_star_identity' });
        const rateKey = (0, node_crypto_1.randomBytes)(32);
        const identity = new staff_identity_js_1.StaffIdentity(pool, realm, rateKey);
        const server = (0, node_http_1.createServer)((0, staff_identity_http_js_1.identityHandler)(identity, ['127.0.0.1']));
        try {
            await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
            const address = server.address();
            strict_1.default.ok(address && typeof address === 'object');
            const send = (path, body, headers) => new Promise((resolve, reject) => {
                const req = (0, node_http_1.request)({
                    host: '127.0.0.1',
                    port: address.port,
                    path,
                    method: 'POST',
                    headers: {
                        host: 'localhost:6100',
                        'content-type': 'application/json',
                        ...headers,
                    },
                }, (res) => {
                    let text = '';
                    res.setEncoding('utf8').on('data', (part) => {
                        text += part;
                    });
                    res.on('end', () => resolve({
                        status: res.statusCode ?? 0,
                        body: JSON.parse(text),
                    }));
                });
                req.on('error', reject);
                req.end(JSON.stringify(body));
            });
            /** A browser at `from`; signed in when `token` is given. */
            const browser = (from, token, flow = (0, staff_protocol_js_1.secret)()) => (path, body) => send(path, body, {
                origin: realm.identityOrigin,
                'x-real-ip': from,
                'x-erp-csrf': (0, staff_protocol_js_1.csrf)(flow),
                cookie: '__Host-identity-flow=' +
                    flow +
                    (token ? '; __Host-identity-session=' + token : ''),
            });
            const account = async (role, name, status = 'active') => {
                const principal = (0, node_crypto_1.randomUUID)(), token = (0, staff_protocol_js_1.secret)(), erp = (0, staff_protocol_js_1.secret)();
                await db.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
             VALUES($1,$2,$3,$4,$5,'attended',$6)`, [t, e, principal, (0, node_crypto_1.randomBytes)(32), name, status]);
                await db.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,gen_random_uuid(),$3) ON CONFLICT DO NOTHING', [t, e, role]);
                await db.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id)
             SELECT $1,$2,gen_random_uuid(),$3,role_id FROM platform.current_policy_roles WHERE tenant_id=$1 AND environment_id=$2 AND role_key=$4`, [t, e, principal, role]);
                await db.query(`INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,
             identity_digest,application_digest,handoff_deadline,browser_binding)
             VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`, [t, e, principal, (0, staff_protocol_js_1.digest)(token), (0, staff_protocol_js_1.digest)(erp), (0, node_crypto_1.randomBytes)(32)]);
                return { principal, token, erp };
            };
            const owner = await account('staff-owner', 'Olive Owner'), second = await account('staff-owner', 'Otto Owner'), sam = await account('staff-member', 'Sam Lee'), otherSam = await account('staff-member', 'Sam Lee');
            const waiting = await account('staff-member', 'Sam Pending', 'pending'), gone = await account('staff-member', 'Sam Gone', 'inactive');
            // As the install step does: the owner may decide about staff.
            await db.query('SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)', [t, owner.principal, (0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()]);
            const contact = async (number) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const created = await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
                    recordId,
                    values: {
                        [ids.fieldIds.name]: 'Sam Lee',
                        [ids.fieldIds.number]: number,
                    },
                });
                strict_1.default.equal(created.outcome, 'succeeded');
                const role = await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    values: {
                        [ids.fieldIds.roleKind]: ids.namespace + ':option.worker',
                        [ids.fieldIds.roleStatus]: ids.namespace + ':option.active',
                    },
                    relations: { [ids.relationIds.roleParty]: recordId },
                });
                strict_1.default.equal(role.outcome, 'succeeded');
                return {
                    kind: 'contact',
                    id: recordId,
                    name: 'Sam Lee',
                    detail: number,
                };
            };
            const first = await contact('W-01'), other = await contact('W-02');
            const links = async () => (await db.query('SELECT principal_id::text AS who,record_id::text AS record FROM platform.staff_record_links WHERE unlinked_at IS NULL')).rows;
            // People: active staff the Decisions list offers, told apart by ID.
            const o = browser('192.0.2.1', owner.token);
            const listed = await o('/people', { search: 'sam', after: '' });
            strict_1.default.equal(listed.status, 200, JSON.stringify(listed));
            const offered = listed.body.people.map(({ id, name }) => name + ' ' + id);
            strict_1.default.deepEqual(offered.toSorted(), [sam, otherSam].map((s) => 'Sam Lee ' + s.principal).toSorted(), 'the list offers somebody the Decisions list withholds');
            for (const hidden of [waiting, gone])
                strict_1.default.ok(!JSON.stringify(listed).includes(hidden.principal));
            const nobody = await browser('192.0.2.2', sam.token)('/people', {
                search: '',
                after: '',
            });
            strict_1.default.deepEqual(nobody.body, { people: [], next: null });
            strict_1.default.equal((await browser('192.0.2.3')('/people', {})).status, 403);
            // Only the ERP's server vouches, and only with a live ERP session.
            const vouch = (session, names, headers = {}) => send('/seal-names', { session, names }, headers);
            strict_1.default.equal((await vouch(owner.erp, [first], { origin: realm.identityOrigin }))
                .status, 403, 'a browser could vouch for a name');
            strict_1.default.equal((await vouch((0, staff_protocol_js_1.secret)(), [first])).status, 403);
            strict_1.default.equal((await vouch(owner.token, [first])).status, 403);
            const vouched = await vouch(owner.erp, [first, other]);
            strict_1.default.equal(vouched.status, 200, JSON.stringify(vouched));
            const [chosen, chosenOther] = vouched.body.sealed;
            strict_1.default.deepEqual((await o('/chosen', { chosen })).body, first);
            strict_1.default.equal((await browser('192.0.2.4', second.token)('/chosen', { chosen }))
                .status, 403, 'a name vouched for one person was used by another');
            const [payload, mark] = chosen.split('.');
            const renamed = Buffer.from(JSON.stringify({
                ...JSON.parse(Buffer.from(payload, 'base64url').toString()),
                id: other.id,
            })).toString('base64url');
            strict_1.default.equal((await o('/chosen', { chosen: renamed + '.' + mark })).status, 403, 'a changed choice was accepted');
            // The words are for the IDs in the request, and the passkey ceremony
            // starts only for the choice those words showed.
            const pick = {
                action: 'link-record',
                subject: otherSam.principal,
                record: first.id,
                chosen,
            };
            const reviewed = await o('/link-review', pick);
            strict_1.default.equal(reviewed.status, 200, JSON.stringify(reviewed));
            strict_1.default.equal(reviewed.body.words, `Link the sign-in of Sam Lee (Staff ID ${otherSam.principal}) to the contact Sam Lee (W-01 · ID ${first.id}).`);
            strict_1.default.equal((await o('/link-review', { ...pick, record: other.id })).status, 403, 'a name was shown beside another ID');
            const sign = (input) => (0, staff_link_ceremony_js_1.ownerCeremony)(db, identity, realm, owner, input);
            const digestShown = reviewed.body.digest;
            for (const [changed, why] of [
                [{ record: other.id }, 'the name of one contact signed another'],
                [
                    { record: other.id, chosen: chosenOther },
                    'another contact than the one shown was signed',
                ],
                [
                    { subject: sam.principal },
                    'another person of the same name than the one shown was signed',
                ],
                [{ action: 'unlink-record' }, 'another act was signed'],
            ])
                await strict_1.default.rejects(sign({ ...pick, reviewed: digestShown, ...changed }), /Staff access could not be verified/u, why);
            await strict_1.default.rejects(sign(pick), /Staff access could not be verified/u, 'a choice by name was signed without its words');
            strict_1.default.deepEqual(await links(), []);
            await (await sign({ ...pick, reviewed: digestShown }))();
            strict_1.default.deepEqual(await links(), [
                { who: otherSam.principal, record: first.id },
            ]);
            // A sign-in refused for an account says nothing about waiting: the
            // same bytes for a real passkey, past its own limit, and for none.
            const binding = (0, node_crypto_1.randomBytes)(32);
            await db.query(`INSERT INTO platform.staff_login_transactions(tenant_id,environment_id,binding,expires_at)
           VALUES($1,$2,$3,now()+interval '10 minutes')`, [t, e, binding]);
            const known = (await db.query('SELECT credential_id FROM platform.staff_credentials WHERE principal_id=$1 LIMIT 1', [owner.principal])).rows[0].credential_id;
            const attempt = async (from, credential) => {
                const b = browser(from);
                const begun = await b('/begin', {
                    action: 'signin',
                    binding: binding.toString('base64url'),
                });
                if (begun.status !== 200)
                    return begun;
                return b('/finish', {
                    credential: {
                        id: credential,
                        rawId: credential,
                        type: 'public-key',
                        clientExtensionResults: {},
                        response: {
                            clientDataJSON: (0, staff_protocol_js_1.secret)(),
                            authenticatorData: (0, staff_protocol_js_1.secret)(),
                            signature: (0, staff_protocol_js_1.secret)(),
                        },
                    },
                });
            };
            const unknown = (0, staff_protocol_js_1.secret)();
            for (let i = 0; i < 7; i++) {
                // Two addresses, so only the account's own limit is reached.
                const real = await attempt('192.0.2.10', known);
                const none = await attempt('192.0.2.11', unknown);
                strict_1.default.deepEqual([real, none], [
                    { status: 403, body: PLAIN },
                    { status: 403, body: PLAIN },
                ], 'a refused sign-in told a stranger about an account');
            }
            for (const key of [owner.principal, unknown])
                strict_1.default.equal((await db.query('SELECT attempts FROM platform.staff_attempts WHERE bucket=$1', [(0, staff_protocol_js_1.attemptBucket)(rateKey, 'completion', key)])).rows[0]?.attempts, 5, 'the account limit was not reached');
            // The address's own limit says how long, whoever asks for whom.
            for (const [from, credential] of [
                ['192.0.2.20', known],
                ['192.0.2.21', unknown],
            ]) {
                for (let i = 0; i < 15; i++)
                    strict_1.default.deepEqual((await attempt(from, credential)).body, PLAIN);
                strict_1.default.deepEqual(await attempt(from, credential), {
                    status: 403,
                    body: {
                        message: 'Too many requests came from this network address. Wait 15 minutes, then try again.',
                        wait: true,
                    },
                });
            }
            await db.query("UPDATE platform.staff_attempts SET window_start=window_start-interval '10 minutes'");
            for (const [from, credential] of [
                ['192.0.2.20', known],
                ['192.0.2.21', unknown],
            ])
                strict_1.default.equal((await attempt(from, credential)).body.message, 'Too many requests came from this network address. Wait 5 minutes, then try again.');
            // Choosing names never uses up the requests that sign in or decide.
            for (let i = 0; i < 31; i++)
                await o('/people', { search: 'x' });
            strict_1.default.equal((await o('/people', { search: 'x' })).body.wait, true);
            strict_1.default.equal((await o('/choices', {})).status, 200);
        }
        finally {
            await new Promise((resolve) => server.close(resolve));
            await pool.end();
        }
    }, (0, definition_js_1.partyModuleDefinition)(ids.namespace, { salesMasterData: true }));
});
