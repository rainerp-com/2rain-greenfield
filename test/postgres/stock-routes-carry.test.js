"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-175 (estimate 29 s)
/**
 * STOCK-BOOKS-CARRY-2: what the go-live switch does to the stored rows that
 * say a stock action is enabled (`stock_routes_carry`).
 *
 * The plans are lowered from the priced receipt, take and return fixtures and
 * changed as a design would change them. The releases, companies and enabled
 * rows around them are stored directly; the switch itself is a normal pointer
 * update with every trigger on. The same behaviour through a real design, the
 * signed-in setup and a real posting is `stock-account-setup.test.ts`.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const postgres_js_1 = require("../helpers/postgres.js");
const stock_action_cases_js_1 = require("../helpers/stock-action-cases.js");
const definitions = (0, stock_action_cases_js_1.stockActionDefinitions)();
const RECEIVE = 'northstar.app:operation.custom_material_slip_post';
const TAKE = 'northstar.app:operation.custom_material_take_post';
const caseNamed = (name) => {
    const found = stock_action_cases_js_1.STOCK_ACTION_CASES.find((c) => c.name === name);
    strict_1.default.ok(found, name);
    return found.change;
};
/** The receipt application after the named changes, as a stored plan. */
const receiptPlan = (...names) => {
    const definition = structuredClone(definitions.receipt);
    for (const name of names)
        caseNamed(name)(definition);
    return (0, stock_action_cases_js_1.planOf)(definition);
};
async function database(label, run) {
    await (0, postgres_js_1.withEphemeralPostgres)(label, async ({ pool }) => {
        const client = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)('db/migrations'));
        }
        finally {
            client.release();
        }
        await run(await prepare(pool));
    });
}
async function prepare(pool) {
    /** Stores rows without the parents this file does not need. */
    const store = async (work) => {
        const db = await pool.connect();
        try {
            await db.query('BEGIN');
            await db.query('SET LOCAL session_replication_role=replica');
            await work(db);
            await db.query('COMMIT');
        }
        catch (error) {
            await db.query('ROLLBACK');
            throw error;
        }
        finally {
            db.release();
        }
    };
    const realm = async () => {
        const [t, e] = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()];
        await store(async (db) => {
            await db.query('INSERT INTO platform.active_release_pointers(tenant_id,environment_id,pointer_id) VALUES ($1,$2,$3)', [t, e, (0, node_crypto_1.randomUUID)()]);
        });
        /** A stored release holding `plan`. */
        const release = async (plan) => {
            const id = (0, node_crypto_1.randomUUID)();
            const bytes = Buffer.from(JSON.stringify(plan));
            const hash = (0, node_crypto_1.createHash)('sha256').update(bytes).digest('hex');
            await store(async (db) => {
                await db.query(`INSERT INTO platform.release_artifact_blobs SELECT $1,'projectionChunk','test','application/vnd.northstar.canonical+json',$2,$3
           WHERE NOT EXISTS (SELECT FROM platform.release_artifact_blobs WHERE content_hash=$1)`, [hash, bytes, bytes.length]);
                await db.query(`INSERT INTO platform.tenant_releases(tenant_id,environment_id,release_id,app_package_revision_id,compiler_version,
             compiler_semantic_profile_version,output_protocol_version,content_hash,compiler_attestation_digest,verification_evidence_id,created_by)
           VALUES ($1,$2,$3,gen_random_uuid(),'t','t','t',$4,$4,gen_random_uuid(),gen_random_uuid())`, [t, e, id, hash]);
                await db.query(`INSERT INTO platform.tenant_release_projection_links(tenant_id,environment_id,release_id,projection_instance_id,projection_family_id,projection_manifest_hash)
           VALUES ($1,$2,$3,'storage','northstar.compiler:projection-family.storage-target',$4)`, [t, e, id, hash]);
                await db.query(`INSERT INTO platform.tenant_release_chunk_links(tenant_id,environment_id,release_id,projection_instance_id,chunk_id,chunk_hash)
           VALUES ($1,$2,$3,'storage','0',$4)`, [t, e, id, hash]);
            });
            return id;
        };
        /** A company with its stock accounts chosen. */
        const company = async () => {
            const id = (0, node_crypto_1.randomUUID)();
            await store(async (db) => {
                for (const [table, columns] of [
                    [
                        'stock_accounting_companies',
                        'release_id,asset_account,clearing_account',
                    ],
                    ['stock_cost_of_sales_accounts', 'cost_account'],
                ])
                    await db.query(`INSERT INTO platform.${table}(tenant_id,environment_id,company_id,${columns})
             VALUES ($1,$2,$3,${columns
                        .split(',')
                        .map(() => 'gen_random_uuid()')
                        .join(',')})`, [t, e, id]);
            });
            return id;
        };
        const live = (id, db = pool) => db.query('UPDATE platform.active_release_pointers SET release_id=$3,fence=fence+1 WHERE (tenant_id,environment_id)=($1,$2)', [t, e, id]);
        /** What a person's setup calls once it has checked them (0193). */
        const enable = async (of, operation, during) => {
            const db = await pool.connect();
            try {
                await db.query('BEGIN');
                await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", [t, e]);
                await db.query('SELECT north_star_internal.stock_enable_document_books($1,$2)', [of, operation]);
                await during?.(db);
                await db.query('COMMIT');
            }
            catch (error) {
                await db.query('ROLLBACK');
                throw error;
            }
            finally {
                db.release();
            }
        };
        /** The enabled actions of one release, as company, action and parent. */
        const enabled = async (id) => (await pool.query(`SELECT company_id::text AS company,operation_id AS action,carried_from::text AS from
             FROM platform.stock_document_routes WHERE (tenant_id,environment_id,release_id)=($1,$2,$3)
            ORDER BY company_id,operation_id`, [t, e, id])).rows;
        return { t, e, release, company, live, enable, enabled };
    };
    return { pool, realm };
}
const inOrder = (rows) => rows.sort((a, b) => (a.company + a.action < b.company + b.action ? -1 : 1));
(0, node_test_1.default)('the database compares a stock action as the review does', { timeout: 300_000 }, async () => database('carry-meaning', async ({ pool }) => {
    const meanings = async (plans, operation) => (await pool.query(`SELECT m.was IS NOT NULL AS known,(m.was=m.next) IS TRUE AS same FROM (SELECT
               north_star_internal.stock_action_meaning($1::jsonb,$3) AS was,
               north_star_internal.stock_action_meaning($2::jsonb,$3) AS next) m`, [...plans.map((p) => JSON.stringify(p)), operation])).rows[0];
    const wrong = [];
    for (const c of stock_action_cases_js_1.STOCK_ACTION_CASES) {
        const to = structuredClone(definitions[c.app]);
        c.change(to);
        const answer = await meanings([(0, stock_action_cases_js_1.planOf)(definitions[c.app]), (0, stock_action_cases_js_1.planOf)(to)], c.operation);
        strict_1.default.ok(answer.known, c.name + ': no such stock action');
        if (answer.same !== c.stays)
            wrong.push(`${c.name} ${answer.same ? 'stays on' : 'asks again'}`);
    }
    strict_1.default.deepEqual(wrong, [], 'the database disagrees with the review: ' + wrong.join('; '));
}));
(0, node_test_1.default)('going live carries the enabled actions that mean the same, per company and tenant', { timeout: 300_000 }, async () => database('carry-switch', async ({ realm }) => {
    const a = await realm();
    const b = await realm();
    const first = await a.release(receiptPlan());
    await a.live(first);
    const [north, south] = [await a.company(), await a.company()];
    await a.enable(north, RECEIVE);
    await a.enable(south, RECEIVE);
    await a.enable(south, TAKE);
    const theirs = await b.release(receiptPlan());
    await b.live(theirs);
    await b.enable(await b.company(), TAKE);
    const unrelated = await a.release(receiptPlan('a note field on the same record', 'another record type'));
    await a.live(unrelated);
    strict_1.default.deepEqual(await a.enabled(unrelated), inOrder([
        { company: north, action: RECEIVE, from: first },
        { company: south, action: RECEIVE, from: first },
        { company: south, action: TAKE, from: first },
    ]), 'an unrelated design changed what is enabled');
    strict_1.default.equal((await b.enabled(unrelated)).length, 0);
    strict_1.default.equal((await b.enabled(theirs)).length, 1);
    // The receipt values stock from another field: only it asks again.
    const changed = await a.release(receiptPlan('another unit cost'));
    await a.live(changed);
    strict_1.default.deepEqual(
    // Company and action only: which parent is named is judged below, so
    // the control carry-any-release dies there and not here by chance.
    (await a.enabled(changed)).map(({ company, action }) => ({
        company,
        action,
    })), [{ company: south, action: TAKE }], 'a changed action stayed enabled, or an unchanged one did not');
    // The next design leaves the changed receipt alone. Its confirmation is
    // two releases old and was for another meaning: still off.
    const later = await a.release(receiptPlan('another unit cost', 'new labels'));
    await a.live(later);
    strict_1.default.deepEqual(await a.enabled(later), [{ company: south, action: TAKE, from: changed }], 'an older confirmation switched a changed action back on');
}));
(0, node_test_1.default)('an action removed and added back asks again, and going back a release restores what was confirmed there', { timeout: 300_000 }, async () => database('carry-back', async ({ realm }) => {
    const a = await realm();
    const with1 = await a.release(receiptPlan());
    await a.live(with1);
    const company = await a.company();
    await a.enable(company, RECEIVE);
    await a.enable(company, TAKE);
    const without = await a.release(receiptPlan('another stock action removed'));
    await a.live(without);
    const receive = (from) => [{ company, action: RECEIVE, from }];
    strict_1.default.deepEqual(await a.enabled(without), receive(with1));
    const with2 = await a.release(receiptPlan('new labels'));
    await a.live(with2);
    strict_1.default.deepEqual(await a.enabled(with2), receive(without), 'an action removed and added back enabled itself');
    // Back to the first release: both were confirmed for it.
    await a.live(with1);
    strict_1.default.deepEqual(await a.enabled(with1), inOrder([
        { company, action: RECEIVE, from: null },
        { company, action: TAKE, from: null },
    ]));
    // Forward again, now from a release where the take is enabled.
    const with3 = await a.release(receiptPlan('a note field on the same record'));
    await a.live(with3);
    strict_1.default.equal((await a.enabled(with3)).length, 2);
}));
(0, node_test_1.default)('a setup and a go-live at the same moment never lose or invent an enabled action', { timeout: 300_000 }, async () => database('carry-race', async ({ pool, realm }) => {
    const a = await realm();
    const first = await a.release(receiptPlan());
    const second = await a.release(receiptPlan('new labels'));
    await a.live(first);
    const company = await a.company();
    const waits = async (pid) => {
        const deadline = performance.now() + 30_000;
        for (;;) {
            const { rowCount } = await pool.query('SELECT 1 FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))', [pid]);
            if (rowCount)
                return;
            strict_1.default.ok(performance.now() < deadline, 'nobody waited');
            await new Promise((resolve) => setTimeout(resolve, 20));
        }
    };
    const pidOf = async (db) => (await db.query('SELECT pg_backend_pid() AS pid'))
        .rows[0].pid;
    // The setup is first: the switch waits for it and carries its row.
    let switching;
    await a.enable(company, RECEIVE, async (db) => {
        const pid = await pidOf(db);
        switching = a.live(second);
        await waits(pid);
    });
    await switching;
    strict_1.default.deepEqual(await a.enabled(second), [
        { company, action: RECEIVE, from: first },
    ]);
    // The switch is first: the setup waits and enables the new release.
    const third = await a.release(receiptPlan('a note field on the same record'));
    const db = await pool.connect();
    let setup;
    try {
        await db.query('BEGIN');
        await a.live(third, db);
        setup = a.enable(company, TAKE);
        await waits(await pidOf(db));
        await db.query('COMMIT');
    }
    finally {
        db.release();
    }
    await setup;
    strict_1.default.deepEqual(await a.enabled(third), inOrder([
        { company, action: RECEIVE, from: second },
        { company, action: TAKE, from: null },
    ]));
    strict_1.default.equal((await a.enabled(second)).length, 1);
}));
(0, node_test_1.default)('an enabled row cannot be written without its parent or changed', { timeout: 300_000 }, async () => database('carry-parent', async ({ pool, realm }) => {
    const a = await realm();
    const [first, second] = [
        await a.release(receiptPlan()),
        await a.release(receiptPlan('new labels')),
    ];
    await a.live(first);
    const company = await a.company();
    const row = (release, from) => pool.query('INSERT INTO platform.stock_document_routes VALUES ($1,$2,$3,$4,$5,$6)', [a.t, a.e, company, release, RECEIVE, from]);
    await strict_1.default.rejects(row(second, first), /stock_document_routes_parent/u);
    await strict_1.default.rejects(row(second, second), /stock_document_routes_carried/u);
    await a.enable(company, RECEIVE);
    await a.live(second);
    for (const change of ['UPDATE', 'DELETE'])
        await strict_1.default.rejects(pool.query(change === 'UPDATE'
            ? 'UPDATE platform.stock_document_routes SET carried_from=NULL'
            : 'DELETE FROM platform.stock_document_routes'));
    const roles = await pool.query(`SELECT f.proname FROM pg_proc f CROSS JOIN pg_roles r
          WHERE f.proname IN ('stock_action_meaning','stock_routes_carry') AND NOT r.rolsuper
            AND has_function_privilege(r.oid,f.oid,'EXECUTE') AND f.proowner<>r.oid`);
    strict_1.default.deepEqual(roles.rows, [], 'a role may call the carry itself');
}));
