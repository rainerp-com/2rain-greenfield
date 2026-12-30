"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-182 (estimate 21 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_async_hooks_1 = require("node:async_hooks");
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const node_http_1 = require("node:http");
const staff_erp_transport_js_1 = require("../../apps/api/src/staff-erp-transport.js");
const staff_identity_http_js_1 = require("../../apps/api/src/staff-identity-http.js");
const node_child_process_1 = require("node:child_process");
const node_util_1 = require("node:util");
const pg_1 = __importDefault(require("pg"));
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const pilot_composition_root_js_1 = require("../../apps/api/src/pilot-composition-root.js");
const gateway_error_codes_js_1 = require("../../apps/web/src/gateway-error-codes.js");
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('staff sessions derive one live scoped principal at entry and again at the protected write', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('staff-session', async ({ pool, connection }) => {
        const admin = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(admin, await (0, migrations_js_1.loadMigrations)('db/migrations'));
        }
        finally {
            admin.release();
        }
        const t = (0, node_crypto_1.randomUUID)(), e = (0, node_crypto_1.randomUUID)();
        const realm = {
            tenantId: t,
            environmentId: e,
            rpId: 'localhost',
            identityOrigin: 'https://localhost:6100',
            erpOrigin: 'https://erp.localhost:6101',
        };
        await pool.query('INSERT INTO platform.tenants(id,slug) VALUES($1,$1::uuid::text)', [t]);
        await pool.query('INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,$2::uuid::text)', [t, e]);
        const owner = { name: 'Owner', contact: 'attended-channel' };
        const starts = await Promise.allSettled([
            (0, staff_identity_js_1.bootstrapStaff)(pool, realm, owner),
            (0, staff_identity_js_1.bootstrapStaff)(pool, realm, owner),
        ]);
        strict_1.default.equal(starts.filter((row) => row.status === 'fulfilled').length, 1);
        const p = (await pool.query('SELECT principal_id FROM platform.staff_accounts')).rows[0].principal_id;
        const handle = (0, staff_protocol_js_1.secret)(), idHandle = (0, staff_protocol_js_1.secret)(), family = (0, node_crypto_1.randomUUID)();
        await pool.query("UPDATE platform.staff_accounts SET status='active' WHERE principal_id=$1", [p]);
        await pool.query(`INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,
      identity_digest,application_digest,handoff_deadline,browser_binding) VALUES($1,$2,$3,$4,'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$5,$6,now(),$7)`, [t, e, p, family, (0, staff_protocol_js_1.digest)(idHandle), (0, staff_protocol_js_1.digest)(handle), (0, node_crypto_1.randomBytes)(32)]);
        const runtime = new pg_1.default.Pool({ ...connection, user: 'north_star_runtime' }), identity = new pg_1.default.Pool({ ...connection, user: 'north_star_identity' });
        try {
            await (0, staff_protocol_js_1.assertPilotDatabase)(runtime, 'north_star_runtime', realm);
            const lastOwnerChanges = await Promise.allSettled([0, 1].map(() => identity.query('SELECT platform.staff_disable_memberships($1,$2,$3,$4)', [t, e, p, p])));
            strict_1.default.ok(lastOwnerChanges.every((result) => result.status === 'rejected' &&
                /deactivation refused/u.test(String(result.reason))));
            strict_1.default.equal((await pool.query('SELECT FROM platform.current_policy_memberships WHERE principal_id=$1 AND revoked_at IS NULL', [p])).rowCount, 1);
            const session = (scope = e, token = handle) => (0, request_context_js_1.staffRequestEntry)(runtime, () => ({
                tenantId: t,
                environmentId: scope,
                digest: (0, staff_protocol_js_1.digest)(token),
                foreground: false,
            }));
            const context = await session().enter({});
            strict_1.default.equal(context.principalId, p);
            await (0, request_context_js_1.withReadSnapshot)(runtime, async () => {
                const reader = await session().enter({});
                await (0, request_context_js_1.withTrustedRequestRead)(runtime, reader, async (c) => {
                    // RB-1 I0: the snapshot a staff report run reads in is sealed.
                    strict_1.default.equal((await c.query("SELECT current_setting('transaction_read_only') AS read_only")).rows[0].read_only, 'on', 'a staff read snapshot is writable');
                    await c.query('SAVEPOINT check_read_only');
                    await strict_1.default.rejects(c.query('INSERT INTO platform.tenant_fixture_records(tenant_id,environment_id,id,label) VALUES($1,$2,gen_random_uuid(),$3)', [t, e, 'read snapshot']), { code: '25006' });
                    await c.query('ROLLBACK TO SAVEPOINT check_read_only');
                });
            });
            await strict_1.default.rejects(session((0, node_crypto_1.randomUUID)()).enter({}), /staff session required/, 'a session crossed its environment');
            await strict_1.default.rejects(session(e, (0, staff_protocol_js_1.secret)()).enter({}), /staff session required/);
            await strict_1.default.rejects(session().enter({ headers: { 'x-principal-id': (0, node_crypto_1.randomUUID)() } }), /caller-supplied/);
            const write = () => (0, request_context_js_1.withTrustedRequestTransaction)(runtime, context, (c) => c.query(`INSERT INTO platform.tenant_fixture_records(tenant_id,environment_id,id,label)
        VALUES($1,$2,gen_random_uuid(),current_setting('north_star.principal_id'))`, [t, e]));
            await write();
            strict_1.default.equal((await pool.query('SELECT label FROM platform.tenant_fixture_records'))
                .rows[0].label, p);
            // RENTAL-FORMS-1: a read nested in the transaction that holds this
            // session takes no second lock (it would wait for ever), and is still
            // checked against the session as it is now.
            const nested = () => (0, request_context_js_1.withinHeldStaffSession)(context, () => (0, request_context_js_1.withTrustedRequestTransaction)(runtime, context, (c) => c.query('SELECT 1')));
            await (0, request_context_js_1.withTrustedRequestTransaction)(runtime, context, async (c) => {
                await c.query("SET LOCAL idle_in_transaction_session_timeout='20s'");
                await nested();
                // HELD-SESSION-2: the same read without that scope would wait for the
                // row this transaction holds. It is refused at once, with the sentence
                // the page shows, and this transaction goes on.
                const waited = await Promise.race([
                    write().then(() => 'written', (error) => error),
                    new Promise((resolve) => setTimeout(resolve, 5_000, 'waited')),
                ]);
                strict_1.default.ok(waited instanceof request_context_js_1.StaffSessionHeldError, 'a second write of one session waited for the first: ' +
                    String(waited));
                strict_1.default.equal((0, plain_refusals_js_1.plainRefusalSentence)(waited), waited.message);
                await c.query('SELECT 1');
            });
            // What a finished write left running is not inside it any more.
            let later;
            await (0, request_context_js_1.withTrustedRequestTransaction)(runtime, context, async (c) => {
                later = node_async_hooks_1.AsyncResource.bind(() => (0, request_context_js_1.withTrustedRequestTransaction)(runtime, context, (d) => d.query('SELECT 1')));
                await c.query('SELECT 1');
            });
            await later();
            // A wait for somebody else's row ends in words; work that is only long
            // does not, and the next request on the connection has the same bound.
            strict_1.default.equal(pilot_composition_root_js_1.STAFF_LOCK_WAIT_MILLISECONDS, 60_000);
            const url = new URL('postgresql://north_star_runtime@localhost');
            url.hostname = String(connection.host);
            url.port = String(connection.port);
            url.pathname = '/' + String(connection.database);
            const bounded = (0, pilot_composition_root_js_1.openStaffRuntimePool)(url.href, 400);
            const holder = await pool.connect();
            try {
                const long = () => (0, request_context_js_1.withTrustedRequestTransaction)(bounded, context, async (c) => {
                    await c.query('SELECT pg_sleep(1)');
                    return (await c.query("SELECT current_setting('lock_timeout') AS bound")).rows[0].bound;
                });
                strict_1.default.equal(await long(), '400ms');
                await holder.query('BEGIN');
                await holder.query('SELECT 1 FROM platform.staff_sessions WHERE application_digest=$1 FOR UPDATE', [(0, staff_protocol_js_1.digest)(handle)]);
                const ended = await Promise.race([
                    long().then(() => 'finished', (error) => error),
                    new Promise((resolve) => setTimeout(resolve, 5_000, 'waited')),
                ]);
                await holder.query('ROLLBACK');
                strict_1.default.notEqual(ended, 'waited', 'a wait for a held row had no end');
                strict_1.default.equal((0, gateway_error_codes_js_1.operationMessageRef)(ended).code, 'OPERATION_WAITED_TOO_LONG');
                strict_1.default.equal(await long(), '400ms');
            }
            finally {
                await holder.query('ROLLBACK');
                holder.release();
                await bounded.end();
            }
            // Shared clock boundaries are established in the database, without sleeps.
            await pool.query("UPDATE platform.staff_sessions SET authenticated_at=now()-interval '1 hour',last_activity=now()-interval '30 minutes',absolute_deadline=now()+interval '11 hours'-interval '1 second'");
            await strict_1.default.rejects(write(), /session expired/, 'an idle session reached the write');
            await strict_1.default.rejects(nested(), /session expired/, 'an expired session was read inside a held one');
            await strict_1.default.rejects(session().enter({}), /staff session required/);
            await pool.query("UPDATE platform.staff_sessions SET authenticated_at=now()-interval '12 hours',last_activity=now(),absolute_deadline=now()-interval '1 second'");
            await strict_1.default.rejects(session().enter({}), /staff session required/);
            await pool.query("UPDATE platform.staff_sessions SET authenticated_at=now(),last_activity=now()+interval '5 minutes',absolute_deadline=now()+interval '12 hours'");
            await strict_1.default.rejects(session().enter({}), /staff session required/);
            await pool.query("UPDATE platform.staff_sessions SET authenticated_at=now()-interval '5 minutes',last_activity=now()-interval '2 minutes',absolute_deadline=now()+interval '1 hour'");
            const activity = async () => String((await pool.query('SELECT last_activity::text FROM platform.staff_sessions')).rows[0].last_activity);
            const initial = await activity();
            await write();
            strict_1.default.equal(await activity(), initial);
            const active = await (0, request_context_js_1.staffRequestEntry)(runtime, () => ({
                tenantId: t,
                environmentId: e,
                digest: (0, staff_protocol_js_1.digest)(handle),
                foreground: true,
            })).enter({});
            const refresh = () => (0, request_context_js_1.withTrustedRequestTransaction)(runtime, active, (c) => c.query('SELECT 1'));
            await refresh();
            const touched = await activity();
            strict_1.default.notEqual(touched, initial);
            await refresh();
            strict_1.default.equal(await activity(), touched);
            await pool.query('UPDATE platform.current_policy_memberships SET revoked_at=now()');
            await strict_1.default.rejects(write(), /session expired/);
            await pool.query('UPDATE platform.current_policy_memberships SET revoked_at=NULL');
            await pool.query('UPDATE platform.staff_sessions SET revoked_at=now()');
            await strict_1.default.rejects(write(), /session expired/, 'a revoked session reached the write');
            await strict_1.default.rejects(nested(), /session expired/, 'a revoked session was read inside a held one');
            strict_1.default.equal((await pool.query('SELECT FROM platform.tenant_fixture_records'))
                .rowCount, 2);
            await strict_1.default.rejects(runtime.query('SELECT * FROM platform.staff_credentials'), /permission denied/);
            const relations = await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema='platform' AND left(table_name,6)='staff_'");
            // Batch 245: OWNER-ACTIVATION-3's staff_activation_settings and
            // staff_activation_waits are the fifteenth and sixteenth.
            // Batch 248: staff_customize_review_requests and
            // staff_worker_evidence_witness are the seventeenth and eighteenth.
            // Batch 265: staff_housekeeping_jobs is the nineteenth.
            strict_1.default.equal(relations.rowCount, 19);
            for (const { table_name } of relations.rows) {
                strict_1.default.match(table_name, /^staff_[a-z_]+$/u);
                for (const role of [runtime, identity])
                    await strict_1.default.rejects(role.query('TRUNCATE platform.' + table_name), /permission denied/);
            }
            await strict_1.default.rejects(pool.query('TRUNCATE platform.staff_authentication_audit'), /append-only/);
            const rateKey = (0, node_crypto_1.randomBytes)(32), one = new staff_identity_js_1.StaffIdentity(identity, realm, rateKey), two = new staff_identity_js_1.StaffIdentity(identity, realm, rateKey);
            const attempts = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => (i % 2 ? one : two).spend('test', 'one', 5)));
            strict_1.default.equal(attempts.filter((row) => row.status === 'fulfilled').length, 5);
            await pool.query('CREATE ROLE north_star_fixture_proof_issuer NOLOGIN');
            await strict_1.default.rejects((0, staff_protocol_js_1.assertPilotDatabase)(runtime, 'north_star_runtime', realm));
        }
        finally {
            await Promise.all([runtime.end(), identity.end()]);
        }
    });
});
(0, node_test_1.default)('staff sign-in integrity under the pilot database roles', async (suite) => {
    await (0, postgres_js_1.withEphemeralPostgres)('staff-integrity', async ({ pool, connection, containerName }) => {
        const setup = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(setup, await (0, migrations_js_1.loadMigrations)('db/migrations'));
        }
        finally {
            setup.release();
        }
        const checkConnectorWrites = async (allowed) => {
            const grants = await pool.query(`SELECT has_table_privilege('north_star_runtime','platform.address_installations','INSERT') AS install,
                  has_column_privilege('north_star_runtime','platform.address_installations','enabled','UPDATE') AS enable,
                  has_table_privilege('north_star_runtime','platform.address_installation_history','INSERT') AS record`);
            strict_1.default.deepEqual(grants.rows[0], {
                install: allowed,
                enable: allowed,
                record: allowed,
            });
        };
        await checkConnectorWrites(false);
        const t = (0, node_crypto_1.randomUUID)(), e = (0, node_crypto_1.randomUUID)();
        const realm = {
            tenantId: t,
            environmentId: e,
            rpId: 'localhost',
            erpOrigin: 'https://erp.localhost',
            identityOrigin: 'https://localhost',
        };
        await pool.query('INSERT INTO platform.tenants(id,slug) VALUES($1,$1::uuid::text)', [t]);
        await pool.query('INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,$2::uuid::text)', [t, e]);
        const owner = { name: 'Owner', contact: 'attended' };
        await (0, staff_identity_js_1.bootstrapStaff)(pool, realm, owner);
        await checkConnectorWrites(false);
        const verifier = 'north_star_activation_verifier';
        const authority = await pool.query(`SELECT pg_has_role($1,'north_star_runtime','MEMBER') AS runtime,
                has_table_privilege($1,'platform.address_geocodes','INSERT') AS maps,
                has_table_privilege($1,'platform.tenant_releases','INSERT') AS publish,
                has_column_privilege($1,'platform.active_release_pointers','fence','UPDATE') AS activate`, [verifier]);
        strict_1.default.deepEqual(authority.rows[0], {
            runtime: false,
            maps: false,
            publish: false,
            activate: true,
        });
        const p = (await pool.query("UPDATE platform.staff_accounts SET status='active' RETURNING principal_id")).rows[0].principal_id;
        const identity = new pg_1.default.Pool({
            ...connection,
            user: 'north_star_identity',
        });
        const runtime = new pg_1.default.Pool({
            ...connection,
            user: 'north_star_runtime',
        });
        const service = new staff_identity_js_1.StaffIdentity(identity, realm, (0, node_crypto_1.randomBytes)(32));
        const addSession = async (binding) => {
            const handoff = (0, staff_protocol_js_1.secret)(), erp = (0, staff_protocol_js_1.secret)(), id = (0, staff_protocol_js_1.secret)();
            await pool.query(`INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,
          authenticated_at,last_activity,absolute_deadline,identity_digest,application_digest,handoff_digest,handoff_deadline,browser_binding)
         VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,$6,now()+interval '1 minute',$7)`, [t, e, p, (0, staff_protocol_js_1.digest)(id), (0, staff_protocol_js_1.digest)(erp), (0, staff_protocol_js_1.digest)(handoff), binding]);
            return { handoff, erp, id };
        };
        try {
            await suite.test('bootstrap records one database-wide mode before either service can provision', async () => {
                const { createComposedApplicationRuntime } = await import('../../packages/postgres-provider/src/composed-application-runtime.js');
                const installer = await pool.connect();
                try {
                    await installer.query('BEGIN');
                    await installer.query("SELECT pg_advisory_xact_lock(hashtext('staff-identity-deployment-v1'))");
                    const demo = createComposedApplicationRuntime({
                        databaseUrl: `postgresql://postgres@127.0.0.1:${connection.port}/postgres?options=-c%20lock_timeout%3D250ms`,
                        localDemoIdentity: true,
                        migrationsDirectory: 'db/migrations',
                        providerErrorMappings: [],
                        writeInvariants: [],
                        tenantSlug: 'mode-check',
                        compiledApplication: {},
                    });
                    await strict_1.default.rejects(demo, {
                        code: '55P03',
                        where: /claim_staff_store_mode/u,
                    });
                }
                finally {
                    await installer.query('ROLLBACK');
                    installer.release();
                }
                const claim = (mode) => pool.query('SELECT platform.claim_staff_store_mode($1)', [mode]);
                const outcomes = await Promise.allSettled([
                    claim('demo'),
                    claim('pilot'),
                ]);
                strict_1.default.deepEqual(outcomes.map((o) => o.status), ['rejected', 'fulfilled']);
                strict_1.default.equal((await pool.query('SELECT mode FROM north_star_internal.staff_store_mode')).rows[0].mode, 'pilot');
                // On a fresh store the two concurrent first claims can elect only one mode.
                await pool.query('TRUNCATE north_star_internal.staff_store_mode');
                const race = await Promise.allSettled([
                    claim('demo'),
                    claim('pilot'),
                ]);
                strict_1.default.equal(race.filter((r) => r.status === 'fulfilled').length, 1);
                await pool.query('TRUNCATE north_star_internal.staff_store_mode');
                await claim('demo');
                // CONNECT-1: no store mode grants a direct connector write; the
                // demo claim is checked inside platform.address_configure.
                await checkConnectorWrites(false);
                const other = (0, node_crypto_1.randomUUID)();
                await pool.query('INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,$2::uuid::text)', [t, other]);
                await strict_1.default.rejects((0, staff_identity_js_1.bootstrapStaff)(pool, { ...realm, environmentId: other }, owner), /dedicated pilot database/);
                await pool.query('TRUNCATE north_star_internal.staff_store_mode');
                await claim('pilot');
                await checkConnectorWrites(false);
            });
            await suite.test('ERP landing reads and bounded login creation', async () => {
                const handler = (0, staff_erp_transport_js_1.erpTransport)(realm, runtime, (0, node_crypto_1.randomBytes)(32), [
                    '127.0.0.1',
                ]);
                const server = (0, node_http_1.createServer)((req, res) => {
                    void handler(req, res).catch(() => {
                        res.writeHead(403).end();
                    });
                });
                try {
                    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
                    const addr = server.address();
                    strict_1.default.ok(addr && typeof addr === 'object');
                    const send = (path, method, headers = {}, body = '') => new Promise((resolve, reject) => {
                        const req = (0, node_http_1.request)({
                            hostname: '127.0.0.1',
                            port: addr.port,
                            path,
                            method,
                            headers: {
                                host: new URL(realm.erpOrigin).host,
                                ...headers,
                            },
                        }, (res) => {
                            let html = '';
                            res.setEncoding('utf8').on('data', (chunk) => {
                                html += chunk;
                            });
                            res.on('end', () => resolve({
                                status: res.statusCode,
                                cookie: res.headers['set-cookie']?.[0]?.split(';')[0] ?? '',
                                html,
                            }));
                        });
                        req.on('error', reject);
                        req.end(body);
                    });
                    const count = async () => (await pool.query('SELECT FROM platform.staff_login_transactions')).rowCount;
                    let landing = await send('/', 'GET');
                    for (const path of ['/auth/signin', '/', '/auth/signin'])
                        landing = await send(path, 'GET');
                    strict_1.default.equal(await count(), 0, 'landing GET created a login transaction');
                    strict_1.default.equal(landing.status, 200);
                    const token = landing.html.match(/name="_csrf" value="([\w-]+)"/u)?.[1];
                    strict_1.default.ok(landing.cookie && token);
                    const headers = {
                        origin: realm.erpOrigin,
                        cookie: landing.cookie,
                        'content-type': 'application/x-www-form-urlencoded',
                        'x-real-ip': '192.0.2.10',
                    };
                    const form = new URLSearchParams({ _csrf: token }).toString();
                    strict_1.default.equal((await send('/auth/signin', 'POST', { ...headers, origin: realm.identityOrigin }, form)).status, 403);
                    strict_1.default.equal((await send('/auth/signin', 'POST', headers, '')).status, 403);
                    strict_1.default.equal(await count(), 0);
                    const start = (source = '192.0.2.10') => send('/auth/signin', 'POST', { ...headers, 'x-real-ip': source }, form);
                    const oldBindings = [];
                    for (let i = 0; i < 2; i++) {
                        const started = await start();
                        strict_1.default.equal(started.status, 303);
                        const verifier = started.cookie?.match(/^__Host-erp-login=([\w-]+)$/u)?.[1];
                        strict_1.default.ok(verifier);
                        oldBindings.push((0, staff_protocol_js_1.digest)(verifier));
                    }
                    await pool.query('UPDATE platform.staff_login_transactions SET expires_at=now() WHERE binding=$1', [oldBindings[0]]);
                    await pool.query('UPDATE platform.staff_login_transactions SET consumed_at=now() WHERE binding=$1', [oldBindings[1]]);
                    strict_1.default.equal((await start()).status, 303);
                    strict_1.default.equal(await count(), 1, 'expired and consumed login transactions must be purged');
                    for (let i = 3; i < 30; i++)
                        strict_1.default.equal((await start()).status, 303);
                    const refused = await start();
                    strict_1.default.equal(refused.status, 403);
                    // STAFF-PICKERS-1: the refusal says to wait, and for how long.
                    strict_1.default.match(refused.html, /Wait up to 15 minutes/u);
                    strict_1.default.equal((await start('192.0.2.11')).status, 303);
                    strict_1.default.equal(await count(), 29);
                }
                finally {
                    await new Promise((resolve) => server.close(() => resolve()));
                }
            });
            await suite.test('only a current ERP login transaction can be consumed alongside its handoff', async () => {
                const verifier = (0, staff_protocol_js_1.secret)(), binding = (0, staff_protocol_js_1.digest)(verifier);
                const first = await addSession(binding), second = await addSession(binding);
                await strict_1.default.rejects(service.redeem(first.handoff, verifier), /Staff access could not be verified/, 'a handoff alone cannot start an ERP session');
                await runtime.query('SELECT platform.staff_start_login($1,$2,$3,NULL,$4)', [t, e, binding, (0, node_crypto_1.randomBytes)(32)]);
                // A sequence in this temporary database witnesses the update even if its
                // transaction rolls back. An early lookup refusal cannot satisfy this proof.
                await pool.query(`CREATE SEQUENCE public.verifier_consumptions MINVALUE 0 START 0;
              CREATE FUNCTION public.observe_consumption() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$
              BEGIN PERFORM nextval('public.verifier_consumptions'); RETURN NEW; END $$;
              CREATE TRIGGER witness_consumption AFTER UPDATE OF consumed_at ON platform.staff_login_transactions
              FOR EACH ROW EXECUTE FUNCTION public.observe_consumption()`);
                const expiredHandoff = await addSession(binding);
                await pool.query('UPDATE platform.staff_sessions SET handoff_deadline=now() WHERE handoff_digest=$1', [(0, staff_protocol_js_1.digest)(expiredHandoff.handoff)]);
                await strict_1.default.rejects(service.redeem(expiredHandoff.handoff, verifier), /Staff access could not be verified/);
                strict_1.default.equal((await pool.query('SELECT is_called FROM public.verifier_consumptions')).rows[0].is_called, true, 'handoff refusal must follow verifier consumption');
                strict_1.default.equal((await pool.query('SELECT consumed_at FROM platform.staff_login_transactions WHERE binding=$1', [binding])).rows[0].consumed_at, null, 'handoff refusal must roll back verifier consumption');
                const outcomes = await Promise.allSettled([first, second].map((row) => service.redeem(row.handoff, verifier)));
                strict_1.default.equal(outcomes.filter((row) => row.status === 'fulfilled').length, 1);
                const prior = await addSession((0, node_crypto_1.randomBytes)(32));
                const other = await addSession((0, node_crypto_1.randomBytes)(32));
                const returning = (0, staff_protocol_js_1.secret)();
                const exchange = await addSession((0, staff_protocol_js_1.digest)(returning));
                const { rows } = await runtime.query('SELECT platform.staff_start_login($1,$2,$3,$4,$5) AS kept', [t, e, (0, staff_protocol_js_1.digest)(returning), (0, staff_protocol_js_1.digest)(prior.erp), (0, node_crypto_1.randomBytes)(32)]);
                strict_1.default.equal(rows[0].kept, true);
                await strict_1.default.rejects(service.redeem(exchange.handoff, returning, other.erp), /Staff access could not be verified/, 'a different live ERP handle must be refused');
                strict_1.default.ok(await service.redeem(exchange.handoff, returning, prior.erp));
                const expired = (0, staff_protocol_js_1.secret)();
                await runtime.query('SELECT platform.staff_start_login($1,$2,$3,NULL,$4)', [t, e, (0, staff_protocol_js_1.digest)(expired), (0, node_crypto_1.randomBytes)(32)]);
                const pending = await addSession((0, staff_protocol_js_1.digest)(expired));
                await pool.query('UPDATE platform.staff_login_transactions SET expires_at=now() WHERE binding=$1', [(0, staff_protocol_js_1.digest)(expired)]);
                await strict_1.default.rejects(service.redeem(pending.handoff, expired));
            });
            await suite.test('recovery authority includes live permission, resource and company under the policy epoch lock', async () => {
                const subject = (0, node_crypto_1.randomUUID)(), company = (0, node_crypto_1.randomUUID)(), other = (0, node_crypto_1.randomUUID)();
                await pool.query(`INSERT INTO platform.staff_accounts SELECT tenant_id,environment_id,$2,$3,'Member','attended','active',NULL
          FROM platform.staff_accounts WHERE principal_id=$1`, [p, subject, (0, node_crypto_1.randomBytes)(32)]);
                const role = (0, node_crypto_1.randomUUID)();
                await pool.query("INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,'operations')", [t, e, role]);
                await pool.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
          VALUES($1,$2,gen_random_uuid(),$3,$4,$5)`, [t, e, subject, role, company]);
                await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
          VALUES($1,$2,$3,'northstar.test:approve','northstar.test:invoice')`, [t, e, role]);
                const manage = () => (0, staff_identity_js_1.scoped)(identity, realm, async (c) => (await c.query('SELECT platform.staff_can_manage($1,$2,$3,$4) AS ok', [t, e, p, subject])).rows[0].ok);
                const disable = () => (0, staff_identity_js_1.scoped)(identity, realm, (c) => c.query('SELECT platform.staff_disable_memberships($1,$2,$3,$4)', [t, e, subject, p]));
                await strict_1.default.rejects(disable(), /deactivation refused/, 'the owner must cover the member’s permissions');
                await pool.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
          VALUES($1,$2,gen_random_uuid(),$3,$4,$5)`, [t, e, p, role, other]);
                strict_1.default.equal(await manage(), false);
                await pool.query('UPDATE platform.current_policy_memberships SET legal_entity_id=$1 WHERE principal_id=$2 AND role_id=$3', [company, p, role]);
                strict_1.default.equal(await manage(), true);
                await (0, staff_identity_js_1.scoped)(identity, realm, async (c) => {
                    await c.query('SELECT platform.staff_can_manage($1,$2,$3,$4)', [
                        t,
                        e,
                        p,
                        subject,
                    ]);
                    const writer = await pool.connect();
                    try {
                        await writer.query('BEGIN');
                        await strict_1.default.rejects(writer.query('SELECT FROM platform.current_policy_epochs WHERE tenant_id=$1 AND environment_id=$2 FOR UPDATE NOWAIT', [t, e]), { code: '55P03' });
                    }
                    finally {
                        await writer.query('ROLLBACK');
                        writer.release();
                    }
                });
            });
            await suite.test('source allowances use the trusted ingress address or direct socket', async () => {
                const sources = [];
                class ObservedIdentity extends staff_identity_js_1.StaffIdentity {
                    async spend(category, source, limit) {
                        await super.spend(category, source, limit);
                        sources.push(source);
                    }
                }
                const issuer = new ObservedIdentity(identity, realm, (0, node_crypto_1.randomBytes)(32));
                const flow = (0, staff_protocol_js_1.secret)();
                for (const trusted of [[], ['127.0.0.1']]) {
                    const server = (0, node_http_1.createServer)((0, staff_identity_http_js_1.identityHandler)(issuer, trusted));
                    try {
                        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
                        const address = server.address();
                        strict_1.default.ok(address && typeof address === 'object');
                        for (const header of [
                            '192.0.2.1',
                            '192.0.2.2',
                            '192.0.2.1, 192.0.2.2',
                        ]) {
                            await new Promise((resolve, reject) => {
                                const req = (0, node_http_1.request)({
                                    host: '127.0.0.1',
                                    port: address.port,
                                    path: '/begin',
                                    method: 'POST',
                                    headers: {
                                        host: 'localhost',
                                        origin: realm.identityOrigin,
                                        'x-real-ip': header,
                                        'content-type': 'application/json',
                                        cookie: '__Host-identity-flow=' + flow,
                                        'x-erp-csrf': (0, staff_protocol_js_1.csrf)(flow),
                                    },
                                }, (res) => {
                                    res.resume();
                                    res.on('end', resolve);
                                });
                                req.on('error', reject);
                                req.end('{}');
                            });
                        }
                    }
                    finally {
                        await new Promise((resolve) => server.close(() => resolve()));
                    }
                }
                strict_1.default.deepEqual(sources, [
                    '127.0.0.1',
                    '127.0.0.1',
                    '127.0.0.1',
                    '192.0.2.1',
                    '192.0.2.2',
                ]);
            });
            await suite.test('identity login has column grants for credential state and account lifecycle', async () => {
                for (const [table, allowed] of [
                    ['staff_credentials', ['backed_up', 'revoked_at', 'sign_count']],
                    ['staff_accounts', ['decisions_after', 'status']],
                ]) {
                    const { rows } = await identity.query(`SELECT attname AS name FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped
             AND has_column_privilege(current_user,attrelid,attname,'UPDATE') ORDER BY attname`, ['platform.' + table]);
                    strict_1.default.deepEqual(rows.map((row) => row.name), allowed);
                }
            });
            await suite.test('duplicate enrollment logs an observable database error without credential or bind values', async () => {
                await pool.query("ALTER ROLE north_star_identity SET log_statement='all'");
                const logged = new pg_1.default.Pool({
                    ...connection,
                    user: 'north_star_identity',
                });
                const marker = 'synthetic-' + (0, node_crypto_1.randomUUID)();
                const key = (0, node_crypto_1.randomBytes)(32);
                const insert = () => (0, staff_identity_js_1.scoped)(logged, realm, (c) => c.query(`/* staff-enrollment-log-check */ INSERT INTO platform.staff_credentials(tenant_id,environment_id,principal_id,credential_id,public_key,method,sign_count,backed_up,backup_eligible,transports)
           VALUES($1,$2,$3,$4,$5,'webauthn',0,false,false,'{}')`, [t, e, p, marker, key]));
                try {
                    await insert();
                    await strict_1.default.rejects(insert(), { code: '23505' });
                    const { stdout, stderr } = await (0, node_util_1.promisify)(node_child_process_1.execFile)('docker', [
                        'logs',
                        containerName,
                    ]);
                    const logs = stdout + stderr;
                    strict_1.default.match(logs, /duplicate key value violates unique constraint "staff_credentials_pkey"/u);
                    strict_1.default.match(logs, /staff-enrollment-log-check/u);
                    strict_1.default.ok(!logs.includes(marker) && !logs.includes(key.toString('hex')), 'enrollment values appeared in database logs');
                }
                finally {
                    await logged.end();
                }
            });
            await suite.test('idle and absolute expiry survive clock rollback at another session entry', async () => {
                // Inject only the time source in this ephemeral database. Transactions, session
                // checks, rollbacks and clock sharing are the production implementations.
                await pool.query('CREATE TABLE public.staff_test_clock(instant timestamptz NOT NULL)');
                await pool.query("INSERT INTO public.staff_test_clock VALUES('2080-01-01 00:00Z')");
                const defs = await pool.query(`SELECT pg_get_functiondef(oid) AS definition FROM pg_proc WHERE pronamespace='platform'::regnamespace
           AND proname IN ('staff_session_principal','staff_observed_time')`);
                for (const { definition } of defs.rows)
                    await pool.query(definition.replaceAll('clock_timestamp()', '(SELECT instant FROM public.staff_test_clock)'));
                const checkEntry = (erp) => runtime.query('SELECT platform.staff_session_principal($1,$2,$3,false,false) AS principal', [t, e, (0, staff_protocol_js_1.digest)(erp)]);
                for (const [day, after, before, deadline] of [
                    ['01', '00:31', '00:29', '12:00'],
                    ['02', '00:21', '00:19', '00:20'],
                ]) {
                    const date = '2080-01-' + day;
                    const session = await addSession((0, node_crypto_1.randomBytes)(32));
                    await pool.query(`UPDATE platform.staff_sessions SET authenticated_at=$2,last_activity=$2,absolute_deadline=$3 WHERE identity_digest=$1`, [
                        (0, staff_protocol_js_1.digest)(session.id),
                        date + ' 00:00Z',
                        date + ' ' + deadline + 'Z',
                    ]);
                    await pool.query('UPDATE public.staff_test_clock SET instant=$1', [date + ' 00:01Z']);
                    strict_1.default.equal((await checkEntry(session.erp)).rows[0]?.principal, p);
                    await pool.query('UPDATE public.staff_test_clock SET instant=$1', [date + ' ' + after + 'Z']);
                    const expired = await runtime.connect();
                    try {
                        await expired.query('BEGIN');
                        strict_1.default.equal((await expired.query('SELECT platform.staff_session_principal($1,$2,$3,true,false) AS p', [t, e, (0, staff_protocol_js_1.digest)(session.erp)])).rows[0].p, null);
                    }
                    finally {
                        await expired.query('ROLLBACK');
                        expired.release();
                    }
                    await pool.query('UPDATE public.staff_test_clock SET instant=$1', [date + ' ' + before + 'Z']);
                    strict_1.default.equal((await checkEntry(session.erp)).rows[0]?.principal, null, 'a rollback revived an expired session');
                    await strict_1.default.rejects(service.account(session.id));
                }
            });
        }
        finally {
            await Promise.all([runtime.end(), identity.end()]);
        }
    });
});
