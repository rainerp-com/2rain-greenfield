"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-568 (estimate 240 s)
/**
 * BATCH-274: work that follows another record (RECORD-FOLLOWS-1) on the shop
 * plan (PLAN-DATES-1). A job that is made or moved with its unit stands on its
 * new day at once; agreed work is planned first, quotes after it. Day 0 is a
 * Monday ahead; every job takes one day of the booth.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const press_followed_js_1 = require("../helpers/press-followed.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const work_plan_shop_js_1 = require("../helpers/work-plan-shop.js");
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const shop = (0, work_plan_shop_js_1.shopWithPlan)(base, work_plan_shop_js_1.WORKSHOP);
const { surfaceId, revisionId, body } = shop.revision;
const MONDAY = (() => {
    const today = new Date().toISOString().slice(0, 10);
    const weekday = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7;
    return (0, index_js_1.workDayAfter)(today, 14 - weekday);
})();
const day = (n) => (0, index_js_1.workDayAfter)(MONDAY, n);
const field = (name) => (0, work_plan_shop_js_1.id)('field', name);
/** A unit is needed on a day; its job follows that day. */
const units = [
    {
        kind: 'addRecordType',
        label: 'Unit',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Hours', type: 'decimal', scale: 2 },
            { label: 'Needed on', type: 'date' },
        ],
    },
    {
        kind: 'addLink',
        label: 'Station',
        entity: (0, work_plan_shop_js_1.id)('entity', 'unit'),
        target: (0, work_plan_shop_js_1.id)('entity', 'station'),
    },
    {
        kind: 'addLink',
        label: 'Unit',
        entity: (0, work_plan_shop_js_1.id)('entity', 'job'),
        target: (0, work_plan_shop_js_1.id)('entity', 'unit'),
    },
    {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Plan job',
        source: (0, work_plan_shop_js_1.id)('entity', 'unit'),
        target: {
            kind: 'create',
            entity: (0, work_plan_shop_js_1.id)('entity', 'job'),
            backLink: (0, work_plan_shop_js_1.id)('relation', 'job_unit'),
            header: [
                { from: field('unit_name'), to: field('job_name') },
                { from: field('unit_hours'), to: field('job_hours_needed') },
                { from: field('unit_needed_on'), to: field('job_not_before') },
                {
                    from: (0, work_plan_shop_js_1.id)('relation', 'unit_station'),
                    to: (0, work_plan_shop_js_1.id)('relation', 'job_station'),
                },
            ],
            repeat: 'once',
        },
    },
    {
        kind: 'declareFollower',
        entity: (0, work_plan_shop_js_1.id)('entity', 'unit'),
        madeBy: (0, work_plan_shop_js_1.id)('operation', 'unit_job_generate'),
        dateFrom: field('unit_needed_on'),
        dateTo: field('job_not_before'),
        follows: [(0, work_plan_shop_js_1.stateOf)(work_plan_shop_js_1.WORKSHOP, 'Quote'), (0, work_plan_shop_js_1.stateOf)(work_plan_shop_js_1.WORKSHOP, 'Ordered')],
    },
];
(0, node_test_1.default)('a job that follows its unit stands on the plan on its new day', async () => {
    const authored = (0, work_plan_shop_js_1.applied)(base, [...shop.chain, ...units]);
    authored.package = base.package;
    const w = await (0, time_clock_world_js_1.timeWorld)('batch-274-followed-plan', (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored)));
    const press = async (operation, input) => (0, press_followed_js_1.pressFollowed)(w.world.runtime, `${work_plan_shop_js_1.NS}:operation.custom_${operation}`, input);
    const booth = (0, node_crypto_1.randomUUID)();
    await press('station_create', {
        recordId: booth,
        values: {
            [field('station_name')]: 'Booth',
            [field('station_hours_a_day')]: '8',
            [field('station_status')]: `${work_plan_shop_js_1.NS}:option.custom_station_status_ready`,
        },
        relations: {},
    });
    const create = async (type, values) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        return [
            recordId,
            await press(`${type}_create`, {
                recordId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: Object.fromEntries(Object.entries(values).map(([k, v]) => [field(`${type}_${k}`), v])),
                relations: { [(0, work_plan_shop_js_1.id)('relation', `${type}_station`)]: booth },
            }),
        ];
    };
    /** The day of each job of the booth, by its name, counted from the Monday. */
    const plan = async () => {
        const result = await w.world.runtime.entry.run((0, time_clock_world_js_1.headers)('manager'), (view) => w.world.runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: body.listQuery.queryId,
            arguments: {
                [`${work_plan_shop_js_1.NS}:parameter.custom_job_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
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
        const names = new Map((await w.world.list(`${work_plan_shop_js_1.NS}:query.custom_job_list`)).map((row) => [
            row.recordId,
            String(row.values[field('job_name')]),
        ]));
        return Object.fromEntries(page.rows.flatMap((row) => row.days.flatMap(({ work }, n) => work.map((one) => [names.get(one.recordId), String(n)]))));
    };
    const [unit, read] = await create('unit', {
        name: 'Frame',
        hours: '8',
        needed_on: day(1),
    });
    strict_1.default.match(read.join(' '), /^Job for .* is planned/u);
    strict_1.default.deepEqual(await plan(), { Frame: '1' }, 'made');
    const moved = await press('unit_update', {
        recordId: unit,
        expectedRevision: (await w.world.read('custom_unit', unit)).revision,
        patch: { [field('unit_needed_on')]: day(2) },
    });
    strict_1.default.match(moved.join(' '), /^Job “Frame” moves from/u);
    strict_1.default.deepEqual(await plan(), { Frame: '2' }, 'moved');
    // Another customer's work is agreed for that day: the quote goes after it.
    const [other] = await create('job', {
        name: 'Agreed',
        hours_needed: '8',
        not_before: day(2),
    });
    const accepted = await w.world.invoke('custom_job_action_accept', {
        recordId: other,
        expectedRevision: (await w.world.read('custom_job', other)).revision,
    });
    strict_1.default.equal(accepted.outcome, 'succeeded');
    strict_1.default.deepEqual(await plan(), { Agreed: '2', Frame: '3' });
});
