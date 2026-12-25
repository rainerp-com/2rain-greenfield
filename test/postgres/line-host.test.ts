// postgres-suite: postgres-421 (estimate 234 s)
/**
 * LINE-HOST-1 on PostgreSQL: people clock in and keep a log on one line of a
 * record, and the record shows the hours of its lines. One company, one world
 * (`line-host-fixture.ts`): a job whose lines are tasks. Every test makes its
 * own job.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import {
  isRecordLine,
  lineRemovalWords,
} from '../../apps/web/src/surface-composition.js';
import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, NS, type DemoActor } from '../agent/agent-world.js';
import {
  JOB,
  JOB_ALL,
  JOB_LINES,
  JOB_OWN,
  lineHostRelease,
  TASK,
  TASK_HOURS,
  TASK_PARENT,
  VISIT,
} from '../helpers/line-host-fixture.js';
import {
  ENTRIES_PERMISSION,
  memberships,
  outcome,
  timeWorld,
  type TimeWorld,
} from '../helpers/time-clock-world.js';
import { GET, GET_SCOPE } from '../helpers/time-totals-fixture.js';

const { escapeIdentifier } = pg;

let shared: Promise<{ w: TimeWorld; at: (minutes: number) => Promise<void> }>;
function world() {
  shared ??= (async () => {
    const w = await timeWorld('line-host', lineHostRelease());
    await w.link(w.ana);
    await w.link(w.ben);
    let minute = 0;
    /** Moves the server clock strictly forward by `minutes`. */
    const at = async (minutes: number) => {
      minute += minutes;
      await w.clock(
        new Date(
          Date.parse('2031-05-06T06:00:00Z') + minute * 60_000,
        ).toISOString(),
      );
    };
    await at(0);
    return { w, at };
  })();
  return shared;
}

let number = 0;
async function task(
  w: TimeWorld,
  job: string,
  name: string,
  company: string = COMPANY,
  recordId: string = randomUUID(),
) {
  const made = await w.world.invoke(`${TASK}_create`, {
    recordId,
    legalEntityId: company,
    values: {
      [`${NS}:field.${TASK}_line_number`]: String((number += 1)),
      [`${NS}:field.${TASK}_description`]: name,
    },
    relations: { [TASK_PARENT]: job },
  });
  assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  return recordId;
}

/** Clocks `who` in and out on the record for `minutes`. */
async function clocked(
  { w, at }: Awaited<ReturnType<typeof world>>,
  local: string,
  recordId: string,
  minutes: number,
  who = w.ana,
) {
  await at(1);
  const opened = await w.clockIn(who, local, recordId);
  assert.equal(opened.state, 'open', JSON.stringify(opened));
  await at(minutes);
  const closed = await w.clockOut(
    who,
    local,
    recordId,
    String(opened.entryId),
    1,
  );
  assert.equal(closed.seconds, minutes * 60, JSON.stringify(closed));
}

async function read(
  w: TimeWorld,
  actor: DemoActor,
  local: string,
  recordId: string,
) {
  return w.run(actor, async (view) => {
    const result = await w.world.runtime.queryGateway.invoke(view, {
      schemaVersion: 'northstar.semantic-query-request/v1',
      queryId: GET(local),
      arguments: { recordId, [GET_SCOPE(local)]: COMPANY },
    } as never);
    assert.equal(result.outcome, 'exact', JSON.stringify(result));
    const record = result.records[0]!;
    return {
      values: record.values as Record<string, unknown>,
      withheld: record.withheldFieldIds ?? [],
      running: record.runningTime,
    };
  });
}

/** What the database itself tells Ben of a clock that runs on the line. */
const runningRows = (w: TimeWorld, recordId: string) =>
  w.asRuntime(
    'buyer',
    async (client, view) =>
      (
        await client.query<{ record: string; clocks: string; seconds: string }>(
          `SELECT record::text, clocks::text, seconds::text
             FROM platform.time_running_for_records($1,$2,$3,$4,$5,$6)`,
          [
            view.release.releaseId,
            ENTRIES_PERMISSION(TASK),
            `${NS}:entity.${TASK}`,
            [recordId],
            [COMPANY],
            [true],
          ],
        )
      ).rows,
  );

