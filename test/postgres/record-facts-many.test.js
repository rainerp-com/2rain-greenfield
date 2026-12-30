"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-401 (estimate 308 s)
/**
 * FACTS-1 (review N1, N2) on the configured company: how many records link to
 * the one that moves does not decide how long everybody waits. An open one is
 * found without holding anything, more than 500 are refused in words, archived
 * ones that are over are never held, and what
 * is left on an order's lines is asked once for all of them.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const record_facts_setup_js_1 = require("../helpers/record-facts-setup.js");
const open = () => (0, booking_edges_world_js_1.edgesWorld)('record-facts-many', (0, booking_edges_world_js_1.edgesRelease)([], undefined, undefined, (0, record_facts_setup_js_1.composeFacts)()));
let opened;
const shared = () => (opened ??= open());
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
const refusal = (run) => run.then(() => null, (error) => error.message);
const timed = async (run) => {
    const started = performance.now();
    const answer = await run();
    return { answer, ms: Math.round(performance.now() - started) };
};
/** FIXTURE: one stored record copied `many` times, without its writer. */
async function copies(admin, recordId, many) {
    const { rows } = await admin.query(`SELECT table_name AS name, string_agg('"' || column_name || '"', ', ') AS columns
       FROM information_schema.columns
      WHERE table_schema = 'north_star_module' AND is_generated = 'NEVER'
      GROUP BY table_name HAVING bool_or(column_name = 'record_id')`);
    for (const { name, columns } of rows) {
        const table = `north_star_module."${name}"`;
        const found = await admin.query(`SELECT 1 FROM ${table} WHERE record_id = $1`, [recordId]);
        if (!found.rowCount)
            continue;
        await admin.query('BEGIN');
        await admin.query('SET LOCAL session_replication_role = replica');
        const made = await admin.query(`INSERT INTO ${table} (${columns}) SELECT ${columns} FROM (
         SELECT (jsonb_populate_record(v, jsonb_build_object('record_id', gen_random_uuid()))).*
           FROM ${table} v, generate_series(1, $2::int) n WHERE v.record_id = $1) copy
       RETURNING record_id AS id`, [recordId, many]);
        await admin.query('COMMIT');
        await admin.query(`ANALYZE ${table}`);
        return { table, ids: made.rows.map((row) => row.id) };
    }
    throw new Error('the record is stored nowhere');
}
(0, node_test_1.default)('more than 500 linked records are refused in words; an open one among 50,000 is found without holding any', async (t) => {
    const w = await shared();
    const { job } = w.TYPES;
    const make = await w.setting('M1');
    const record = (await make.job('Job M1')).recordId;
    await w.move(job, record, 'open');
    const visit = async (name) => (await w.world.create(record_facts_setup_js_1.VISIT, { name }, { job: record })).recordId;
    const [done, late] = [await visit('Visit done'), await visit('Visit late')];
    await w.move(record_facts_setup_js_1.VISIT, done, 'finish');
    const close = () => refusal(w.move(job, record, 'close'));
    const admin = new pg_1.default.Client({ connectionString: w.world.databaseUrl });
    await admin.connect();
    try {
        const { table, ids } = await copies(admin, done, 49_998);
        const named = 'Close is not possible now. Visits Visit late is Planned. Every Visits record that links to Job M1 must be Finished or Cancelled. Nothing was changed.';
        const other = new pg_1.default.Client({ connectionString: w.world.databaseUrl });
        await other.connect();
        try {
            // Somebody works on one of the 50,000: nobody waits, nobody is told to.
            await other.query('BEGIN');
            await other.query(`UPDATE ${table} SET revision = revision WHERE record_id = $1`, [done]);
            const { answer, ms } = await timed(close);
            strict_1.default.equal(answer, named, 'an open visit was not found before the others were held');
            t.diagnostic(`one open among 50,000: ${String(ms)} ms`);
        }
        finally {
            await other.query('ROLLBACK');
            await other.end();
        }
        await w.move(record_facts_setup_js_1.VISIT, late, 'finish');
        const { answer, ms } = await timed(close);
        strict_1.default.equal(answer, 'Close is not possible now. 50000 Visits records link to Job M1, and one action can look at 500 at most. Archive those that are over. Nothing was changed.', 'more records than one action can look at were held for it');
        t.diagnostic(`50,000 finished: ${String(ms)} ms`);
        strict_1.default.equal(await w.without(`${record_facts_setup_js_1.VISIT}_read`, close), 'Close is not possible now. Job M1 waits for something you cannot see. Nothing was changed.', 'how many visits there are was told to a person who may not read them');
        // FIXTURE: the owner archives all but 500, as the sentence says. They are
        // over, so whoever has one of them in hand stops nobody.
        await admin.query('BEGIN');
        await admin.query('SET LOCAL session_replication_role = replica');
        await admin.query(`UPDATE ${table} SET archived_at = now() WHERE record_id = ANY($1::uuid[])`, [ids.slice(498)]);
        await admin.query('COMMIT');
        // Every row as it stands: a lock leaves its transaction in the row.
        await admin.query(`CREATE TEMP TABLE before AS SELECT record_id, xmax::text AS lock FROM ${table}`);
        const held = async () => (await admin.query(`SELECT count(*) FILTER (WHERE archived_at IS NULL)::int AS live,
                  count(*) FILTER (WHERE archived_at IS NOT NULL)::int AS archived
             FROM ${table} v JOIN before USING (record_id)
            WHERE v.xmax::text <> before.lock AND record_id <> $1`, [ids.at(-1)])).rows[0];
        const reader = new pg_1.default.Client({ connectionString: w.world.databaseUrl });
        await reader.connect();
        try {
            await reader.query('BEGIN');
            await reader.query(`SELECT 1 FROM ${table} WHERE record_id = $1 FOR UPDATE`, [ids.at(-1)]);
            const last = await timed(close);
            strict_1.default.equal(last.answer, null, 'an archived visit that is over was held for the job');
            const now = await held();
            strict_1.default.deepEqual(now, { live: 500, archived: 0 });
            t.diagnostic(`500 live and 49,500 archived: ${String(now.live + now.archived)} held, ${String(last.ms)} ms`);
        }
        finally {
            await reader.query('ROLLBACK');
            await reader.end();
        }
        strict_1.default.equal(await w.state(job, record), 'closed');
    }
    finally {
        await admin.end();
    }
});
(0, node_test_1.default)('an archived visit that is not over is held still, so that it is not brought back meanwhile', async () => {
    const w = await shared();
    const { job } = w.TYPES;
    const make = await w.setting('M3');
    const record = (await make.job('Job M3')).recordId;
    await w.move(job, record, 'open');
    const [done, open] = [
        await w.world.create(record_facts_setup_js_1.VISIT, { name: 'Visit M3-1' }, { job: record }),
        await w.world.create(record_facts_setup_js_1.VISIT, { name: 'Visit M3-2' }, { job: record }),
    ];
    await w.move(record_facts_setup_js_1.VISIT, done.recordId, 'finish');
    await w.world.invoke(`${record_facts_setup_js_1.VISIT}_archive`, {
        recordId: open.recordId,
        expectedRevision: open.revision,
    });
    const close = () => refusal(w.move(job, record, 'close'));
    const other = new pg_1.default.Client({ connectionString: w.world.databaseUrl });
    await other.connect();
    try {
        const { rows } = await other.query(`SELECT table_name AS name FROM information_schema.columns
        WHERE table_schema = 'north_star_module' AND column_name = 'record_id'`);
        await other.query('BEGIN');
        // Somebody is bringing it back; whichever table it is stored in.
        let found = 0;
        for (const { name } of rows)
            found +=
                (await other.query(`SELECT 1 FROM north_star_module."${name}" WHERE record_id = $1 FOR UPDATE`, [open.recordId])).rowCount ?? 0;
        strict_1.default.equal(found, 1);
        strict_1.default.match((await close()) ?? 'closed', /Something that belongs to Job M3 is being changed by somebody else at this moment\./u, 'the job closed while an unfinished visit was being brought back');
    }
    finally {
        await other.query('ROLLBACK');
        await other.end();
    }
    strict_1.default.equal(await close(), null);
});
(0, node_test_1.default)('what is left on 200 lines is asked once, and an earlier release still says who may be told', async (t) => {
    const w = await shared();
    const make = await w.setting('M2');
    const order = (await w.world.create(record_facts_setup_js_1.PURCHASE, { name: 'Order M2', currency: 'CAD' }, { location: make.place, supplier: make.customer })).recordId;
    const line = (await w.world.create(`${record_facts_setup_js_1.PURCHASE}_lines`, {
        line_number: '1',
        description: 'Goods',
        ordered: '5',
        unit: 'EA',
        unit_price: '1',
        amount: '5',
    }, { parent: order, product: make.item })).recordId;
    await w.move(record_facts_setup_js_1.PURCHASE, order, 'open');
    const close = () => refusal(w.move(record_facts_setup_js_1.PURCHASE, order, 'close'));
    const admin = new pg_1.default.Client({ connectionString: w.world.databaseUrl });
    await admin.connect();
    try {
        await copies(admin, line, 199);
        const left = /^Close is not possible now\. Order M2 is not counted in full by Goods receipts: line 1 has 5 EA left(?:, line 1 has 5 EA left){4}, and more\. Nothing was changed\.$/u;
        const plain = await timed(close);
        strict_1.default.match(String(plain.answer), left);
        t.diagnostic(`200 lines, 1 release: ${String(plain.ms)} ms`);
        // FIXTURE: the live release was activated 49 times before, under other
        // IDs: the same catalogs, each release with its own row and receipt.
        await admin.query('BEGIN');
        await admin.query('SET LOCAL session_replication_role = replica');
        await admin.query(`CREATE TEMP TABLE older AS SELECT gen_random_uuid() AS id FROM generate_series(1,49)`);
        for (const [table, column] of [
            ['tenant_release_projection_links', 'release_id'],
            ['tenant_release_chunk_links', 'release_id'],
            ['progress_chain_releases', 'release_id'],
        ])
            await admin.query(`INSERT INTO platform.${table} SELECT (jsonb_populate_record(v, jsonb_build_object('${column}', older.id))).*
           FROM platform.${table} v JOIN platform.active_release_pointers p USING (tenant_id, environment_id, release_id), older`);
        await admin.query(`INSERT INTO platform.release_activation_swap_receipts
       SELECT (jsonb_populate_record(NULL::platform.release_activation_swap_receipts, to_jsonb(v) || jsonb_build_object('activated_release_id', older.id, 'swap_receipt_id', gen_random_uuid(),
           'activation_attempt_id', gen_random_uuid(), 'approval_id', gen_random_uuid(), 'history_id', gen_random_uuid(),
           'outbox_id', gen_random_uuid(), 'fence', v.fence + 1000 + older.n))).*
         FROM (SELECT * FROM platform.release_activation_swap_receipts ORDER BY fence DESC LIMIT 1) v,
              (SELECT id, row_number() OVER () AS n FROM older) older`);
        await admin.query('COMMIT');
        const kept = await timed(close);
        strict_1.default.match(String(kept.answer), left);
        t.diagnostic(`200 lines, 50 releases: ${String(kept.ms)} ms`);
        // The older releases as before migration 0267: read from their catalogs.
        const older = async (counted) => {
            await admin.query('BEGIN');
            await admin.query('SET LOCAL session_replication_role = replica');
            const { rowCount } = await admin.query(`UPDATE platform.progress_chain_releases SET counted = ${counted}
          WHERE release_id IN (SELECT id FROM older)`);
            strict_1.default.equal(rowCount, 49);
            await admin.query('COMMIT');
        };
        await older('NULL');
        const parsed = await timed(close);
        strict_1.default.equal(parsed.answer, kept.answer);
        t.diagnostic(`the same, read from 49 catalogs: ${String(parsed.ms)} ms`);
        // An earlier release that asked for a read nobody here holds: the figure
        // is not known, whatever the release of today asks for.
        await older(`(SELECT jsonb_set(counted, '{reads}', (
          SELECT jsonb_object_agg(m.key, (SELECT jsonb_object_agg(t.key, '["northstar.app:permission.never_granted"]'::jsonb)
            FROM jsonb_each(m.value) t)) FROM jsonb_each(counted->'reads') m))
          FROM platform.progress_chain_releases c JOIN platform.active_release_pointers p USING (tenant_id, environment_id, release_id))`);
        strict_1.default.equal(await close(), 'Close is not possible now. Whether everything on Order M2 is counted could not be worked out. Nothing was changed.', 'a figure was told that an earlier release kept from this person');
    }
    finally {
        await admin.end();
    }
});
