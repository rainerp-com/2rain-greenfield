"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-182 (estimate 17 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_child_process_1 = require("node:child_process");
const node_test_1 = __importDefault(require("node:test"));
const node_util_1 = require("node:util");
const pg_1 = __importDefault(require("pg"));
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const postgres_js_1 = require("../helpers/postgres.js");
// TASKS-SURVIVE-2 (S2a): the stored confirmation grant (0213) at the
// database. Only the approval issuer writes a row; the runtime login reads
// one by its token digest with every binding; no role reads the table; the
// expiry is the database clock; the sweep is the workflow worker's and keeps
// rows until a day after expiry; a refused write leaves no typed value in
// the PostgreSQL log.
const ISSUE = 'SELECT platform.confirmation_grant_issue($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) AS expiry';
const READ = 'SELECT * FROM platform.confirmation_grant_read($1,$2,$3,$4,$5)';
(0, node_test_1.default)('TASKS-SURVIVE-2 S2a: confirmation grant rows are issued by the approval issuer only, read by token and binding, expire by the database clock and are swept a day later', { timeout: 600_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('confirmation-grants', async ({ connection, pool, containerName }) => {
        const admin = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(admin, await (0, migrations_js_1.loadMigrations)('db/migrations'));
        }
        finally {
            admin.release();
        }
        const tenant = (0, node_crypto_1.randomUUID)(), environment = (0, node_crypto_1.randomUUID)(), other = (0, node_crypto_1.randomUUID)(), person = (0, node_crypto_1.randomUUID)(), someoneElse = (0, node_crypto_1.randomUUID)(), release = (0, node_crypto_1.randomUUID)();
        for (const [t0, e0] of [
            [tenant, environment],
            [other, (0, node_crypto_1.randomUUID)()],
        ]) {
            await pool.query('INSERT INTO platform.tenants(id,slug) VALUES ($1,$2)', [t0, `grants-${t0}`]);
            await pool.query("INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'grants')", [t0, e0]);
        }
        const login = (user) => new pg_1.default.Pool({ ...connection, user, max: 2 });
        const runtime = login('north_star_runtime');
        const issuer = login('north_star_approval_issuer');
        const worker = login('north_star_workflow_worker');
        const marker = `typed-value-${(0, node_crypto_1.randomUUID)()}`;
        const token = () => (0, node_crypto_1.createHash)('sha256').update((0, node_crypto_1.randomBytes)(32)).digest();
        const params = (digest, overrides = {}) => [
            digest,
            tenant,
            environment,
            overrides.principal ?? person,
            overrides.session ?? null,
            release,
            'a'.repeat(64),
            7,
            'northstar.app:operation.party_archive',
            (0, node_crypto_1.randomUUID)(),
            1,
            'b'.repeat(64),
            JSON.stringify(overrides.reviewed ?? { recordId: 'r', note: marker }),
            (0, node_crypto_1.randomUUID)(),
        ];
        const read = (digest, who = person, t0 = tenant, e0 = environment, session = null) => runtime.query(READ, [digest, t0, e0, who, session]);
        try {
            await t.test('the runtime login cannot issue a grant; the approval issuer can', async () => {
                const digest = token();
                await strict_1.default.rejects(runtime.query(ISSUE, params(digest)), {
                    code: '42501',
                });
                const issued = await issuer.query(ISSUE, params(digest));
                const expiry = new Date(issued.rows[0].expiry).getTime();
                const now = Date.now();
                strict_1.default.ok(expiry > now + 58 * 60_000 && expiry < now + 62 * 60_000, 'a grant expires 60 minutes after it is issued');
                // No role reads or writes the table directly.
                for (const pool0 of [runtime, issuer, worker])
                    await strict_1.default.rejects(pool0.query('SELECT count(*) FROM platform.confirmation_grants'), { code: '42501' });
                await strict_1.default.rejects(issuer.query(READ, [digest, tenant, environment, person, null]), {
                    code: '42501',
                });
                await strict_1.default.rejects(worker.query(ISSUE, params(token())), {
                    code: '42501',
                });
            });
            await t.test('a read returns the row only to its tenant, environment and person', async () => {
                const digest = token();
                await issuer.query(ISSUE, params(digest));
                const own = await read(digest);
                strict_1.default.equal(own.rowCount, 1);
                strict_1.default.equal(own.rows[0].reviewed_input.note, marker);
                strict_1.default.equal(own.rows[0].fence, '7');
                strict_1.default.equal((await read(digest, someoneElse)).rowCount, 0, 'another person read the grant');
                strict_1.default.equal((await read(digest, person, other)).rowCount, 0, 'another tenant read the grant');
                strict_1.default.equal((await read(digest, person, tenant, (0, node_crypto_1.randomUUID)())).rowCount, 0, 'another environment read the grant');
                strict_1.default.equal((await read(token())).rowCount, 0, 'an unknown token read a grant');
            });
            await t.test('a grant bound to a staff session is read only with that live session', async () => {
                const session = (0, node_crypto_1.randomBytes)(32);
                // Not a live session: the issuer refuses to write it.
                await strict_1.default.rejects(issuer.query(ISSUE, params(token(), { session })), {
                    message: 'confirmation.sessionExpired',
                });
                // A row written with a session (as the issuer would for a live one)
                // is not read without it, nor with it once the session is gone.
                const digest = token();
                await pool.query(`INSERT INTO platform.confirmation_grants(token_digest,tenant_id,environment_id,principal_id,session_digest,
                 release_id,release_content_hash,fence,operation_id,target_record_id,expected_revision,input_digest,expires_at)
               VALUES ($1,$2,$3,$4,$5,$6,repeat('a',64),7,'op','r',1,repeat('b',64),clock_timestamp()+interval '1 hour')`, [digest, tenant, environment, person, session, release]);
                strict_1.default.equal((await read(digest)).rowCount, 0, 'a session-bound grant was read without its session');
                strict_1.default.equal((await read(digest, person, tenant, environment, session))
                    .rowCount, 0, 'a grant was read with a session that is not live');
            });
            await t.test('an expired grant is not read; the sweep belongs to the worker and waits a day after expiry', async () => {
                const expired = token(), old = token(), live = token();
                for (const digest of [expired, old, live])
                    await issuer.query(ISSUE, params(digest));
                await pool.query('ALTER TABLE platform.confirmation_grants DISABLE ROW LEVEL SECURITY');
                await pool.query(`UPDATE platform.confirmation_grants SET expires_at = clock_timestamp() - interval '1 minute' WHERE token_digest=$1;
               `.trim(), [expired]);
                await pool.query("UPDATE platform.confirmation_grants SET expires_at = clock_timestamp() - interval '25 hours' WHERE token_digest=$1", [old]);
                await pool.query('ALTER TABLE platform.confirmation_grants ENABLE ROW LEVEL SECURITY');
                strict_1.default.equal((await read(expired)).rowCount, 0, 'an expired grant was read');
                strict_1.default.equal((await read(live)).rowCount, 1);
                await strict_1.default.rejects(runtime.query('SELECT platform.confirmation_grant_sweep(10)'), {
                    code: '42501',
                });
                await strict_1.default.rejects(issuer.query('SELECT platform.confirmation_grant_sweep(10)'), {
                    code: '42501',
                });
                const swept = await worker.query('SELECT platform.confirmation_grant_sweep(10) AS n');
                strict_1.default.equal(swept.rows[0].n, 1);
                const left = await pool.query('SELECT token_digest FROM platform.confirmation_grants WHERE token_digest = ANY($1)', [[expired, old, live]]);
                strict_1.default.deepEqual(left.rows
                    .map((row) => row.token_digest.toString('hex'))
                    .sort(), [expired, live].map((d) => d.toString('hex')).sort(), 'the sweep removes only a row a day past its expiry');
            });
            await t.test('an oversized or refused write leaves no typed value in the server log or the error', async () => {
                await pool.query("ALTER SYSTEM SET log_statement = 'all'");
                await pool.query('SELECT pg_reload_conf()');
                try {
                    const huge = {
                        recordId: 'r',
                        note: marker,
                        pad: 'x'.repeat(70_000),
                    };
                    const tooLarge = await issuer
                        .query(ISSUE, params(token(), { reviewed: huge }))
                        .then(() => undefined, (error) => error);
                    strict_1.default.equal(tooLarge?.message, 'confirmation.grantTooLarge');
                    const refused = await issuer
                        .query(ISSUE, params(token(), { session: (0, node_crypto_1.randomBytes)(32) }))
                        .then(() => undefined, (error) => error);
                    strict_1.default.equal(refused?.message, 'confirmation.sessionExpired');
                    const success = token();
                    await issuer.query(ISSUE, params(success));
                    await read(success);
                    for (const error of [tooLarge, refused])
                        strict_1.default.ok(!JSON.stringify(error, Object.getOwnPropertyNames(error)).includes(marker));
                    const { stdout, stderr } = await (0, node_util_1.promisify)(node_child_process_1.execFile)('docker', [
                        'logs',
                        containerName,
                    ]);
                    const logs = stdout + stderr;
                    strict_1.default.match(logs, /confirmation\.grantTooLarge/u);
                    strict_1.default.match(logs, /confirmation_grant_issue/u);
                    strict_1.default.ok(!logs.includes(marker), 'a typed value appeared in the database log');
                }
                finally {
                    await pool.query('ALTER SYSTEM RESET log_statement');
                    await pool.query('SELECT pg_reload_conf()');
                }
            });
        }
        finally {
            await Promise.all([runtime.end(), issuer.end(), worker.end()]);
        }
    });
});
