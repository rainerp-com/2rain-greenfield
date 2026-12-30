"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-704 (estimate 235 s)
/**
 * SHOP-PLAN-2 on PostgreSQL: a fabrication shop and a repair shop, both built
 * of Customize members in one release. Their work needs several machines and
 * people at once; the plan is read through the real gateway, grants and
 * booking engine and compared with tables written by hand, and its dates are
 * written with one yes. Whole days, two weeks ahead.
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
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const several_shop_js_1 = require("../helpers/several-shop.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const work_plan_shop_js_1 = require("../helpers/work-plan-shop.js");
const H = 3600;
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const shop = (0, several_shop_js_1.severalShop)(base, several_shop_js_1.FABRICATION, { clock: true });
const visits = (0, several_shop_js_1.withVisits)(base, shop.chain);
const repairs = (0, several_shop_js_1.severalShop)(base, several_shop_js_1.BAYS_WITH_END);
/** Two weeks ahead, a Monday in any zone. */
const MONDAY = (() => {
    const today = new Date().toISOString().slice(0, 10);
    const weekday = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7;
    return (0, index_js_1.workDayAfter)(today, 14 - weekday);
})();
const day = (n) => (0, index_js_1.workDayAfter)(MONDAY, n);
let shared;
const world = () => (shared ??= (async () => {
    const authored = structuredClone((0, work_plan_shop_js_1.applied)(base, [
        ...visits.chain,
        ...repairs.chain,
        ...[...(0, several_shop_js_1.handovers)(), ...(0, several_shop_js_1.pickups)()].map((one) => (0, line_host_fixture_js_1.patch)(one)),
    ]));
    authored.package = base.package;
    const w = await (0, time_clock_world_js_1.timeWorld)('shop-several', (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored)));
    await w.link(w.ana);
    return w;
})());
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
const lift = `${work_plan_shop_js_1.NS}:option.custom_bay_kind_lift`;
/** Work that is agreed, and not before Monday. */
async function work(w, type, name, values, links, company = agent_world_js_1.COMPANY) {
    const recordId = await make(w, type, { name, not_before: MONDAY, ...values }, links, company);
    await press(w, type, 'accept', recordId, 1);
    open.set(recordId, [type, company]);
    return recordId;
}
/** Work of the case before: it is given up, so that everybody is free. */
const open = new Map();
async function clear(w) {
    for (const [recordId, [type, company]] of open) {
        // A repair shares nobody with a job.
        if (type === 'repair')
            continue;
        if (company === agent_world_js_1.COMPANY)
            await press(w, type, 'give_up', recordId);
        else
            await press(w, type, 'give_up', recordId, 2);
        open.delete(recordId);
    }
}
const revisionOf = async (w, type, recordId) => Number((await w.world.read(`custom_${type}`, recordId)).revision);
async function press(w, type, action, recordId, revision) {
    const done = await w.world.invoke(`custom_${type}_action_${action}`, {
        recordId,
        expectedRevision: revision ?? (await revisionOf(w, type, recordId)),
    });
    strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
}
async function edit(w, type, recordId, values) {
    const done = await w.world.invoke(`custom_${type}_update`, {
        recordId,
        expectedRevision: await revisionOf(w, type, recordId),
        patch: Object.fromEntries(Object.entries(values).map(([k, v]) => [field(type, k), v])),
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
/** `0 12:00 to 0 14:00: Booth, Ann 2, Bob 2`, by the name of the work. */
function table(page) {
    const name = (recordId) => page.rows.find((r) => r.recordId === recordId)?.label ?? '?';
    const at = (date) => String((Date.parse(date + 'T00:00:00Z') - Date.parse(MONDAY + 'T00:00:00Z')) /
        86_400_000);
    return Object.fromEntries(page.lines.map((l) => [
        l.label,
        l.notPlanned ??
            `${at(l.start)} ${l.places.startsAt} to ${at(l.end)} ${l.places.endsAt}: ${[
                name(l.resourceId),
                ...l.places.also.map((a) => `${name(a.resourceId)} ${String(a.seconds / H)}`),
            ].join(', ')}`,
    ]));
}
const lineOf = (page, recordId) => page.lines.find((l) => l.recordId === recordId);
/** What one person or machine does: `0: Weld 2`. */
const dayOf = (page, recordId) => page.rows
    .find((r) => r.recordId === recordId)
    .days.flatMap((d, n) => {
    const what = [
        ...d.work.map((x) => `${lineOf(page, x.recordId).label} ${String(x.seconds / H)}`),
        ...(d.other ? [`other ${String(d.other / H)}`] : []),
    ];
    return what.length ? [`${String(n)}: ${what.join(', ')}`] : [];
});
/** The people of the shop: three who can weld, and Dee. */
let crew;
const people = (w) => (crew ??= (async () => ({
    ann: await thing(w, 'person', 'Ann', { can_weld: true }),
    bob: await thing(w, 'person', 'Bob', { can_weld: true }),
    cem: await thing(w, 'person', 'Cem', { can_weld: true }),
    dee: await thing(w, 'person', 'Dee', { can_weld: false }),
}))());
(0, node_test_1.default)('welding waits for two who can weld, the booth and, for an hour, the helper', async () => {
    const w = await world();
    await clear(w);
    const { ann, bob, cem, dee } = await people(w);
    const [saw, mill, drill, booth] = await Promise.all(['Saw', 'Mill', 'Drill', 'Booth'].map((name) => thing(w, 'station', name)));
    const ids = [
        await work(w, 'job', 'Saw it', { hours_needed: '4', priority: '1' }, { station: saw, helper: ann }),
        await work(w, 'job', 'Mill it', { hours_needed: '3', priority: '1' }, { station: mill, helper: bob }),
        await work(w, 'job', 'Drill it', { hours_needed: '5', priority: '1' }, { station: drill, helper: cem }),
        await work(w, 'job', 'Weld', {
            hours_needed: '2',
            welder_hours: '2',
            helper_hours: '1',
            priority: '2',
        }, { station: booth, helper: dee }),
        // Dee is free again after her hour.
        await work(w, 'job', 'Deburr', { hours_needed: '1', priority: '3' }, { station: saw, helper: dee }),
    ];
    const page = await plan(w);
    // Bob is free at 11, Ann at 12, Cem at 13: Ann and Bob from 12 to 14.
    strict_1.default.deepEqual(table(page), {
        'Saw it': '0 08:00 to 0 12:00: Saw, Ann 4',
        'Mill it': '0 08:00 to 0 11:00: Mill, Bob 3',
        'Drill it': '0 08:00 to 0 13:00: Drill, Cem 5',
        Weld: '0 12:00 to 0 14:00: Booth, Ann 2, Bob 2, Dee 1',
        Deburr: '0 13:00 to 0 14:00: Saw, Dee 1',
    });
    strict_1.default.deepEqual(dayOf(page, dee), ['0: Weld 1, Deburr 1']);
    strict_1.default.deepEqual(dayOf(page, ann), ['0: Saw it 4, Weld 2']);
    strict_1.default.deepEqual(lineOf(page, ids[3]).places.also.map((a) => a.chosen), [true, true, false]);
    // Ann is away from now on: the next reading has Cem instead, from 13:00;
    // people work until 14:00, so the second hour is on Tuesday.
    const status = (which) => ({
        status: `${work_plan_shop_js_1.NS}:option.custom_person_status_${which}`,
    });
    await edit(w, 'person', ann, status('away'));
    const without = await plan(w);
    strict_1.default.equal(table(without).Weld, '0 13:00 to 1 09:00: Booth, Bob 2, Cem 2, Dee 1');
    strict_1.default.equal(table(without)['Saw it'], 'resourceDown');
    await edit(w, 'person', ann, status('ready'));
    // A name a person chooses stays: Cem, though Ann and Bob are free before.
    await press(w, 'job', 'give_up', ids[3]);
    open.delete(ids[3]);
    const named = await work(w, 'job', 'Weld by Cem', { hours_needed: '1', welder_hours: '1', priority: '2' }, { station: booth, welder_one: cem });
    const chosen = await plan(w);
    strict_1.default.equal(table(chosen)['Weld by Cem'], '0 13:00 to 0 14:00: Booth, Cem 1, Ann 1');
    strict_1.default.deepEqual(lineOf(chosen, named).places.heldBy, [cem]);
});
(0, node_test_1.default)('a piece in one go waits for the next shift, any other goes on over its end', async () => {
    const w = await world();
    await clear(w);
    const { ann } = await people(w);
    const booth = await thing(w, 'station', 'Booth two');
    const ids = [
        await work(w, 'job', 'First', { hours_needed: '4', priority: '1' }, { station: booth, helper: ann }),
        await work(w, 'job', 'Coat', { hours_needed: '3', priority: '2', in_one_go: true }, { station: booth, helper: ann }),
        // The booth alone has until 16:00.
        await work(w, 'job', 'Bake', { hours_needed: '6', priority: '3' }, { station: booth }),
        await work(w, 'job', 'Long', { hours_needed: '7', priority: '4', in_one_go: true }, { station: booth, helper: ann }),
    ];
    const page = await plan(w);
    strict_1.default.equal(page.lines.length, ids.length);
    strict_1.default.deepEqual(table(page), {
        First: '0 08:00 to 0 12:00: Booth two, Ann 4',
        Coat: '1 08:00 to 1 11:00: Booth two, Ann 3',
        Bake: '0 12:00 to 1 13:00: Booth two',
        Long: 'noWholeShift',
    });
});
(0, node_test_1.default)('three repairs, two lifts: the plan gives out the bays, and nothing is cut', async () => {
    const w = await world();
    await clear(w);
    const [tom, uwe, vic] = await Promise.all(['Tom', 'Uwe', 'Vic'].map((name) => thing(w, 'technician', name)));
    const [one, two] = [
        await thing(w, 'bay', 'Bay 1', { kind: lift }),
        await thing(w, 'bay', 'Bay 2', { kind: lift }),
    ];
    await thing(w, 'bay', 'Bay 3', {
        kind: `${work_plan_shop_js_1.NS}:option.custom_bay_kind_floor`,
    });
    const ids = [
        await work(w, 'repair', 'Van', { hours_needed: '6', bay_hours: '3', priority: '1' }, { technician: tom }),
        await work(w, 'repair', 'Truck', { hours_needed: '5', bay_hours: '5', priority: '2' }, { technician: uwe }),
        await work(w, 'repair', 'Car', { hours_needed: '4', bay_hours: '4', priority: '3' }, { technician: vic }),
        // No hours for a bay: none is needed.
        await work(w, 'repair', 'Radio', { hours_needed: '1', priority: '4' }, { technician: vic }),
    ];
    const page = await plan(w, repairs.revision);
    strict_1.default.deepEqual(table(page), {
        Van: '0 08:00 to 0 14:00: Tom, Bay 1 3',
        Truck: '0 08:00 to 0 13:00: Uwe, Bay 2 5',
        Car: '0 11:00 to 0 15:00: Vic, Bay 1 4',
        Radio: '0 08:00 to 0 09:00: Vic',
    });
    strict_1.default.deepEqual(dayOf(page, one), ['0: Van 3, Car 4']);
    strict_1.default.deepEqual(lineOf(page, ids[2]).places.heldBy, [one]);
    // Nothing of the other trade is on this page.
    strict_1.default.ok(!JSON.stringify(page).includes('Booth'));
    // A named bay is taken; it is down at the next reading.
    await edit(w, 'bay', two, {
        status: `${work_plan_shop_js_1.NS}:option.custom_bay_status_away`,
    });
    strict_1.default.equal(table(await plan(w, repairs.revision)).Truck, '0 11:00 to 0 16:00: Uwe, Bay 1 5');
    await edit(w, 'bay', two, {
        status: `${work_plan_shop_js_1.NS}:option.custom_bay_status_ready`,
    });
});
(0, node_test_1.default)('booked and hidden work holds people too: nobody is planned twice, and nothing is told', async () => {
    const w = await world();
    await clear(w);
    const { ann, bob, cem } = await people(w);
    const booth = await thing(w, 'station', 'Booth three');
    const [other, third] = [
        await thing(w, 'station', 'Theirs'),
        await thing(w, 'station', 'Third'),
    ];
    // Another company has Ann for its own work, 4 h; Bob is booked until 11.
    const theirs = await work(w, 'job', 'SECRET-JOB', { hours_needed: '4', priority: '1' }, { station: other, helper: ann }, w.companyB);
    const booker = await work(w, 'job', 'Booker', { hours_needed: '3', priority: '9' }, { station: third, helper: bob });
    const held = await w.world.invoke('custom_job_person_hold', {
        recordId: booker,
        expectedRevision: await revisionOf(w, 'job', booker),
        arguments: {
            resourceId: bob,
            quantity: '1',
            interval: {
                kind: 'time',
                start: `${MONDAY}T08:00`,
                end: `${MONDAY}T11:00`,
            },
        },
    });
    strict_1.default.equal(held.outcome, 'succeeded', JSON.stringify(held));
    const weld = await work(w, 'job', 'Weld', { hours_needed: '2', welder_hours: '2', priority: '5' }, { station: booth });
    const page = await plan(w);
    // Cem is free at 8, Bob at 11: Ann's four hours are "other work".
    strict_1.default.equal(table(page).Weld, '0 11:00 to 0 13:00: Booth three, Bob 2, Cem 2');
    // Cem was free before, only never two of them.
    strict_1.default.deepEqual([lineOf(page, weld).places.waited, lineOf(page, weld).places.heldBy], [true, []]);
    strict_1.default.deepEqual(dayOf(page, ann), ['0: other 4']);
    strict_1.default.deepEqual(dayOf(page, bob), ['0: Weld 2, Booker 3']);
    strict_1.default.equal(table(page).Booker, '0 08:00 to 0 11:00: Third, Bob 3');
    const sent = JSON.stringify(page);
    strict_1.default.ok(!sent.includes('SECRET-JOB') && !sent.includes(theirs));
    strict_1.default.ok(cem);
});
(0, node_test_1.default)('a plan of the same people alone counts the work on the machines, and names no machine', async () => {
    const w = await world();
    await clear(w);
    const { ann, bob } = await people(w);
    const booth = await thing(w, 'station', 'HIDDEN-BOOTH');
    await work(w, 'job', 'HIDDEN-JOB', { hours_needed: '4', priority: '1' }, { station: booth, helper: ann });
    const call = await work(w, 'visit', 'Call', { hours_needed: '3', priority: '2' }, { person: ann });
    const page = await plan(w, visits.revision);
    // Ann is at the booth until 12 and works until 14.
    strict_1.default.equal(table(page).Call, '0 12:00 to 1 09:00: Ann');
    strict_1.default.deepEqual(dayOf(page, ann), ['0: Call 2, other 4', '1: Call 1']);
    strict_1.default.equal(/HIDDEN-[A-Z]+/u.exec(JSON.stringify(page))?.[0] ?? 'no name', 'no name');
    strict_1.default.equal(page.rows.some((one) => one.recordId === booth), false);
    // The same hours stand in the plan of the jobs.
    strict_1.default.deepEqual(dayOf(await plan(w), ann), [
        '0: HIDDEN-JOB 4, other 2',
        '1: other 1',
    ]);
    // Nobody chosen: the plan gives it to one who can. Ann is at the booth and
    // Bob at the hall, so it is Cem.
    await work(w, 'job', 'HIDDEN-HALL', { hours_needed: '6', priority: '1' }, { station: await thing(w, 'station', 'Hall'), helper: bob });
    await press(w, 'visit', 'give_up', call);
    open.delete(call);
    const given = await work(w, 'visit', 'Any welder', { hours_needed: '2' }, {});
    const chosen = await plan(w, visits.revision);
    strict_1.default.equal(table(chosen)['Any welder'], '0 08:00 to 0 10:00: Cem');
    strict_1.default.equal(lineOf(chosen, given).places.chosen, true);
});
(0, node_test_1.default)('without the right to read the people there is no plan of the work they do', async () => {
    const w = await world();
    await clear(w);
    const { ann } = await people(w);
    const booth = await thing(w, 'station', 'Booth five');
    await work(w, 'job', 'Frame', { hours_needed: '1' }, { station: booth, helper: ann });
    const right = (on) => w.admin.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${on ? 'NULL' : 'statement_timestamp()'}
        WHERE permission_id=$1`, [`${work_plan_shop_js_1.NS}:permission.custom_person_read`]);
    strict_1.default.ok((await right(false)).rowCount);
    try {
        const answer = await plan(w).catch((error) => error);
        strict_1.default.ok(answer instanceof Error, 'a plan was shown');
        strict_1.default.equal(answer.name, 'SemanticQueryPolicyDeniedError');
    }
    finally {
        await right(true);
    }
    strict_1.default.equal(table(await plan(w)).Frame, '0 08:00 to 0 09:00: Booth five, Ann 1');
});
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
(0, node_test_1.default)('“Use these dates”: old and new are shown, one yes writes them, and a typed date stays', async () => {
    const w = await world();
    await clear(w);
    const { ann } = await people(w);
    const [one, two] = [
        await thing(w, 'station', 'Line one'),
        await thing(w, 'station', 'Line two'),
    ];
    // A takes Monday and Tuesday; B waits for it on another machine.
    const a = await work(w, 'job', 'A', { hours_needed: '12', due: MONDAY }, { station: one });
    const b = await work(w, 'job', 'B', { hours_needed: '10', planned_start: day(1) }, { station: two, waits_for: a, helper: ann });
    const c = await work(w, 'job', 'C', { hours_needed: '2' }, { station: two });
    const shown = await use(w, [a, b]);
    strict_1.default.deepEqual(read(shown).rows.map((r) => [r.label, r.start, r.end, r.spare]), [
        [
            'A',
            { from: null, to: MONDAY, stays: null },
            { from: null, to: day(1), stays: null },
            -1,
        ],
        [
            'B',
            { from: day(1), to: day(2), stays: 'typed' },
            { from: null, to: day(3), stays: null },
            null,
        ],
    ]);
    // Looking writes nothing.
    strict_1.default.deepEqual(await dates(w, 'job', a), [null, null]);
    const written = await use(w, [a, b], yesTo(shown));
    strict_1.default.equal(written.status, 'written', JSON.stringify(written));
    strict_1.default.deepEqual(await dates(w, 'job', a), [MONDAY, day(1)]);
    strict_1.default.deepEqual(await dates(w, 'job', b), [day(1), day(3)]);
    strict_1.default.deepEqual(await dates(w, 'job', c), [null, null]);
    // The due date a person typed is still there.
    strict_1.default.equal((await w.world.read('custom_job', a)).values[field('job', 'due')], MONDAY);
    // The same yes again finds other dates than it read, and writes nothing.
    const revision = await revisionOf(w, 'job', a);
    const again = await use(w, [a, b], yesTo(shown));
    strict_1.default.equal(again.status, 'changed');
    strict_1.default.equal(read(again).changes, 0);
    strict_1.default.equal(await revisionOf(w, 'job', a), revision);
    // A needs longer: the page says which written dates no longer fit, and the
    // plan's own dates may change; the one typed by hand never does.
    await edit(w, 'job', a, { hours_needed: '20' });
    const later = await plan(w);
    strict_1.default.deepEqual([a, b, c].map((x) => lineOf(later, x).written.fits), [false, false, true]);
    const more = await use(w, [a, b]);
    strict_1.default.deepEqual(read(more).rows.map((r) => [r.start.stays, r.end.stays, r.end.to]), [
        ['same', null, day(2)],
        ['typed', null, day(4)],
    ]);
    // Somebody types the end of A meanwhile: the yes read something else.
    await edit(w, 'job', a, { planned_end: day(9) });
    const meanwhile = await use(w, [a, b], yesTo(more));
    strict_1.default.equal(meanwhile.status, 'changed');
    strict_1.default.deepEqual(await dates(w, 'job', b), [day(1), day(3)]);
    strict_1.default.equal(read(meanwhile).rows[0].end.stays, 'typed');
    // Typed back to what the plan once wrote is still typed.
    await edit(w, 'job', a, { planned_end: day(1) });
    strict_1.default.equal(read(await use(w, [a])).rows[0].end.stays, 'typed');
    // Emptied by hand, it may be written.
    await edit(w, 'job', a, { planned_end: null });
    strict_1.default.equal((await use(w, [a, b], yesTo(await use(w, [a, b])))).status, 'written');
    strict_1.default.deepEqual(await dates(w, 'job', a), [MONDAY, day(2)]);
    strict_1.default.deepEqual(await dates(w, 'job', b), [day(1), day(4)]);
});
(0, node_test_1.default)('all of them or none, only with the right to edit, and only work one may see', async () => {
    const w = await world();
    await clear(w);
    const at = await thing(w, 'station', 'Line three');
    const a = await work(w, 'job', 'A', { hours_needed: '2' }, { station: at });
    const b = await work(w, 'job', 'B', { hours_needed: '2' }, { station: at });
    const theirs = await work(w, 'job', 'SECRET-JOB', { hours_needed: '2' }, { station: at }, w.companyB);
    const shown = await use(w, [a, b, theirs]);
    strict_1.default.deepEqual(read(shown).rows.map((r) => r.recordId), [a, b]);
    strict_1.default.ok(!JSON.stringify(shown).includes('SECRET-JOB'));
    // The second edit fails in the database: the first is gone with it.
    await w.admin
        .query(`CREATE FUNCTION public.stop_b() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.record_id = '${b}' THEN RAISE EXCEPTION 'stopped here'; END IF; RETURN NEW; END $$`);
    const release = await w.run('manager', async (v) => v.release.releaseId);
    const { rows } = await w.admin.query(`SELECT x->>'physicalTableName' AS t
       FROM jsonb_array_elements(north_star_internal.booking_projection($1,$2,$3,'storageTargetPayload')->'entities') x
      WHERE x->>'entityId' = $4`, [w.tenant, w.environment, release, (0, work_plan_shop_js_1.id)('entity', 'job')]);
    const tables = rows.map((r) => r.t);
    for (const t of tables)
        await w.admin.query(`CREATE TRIGGER stop_b BEFORE UPDATE ON north_star_module."${t}" FOR EACH ROW EXECUTE FUNCTION public.stop_b()`);
    try {
        const refused = await use(w, [a, b, theirs], yesTo(shown));
        strict_1.default.ok(refused.status === 'refused', JSON.stringify(refused));
        strict_1.default.equal(refused.label, 'B');
        // What the trigger above raised, and nothing else.
        strict_1.default.match(String(refused.error), /sqlstate=P0001/u);
        strict_1.default.deepEqual(await dates(w, 'job', a), [null, null]);
    }
    finally {
        for (const t of tables)
            await w.admin.query(`DROP TRIGGER stop_b ON north_star_module."${t}"`);
        await w.admin.query('DROP FUNCTION public.stop_b()');
    }
    // Without the right to edit nothing is offered and nothing is written.
    await (0, time_clock_world_js_1.memberships)(w, w.ben, []);
    try {
        const nobody = await use(w, [a, b], yesTo(shown), shop.revision, 'buyer').catch(() => ({ status: 'notAllowed' }));
        strict_1.default.equal(nobody.status, 'notAllowed');
        strict_1.default.deepEqual(await dates(w, 'job', a), [null, null]);
    }
    finally {
        await (0, time_clock_world_js_1.memberships)(w, w.ben, [null]);
    }
    strict_1.default.equal((await use(w, [a, b], yesTo(shown))).status, 'written');
    strict_1.default.deepEqual(await dates(w, 'job', b), [MONDAY, MONDAY]);
});
(0, node_test_1.default)('two people press at once: the dates are written once, and the other reads what stands', async () => {
    const w = await world();
    await clear(w);
    const at = await thing(w, 'station', 'Line four');
    const ids = [
        await work(w, 'job', 'A', { hours_needed: '2' }, { station: at }),
        await work(w, 'job', 'B', { hours_needed: '2' }, { station: at }),
    ];
    const shown = await use(w, ids);
    const both = await Promise.all([
        use(w, ids, yesTo(shown)),
        use(w, [...ids].reverse(), yesTo(shown), shop.revision, 'buyer'),
    ]);
    strict_1.default.deepEqual(both.map((one) => one.status).sort(), [
        'changed',
        'written',
    ]);
    for (const one of ids) {
        strict_1.default.deepEqual(await dates(w, 'job', one), [MONDAY, MONDAY]);
        // Made, accepted, dated: no third change.
        strict_1.default.equal(await revisionOf(w, 'job', one), 3);
    }
    // The same person twice, as with a double click: written once as well.
    await edit(w, 'job', ids[0], { planned_start: null });
    const next = await use(w, ids);
    const twice = await Promise.all([
        use(w, ids, yesTo(next)),
        use(w, ids, yesTo(next)),
    ]);
    strict_1.default.ok(twice.some((one) => one.status === 'written'));
    strict_1.default.ok(twice.every((one) => one.status !== 'refused'));
    strict_1.default.equal(await revisionOf(w, 'job', ids[0]), 5);
    // One presses both, another only the second, at the same moment, five times:
    // each ends with an answer, never with a lock that nobody gives back.
    for (let n = 0; n < 5; n += 1) {
        for (const one of ids)
            await edit(w, 'job', one, { planned_start: null, planned_end: null });
        const [all, second] = [
            await use(w, ids),
            await use(w, [ids[1]], null, shop.revision, 'buyer'),
        ];
        const answers = await Promise.all([
            use(w, ids, yesTo(all)),
            use(w, [ids[1]], yesTo(second), shop.revision, 'buyer'),
        ]);
        strict_1.default.ok(answers.some((one) => one.status === 'written'), JSON.stringify(answers));
        strict_1.default.ok(answers.every((one) => one.status !== 'refused'), JSON.stringify(answers));
        strict_1.default.deepEqual(await dates(w, 'job', ids[1]), [MONDAY, MONDAY]);
    }
});
(0, node_test_1.default)('two tabs at one moment: no repair gets its dates without what follows it', async () => {
    const w = await world();
    await clear(w);
    const tech = await thing(w, 'technician', 'Two tabs');
    for (let n = 0; n < 4; n += 1) {
        const [a, b, c] = [
            await work(w, 'repair', `Tab A${String(n)}`, { hours_needed: '1' }, { technician: tech }),
            await work(w, 'repair', `Tab B${String(n)}`, { hours_needed: '1' }, { technician: tech }),
            await work(w, 'repair', `Tab C${String(n)}`, { hours_needed: '1' }, { technician: tech }),
        ];
        const one = await use(w, [a, b], null, repairs.revision);
        const two = await use(w, [a, c], null, repairs.revision);
        const both = await Promise.all([
            use(w, [a, b], yesTo(one), repairs.revision),
            use(w, [a, c], yesTo(two), repairs.revision),
        ]);
        strict_1.default.deepEqual(both.map((x) => x.status).sort(), ['changed', 'written']);
        const handed = (await w.world.list(`${work_plan_shop_js_1.NS}:query.custom_handover_list`)).map((x) => x.values[field('handover', 'name')]);
        for (const [letter, recordId] of [
            ['A', a],
            ['B', b],
            ['C', c],
        ]) {
            const [start] = await dates(w, 'repair', recordId);
            strict_1.default.equal(handed.filter((name) => name === `Tab ${letter}${String(n)}`).length, start === null ? 0 : 1, `${letter} has ${start === null ? 'no date' : 'a date'}`);
        }
    }
});
(0, node_test_1.default)('50 repairs with a handover each, read and written in one press', async () => {
    const w = await world();
    await clear(w);
    const ids = [];
    for (let n = 0; n < 50; n += 1)
        ids.push(await work(w, 'repair', `Fifty ${String(n).padStart(2, '0')}`, { hours_needed: '1' }, { technician: await thing(w, 'technician', `Fifty ${String(n)}`) }));
    const timed = async (run) => {
        const from = performance.now();
        return [await run(), performance.now() - from];
    };
    const [shown, read50] = await timed(() => use(w, ids, null, repairs.revision));
    strict_1.default.equal(read(shown).follows.sentences.length, 50);
    const [written, wrote50] = await timed(() => use(w, ids, yesTo(shown), repairs.revision));
    strict_1.default.equal(written.status, 'written', JSON.stringify(written).slice(0, 900));
    console.log(`# 50 repairs and 50 handovers: read in ${read50.toFixed(0)} ms, written in ${wrote50.toFixed(0)} ms`);
    // One more than fits is refused before anything is worked out.
    strict_1.default.equal((await use(w, [...ids, (0, node_crypto_1.randomUUID)()], null, repairs.revision)).status, 'tooMany');
});
(0, node_test_1.default)('work that has begun keeps its start; only its end is compared and written', async () => {
    const w = await world();
    await clear(w);
    const at = await thing(w, 'station', 'Line five');
    const press12 = async (name) => {
        const recordId = await work(w, 'job', name, { hours_needed: '12' }, { station: at });
        strict_1.default.equal((await use(w, [recordId], yesTo(await use(w, [recordId])))).status, 'written');
        return recordId;
    };
    // By its stage: it goes on today, two weeks before its written start.
    const gate = await press12('Gate');
    strict_1.default.deepEqual(await dates(w, 'job', gate), [MONDAY, day(1)]);
    await press(w, 'job', 'start', gate);
    open.delete(gate);
    let line = lineOf(await plan(w), gate);
    strict_1.default.ok(line.start < MONDAY);
    strict_1.default.deepEqual([line.written.begun, line.written.fits], ['yes', false], 'its end is earlier now, and that is said');
    let shown = read(await use(w, [gate])).rows[0];
    strict_1.default.deepEqual([shown.start.stays, shown.end.stays], ['begun', null]);
    strict_1.default.equal((await use(w, [gate], yesTo(await use(w, [gate])))).status, 'written');
    strict_1.default.deepEqual(await dates(w, 'job', gate), [MONDAY, line.end]);
    // Everything goes to plan: nothing "no longer fits", whatever its start.
    strict_1.default.equal(lineOf(await plan(w), gate).written.fits, true);
    await press(w, 'job', 'finish', gate);
    // By a clock that runs, on work that nobody moved to "started".
    const rail = await press12('Rail');
    await w.clockIn(w.ana, 'custom_job', rail);
    line = lineOf(await plan(w), rail);
    strict_1.default.deepEqual([line.written.begun, line.written.fits], ['yes', true]);
    shown = read(await use(w, [rail])).rows[0];
    strict_1.default.deepEqual([shown.start.stays, shown.end.stays], ['begun', 'same']);
    await w.settle();
    // Without the right to its time nobody can tell: nothing is written.
    const right = (on) => w.admin.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${on ? 'NULL' : 'statement_timestamp()'}
        WHERE permission_id=$1`, [(0, time_clock_world_js_1.ENTRIES_PERMISSION)('custom_job')]);
    strict_1.default.ok((await right(false)).rowCount);
    try {
        line = lineOf(await plan(w), rail);
        strict_1.default.deepEqual([line.written.begun, line.written.fits], ['unseen', true]);
        const answer = read(await use(w, [rail]));
        strict_1.default.equal(answer.changes, 0);
        strict_1.default.deepEqual([answer.rows[0].start.stays, answer.rows[0].end.stays], ['timeUnseen', 'timeUnseen']);
    }
    finally {
        await right(true);
    }
    // Skid is started and has 8 of its 12 hours: who sees them reads that 4 are
    // left. Who does not would plan 12, so no end is compared or written.
    const skid = await press12('Skid');
    await press(w, 'job', 'start', skid);
    open.delete(skid);
    await w.clock('2031-05-06T08:00:00Z');
    await w.clockIn(w.ana, 'custom_job', skid);
    await w.clock('2031-05-06T16:00:00Z');
    await w.settle();
    await w.clock(null);
    const clocked = await use(w, [skid]);
    strict_1.default.equal(read(clocked).rows[0].end.stays, null);
    strict_1.default.equal((await use(w, [skid], yesTo(clocked))).status, 'written');
    const right4 = await dates(w, 'job', skid);
    strict_1.default.ok((await right(false)).rowCount);
    try {
        line = lineOf(await plan(w), skid);
        strict_1.default.ok(line.end > right4[1], 'all 12 hours are planned again');
        strict_1.default.deepEqual([line.written.begun, line.written.fits], ['unseen', true]);
        const answer = await use(w, [skid]);
        strict_1.default.equal(read(answer).changes, 0, 'an end that is right was replaced');
        strict_1.default.deepEqual([read(answer).rows[0].start.stays, read(answer).rows[0].end.stays], ['begun', 'timeUnseen']);
        await use(w, [skid], yesTo(answer));
        strict_1.default.deepEqual(await dates(w, 'job', skid), right4);
    }
    finally {
        await right(true);
        await press(w, 'job', 'finish', skid);
    }
});
(0, node_test_1.default)('a date handed on to one that decides a fee is never written, and says so', async () => {
    const w = await world();
    const tech = await thing(w, 'technician', 'Kim');
    const fan = await work(w, 'repair', 'Fan', { hours_needed: '8' }, { technician: tech });
    const shown = await use(w, [fan], null, repairs.revision);
    const written = await use(w, [fan], yesTo(shown), repairs.revision);
    strict_1.default.equal(written.status, 'written', JSON.stringify(written));
    const made = async (type) => (await w.world.list(`${work_plan_shop_js_1.NS}:query.custom_${type}_list`)).filter((r) => r.values[field(type, 'name')] === 'Fan').length;
    strict_1.default.equal(await made('pickup'), 0, 'the press made a fee');
    // Its start is handed on too, to a handover whose day decides nothing.
    strict_1.default.equal(await made('handover'), 1);
    const { start, end } = read(shown).rows[0];
    strict_1.default.deepEqual([start.stays, end.stays], [null, 'held']);
});
(0, node_test_1.default)('a date that decides an amount is never written, and says so; nor one in a closed stage', async () => {
    const w = await world();
    await clear(w);
    const { cem } = await people(w);
    // 90.00 for each day from Monday to its end, which the plan would write.
    const quote = await make(w, 'visit', {
        name: 'Survey',
        not_before: MONDAY,
        hours_needed: '8',
    }, { person: cem }, agent_world_js_1.COMPANY);
    const amount = async () => {
        const { values } = await w.world.read('custom_visit', quote);
        const now = values[field('visit', 'amount')];
        return now === null || now === undefined ? 'none' : String(Number(now));
    };
    const first = await use(w, [quote], null, visits.revision);
    strict_1.default.equal((await use(w, [quote], yesTo(first), visits.revision)).status, 'written');
    strict_1.default.equal(await amount(), 'none', 'the press made an amount');
    strict_1.default.deepEqual(read(first).rows[0].end, {
        from: null,
        to: day(1),
        stays: 'held',
    });
    await edit(w, 'visit', quote, { planned_start: null, planned_end: day(2) });
    strict_1.default.equal(await amount(), '180');
    const shown = await use(w, [quote], null, visits.revision);
    strict_1.default.deepEqual([read(shown).rows[0].start, read(shown).rows[0].end], [
        { from: null, to: MONDAY, stays: null },
        { from: day(2), to: day(1), stays: 'held' },
    ]);
    strict_1.default.equal((await use(w, [quote], yesTo(shown), visits.revision)).status, 'written');
    const after = (await w.world.read('custom_visit', quote)).values;
    strict_1.default.equal(after[field('visit', 'planned_start')], MONDAY);
    strict_1.default.equal(after[field('visit', 'planned_end')], day(2));
    strict_1.default.equal(await amount(), '180');
    // Ordered, a visit cannot be edited any more: nothing is offered for it.
    await edit(w, 'visit', quote, { planned_start: null });
    await press(w, 'visit', 'accept', quote);
    open.set(quote, ['visit', agent_world_js_1.COMPANY]);
    const closed = read(await use(w, [quote], null, visits.revision));
    strict_1.default.equal(closed.changes, 0);
    strict_1.default.equal(closed.rows[0].start.stays, 'closed');
});
(0, node_test_1.default)('what follows a repair follows its planned day with the same yes', async () => {
    const w = await world();
    await clear(w);
    const tech = await thing(w, 'technician', 'Zoe');
    const [a, b] = [
        await work(w, 'repair', 'Pump', { hours_needed: '8' }, { technician: tech }),
        await work(w, 'repair', 'Motor', { hours_needed: '8' }, { technician: tech }),
    ];
    const handed = async () => (await w.world.list(`${work_plan_shop_js_1.NS}:query.custom_handover_list`))
        .map((r) => [
        r.values[field('handover', 'name')],
        r.values[field('handover', 'day')],
    ])
        .filter(([name]) => name === 'Pump' || name === 'Motor')
        .sort();
    const shown = await use(w, [a, b], null, repairs.revision);
    strict_1.default.equal(read(shown).follows.sentences.length, 2);
    strict_1.default.deepEqual(await handed(), []);
    // Without having read what follows, nothing is written.
    const unread = await use(w, [a, b], { digest: read(shown).digest, follows: '' }, repairs.revision);
    strict_1.default.equal(unread.status, 'changed');
    strict_1.default.deepEqual(await dates(w, 'repair', a), [null]);
    const written = await use(w, [a, b], yesTo(shown), repairs.revision);
    strict_1.default.equal(written.status, 'written', JSON.stringify(written));
    strict_1.default.deepEqual(await handed(), [
        ['Motor', MONDAY],
        ['Pump', day(1)],
    ]);
    // Motor needs two days now: Pump and its handover move with one more yes.
    await edit(w, 'repair', b, { priority: '9' });
    await edit(w, 'repair', a, { priority: '1' });
    const moved = await use(w, [a, b], null, repairs.revision);
    const done = await use(w, [a, b], yesTo(moved), repairs.revision);
    strict_1.default.equal(done.status, 'written', JSON.stringify(done));
    strict_1.default.deepEqual(await handed(), [
        ['Motor', day(1)],
        ['Pump', MONDAY],
    ]);
});
(0, node_test_1.default)('by clicking through the pages: tick, read, write; the words of each', async () => {
    const w = await world();
    await clear(w);
    const { ann } = await people(w);
    const booth = await thing(w, 'station', 'Booth four');
    const weld = await work(w, 'job', 'Gate <A>', { hours_needed: '9', welder_hours: '1', due: MONDAY }, { station: booth, helper: ann });
    const { runtime } = w.world;
    const gateways = {
        queryGateway: runtime.queryGateway,
        operationGateway: runtime.operationGateway,
        operationMediation: runtime.operationMediation,
        workPlanDates: runtime.workPlanDates,
    };
    const url = `/?surface=${encodeURIComponent(shop.revision.surfaceId)}&date=${MONDAY}&days=7&${encodeURIComponent(`${work_plan_shop_js_1.NS}:parameter.custom_job_list_legal_entity_scope`)}=${agent_world_js_1.COMPANY}`;
    const open = (actor = 'manager') => runtime.entry.run((0, time_clock_world_js_1.headers)(actor), async (view) => (await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, url, gateways)).html);
    const send = (fields, sameOrigin = true) => runtime.entry.run((0, time_clock_world_js_1.headers)('manager'), (view) => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, url, fields, gateways, 'page', sameOrigin));
    const page = await open();
    strict_1.default.match(page, /Gate &lt;A&gt;/u);
    strict_1.default.match(page, /with Bob, 1 h \(chosen by the plan\)/u);
    strict_1.default.match(page, new RegExp(`Due Mon ${MONDAY}, planned Tue ${day(1)}`, 'u'));
    const pick = `planPick:${weld}`;
    strict_1.default.ok(page.includes(`name="${pick}"`));
    const review = await send({ [pick]: 'yes', planDates: 'review' });
    strict_1.default.equal(review.statusCode, 200);
    strict_1.default.match(review.html, new RegExp(`empty → <strong>Mon ${MONDAY}</strong>`, 'u'));
    strict_1.default.match(review.html, /Nothing is written yet/u);
    const hidden = Object.fromEntries([
        ...review.html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/gu),
    ].map((m) => [m[1], m[2]]));
    strict_1.default.equal(hidden[pick], 'yes');
    // Another site cannot press it.
    strict_1.default.equal((await send({ ...hidden, planDates: 'write' }, false)).statusCode, 403);
    strict_1.default.deepEqual(await dates(w, 'job', weld), [null, null]);
    const done = await send({ ...hidden, planDates: 'write' });
    strict_1.default.equal(done.statusCode, 200, done.html.slice(0, 1500));
    strict_1.default.match(done.html, /Written on 1 of them/u);
    strict_1.default.deepEqual(await dates(w, 'job', weld), [MONDAY, day(1)]);
    await edit(w, 'job', weld, { not_before: day(2) });
    strict_1.default.match(await open(), /Written dates that no longer fit/u);
});
(0, node_test_1.default)('200 pieces of work, each with two welders of ten and a helper, in under two seconds', async () => {
    const w = await world();
    await clear(w);
    const { dee } = await people(w);
    for (let n = 0; n < 7; n += 1)
        await thing(w, 'person', `Welder ${String(n)}`, { can_weld: true });
    const booths = [];
    for (let n = 0; n < 10; n += 1)
        booths.push(await thing(w, 'station', `Row ${String(n)}`));
    // Quotes are planned as well, and need no second press each.
    const made = [];
    for (let n = 0; n < 200; n += 1)
        made.push(await make(w, 'job', {
            name: `Piece ${String(n).padStart(3, '0')}`,
            not_before: MONDAY,
            hours_needed: String(1 + (n % 6)),
            welder_hours: String(1 + (n % 4)),
            ...(n % 5 ? {} : { helper_hours: '1' }),
            in_one_go: n % 3 === 0,
        }, { station: booths[n % 10], ...(n % 5 ? {} : { helper: dee }) }, agent_world_js_1.COMPANY));
    const times = [];
    let page = await plan(w);
    for (let n = 0; n < 5; n += 1) {
        const from = performance.now();
        page = await plan(w);
        times.push(performance.now() - from);
    }
    times.sort((a, b) => a - b);
    console.log(`# 200 pieces: median ${times[2].toFixed(0)} ms, slowest ${times[4].toFixed(0)} ms`);
    strict_1.default.ok(times[2] < 2000, `median ${times[2].toFixed(0)} ms`);
    const mine = new Set(made);
    const placed = page.lines.filter((l) => mine.has(l.recordId));
    strict_1.default.equal(placed.length, 200);
    strict_1.default.ok(placed.every((l) => l.notPlanned === null && l.places.also.length >= 2));
    // Nobody has more than a day holds, on any day shown.
    for (const row of page.rows)
        for (const one of row.days)
            strict_1.default.ok(one.work.reduce((sum, x) => sum + x.seconds, one.other) <= one.total, row.label);
});
