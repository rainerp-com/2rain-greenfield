// postgres-suite: postgres-552 (estimate 246 s)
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

import {
  compositionRelationTargets,
  loadSurfaceComposition,
  renderCompositionFields,
} from '../../apps/web/src/surface-composition.js';
import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import { canonicalize } from '../../packages/canonical-model/src/index.js';
import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import { provisionLocalDemoAuthorization } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { PostgresWorkflowGateway } from '../../packages/postgres-provider/src/workflow-gateway.js';
import { sha256 } from '../../packages/postgres-provider/src/workflow-execution.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { WorkflowRunPin } from '../../packages/postgres-provider/src/workflow-execution.js';
import {
  detachedFromReadSnapshot,
  withTrustedRequestRead,
} from '../../packages/postgres-provider/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  totalsRead,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, NS, type DemoActor } from '../agent/agent-world.js';
import {
  ENTRIES_PERMISSION,
  headers,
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
  ORDER_PARENT_LINK,
  ORDER_SUB_HOURS,
  timeTotalsRelease,
} from '../helpers/time-totals-fixture.js';

const { escapeIdentifier } = pg;
const T = (hhmm: string) => `2031-05-06T${hhmm}:00Z`;

interface Read {
  readonly values: Record<string, unknown>;
  readonly withheld: readonly string[];
  readonly unread: Readonly<Record<string, string>>;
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
  parentOrder?: string,
) {
  const recordId = randomUUID();
  const made = await w.world.invoke(`${REPAIR}_create`, {
    recordId,
    legalEntityId: company,
    values: { [`${NS}:field.${REPAIR}_name`]: name },
    relations: {
      ...(jobId ? { [JOB_LINK]: jobId } : {}),
      ...(parentOrder ? { [ORDER_PARENT_LINK]: parentOrder } : {}),
    },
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
  const once = () =>
    w.run(actor, async (view) => {
      const result = await w.world.runtime.queryGateway.invoke(view, {
        schemaVersion: 'northstar.semantic-query-request/v1',
        queryId: GET(local),
        arguments: { recordId, [GET_SCOPE(local)]: company },
      } as never);
      assert.equal(result.outcome, 'exact', JSON.stringify(result));
      const record = result.records[0] as unknown as {
        values: Record<string, unknown>;
        withheldFieldIds?: readonly string[];
        unreadTotals?: Readonly<Record<string, string>>;
      };
      return {
        values: record.values,
        unread: record.unreadTotals ?? {},
        withheld: record.withheldFieldIds ?? [],
      };
    });
  // A record page reads inside one read snapshot (SPEED-1), as the app does.
  return snapshot ? w.world.runtime.readSnapshot(() => once()) : once();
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

test('a delegated get reads hours and entry count from a single snapshot', async (t) => {
  const query = pg.Client.prototype.query;
  let reads = 0;
  let barrier: (() => Promise<void>) | undefined;
  // Install before world opens its connections. The request meter binds
  // each client’s query method at connect, and later tests reuse that pool.
  t.mock.method(
    pg.Client.prototype,
    'query',
    function (this: pg.Client, ...args: unknown[]) {
      const result = Reflect.apply(query, this, args);
      if (
        !barrier ||
        typeof args[0] !== 'string' ||
        !args[0].includes('FROM platform.time_seconds_for_records(')
      )
        return result;
      return (result as Promise<pg.QueryResult>).then(async (rows) => {
        if (++reads === 1) await barrier!();
        return rows;
      });
    },
  );
  const { w, at } = await world();
  const ro = await order(w, 'RO-SNAPSHOT');
  const ai = w.world.runtime.aiEmployees;
  const owner = headers('manager');
  const person = headers('buyer');
  const agent = await ai.create(owner, 'Sam');
  await ai.assignRole(owner, agent, 'local-demo-manager', null);
  const employee = await ai.open(person, agent, COMPANY);
  try {
    // Park the reader after the first total has returned. Commit the other
    // writer's 30 minutes before allowing the second SQL statement.
    barrier = () => detachedFromReadSnapshot(() => clocked(w, at, ro, 30));
    const get = () =>
      employee.entry.run(person, async (view) => {
        const result = await w.world.runtime.queryGateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: GET(REPAIR),
          arguments: { recordId: ro, [GET_SCOPE(REPAIR)]: COMPANY },
        });
        const values = result.records[0]!.values;
        return [values[ORDER_HOURS], values[ORDER_ENTRIES]];
      });
    assert.deepEqual(
      await get(),
      ['0.0', '0'],
      'one get mixed hours and entries across a clock-out',
    );
    assert.ok(reads >= 2);
    assert.deepEqual(await get(), ['0.5', '1']);
  } finally {
    barrier = undefined;
    await employee.end();
  }
});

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

test('C-F4c: a reader without the Time list permission sees the record, and its hours and the job’s are Hidden, never 0', async (t) => {
  const { w, at } = await world();
  const j = await job(w, 'JOB-HIDDEN', '4');
  const ro = await order(w, 'RO-HIDDEN', j);
  await clocked(w, at, ro, 30);
  const empty = await job(w, 'JOB-EMPTY-HIDDEN');
  // Deliberately let the outer policy through to exercise the independent
  // SQL withholding controls. The workflow case below tests that policy.
  const authorize = PostgresCurrentPolicyGateway.prototype.authorize;
  t.mock.method(
    PostgresCurrentPolicyGateway.prototype,
    'authorize',
    async function (
      this: PostgresCurrentPolicyGateway,
      request: Parameters<typeof authorize>[0],
    ) {
      const result = await authorize.call(this, request);
      return request.permissionId === ENTRIES_PERMISSION(REPAIR)
        ? { ...result, decision: 'ALLOW' }
        : result;
    },
  );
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
    // A job with no repair orders is decided by the permission too: Hidden.
    const none = await read(w, 'buyer', JOB, empty);
    assert.ok(
      none.withheld.includes(JOB_HOURS),
      'an empty job showed 0 to a reader without the time permission',
    );
  } finally {
    await restore();
  }
  assert.equal((await read(w, 'buyer', REPAIR, ro)).values[ORDER_HOURS], '0.5');
});

