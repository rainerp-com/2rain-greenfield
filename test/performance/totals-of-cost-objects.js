"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BATCH-260, TOTALS-SHOWN-1: what one page of a list costs that shows a total
 * of 25 records which also collect cost. Each row is one read of the record,
 * and that read answers its stock facts, its profit and loss and its labour
 * cost too, which a list does not show. In a throwaway database, in no suite;
 * about two minutes, most of it the set-up:
 *
 *   node --import tsx test/performance/totals-of-cost-objects.ts
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_console_1 = __importDefault(require("node:console"));
const node_perf_hooks_1 = require("node:perf_hooks");
const node_process_1 = __importDefault(require("node:process"));
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const part_for_record_books_js_1 = require("../helpers/part-for-record-books.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const ROWS = 25;
const RUNS = 7;
/** The total of one number of a type's lines, on its page and in its list. */
const withTotal = (base, type, number) => (0, part_for_record_designs_js_1.changed)(base, {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: (0, part_for_record_designs_js_1.entity)(type),
    value: {
        kind: 'total',
        label: 'In all',
        relationId: (0, part_for_record_designs_js_1.relation)(`${type}_lines_parent`),
        operator: 'sum',
        aggregandFieldId: (0, part_for_record_designs_js_1.field)(`${type}_lines_${number}`),
        showOn: ['page', 'list'],
    },
});
const run = (0, postgres_js_1.withEphemeralPostgres)('totals-of-cost-objects', async ({ connection, pool }) => {
    const w = await (0, part_for_record_world_js_1.partForRecordWorld)(withTotal(withTotal((0, part_for_record_books_js_1.withBills)((0, part_for_record_designs_js_1.withOrderingFor)()), part_for_record_designs_js_1.JOB, 'needed'), part_for_record_designs_js_1.ORDER, 'requested'), 'totals-of-cost-objects', connection, pool);
    try {
        const { issue } = await (0, part_for_record_books_js_1.partForRecordBooks)(w, pool);
        const item = await w.item('PART');
        const jobs = [];
        const orders = [];
        for (let k = 0; k < ROWS; k += 1) {
            const job = await w.job(`Job ${String(k)}`, [
                [item, '2'],
                [item, '3'],
            ]);
            jobs.push(job.recordId);
            await issue(part_for_record_books_js_1.OUTSIDE, { item: 'Work' }, { job: job.recordId }, '10');
            const order = await w.order(`Order ${String(k)}`, [
                { item, quantity: '2' },
                { item, quantity: '3' },
            ]);
            orders.push(order.recordId);
        }
        const page = (type, ids) => w.runtime.entry.run(w.manager, async (view) => {
            const queryId = `${part_for_record_designs_js_1.ns}query.${type}_get`;
            const get = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, queryId);
            strict_1.default.ok(get?.queryType === 'get');
            const scope = get.legalEntityScope;
            const total = get.rollups[0].fieldId;
            const started = node_perf_hooks_1.performance.now();
            for (const recordId of ids) {
                const read = await w.runtime.queryGateway.invoke(view, {
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId,
                    arguments: {
                        recordId,
                        [scope.operand.parameterId]: scope.cardinality === 'exactlyOne' ? agent_world_js_1.COMPANY : [agent_world_js_1.COMPANY],
                    },
                }, { onlyTotals: (0, semantic_query_gateway_js_1.totalsRead)(get, [total]) });
                strict_1.default.equal(Number(read.records[0].values[total]), 5);
            }
            return node_perf_hooks_1.performance.now() - started;
        });
        for (const [name, type, ids] of [
            ['collect cost', part_for_record_designs_js_1.JOB, jobs],
            ['collect none', part_for_record_designs_js_1.ORDER, orders],
        ]) {
            const times = [];
            for (let k = 0; k < RUNS; k += 1)
                times.push(await page(type, ids));
            times.sort((a, b) => a - b);
            node_console_1.default.log(`${String(ROWS)} rows that ${name}: median ${times[RUNS >> 1].toFixed(0)} ms, slowest ${times.at(-1).toFixed(0)} ms`);
        }
    }
    finally {
        await w.runtime.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME);
run.catch((error) => {
    node_console_1.default.error(error);
    node_process_1.default.exitCode = 1;
});
