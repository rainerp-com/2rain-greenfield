"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-426 (estimate 180 s)
/**
 * PLAN-DATES-1 on PostgreSQL: the brief's dates on stored records of a shop
 * built only from Customize members, read through the real gateway, grants
 * and booking diary. Day 0 is a Monday ahead and stands for 1 June: day 7 is
 * Monday 8 June. Every case makes its own stations.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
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
const shop = (0, work_plan_shop_js_1.shopWithPlan)(base, work_plan_shop_js_1.WORKSHOP, { together: true });
const { surfaceId, revisionId, body } = shop.revision;
const MONDAY = (() => {
    const today = new Date().toISOString().slice(0, 10);
    const weekday = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7;
    return (0, index_js_1.workDayAfter)(today, 14 - weekday);
})();
const day = (n) => (0, index_js_1.workDayAfter)(MONDAY, n);
const field = (type, name) => (0, work_plan_shop_js_1.id)('field', `${type}_${name}`);
const link = (name) => (0, work_plan_shop_js_1.id)('relation', `job_${name}`);
const SCOPE = `${work_plan_shop_js_1.NS}:parameter.custom_job_list_legal_entity_scope`;
let opened;
const world = () => (opened ??= (async () => {
    const authored = structuredClone(shop.authored);
    authored.package = base.package;
    const w = await (0, time_clock_world_js_1.timeWorld)('plan-dates', (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored)));
    await w.link(w.ana);
    return w;
})());
const ran = (made) => strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
async function station(w, name) {
    const recordId = (0, node_crypto_1.randomUUID)();
    ran(await w.world.invoke('custom_station_create', {
        recordId,
        values: {
            [field('station', 'name')]: name,
            [field('station', 'hours_a_day')]: '8',
            [field('station', 'status')]: `${work_plan_shop_js_1.NS}:option.custom_station_status_ready`,
        },
        relations: {},
    }));
    return recordId;
}
const revision = async (w, recordId) => (await w.world.read('custom_job', recordId)).revision;
async function press(w, recordId, action) {
    ran(await w.world.invoke(`custom_job_action_${action}`, {
        recordId,
        expectedRevision: await revision(w, recordId),
    }));
}
async function job(w, name, on, hours, more = {}) {
    const recordId = (0, node_crypto_1.randomUUID)();
    ran(await w.world.invoke('custom_job_create', {
        recordId,
        legalEntityId: more.company ?? agent_world_js_1.COMPANY,
        values: {
            [field('job', 'name')]: name,
            [field('job', 'hours_needed')]: hours,
            [field('job', 'not_before')]: more.notBefore ?? MONDAY,
        },
        relations: {
            [link('station')]: on,
            ...(more.after && { [link('waits_for')]: more.after }),
            ...(more.with && { [link('starts_with')]: more.with }),
        },
    }));
    if (!more.quoted)
        await press(w, recordId, 'accept');
    return recordId;
}
/** The three stations and jobs of the brief. */
async function frame(w, name, cutting) {
    const [saw, bench, booth] = [
        await station(w, name + ' saw'),
        await station(w, name + ' bench'),
        await station(w, name + ' booth'),
    ];
    const cut = await job(w, 'Cutting', saw, cutting);
    const weld = await job(w, 'Welding', bench, '8', {
        notBefore: day(7),
        after: cut,
    });
    const paint = await job(w, 'Painting', booth, '8', { with: weld });
    return { saw, bench, booth, cut, weld, paint };
}
/** Points a link of a stored job at another job, past every door. */
async function relink(w, recordId, name, to) {
    const release = await w.run('manager', (v) => Promise.resolve(v.release.releaseId));
    const { table, column } = (await w.admin.query(`SELECT x->>'physicalTableName' AS table, r->'relationColumn'->>'physicalName' AS column
         FROM (SELECT north_star_internal.booking_projection($1,$2,$3,'storageTargetPayload') AS p) s,
              jsonb_array_elements(p->'entities') x, jsonb_array_elements(p->'relations') r
        WHERE x->>'entityId'=$4 AND r->>'relationId'=$5`, [w.tenant, w.environment, release, (0, work_plan_shop_js_1.id)('entity', 'job'), link(name)])).rows[0];
    const done = await w.admin.query(`UPDATE north_star_module."${table}" SET "${column}"=$2 WHERE record_id=$1`, [recordId, to]);
    strict_1.default.equal(done.rowCount, 1);
}
async function plan(w, ask = {}) {
    const result = await w.world.runtime.entry.run((0, time_clock_world_js_1.headers)('manager'), (view) => w.world.runtime.queryGateway.invoke(view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: body.listQuery.queryId,
        arguments: {
            [SCOPE]: agent_world_js_1.COMPANY,
            timelinePage: {
                surfaceId,
                revisionId,
                company: agent_world_js_1.COMPANY,
                date: MONDAY,
                days: 14,
                filters: {},
                ...ask,
            },
        },
    }));
    strict_1.default.equal(result.outcome, 'exact', JSON.stringify(result));
    strict_1.default.ok(result.timelinePage?.plan);
    return result.timelinePage.plan;
}
const line = (page, recordId) => page.lines.find((l) => l.recordId === recordId);
/** `day hours` of one job, days counted from the Monday. */
const hoursOf = (page, recordId) => page.rows.flatMap((r) => r.days.flatMap((d, n) => d.work
    .filter((x) => x.recordId === recordId)
    .map((x) => `${String(n)}: ${String(x.seconds / H)}`)));