/** Moves the person to a role with every demo grant except `permission`. */
async function without(
  w: TimeWorld,
  who: TimeWorld['ben'],
  permission: string,
) {
  const role = randomUUID();
  await w.admin.query(
    `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)`,
    [w.tenant, w.environment, role, `line-host-${role}`],
  );
  await w.admin.query(
    `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT g.tenant_id,g.environment_id,$3,g.permission_id,g.resource_id
         FROM platform.current_policy_permission_grants g
         JOIN platform.current_policy_memberships m USING (tenant_id,environment_id,role_id)
        WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$4) AND m.revoked_at IS NULL AND g.revoked_at IS NULL
          AND g.permission_id <> $5
       ON CONFLICT DO NOTHING`,
    [w.tenant, w.environment, role, who.principal, permission],
  );
  await w.admin.query(
    `UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
      WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`,
    [w.tenant, w.environment, who.principal],
  );
  await w.admin.query(
    `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       VALUES($1,$2,gen_random_uuid(),$3,$4,NULL)`,
    [w.tenant, w.environment, who.principal, role],
  );
  return async () => {
    await w.admin.query(
      `UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
        WHERE (tenant_id,environment_id,principal_id,role_id)=($1,$2,$3,$4) AND revoked_at IS NULL`,
      [w.tenant, w.environment, who.principal, role],
    );
    await memberships(w, who, [null]);
  };
}

const revisionOf = (w: TimeWorld, local: string, recordId: string) =>
  w.run('manager', async (view) => {
    const result = await w.world.runtime.queryGateway.invoke(view, {
      schemaVersion: 'northstar.semantic-query-request/v1',
      queryId: GET(local),
      arguments: { recordId, [GET_SCOPE(local)]: COMPANY },
    } as never);
    return result.records[0]!.revision;
  });

/** Archives the record at its present revision. */
async function archive(w: TimeWorld, local: string, recordId: string) {
  return w.world.invoke(`${local}_archive`, {
    recordId,
    expectedRevision: await revisionOf(w, local, recordId),
  } as never);
}

test('the hours of two lines stand on their record, their seconds added and rounded once', async () => {
  const at = await world();
  const { w } = at;
  const job = await w.record(JOB, 'J-HOURS');
  const paint = await task(w, job, 'Paint the frame');
  const sand = await task(w, job, 'Sand the frame');
  await clocked(at, TASK, paint, 20);
  await clocked(at, TASK, sand, 20, w.ben);
  assert.equal(
    (await read(w, 'manager', TASK, paint)).values[TASK_HOURS],
    '0.33',
  );
  const shown = await read(w, 'manager', JOB, job);
  assert.deepEqual(shown.withheld, []);
  // 2 x 1200 s = 0.6667 h: 0.67, never 0.33 + 0.33 = 0.66.
  assert.equal(
    shown.values[JOB_LINES],
    '0.67',
    'the record does not show the hours of its lines, rounded once',
  );
  const empty = await read(w, 'manager', JOB, await w.record(JOB, 'J-EMPTY'));
  assert.equal(empty.values[JOB_LINES], '0.00');
});

test('time on the record and time on its line are each counted once', async () => {
  const at = await world();
  const { w } = at;
  const job = await w.record(JOB, 'J-BOTH');
  const line = await task(w, job, 'Paint the frame');
  await clocked(at, JOB, job, 60);
  await clocked(at, TASK, line, 30);
  const { values } = await read(w, 'manager', JOB, job);
  assert.deepEqual(
    [values[JOB_OWN], values[JOB_LINES], values[JOB_ALL]],
    ['1.00', '0.50', '1.5'],
    'an entry was not counted',
  );
  // Even a line that carries its record's own ID has only its own time.
  const same = await w.record(JOB, 'J-SAME');
  await task(w, same, 'Paint the frame', COMPANY, same);
  await clocked(at, JOB, same, 60);
  await clocked(at, TASK, same, 30);
  const twice = (await read(w, 'manager', JOB, same)).values;
  assert.deepEqual(
    [twice[JOB_OWN], twice[JOB_LINES], twice[JOB_ALL]],
    ['1.00', '0.50', '1.5'],
    'an entry was counted twice',
  );
});

test('an open clock on a line is not counted, and one person has one clock at a time across a record and its lines', async () => {
  const { w, at } = await world();
  const job = await w.record(JOB, 'J-OPEN');
  const line = await task(w, job, 'Paint the frame');
  await at(1);
  assert.equal((await w.clockIn(w.ana, TASK, line)).state, 'open');
  await at(30);
  assert.equal(
    (await read(w, 'manager', JOB, job)).values[JOB_LINES],
    '0.00',
    'an open clock was counted',
  );
  assert.equal(
    await outcome(w.clockIn(w.ana, JOB, job)),
    'timeClock.alreadyClockedIn',
  );
  await w.settle();
  assert.equal((await read(w, 'manager', JOB, job)).values[JOB_LINES], '0.50');
});

