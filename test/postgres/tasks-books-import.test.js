"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-826 (estimate 90 s)
/**
 * TASKS-BOOKS, task 4 of the forty everyday tasks: the old customer list from
 * a file, by the older page for a file (`record-import-jobs.ts`), which a test
 * writes into the design. It saves all rows or none. An owner uses the page of
 * IMPORT-FILE-1, which saves the ten good rows and takes them back in one press
 * (`tasks-books`, task 4). Invented names only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const record_import_fixture_js_1 = require("../helpers/record-import-fixture.js");
const NAMES = [
    'Aldo Reyes',
    'Tamsin Howe',
    'Casey Lund',
    'Ruben Oak',
    'Brightwater Farm',
    'Elm Yard',
    '',
    'Maple Farm',
    'Corner Bakery',
    'North Marina',
    'Casey Lund',
    'Delmar Gates',
];
/** Row 7 has no name; row 11 is the same as row 3. */
const row = (name, at) => `C-${String(at === 10 ? 3 : at + 1)},${name}`;
const file = (rows) => Buffer.from(['Customer Code,Trading Name', ...rows, ''].join('\n')).toString('base64');
(0, node_test_1.default)('task 4: the customer list from a file', { timeout: 600_000 }, (t) => (0, postgres_js_1.withEphemeralPostgres)('tasks-books-import', async ({ connection: c, pool }) => {
    await pool.query("ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'");
    const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl,
        tenantSlug: 'tasks-books-import',
        port: 0,
        compiledApplication: (0, record_import_fixture_js_1.importApplication)(),
        documentDemoScanner: true,
    });
    try {
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database), databaseUrl, 'tasks-books-import');
        const service = app.runtime.recordImports;
        const nora = { headers: { cookie: 'northstar-demo-actor=manager' } };
        const submit = (form) => app.runtime.entry.run(nora, (view) => service.submit(view, (0, record_import_fixture_js_1.taskId)(record_import_fixture_js_1.customer), agent_world_js_1.COMPANY, form, app.runtime.operationMediation.issueInvocation(view, 'UI')));
        /** Sent, its columns matched, and read through before any yes. */
        const reviewed = async (rows) => {
            const { jobId } = await submit({
                importAction: 'upload',
                artifact: file(rows),
            });
            await submit({
                importAction: 'rehearse',
                jobId,
                revision: '1',
                'column-1': (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.customer, 'customer_code'),
                'column-2': (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.customer, 'trading_name'),
            });
            const state = await app.runtime.entry.run(nora, (view) => service.read(view, (0, record_import_fixture_js_1.taskId)(record_import_fixture_js_1.customer), agent_world_js_1.COMPANY, jobId));
            strict_1.default.ok(state.stage === 'review', JSON.stringify(state));
            return { state, jobId };
        };
        const customers = async () => (await world.list(`${agent_world_js_1.NS}:query.${record_import_fixture_js_1.customer}_list`)).length;
        const rows = NAMES.map(row);
        await t.test('the older page names rows 7 and 11, and saves all of a file or none', async () => {
            const { state } = await reviewed(rows);
            const refused = state.rows.filter((one) => one.outcome !== 'ok');
            strict_1.default.deepEqual(refused.map((one) => [one.row, one.column, one.code]), [
                [7, 2, 'MODULE_REQUIRED_FIELD_MISSING'],
                [11, 1, 'MODULE_UNIQUE_VIOLATION'],
            ]);
            strict_1.default.equal(state.terms, null, 'the other ten can be confirmed');
            strict_1.default.equal(await customers(), 0);
        });
        await t.test('the file without the two rows makes ten', async () => {
            const { state } = await reviewed(rows.filter((_, at) => at !== 6 && at !== 10));
            strict_1.default.ok(state.terms);
            await submit({
                importAction: 'confirm',
                ...Object.fromEntries(Object.entries(state.terms).map(([k, v]) => [k, String(v)])),
            });
            strict_1.default.equal(await customers(), 10);
            const { rows: booked } = await pool.query('SELECT FROM platform.ledger_entries');
            strict_1.default.equal(booked.length, 0);
        });
        await t.test('the older page has no undo: its ten are archived one by one', async () => {
            await strict_1.default.rejects(submit({ importAction: 'undo' }));
            strict_1.default.equal(await customers(), 10);
            for (const one of await world.list(`${agent_world_js_1.NS}:query.${record_import_fixture_js_1.customer}_list`)) {
                const done = await world.invoke(`${record_import_fixture_js_1.customer}_archive`, {
                    recordId: one.recordId,
                    expectedRevision: one.revision,
                });
                strict_1.default.equal(done.outcome, 'succeeded');
            }
            strict_1.default.equal(await customers(), 0);
        });
    }
    finally {
        await app.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
