"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-527 (estimate 257 s)
/**
 * LINE-HOST-1 on PostgreSQL: people clock in and keep a log on one line of a
 * record, and the record shows the hours of its lines. One company, one world
 * (`line-host-fixture.ts`): a job whose lines are tasks. Every test makes its
 * own job.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const without_permission_js_1 = require("../helpers/without-permission.js");
const time_totals_fixture_js_1 = require("../helpers/time-totals-fixture.js");
const { escapeIdentifier } = pg_1.default;
let shared;
function world() {
    shared ??= (async () => {
        const w = await (0, time_clock_world_js_1.timeWorld)('line-host', (0, line_host_fixture_js_1.lineHostRelease)());
        await w.link(w.ana);
        await w.link(w.ben);
        let minute = 0;
        /** Moves the server clock strictly forward by `minutes`. */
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
async function task(w, job, name, company = agent_world_js_1.COMPANY, recordId = (0, node_crypto_1.randomUUID)()) {
    const made = await w.world.invoke(`${line_host_fixture_js_1.TASK}_create`, {
        recordId,
        legalEntityId: company,
        values: {
            [`${agent_world_js_1.NS}:field.${line_host_fixture_js_1.TASK}_line_number`]: String((number += 1)),
            [`${agent_world_js_1.NS}:field.${line_host_fixture_js_1.TASK}_description`]: name,
        },
        relations: { [line_host_fixture_js_1.TASK_PARENT]: job },
    });
    strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return recordId;
}
/** Clocks `who` in and out on the record for `minutes`. */
async function clocked({ w, at }, local, recordId, minutes, who = w.ana) {
    await at(1);
    const opened = await w.clockIn(who, local, recordId);
    strict_1.default.equal(opened.state, 'open', JSON.stringify(opened));
    await at(minutes);
    const closed = await w.clockOut(who, local, recordId, String(opened.entryId), 1);
    strict_1.default.equal(closed.seconds, minutes * 60, JSON.stringify(closed));
}
async function read(w, actor, local, recordId) {
    return w.run(actor, async (view) => {
        const result = await w.world.runtime.queryGateway.invoke(view, {
            schemaVersion: 'northstar.semantic-query-request/v1',
            queryId: (0, time_totals_fixture_js_1.GET)(local),
            arguments: { recordId, [(0, time_totals_fixture_js_1.GET_SCOPE)(local)]: agent_world_js_1.COMPANY },
        });
        strict_1.default.equal(result.outcome, 'exact', JSON.stringify(result));
        const record = result.records[0];
        return {
            values: record.values,
            withheld: record.withheldFieldIds ?? [],
            running: record.runningTime,
        };
    });
}
/** What the database itself tells Ben of a clock that runs on the line. */
const runningRows = (w, recordId) => w.asRuntime('buyer', async (client, view) => (await client.query(`SELECT record::text, clocks::text, seconds::text
             FROM platform.time_running_for_records($1,$2,$3,$4,$5,$6)`, [
    view.release.releaseId,
    (0, time_clock_world_js_1.ENTRIES_PERMISSION)(line_host_fixture_js_1.TASK),
    `${agent_world_js_1.NS}:entity.${line_host_fixture_js_1.TASK}`,
    [recordId],
    [agent_world_js_1.COMPANY],
    [true],
])).rows);
const revisionOf = (w, local, recordId) => w.run('manager', async (view) => {
    const result = await w.world.runtime.queryGateway.invoke(view, {
        schemaVersion: 'northstar.semantic-query-request/v1',
        queryId: (0, time_totals_fixture_js_1.GET)(local),
        arguments: { recordId, [(0, time_totals_fixture_js_1.GET_SCOPE)(local)]: agent_world_js_1.COMPANY },
    });
    return result.records[0].revision;
});
/** Archives the record at its present revision. */
async function archive(w, local, recordId) {
    return w.world.invoke(`${local}_archive`, {
        recordId,
        expectedRevision: await revisionOf(w, local, recordId),
    });
}
(0, node_test_1.default)('the hours of two lines stand on their record, their seconds added and rounded once', async () => {
    const at = await world();
    const { w } = at;
    const job = await w.record(line_host_fixture_js_1.JOB, 'J-HOURS');
    const paint = await task(w, job, 'Paint the frame');
    const sand = await task(w, job, 'Sand the frame');
    await clocked(at, line_host_fixture_js_1.TASK, paint, 20);
    await clocked(at, line_host_fixture_js_1.TASK, sand, 20, w.ben);
    strict_1.default.equal((await read(w, 'manager', line_host_fixture_js_1.TASK, paint)).values[line_host_fixture_js_1.TASK_HOURS], '0.33');
    const shown = await read(w, 'manager', line_host_fixture_js_1.JOB, job);
    strict_1.default.deepEqual(shown.withheld, []);
    // 2 x 1200 s = 0.6667 h: 0.67, never 0.33 + 0.33 = 0.66.
    strict_1.default.equal(shown.values[line_host_fixture_js_1.JOB_LINES], '0.67', 'the record does not show the hours of its lines, rounded once');
    const empty = await read(w, 'manager', line_host_fixture_js_1.JOB, await w.record(line_host_fixture_js_1.JOB, 'J-EMPTY'));
    strict_1.default.equal(empty.values[line_host_fixture_js_1.JOB_LINES], '0.00');
});
(0, node_test_1.default)('time on the record and time on its line are each counted once', async () => {
    const at = await world();
    const { w } = at;
    const job = await w.record(line_host_fixture_js_1.JOB, 'J-BOTH');
    const line = await task(w, job, 'Paint the frame');
    await clocked(at, line_host_fixture_js_1.JOB, job, 60);
    await clocked(at, line_host_fixture_js_1.TASK, line, 30);
    const { values } = await read(w, 'manager', line_host_fixture_js_1.JOB, job);
    strict_1.default.deepEqual([values[line_host_fixture_js_1.JOB_OWN], values[line_host_fixture_js_1.JOB_LINES], values[line_host_fixture_js_1.JOB_ALL]], ['1.00', '0.50', '1.5'], 'an entry was not counted');
    // Even a line that carries its record's own ID has only its own time.
    const same = await w.record(line_host_fixture_js_1.JOB, 'J-SAME');
    await task(w, same, 'Paint the frame', agent_world_js_1.COMPANY, same);
    await clocked(at, line_host_fixture_js_1.JOB, same, 60);
    await clocked(at, line_host_fixture_js_1.TASK, same, 30);
    const twice = (await read(w, 'manager', line_host_fixture_js_1.JOB, same)).values;
    strict_1.default.deepEqual([twice[line_host_fixture_js_1.JOB_OWN], twice[line_host_fixture_js_1.JOB_LINES], twice[line_host_fixture_js_1.JOB_ALL]], ['1.00', '0.50', '1.5'], 'an entry was counted twice');
});
(0, node_test_1.default)('an open clock on a line is not counted, and one person has one clock at a time across a record and its lines', async () => {
    const { w, at } = await world();
    const job = await w.record(line_host_fixture_js_1.JOB, 'J-OPEN');
    const line = await task(w, job, 'Paint the frame');
    await at(1);
    strict_1.default.equal((await w.clockIn(w.ana, line_host_fixture_js_1.TASK, line)).state, 'open');
    await at(30);
    strict_1.default.equal((await read(w, 'manager', line_host_fixture_js_1.JOB, job)).values[line_host_fixture_js_1.JOB_LINES], '0.00', 'an open clock was counted');
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.clockIn(w.ana, line_host_fixture_js_1.JOB, job)), 'timeClock.alreadyClockedIn');
    await w.settle();
    strict_1.default.equal((await read(w, 'manager', line_host_fixture_js_1.JOB, job)).values[line_host_fixture_js_1.JOB_LINES], '0.50');
});
(0, node_test_1.default)('CLOCKS-1: a sum of hours counts a running clock on the page, of the line, of the record and of a figure made of them; what is billed, paid or booked keeps what has ended', async () => {
    const at = await world();
    const { w } = at;
    const job = await w.record(line_host_fixture_js_1.JOB, 'J-RUNNING');
    const weld = await task(w, job, 'Weld');
    const grind = await task(w, job, 'Grind');
    await clocked(at, line_host_fixture_js_1.TASK, weld, 90);
    await clocked(at, line_host_fixture_js_1.TASK, grind, 45);
    const running = async (actor, local, recordId) => (await read(w, actor, local, recordId)).running;
    strict_1.default.equal(await running('manager', line_host_fixture_js_1.JOB, job), undefined);
    await at.at(1);
    strict_1.default.equal((await w.clockIn(w.ana, line_host_fixture_js_1.TASK, weld)).state, 'open');
    try {
        await at.at(30);
        const shown = await read(w, 'manager', line_host_fixture_js_1.JOB, job);
        strict_1.default.equal(shown.values[line_host_fixture_js_1.JOB_LINES], '2.25', 'a running clock was added');
        const half = { clocks: 1, hours: '0.50', with: '2.75' };
        strict_1.default.deepEqual(shown.running, 
        // "All hours" is worked out from the hours of the lines.
        {
            [line_host_fixture_js_1.JOB_LINES]: half,
            [line_host_fixture_js_1.JOB_ALL]: { clocks: 1, hours: null, with: '2.75' },
        }, 'the total left out a running clock');
        strict_1.default.deepEqual(await running('manager', line_host_fixture_js_1.TASK, weld), {
            [line_host_fixture_js_1.TASK_HOURS]: { ...half, with: '2.00' },
        });
        strict_1.default.equal(await running('manager', line_host_fixture_js_1.TASK, grind), undefined);
        const restore = await (0, without_permission_js_1.withoutPermission)(w, w.ben, (0, time_clock_world_js_1.ENTRIES_PERMISSION)(line_host_fixture_js_1.TASK));
        try {
            for (const [local, recordId] of [
                [line_host_fixture_js_1.JOB, job],
                [line_host_fixture_js_1.TASK, weld],
            ])
                strict_1.default.equal(await running('buyer', local, recordId), undefined, 'a running clock was told to somebody who may not see the time');
            // The database says nothing either, behind the first check.
            strict_1.default.deepEqual(await runningRows(w, weld), [], 'the database told a running clock to somebody without the right');
        }
        finally {
            await restore();
        }
        strict_1.default.deepEqual(await runningRows(w, weld), [
            { record: weld, clocks: '1', seconds: '1800' },
        ]);
    }
    finally {
        // The tests share one world: nobody stays clocked in.
        await w.settle();
    }
    const after = await read(w, 'manager', line_host_fixture_js_1.JOB, job);
    strict_1.default.equal(after.values[line_host_fixture_js_1.JOB_LINES], '2.75');
    strict_1.default.equal(after.running, undefined);
});
/** What Ben reads of a job without `permission`, then with it again. */
async function hiddenWithout(permission) {
    const at = await world();
    const { w } = at;
    const job = await w.record(line_host_fixture_js_1.JOB, 'J-HIDDEN');
    await clocked(at, line_host_fixture_js_1.JOB, job, 60);
    await clocked(at, line_host_fixture_js_1.TASK, await task(w, job, 'Paint the frame'), 30);
    const none = await w.record(line_host_fixture_js_1.JOB, 'J-HIDDEN-EMPTY');
    const restore = await (0, without_permission_js_1.withoutPermission)(w, w.ben, permission);
    try {
        const shown = await read(w, 'buyer', line_host_fixture_js_1.JOB, job);
        strict_1.default.ok(shown.withheld.includes(line_host_fixture_js_1.JOB_LINES), 'the hours of the lines were shown to somebody who may not see them');
        strict_1.default.equal(Object.hasOwn(shown.values, line_host_fixture_js_1.JOB_LINES), false);
        // The sum of both is hidden with it: the job's own hour is no total.
        strict_1.default.ok(shown.withheld.includes(line_host_fixture_js_1.JOB_ALL), 'a smaller sum was shown');
        strict_1.default.equal(Object.hasOwn(shown.values, line_host_fixture_js_1.JOB_ALL), false);
        strict_1.default.equal(shown.values[line_host_fixture_js_1.JOB_OWN], '1.00');
        const empty = await read(w, 'buyer', line_host_fixture_js_1.JOB, none);
        strict_1.default.ok(empty.withheld.includes(line_host_fixture_js_1.JOB_LINES), 'no lines read as 0');
    }
    finally {
        await restore();
    }
    strict_1.default.equal((await read(w, 'buyer', line_host_fixture_js_1.JOB, job)).values[line_host_fixture_js_1.JOB_LINES], '0.50');
}
(0, node_test_1.default)('who may not see the time of the lines reads Hidden on the record, never a smaller number', async (t) => {
    await hiddenWithout((0, time_clock_world_js_1.ENTRIES_PERMISSION)(line_host_fixture_js_1.TASK));
    // The database decides it again by itself, behind the first check.
    const authorize = current_policy_js_1.PostgresCurrentPolicyGateway.prototype.authorize;
    t.mock.method(current_policy_js_1.PostgresCurrentPolicyGateway.prototype, 'authorize', async function (request) {
        const result = await authorize.call(this, request);
        return request.permissionId === (0, time_clock_world_js_1.ENTRIES_PERMISSION)(line_host_fixture_js_1.TASK)
            ? { ...result, decision: 'ALLOW' }
            : result;
    });
    await hiddenWithout((0, time_clock_world_js_1.ENTRIES_PERMISSION)(line_host_fixture_js_1.TASK));
});
(0, node_test_1.default)('who may not read the lines at all reads Hidden too', async () => {
    await hiddenWithout(`${agent_world_js_1.NS}:permission.${line_host_fixture_js_1.TASK}_read`);
});
(0, node_test_1.default)('who removes a line reads that its hours leave the record, and it does; without the right to its time no figure is told', async () => {
    const at = await world();
    const { w } = at;
    const job = await w.record(line_host_fixture_js_1.JOB, 'J-REMOVE');
    const line = await task(w, job, 'Paint the frame');
    const other = await task(w, job, 'Sand the frame');
    const words = (actor, recordId) => w.run(actor, async (view) => {
        const result = await w.world.runtime.queryGateway.invoke(view, {
            schemaVersion: 'northstar.semantic-query-request/v1',
            queryId: (0, time_totals_fixture_js_1.GET)(line_host_fixture_js_1.TASK),
            arguments: { recordId, [(0, time_totals_fixture_js_1.GET_SCOPE)(line_host_fixture_js_1.TASK)]: agent_world_js_1.COMPANY },
        });
        return (0, surface_composition_js_1.lineRemovalWords)(view, result.records[0]);
    });
    await clocked(at, line_host_fixture_js_1.TASK, line, 30);
    await clocked(at, line_host_fixture_js_1.TASK, other, 15);
    const said = await words('manager', line);
    strict_1.default.equal(said, '0.50 hours are clocked on this line. Once the line is removed, the Job no longer adds them up. The time entries are kept.', 'hours left the record without a word');
    const none = await task(w, job, 'Not begun');
    strict_1.default.equal(await words('manager', none), null);
    // What is a line is read from the design, not from what a person may read:
    // "Merge duplicate" never comes back on it.
    strict_1.default.deepEqual(await w.run('buyer', async (view) => [
        (0, surface_composition_js_1.isRecordLine)(view, `${agent_world_js_1.NS}:entity.${line_host_fixture_js_1.TASK}`),
        (0, surface_composition_js_1.isRecordLine)(view, `${agent_world_js_1.NS}:entity.${line_host_fixture_js_1.JOB}`),
    ]), [true, false]);
    const restore = await (0, without_permission_js_1.withoutPermission)(w, w.ben, (0, time_clock_world_js_1.ENTRIES_PERMISSION)(line_host_fixture_js_1.TASK));
    try {
        const hidden = await words('buyer', line);
        strict_1.default.match(hidden, /^You may not see the time of this line\./u);
        strict_1.default.doesNotMatch(hidden, /[0-9]/u, 'a hidden figure was told');
        strict_1.default.equal(await words('buyer', none), hidden, 'an empty line is told');
    }
    finally {
        await restore();
    }
    // What the sentence says is what happens.
    strict_1.default.equal((await read(w, 'manager', line_host_fixture_js_1.JOB, job)).values[line_host_fixture_js_1.JOB_LINES], '0.75');
    strict_1.default.equal((await archive(w, line_host_fixture_js_1.TASK, line)).outcome, 'succeeded');
    strict_1.default.equal((await read(w, 'manager', line_host_fixture_js_1.JOB, job)).values[line_host_fixture_js_1.JOB_LINES], '0.25');
    const kept = await w.admin.query('SELECT 1 FROM platform.time_entry_heads WHERE tenant_id=$1 AND record_id=$2', [w.tenant, line]);
    strict_1.default.equal(kept.rowCount, 1);
});
(0, node_test_1.default)('a line of another company never adds to a record', async () => {
    const at = await world();
    const { w } = at;
    const job = await w.record(line_host_fixture_js_1.JOB, 'J-WALL');
    await clocked(at, line_host_fixture_js_1.TASK, await task(w, job, 'Ours'), 30);
    const theirs = await w.record(line_host_fixture_js_1.JOB, 'J-THEIRS', w.companyB);
    const foreign = await task(w, theirs, 'Theirs', w.companyB);
    await clocked(at, line_host_fixture_js_1.TASK, foreign, 60);
    // Storage refuses it (the key carries the company), so it is forged with
    // the key's triggers off: the read must not trust storage.
    const { rows } = await w.admin.query(`SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
       FROM platform.active_release_pointers p
       JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
       JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
       JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
        AND blob.artifact_kind = 'projectionChunk'
      WHERE p.tenant_id = $1
        AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`, [w.tenant]);
    const { plan } = rows[0];
    const lines = plan.entities.find((entity) => entity.entityId === `${agent_world_js_1.NS}:entity.${line_host_fixture_js_1.TASK}`);
    const parent = plan.relations.find((relation) => relation.relationId === line_host_fixture_js_1.TASK_PARENT).relationColumn.physicalName;
    const forge = await w.admin.connect();
    try {
        await forge.query('BEGIN');
        await forge.query('SET LOCAL session_replication_role = replica');
        await forge.query(`UPDATE north_star_module.${escapeIdentifier(lines.physicalTableName)}
          SET ${escapeIdentifier(parent)} = $1
        WHERE ${escapeIdentifier(lines.recordIdentity.column)} = $2`, [job, foreign]);
        await forge.query('COMMIT');
    }
    finally {
        forge.release();
    }
    const shown = await read(w, 'manager', line_host_fixture_js_1.JOB, job);
    strict_1.default.ok(shown.withheld.includes(line_host_fixture_js_1.JOB_LINES), 'the record added a line of another company');
    strict_1.default.equal(Object.hasOwn(shown.values, line_host_fixture_js_1.JOB_LINES), false);
});
(0, node_test_1.default)('clocking out still works on an archived line of an archived record, and no new clock starts there', async () => {
    const { w, at } = await world();
    const job = await w.record(line_host_fixture_js_1.JOB, 'J-ARCHIVED');
    const line = await task(w, job, 'Paint the frame');
    await at(1);
    const byTask = await w.clockIn(w.ana, line_host_fixture_js_1.TASK, line);
    const byBar = await w.clockIn(w.ben, line_host_fixture_js_1.TASK, line);
    strict_1.default.equal(byBar.state, 'open');
    await strict_1.default.rejects(archive(w, line_host_fixture_js_1.JOB, job), /record has active dependent records/u, 'a record was archived over its live line');
    strict_1.default.equal((await archive(w, line_host_fixture_js_1.TASK, line)).outcome, 'succeeded');
    strict_1.default.equal((await archive(w, line_host_fixture_js_1.JOB, job)).outcome, 'succeeded');
    await at(15);
    const out = await w.clockOut(w.ana, line_host_fixture_js_1.TASK, line, String(byTask.entryId), 1);
    strict_1.default.equal(out.seconds, 900, 'a person was locked into a clock');
    // The top bar's own clock-out.
    await w.settle();
    strict_1.default.equal((await w.heads()).filter((head) => head.state === 'open').length, 0);
    strict_1.default.notEqual(await (0, time_clock_world_js_1.outcome)(w.clockIn(w.ana, line_host_fixture_js_1.TASK, line)), 'succeeded');
});
/** Presses an action of the job as it is now; the refusal, or null. */
async function press(w, job, action) {
    const expectedRevision = await revisionOf(w, line_host_fixture_js_1.JOB, job);
    return w.world
        .invoke(`${line_host_fixture_js_1.JOB}_action_${action}`, {
        recordId: job,
        expectedRevision,
    })
        .then((done) => {
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return null;
    }, (error) => error);
}
(0, node_test_1.default)('a record waits for whoever is clocked in on a line of it: Close, and an action with the rule', async () => {
    const { w, at } = await world();
    const job = await w.record(line_host_fixture_js_1.JOB, 'J-WAIT');
    const line = await task(w, job, 'Paint the frame');
    const first = number;
    const other = await task(w, job, 'Weld the frame');
    const second = number;
    await at(1);
    const entry = await w.clockIn(w.ana, line_host_fixture_js_1.TASK, line);
    const pause = await press(w, job, 'pause');
    strict_1.default.match(String(pause?.message), new RegExp(`Someone is still clocked in on line ${String(first)} of J-WAIT\\.`, 'u'), 'the rule does not see who is clocked in on a line');
    const close = await press(w, job, 'close');
    strict_1.default.equal(close?.code, 'MODULE_RECORD_STILL_HAS', String(close));
    strict_1.default.match(close.message, new RegExp(`while someone is still clocked in on line ${String(first)} of this record\\. That person presses Clock out first`, 'u'));
    // Of two people on two lines both lines are named, and no number of people:
    // the time of a line is a right of its own.
    const ben = await w.clockIn(w.ben, line_host_fixture_js_1.TASK, other);
    strict_1.default.match(String((await press(w, job, 'close'))?.message), new RegExp(`while people are still clocked in on lines ${String(first)} and ${String(second)} of this record`, 'u'));
    await w.clockOut(w.ben, line_host_fixture_js_1.TASK, other, String(ben.entryId), 1);
    // A line that is removed meanwhile still has its clock.
    await archive(w, line_host_fixture_js_1.TASK, line);
    strict_1.default.ok(await press(w, job, 'pause'), 'a removed line hides its clock');
    strict_1.default.ok(await press(w, job, 'close'));
    await w.clockOut(w.ana, line_host_fixture_js_1.TASK, line, String(entry.entryId), 1);
    strict_1.default.equal(await press(w, job, 'pause'), null);
    strict_1.default.equal(await press(w, job, 'resume'), null);
    strict_1.default.equal(await press(w, job, 'close'), null);
    // A clock its person forgot on a line locks neither.
    const left = await w.record(line_host_fixture_js_1.JOB, 'J-LEFT');
    const forgot = await task(w, left, 'Paint the frame');
    await at(1);
    await w.clockIn(w.ana, line_host_fixture_js_1.TASK, forgot);
    strict_1.default.ok(await press(w, left, 'close'));
    await at(25 * 60);
    strict_1.default.equal(await press(w, left, 'pause'), null, 'a clock its person forgot on a line locks the record');
    strict_1.default.equal(await press(w, left, 'resume'), null);
    strict_1.default.equal(await press(w, left, 'close'), null);
    await w.settle();
});
(0, node_test_1.default)('an action of another record clocks its person in on the line it names', async () => {
    const { w, at } = await world();
    const job = await w.record(line_host_fixture_js_1.JOB, 'J-VISIT');
    const line = await task(w, job, 'Paint the frame');
    await at(1);
    const visit = (0, node_crypto_1.randomUUID)();
    const made = await w.world.invoke(`${line_host_fixture_js_1.VISIT}_create`, {
        recordId: visit,
        legalEntityId: agent_world_js_1.COMPANY,
        values: { [`${agent_world_js_1.NS}:field.${line_host_fixture_js_1.VISIT}_name`]: 'Tuesday' },
        relations: { [`${agent_world_js_1.NS}:relation.${line_host_fixture_js_1.VISIT}_task`]: line },
    });
    strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
    const { operationGateway, operationMediation } = w.world.runtime;
    const operationId = `${agent_world_js_1.NS}:operation.${line_host_fixture_js_1.VISIT}_action_go`;
    const reviewed = await w.run('manager', (view) => operationGateway.prepareMoveReview(view, operationMediation.issueInvocation(view, 'UI'), operationId, visit, agent_world_js_1.COMPANY));
    strict_1.default.ok(reviewed.grant, `the list is refused because the task shows clocked hours: ${JSON.stringify(reviewed.review)}`);
    const done = await w.run('manager', (view) => operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input: reviewed.input ?? null,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        confirmationGrant: reviewed.grant ?? null,
    }, operationMediation.issueInvocation(view, 'UI')));
    strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    strict_1.default.match(String((await press(w, job, 'close'))?.message), new RegExp(`clocked in on line ${String(number)} of this record`, 'u'));
    await w.settle();
    strict_1.default.equal(await press(w, job, 'close'), null);
});
(0, node_test_1.default)('closing the record while somebody clocks in on its line: one comes after the other', async () => {
    const { w, at } = await world();
    const job = await w.record(line_host_fixture_js_1.JOB, 'J-RACE');
    const line = await task(w, job, 'Paint the frame');
    await at(1);
    // The clock-in holds the line and its job and stops at the server clock (its
    // gate) on one connection; the close on another waits for it.
    const gate = await w.admin.connect();
    const waiting = async (locks, never) => {
        for (let tries = 0;; tries += 1) {
            const found = await w.admin.query(`SELECT 1 FROM pg_locks WHERE locktype IN (${locks}) AND NOT granted`);
            if (found.rowCount)
                return;
            strict_1.default.ok(tries < 400, never);
            await new Promise((resolve) => setTimeout(resolve, 25));
        }
    };
    let refused;
    try {
        await gate.query('SELECT pg_advisory_lock(4242)');
        await w.admin.query('UPDATE public.time_test_clock SET gate = true');
        const clocking = w.clockIn(w.ana, line_host_fixture_js_1.TASK, line);
        await waiting("'advisory'", 'the clock-in never reached its gate');
        const closing = press(w, job, 'close');
        await waiting("'transactionid', 'tuple'", 'the record closed beside a clock-in on its line');
        await w.admin.query('UPDATE public.time_test_clock SET gate = false');
        await gate.query('SELECT pg_advisory_unlock(4242)');
        strict_1.default.equal((await clocking).state, 'open');
        refused = await closing;
    }
    finally {
        await w.admin.query('UPDATE public.time_test_clock SET gate = false');
        await gate.query('SELECT pg_advisory_unlock_all()');
        gate.release();
    }
    strict_1.default.equal(refused?.code, 'MODULE_RECORD_STILL_HAS', String(refused));
    strict_1.default.match(refused.message, new RegExp(`clocked in on line ${String(number)} of this record`, 'u'));
    await at(30);
    await w.settle();
    // One occurrence each for in and out, on the line itself: an automation on
    // the line's own type hears it, one on the record does not.
    const heard = await w.admin.query(`SELECT record_id, count(*)::int AS times
       FROM platform.record_creation_occurrences
      WHERE tenant_id = $1 AND kind = 'engineFact' AND record_id = ANY($2)
      GROUP BY record_id`, [w.tenant, [job, line]]);
    strict_1.default.deepEqual(heard.rows, [{ record_id: line, times: 2 }]);
    strict_1.default.equal((await read(w, 'manager', line_host_fixture_js_1.JOB, job)).values[line_host_fixture_js_1.JOB_LINES], '0.50');
    // The other way round, a clock-in meets the closed record: no clock starts
    // where the work is over (LOOSE-ENDS-271), and nothing is counted.
    strict_1.default.equal(await press(w, job, 'close'), null);
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.clockIn(w.ana, line_host_fixture_js_1.TASK, line)), 'timeClock.recordOver');
    strict_1.default.equal((await read(w, 'manager', line_host_fixture_js_1.JOB, job)).values[line_host_fixture_js_1.JOB_LINES], '0.50');
});