test('SMALL-GAPS-271: hours that still run are said beside the total, of the line, of the record and of a figure made of them', async () => {
  const at = await world();
  const { w } = at;
  const job = await w.record(JOB, 'J-RUNNING');
  const weld = await task(w, job, 'Weld');
  const grind = await task(w, job, 'Grind');
  await clocked(at, TASK, weld, 90);
  await clocked(at, TASK, grind, 45);
  const running = async (actor: DemoActor, local: string, recordId: string) =>
    (await read(w, actor, local, recordId)).running;
  assert.equal(await running('manager', JOB, job), undefined);
  await at.at(1);
  assert.equal((await w.clockIn(w.ana, TASK, weld)).state, 'open');
  await at.at(30);
  const shown = await read(w, 'manager', JOB, job);
  assert.equal(shown.values[JOB_LINES], '2.25', 'a running clock was added');
  const half = { clocks: 1, hours: '0.50' };
  assert.deepEqual(
    shown.running,
    // "All hours" is worked out from the hours of the lines.
    { [JOB_LINES]: half, [JOB_ALL]: null },
    'the total left out a running clock without a word',
  );
  assert.deepEqual(await running('manager', TASK, weld), {
    [TASK_HOURS]: half,
  });
  assert.equal(await running('manager', TASK, grind), undefined);
  const restore = await without(w, w.ben, ENTRIES_PERMISSION(TASK));
  try {
    for (const [local, recordId] of [
      [JOB, job],
      [TASK, weld],
    ] as const)
      assert.equal(
        await running('buyer', local, recordId),
        undefined,
        'a running clock was told to somebody who may not see the time',
      );
    // The database says nothing either, behind the first check.
    assert.deepEqual(
      await runningRows(w, weld),
      [],
      'the database told a running clock to somebody without the right',
    );
  } finally {
    await restore();
  }
  assert.deepEqual(await runningRows(w, weld), [
    { record: weld, clocks: '1', seconds: '1800' },
  ]);
  await w.settle();
  const after = await read(w, 'manager', JOB, job);
  assert.equal(after.values[JOB_LINES], '2.75');
  assert.equal(after.running, undefined);
});

/** What Ben reads of a job without `permission`, then with it again. */
async function hiddenWithout(permission: string) {
  const at = await world();
  const { w } = at;
  const job = await w.record(JOB, 'J-HIDDEN');
  await clocked(at, JOB, job, 60);
  await clocked(at, TASK, await task(w, job, 'Paint the frame'), 30);
  const none = await w.record(JOB, 'J-HIDDEN-EMPTY');
  const restore = await without(w, w.ben, permission);
  try {
    const shown = await read(w, 'buyer', JOB, job);
    assert.ok(
      shown.withheld.includes(JOB_LINES),
      'the hours of the lines were shown to somebody who may not see them',
    );
    assert.equal(Object.hasOwn(shown.values, JOB_LINES), false);
    // The sum of both is hidden with it: the job's own hour is no total.
    assert.ok(shown.withheld.includes(JOB_ALL), 'a smaller sum was shown');
    assert.equal(Object.hasOwn(shown.values, JOB_ALL), false);
    assert.equal(shown.values[JOB_OWN], '1.00');
    const empty = await read(w, 'buyer', JOB, none);
    assert.ok(empty.withheld.includes(JOB_LINES), 'no lines read as 0');
  } finally {
    await restore();
  }
  assert.equal((await read(w, 'buyer', JOB, job)).values[JOB_LINES], '0.50');
}

test('who may not see the time of the lines reads Hidden on the record, never a smaller number', async (t) => {
  await hiddenWithout(ENTRIES_PERMISSION(TASK));
  // The database decides it again by itself, behind the first check.
  const authorize = PostgresCurrentPolicyGateway.prototype.authorize;
  t.mock.method(
    PostgresCurrentPolicyGateway.prototype,
    'authorize',
    async function (
      this: PostgresCurrentPolicyGateway,
      request: Parameters<typeof authorize>[0],
    ) {
      const result = await authorize.call(this, request);
      return request.permissionId === ENTRIES_PERMISSION(TASK)
        ? { ...result, decision: 'ALLOW' }
        : result;
    },
  );
  await hiddenWithout(ENTRIES_PERMISSION(TASK));
});

