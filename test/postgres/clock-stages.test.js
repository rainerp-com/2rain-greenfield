"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-570 (estimate 240 s)
/**
 * CLOCK-FIX-1 on PostgreSQL: a clock starts only at the stages the owner
 * chose, for a record and for a line by its own stage and by its record's;
 * Clock out is possible wherever the record is. The writer decides, so the
 * page, an action's step and a direct call are refused alike.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const app_server_js_1 = require("../../apps/web/src/app-server.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const clock_stages_fixture_js_1 = require("../helpers/clock-stages-fixture.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const time_totals_fixture_js_1 = require("../helpers/time-totals-fixture.js");
const { escapeIdentifier } = pg_1.default;
let shared;
function world() {
    shared ??= (async () => {
        const w = await (0, time_clock_world_js_1.timeWorld)('clock-stages', (0, clock_stages_fixture_js_1.clockStagesRelease)());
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
const revisionOf = (w, local, recordId) => w.run('manager', async (view) => {
    const read = await w.world.runtime.queryGateway.invoke(view, {
        schemaVersion: 'northstar.semantic-query-request/v1',
        queryId: (0, time_totals_fixture_js_1.GET)(local),
        arguments: { recordId, [(0, time_totals_fixture_js_1.GET_SCOPE)(local)]: agent_world_js_1.COMPANY },
    });
    return read.records[0].revision;
});
/** Makes a move of the record; 'succeeded', or why it was refused. */
const press = async (w, local, recordId, action) => {
    const expectedRevision = await revisionOf(w, local, recordId);
    return (0, time_clock_world_js_1.outcome)(w.world.invoke(`${local}_action_${action}`, {
        recordId,
        expectedRevision,
    }));
};
const entriesOn = async (w, recordId) => (await w.heads()).filter((head) => head.record_id === recordId);
/** Where the active release keeps a record type's stage. */
async function stageColumn(w, local) {
    const { rows } = await w.admin.query(`SELECT e->>'physicalTableName' AS "table", d->>'physicalName' AS "column"
       FROM platform.active_release_pointers p
      CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.booking_projection(
        p.tenant_id, p.environment_id, p.release_id, 'storageTargetPayload')->'entities') e
      CROSS JOIN LATERAL jsonb_array_elements(coalesce(e->'columns','[]')||coalesce(e->'derivedStateFields','[]')) d
      WHERE (p.tenant_id, p.environment_id) = ($1, $2) AND e->>'entityId' = $3
        AND coalesce(d->>'canonicalFieldId', d->>'fieldId') = $4`, [
        w.tenant,
        w.environment,
        `${agent_world_js_1.NS}:entity.${local}`,
        `${agent_world_js_1.NS}:derived_state_field.machine.${local}`,
    ]);
    strict_1.default.equal(rows.length, 1, `no stage column of ${local}`);
    return rows[0];
}
const NOT_HERE = 'timeClock.stageNotAllowed';
(0, node_test_1.default)('a clock starts on a record only at a chosen stage, and stops at every stage', async () => {
    const { w, at } = await world();
    const job = await w.record(line_host_fixture_js_1.JOB, 'S-ONE');
    await at(1);
    const entry = await w.clockIn(w.ana, line_host_fixture_js_1.JOB, job);
    strict_1.default.equal(entry.state, 'open');
    // The job waits for its clocks before it pauses, so it is out first.
    await at(120);
    const closed = await w.clockOut(w.ana, line_host_fixture_js_1.JOB, job, String(entry.entryId), 1);
    strict_1.default.equal(closed.seconds, 7200);
    strict_1.default.equal(await press(w, line_host_fixture_js_1.JOB, job, 'pause'), 'succeeded');
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.clockIn(w.ana, line_host_fixture_js_1.JOB, job)), NOT_HERE, 'a clock started on a paused job');
    strict_1.default.equal((await entriesOn(w, job)).length, 1, 'a refusal wrote time');
    strict_1.default.equal(await press(w, line_host_fixture_js_1.JOB, job, 'resume'), 'succeeded');
    const again = await w.clockIn(w.ana, line_host_fixture_js_1.JOB, job);
    strict_1.default.equal(again.state, 'open');
    await at(5);
    await w.settle();
    strict_1.default.equal(await press(w, line_host_fixture_js_1.JOB, job, 'close'), 'succeeded');
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.clockIn(w.ben, line_host_fixture_js_1.JOB, job)), NOT_HERE, 'a clock started on a closed job');
});
(0, node_test_1.default)('a clock that runs when the record moves on can be stopped there', async () => {
    const { w, at } = await world();
    const job = await w.record(line_host_fixture_js_1.JOB, 'S-RUNS');
    await at(1);
    const entry = await w.clockIn(w.ana, line_host_fixture_js_1.JOB, job);
    // A clock its person forgot does not hold the job back (HAS-NOW-1).
    await at(25 * 60);
    strict_1.default.equal(await press(w, line_host_fixture_js_1.JOB, job, 'close'), 'succeeded');
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.clockIn(w.ben, line_host_fixture_js_1.JOB, job)), NOT_HERE);
    const out = await w.clockOut(w.ana, line_host_fixture_js_1.JOB, job, String(entry.entryId), 1);
    strict_1.default.equal(out.state, 'closed', 'a clock was locked in on a closed job');
    strict_1.default.equal(out.seconds, 25 * 3600);
});
(0, node_test_1.default)('a line is asked for its own stage and for the stage of its record', async () => {
    const { w, at } = await world();
    const job = await w.record(line_host_fixture_js_1.JOB, 'S-LINES');
    const line = await task(w, job, 'Paint the frame');
    await at(1);
    await w.clockIn(w.ben, line_host_fixture_js_1.TASK, line);
    await at(30);
    await w.settle();
    // Its own stage: a task that is done takes no more time.
    const done = await task(w, job, 'Weld the frame');
    strict_1.default.equal(await press(w, line_host_fixture_js_1.TASK, done, 'skip_task'), 'succeeded');
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.clockIn(w.ben, line_host_fixture_js_1.TASK, done)), NOT_HERE, 'a clock started on a finished line');
    // Its record's stage: the line itself is still to do.
    strict_1.default.equal(await press(w, line_host_fixture_js_1.JOB, job, 'pause'), 'succeeded');
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.clockIn(w.ben, line_host_fixture_js_1.TASK, line)), NOT_HERE, 'a clock started on a line of a paused job');
    strict_1.default.equal(await press(w, line_host_fixture_js_1.JOB, job, 'resume'), 'succeeded');
    strict_1.default.equal((await w.clockIn(w.ben, line_host_fixture_js_1.TASK, line)).state, 'open');
    await at(1);
    await w.settle();
});
(0, node_test_1.default)('the same press twice gets its first answer after the record moved on, and starts no second clock', async () => {
    const { w, at } = await world();
    const job = await w.record(line_host_fixture_js_1.JOB, 'S-TWICE');
    await at(1);
    const key = (0, node_crypto_1.randomUUID)();
    const first = await w.clockIn(w.ana, line_host_fixture_js_1.JOB, job, key);
    await at(10);
    await w.settle();
    strict_1.default.equal(await press(w, line_host_fixture_js_1.JOB, job, 'close'), 'succeeded');
    const second = await w.clockIn(w.ana, line_host_fixture_js_1.JOB, job, key);
    strict_1.default.equal(second.entryId, first.entryId);
    strict_1.default.equal((await entriesOn(w, job)).length, 1);
    // A press that was refused may be made again once the stage allows it.
    const other = await w.record(line_host_fixture_js_1.JOB, 'S-RETRY');
    strict_1.default.equal(await press(w, line_host_fixture_js_1.JOB, other, 'pause'), 'succeeded');
    const retry = (0, node_crypto_1.randomUUID)();
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.clockIn(w.ana, line_host_fixture_js_1.JOB, other, retry)), NOT_HERE);
    strict_1.default.equal(await press(w, line_host_fixture_js_1.JOB, other, 'resume'), 'succeeded');
    strict_1.default.equal((await w.clockIn(w.ana, line_host_fixture_js_1.JOB, other, retry)).state, 'open');
    await at(1);
    await w.settle();
});
(0, node_test_1.default)('a move of the job and a clock-in on its line at one moment: the clock reads the stage the move left', async () => {
    const { w, at } = await world();
    const job = await w.record(line_host_fixture_js_1.JOB, 'S-RACE');
    const line = await task(w, job, 'Paint the frame');
    await at(1);
    // The move is written and not committed; the clock-in meets its lock.
    const mover = await w.admin.connect();
    let clocking;
    try {
        const { table, column } = await stageColumn(w, line_host_fixture_js_1.JOB);
        await mover.query('BEGIN');
        await mover.query(`UPDATE north_star_module.${escapeIdentifier(table)} SET ${escapeIdentifier(column)}=$1 WHERE record_id=$2`, [`${agent_world_js_1.NS}:state.${line_host_fixture_js_1.JOB}_paused`, job]);
        clocking = (0, time_clock_world_js_1.outcome)(w.clockIn(w.ana, line_host_fixture_js_1.TASK, line));
        for (let tries = 0;; tries += 1) {
            const waiting = await w.admin.query(`SELECT 1 FROM pg_locks WHERE locktype IN ('transactionid','tuple') AND NOT granted`);
            if (waiting.rowCount)
                break;
            strict_1.default.ok(tries < 400, 'the clock-in did not wait for the move');
            await new Promise((resolve) => setTimeout(resolve, 25));
        }
        await mover.query('COMMIT');
    }
    finally {
        mover.release();
    }
    strict_1.default.equal(await clocking, NOT_HERE);
    strict_1.default.equal((await entriesOn(w, line)).length, 0);
});
(0, node_test_1.default)('the page says why no clock starts here instead of offering one', async () => {
    const { w } = await world();
    const job = await w.record(line_host_fixture_js_1.JOB, 'S-PAGE');
    const line = await task(w, job, 'Paint the frame');
    const server = (0, app_server_js_1.createSurfaceRuntimeServer)(w.world.runtime.entry, {
        queryGateway: w.world.runtime.queryGateway,
        operationGateway: w.world.runtime.operationGateway,
        operationMediation: w.world.runtime.operationMediation,
        timeClock: w.world.runtime.timeClock,
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    try {
        const base = `http://127.0.0.1:${String(server.address().port)}`;
        const page = async (local, recordId) => {
            const at = new URL('/', base);
            at.searchParams.set('surface', `${agent_world_js_1.NS}:surface.${local}_detail`);
            at.searchParams.set('record', recordId);
            at.searchParams.set((0, time_totals_fixture_js_1.GET_SCOPE)(local), agent_world_js_1.COMPANY);
            const response = await fetch(at, (0, time_clock_world_js_1.headers)('manager'));
            const html = await response.text();
            strict_1.default.equal(response.status, 200, html.slice(0, 800));
            return html;
        };
        strict_1.default.match(await page(line_host_fixture_js_1.JOB, job), /Clock in as Ana Ruiz/u);
        strict_1.default.match(await page(line_host_fixture_js_1.TASK, line), /Clock in as Ana Ruiz/u);
        strict_1.default.equal(await press(w, line_host_fixture_js_1.JOB, job, 'pause'), 'succeeded');
        const paused = await page(line_host_fixture_js_1.JOB, job);
        strict_1.default.doesNotMatch(paused, /Clock in as/u, 'offers what is refused');
        strict_1.default.match(paused, /data-clock-stop>This Job is Paused\. People can clock in only while it is Open\. Clocking out is always possible\./u);
        const onLine = await page(line_host_fixture_js_1.TASK, line);
        strict_1.default.doesNotMatch(onLine, /Clock in as/u, 'offers what is refused');
        strict_1.default.match(onLine, /data-clock-stop>The Job of this [^<]* is Paused\. People can clock in only while it is Open\./u);
    }
    finally {
        await new Promise((resolve) => server.close(resolve));
    }
});
(0, node_test_1.default)('the rule binds nothing but Clock in', () => {
    const catalog = JSON.stringify((0, clock_stages_fixture_js_1.clockStagesRelease)());
    strict_1.default.doesNotMatch(catalog, /"operation":"clockOut"[^{}]*"stages"/u, 'Clock out asks for a stage');
});