test('delegated time totals honor the requesting person and issuance company', async () => {
  const { w, at } = await world();
  const j = await job(w, 'JOB-DELEGATED', '1');
  const ro = await order(w, 'RO-DELEGATED', j);
  await clocked(w, at, ro, 30);
  const ai = w.world.runtime.aiEmployees;
  const owner = headers('manager');
  const person = headers('buyer');
  const agent = await ai.create(owner, 'Remy');
  await ai.assignRole(owner, agent, 'local-demo-manager', null);
  const employee = await ai.open(person, agent, COMPANY);
  const delegated = (local: string, recordId: string) =>
    employee.entry.run(person, async (view) => {
      const result = await w.world.runtime.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: GET(local),
        arguments: { recordId, [GET_SCOPE(local)]: COMPANY },
      });
      assert.equal(result.outcome, 'exact', JSON.stringify(result));
      assert.equal(result.records[0]?.recordId, recordId);
      return result.records[0]!;
    });
  // Both principals have an unrestricted grant. Calling the actual reader
  // below the gateway isolates the issuance's own company boundary.
  const seconds = (company: string) =>
    employee.entry.run(person, (view) =>
      withTrustedRequestRead(
        w.runtimePool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (
            await client.query<{ seconds: string }>(
              'SELECT seconds::text FROM platform.time_seconds_for_records($1,$2,$3,$4,$5,$6)',
              [
                view.release.releaseId,
                ENTRIES_PERMISSION(REPAIR),
                NS + ':entity.' + REPAIR,
                [ro],
                [company],
                [true],
              ],
            )
          ).rows,
      ),
    );
  try {
    assert.equal((await delegated(REPAIR, ro)).values[ORDER_HOURS], '0.5');
    const restore = await withoutTimeRead(w, w.ben);
    try {
      assert.deepEqual(
        await seconds(COMPANY),
        [],
        'an employee showed hours the person could not see',
      );
      const direct = await delegated(REPAIR, ro);
      assert.ok(
        direct.withheldFieldIds?.includes(ORDER_HOURS),
        'an employee showed hours the person could not see',
      );
      assert.ok(direct.withheldFieldIds?.includes(ORDER_ENTRIES));
      assert.equal(Object.hasOwn(direct.values, ORDER_HOURS), false);
      const parent = await delegated(JOB, j);
      assert.ok(parent.withheldFieldIds?.includes(JOB_HOURS));
      assert.ok(parent.withheldFieldIds?.includes(JOB_PERCENT));
      assert.equal(Object.hasOwn(parent.values, JOB_HOURS), false);
    } finally {
      await restore();
    }
    assert.equal((await delegated(JOB, j)).values[JOB_HOURS], '0.5');
    assert.deepEqual(await seconds(COMPANY), [{ seconds: '1800' }]);
    assert.deepEqual(
      await seconds(w.companyB),
      [],
      'an issuance read time outside its company',
    );
  } finally {
    await employee.end();
  }
});