test('who may not read the lines at all reads Hidden too', async () => {
  await hiddenWithout(`${NS}:permission.${TASK}_read`);
});

test('who removes a line reads that its hours leave the record, and it does; without the right to its time no figure is told', async () => {
  const at = await world();
  const { w } = at;
  const job = await w.record(JOB, 'J-REMOVE');
  const line = await task(w, job, 'Paint the frame');
  const other = await task(w, job, 'Sand the frame');
  const words = (actor: DemoActor, recordId: string) =>
    w.run(actor, async (view) => {
      const result = await w.world.runtime.queryGateway.invoke(view, {
        schemaVersion: 'northstar.semantic-query-request/v1',
        queryId: GET(TASK),
        arguments: { recordId, [GET_SCOPE(TASK)]: COMPANY },
      } as never);
      return lineRemovalWords(view, result.records[0]!);
    });
  await clocked(at, TASK, line, 30);
  await clocked(at, TASK, other, 15);
  const said = await words('manager', line);
  assert.equal(
    said,
    '0.50 hours are clocked on this line. Once the line is removed, the Job no longer adds them up. The time entries are kept.',
    'hours left the record without a word',
  );
  const none = await task(w, job, 'Not begun');
  assert.equal(await words('manager', none), null);
  // What is a line is read from the design, not from what a person may read:
  // "Merge duplicate" never comes back on it.
  assert.deepEqual(
    await w.run('buyer', async (view) => [
      isRecordLine(view, `${NS}:entity.${TASK}`),
      isRecordLine(view, `${NS}:entity.${JOB}`),
    ]),
    [true, false],
  );
  const restore = await without(w, w.ben, ENTRIES_PERMISSION(TASK));
  try {
    const hidden = await words('buyer', line);
    assert.match(hidden!, /^You may not see the time of this line\./u);
    assert.doesNotMatch(hidden!, /[0-9]/u, 'a hidden figure was told');
    assert.equal(await words('buyer', none), hidden, 'an empty line is told');
  } finally {
    await restore();
  }
  // What the sentence says is what happens.
  assert.equal((await read(w, 'manager', JOB, job)).values[JOB_LINES], '0.75');
  assert.equal((await archive(w, TASK, line)).outcome, 'succeeded');
  assert.equal((await read(w, 'manager', JOB, job)).values[JOB_LINES], '0.25');
  const kept = await w.admin.query(
    'SELECT 1 FROM platform.time_entry_heads WHERE tenant_id=$1 AND record_id=$2',
    [w.tenant, line],
  );
  assert.equal(kept.rowCount, 1);
});

test('a line of another company never adds to a record', async () => {
  const at = await world();
  const { w } = at;
  const job = await w.record(JOB, 'J-WALL');
  await clocked(at, TASK, await task(w, job, 'Ours'), 30);
  const theirs = await w.record(JOB, 'J-THEIRS', w.companyB);
  const foreign = await task(w, theirs, 'Theirs', w.companyB);
  await clocked(at, TASK, foreign, 60);
  // Storage refuses it (the key carries the company), so it is forged with
  // the key's triggers off: the read must not trust storage.
  const { rows } = await w.admin.query<{
    plan: {
      entities: {
        entityId: string;
        physicalTableName: string;
        recordIdentity: { column: string };
      }[];
      relations: {
        relationId: string;
        relationColumn: { physicalName: string };
      }[];
    };
  }>(
    `SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
       FROM platform.active_release_pointers p
       JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
       JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
       JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
        AND blob.artifact_kind = 'projectionChunk'
      WHERE p.tenant_id = $1
        AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`,
    [w.tenant],
  );
  const { plan } = rows[0]!;
  const lines = plan.entities.find(
    (entity) => entity.entityId === `${NS}:entity.${TASK}`,
  )!;
  const parent = plan.relations.find(
    (relation) => relation.relationId === TASK_PARENT,
  )!.relationColumn.physicalName;
  const forge = await w.admin.connect();
  try {
    await forge.query('BEGIN');
    await forge.query('SET LOCAL session_replication_role = replica');
    await forge.query(
      `UPDATE north_star_module.${escapeIdentifier(lines.physicalTableName)}
          SET ${escapeIdentifier(parent)} = $1
        WHERE ${escapeIdentifier(lines.recordIdentity.column)} = $2`,
      [job, foreign],
    );
    await forge.query('COMMIT');
  } finally {
    forge.release();
  }
  const shown = await read(w, 'manager', JOB, job);
  assert.ok(
    shown.withheld.includes(JOB_LINES),
    'the record added a line of another company',
  );
  assert.equal(Object.hasOwn(shown.values, JOB_LINES), false);
});

