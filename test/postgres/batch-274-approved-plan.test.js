"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-593 (estimate 240 s)
/**
 * BATCH-274 beside BATCH-273: a job whose start waits for an approval, whose
 * parts are held for it (WAITING-STOCK-1, TAKEN-LINE-1), and a piece of work on
 * the shop plan that follows it (RECORD-FOLLOWS-1, PLAN-DATES-1). Declined,
 * nothing is planned and nothing held; approved, both are, in one yes; the
 * parts that are taken move no day, and a new day takes no part.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const batch_273_steps_js_1 = require("../helpers/batch-273-steps.js");
const batch_273_waiting_design_js_1 = require("../helpers/batch-273-waiting-design.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const press_followed_js_1 = require("../helpers/press-followed.js");
const waiting_stock_steps_js_1 = require("../helpers/waiting-stock-steps.js");
const work_plan_shop_js_1 = require("../helpers/work-plan-shop.js");
const SHOP = {
    work: 'Task',
    resource: 'Station',
    stages: {
        quoted: 'Quote',
        agreed: 'Ordered',
        started: 'In progress',
        done: 'Finished',
        none: 'Given up',
    },
};
const jobField = (name) => `${work_plan_shop_js_1.NS}:field.${part_for_record_designs_js_1.JOB}_${name}`;
/** The jobs of batch 273 as they are, with the hours and the day of the work. */
const jobs = (0, part_for_record_designs_js_1.changed)((0, batch_273_waiting_design_js_1.waitingAndSaved)('approval'), {
    kind: 'changeSet',
    patches: [
        { label: 'Hours', type: 'decimal', scale: 2 },
        { label: 'Work day', type: 'date' },
    ].map((field) => ({
        kind: 'addField',
        entity: `${work_plan_shop_js_1.NS}:entity.${part_for_record_designs_js_1.JOB}`,
        field,
    })),
});
const shop = (0, work_plan_shop_js_1.shopWithPlan)(jobs, SHOP);
const { surfaceId, revisionId, body } = shop.revision;
const design = (0, work_plan_shop_js_1.applied)(jobs, [
    ...shop.chain,
    ...[
        {
            kind: 'addLink',
            label: 'Station',
            entity: `${work_plan_shop_js_1.NS}:entity.${part_for_record_designs_js_1.JOB}`,
            target: (0, work_plan_shop_js_1.id)('entity', 'station'),
            required: false,
        },
        {
            kind: 'addLink',
            label: 'Job',
            entity: (0, work_plan_shop_js_1.id)('entity', 'task'),
            target: `${work_plan_shop_js_1.NS}:entity.${part_for_record_designs_js_1.JOB}`,
            required: false,
        },
        {
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: 'Plan task',
            source: `${work_plan_shop_js_1.NS}:entity.${part_for_record_designs_js_1.JOB}`,
            target: {
                kind: 'create',
                entity: (0, work_plan_shop_js_1.id)('entity', 'task'),
                backLink: (0, work_plan_shop_js_1.id)('relation', 'task_job'),
                header: [
                    { from: jobField('name'), to: (0, work_plan_shop_js_1.id)('field', 'task_name') },
                    { from: jobField('hours'), to: (0, work_plan_shop_js_1.id)('field', 'task_hours_needed') },
                    { from: jobField('work_day'), to: (0, work_plan_shop_js_1.id)('field', 'task_not_before') },
                    {
                        from: `${work_plan_shop_js_1.NS}:relation.${part_for_record_designs_js_1.JOB}_station`,
                        to: (0, work_plan_shop_js_1.id)('relation', 'task_station'),
                    },
                ],
                repeat: 'once',
            },
        },
        {
            kind: 'declareFollower',
            entity: `${work_plan_shop_js_1.NS}:entity.${part_for_record_designs_js_1.JOB}`,
            madeBy: `${work_plan_shop_js_1.NS}:operation.${part_for_record_designs_js_1.JOB}_task_generate`,
            dateFrom: jobField('work_day'),
            dateTo: (0, work_plan_shop_js_1.id)('field', 'task_not_before'),
            stages: [`${work_plan_shop_js_1.NS}:state.${part_for_record_designs_js_1.JOB}_working`],
            follows: [(0, work_plan_shop_js_1.stateOf)(SHOP, 'Quote')],
        },
    ],
]);
const MONDAY = (() => {
    const today = new Date().toISOString().slice(0, 10);
    const weekday = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7;
    return (0, index_js_1.workDayAfter)(today, 14 - weekday);
})();
const day = (n) => (0, index_js_1.workDayAfter)(MONDAY, n);
(0, node_test_1.default)('BATCH-274: approval, parts and the plan of one job', { timeout: 900_000 }, async () => (0, postgres_js_1.withEphemeralPostgres)('batch-274-approved-plan', async ({ connection, pool }) => {
    const w = await (0, part_for_record_world_js_1.partForRecordWorld)(design, 'batch-274-approved-plan', connection, pool);
    const as = (work) => w.runtime.entry.run(w.manager, work);
    try {
        const { bring, take } = (0, waiting_stock_steps_js_1.waitingSteps)(w);
        const { add, held } = (0, batch_273_steps_js_1.savedSteps)(w);
        const answer = async (recordId, decision) => {
            const { revision } = await w.world.read(part_for_record_designs_js_1.JOB, recordId);
            const approval = await as((view) => w.runtime.recordApprovals.submit(view, batch_273_waiting_design_js_1.START, { recordId, expectedRevision: revision }, agent_world_js_1.COMPANY));
            await as((view) => w.runtime.recordApprovals.decide(view, approval, decision, 'Said'));
        };
        const start = async (recordId) => (0, press_followed_js_1.pressFollowed)(w.runtime, batch_273_waiting_design_js_1.START, {
            recordId,
            expectedRevision: (await w.world.read(part_for_record_designs_js_1.JOB, recordId)).revision,
        });
        /** The day of each task on the plan, counted from the Monday. */
        const plan = async () => {
            const result = await as((view) => w.runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: body.listQuery.queryId,
                arguments: {
                    [`${work_plan_shop_js_1.NS}:parameter.custom_task_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
                    timelinePage: {
                        surfaceId,
                        revisionId,
                        company: agent_world_js_1.COMPANY,
                        date: MONDAY,
                        days: 14,
                        filters: {},
                    },
                },
            }));
            strict_1.default.equal(result.outcome, 'exact', JSON.stringify(result));
            const page = result.timelinePage.plan;
            return page.rows.flatMap((row) => row.days.flatMap(({ work }, n) => work.map(() => n)));
        };
        const station = (0, node_crypto_1.randomUUID)();
        // Every company shares the stations.
        w.succeeded(await w.world.invoke('custom_station_create', {
            recordId: station,
            values: {
                [(0, work_plan_shop_js_1.id)('field', 'station_name')]: 'Bench',
                [(0, work_plan_shop_js_1.id)('field', 'station_hours_a_day')]: '8',
                [(0, work_plan_shop_js_1.id)('field', 'station_status')]: `${work_plan_shop_js_1.NS}:option.custom_station_status_ready`,
            },
            relations: {},
        }));
        const [strap, bolt] = [await w.item('STRAP'), await w.item('BOLT')];
        await bring(strap, '2');
        await bring(bolt, '3');
        const { recordId } = await w.world.create(part_for_record_designs_js_1.JOB, { name: 'Fence', sets: '1', hours: '8', work_day: day(1) }, { customer: w.customer, location: w.main, station });
        const lines = [
            await add(recordId, 1, [strap, '2']),
            await add(recordId, 2, [bolt, '3']),
        ];
        await w.move(part_for_record_designs_js_1.JOB, recordId, 'open');
        strict_1.default.deepEqual(await held(...lines), [2, 3]);
        await answer(recordId, 'DECLINED');
        strict_1.default.deepEqual([await held(...lines), await plan()], [[0, 0], []]);
        await strict_1.default.rejects(start(recordId));
        strict_1.default.deepEqual([await held(...lines), await plan()], [[0, 0], []], 'a refused start planned the work');
        await answer(recordId, 'APPROVED');
        const read = await start(recordId);
        strict_1.default.match(read.join(' '), /^Task for .* is planned/u);
        strict_1.default.deepEqual(await held(...lines), [2, 3]);
        strict_1.default.deepEqual(await plan(), [1]);
        // The parts are taken: no day moves.
        await take(recordId);
        strict_1.default.deepEqual(await plan(), [1]);
    }
    finally {
        await w.runtime.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
