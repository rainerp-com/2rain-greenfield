"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-434 (estimate 300 s)
/**
 * PROOF-2, SCENARIOS-MAKE.md 19, 20 and 21: one plan for one saw, set up by
 * the changes of Customize that `work-plan-shop.ts` drafts, read as its page
 * reads it, on PostgreSQL. The tables are the scenario's own. Days are counted
 * from a Monday ahead: 0 is Monday, 3 is Thursday, 7 the next Monday. The
 * time clock is the test's.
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
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const work_plan_shop_js_1 = require("../helpers/work-plan-shop.js");
const H = 3600;
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const shop = (0, work_plan_shop_js_1.shopWithPlan)(base, work_plan_shop_js_1.WORKSHOP, { clock: true });
const { surfaceId, revisionId, body } = shop.revision;
const MONDAY = (() => {
    const today = new Date().toISOString().slice(0, 10);
    const weekday = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7;
    return (0, index_js_1.workDayAfter)(today, 14 - weekday);
})();
const day = (n) => (0, index_js_1.workDayAfter)(MONDAY, n);
const field = (type, name) => (0, work_plan_shop_js_1.id)('field', `${type}_${name}`);
let opened;
const world = () => (opened ??= (async () => {
    const authored = structuredClone(shop.authored);
    authored.package = base.package;
    const w = await (0, time_clock_world_js_1.timeWorld)('proof2-make-plan', (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored)));
    await w.link(w.ana);
    return w;
})());
async function make(w, type, values, links = {}, company) {
    const recordId = (0, node_crypto_1.randomUUID)();
    const made = await w.world.invoke(`custom_${type}_create`, {
        recordId,
        ...(company && { legalEntityId: company }),
        values: Object.fromEntries(Object.entries(values).map(([k, v]) => [field(type, k), v])),
        relations: Object.fromEntries(Object.entries(links).map(([k, v]) => [
            (0, work_plan_shop_js_1.id)('relation', `${type}_${k}`),
            v,
        ])),
    });
    strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return recordId;
}
const revision = async (w, job) => (await w.world.read('custom_job', job)).revision;
const press = async (w, job, action) => {
    const done = await w.world.invoke(`custom_job_action_${action}`, {
        recordId: job,
        expectedRevision: await revision(w, job),
    });
    strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
};
const edit = async (w, job, values) => {
    const done = await w.world.invoke('custom_job_update', {
        recordId: job,
        expectedRevision: await revision(w, job),
        patch: Object.fromEntries(Object.entries(values).map(([k, v]) => [field('job', k), v])),
    });
    strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
};
const saw = (w, name) => make(w, 'station', {
    name,
    hours_a_day: '8',
    status: `${work_plan_shop_js_1.NS}:option.custom_station_status_ready`,
});
const job = async (w, on, name, hours, more = {}, { quoted, after } = {}) => {
    const made = await make(w, 'job', { name, hours_needed: hours, not_before: MONDAY, ...more }, { station: on, ...(after && { waits_for: after }) }, agent_world_js_1.COMPANY);
    if (!quoted)
        await press(w, made, 'accept');
    return made;
};
/** The page of the plan, from the Monday ahead or from another day. */
async function plan(w, date = MONDAY) {
    const result = await w.world.runtime.entry.run((0, time_clock_world_js_1.headers)('manager'), (view) => w.world.runtime.queryGateway.invoke(view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: body.listQuery.queryId,
        arguments: {
            [`${work_plan_shop_js_1.NS}:parameter.custom_job_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
            timelinePage: {
                surfaceId,
                revisionId,
                company: agent_world_js_1.COMPANY,
                date,
                days: 14,
                filters: {},
            },
        },
    }));
    strict_1.default.equal(result.outcome, 'exact', JSON.stringify(result));
    strict_1.default.ok(result.timelinePage?.plan);
    return result.timelinePage.plan;
}
/** What a station does, as `day: name hours`. */
function table(page, station) {
    const names = new Map(page.lines.map((l) => [l.recordId, l.label]));
    return page.rows
        .find((r) => r.recordId === station)
        .days.flatMap((d, n) => d.work.length
        ? [
            `${String(n)}: ${d.work.map((x) => `${names.get(x.recordId)} ${String(x.seconds / H)}`).join(', ')}`,
        ]
        : []);
}
const line = (page, job) => page.lines.find((one) => one.recordId === job);
/** Jobs A and B and the quote C of scenario 19 on a saw of their own. */
async function three(w, name) {
    const on = await saw(w, name);
    const a = await job(w, on, 'A', '12', { due: day(3) });
    const b = await job(w, on, 'B', '6', { due: day(2) });
    const c = await job(w, on, 'C', '4', {}, { quoted: true });
    return { on, a, b, c };
}
(0, node_test_1.default)('19 the earliest due date first, no day over 8 hours, the same each time, and reading writes nothing', async () => {
    const w = await world();
    const { on, a, b, c } = await three(w, 'Saw 1');
    const written = async () => (await w.admin.query('SELECT count(*)::text AS n FROM platform.semantic_operation_receipts')).rows[0].n;
    const before = await written();
    const first = await plan(w);
    const expected = ['0: B 6, A 2', '1: A 8', '2: A 2, C 4'];
    strict_1.default.deepEqual(table(first, on), expected);
    strict_1.default.deepEqual([line(first, b).spare, line(first, a).spare], [2, 1]);
    strict_1.default.deepEqual(table(await plan(w), on), expected);
    strict_1.default.equal(await written(), before, 'reading the plan wrote something');
    // The highest priority for the quote: agreed work still comes first.
    await edit(w, c, { priority: '1' });
    strict_1.default.deepEqual(table(await plan(w), on), expected);
    await edit(w, c, { priority: '99' });
    strict_1.default.deepEqual(table(await plan(w), on), expected);
    // A due date typed by a person is as typed.
    strict_1.default.equal((await w.world.read('custom_job', a)).values[field('job', 'due')], day(3));
});
/** The work of a station in its order, with the hours of each together. */
const order = (page, station) => {
    const names = new Map(page.lines.map((l) => [l.recordId, l.label]));
    const all = [];
    for (const { work } of page.rows.find((r) => r.recordId === station).days)
        for (const { recordId, seconds } of work) {
            const name = names.get(recordId);
            if (all.at(-1)?.[0] === name)
                all.at(-1)[1] += seconds / H;
            else
                all.push([name, seconds / H]);
        }
    return all;
};
// Started work goes on today, whose hours are partly gone, so the days of the
// scenario's table are not compared here: only who goes first, and how long.
const TODAY = new Date().toLocaleDateString('en-CA', {
    timeZone: 'America/Edmonton',
});
(0, node_test_1.default)('19 A has started: it goes first, then B, then the quote', async () => {
    const w = await world();
    const on = await saw(w, 'Saw 2');
    const a = await job(w, on, 'A', '12', { not_before: null, due: day(3) });
    await job(w, on, 'B', '6', { not_before: null, due: day(2) });
    await job(w, on, 'C', '4', { not_before: null }, { quoted: true });
    await press(w, a, 'start');
    strict_1.default.deepEqual(order(await plan(w, TODAY), on), [
        ['A', 12],
        ['B', 6],
        ['C', 4],
    ]);
});
(0, node_test_1.default)('19 the saw is off on Tuesday', async () => {
    const w = await world();
    const { on } = await three(w, 'Saw 3');
    await make(w, 'station_day_off', { name: 'Service', from: day(1), to: day(1) }, { station: on });
    strict_1.default.deepEqual(table(await plan(w), on), [
        '0: B 6, A 2',
        '2: A 8',
        '3: A 2, C 4',
    ]);
});
(0, node_test_1.default)('19 CANNOT BE SET UP: no action of the plan writes its dates back ("Use these dates")', () => {
    const made = shop.authored.operations
        .map(({ operationId }) => operationId)
        .filter((one) => /custom_job_/u.test(one) && /_plan|_dates/u.test(one));
    strict_1.default.deepEqual(made, []);
});
(0, node_test_1.default)('20 hours already clocked are taken off; a finished section does not come back by itself', async () => {
    const w = await world();
    const on = await saw(w, 'Saw 4');
    const a = await job(w, on, 'A', '12', { due: day(1) });
    await press(w, a, 'start');
    const from = Date.now() - 6 * H * 1000;
    await w.clock(new Date(from).toISOString());
    const entry = await w.clockIn(w.ana, 'custom_job', a);
    await w.clock(new Date(from + 5 * H * 1000).toISOString());
    await w.clockOut(w.ana, 'custom_job', a, String(entry.entryId), Number(entry.revision ?? entry.entryRevision ?? 1));
    await w.clock(null);
    strict_1.default.deepEqual(order(await plan(w, TODAY), on), [['A', 7]]);
    await press(w, a, 'finish');
    strict_1.default.deepEqual(order(await plan(w, TODAY), on), []);
});
(0, node_test_1.default)('20 a section due on Tuesday that ends on Thursday is two days late', async () => {
    const w = await world();
    const on = await saw(w, 'Saw 5');
    const late = await job(w, on, 'Late', '32', { due: day(1) });
    const page = await plan(w);
    strict_1.default.equal(line(page, late).end, day(3));
    strict_1.default.equal(line(page, late).spare, -2);
});
(0, node_test_1.default)('20 work that was not started is planned from today, never on a day gone by', async () => {
    const w = await world();
    const on = await saw(w, 'Saw 6');
    const old = await job(w, on, 'Old', '6', { not_before: day(-21) });
    const page = await plan(w);
    strict_1.default.ok(line(page, old).start >= TODAY, String(line(page, old).start));
});
(0, node_test_1.default)('21 a section after another one', async () => {
    const w = await world();
    const [one, two] = [await saw(w, 'Saw 7'), await saw(w, 'Saw 8')];
    const p = await job(w, one, 'P', '16', { not_before: day(3) });
    const q = await job(w, two, 'Q', '8', {}, { after: p });
    strict_1.default.deepEqual(table(await plan(w), one), ['3: P 8', '4: P 8']);
    strict_1.default.equal(line(await plan(w), q).start, day(7));
});
// PLAN-DATES-1 decides against the scenario's Wednesday: the later of the two days
// stands, and the days late are said.
(0, node_test_1.default)('21 a section set to Wednesday behind one that ends on Friday: Monday, five days late', async () => {
    const w = await world();
    const [one, two] = [await saw(w, 'Saw 9'), await saw(w, 'Saw 10')];
    const p = await job(w, one, 'P', '16', { not_before: day(3) });
    const q = await job(w, two, 'Q', '8', {}, { after: p });
    await edit(w, q, { fixed_date: day(2) });
    const set = line(await plan(w), q);
    strict_1.default.equal(set.start, day(7));
    strict_1.default.ok(set.marks.includes('fixedMissed'), JSON.stringify(set.marks));
    strict_1.default.deepEqual([set.begins?.by, set.begins?.late], ['before', 5]);
    // A section that follows none starts on its date.
    const alone = await job(w, two, 'R', '4', { fixed_date: day(2) });
    strict_1.default.equal(line(await plan(w), alone).start, day(2));
    // Undo: without its date it follows P as before.
    await edit(w, q, { fixed_date: null });
    strict_1.default.equal(line(await plan(w), q).start, day(7));
});
(0, node_test_1.default)('21 a section that starts together with another can be set up, by a link of its own', () => {
    // `plan-dates.test.ts` runs it on PostgreSQL.
    const source = (0, work_plan_shop_js_1.shopWithPlan)(base, work_plan_shop_js_1.WORKSHOP, { together: true }).revision.body
        .sources[0];
    strict_1.default.ok(source.kind === 'plannedWork');
    strict_1.default.equal(source.withRelationId, (0, work_plan_shop_js_1.id)('relation', 'job_starts_with'));
});
