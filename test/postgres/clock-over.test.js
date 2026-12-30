"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-569 (estimate 240 s)
/**
 * LOOSE-ENDS-271 (PROOF-2, REPAIR S21) on PostgreSQL: no clock starts on a
 * record whose work is over, though its owner never chose stages for a clock:
 * not on a closed one, not on a cancelled one, not on a line of either. The
 * page says why. Clocking out is always possible, a repeated press keeps its
 * first answer, and work before the opening or in the middle clocks as ever.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const app_server_js_1 = require("../../apps/web/src/app-server.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const clock_stages_fixture_js_1 = require("../helpers/clock-stages-fixture.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const time_totals_fixture_js_1 = require("../helpers/time-totals-fixture.js");
const { escapeIdentifier } = pg_1.default;
const OVER = 'timeClock.recordOver';
const CALL = 'custom_call';
/** Jobs with tasks, both with a clock and neither with chosen stages. */
function release() {
    const base = (0, time_totals_fixture_js_1.readApp)();
    const chain = [
        ...(0, line_host_fixture_js_1.lineHostChain)(base),
        clock_stages_fixture_js_1.TASK_DONE,
        (0, line_host_fixture_js_1.patch)({
            kind: 'extendLifecycle',
            entity: line_host_fixture_js_1.JOB_ID,
            states: [
                { label: 'Cancelled', role: 'blocked' },
                // The last stage of the work itself: its owner gave it no mark.
                { label: 'Ready for pick-up' },
            ],
            transitions: [
                { label: 'Cancel', from: 'Open', to: 'Cancelled', cancels: true },
                { label: 'Bring back', from: 'Cancelled', to: 'Open' },
                { label: 'Make ready', from: 'Open', to: 'Ready for pick-up' },
            ],
        }),
        (0, line_host_fixture_js_1.patch)({
            kind: 'addRecordType',
            label: 'Call',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        }),
        // Called off, it is a new one again.
        (0, line_host_fixture_js_1.patch)({
            kind: 'declareLifecycle',
            entity: `${agent_world_js_1.NS}:entity.${CALL}`,
            initial: 'New',
            // Dropped has no mark: only its action says that the call is off.
            states: [{ label: 'New' }, { label: 'Planned' }, { label: 'Dropped' }],
            transitions: [
                { label: 'Plan', from: 'New', to: 'Planned' },
                { label: 'Call off', from: 'Planned', to: 'New', cancels: true },
                { label: 'Drop', from: 'Planned', to: 'Dropped', cancels: true },
                { label: 'Take up again', from: 'Dropped', to: 'Planned' },
            ],
        }),
    ];
    const authored = (0, line_host_fixture_js_1.applied)(base, (0, line_host_fixture_js_1.withClocks)(base, chain, [`${agent_world_js_1.NS}:entity.${CALL}`]));
    authored.package = base.package;
    strict_1.default.doesNotMatch(JSON.stringify(authored), /"stages":\[\{"entityId"/u);
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, index_js_1.customPermissionBindings)(authored));
}
let shared;
function world() {
    shared ??= (async () => {
        const w = await (0, time_clock_world_js_1.timeWorld)('clock-over', release());
        await w.link(w.ana);
        await w.link(w.ben);
        let minute = 0;
        const at = async (minutes) => {
            minute += minutes;
            await w.clock(new Date(Date.parse('2031-05-06T06:00:00Z') + minute * 60_000).toISOString());
        };
        await at(0);
        return { w, at };
    })();
    return shared;
}
let number = 0;
async function task(w, job) {
    const recordId = (0, node_crypto_1.randomUUID)();
    const made = await w.world.invoke(`${line_host_fixture_js_1.TASK}_create`, {
        recordId,
        legalEntityId: agent_world_js_1.COMPANY,
        values: {
            [`${agent_world_js_1.NS}:field.${line_host_fixture_js_1.TASK}_line_number`]: String((number += 1)),
            [`${agent_world_js_1.NS}:field.${line_host_fixture_js_1.TASK}_description`]: 'Paint the frame',
        },
        relations: { [line_host_fixture_js_1.TASK_PARENT]: job },
    });
    strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return recordId;
}
const press = async (w, local, recordId, action) => {
    const expectedRevision = await w.run('manager', async (view) => {
        const read = await w.world.runtime.queryGateway.invoke(view, {
            schemaVersion: 'northstar.semantic-query-request/v1',
            queryId: (0, time_totals_fixture_js_1.GET)(local),
            arguments: { recordId, [(0, time_totals_fixture_js_1.GET_SCOPE)(local)]: agent_world_js_1.COMPANY },
        });
        return read.records[0].revision;
    });
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.world.invoke(`${local}_action_${action}`, {
        recordId,
        expectedRevision,
    })), 'succeeded');
};
const entriesOn = async (w, recordId) => (await w.heads()).filter((head) => head.record_id === recordId).length;
(0, node_test_1.default)('no clock starts on a closed or a cancelled record, though nobody chose stages', async () => {
    const { w, at } = await world();
    const [closed, gone] = [
        await w.record(line_host_fixture_js_1.JOB, 'O-CLOSED'),
        await w.record(line_host_fixture_js_1.JOB, 'O-GONE'),
    ];
    await press(w, line_host_fixture_js_1.JOB, closed, 'close');
    await press(w, line_host_fixture_js_1.JOB, gone, 'cancel');
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.clockIn(w.ana, line_host_fixture_js_1.JOB, closed)), OVER, 'a clock started on a closed job');
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.clockIn(w.ana, line_host_fixture_js_1.JOB, gone)), OVER, 'a clock started on a cancelled job');
    strict_1.default.equal(await entriesOn(w, closed), 0, 'a refusal wrote time');
    // Brought back, it takes time again; so does one that only pauses.
    await press(w, line_host_fixture_js_1.JOB, gone, 'bring_back');
    strict_1.default.equal((await w.clockIn(w.ana, line_host_fixture_js_1.JOB, gone)).state, 'open');
    await at(1);
    await w.settle();
    await press(w, line_host_fixture_js_1.JOB, gone, 'pause');
    strict_1.default.equal((await w.clockIn(w.ana, line_host_fixture_js_1.JOB, gone)).state, 'open');
    await at(1);
    await w.settle();
});
(0, node_test_1.default)('nor on a line whose record is closed; a line’s own last stage carries no mark and takes time', async () => {
    const { w, at } = await world();
    const job = await w.record(line_host_fixture_js_1.JOB, 'O-LINES');
    const [open, done] = [await task(w, job), await task(w, job)];
    await press(w, line_host_fixture_js_1.TASK, done, 'skip_task');
    strict_1.default.equal((await w.clockIn(w.ben, line_host_fixture_js_1.TASK, done)).state, 'open');
    await at(5);
    await w.settle();
    strict_1.default.equal((await w.clockIn(w.ben, line_host_fixture_js_1.TASK, open)).state, 'open');
    await at(5);
    await w.settle();
    await press(w, line_host_fixture_js_1.JOB, job, 'close');
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.clockIn(w.ben, line_host_fixture_js_1.TASK, open)), OVER, 'a clock started on a line of a closed job');
});
(0, node_test_1.default)('a last stage without the mark of finished work takes time, and so does the first one', async () => {
    const { w, at } = await world();
    const job = await w.record(line_host_fixture_js_1.JOB, 'O-READY');
    await press(w, line_host_fixture_js_1.JOB, job, 'make_ready');
    const entry = await w.clockIn(w.ana, line_host_fixture_js_1.JOB, job);
    await at(30);
    const out = await w.clockOut(w.ana, line_host_fixture_js_1.JOB, job, String(entry.entryId), 1);
    strict_1.default.equal(out.seconds, 1800, 'the last test of a job is not recorded');
    // An action that cancels by going back to New closes no new call.
    const call = await w.record(CALL, 'O-NEW');
    strict_1.default.equal((await w.clockIn(w.ana, CALL, call)).state, 'open');
    await at(5);
    await w.settle();
});
(0, node_test_1.default)('the database knows the first stage: a cancelled one without a mark, that leads on, is refused', async () => {
    const { w } = await world();
    const call = await w.record(CALL, 'O-DROPPED');
    await press(w, CALL, call, 'plan');
    await press(w, CALL, call, 'drop');
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.clockIn(w.ana, CALL, call)), OVER, 'a clock started on a cancelled call');
    strict_1.default.equal(await entriesOn(w, call), 0);
});
(0, node_test_1.default)('a clock that runs is stopped on a closed record, and the first press keeps its answer', async () => {
    const { w, at } = await world();
    const job = await w.record(line_host_fixture_js_1.JOB, 'O-RUNS');
    const key = (0, node_crypto_1.randomUUID)();
    const entry = await w.clockIn(w.ana, line_host_fixture_js_1.JOB, job, key);
    // A clock its person forgot does not hold the closing back (HAS-NOW-1).
    await at(25 * 60);
    await press(w, line_host_fixture_js_1.JOB, job, 'close');
    const again = await w.clockIn(w.ana, line_host_fixture_js_1.JOB, job, key);
    strict_1.default.equal(again.entryId, entry.entryId, 'a repeated press was refused');
    const out = await w.clockOut(w.ana, line_host_fixture_js_1.JOB, job, String(entry.entryId), 1);
    strict_1.default.deepEqual([out.state, out.seconds], ['closed', 25 * 3600]);
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.clockIn(w.ana, line_host_fixture_js_1.JOB, job)), OVER);
    strict_1.default.equal(await entriesOn(w, job), 1);
});
(0, node_test_1.default)('closing and clocking in at one moment: the clock reads the stage the closing left', async () => {
    const { w } = await world();
    const job = await w.record(line_host_fixture_js_1.JOB, 'O-RACE');
    const line = await task(w, job);
    const { rows } = await w.admin.query(`SELECT e->>'physicalTableName' AS "table", d->>'physicalName' AS "column"
       FROM platform.active_release_pointers p
      CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.booking_projection(
        p.tenant_id, p.environment_id, p.release_id, 'storageTargetPayload')->'entities') e
      CROSS JOIN LATERAL jsonb_array_elements(coalesce(e->'columns','[]')||coalesce(e->'derivedStateFields','[]')) d
      WHERE (p.tenant_id, p.environment_id) = ($1, $2) AND e->>'entityId' = $3
        AND coalesce(d->>'canonicalFieldId', d->>'fieldId') = $4`, [
        w.tenant,
        w.environment,
        line_host_fixture_js_1.JOB_ID,
        `${agent_world_js_1.NS}:derived_state_field.machine.${line_host_fixture_js_1.JOB}`,
    ]);
    const mover = await w.admin.connect();
    let clocking;
    try {
        await mover.query('BEGIN');
        await mover.query(`UPDATE north_star_module.${escapeIdentifier(rows[0].table)} SET ${escapeIdentifier(rows[0].column)}=$1 WHERE record_id=$2`, [`${agent_world_js_1.NS}:state.${line_host_fixture_js_1.JOB}_closed`, job]);
        clocking = (0, time_clock_world_js_1.outcome)(w.clockIn(w.ana, line_host_fixture_js_1.TASK, line));
        for (let tries = 0;; tries += 1) {
            const waiting = await w.admin.query(`SELECT 1 FROM pg_locks WHERE locktype IN ('transactionid','tuple') AND NOT granted`);
            if (waiting.rowCount)
                break;
            strict_1.default.ok(tries < 400, 'the clock-in did not wait for the closing');
            await new Promise((resolve) => setTimeout(resolve, 25));
        }
        await mover.query('COMMIT');
    }
    finally {
        mover.release();
    }
    strict_1.default.equal(await clocking, OVER);
    strict_1.default.equal(await entriesOn(w, line), 0);
});
(0, node_test_1.default)('the page says why no clock starts, and the way on', async () => {
    const { w } = await world();
    const [closed, gone] = [
        await w.record(line_host_fixture_js_1.JOB, 'O-PAGE'),
        await w.record(line_host_fixture_js_1.JOB, 'O-BACK'),
    ];
    const line = await task(w, closed);
    const server = (0, app_server_js_1.createSurfaceRuntimeServer)(w.world.runtime.entry, {
        queryGateway: w.world.runtime.queryGateway,
        operationGateway: w.world.runtime.operationGateway,
        operationMediation: w.world.runtime.operationMediation,
        timeClock: w.world.runtime.timeClock,
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    try {
        const page = async (local, recordId) => {
            const at = new URL(`http://127.0.0.1:${String(server.address().port)}/`);
            at.searchParams.set('surface', `${agent_world_js_1.NS}:surface.${local}_detail`);
            at.searchParams.set('record', recordId);
            at.searchParams.set((0, time_totals_fixture_js_1.GET_SCOPE)(local), agent_world_js_1.COMPANY);
            return (await fetch(at, (0, time_clock_world_js_1.headers)('manager'))).text();
        };
        strict_1.default.match(await page(line_host_fixture_js_1.JOB, closed), /Clock in as Ana Ruiz/u);
        await press(w, line_host_fixture_js_1.JOB, closed, 'close');
        await press(w, line_host_fixture_js_1.JOB, gone, 'cancel');
        for (const [html, says] of [
            [
                await page(line_host_fixture_js_1.JOB, closed),
                /data-clock-stop>This Job is Closed: the work on it is over, so no clock can start here\. No action leads on from Closed, so make a new Job for more work\. Clocking out is always possible\./u,
            ],
            [
                await page(line_host_fixture_js_1.JOB, gone),
                /data-clock-stop>This Job is Cancelled: the work on it is over, so no clock can start here\. Take the Job back to a stage where work goes on first\./u,
            ],
            [
                await page(line_host_fixture_js_1.TASK, line),
                /data-clock-stop>The Job of this [^<]* is Closed: the work on it is over/u,
            ],
        ]) {
            strict_1.default.doesNotMatch(html, /Clock in as/u, 'offers what is refused');
            strict_1.default.match(html, says);
        }
    }
    finally {
        await new Promise((resolve) => server.close(resolve));
    }
});
