"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-628 (estimate 150 s)
/**
 * OPENED-FILLS-1 on PostgreSQL, PROOF-3 row (4): the owner says that time on a
 * job goes on its tasks while one is open. The clock of the job then asks
 * which one, and the writer refuses a clock on the job itself; without an
 * open task the job takes time as before. A task that is a record of its own
 * and links to the job is asked in `proof3-long-run`.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const app_server_js_1 = require("../../apps/web/src/app-server.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const clock_stages_fixture_js_1 = require("../helpers/clock-stages-fixture.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const time_totals_fixture_js_1 = require("../helpers/time-totals-fixture.js");
const base = (0, time_totals_fixture_js_1.readApp)();
const authored = (0, line_host_fixture_js_1.applied)(base, [
    ...(0, line_host_fixture_js_1.lineHostChain)(base),
    clock_stages_fixture_js_1.TASK_DONE,
    (0, clock_stages_fixture_js_1.clockStages)(line_host_fixture_js_1.JOB_ID, line_host_fixture_js_1.TASK_ID, [
        (0, clock_stages_fixture_js_1.stageOf)(line_host_fixture_js_1.TASK, 'to_do'),
        (0, clock_stages_fixture_js_1.stageOf)(line_host_fixture_js_1.TASK, 'doing'),
    ]),
]);
authored.package = base.package;
let shared;
const world = () => (shared ??= (async () => {
    const w = await (0, time_clock_world_js_1.timeWorld)('clock-open-work', (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, index_js_1.customPermissionBindings)(authored)));
    await w.link(w.ana);
    return w;
})());
let number = 0;
async function task(w, job, name) {
    const recordId = (0, node_crypto_1.randomUUID)();
    const made = await w.world.invoke(`${line_host_fixture_js_1.TASK}_create`, {
        recordId,
        legalEntityId: agent_world_js_1.COMPANY,
        values: {
            [`${agent_world_js_1.NS}:field.${line_host_fixture_js_1.TASK}_line_number`]: String((number += 1)),
            [`${agent_world_js_1.NS}:field.${line_host_fixture_js_1.TASK}_description`]: name,
        },
        relations: { [line_host_fixture_js_1.TASK_PARENT]: job },
    });
    strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return recordId;
}
const skip = (w, recordId) => (0, time_clock_world_js_1.outcome)(w.world.invoke(`${line_host_fixture_js_1.TASK}_action_skip_task`, {
    recordId,
    expectedRevision: 1,
}));
const entriesOn = async (w, recordId) => (await w.heads()).filter((head) => head.record_id === recordId).length;
const ASKS = 'timeClock.workOpen';
/** The page of a job, as a person reads it. */
async function reading(w, run) {
    const server = (0, app_server_js_1.createSurfaceRuntimeServer)(w.world.runtime.entry, {
        queryGateway: w.world.runtime.queryGateway,
        operationGateway: w.world.runtime.operationGateway,
        operationMediation: w.world.runtime.operationMediation,
        timeClock: w.world.runtime.timeClock,
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    try {
        await run(async (recordId) => {
            const at = new URL('/', `http://127.0.0.1:${String(server.address().port)}`);
            at.searchParams.set('surface', `${agent_world_js_1.NS}:surface.${line_host_fixture_js_1.JOB}_detail`);
            at.searchParams.set('record', recordId);
            at.searchParams.set((0, time_totals_fixture_js_1.GET_SCOPE)(line_host_fixture_js_1.JOB), agent_world_js_1.COMPANY);
            const response = await fetch(at, (0, time_clock_world_js_1.headers)('manager'));
            const html = await response.text();
            strict_1.default.equal(response.status, 200, html.slice(0, 800));
            return html;
        });
    }
    finally {
        await new Promise((resolve) => server.close(resolve));
    }
}
(0, node_test_1.default)('while a task is open the job takes no clock and its page asks which task; the task takes it', async () => {
    const w = await world();
    const job = await w.record(line_host_fixture_js_1.JOB, 'O-ONE');
    const other = await w.record(line_host_fixture_js_1.JOB, 'O-OTHER');
    const paint = await task(w, job, 'Paint');
    const weld = await task(w, job, 'Weld');
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.clockIn(w.ana, line_host_fixture_js_1.JOB, job)), ASKS);
    strict_1.default.equal(await entriesOn(w, job), 0, 'a refusal wrote time');
    await reading(w, async (page) => {
        const asked = await page(job);
        strict_1.default.match(asked, /data-clock-ask><p>Time on this Job goes on its Tasks while one is open\. Which one do you work on\?/u);
        for (const [id, name] of [
            [paint, 'Paint'],
            [weld, 'Weld'],
        ])
            strict_1.default.match(asked, new RegExp(`record=${id}[^"]*">${name}</a>`, 'u'));
        strict_1.default.doesNotMatch(asked, /Clock in as/u, 'offers what is refused');
        // Tasks of one job say nothing of another.
        strict_1.default.match(await page(other), /Clock in as Ana Ruiz/u);
        // One is done: only the open one is named; both done: the job itself.
        strict_1.default.equal(await skip(w, paint), 'succeeded');
        const one = await page(job);
        strict_1.default.match(one, /data-clock-ask/u);
        strict_1.default.doesNotMatch(one.slice(one.indexOf('data-clock-ask')).split('</ul>')[0], /Paint/u);
        const entry = await w.clockIn(w.ana, line_host_fixture_js_1.TASK, weld);
        strict_1.default.equal(entry.state, 'open');
        await w.clockOut(w.ana, line_host_fixture_js_1.TASK, weld, String(entry.entryId), 1);
        strict_1.default.equal(await skip(w, weld), 'succeeded');
        const free = await page(job);
        strict_1.default.doesNotMatch(free, /data-clock-ask/u);
        strict_1.default.match(free, /Clock in as Ana Ruiz/u);
    });
    const own = await w.clockIn(w.ana, line_host_fixture_js_1.JOB, job);
    await w.clockOut(w.ana, line_host_fixture_js_1.JOB, job, String(own.entryId), 1);
    strict_1.default.deepEqual([await entriesOn(w, job), await entriesOn(w, weld)], [1, 1]);
});
(0, node_test_1.default)('a clock that runs on the job when a task is added runs on, answers the same press again, and can be stopped', async () => {
    const w = await world();
    const job = await w.record(line_host_fixture_js_1.JOB, 'O-RUNS');
    const key = (0, node_crypto_1.randomUUID)();
    const first = await w.clockIn(w.ana, line_host_fixture_js_1.JOB, job, key);
    await task(w, job, 'Extra work');
    const again = await w.clockIn(w.ana, line_host_fixture_js_1.JOB, job, key);
    strict_1.default.equal(again.entryId, first.entryId);
    await reading(w, async (page) => {
        const html = await page(job);
        strict_1.default.doesNotMatch(html, /data-clock-ask/u);
        strict_1.default.match(html, /Clock out/u);
    });
    const out = await w.clockOut(w.ana, line_host_fixture_js_1.JOB, job, String(first.entryId), 1);
    strict_1.default.equal(out.state, 'closed');
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.clockIn(w.ana, line_host_fixture_js_1.JOB, job)), ASKS);
});
(0, node_test_1.default)('a task that was taken off is not open', async () => {
    const w = await world();
    const job = await w.record(line_host_fixture_js_1.JOB, 'O-GONE');
    const extra = await task(w, job, 'Not needed');
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.clockIn(w.ana, line_host_fixture_js_1.JOB, job)), ASKS);
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.world.invoke(`${line_host_fixture_js_1.TASK}_archive`, {
        recordId: extra,
        expectedRevision: 1,
    })), 'succeeded');
    const entry = await w.clockIn(w.ana, line_host_fixture_js_1.JOB, job);
    await w.clockOut(w.ana, line_host_fixture_js_1.JOB, job, String(entry.entryId), 1);
});
