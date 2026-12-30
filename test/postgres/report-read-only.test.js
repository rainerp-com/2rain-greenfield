"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-187 (estimate 14 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const node_crypto_1 = require("node:crypto");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const report_read_snapshot_js_1 = require("../../packages/postgres-provider/src/report-read-snapshot.js");
const request_context_js_2 = require("../../packages/runtime/src/request-context.js");
const postgres_js_1 = require("../helpers/postgres.js");
// RB-3a I0: no report, export, card, schedule or AI read writes a ledger,
// stock or booking row. Every report fact read (`executeGrouped`) runs inside
// `withReportReadSnapshot`; a write sent through it fails at the database even
// where the role may write. The probe table stands in for any business row:
// the runtime role may insert into it, so only the transaction refuses.
const tenantId = 'e1000000-0000-4000-8000-000000000001';
const environmentId = 'e2000000-0000-4000-8000-000000000002';
const principalId = 'e3000000-0000-4000-8000-000000000003';
(0, node_test_1.default)('RB-3a I0: the report read is a read-only snapshot; a write inside it fails, the same write outside it commits', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('report-read-only', async ({ connection, pool }) => {
        const client = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)((0, node_path_1.resolve)('db/migrations')));
        }
        finally {
            client.release();
        }
        await pool.query(`INSERT INTO platform.tenants (id, slug) VALUES ($1, 'report-read-only')`, [tenantId]);
        await pool.query(`INSERT INTO platform.environments (tenant_id, id, slug) VALUES ($1, $2, 'production')`, [tenantId, environmentId]);
        await pool.query(`CREATE TABLE public.business_row_probe (note text NOT NULL);
       GRANT SELECT, INSERT ON public.business_row_probe TO north_star_runtime`);
        const runtime = new pg_1.default.Pool({
            ...connection,
            max: 2,
            user: 'north_star_runtime',
        });
        runtime.on('error', () => undefined);
        try {
            const context = await new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => ({
                tenantId,
                environmentId,
                principalId,
            })).enter({});
            const settings = await (0, report_read_snapshot_js_1.withReportReadSnapshot)(runtime, context, async (c) => (await c.query(`SELECT current_setting('transaction_read_only') AS read_only,
                      current_setting('transaction_isolation') AS isolation`)).rows[0]);
            strict_1.default.deepEqual(settings, {
                read_only: 'on',
                isolation: 'repeatable read',
            });
            let refused;
            try {
                await (0, report_read_snapshot_js_1.withReportReadSnapshot)(runtime, context, (c) => c.query(`INSERT INTO public.business_row_probe VALUES ('report')`));
            }
            catch (error) {
                refused = error.code;
            }
            strict_1.default.equal(refused, '25006', 'a write inside the report read was not refused by the database');
            // The same write in an ordinary transaction commits: the refusal is the
            // report read's, not a missing privilege.
            await (0, request_context_js_1.withTrustedRequestTransaction)(runtime, context, (c) => c.query(`INSERT INTO public.business_row_probe VALUES ('outside')`));
            const rows = await pool.query(`SELECT note FROM public.business_row_probe ORDER BY note`);
            strict_1.default.deepEqual(rows.rows.map((r) => r.note), ['outside']);
        }
        finally {
            await runtime.end();
        }
    });
});
// TRAIN-8 (RB-3a confirm note 9): a signed-in staff report read opens its
// snapshot writable (session verification records a clock observation) and is
// sealed READ ONLY before any application read; the seal is the staff line's
// protection, so it gets its own database-level test and control.
(0, node_test_1.default)('RB-3a I0 staff: a signed-in staff report read is sealed read-only; a write inside it fails', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('report-read-only-staff', async ({ connection, pool }) => {
        const client = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)((0, node_path_1.resolve)('db/migrations')));
        }
        finally {
            client.release();
        }
        await pool.query(`INSERT INTO platform.tenants (id, slug) VALUES ($1, 'report-read-only')`, [tenantId]);
        await pool.query(`INSERT INTO platform.environments (tenant_id, id, slug) VALUES ($1, $2, 'production')`, [tenantId, environmentId]);
        await pool.query(`CREATE TABLE public.business_row_probe (note text NOT NULL);
       GRANT SELECT, INSERT ON public.business_row_probe TO north_star_runtime`);
        const role = (0, node_crypto_1.randomUUID)();
        await pool.query("INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'staff-reader')", [tenantId, environmentId, role]);
        await pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)', [tenantId, environmentId, principalId, role]);
        await pool.query("INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status) VALUES($1,$2,$3,$4,'Reader','attended','active')", [tenantId, environmentId, principalId, (0, node_crypto_1.randomBytes)(32)]);
        const handle = (0, staff_protocol_js_1.secret)();
        await pool.query(`INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,application_digest,handoff_deadline,browser_binding)
        VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`, [
            tenantId,
            environmentId,
            principalId,
            (0, staff_protocol_js_1.digest)((0, staff_protocol_js_1.secret)()),
            (0, staff_protocol_js_1.digest)(handle),
            (0, node_crypto_1.randomBytes)(32),
        ]);
        const runtime = new pg_1.default.Pool({
            ...connection,
            max: 2,
            user: 'north_star_runtime',
        });
        runtime.on('error', () => undefined);
        try {
            const context = await (0, request_context_js_1.staffRequestEntry)(runtime, () => ({
                tenantId,
                environmentId,
                digest: (0, staff_protocol_js_1.digest)(handle),
                foreground: false,
            })).enter({});
            strict_1.default.equal(context.principalId, principalId);
            const settings = await (0, report_read_snapshot_js_1.withReportReadSnapshot)(runtime, context, async (c) => (await c.query(`SELECT current_setting('transaction_read_only') AS read_only,
                      current_setting('transaction_isolation') AS isolation`)).rows[0]);
            strict_1.default.deepEqual(settings, { read_only: 'on', isolation: 'repeatable read' }, 'a staff report read was not sealed read-only');
            let refused;
            try {
                await (0, report_read_snapshot_js_1.withReportReadSnapshot)(runtime, context, (c) => c.query(`INSERT INTO public.business_row_probe VALUES ('staff')`));
            }
            catch (error) {
                refused = error.code;
            }
            strict_1.default.equal(refused, '25006', 'a write inside a staff report read was not refused by the database');
        }
        finally {
            await runtime.end();
        }
    });
});
// Fix round (review finding 3): the claim is about the report paths, not the
// helper. Both report fact reads -- the grouped report (`executeGrouped`) and
// the aging report (`executeOpenItemDetail`) -- must make their read inside the
// argument of a `withReportReadSnapshot(` call, and the grouped readers must
// have no caller anywhere else. Read from source: no PostgreSQL needed.
const INTERPRETER = 'packages/postgres-provider/src/module-runtime-interpreter.ts';
function method(source, name) {
    const start = source.indexOf('\n  async ' + name + '(');
    strict_1.default.ok(start >= 0, 'no method ' + name);
    const end = source.indexOf('\n  }\n', start);
    return source.slice(start, end);
}
/** The text of every `withReportReadSnapshot(...)` argument list in `body`. */
function reportSnapshotSpans(body) {
    const spans = [];
    for (let at = body.indexOf('withReportReadSnapshot('); at >= 0; at = body.indexOf('withReportReadSnapshot(', at + 1)) {
        let depth = 0;
        let i = at + 'withReportReadSnapshot'.length;
        for (; i < body.length; i += 1) {
            if (body[i] === '(')
                depth += 1;
            else if (body[i] === ')' && --depth === 0)
                break;
        }
        spans.push(body.slice(at, i + 1));
    }
    return spans;
}
function sources(dir) {
    return (0, node_fs_1.readdirSync)(dir, { withFileTypes: true }).flatMap((e) => e.name === 'node_modules'
        ? []
        : e.isDirectory()
            ? sources((0, node_path_1.join)(dir, e.name))
            : e.name.endsWith('.ts')
                ? [(0, node_path_1.join)(dir, e.name)]
                : []);
}
(0, node_test_1.default)('RB-3a I0 reach: the grouped and the aging report read only inside the report snapshot', () => {
    const source = (0, node_fs_1.readFileSync)((0, node_path_1.resolve)(INTERPRETER), 'utf8');
    for (const [name, reads] of [
        [
            'executeGrouped',
            ['readGroupedSnapshot(', 'readGroupedSnapshotV2(', 'readFigureRecords('],
        ],
        ['executeOpenItemDetail', ['readOpenItemDetail(']],
    ]) {
        const spans = reportSnapshotSpans(method(source, name)).join('\n');
        for (const read of reads)
            strict_1.default.ok(spans.includes(read), name + ' reads ' + read + ' outside the READ ONLY report snapshot');
    }
    // The grouped readers have no caller but the interpreter. The open-item
    // reader's one other caller is the customer statement (a document, read in
    // its own read-only snapshot), not a report.
    const allowed = {
        'readGroupedSnapshot(': [
            INTERPRETER,
            'packages/postgres-provider/src/grouped-report.ts',
        ],
        'readGroupedSnapshotV2(': [
            INTERPRETER,
            'packages/postgres-provider/src/grouped-report-v2.ts',
        ],
        'readFigureRecords(': [
            INTERPRETER,
            'packages/postgres-provider/src/grouped-report-v2.ts',
        ],
        'readOpenItemDetail(': [
            INTERPRETER,
            'packages/postgres-provider/src/open-item-detail.ts',
            'packages/postgres-provider/src/customer-statements.ts',
        ],
    };
    const files = [...sources('packages'), ...sources('apps')];
    for (const [read, callers] of Object.entries(allowed))
        for (const file of files)
            if ((0, node_fs_1.readFileSync)(file, 'utf8').includes(read))
                strict_1.default.ok(callers.includes(file.replaceAll('\\', '/')), file + ' calls ' + read + ' outside the report snapshot');
});