test('a full time roll-up admits 100000 children plus its uncounted parent', async () => {
  const { w } = await world();
  // Use repeated children to exercise the SQL array limit independently
  // of record construction. Grouping returns the child and the parent.
  await w.asRuntime('manager', async (client, view) => {
    const count = async (includeParent: boolean) =>
      (
        await client.query<{ n: number }>(
          `SELECT count(*)::integer AS n FROM platform.time_seconds_for_records(
          $1,$2,$3,array_fill($4::uuid, ARRAY[100000]) || $5::uuid,
          array_fill($6::uuid, ARRAY[100001]),array_fill(true, ARRAY[100000]) || $7::boolean)`,
          [
            view.release.releaseId,
            ENTRIES_PERMISSION(REPAIR),
            NS + ':entity.' + REPAIR,
            randomUUID(),
            randomUUID(),
            COMPANY,
            includeParent,
          ],
        )
      ).rows[0]!.n;
    assert.equal(
      await count(false),
      2,
      'the parent displaced the last allowed child',
    );
    assert.equal(
      await count(true),
      0,
      'the extra slot counted an additional child',
    );
  });
});

test('workflow result excludes clocked totals denied at activation or revoked later', async () => {
  const { w, at } = await world();
  const j = await job(w, 'JOB-WORKFLOW', '2');
  const ro = await order(w, 'RO-WORKFLOW', j);
  await clocked(w, at, ro, 30);
  const gateway = new PostgresWorkflowGateway(w.runtimePool, [], null);
  const who = {
    tenantId: w.tenant,
    environmentId: w.environment,
    principalId: w.ana.principal,
  };
  const view = await gateway.loadView(who);
  const grants = (
    await w.admin.query<{
      permission_id: string;
      resource_id: string;
      legal_entity_id: string | null;
      role_id: string;
    }>(
      `SELECT g.permission_id,g.resource_id,m.legal_entity_id,m.role_id
     FROM platform.current_policy_permission_grants g
     JOIN platform.current_policy_memberships m USING (tenant_id,environment_id,role_id)
     WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3)
       AND g.revoked_at IS NULL AND m.revoked_at IS NULL`,
      [w.tenant, w.environment, w.ben.principal],
    )
  ).rows;
  const pin: WorkflowRunPin = {
    tenant_id: w.tenant,
    environment_id: w.environment,
    trigger_principal_id: w.ben.principal,
    legal_entity_id: COMPANY,
    trigger_record_id: ro,
    record_type: null,
    event_id: randomUUID(),
    kind: null,
    from_state: null,
    to_state: null,
    fact_id: null,
    subject_id: null,
    run_id: randomUUID(),
    instance_id: randomUUID(),
    pointer_id: view.pointer.pointerId,
    release_id: view.release.releaseId,
    release_root: view.release.contentHash,
    initial_fence: String(view.pointer.fence),
    execution_fence: String(view.pointer.fence),
    automation_principal_id: w.ana.principal,
    approver_id: w.ben.principal,
    grants: { queries: [GET(REPAIR), GET(JOB)], operations: [] },
    unattended_operations: {},
    approver_grants: grants.map((g) => [
      g.permission_id,
      g.resource_id,
      g.legal_entity_id,
      g.role_id,
    ]),
  };
  // The gateway output is the value handed to persistEffectResult. Use its
  // actual serialized values for both own and nested reads.
  const values = async (
    run: WorkflowRunPin,
    local: string,
    recordId: string,
  ) => {
    const payload = await gateway.dispatch(
      run,
      {
        kind: 'query',
        id: GET(local),
        input: { recordId, [GET_SCOPE(local)]: COMPANY },
      },
      randomUUID(),
    );
    const result = JSON.parse(canonicalize(payload)) as {
      records: { recordId: string; values: Record<string, unknown> }[];
    };
    assert.equal(result.records[0]?.recordId, recordId);
    return result.records[0]!.values;
  };
  const allowed = async () => {
    assert.equal((await values(pin, REPAIR, ro))[ORDER_HOURS], '0.5');
    assert.equal((await values(pin, JOB, j))[JOB_HOURS], '0.5');
  };
  const denied = async (run: WorkflowRunPin) => {
    const own = await values(run, REPAIR, ro);
    assert.equal(
      Object.hasOwn(own, ORDER_HOURS),
      false,
      'workflow received forbidden clocked hours',
    );
    assert.equal(Object.hasOwn(own, ORDER_ENTRIES), false);
    const parent = await values(run, JOB, j);
    assert.equal(
      Object.hasOwn(parent, JOB_HOURS),
      false,
      'workflow received forbidden child hours',
    );
    assert.equal(Object.hasOwn(parent, JOB_PERCENT), false);
  };
  await allowed();
  await denied({
    ...pin,
    approver_grants: pin.approver_grants.filter(
      ([p]) => p !== ENTRIES_PERMISSION(REPAIR),
    ),
  });
  // Revoke only the pinned time grant on the existing role. Changing roles
  // here would invalidate the workflow's own GET and mask a time leak.
  const grant = grants.find(
    (g) => g.permission_id === ENTRIES_PERMISSION(REPAIR),
  )!;
  const change = (revoke: boolean) =>
    w.admin.query(
      `UPDATE platform.current_policy_permission_grants SET revoked_at=CASE WHEN $5 THEN clock_timestamp() ELSE NULL END
     WHERE (tenant_id,environment_id,role_id,permission_id)=($1,$2,$3,$4)`,
      [w.tenant, w.environment, grant.role_id, grant.permission_id, revoke],
    );
  assert.equal((await change(true)).rowCount, 1);
  try {
    await denied(pin);
  } finally {
    await change(false);
  }
  await allowed();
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

test('TOTALS-ROOM-1 and TOTALS-FREE-1: a job adds the time of 100,000 repair orders; with one more it says that it is too large, and stays Hidden to who may not read the time', async () => {
  const { w, at } = await world();
  const j = await job(w, 'JOB-MANY', '4');
  const ro = await order(w, 'RO-MANY', j);
  await clocked(w, at, ro, 30);
  const more = async (many: number) => {
    const { rows } = await w.admin.query<{ relation: string }>(
      `SELECT table_name AS relation FROM information_schema.tables WHERE table_schema = 'north_star_module'`,
    );
    let copied = 0;
    const client = await w.admin.connect();
    try {
      await client.query("SET session_replication_role = 'replica'");
      for (const { relation } of rows) {
        const { rows: columns } = await client.query<{ name: string }>(
          `SELECT column_name AS name FROM information_schema.columns
          WHERE table_schema = 'north_star_module' AND table_name = $1 AND is_generated = 'NEVER'`,
          [relation],
        );
        if (!columns.some(({ name }) => name === 'record_id')) continue;
        const into = columns
          .map(({ name }) => escapeIdentifier(name))
          .join(', ');
        const from = columns
          .map(({ name }) =>
            name === 'record_id'
              ? 'gen_random_uuid()'
              : `one.${escapeIdentifier(name)}`,
          )
          .join(', ');
        const done = await client.query(
          `INSERT INTO north_star_module.${escapeIdentifier(relation)} (${into})
         SELECT ${from} FROM north_star_module.${escapeIdentifier(relation)} one, generate_series(1, $2::int)
          WHERE one.record_id = $1`,
          [ro, many],
        );
        copied += done.rowCount ?? 0;
      }
    } finally {
      await client.query("SET session_replication_role = 'origin'");
      client.release();
    }
    assert.equal(copied, many);
  };
  // More than the 100 its design wrote down: the time of all of them, and of
  // one more that is saved then.
  await more(99_998);
  const last = await order(w, 'RO-LAST', j);
  await clocked(w, at, last, 60);
  const all = await read(w, 'manager', JOB, j);
  assert.deepEqual(all.unread, {});
  assert.equal(all.values[JOB_HOURS], '1.5');
  await more(1);
  const shown = await read(w, 'manager', JOB, j);
  assert.equal(shown.values[JOB_HOURS], null);
  assert.equal(shown.values[JOB_PERCENT], null);
  assert.deepEqual(
    [shown.unread[JOB_HOURS], shown.unread[JOB_PERCENT]],
    ['tooLarge', 'tooLarge'],
  );
  const restore = await withoutTimeRead(w, w.ben);
  try {
    const hidden = await read(w, 'buyer', JOB, j);
    assert.ok(hidden.withheld.includes(JOB_HOURS));
    assert.deepEqual(hidden.unread, {});
  } finally {
    await restore();
  }
});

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

test('a record page reads clocked totals inside its read snapshot, for a permitted and a withheld reader', async () => {
  const { w, at } = await world();
  const j = await job(w, 'JOB-PAGE', '1');
  const ro = await order(w, 'RO-PAGE', j);
  await clocked(w, at, ro, 30);
  const own = await read(w, 'manager', REPAIR, ro, COMPANY, true);
  assert.equal(own.values[ORDER_HOURS], '0.5');
  assert.equal(own.values[ORDER_ENTRIES], '1');
  const rolled = await read(w, 'manager', JOB, j, COMPANY, true);
  assert.equal(rolled.values[JOB_HOURS], '0.5');
  assert.equal(rolled.values[JOB_PERCENT], '50');
  const restore = await withoutTimeRead(w, w.ben);
  try {
    const hidden = await read(w, 'buyer', REPAIR, ro, COMPANY, true);
    assert.ok(hidden.withheld.includes(ORDER_HOURS));
    const hiddenJob = await read(w, 'buyer', JOB, j, COMPANY, true);
    assert.ok(hiddenJob.withheld.includes(JOB_HOURS));
  } finally {
    await restore();
  }
});

test('confirm 1: a repair order under a repair order adds only its sub-orders’ hours, never its own, at every depth', async () => {
  const { w, at } = await world();
  const top = await order(w, 'RO-TOP');
  await clocked(w, at, top, 30);
  const a = await order(w, 'RO-SUB-A', undefined, COMPANY, top);
  await clocked(w, at, a, 20);
  const b = await order(w, 'RO-SUB-B', undefined, COMPANY, top);
  await clocked(w, at, b, 40);
  const leaf = await order(w, 'RO-LEAF', undefined, COMPANY, a);
  await clocked(w, at, leaf, 60);
  const shown = await read(w, 'manager', REPAIR, top);
  assert.deepEqual(shown.withheld, []);
  assert.equal(shown.values[ORDER_HOURS], '0.5');
  // 20 + 40 min: never its own 30 min (1.5), never the leaf's 60 (2.0).
  assert.equal(
    shown.values[ORDER_SUB_HOURS],
    '1.0',
    'the roll-up added the totalling order’s own hours',
  );
  // One level down: the leaf's 60 min only, never A's own 20 (1.3).
  const middle = await read(w, 'manager', REPAIR, a);
  assert.equal(middle.values[ORDER_HOURS], '0.3');
  assert.equal(
    middle.values[ORDER_SUB_HOURS],
    '1.0',
    'a sub-order’s roll-up added its own hours',
  );
  // No sub-orders: zero, never its own 60 min, and still decided by the
  // permission (below).
  const bottom = await read(w, 'manager', REPAIR, leaf);
  assert.equal(bottom.values[ORDER_HOURS], '1.0');
  assert.equal(
    bottom.values[ORDER_SUB_HOURS],
    '0.0',
    'an order with no sub-orders showed its own hours',
  );
  const restore = await withoutTimeRead(w, w.ben);
  try {
    for (const id of [top, leaf]) {
      const hidden = await read(w, 'buyer', REPAIR, id);
      assert.ok(hidden.withheld.includes(ORDER_SUB_HOURS));
      assert.equal(Object.hasOwn(hidden.values, ORDER_SUB_HOURS), false);
    }
  } finally {
    await restore();
  }
});

/**
 * The Repair order's record page as the app renders it (inside one read
 * snapshot), with its two clocked totals placed on the page as an owner
 * places a field: the page call site of `clockedTotalCells`.
 */
async function page(w: TimeWorld, actor: DemoActor, recordId: string) {
  return w.world.runtime.readSnapshot(() =>
    w.run(actor, async (view) => {
      const found = readCompiledSurfaceManifest(view).surfaces.find(
        (surface) => surface.surfaceId === `${NS}:surface.${REPAIR}_detail`,
      );
      assert.ok(found?.composition);
      const placed = (field: string, label: string, orderKey: number) => ({
        columnId: field.replace(':field.', ':column.'),
        label,
        orderKey,
        field,
        showWhenEmpty: true,
      });
      const surface = {
        ...found,
        composition: {
          ...found.composition,
          fields: [
            ...found.composition.fields,
            placed(ORDER_HOURS, 'Actual hours', 900),
            placed(ORDER_SUB_HOURS, 'Sub-order hours', 910),
          ],
        },
      } as typeof found;
      const got = await w.world.runtime.queryGateway.invoke(view, {
        schemaVersion: 'northstar.semantic-query-request/v1',
        queryId: surface.dataSourceQueryId,
        arguments: {
          recordId,
          includeArchived: false,
          [GET_SCOPE(REPAIR)]: COMPANY,
          relationTargets: [...compositionRelationTargets(view, surface)],
        },
      } as never);
      assert.equal(got.outcome, 'exact', JSON.stringify(got));
      const data = await loadSurfaceComposition(
        view,
        surface,
        got.records[0]!,
        '/record',
        COMPANY,
        w.world.runtime,
      );
      assert.equal(data.fieldsFailed, false, 'the record page failed');
      return renderCompositionFields(surface, data);
    }),
  );
}

test('review 5: the record page shows a clocked total, and Hidden (never 0) to a reader without the time permission', async () => {
  const { w, at } = await world();
  const ro = await order(w, 'RO-PAGE-CELLS');
  await clocked(w, at, ro, 30);
  const shown = await page(w, 'manager', ro);
  assert.match(
    shown,
    /<dt>Actual hours<\/dt><dd>0\.5<\/dd>/u,
    'the record page showed no clocked total',
  );
  // TOTALS-LINE-1: the figure is also the way to the orders it adds up.
  assert.match(
    shown,
    /<dt>Sub-order hours<\/dt><dd><a data-total-opens [^>]*>0\.0<\/a><\/dd>/u,
  );
  const restore = await withoutTimeRead(w, w.ben);
  try {
    const hidden = await page(w, 'buyer', ro);
    assert.match(
      hidden,
      /<dt>Actual hours<\/dt><dd>Hidden<\/dd>/u,
      'a withheld clocked total does not read Hidden',
    );
    assert.match(hidden, /<dt>Sub-order hours<\/dt><dd>Hidden<\/dd>/u);
    assert.doesNotMatch(hidden, /Unavailable|0\.5/u);
  } finally {
    await restore();
  }
});

test('TOTALS-SHOWN-1: a read that shows some totals works out no other clocked one, and names each as withheld', async () => {
  const { w, at } = await world();
  const j = await job(w, 'J-ONLY', '2');
  const ro = await order(w, 'RO-ONLY', j);
  await clocked(w, at, ro, 30);
  const only = (local: string, recordId: string, shown: readonly string[]) =>
    w.run('manager', async (view) => {
      const get = registeredSemanticQueryFromPinnedView(view, GET(local));
      assert.ok(get?.queryType === 'get');
      const result = await w.world.runtime.queryGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: GET(local),
          arguments: { recordId, [GET_SCOPE(local)]: COMPANY },
        },
        { onlyTotals: totalsRead(get, shown) },
      );
      const { values, withheldFieldIds = [] } = result.records[0]!;
      return { values, withheld: withheldFieldIds };
    });
  const one = await only(REPAIR, ro, [ORDER_HOURS]);
  assert.equal(one.values[ORDER_HOURS], '0.5');
  assert.deepEqual(
    [...one.withheld].sort(),
    [ORDER_ENTRIES, ORDER_SUB_HOURS].sort(),
  );
  // A formula brings the totals it reads; one nobody asked for tells nothing.
  const percent = await only(JOB, j, [JOB_PERCENT]);
  assert.equal(percent.values[JOB_PERCENT], '25');
  const none = await only(JOB, j, []);
  assert.deepEqual([...none.withheld].sort(), [JOB_HOURS, JOB_PERCENT].sort());
  assert.equal(Object.hasOwn(none.values, JOB_PERCENT), false);
});