test('clocking out still works on an archived line of an archived record, and no new clock starts there', async () => {
  const { w, at } = await world();
  const job = await w.record(JOB, 'J-ARCHIVED');
  const line = await task(w, job, 'Paint the frame');
  await at(1);
  const byTask = await w.clockIn(w.ana, TASK, line);
  const byBar = await w.clockIn(w.ben, TASK, line);
  assert.equal(byBar.state, 'open');
  await assert.rejects(
    archive(w, JOB, job),
    /record has active dependent records/u,
    'a record was archived over its live line',
  );
  assert.equal((await archive(w, TASK, line)).outcome, 'succeeded');
  assert.equal((await archive(w, JOB, job)).outcome, 'succeeded');
  await at(15);
  const out = await w.clockOut(w.ana, TASK, line, String(byTask.entryId), 1);
  assert.equal(out.seconds, 900, 'a person was locked into a clock');
  // The top bar's own clock-out.
  await w.settle();
  assert.equal(
    (await w.heads()).filter((head) => head.state === 'open').length,
    0,
  );
  assert.notEqual(await outcome(w.clockIn(w.ana, TASK, line)), 'succeeded');
});

/** Presses an action of the job as it is now; the refusal, or null. */
async function press(w: TimeWorld, job: string, action: string) {
  const expectedRevision = await revisionOf(w, JOB, job);
  return w.world
    .invoke(`${JOB}_action_${action}`, {
      recordId: job,
      expectedRevision,
    } as never)
    .then(
      (done) => {
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return null;
      },
      (error: unknown) => error as Error & { code?: string },
    );
}

test('a record waits for whoever is clocked in on a line of it: Close, and an action with the rule', async () => {
  const { w, at } = await world();
  const job = await w.record(JOB, 'J-WAIT');
  const line = await task(w, job, 'Paint the frame');
  const first = number;
  const other = await task(w, job, 'Weld the frame');
  const second = number;
  await at(1);
  const entry = await w.clockIn(w.ana, TASK, line);
  const pause = await press(w, job, 'pause');
  assert.match(
    String(pause?.message),
    new RegExp(
      `Someone is still clocked in on line ${String(first)} of J-WAIT\\.`,
      'u',
    ),
    'the rule does not see who is clocked in on a line',
  );
  const close = await press(w, job, 'close');
  assert.equal(close?.code, 'MODULE_RECORD_STILL_HAS', String(close));
  assert.match(
    close.message,
    new RegExp(
      `while someone is still clocked in on line ${String(first)} of this record\\. That person presses Clock out first`,
      'u',
    ),
  );
  // Of two people on two lines both lines are named, and no number of people:
  // the time of a line is a right of its own.
  const ben = await w.clockIn(w.ben, TASK, other);
  assert.match(
    String((await press(w, job, 'close'))?.message),
    new RegExp(
      `while people are still clocked in on lines ${String(first)} and ${String(second)} of this record`,
      'u',
    ),
  );
  await w.clockOut(w.ben, TASK, other, String(ben.entryId), 1);
  // A line that is removed meanwhile still has its clock.
  await archive(w, TASK, line);
  assert.ok(await press(w, job, 'pause'), 'a removed line hides its clock');
  assert.ok(await press(w, job, 'close'));
  await w.clockOut(w.ana, TASK, line, String(entry.entryId), 1);
  assert.equal(await press(w, job, 'pause'), null);
  assert.equal(await press(w, job, 'resume'), null);
  assert.equal(await press(w, job, 'close'), null);

  // A clock its person forgot on a line locks neither.
  const left = await w.record(JOB, 'J-LEFT');
  const forgot = await task(w, left, 'Paint the frame');
  await at(1);
  await w.clockIn(w.ana, TASK, forgot);
  assert.ok(await press(w, left, 'close'));
  await at(25 * 60);
  assert.equal(
    await press(w, left, 'pause'),
    null,
    'a clock its person forgot on a line locks the record',
  );
  assert.equal(await press(w, left, 'resume'), null);
  assert.equal(await press(w, left, 'close'), null);
  await w.settle();
});

