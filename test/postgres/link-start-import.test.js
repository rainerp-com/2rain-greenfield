"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-231 (estimate 70 s)
/**
 * LINK-START-1 on PostgreSQL: an imported row is filled in like any new
 * record. An import names no links, so a blank cell takes the owner's set
 * amount, or stays empty and says why; what a cell holds is a person's.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const record_import_fixture_js_1 = require("../helpers/record-import-fixture.js");
const entity = (local) => `northstar.app:entity.${local}`;
const rate = { label: 'Rate', type: 'decimal', scale: 2 };
const start = (to, from, more = {}) => ({
    kind: 'declareStartingValue',
    entity: entity(record_import_fixture_js_1.customer),
    fieldId: (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.customer, to),
    from: `northstar.app:relation.${record_import_fixture_js_1.customer}_note ${(0, record_import_fixture_js_1.field)(record_import_fixture_js_1.shared, from)}`,
    ...more,
});
(0, node_test_1.default)('blank cells of an import are filled in, and what a cell holds stays', () => (0, postgres_js_1.withEphemeralPostgres)('link-start-import', async ({ connection: c, pool }) => {
    await pool.query("ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'");
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        tenantSlug: 'link-start-import',
        port: 0,
        compiledApplication: (0, record_import_fixture_js_1.importApplication)({
            columns: ['rate', 'remark'],
            also: [
                { kind: 'addField', entity: entity(record_import_fixture_js_1.shared), field: rate },
                { kind: 'addField', entity: entity(record_import_fixture_js_1.customer), field: rate },
                {
                    kind: 'addField',
                    entity: entity(record_import_fixture_js_1.customer),
                    field: { label: 'Remark', type: 'text' },
                },
                {
                    kind: 'addLink',
                    entity: entity(record_import_fixture_js_1.customer),
                    target: entity(record_import_fixture_js_1.shared),
                    label: 'Note',
                    required: false,
                },
                start('rate', 'rate', { otherwiseAmount: '95.00' }),
                start('remark', 'description'),
            ],
        }),
        documentDemoScanner: true,
    });
    try {
        const as = (body) => app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, body);
        const imports = app.runtime.recordImports;
        const submit = (form) => as((view) => imports.submit(view, (0, record_import_fixture_js_1.taskId)(record_import_fixture_js_1.customer), agent_world_js_1.COMPANY, form, app.runtime.operationMediation.issueInvocation(view, 'UI')));
        const read = (jobId) => as((view) => imports.read(view, (0, record_import_fixture_js_1.taskId)(record_import_fixture_js_1.customer), agent_world_js_1.COMPANY, jobId));
        const job = await submit({
            importAction: 'upload',
            artifact: Buffer.from('Customer Code,Trading Name,Rate,Remark\r\nI-1,Blank,,\r\nI-2,Given,80,Mine\r\n').toString('base64'),
        });
        await submit({
            importAction: 'rehearse',
            ...job,
            revision: '1',
            ...Object.fromEntries(['customer_code', 'trading_name', 'rate', 'remark'].map((key, at) => [`column-${String(at + 1)}`, (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.customer, key)])),
        });
        const review = await read(job.jobId);
        strict_1.default.ok(review.stage === 'review' && review.terms, JSON.stringify(review));
        await submit({
            importAction: 'confirm',
            ...Object.fromEntries(Object.entries(review.terms).map(([key, value]) => [
                key,
                String(value),
            ])),
        });
        const saved = await (0, agent_world_js_1.worldOver)(app.runtime, String(c.database)).list(`northstar.app:query.${record_import_fixture_js_1.customer}_list`);
        strict_1.default.deepEqual(saved
            .map(({ values }) => [
            values[(0, record_import_fixture_js_1.field)(record_import_fixture_js_1.customer, 'customer_code')],
            Number(values[(0, record_import_fixture_js_1.field)(record_import_fixture_js_1.customer, 'rate')]),
            values[(0, record_import_fixture_js_1.field)(record_import_fixture_js_1.customer, 'rate_comes_from')],
            values[(0, record_import_fixture_js_1.field)(record_import_fixture_js_1.customer, 'remark')] ?? null,
            values[(0, record_import_fixture_js_1.field)(record_import_fixture_js_1.customer, 'remark_comes_from')],
        ])
            .sort(), [
            ['I-1', 95, 'Set amount', null, 'Nothing in “Description of Note”'],
            ['I-2', 80, 'Typed over: Set amount', 'Mine', 'Chosen by a person'],
        ]);
    }
    finally {
        await app.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
