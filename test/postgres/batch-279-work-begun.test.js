"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-752 (estimate 200 s)
/**
 * BATCH-279: SHOP-PLAN-2 with CLOCKS-1. Work on which clocks run has begun: its
 * start is neither compared nor written, and the time until now is taken off.
 * Two people on one job are two running clocks, which the owner's choice adds
 * up for the people. A clock that runs since Monday and is read on Tuesday
 * seems forgotten: it takes no hour off, but the work has begun all the same.
 * A shop is a test case only (rule 17).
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
const several_shop_js_1 = require("../helpers/several-shop.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const work_plan_shop_js_1 = require("../helpers/work-plan-shop.js");
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
/** The clocks of a job are those of its people, added up. */
const shop = (0, several_shop_js_1.severalShop)(base, {
    ...several_shop_js_1.FABRICATION,
    choices: { ...several_shop_js_1.FABRICATION.choices, clockedBy: 'also' },
}, { clock: true });
/** Two weeks ahead, a Monday in any zone. */
const MONDAY = (() => {
    const today = new Date().toISOString().slice(0, 10);
    const weekday = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7;
    return (0, index_js_1.workDayAfter)(today, 14 - weekday);
})();
const day = (n) => (0, index_js_1.workDayAfter)(MONDAY, n);
const field = (type, name) => (0, work_plan_shop_js_1.id)('field', `${type}_${name}`);
async function make(w, type, values, links = {}, company) {
    const recordId = (0, node_crypto_1.randomUUID)();
    const made = await w.world.invoke(`custom_${type}_create`, {
        recordId,
        ...(company ? { legalEntityId: company } : {}),
        values: Object.fromEntries(Object.entries(values).map(([k, v]) => [field(type, k), v])),
        relations: Object.fromEntries(Object.entries(links).map(([k, v]) => [
            (0, work_plan_shop_js_1.id)('relation', `${type}_${k}`),
            v,
        ])),
    });
    strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return recordId;
}
const thing = (w, type, name, more = {}) => make(w, type, {
    name,
    status: `${work_plan_shop_js_1.NS}:option.custom_${type}_status_ready`,
    ...more,
});
const revisionOf = async (w, type, recordId) => Number((await w.world.read(`custom_${type}`, recordId)).revision);
async function press(w, type, action, recordId, revision) {
    const done = await w.world.invoke(`custom_${type}_action_${action}`, {
        recordId,
        expectedRevision: revision ?? (await revisionOf(w, type, recordId)),
    });
    strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
}
async function plan(w, { surfaceId, revisionId, body } = shop.revision, actor = 'manager') {
    const result = await w.world.runtime.entry.run((0, time_clock_world_js_1.headers)(actor), (view) => w.world.runtime.queryGateway.invoke(view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: body.listQuery.queryId,
        arguments: {
            [`${body.listQuery.queryId.replace(':query.', ':parameter.')}_legal_entity_scope`]: agent_world_js_1.COMPANY,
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
    return result.timelinePage.plan;
}
const use = (w, recordIds, yes = null, revision = shop.revision, actor = 'manager') => w.world.runtime.entry.run((0, time_clock_world_js_1.headers)(actor), (view) => w.world.runtime.workPlanDates.use(view, {
    surfaceId: revision.surfaceId,
    company: agent_world_js_1.COMPANY,
    recordIds,
    withoutQuoted: false,
}, yes));
const read = (answer) => {
    strict_1.default.ok(answer.status === 'review' || answer.status === 'changed', JSON.stringify(answer));
    return answer.review;
};
const yesTo = (answer) => {
    const { digest, follows } = read(answer);
    return { digest, follows: follows.read };
};
const dates = async (w, type, recordId) => {
    const { values } = await w.world.read(`custom_${type}`, recordId);
    return [
        values[field(type, 'planned_start')] ?? null,
        ...(type === 'job' ? [values[field(type, 'planned_end')] ?? null] : []),
    ];
};
(0, node_test_1.default)('two running clocks: four hours each are taken off once, the start stays Monday; forgotten on Tuesday, the work has still begun', async () => {
    const authored = structuredClone(shop.authored);
    authored.package = base.package;
    const w = await (0, time_clock_world_js_1.timeWorld)('batch-279-work-begun', (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored)));
    await w.link(w.ana);
    await w.link(w.ben);
    const station = await thing(w, 'station', 'Line one');
    const [ann, bob] = [
        await thing(w, 'person', 'Ann', { can_weld: true }),
        await thing(w, 'person', 'Bob', { can_weld: true }),
    ];
    const keel = await make(w, 'job', { name: 'Keel', not_before: MONDAY, hours_needed: '12', welder_hours: '6' }, { station, welder_one: ann, welder_two: bob }, agent_world_js_1.COMPANY);
    await press(w, 'job', 'accept', keel, 1);
    const first = await use(w, [keel]);
    strict_1.default.equal((await use(w, [keel], yesTo(first))).status, 'written');
    strict_1.default.deepEqual(await dates(w, 'job', keel), [MONDAY, day(1)]);
    const now = async () => {
        const line = (await plan(w)).lines.find((l) => l.recordId === keel);
        return [
            line.start,
            line.end,
            line.places.endsAt,
            line.written.begun,
            line.written.fits,
        ];
    };
    // 12 hours of a station with 8 a day.
    strict_1.default.deepEqual(await now(), [MONDAY, day(1), '12:00', undefined, true]);
    await w.clock('2031-05-05T14:00:00Z');
    await w.clockIn(w.ana, 'custom_job', keel);
    await w.clockIn(w.ben, 'custom_job', keel);
    await w.clock('2031-05-05T18:00:00Z');
    // 4 hours each are 4 hours of the work, not 8: 8 are left.
    strict_1.default.deepEqual(await now(), [MONDAY, MONDAY, '16:00', 'yes', false]);
    let shown = read(await use(w, [keel])).rows[0];
    strict_1.default.deepEqual([shown.start.stays, shown.end.stays], ['begun', null]);
    // Tuesday, and nobody ended them: they add nothing, but it has begun.
    await w.clock('2031-05-06T15:00:00Z');
    strict_1.default.deepEqual(await now(), [MONDAY, day(1), '12:00', 'yes', true]);
    shown = read(await use(w, [keel])).rows[0];
    strict_1.default.deepEqual([shown.start.stays, shown.end.stays], ['begun', 'same']);
    strict_1.default.deepEqual(await dates(w, 'job', keel), [MONDAY, day(1)]);
});