// BATCH-250A (LABOUR-COST-1 review M4): a workflow's own identity (its
// automation principal) holds what its current-policy memberships grant,
// intersected with the approver's pinned grants and limited to the calls its
// definition declares (workflow-gateway.ts dispatch). Without a person it may
// only create (an update needs a human-approved step, whose dispatch runs the
// same policy). A write to an owner-built record returns the record, so the
// operation gateway also asks for the record's read: a workflow identity that
// holds only the create is refused at the live policy, and with the read the
// same unattended call passes it.
test('review M4: a workflow that only writes an owner-built record needs the record read', async () => {
  const { w } = await world();
  const gateway = new PostgresWorkflowGateway(w.runtimePool, [], null);
  const view = await gateway.loadView({
    tenantId: w.tenant,
    environmentId: w.environment,
    principalId: w.ben.principal,
  });
  const approverGrants = (
    await w.admin.query<{
      permission_id: string;
      resource_id: string;
      legal_entity_id: string | null;
      role_id: string;
    }>(
      `SELECT g.permission_id,g.resource_id,m.legal_entity_id,m.role_id
     FROM platform.current_policy_permission_grants g
     JOIN platform.current_policy_memberships m USING (tenant_id,environment_id,role_id)
     WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3)
       AND g.revoked_at IS NULL AND m.revoked_at IS NULL`,
      [w.tenant, w.environment, w.ben.principal],
    )
  ).rows;
  const CREATE = `${NS}:operation.${JOB}_create`;
  const operation = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((candidate) => candidate.operationId === CREATE)!;
  assert.equal(operation.confirmation, 'none');
  const automation = randomUUID();
  // Provisioned as the workflow suites provision a workflow identity: the
  // runtime boundary bindings plus the named application bindings.
  const provision = (actions: readonly string[]) =>
    provisionLocalDemoAuthorization(
      w.admin,
      {
        tenantId: w.tenant,
        environmentId: w.environment,
        principalId: automation,
      },
      actions.map((action) => ({
        action,
        permissionId: `${NS}:permission.${JOB}_${action}`,
        resourceId: `${NS}:entity.${JOB}`,
      })),
      `m4-workflow-${automation.slice(0, 8)}`,
    );
  await provision(['create']);
  const pin: WorkflowRunPin = {
    tenant_id: w.tenant,
    environment_id: w.environment,
    trigger_principal_id: w.ben.principal,
    legal_entity_id: COMPANY,
    trigger_record_id: randomUUID(),
    record_type: null,
    event_id: randomUUID(),
    kind: null,
    from_state: null,
    to_state: null,
    fact_id: null,
    subject_id: null,
    run_id: randomUUID(),
    instance_id: randomUUID(),
    pointer_id: view.pointer.pointerId,
    release_id: view.release.releaseId,
    release_root: view.release.contentHash,
    initial_fence: String(view.pointer.fence),
    execution_fence: String(view.pointer.fence),
    automation_principal_id: automation,
    approver_id: w.ben.principal,
    grants: { queries: [], operations: [CREATE] },
    unattended_operations: {
      [CREATE]: {
        releaseRoot: view.release.contentHash,
        operationDigest: sha256(canonicalize(operation)),
        inputContractDigest: sha256(canonicalize(operation.inputContract!)),
        reachableWriteEntities: [`${NS}:entity.${JOB}`],
        tierBIntersections: [],
      },
    } as unknown as WorkflowRunPin['unattended_operations'],
    approver_grants: approverGrants.map((g) => [
      g.permission_id,
      g.resource_id,
      g.legal_entity_id,
      g.role_id,
    ]),
  };
  const outcome = () =>
    gateway
      .dispatch(
        pin,
        {
          kind: 'operation',
          id: CREATE,
          input: {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: { [`${NS}:field.${JOB}_name`]: 'JOB-M4' },
            relations: {},
          },
        },
        randomUUID(),
      )
      .then(
        () => 'succeeded',
        (error: unknown) => String((error as Error).message),
      );
  assert.equal(
    await outcome(),
    'current-policy-refused',
    'a workflow identity that may create but not read the record ran the create',
  );
  await provision(['create', 'read']);
  // The live policy now allows it; the executor's next check finds no staged
  // run (this test pins one without a run row), so it stops there.
  assert.equal(
    await outcome(),
    'run-not-runnable',
    'a workflow identity holding the create and the read was refused at the live policy',
  );
});
