// postgres-suite: postgres-69 (estimate 150 s)
/**
 * TIME-TOTALS-1 on PostgreSQL (docs/design-notes/TIME-TOTALS-1-DESIGN.md;
 * FAB-GAPS-3 §5 F4 with the design read's amendments). A Repair order's
 * "Actual hours" over its clocked time and a Job's "Actual hours" that adds
 * its repair orders' hours, read through the serving get, under the real
 * grants, on one world. Every test makes its own records.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import { renderSurfaceRuntimeWithData } from '../../apps/web/src/surface-runtime.js';
import { TIME_TOTAL_OPEN_NOTE } from '../../packages/canonical-model/src/index.js';
import { COMPANY, NS, type DemoActor } from '../agent/agent-world.js';
import {
  ENTRIES_PERMISSION,
  memberships,
  REPAIR,
  timeWorld,
  type TimeWorld,
} from '../helpers/time-clock-world.js';
import {
  GET,
  GET_SCOPE,
  JOB,
  JOB_HOURS,
  JOB_LINK,
  JOB_PERCENT,
  JOB_PLAN,
  ORDER_ENTRIES,
  ORDER_HOURS,
  timeTotalsRelease,
} from '../helpers/time-totals-fixture.js';

const { escapeIdentifier } = pg;
const T = (hhmm: string) => `2031-05-06T${hhmm}:00Z`;

interface Read {
  readonly values: Record<string, unknown>;
  readonly withheld: readonly string[];
}

let shared: Promise<{ w: TimeWorld; at: (minutes: number) => Promise<void> }>;
function world() {
  shared ??= (async () => {
    const w = await timeWorld('time-totals', timeTotalsRelease());
    await w.link(w.ana);
    await w.link(w.ben);
    let minute = 0;
    /** Moves the server clock strictly forward by `minutes`. */
    const at = async (minutes: number) => {
      minute += minutes;
      await w.clock(
        new Date(Date.parse(T('06:00')) + minute * 60_000).toISOString(),
      );
    };
    await at(0);
    return { w, at };
  })();
  return shared;
}

async function job(w: TimeWorld, name: string, planned?: string) {
  const recordId = randomUUID();
  const made = await w.world.invoke(`${JOB}_create`, {
    recordId,
    legalEntityId: COMPANY,
    values: {
      [`${NS}:field.${JOB}_name`]: name,
      ...(planned ? { [JOB_PLAN]: planned } : {}),
    },
    relations: {},
  });
  assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  return recordId;
}

async function order(
  w: TimeWorld,
  name: string,
  jobId?: string,
  company: string = COMPANY,
) {
  const recordId = randomUUID();
  const made = await w.world.invoke(`${REPAIR}_create`, {
    recordId,
    legalEntityId: company,
    values: { [`${NS}:field.${REPAIR}_name`]: name },
    relations: jobId ? { [JOB_LINK]: jobId } : {},
  });
  assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  return recordId;
}

