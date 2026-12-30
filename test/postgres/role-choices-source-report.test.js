"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-646 (estimate 90 s)
/**
 * BATCH-283, point 68: a role that opens customers and items by a tick alone
 * is shown their names, and not what the company added to them: an address, a
 * price, a link. A report over the records of those very lists keeps the same
 * back, on the page and in its file, also by way of a job. Whoever has the full
 * right to the lists sees all of it. Every name and value is invented.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const declared_report_js_1 = require("../../packages/canonical-model/src/declared-report.js");
const record_sources_js_1 = require("../../packages/canonical-model/src/record-sources.js");
const source_report_js_1 = require("../../packages/canonical-model/src/source-report.js");
const change_history_fixture_js_1 = require("../helpers/change-history-fixture.js");
const change_history_world_js_1 = require("../helpers/change-history-world.js");
const role_papers_js_1 = require("../helpers/role-papers.js");
const source_report_designs_js_1 = require("../helpers/source-report-designs.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
const of = (kind) => (local) => `${change_history_fixture_js_1.NS}:${kind}.${local}`;
const [entity, field, relation, list] = [
    of('entity'),
    of('field'),
    of('relation'),
    (type) => `${change_history_fixture_js_1.NS}:surface.${type}_list`,
];
const GROUP = relation('custom_party_price_group');
const GROUP_NAME = field('custom_price_group_name');
const DESIGN = [
    {
        kind: 'addRecordType',
        label: 'Price group',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
        kind: 'addField',
        entity: entity('party'),
        field: { label: 'Email address', type: 'text' },
    },
    {
        kind: 'addLink',
        entity: entity('party'),
        label: 'Price group',
        target: entity('custom_price_group'),
        required: false,
    },
    {
        kind: 'addField',
        entity: entity('item'),
        field: { label: 'Really costs', type: 'text' },
    },
    {
        kind: 'addRecordType',
        label: 'Job',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
        kind: 'addLink',
        entity: entity('custom_job'),
        label: 'Customer',
        target: entity('party'),
        required: false,
    },
];
const JOBS = list('custom_job');
/** A report beside Jobs, over the records of `reads`: one row for each. */
const report = (label, reads, columns) => (0, source_report_designs_js_1.sourceReportPatch)((0, change_history_fixture_js_1.authoredWith)(DESIGN), JOBS, { reads: (0, record_sources_js_1.recordSourceId)(list(reads)) }, {
    label,
    'figure0.column': source_report_js_1.ROWS_COLUMN,
    ...Object.fromEntries(columns.map((id, i) => [`by${String(i)}.column`, id])),
});
const CUSTOMERS = report('Customers by email', 'party', [
    field('party_name'),
    field('custom_party_email_address'),
    (0, record_sources_js_1.linkedColumnId)([GROUP], GROUP_NAME),
]);
const JOB_GROUPS = report('Jobs by price group', 'custom_job', [
    field('custom_job_name'),
    (0, record_sources_js_1.linkedColumnId)([relation('custom_job_customer')], field('party_name')),
    (0, record_sources_js_1.linkedColumnId)([relation('custom_job_customer'), GROUP], GROUP_NAME),
]);
const ITEMS = report('What items really cost', 'item', [
    field('item_name'),
    field('custom_item_really_costs'),
]);
const NOT_SHOWN = 'Not shown to you';
const KEPT = /office@harbour\.example|Special 30|412\.00/u;
(0, node_test_1.default)('a report over customers or items tells a role no more than its tick does', { timeout: 600_000 }, async (t) => (0, change_history_world_js_1.withHistoryWorld)(async ({ f, add }) => {
    const { tenantId, environmentId } = f.app.runtime.identity;
    const made = async (type, values, relations = {}) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const done = await f.invoke(`${type}_create`, { recordId, values, relations }, (0, node_crypto_1.randomUUID)(), 'manager');
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return recordId;
    };
    const special = await made('custom_price_group', {
        [GROUP_NAME]: 'Special 30 %',
    });
    const marina = await made('party', {
        [field('party_name')]: 'Harbour Marina',
        [field('party_number')]: 'HM-1',
        [field('party_contact_summary')]: 'In person',
        [field('custom_party_email_address')]: 'office@harbour.example',
    }, { [GROUP]: special });
    await add('custom_job', { name: 'New jetty' }, { customer: marina });
    const chain = 'Mooring chain';
    await made('item', {
        [field('item_sku')]: 'MC-1',
        [field('item_name')]: chain,
        [field('item_base_unit')]: 'EA',
        [field('custom_item_really_costs')]: '412.00',
    });
    const papers = await (0, role_papers_js_1.rolePapers)({
        pool: f.pool,
        runtime: f.app.runtime,
        world: undefined,
    });
    /** One role, in this company or in all of them (whose lists customers and
     * items are); it may take reports along as files. */
    const hold = async (reads, choices, at = f.scope) => {
        const role = await papers.hold(['custom_job', 'legal_entity', ...reads], choices, { at });
        // Price groups it reads in all companies: only the link is in question.
        await papers.hold(['custom_price_group'], [], {
            at: null,
            alone: false,
        });
        await f.pool.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
             VALUES ($1, $2, $3, $4, 'northstar.runtime:resource.report_export')`, [tenantId, environmentId, role, declared_report_js_1.REPORT_EXPORT_PERMISSION]);
    };
    const open = async (one, asked = {}) => {
        const answer = await fetch((0, source_report_designs_js_1.sourceReportUrl)(f.app.baseUrl, one, JOBS, f.scope, asked), { headers: { cookie: 'northstar-demo-actor=buyer' } });
        return { status: answer.status, html: await answer.text() };
    };
    /** The rows of the page, and the file that belongs to it. */
    const told = async (one) => {
        const page = await open(one);
        strict_1.default.equal(page.status, 200, (0, visible_text_js_1.visibleText)(page.html).slice(0, 500));
        const result = /[?&;]result=([0-9a-f]+)/u.exec(page.html)?.[1];
        const file = result
            ? await open(one, { export: 'csv', result })
            : undefined;
        return {
            rows: (0, source_report_designs_js_1.reportRows)(page.html).filter(([name]) => name !== 'Total'),
            all: page.html + (file?.html ?? ''),
            file: file?.status === 200 ? file.html : null,
        };
    };
    const rowOf = (rows, name) => rows.find((row) => row[0] === name)?.slice(1, -1);
    const ticks = ['customers', 'items', 'reportFigures'];
    await t.test('by the tick alone: names, and not what was added', async () => {
        await hold([], ticks);
        const customers = await told(CUSTOMERS);
        strict_1.default.doesNotMatch(customers.all, KEPT, 'a report told what the tick keeps back');
        strict_1.default.deepEqual(rowOf(customers.rows, 'Harbour Marina'), [
            NOT_SHOWN,
            NOT_SHOWN,
        ]);
        const jobs = await told(JOB_GROUPS);
        strict_1.default.doesNotMatch(jobs.all, KEPT, 'a job told where the link leads');
        strict_1.default.deepEqual(rowOf(jobs.rows, 'New jetty'), [
            'Harbour Marina',
            NOT_SHOWN,
        ]);
        const goods = await told(ITEMS);
        strict_1.default.doesNotMatch(goods.all, KEPT, 'a report told a price of an item');
        strict_1.default.deepEqual(rowOf(goods.rows, chain), [NOT_SHOWN]);
    });
    await t.test('with the full right: all of it, also as a file', async () => {
        await hold(['party', 'item'], ['reportFigures'], null);
        const customers = await told(CUSTOMERS);
        strict_1.default.deepEqual(rowOf(customers.rows, 'Harbour Marina'), [
            'office@harbour.example',
            'Special 30 %',
        ]);
        strict_1.default.match(customers.file ?? '', /office@harbour\.example/u);
        strict_1.default.deepEqual(rowOf((await told(JOB_GROUPS)).rows, 'New jetty'), ['Harbour Marina', 'Special 30 %']);
        strict_1.default.deepEqual(rowOf((await told(ITEMS)).rows, chain), [
            '412.00',
        ]);
    });
}, (0, change_history_fixture_js_1.historyRelease)([...DESIGN, CUSTOMERS, JOB_GROUPS, ITEMS])));
