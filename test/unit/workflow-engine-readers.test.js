"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BATCH-284: the process that runs a company's workflows loads its own readers.
 * Whatever a workflow may be offered to read has its reader there, and is read
 * on the snapshot of the block, or, for a company's own query, before it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const engine_source_reads_js_1 = require("../../packages/postgres-provider/src/engine-source-reads.js");
const workflow_engine_reads_js_1 = require("../../packages/postgres-provider/src/workflow-engine-reads.js");
const workflow_read_then_js_1 = require("../../packages/postgres-provider/src/workflow-read-then.js");
const company_query_fixture_js_1 = require("../helpers/company-query-fixture.js");
const workflow_flow_world_js_1 = require("../helpers/workflow-flow-world.js");
(0, node_test_1.default)('every source and figure a workflow may read has its reader in the process that runs it', () => {
    const read = new Set();
    for (const design of [
        (0, company_query_fixture_js_1.trades)(...(0, company_query_fixture_js_1.QUERIES)()).authored,
        (0, workflow_flow_world_js_1.flowRelease)().authored,
    ]) {
        const catalogue = (0, index_js_1.engineCatalogue)(design);
        const { sources, figures } = (0, workflow_engine_reads_js_1.catalogueReads)(catalogue);
        for (const { sourceId, provider, judged, speaksOf } of sources.values()) {
            const { source, prepare } = (0, engine_source_reads_js_1.engineSourceReader)(provider);
            strict_1.default.ok(source ?? prepare, sourceId);
            strict_1.default.deepEqual([judged, speaksOf], [undefined, 'now'], sourceId);
            read.add(sourceId);
        }
        for (const { figureId, provider } of figures.values()) {
            strict_1.default.ok((0, engine_source_reads_js_1.engineSourceReader)(provider).figure, figureId);
            read.add(figureId);
        }
        // What is worked out for a person or a page is not offered at all.
        strict_1.default.ok(catalogue.sources.size > sources.size);
    }
    for (const known of [
        (0, index_js_1.companyQuerySourceId)('cold-kilns'),
        'northstar.steps:source.due',
        'northstar.stock:source.free_now',
    ])
        strict_1.default.ok(read.has(known), `${known} is not offered: ${[...read].join()}`);
});
(0, node_test_1.default)('what the assistant is not offered to read is said by name, and what is asked for by name is offered', () => {
    const { sources, figures } = (0, workflow_engine_reads_js_1.catalogueReads)((0, index_js_1.engineCatalogue)((0, company_query_fixture_js_1.trades)(...(0, company_query_fixture_js_1.QUERIES)()).authored));
    const own = (0, index_js_1.companyQuerySourceId)('cold-kilns');
    const [one] = [...sources.values()].filter(({ sourceId }) => !sourceId.startsWith('company.query:'));
    const many = new Map([
        ...Array.from({ length: 40 }, (_, at) => [
            `northstar.many:source.${String(at)}`,
            {
                ...one,
                sourceId: `northstar.many:source.${String(at)}`,
                label: `Many ${String(at)}!`,
            },
        ]),
        [own, sources.get(own)],
    ]);
    const asked = (0, workflow_engine_reads_js_1.offeredReads)({ sources: many, figures }, 'Tell me of many 39!');
    strict_1.default.deepEqual(asked.offered.slice(0, 2), [
        'northstar.many:source.39',
        own,
    ]);
    strict_1.default.equal(asked.offered.length, 32);
    strict_1.default.equal(asked.left.length, 41 + figures.size - 32);
    strict_1.default.match((0, workflow_engine_reads_js_1.unreadWords)(asked.left), /Not looked at: “Many 30!”.*“Many 38!”\. To use one of them/u);
    strict_1.default.match((0, workflow_engine_reads_js_1.unreadWords)(Array.from({ length: 23 }, (_, at) => String(at))), /“19” and 3 more\. To use/u);
    strict_1.default.deepEqual((0, workflow_engine_reads_js_1.offeredReads)({ sources, figures }, '').left, []);
});
/** What the database says of the login the application has. */
const RUNTIME_LOGIN = {
    role: 'north_star_runtime',
    session_role: 'north_star_runtime',
    bypass_rls: false,
    can_login: true,
    create_database: false,
    create_role: false,
    inherits_privileges: false,
    replication: false,
    superuser: false,
};
(0, node_test_1.default)('a read of an older run whose own query is gone since is told to nobody, though its type and its fields are there', async () => {
    const live = (0, workflow_flow_world_js_1.flowRelease)();
    const view = await (0, workflow_flow_world_js_1.flowView)(live.compiled);
    const [there, gone] = [(0, workflow_flow_world_js_1.query)('outing_get'), (0, workflow_flow_world_js_1.query)('outing_booking_detail')];
    const design = live.authored;
    const itself = design.queries.find(({ queryId }) => queryId === there);
    /** The release of the run had one more query, and a workflow that read both. */
    const then = {
        ...design,
        queries: [...design.queries, { ...itself, queryId: gone }],
        workflows: [{ grants: { operations: [], queries: [there, gone] } }],
    };
    const designs = new Map([
        ['then', then],
        [view.release.releaseId, design],
    ]);
    const client = {
        query: (text, values) => Promise.resolve({
            rows: /desired_state/u.test(text)
                ? [...(designs.has(values[2]) ? [values[2]] : [])].map((id) => ({
                    design: Buffer.from(JSON.stringify(designs.get(id))),
                }))
                : [RUNTIME_LOGIN],
        }),
        release: () => undefined,
        on: () => undefined,
        off: () => undefined,
    };
    const asked = [];
    const mayReadThen = (0, workflow_read_then_js_1.workflowReadsThen)({ connect: () => Promise.resolve(client) }, () => {
        asked.push('person');
        return Promise.resolve({ gateway: {}, policy: {} });
    });
    const company = '00000000-0000-4000-8000-000000000001';
    strict_1.default.ok(JSON.stringify(itself).includes((0, workflow_flow_world_js_1.field)('outing_hours_used')));
    strict_1.default.ok(JSON.stringify(itself).includes((0, workflow_flow_world_js_1.entity)('outing')));
    strict_1.default.equal(await mayReadThen(view, there, company, 'then'), true);
    strict_1.default.equal(asked.length, 1);
    strict_1.default.equal(await mayReadThen(view, gone, company, 'then'), false);
    // Nor of a release whose design is not there, or a read it never had.
    strict_1.default.equal(await mayReadThen(view, there, company, 'lost'), false);
    strict_1.default.equal(await mayReadThen(view, there, company, null), false);
    strict_1.default.equal(await mayReadThen(view, (0, workflow_flow_world_js_1.query)('levy_get'), company, 'then'), false);
});