test('an action of another record clocks its person in on the line it names', async () => {
  const { w, at } = await world();
  const job = await w.record(JOB, 'J-VISIT');
  const line = await task(w, job, 'Paint the frame');
  await at(1);
  const visit = randomUUID();
  const made = await w.world.invoke(`${VISIT}_create`, {
    recordId: visit,
    legalEntityId: COMPANY,
    values: { [`${NS}:field.${VISIT}_name`]: 'Tuesday' },
    relations: { [`${NS}:relation.${VISIT}_task`]: line },
  });
  assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  const { operationGateway, operationMediation } = w.world.runtime;
  const operationId = `${NS}:operation.${VISIT}_action_go`;
  const reviewed = await w.run('manager', (view) =>
    operationGateway.prepareMoveReview(
      view,
      operationMediation.issueInvocation(view, 'UI'),
      operationId,
      visit,
      COMPANY,
    ),
  );
  assert.ok(
    reviewed.grant,
    `the list is refused because the task shows clocked hours: ${JSON.stringify(reviewed.review)}`,
  );
  const done = await w.run('manager', (view) =>
    operationGateway.invoke(
      view,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input: reviewed.input ?? null,
        idempotencyKey: randomUUID(),
        confirmationGrant: reviewed.grant ?? null,
      },
      operationMediation.issueInvocation(view, 'UI'),
    ),
  );
  assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  assert.match(
    String((await press(w, job, 'close'))?.message),
    new RegExp(`clocked in on line ${String(number)} of this record`, 'u'),
  );
  await w.settle();
  assert.equal(await press(w, job, 'close'), null);
});

test('closing the record while somebody clocks in on its line: one comes after the other', async () => {
  const { w, at } = await world();
  const job = await w.record(JOB, 'J-RACE');
  const line = await task(w, job, 'Paint the frame');
  await at(1);
  // The clock-in holds the line and its job and stops at the server clock (its
  // gate) on one connection; the close on another waits for it.
  const gate = await w.admin.connect();
  const waiting = async (locks: string, never: string) => {
    for (let tries = 0; ; tries += 1) {
      const found = await w.admin.query(
        `SELECT 1 FROM pg_locks WHERE locktype IN (${locks}) AND NOT granted`,
      );
      if (found.rowCount) return;
      assert.ok(tries < 400, never);
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  };
  let refused: Awaited<ReturnType<typeof press>>;
  try {
    await gate.query('SELECT pg_advisory_lock(4242)');
    await w.admin.query('UPDATE public.time_test_clock SET gate = true');
    const clocking = w.clockIn(w.ana, TASK, line);
    await waiting("'advisory'", 'the clock-in never reached its gate');
    const closing = press(w, job, 'close');
    await waiting(
      "'transactionid', 'tuple'",
      'the record closed beside a clock-in on its line',
    );
    await w.admin.query('UPDATE public.time_test_clock SET gate = false');
    await gate.query('SELECT pg_advisory_unlock(4242)');
    assert.equal((await clocking).state, 'open');
    refused = await closing;
  } finally {
    await w.admin.query('UPDATE public.time_test_clock SET gate = false');
    await gate.query('SELECT pg_advisory_unlock_all()');
    gate.release();
  }
  assert.equal(refused?.code, 'MODULE_RECORD_STILL_HAS', String(refused));
  assert.match(
    refused.message,
    new RegExp(`clocked in on line ${String(number)} of this record`, 'u'),
  );
  await at(30);
  await w.settle();
  // One occurrence each for in and out, on the line itself: an automation on
  // the line's own type hears it, one on the record does not.
  const heard = await w.admin.query<{ record_id: string; times: number }>(
    `SELECT record_id, count(*)::int AS times
       FROM platform.record_creation_occurrences
      WHERE tenant_id = $1 AND kind = 'engineFact' AND record_id = ANY($2)
      GROUP BY record_id`,
    [w.tenant, [job, line]],
  );
  assert.deepEqual(heard.rows, [{ record_id: line, times: 2 }]);
  assert.equal((await read(w, 'manager', JOB, job)).values[JOB_LINES], '0.50');
  // The other way round, a clock-in meets the closed record: a record allows
  // that today, and it counts.
  assert.equal(await press(w, job, 'close'), null);
  await clocked({ w, at }, TASK, line, 30);
  assert.equal((await read(w, 'manager', JOB, job)).values[JOB_LINES], '1.00');
});
