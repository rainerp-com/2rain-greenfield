"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-749 (estimate 150 s)
/**
 * CLOCKS-1 on PostgreSQL, a repair shop: the day starts with the first clock
 * on a job, End the day asks about a job's clock, a person names work that is
 * not written down, and corrected time keeps both clocks in agreement.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const app_server_js_1 = require("../../apps/web/src/app-server.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const my_time_js_1 = require("../helpers/my-time.js");
const time_lists_js_1 = require("../helpers/time-lists.js");
const as_saved_js_1 = require("../helpers/as-saved.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const clocks_fixture_js_1 = require("../helpers/clocks-fixture.js");
const clocks_world_js_1 = require("../helpers/clocks-world.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const time_totals_fixture_js_1 = require("../helpers/time-totals-fixture.js");
const time_correctors_js_1 = require("../helpers/time-correctors.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
let shared;
const world = () => (shared ??= (0, clocks_world_js_1.clocksWorld)('clocks-repair', (0, clocks_fixture_js_1.releaseOf)((0, time_lists_js_1.withTimeLists)((() => {
    const authored = (0, clocks_fixture_js_1.repairAuthored)();
    (0, as_saved_js_1.placeButtons)([line_host_fixture_js_1.JOB, 'clockInNamed'])(authored);
    return authored;
})()))));
let number = 0;
async function task({ w }, job, name) {
    const recordId = (0, node_crypto_1.randomUUID)();
    const made = await w.world.invoke(`${line_host_fixture_js_1.TASK}_create`, {
        recordId,
        legalEntityId: agent_world_js_1.COMPANY,
        values: {
            [(0, clocks_world_js_1.field)(line_host_fixture_js_1.TASK, 'line_number')]: String((number += 1)),
            [(0, clocks_world_js_1.field)(line_host_fixture_js_1.TASK, 'description')]: name,
        },
        relations: { [line_host_fixture_js_1.TASK_PARENT]: job },
    });
    strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return recordId;
}
(0, node_test_1.default)('the first clock on a job starts the day at the same minute, once; day 8.50, jobs 7.25, 1.25 between', async () => {
    const c = await world();
    const { w, days, stop } = c;
    const job = await w.record(line_host_fixture_js_1.JOB, 'Rebuild the pump');
    const [first, second] = [
        await task(c, job, 'Strip it'),
        await task(c, job, 'New seal'),
    ];
    const day = '2031-05-06';
    await w.clock((0, clocks_world_js_1.at)(day, '08:00'));
    const key = (0, node_crypto_1.randomUUID)();
    await w.clockIn(w.ana, line_host_fixture_js_1.TASK, first, key);
    strict_1.default.deepEqual(await days(w.ana, day), [[`${day} 08:00`, null]]);
    // The same press again answers as before and starts nothing.
    await w.clock((0, clocks_world_js_1.at)(day, '08:01'));
    await w.clockIn(w.ana, line_host_fixture_js_1.TASK, first, key);
    strict_1.default.equal((await days(w.ana, day)).length, 1);
    await w.clock((0, clocks_world_js_1.at)(day, '12:00'));
    await stop(w.ana, false);
    await w.clock((0, clocks_world_js_1.at)(day, '13:15'));
    await w.clockIn(w.ana, line_host_fixture_js_1.TASK, second);
    strict_1.default.deepEqual(await days(w.ana, day), [[`${day} 08:00`, null]]);
    // End the day asks: nothing ends without her yes.
    await w.clock((0, clocks_world_js_1.at)(day, '16:30'));
    strict_1.default.deepEqual(await stop(w.ana, true), {
        refused: 'timeClock.jobRunning',
    });
    strict_1.default.equal((await c.entryRows(w.ana)).filter((one) => one.state === 'open').length, 2, 'a clock ended although she was only asked');
    strict_1.default.ok(!('refused' in (await stop(w.ana, true, true))));
    const rows = await c.entryRows(w.ana);
    strict_1.default.deepEqual(rows.map(({ is_day, from, to }) => [is_day, from, to]), [
        [true, `${day} 08:00`, `${day} 16:30`],
        [false, `${day} 08:00`, `${day} 12:00`],
        [false, `${day} 13:15`, `${day} 16:30`],
    ]);
    const mine = await w.run('manager', (view) => (0, my_time_js_1.myTime)(w.world.runtime, view));
    const [today] = mine.days;
    strict_1.default.equal(today.title, `Ana Ruiz ${day}`);
    strict_1.default.deepEqual([today.hours, today.onJobs], [8.5, 7.25], 'the time between two jobs is not told right');
    const { shown } = await c.read('manager', line_host_fixture_js_1.JOB, job);
    strict_1.default.equal(shown[line_host_fixture_js_1.JOB_LINES], '7.25');
    // A later clock that day starts no second day.
    await w.clock((0, clocks_world_js_1.at)(day, '18:00'));
    await w.clockIn(w.ana, line_host_fixture_js_1.TASK, first);
    strict_1.default.equal((await days(w.ana, day)).length, 1, 'the day started twice');
    await w.clock((0, clocks_world_js_1.at)(day, '18:15'));
    await stop(w.ana, false);
});
(0, node_test_1.default)('who may not add a day cannot clock in on a job either: told so, and nothing is left behind', async () => {
    const c = await world();
    const { w } = c;
    const job = await w.record(line_host_fixture_js_1.JOB, 'Without the right');
    const line = await task(c, job, 'Look at it');
    await w.clock((0, clocks_world_js_1.at)('2031-05-07', '08:00'));
    const { rowCount } = await w.admin.query('UPDATE platform.current_policy_permission_grants SET revoked_at=statement_timestamp() WHERE revoked_at IS NULL AND permission_id=$1', [`${agent_world_js_1.NS}:permission.${clocks_fixture_js_1.DAY}_create`]);
    strict_1.default.ok(rowCount, 'no such right was taken away');
    try {
        const said = await (0, time_clock_world_js_1.outcome)(w.clockIn(w.ben, line_host_fixture_js_1.TASK, line));
        strict_1.default.notEqual(said, 'succeeded', 'the job was clocked without the day');
        strict_1.default.match(said, /Clock in was not recorded, because it also starts your day on a new Work day record.*You need permission to add one and to start the day\. Nothing was changed\./u);
        strict_1.default.equal((await c.entryRows(w.ben)).length, 0);
    }
    finally {
        await w.admin.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1', [`${agent_world_js_1.NS}:permission.${clocks_fixture_js_1.DAY}_create`]);
    }
});
(0, node_test_1.default)('a person names what they do: one task with that text, without a second press making another', async () => {
    const c = await world();
    const { w } = c;
    const job = await w.record(line_host_fixture_js_1.JOB, 'Odd noises');
    await task(c, job, 'Known work');
    await w.clock((0, clocks_world_js_1.at)('2031-05-08', '09:00'));
    const key = (0, node_crypto_1.randomUUID)();
    const done = await c.name(w.ana, line_host_fixture_js_1.TASK, job, '  Hunt the rattle ', key);
    strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    await c.name(w.ana, line_host_fixture_js_1.TASK, job, 'Hunt the rattle', key);
    const line = done.opened.recordId;
    const { ended } = await c.read('manager', line_host_fixture_js_1.TASK, line);
    strict_1.default.equal(ended[(0, clocks_world_js_1.field)(line_host_fixture_js_1.TASK, 'description')], 'Hunt the rattle');
    const running = (await c.entryRows(w.ana)).filter((one) => one.state === 'open');
    strict_1.default.deepEqual(running.map((one) => [one.is_day, one.from]), [
        [true, '2031-05-08 09:00'],
        [false, '2031-05-08 09:00'],
    ]);
    strict_1.default.equal(running[1].record_id, line);
    // Clocked in already: the second name is refused, and no task stays.
    strict_1.default.match(await (0, time_clock_world_js_1.outcome)(c.name(w.ana, line_host_fixture_js_1.TASK, job, 'Something else')), /timeClock\.alreadyClockedIn/u);
    strict_1.default.match(await (0, time_clock_world_js_1.outcome)(c.name(w.ben, line_host_fixture_js_1.TASK, job, '   ')), /timeClock\.workUnnamed/u);
    strict_1.default.match(await (0, time_clock_world_js_1.outcome)(c.name(w.ben, line_host_fixture_js_1.TASK, 'no-record', 'On nothing')), /timeClock\.endpointUnavailable/u);
    strict_1.default.match(await (0, time_clock_world_js_1.outcome)(c.name(w.ben, line_host_fixture_js_1.TASK, (0, node_crypto_1.randomUUID)(), 'On nothing')), /timeClock\.endpointUnavailable/u);
    // A record of a company he does not work in: nothing is made there.
    const theirs = await w.record(line_host_fixture_js_1.JOB, 'Of the other company', w.companyB);
    await (0, time_clock_world_js_1.memberships)(w, w.ben, [agent_world_js_1.COMPANY]);
    strict_1.default.match(await (0, time_clock_world_js_1.outcome)(c.name(w.ben, line_host_fixture_js_1.TASK, theirs, 'Not mine')), /it also opens a Tasks record and that was refused\. You need permission to add one/u);
    await (0, time_clock_world_js_1.memberships)(w, w.ben, [null]);
    const lines = await w.world.list(`${agent_world_js_1.NS}:query.${line_host_fixture_js_1.TASK}_list`, {
        parentScope: { recordId: job, relationId: line_host_fixture_js_1.TASK_PARENT },
    });
    strict_1.default.equal(lines.length, 2, 'a refused clock left a task behind');
    await w.clock((0, clocks_world_js_1.at)('2031-05-08', '09:45'));
    await c.stop(w.ana, true, true);
});
(0, node_test_1.default)('a forgotten clock is not summed for ever, and a forgotten day is asked about before the next job', async () => {
    const c = await world();
    const { w } = c;
    const job = await w.record(line_host_fixture_js_1.JOB, 'Left running');
    const line = await task(c, job, 'Test run');
    await w.clock((0, clocks_world_js_1.at)('2031-05-09', '08:00'));
    await w.clockIn(w.ana, line_host_fixture_js_1.TASK, line);
    await w.clock((0, clocks_world_js_1.at)('2031-05-09', '20:00'));
    strict_1.default.equal((await c.read('manager', line_host_fixture_js_1.JOB, job)).shown[line_host_fixture_js_1.JOB_LINES], '12.00');
    await w.clock((0, clocks_world_js_1.at)('2031-05-09', '20:01'));
    const late = await c.read('manager', line_host_fixture_js_1.JOB, job);
    strict_1.default.equal(late.shown[line_host_fixture_js_1.JOB_LINES], '0.00', 'a forgotten clock is summed on');
    strict_1.default.deepEqual(late.record.runningTime[line_host_fixture_js_1.JOB_LINES], {
        clocks: 0,
        hours: '0.00',
        with: '0.00',
        forgotten: 1,
        afterHours: 12,
    });
    // She stops the job, not the day; the next morning the day is asked about.
    await c.stop(w.ana, false);
    await w.clock((0, clocks_world_js_1.at)('2031-05-10', '08:00'));
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.clockIn(w.ana, line_host_fixture_js_1.TASK, line)), 'timeClock.dayLeftOpen');
    await c.stop(w.ana, true);
    await w.clockIn(w.ana, line_host_fixture_js_1.TASK, line);
    strict_1.default.deepEqual(await c.days(w.ana, '2031-05-10'), [
        ['2031-05-10 08:00', null],
    ]);
    await w.clock((0, clocks_world_js_1.at)('2031-05-10', '08:30'));
    await c.stop(w.ana, true, true);
});
(0, node_test_1.default)('one moment for a whole page: a later read of the same snapshot counts the running clock to the same second', async () => {
    const c = await world();
    const { w } = c;
    const job = await w.record(line_host_fixture_js_1.JOB, 'One moment');
    const line = await task(c, job, 'Slow page');
    await w.clock((0, clocks_world_js_1.at)('2031-05-12', '08:00'));
    await w.clockIn(w.ana, line_host_fixture_js_1.TASK, line);
    await w.clock((0, clocks_world_js_1.at)('2031-05-12', '08:30'));
    const seen = await w.run('manager', (view) => w.world.runtime.readSnapshot(async () => {
        const list = (await c.readIn(view, line_host_fixture_js_1.TASK, line)).shown;
        await w.clock((0, clocks_world_js_1.at)('2031-05-12', '09:00'));
        const total = (await c.readIn(view, line_host_fixture_js_1.JOB, job)).shown;
        return [list[(0, clocks_world_js_1.field)(line_host_fixture_js_1.TASK, 'actual_hours')], total[line_host_fixture_js_1.JOB_LINES]];
    }));
    strict_1.default.deepEqual(seen, ['0.50', '0.50'], 'a list and its total disagree');
    strict_1.default.equal((await c.read('manager', line_host_fixture_js_1.JOB, job)).shown[line_host_fixture_js_1.JOB_LINES], '1.00');
    await c.stop(w.ana, true, true);
});
(0, node_test_1.default)('corrected time moves both clocks where they began or ended together, else it is refused, for whoever may correct both', async () => {
    const c = await world();
    const { w, correct } = c;
    const job = await w.record(line_host_fixture_js_1.JOB, 'Put right');
    const line = await task(c, job, 'Pump test');
    const day = '2031-05-13';
    const clock = async (from, to) => {
        await w.clock((0, clocks_world_js_1.at)(day, from));
        await w.clockIn(w.ben, line_host_fixture_js_1.TASK, line);
        await w.clock((0, clocks_world_js_1.at)(day, to));
    };
    await clock('08:00', '12:00');
    await c.stop(w.ben, false);
    await clock('13:15', '16:30');
    await c.stop(w.ben, true, true);
    await w.clock((0, clocks_world_js_1.at)(day, '20:00'));
    const rows = async () => (await c.entryRows(w.ben)).filter((one) => one.from >= day);
    const entry = async (nth) => {
        const one = (await rows()).filter((row) => !row.is_day)[nth];
        return { entryId: one.entry_id, entryRevision: one.revision };
    };
    const spans = async () => (await rows()).map(({ from, to }) => [from.slice(11), to.slice(11)]);
    const to = (from, until) => ({
        startedAt: `${day}T${from}`,
        endedAt: `${day}T${until}`,
    });
    const onlyJobs = await (0, time_correctors_js_1.nameFor)(w, w.ana, [line_host_fixture_js_1.TASK]);
    const early = async () => (0, time_clock_world_js_1.outcome)(correct(w.ana, line_host_fixture_js_1.TASK, line, 'correct', {
        ...(await entry(0)),
        ...to('07:30', '12:00'),
    }));
    strict_1.default.equal(await early(), 'timeClock.dayNotYours', 'a day was corrected without the right to correct days');
    strict_1.default.deepEqual((await spans())[0], ['08:00', '16:30'], 'half was moved');
    await onlyJobs();
    await (0, time_correctors_js_1.nameFor)(w, w.ana, [line_host_fixture_js_1.TASK, clocks_fixture_js_1.DAY]);
    strict_1.default.equal(await early(), 'succeeded');
    strict_1.default.deepEqual(await spans(), [
        ['07:30', '16:30'],
        ['07:30', '12:00'],
        ['13:15', '16:30'],
    ]);
    // The last job and the day ended together: both end at five.
    await correct(w.ana, line_host_fixture_js_1.TASK, line, 'correct', {
        ...(await entry(1)),
        ...to('13:15', '17:00'),
    });
    strict_1.default.deepEqual((await spans())[0], ['07:30', '17:00']);
    // Time outside the day is refused; so is a day cut under its jobs.
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(correct(w.ana, line_host_fixture_js_1.TASK, line, 'add', {
        workerRecordId: w.ben.worker,
        ...to('17:30', '18:00'),
    })), 'timeClock.outsideDay');
    const own = (await rows()).find((one) => one.is_day);
    const whole = { entryId: own.entry_id, entryRevision: own.revision };
    for (const [act, times] of [
        ['correct', to('08:00', '17:00')],
        ['remove', {}],
    ])
        strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(correct(w.ana, clocks_fixture_js_1.DAY, own.record_id, act, { ...whole, ...times })), 'timeClock.dayHasJobs');
    // Both corrections are on record with their reason, and so is the day's.
    const { rows: told } = await w.admin.query("SELECT count(*)::integer AS n FROM platform.time_entry_revisions WHERE tenant_id=$1 AND entry_id=$2 AND cause='correct' AND reason='Wrong button'", [w.tenant, own.entry_id]);
    strict_1.default.equal(told[0].n, 2);
    // While the day still runs its start moves, and it runs on.
    await w.clock((0, clocks_world_js_1.at)('2031-05-16', '08:00'));
    await w.clockIn(w.ben, line_host_fixture_js_1.TASK, line);
    await w.clock((0, clocks_world_js_1.at)('2031-05-16', '10:00'));
    await c.stop(w.ben, false);
    const [open, first] = (await c.entryRows(w.ben)).filter((one) => one.from >= '2031-05-16');
    await correct(w.ana, line_host_fixture_js_1.TASK, line, 'correct', {
        entryId: first.entry_id,
        entryRevision: first.revision,
        startedAt: '2031-05-16T07:45',
        endedAt: '2031-05-16T10:00',
    });
    strict_1.default.deepEqual(await c.days(w.ben, '2031-05-16'), [
        ['2031-05-16 07:45', null],
    ]);
    strict_1.default.equal(open.is_day, true);
    await c.stop(w.ben, true);
});
(0, node_test_1.default)('an action that clocks the person in on the task it names starts their day too', async () => {
    const c = await world();
    const { w } = c;
    const job = await w.record(line_host_fixture_js_1.JOB, 'Tuesday round');
    const line = await task(c, job, 'Paint the frame');
    await w.clock((0, clocks_world_js_1.at)('2031-05-14', '08:00'));
    const visit = (0, node_crypto_1.randomUUID)();
    const made = await w.world.invoke(`${line_host_fixture_js_1.VISIT}_create`, {
        recordId: visit,
        legalEntityId: agent_world_js_1.COMPANY,
        values: { [(0, clocks_world_js_1.field)(line_host_fixture_js_1.VISIT, 'name')]: 'Tuesday' },
        relations: { [`${agent_world_js_1.NS}:relation.${line_host_fixture_js_1.VISIT}_task`]: line },
    });
    strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
    const { operationGateway, operationMediation } = w.world.runtime;
    const operationId = `${agent_world_js_1.NS}:operation.${line_host_fixture_js_1.VISIT}_action_go`;
    const reviewed = await w.run('manager', (view) => operationGateway.prepareMoveReview(view, operationMediation.issueInvocation(view, 'UI'), operationId, visit, agent_world_js_1.COMPANY));
    strict_1.default.ok(reviewed.grant, JSON.stringify(reviewed.review));
    strict_1.default.equal((await c.days(w.ana, '2031-05-14')).length, 0, 'reading the review started a day');
    const done = await w.run('manager', (view) => operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input: reviewed.input ?? null,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        confirmationGrant: reviewed.grant ?? null,
    }, operationMediation.issueInvocation(view, 'UI')));
    strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    strict_1.default.deepEqual(await c.days(w.ana, '2031-05-14'), [
        ['2031-05-14 08:00', null],
    ]);
    await w.clock((0, clocks_world_js_1.at)('2031-05-14', '09:00'));
    await c.stop(w.ana, true, true);
});
(0, node_test_1.default)('by the pages: she says what she does on the job, the page counts the clock, and End the day asks', async () => {
    const c = await world();
    const { w } = c;
    const job = await w.record(line_host_fixture_js_1.JOB, 'On the page');
    await w.clock((0, clocks_world_js_1.at)('2031-05-15', '08:00'));
    const server = (0, app_server_js_1.createSurfaceRuntimeServer)(w.world.runtime.entry, {
        queryGateway: w.world.runtime.queryGateway,
        operationGateway: w.world.runtime.operationGateway,
        operationMediation: w.world.runtime.operationMediation,
        timeClock: w.world.runtime.timeClock,
        stepButtons: w.world.runtime.stepButtons,
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const origin = `http://127.0.0.1:${String(server.address().port)}`;
    const who = (0, time_clock_world_js_1.headers)('manager').headers;
    let cookie = '';
    const get = async (path) => {
        const response = await fetch(new URL(path, origin), {
            headers: {
                ...who,
                cookie: [who.cookie, cookie].filter(Boolean).join('; '),
            },
        });
        cookie = '';
        const html = await response.text();
        strict_1.default.equal(response.status, 200, html.slice(0, 600));
        return html;
    };
    /** Presses a form of the page as a browser does. */
    const press = async (form, typed = {}) => {
        const hidden = [
            ...form.matchAll(/type="hidden" name="([^"]+)" value="([^"]*)"/gu),
        ].map(([, name, value]) => [name, value.replaceAll('&amp;', '&')]);
        const response = await fetch(new URL(/action="([^"]+)"/u.exec(form)[1], origin), {
            method: 'POST',
            redirect: 'manual',
            headers: {
                ...who,
                origin,
                'sec-fetch-site': 'same-origin',
                'content-type': 'application/x-www-form-urlencoded',
            },
            body: new URLSearchParams({ ...Object.fromEntries(hidden), ...typed }),
        });
        cookie = response.headers.getSetCookie()[0]?.split(';')[0] ?? '';
        return response;
    };
    const formOf = (html, mark) => [...html.matchAll(/<form.*?<\/form>/gsu)]
        .map(([form]) => form)
        .find((form) => mark.test(form)) ?? strict_1.default.fail(`no form ${mark.source}`);
    const at0 = new URL('/', origin);
    at0.searchParams.set('surface', `${agent_world_js_1.NS}:surface.${line_host_fixture_js_1.JOB}_detail`);
    at0.searchParams.set('record', job);
    at0.searchParams.set((0, time_totals_fixture_js_1.GET_SCOPE)(line_host_fixture_js_1.JOB), agent_world_js_1.COMPANY);
    const page = `${at0.pathname}${at0.search}`;
    try {
        const button = (0, engine_press_js_1.placedButton)('clockInNamed', line_host_fixture_js_1.JOB, 'detail');
        const http = (0, engine_press_js_1.engineHttp)(origin, who);
        strict_1.default.match(await get(page), new RegExp(`value="${button}"`, 'u'));
        const asked0 = await http.open(page, button);
        strict_1.default.match(asked0.html, /It is added to Tasks without a price: nothing charges it until/u);
        const said = (text) => http.review(page, button, { type: `${agent_world_js_1.NS}:entity.${line_host_fixture_js_1.TASK}`, text });
        const refused = await said(' ');
        strict_1.default.equal(refused.status, 422);
        strict_1.default.match(refused.html, /Fill in “What do you do\?”/u);
        const review = await said('Free the bolt');
        strict_1.default.doesNotMatch(await get(page), /Clocked in · Free the bolt/u);
        const yes = (0, engine_press_js_1.engineForm)(review.html, 'review');
        const added = async () => (await w.admin.query('SELECT 1 FROM platform.semantic_operation_receipts WHERE action_id=$1', [`${agent_world_js_1.NS}:operation.${line_host_fixture_js_1.TASK}_create`])).rowCount;
        const before = await added();
        // The same form twice: one record and one clock.
        for (const press of [1, 2]) {
            const pressed = await http.post(page, yes);
            strict_1.default.match(pressed.html, / data-step-done/u, `${String(press)} ${pressed.html.slice(0, 600)}`);
        }
        strict_1.default.equal((await added()) - before, 1);
        await w.clock((0, clocks_world_js_1.at)('2031-05-15', '08:30'));
        const shown = await get(page);
        strict_1.default.match(shown, /Clocked in · Free the bolt/u);
        strict_1.default.match(shown, /Your day · Ana Ruiz 2031-05-15/u);
        strict_1.default.match(shown, /0\.50 · With a clock still running \(0\.50 so far\)\. What is billed, paid or booked counts 0\.00\./u);
        const end = (html) => formOf(html, />End the day/u);
        strict_1.default.equal((await press(end(shown))).status, 303);
        const asked = await get(page);
        strict_1.default.match(asked, /still has a clock running on a job/u);
        strict_1.default.match(end(asked), /End the day and the clock on Free the bolt/u);
        strict_1.default.equal((await press(end(asked))).status, 303);
        const after = await get(page);
        strict_1.default.doesNotMatch(after, /data-time-clock-entry/u);
        strict_1.default.doesNotMatch(after, /still running/u);
    }
    finally {
        await new Promise((resolve) => server.close(resolve));
    }
});