/** What the served page says of one job, without its HTML. */
async function words(w, recordId) {
    const { html } = await w.world.runtime.entry.run((0, time_clock_world_js_1.headers)('manager'), (view) => (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, `/?surface=${encodeURIComponent(surfaceId)}&date=${MONDAY}&days=14&${encodeURIComponent(SCOPE)}=${agent_world_js_1.COMPANY}`, {
        queryGateway: w.world.runtime.queryGateway,
        operationGateway: w.world.runtime.operationGateway,
        operationMediation: w.world.runtime.operationMediation,
    }));
    const row = new RegExp(`<(tr|li) data-record="${recordId}">.*?</\\1>`, 'su').exec(html);
    strict_1.default.ok(row, 'the job is on the page');
    return row[0].replaceAll(/<[^>]*>/gu, ' ').replaceAll(/\s+/gu, ' ');
}
async function book(w, recordId, resourceId, on, from, to) {
    ran(await w.world.invoke('custom_job_station_hold', {
        recordId,
        expectedRevision: await revision(w, recordId),
        arguments: {
            resourceId,
            quantity: '1',
            interval: { kind: 'time', start: `${on}T${from}`, end: `${on}T${to}` },
        },
    }));
}
(0, node_test_1.default)('cutting ends Tuesday, welding not before Monday: Monday, decided by the day; painting with it', async () => {
    const w = await world();
    const s = await frame(w, 'First', '16');
    const page = await plan(w);
    strict_1.default.equal(line(page, s.cut).end, day(1));
    strict_1.default.deepEqual(hoursOf(page, s.weld), ['7: 8']);
    strict_1.default.deepEqual(hoursOf(page, s.paint), ['7: 8']);
    strict_1.default.equal(line(page, s.paint).together?.at, '08:00');
    strict_1.default.match(await words(w, s.weld), new RegExp(`Starts together with Painting , at 08:00 Decided by its “not before” day \\(${day(7)}\\)`, 'u'));
});
(0, node_test_1.default)('cutting ends a week later on Tuesday: Wednesday, decided by the one before, 2 days late', async () => {
    const w = await world();
    const s = await frame(w, 'Second', '56');
    const page = await plan(w);
    strict_1.default.equal(line(page, s.cut).end, day(8));
    for (const one of [s.weld, s.paint])
        strict_1.default.deepEqual(hoursOf(page, one), ['9: 8']);
    const said = await words(w, s.weld);
    strict_1.default.match(said, /Decided by the work before it/u);
    strict_1.default.match(said, /2 calendar days later than asked/u);
});
(0, node_test_1.default)('the booth is booked until noon: both at noon, and the page says for which one', async () => {
    const w = await world();
    const s = await frame(w, 'Third', '16');
    const other = await job(w, 'Other customer', s.booth, '4');
    await book(w, other, s.booth, day(7), '08:00', '12:00');
    const page = await plan(w);
    for (const one of [s.weld, s.paint]) {
        strict_1.default.deepEqual(hoursOf(page, one), ['7: 4', '8: 4']);
        strict_1.default.equal(line(page, one).together?.at, '12:00');
    }
    strict_1.default.match(await words(w, s.weld), /then no free hours for Painting until \d{4}-\d\d-\d\d 12:00/u);
    // Welding has started: it stays, and painting no longer waits for it.
    await press(w, s.weld, 'start');
    const after = await plan(w);
    strict_1.default.ok(line(after, s.weld).start < MONDAY, 'started work goes on now');
    strict_1.default.equal(line(after, s.paint).start, MONDAY);
    strict_1.default.match(await words(w, s.paint), /Starts with Welding : already begun/u);
    // Done: painting stays in the plan, and the page still knows the name.
    await press(w, s.weld, 'finish');
    strict_1.default.deepEqual(hoursOf(await plan(w), s.paint), ['0: 8']);
    strict_1.default.match(await words(w, s.paint), /Starts with Welding : already begun/u);
});
(0, node_test_1.default)('a quote holds no agreed work, also when quoted work is left out', async () => {
    const w = await world();
    const [bench, booth] = [
        await station(w, 'Quote bench'),
        await station(w, 'Quote booth'),
    ];
    const quote = await job(w, 'Quote', booth, '8', {
        notBefore: day(3),
        quoted: true,
    });
    const agreed = await job(w, 'Agreed', bench, '8', { with: quote });
    const page = await plan(w);
    strict_1.default.equal(line(page, agreed).start, day(0));
    strict_1.default.equal(line(page, quote).start, day(3));
    strict_1.default.match(await words(w, agreed), /Does not start together with Quote : a quote never holds agreed work/u);
    const without = await plan(w, { withoutQuoted: true });
    strict_1.default.equal(line(without, agreed).start, day(0));
    strict_1.default.equal(line(without, agreed).together, undefined);
    // One that was given up is not a quote: then nobody can say when both start.
    const gone = await job(w, 'Gone', booth, '1');
    const left = await job(w, 'Left', bench, '1', { with: gone });
    await press(w, gone, 'give_up');
    strict_1.default.equal(line(await plan(w), left).notPlanned, 'togetherOutside');
});
(0, node_test_1.default)('a partner in another company cannot be: the database itself refuses the link', async () => {
    const w = await world();
    const bench = await station(w, 'Theirs bench');
    const theirs = await job(w, 'SECRET-PARTNER', bench, '8', {
        company: w.companyB,
        quoted: true,
    });
    const mine = await job(w, 'Mine', bench, '8');
    await strict_1.default.rejects(relink(w, mine, 'starts_with', theirs), {
        code: '23503',
    });
    strict_1.default.ok(!JSON.stringify(await plan(w)).includes('SECRET-PARTNER'));
});
(0, node_test_1.default)('a circle over both kinds of link is refused, naming the records', async () => {
    const w = await world();
    const s = await frame(w, 'Fourth', '16');
    await relink(w, s.cut, 'waits_for', s.paint);
    const page = await plan(w);
    for (const one of [s.cut, s.weld, s.paint])
        strict_1.default.equal(line(page, one).notPlanned, 'circle');
    strict_1.default.match(await words(w, s.cut), /In the circle: Cutting , Painting , Welding \./u);
});