/** Clocks `who` in and out on the record for `minutes`, closed. */
async function clocked(
  w: TimeWorld,
  at: (minutes: number) => Promise<void>,
  recordId: string,
  minutes: number,
  who = w.ana,
) {
  await at(1);
  const opened = await w.clockIn(who, REPAIR, recordId);
  assert.equal(opened.state, 'open', JSON.stringify(opened));
  await at(minutes);
  const closed = await w.clockOut(
    who,
    REPAIR,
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
  company: string = COMPANY,
  snapshot = false,
): Promise<Read> {
  // As the web page reads it: inside one page read snapshot (SPEED-1).
  if (snapshot)
    return w.world.runtime.readSnapshot(() =>
      read(w, actor, local, recordId, company),
    );
  return w.run(actor, async (view) => {
    const result = await w.world.runtime.queryGateway.invoke(view, {
      schemaVersion: 'northstar.semantic-query-request/v1',
      queryId: GET(local),
      arguments: { recordId, [GET_SCOPE(local)]: company },
    } as never);
    assert.equal(result.outcome, 'exact', JSON.stringify(result));
    const record = result.records[0] as unknown as {
      values: Record<string, unknown>;
      withheldFieldIds?: readonly string[];
    };
    return {
      values: record.values,
      withheld: record.withheldFieldIds ?? [],
    };
  });
}

/** The record's page as the web serves it: rendered in a page read snapshot. */
async function page(
  w: TimeWorld,
  actor: DemoActor,
  local: string,
  recordId: string,
): Promise<string> {
  const url = `/?${new URLSearchParams({
    surface: `${NS}:surface.${local}_detail`,
    record: recordId,
    [GET_SCOPE(local)]: COMPANY,
  }).toString()}`;
  const served = await w.world.runtime.readSnapshot((finishReads) =>
    w.run(actor, (view) =>
      renderSurfaceRuntimeWithData(
        view,
        url,
        {
          queryGateway: w.world.runtime.queryGateway,
          operationGateway: w.world.runtime.operationGateway,
          operationMediation: w.world.runtime.operationMediation,
        },
        null,
        { finishReads },
      ),
    ),
  );
  assert.equal(served.statusCode, 200, served.html);
  return served.html;
}

/** Moves the person to a role with every demo grant except the Time list's. */
async function withoutTimeRead(w: TimeWorld, who: TimeWorld['ben']) {
  const role = randomUUID();
  await w.admin.query(
    `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)`,
    [w.tenant, w.environment, role, `time-totals-no-time-${role}`],
  );
  await w.admin.query(
    `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT g.tenant_id,g.environment_id,$3,g.permission_id,g.resource_id
         FROM platform.current_policy_permission_grants g
         JOIN platform.current_policy_memberships m USING (tenant_id,environment_id,role_id)
        WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$4) AND m.revoked_at IS NULL AND g.revoked_at IS NULL
          AND g.permission_id <> $5
       ON CONFLICT DO NOTHING`,
    [w.tenant, w.environment, role, who.principal, ENTRIES_PERMISSION(REPAIR)],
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

test('C-F4b / C-F4d: a record shows the hours of its ended entries, seconds summed and rounded once; an open clock is not counted', async () => {
  const { w, at } = await world();
  const ro = await order(w, 'RO-HOURS');
  for (let i = 0; i < 3; i += 1) await clocked(w, at, ro, 20);
  // Ben's clock stays open on it while the total is read.
  await at(1);
  const open = await w.clockIn(w.ben, REPAIR, ro);
  assert.equal(open.state, 'open');
  await at(45);
  const shown = await read(w, 'manager', REPAIR, ro);
  assert.deepEqual(shown.withheld, []);
  // 3 x 20 min = 3600 s = 1.0 h; three rounded 0.3 h would be 0.9.
  assert.equal(shown.values[ORDER_ENTRIES], '3', 'an open clock was counted');
  assert.equal(
    shown.values[ORDER_HOURS],
    '1.0',
    'the hours were rounded per entry, not once',
  );
  await w.settle();
  const after = await read(w, 'manager', REPAIR, ro);
  assert.equal(after.values[ORDER_HOURS], '1.8', 'the closed clock counts');
  assert.equal(after.values[ORDER_ENTRIES], '4');
});

test('C-F4d: a job adds its repair orders’ clocked seconds and rounds once; its % of plan divides that total', async () => {
  const { w, at } = await world();
  const j = await job(w, 'JOB-ROLLUP', '2');
  for (const name of ['RO-R1', 'RO-R2', 'RO-R3']) {
    const ro = await order(w, name, j);
    await clocked(w, at, ro, 20);
    assert.equal(
      (await read(w, 'manager', REPAIR, ro)).values[ORDER_HOURS],
      '0.3',
    );
  }
  const shown = await read(w, 'manager', JOB, j);
  assert.deepEqual(shown.withheld, []);
  assert.equal(
    shown.values[JOB_HOURS],
    '1.0',
    'the job added rounded hours, not seconds',
  );
  assert.equal(shown.values[JOB_PERCENT], '50');
  const empty = await read(w, 'manager', JOB, await job(w, 'JOB-EMPTY'));
  assert.equal(empty.values[JOB_HOURS], '0.0');
});

test('C-F4c: a reader without the Time list permission sees the record, and its hours and the job’s are Hidden, never 0', async () => {
  const { w, at } = await world();
  const j = await job(w, 'JOB-HIDDEN', '4');
  const ro = await order(w, 'RO-HIDDEN', j);
  await clocked(w, at, ro, 30);
  const restore = await withoutTimeRead(w, w.ben);
  try {
    const shown = await read(w, 'buyer', REPAIR, ro);
    assert.ok(
      shown.withheld.includes(ORDER_HOURS),
      'a reader without the time permission saw the hours',
    );
    assert.ok(shown.withheld.includes(ORDER_ENTRIES));
    assert.equal(Object.hasOwn(shown.values, ORDER_HOURS), false);
    assert.equal(shown.values[`${NS}:field.${REPAIR}_name`], 'RO-HIDDEN');
    const total = await read(w, 'buyer', JOB, j);
    assert.ok(
      total.withheld.includes(JOB_HOURS),
      'a reader without the time permission saw the job hours',
    );
    // The % of plan reads the withheld total, so it is withheld too.
    assert.ok(total.withheld.includes(JOB_PERCENT));
    assert.equal(Object.hasOwn(total.values, JOB_HOURS), false);
  } finally {
    await restore();
  }
  assert.equal((await read(w, 'buyer', REPAIR, ro)).values[ORDER_HOURS], '0.5');
});

test('C-F4a: an entry of another company on the same record is never counted', async () => {
  const { w, at } = await world();
  const ro = await order(w, 'RO-WALL');
  await clocked(w, at, ro, 30);
  // A forged entry on this record id in company B, two days back (the
  // writer cannot make one: a record's company is fixed). It is not counted.
  await w.admin.query(
    `WITH model AS (SELECT * FROM platform.time_entry_revisions
                     WHERE tenant_id=$1 AND record_id=$2 LIMIT 1),
          entry AS (SELECT gen_random_uuid() AS id)
     , rev AS (
       INSERT INTO platform.time_entry_revisions
       SELECT m.tenant_id,m.environment_id,entry.id,1,m.block_id,$3::uuid,m.entity_id,m.record_id,m.principal_id,
              m.worker_entity_id,m.worker_record_id,m.started_at - interval '2 days',m.started_at - interval '2 days' + interval '2 hours',7200,m.work_day - 2,
              m.calendar_id,m.calendar_version,'closed','clockOut','clock','clock',m.actor_principal_id,m.recorded_at,
              NULL,m.release_id,gen_random_uuid(),m.invocation_id
         FROM model m, entry RETURNING *)
     INSERT INTO platform.time_entry_heads
       SELECT tenant_id,environment_id,entry_id,revision,state,principal_id,block_id,entity_id,record_id,company_id,started_at,ended_at FROM rev`,
    [w.tenant, ro, w.companyB],
  );
  const shown = await read(w, 'manager', REPAIR, ro);
  assert.equal(shown.values[ORDER_HOURS], '0.5', 'company B’s 2 h counted');
  assert.equal(shown.values[ORDER_ENTRIES], '1');
});

/**
 * A company-A job with a company-A repair order (30 min) and, forged past the
 * storage key that refuses it, a company-B repair order (60 min) linked to it.
 */
async function foreignJob(
  w: TimeWorld,
  at: (minutes: number) => Promise<void>,
) {
  const j = await job(w, `JOB-WALL-${randomUUID().slice(0, 4)}`);
  await clocked(w, at, await order(w, 'RO-HOME', j), 30);
  const foreign = await order(w, 'RO-FOREIGN', undefined, w.companyB);
  await clocked(w, at, foreign, 60);
  const plan = (
    await w.admin.query<{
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
    )
  ).rows[0]!.plan;
  const orders = plan.entities.find(
    (entity) => entity.entityId === `${NS}:entity.${REPAIR}`,
  )!;
  const link = plan.relations.find(
    (relation) => relation.relationId === JOB_LINK,
  )!.relationColumn.physicalName;
  // Storage refuses this link (its key carries the company), so it is
  // forged with the key's triggers off: the read must not trust storage.
  const forge = await w.admin.connect();
  try {
    await forge.query('BEGIN');
    await forge.query('SET LOCAL session_replication_role = replica');
    await forge.query(
      `UPDATE north_star_module.${escapeIdentifier(orders.physicalTableName)}
          SET ${escapeIdentifier(link)} = $1
        WHERE ${escapeIdentifier(orders.recordIdentity.column)} = $2`,
      [j, foreign],
    );
    await forge.query('COMMIT');
  } finally {
    forge.release();
  }
  return j;
}

test('C-F4a (roll-up): a job with a repair order in another company is Hidden even to a reader of both companies’ time', async () => {
  const { w, at } = await world();
  const j = await foreignJob(w, at);
  const wall = await read(w, 'manager', JOB, j);
  assert.ok(
    wall.withheld.includes(JOB_HOURS),
    'the job summed a repair order of another company',
  );
  assert.equal(Object.hasOwn(wall.values, JOB_HOURS), false);
});

test('C-F4e: a job whose repair order’s time is withheld from the reader shows Hidden, never the partial sum', async () => {
  const { w, at } = await world();
  const j = await foreignJob(w, at);
  // Ana reads time in company A only: the foreign order's time is withheld.
  await memberships(w, w.ana, [COMPANY]);
  try {
    const partial = await read(w, 'manager', JOB, j);
    assert.ok(
      partial.withheld.includes(JOB_HOURS),
      'the job showed a partial sum',
    );
    assert.equal(Object.hasOwn(partial.values, JOB_HOURS), false);
  } finally {
    await memberships(w, w.ana, [null]);
  }
});

test('a record page reads its clocked totals inside the page read snapshot: the hours and the open-clock note to a permitted reader, Hidden to one without the time permission', async () => {
  const { w, at } = await world();
  const j = await job(w, 'JOB-PAGE', '1');
  const ro = await order(w, 'RO-PAGE', j);
  await clocked(w, at, ro, 30);
  // The get inside one page read snapshot, as the page sends it.
  // A read that throws in the snapshot is the failure this test names.
  const failed = (error: unknown): Read => ({
    values: { error: String(error) },
    withheld: [],
  });
  const order_ = await read(w, 'manager', REPAIR, ro, COMPANY, true).catch(
    failed,
  );
  assert.equal(
    order_.values[ORDER_HOURS],
    '0.5',
    `a clocked total failed inside the page read snapshot: ${String(order_.values.error)}`,
  );
  const total = await read(w, 'manager', JOB, j, COMPANY, true);
  assert.equal(total.values[JOB_HOURS], '0.5');
  assert.equal(total.values[JOB_PERCENT], '50');
  // The page itself, the record's own total and the roll-up.
  const noted = `0.5 · ${TIME_TOTAL_OPEN_NOTE}`;
  assert.ok(
    (await page(w, 'manager', REPAIR, ro)).includes(noted),
    'the record page does not show the hours with the open-clock note',
  );
  assert.ok(
    (await page(w, 'manager', JOB, j)).includes(noted),
    'the roll-up page does not show the hours with the open-clock note',
  );
  const restore = await withoutTimeRead(w, w.ben);
  try {
    const hidden = await read(w, 'buyer', REPAIR, ro, COMPANY, true);
    assert.ok(hidden.withheld.includes(ORDER_HOURS));
    for (const [local, recordId] of [
      [REPAIR, ro],
      [JOB, j],
    ] as const) {
      const html = await page(w, 'buyer', local, recordId);
      assert.match(
        html,
        />Hidden</u,
        `the ${local} page does not say Hidden to a reader without the time permission`,
      );
      assert.doesNotMatch(html, /0\.5/u);
      assert.ok(!html.includes(TIME_TOTAL_OPEN_NOTE));
    }
  } finally {
    await restore();
  }
});

test('C-F4c (empty roll-up): a job with no repair orders is Hidden, never 0, to a reader without the time permission', async () => {
  const { w } = await world();
  const empty = await job(w, 'JOB-NONE');
  assert.equal((await read(w, 'manager', JOB, empty)).values[JOB_HOURS], '0.0');
  const restore = await withoutTimeRead(w, w.ben);
  try {
    const shown = await read(w, 'buyer', JOB, empty);
    assert.ok(
      shown.withheld.includes(JOB_HOURS),
      'a reader without the time permission saw 0 on an empty roll-up',
    );
    assert.equal(Object.hasOwn(shown.values, JOB_HOURS), false);
    assert.match(await page(w, 'buyer', JOB, empty), />Hidden</u);
  } finally {
    await restore();
  }
});

test('a time read that fails reports its own error, not the role switch after it', async () => {
  const { w, at } = await world();
  const ro = await order(w, 'RO-FAILS');
  await clocked(w, at, ro, 10);
  const fn = 'platform.time_seconds_for_records(uuid,text,text,uuid[],uuid[])';
  await w.admin.query(
    `REVOKE EXECUTE ON FUNCTION ${fn} FROM north_star_runtime`,
  );
  try {
    for (const snapshot of [false, true]) {
      const error = await read(
        w,
        'manager',
        REPAIR,
        ro,
        COMPANY,
        snapshot,
      ).then(
        () => null,
        (failure: unknown) => failure,
      );
      assert.match(
        String((error as Error | null)?.message ?? error),
        /sqlstate=42501\b/u,
        'the role switch after a failed time read masked its error',
      );
    }
  } finally {
    await w.admin.query(
      `GRANT EXECUTE ON FUNCTION ${fn} TO north_star_runtime`,
    );
  }
  assert.equal(
    (await read(w, 'manager', REPAIR, ro)).values[ORDER_HOURS],
    '0.2',
  );
});
