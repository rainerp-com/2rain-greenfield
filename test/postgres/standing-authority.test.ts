// postgres-suite: postgres-160 (estimate 13 s)
/**
 * SCHED-3A (migration 0245; ADR-0073 "Standing authority"): the robot, the
 * standing authority and the guard on the audit row, on real logins and, for each
 * race, two connections. Nothing is registered or hosted: every run here is the
 * test's own.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';
import pg from 'pg';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { PostgresSchedules } from '../../packages/postgres-provider/src/schedules.js';
import {
  PostgresStandingAuthorities,
  standingRunIdentity,
  type StandingAuthorityEntry,
} from '../../packages/postgres-provider/src/standing-authority.js';
import {
  AuthenticatedRequestEntryAdapter,
  type TrustedRequestContext,
} from '../../packages/runtime/src/request-context.js';
import {
  scheduleRecurrenceFrom,
  type ClaimedOccurrence,
} from '../../packages/runtime/src/schedule-work.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';
import {
  type EphemeralPostgres,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  dailyAtRecurrence,
  TEST_RECORD_KIND,
} from '../helpers/schedule-test-kind.js';
import {
  decisionDesk,
  giveRole,
  leaseOccurrence,
  personContext,
  signedIn,
  type SignedInOwner,
} from '../helpers/standing-authority.js';

let database: Promise<
  EphemeralPostgres & { runtime: pg.Pool; worker: pg.Pool }
>;
let finish: () => void = () => undefined;
let finished: Promise<void> = Promise.resolve();
before(() => {
  database = new Promise((resolve, reject) => {
    finished = withEphemeralPostgres('standing-authority', async (opened) => {
      const client = await opened.pool.connect();
      try {
        await runMigrations(client, await loadMigrations('db/migrations'));
      } finally {
        client.release();
      }
      const runtime = new pg.Pool({
        ...opened.connection,
        user: 'north_star_runtime',
      });
      const worker = new pg.Pool({
        ...opened.connection,
        user: 'north_star_workflow_worker',
      });
      resolve({ ...opened, runtime, worker });
      await new Promise<void>((done) => {
        finish = done;
      });
      await Promise.all([runtime.end(), worker.end()]);
    }).catch(reject);
  });
});
after(async () => {
  finish();
  await finished;
});

const CREATE: StandingAuthorityEntry = {
  operation: 'test.app:operation.note_create',
  permission: 'test.app:permission.note_create',
  resource: 'test.app:entity.note',
};
const READ: StandingAuthorityEntry = {
  operation: null,
  permission: 'test.app:permission.note_read',
  resource: 'test.app:entity.note',
};
const OTHER_OPERATION = 'test.app:operation.note_archive';
const recurrence = scheduleRecurrenceFrom(
  dailyAtRecurrence,
  (date) => date.getTime(),
  (instant) => new Date(instant),
);
const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
/** What a call came to: 'ok', or the refusal it raised. */
const outcomeOf = (work: Promise<unknown>) =>
  work.then(() => 'ok', message) as Promise<string>;

type Row = Partial<{
  kind: string;
  execution: string;
  initiating: string | null;
  approving: string | null;
  delegator: string | null;
  authority: string | null;
  action: string;
  company: string | null;
  outcome: 'SUCCEEDED' | 'DENIED';
}>;

/** One company with two owners who both hold the listed rights, and a schedule. */
async function world() {
  const { pool: admin, runtime, worker, connection } = await database;
  const scope = { tenantId: randomUUID(), environmentId: randomUUID() };
  const { tenantId, environmentId } = scope;
  const west = randomUUID(),
    east = randomUUID(),
    release = randomUUID();
  await admin.query('INSERT INTO platform.tenants(id,slug) VALUES ($1,$2)', [
    tenantId,
    'standing-' + tenantId,
  ]);
  await admin.query(
    "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'demo')",
    [tenantId, environmentId],
  );
  await seedBusinessCalendar(admin, { tenantId, timeZone: 'America/Toronto' });
  await admin.query(
    `WITH r AS (INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key)
       VALUES ($1,$2,gen_random_uuid(),'notes') RETURNING role_id)
     INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
     SELECT $1,$2,role_id,p,$5 FROM r, unnest(ARRAY[$3,$4]) p`,
    [
      tenantId,
      environmentId,
      CREATE.permission,
      READ.permission,
      CREATE.resource,
    ],
  );
  // The guard is asked before the row's release is; the release is a stand-in.
  const stub = await admin.connect();
  try {
    await stub.query('BEGIN');
    await stub.query("SET LOCAL session_replication_role = 'replica'");
    await stub.query(
      `INSERT INTO platform.tenant_releases(tenant_id,environment_id,release_id,app_package_revision_id,compiler_version,
         compiler_semantic_profile_version,output_protocol_version,content_hash,compiler_attestation_digest,verification_evidence_id,created_by)
       VALUES($1,$2,$3,gen_random_uuid(),'t','t','t',repeat('a',64),repeat('a',64),gen_random_uuid(),gen_random_uuid())`,
      [tenantId, environmentId, release],
    );
    await stub.query('COMMIT');
  } finally {
    stub.release();
  }
  const ann = await signedIn(admin, scope);
  const bob = await signedIn(admin, scope);
  for (const owner of [ann, bob])
    await giveRole(admin, scope, owner.principalId, 'notes', west);
  const authorities = new PostgresStandingAuthorities(runtime);
  const schedules = new PostgresSchedules(runtime, recurrence, [
    TEST_RECORD_KIND,
  ]);
  const desk = decisionDesk(connection, scope);
  const saveSchedule = async (person: TrustedRequestContext) => {
    const scheduleId = randomUUID();
    await schedules.save(person, {
      companyId: west,
      scheduleId,
      kind: TEST_RECORD_KIND,
      rule: { at: '08:00', start: '2026-01-01' },
      payload: {},
      expectedRevision: 0,
    });
    return scheduleId;
  };
  const prepare = (
    owner: SignedInOwner,
    scheduleId: string,
    allowed: readonly StandingAuthorityEntry[] = [CREATE, READ],
    extra: { aiEmployeeId?: string } = {},
  ) =>
    authorities.prepare(owner.context, {
      companyId: west,
      scheduleId,
      scheduleRevision: 1,
      allowed,
      ...extra,
    });
  const grant = async (
    owner: SignedInOwner,
    scheduleId: string,
    extra: { aiEmployeeId?: string } = {},
  ) => {
    const id = await prepare(owner, scheduleId, undefined, extra);
    await desk.sign(owner, west, id);
    return id;
  };
  const stateOf = async (authority: string) => {
    const row = (
      await admin.query<{ state: string; stop_reason: string | null }>(
        'SELECT state, stop_reason FROM platform.standing_authorities WHERE authority_id=$1',
        [authority],
      )
    ).rows[0]!;
    return row.stop_reason ? `${row.state}: ${row.stop_reason}` : row.state;
  };
  const run = async (
    occurrence: ClaimedOccurrence,
  ): Promise<TrustedRequestContext> => {
    const identity = await standingRunIdentity(worker, occurrence);
    assert.ok(identity, 'the occurrence has no live authority');
    return new AuthenticatedRequestEntryAdapter(async () => identity).enter({});
  };
  /** Inserts one audit row on the caller's transaction, as every writer does. */
  const audit = async (
    client: pg.PoolClient,
    context: TrustedRequestContext,
    row: Row = {},
  ) => {
    const named = (
      await client.query<{ authority: string }>(
        "SELECT nullif(current_setting('north_star.standing_authority_id', true), '') AS authority",
      )
    ).rows[0]!.authority;
    const authority = row.authority === undefined ? named : row.authority;
    const kind = row.kind ?? 'AUTOMATION';
    const execution = row.execution ?? context.principalId;
    const succeeded = (row.outcome ?? 'SUCCEEDED') === 'SUCCEEDED';
    const delegator =
      row.delegator === undefined ? ann.principalId : row.delegator;
    const company = row.company === undefined ? west : row.company;
    await client.query(
      `INSERT INTO platform.trust_action_invocations(tenant_id,environment_id,invocation_id,invocation_version,request_id,action_id,
         channel,outcome,correlation_id,release_id,release_content_hash,execution_principal_kind,execution_principal_id,
         initiating_human_id,approving_human_id,delegation_id,delegating_principal_kind,delegating_principal_id,
         delegated_to_principal_kind,delegated_to_principal_id,policy_evidence_version,policy_decision,policy_version,
         policy_evaluator_version,policy_inputs,metadata,failure_code,change_document_id,domain_event_id,outbox_id)
       VALUES($1,$2,gen_random_uuid(),'northstar.action-invocation/v1',$3,$4,'SYSTEM',$5,gen_random_uuid(),$6,repeat('a',64),
         $7,$8,$9,$10,$11::uuid,CASE WHEN $11::uuid IS NOT NULL THEN 'HUMAN' END,$12::uuid,
         CASE WHEN $11::uuid IS NOT NULL THEN $7 END,CASE WHEN $11::uuid IS NOT NULL THEN $8::uuid END,
         'northstar.policy-decision-evidence/v1',$13,'1','test/v1',$14,'{}',$15,$16,$17,$18)`,
      [
        tenantId,
        environmentId,
        context.requestId,
        row.action ?? CREATE.operation,
        succeeded ? 'SUCCEEDED' : 'DENIED',
        release,
        kind,
        execution,
        row.initiating === undefined ? ann.principalId : row.initiating,
        row.approving ?? null,
        authority,
        authority === null ? null : delegator,
        succeeded ? 'ALLOW' : 'DENY',
        JSON.stringify(
          company === null
            ? {}
            : {
                legalEntityId: {
                  classification: 'INTERNAL',
                  representation: 'VALUE',
                  value: company,
                },
              },
        ),
        succeeded ? null : 'TEST_DENIED',
        ...(succeeded
          ? [randomUUID(), randomUUID(), randomUUID()]
          : [null, null, null]),
      ],
    );
  };
  class Undo extends Error {}
  /** The guard's answer to one write; the row itself is taken back. */
  const write = (context: TrustedRequestContext, row: Row = {}) =>
    outcomeOf(
      withTrustedRequestTransaction(runtime, context, async (client) => {
        await audit(client, context, row);
        throw new Undo('ok');
      }),
    );
  /** The live answer the policy gateway reads for one permission. */
  const rights = async (
    context: TrustedRequestContext,
    entry: StandingAuthorityEntry,
    { holder = ann.principalId, company = west } = {},
  ) =>
    withTrustedRequestTransaction(runtime, context, async (client) =>
      Number(
        (
          await client.query<{ n: string }>(
            'SELECT count(*) AS n FROM platform.standing_authority_grants($1,$2,$3,$4,$5)',
            [
              holder,
              company,
              entry.permission,
              entry.resource,
              entry.operation,
            ],
          )
        ).rows[0]!.n,
      ),
    );
  return {
    admin,
    runtime,
    worker,
    connection,
    scope,
    west,
    east,
    release,
    ann,
    bob,
    authorities,
    schedules,
    desk,
    saveSchedule,
    prepare,
    grant,
    stateOf,
    run,
    audit,
    write,
    rights,
    Undo,
  };
}
type World = Awaited<ReturnType<typeof world>>;
async function withWorld(work: (w: World) => Promise<void>) {
  const w = await world();
  try {
    await work(w);
  } finally {
    await w.desk.close();
  }
}
/** A live authority of Ann's and a leased occurrence under it. */
async function running(w: World, extra: { aiEmployeeId?: string } = {}) {
  const scheduleId = await w.saveSchedule(w.ann.context);
  const authority = await w.grant(w.ann, scheduleId, extra);
  const occurrence = await leaseOccurrence(
    w.admin,
    w.worker,
    w.scope,
    scheduleId,
  );
  return { scheduleId, authority, occurrence, robot: await w.run(occurrence) };
}
/** Resolves once some backend waits for a lock another one holds. */
async function untilBlocked(admin: pg.Pool, pid: number) {
  for (let tries = 0; tries < 400; tries += 1) {
    const { rows } = await admin.query<{ n: number }>(
      'SELECT cardinality(pg_blocking_pids($1)) AS n',
      [pid],
    );
    if (rows[0]!.n > 0) return;
    await new Promise((next) => setTimeout(next, 10));
  }
  throw new Error('the second connection never waited');
}
const backend = async (client: pg.PoolClient) =>
  (await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid'))
    .rows[0]!.pid;

test('only the holder’s own signed decision makes an authority live', () =>
  withWorld(async (w) => {
    const scheduleId = await w.saveSchedule(w.ann.context);
    const id = await w.prepare(w.ann, scheduleId);
    assert.equal(await w.stateOf(id), 'prepared');
    const occurrence = await leaseOccurrence(
      w.admin,
      w.worker,
      w.scope,
      scheduleId,
    );
    assert.equal(
      await standingRunIdentity(w.worker, occurrence),
      null,
      'an unsigned authority gives nothing',
    );
    // Another owner cannot sign for Ann; nobody can skip the signature.
    await assert.rejects(
      w.desk.issue(w.bob, w.west, id),
      /decision target unavailable/u,
    );
    assert.match(
      await outcomeOf(
        w.admin.query(
          "UPDATE platform.standing_authorities SET state='live', granted_at=now() WHERE authority_id=$1",
          [id],
        ),
      ),
      /standing.proofRequired|standing_authorities_granted/u,
    );
    const reviewed = await w.desk.review(w.ann, w.west, id);
    const shown = (
      reviewed.terms as unknown as { targets: Record<string, unknown>[] }
    ).targets[0]!;
    assert.equal(shown.actsAs, 'robot');
    assert.deepEqual(shown.allowed, [READ, CREATE]);
    await w.desk.sign(w.ann, w.west, id);
    assert.equal(await w.stateOf(id), 'live');
    assert.ok(await standingRunIdentity(w.worker, occurrence));
    // A proof is used once and is for this authority only.
    const second = await w.prepare(w.ann, scheduleId);
    assert.match(
      await outcomeOf(
        w.admin.query(
          `UPDATE platform.standing_authorities SET state='live', granted_at=now(),
             proof_id=(SELECT proof_id FROM platform.standing_authorities WHERE authority_id=$2) WHERE authority_id=$1`,
          [second, id],
        ),
      ),
      /standing.proofRequired/u,
      'another authority’s proof is refused',
    );
    assert.ok(
      !(await w.desk.identity.decisionKinds()).some(
        ({ kind }) => kind === 'standingAuthority',
      ),
      'no page offers the decision while scheduled work is off',
    );
  }));

test('a person who is not an owner, or lacks a listed right, cannot give one', () =>
  withWorld(async (w) => {
    const scheduleId = await w.saveSchedule(w.ann.context);
    const clerk = await signedIn(w.admin, w.scope, false);
    await giveRole(w.admin, w.scope, clerk.principalId, 'notes', w.west);
    assert.equal(
      await outcomeOf(w.prepare(clerk, scheduleId)),
      'standing.ownerOnly',
    );
    assert.equal(
      await outcomeOf(
        w.prepare(w.ann, scheduleId, [
          { ...CREATE, permission: 'test.app:permission.note_archive' },
        ]),
      ),
      'standing.notHeld',
    );
    for (const list of [[], [READ], [{ ...CREATE, extra: 1 }]])
      assert.equal(
        await outcomeOf(
          w.prepare(w.ann, scheduleId, list as StandingAuthorityEntry[]),
        ),
        'standing.listInvalid',
      );
    // The right is asked again when the owner signs and when it is applied.
    const id = await w.prepare(w.ann, scheduleId);
    const proof = await w.desk.issue(w.ann, w.west, id);
    await w.admin.query(
      `UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE principal_id=$1 AND legal_entity_id IS NOT NULL`,
      [w.ann.principalId],
    );
    await assert.rejects(w.desk.apply(proof, w.west));
    assert.equal(await w.stateOf(id), 'prepared');
  }));

test('a robot is recorded as AUTOMATION for its holder, and never as a person', () =>
  withWorld(async (w) => {
    const { robot } = await running(w);
    const { principalId } = robot;
    assert.equal(await w.write(robot), 'ok');
    const wrong: Record<string, Row> = {
      'as HUMAN': { kind: 'HUMAN' },
      'as SERVICE': { kind: 'SERVICE' },
      'as an AI employee': { kind: 'AGENT' },
      'as the initiating person': { initiating: principalId },
      'as the approving person': { approving: principalId },
      'as the person it acts for': { delegator: principalId },
      'for nobody': { initiating: null },
      'for another person': {
        initiating: w.bob.principalId,
        delegator: w.bob.principalId,
      },
      'under no authority': { authority: null },
      'under an unknown authority': { authority: randomUUID() },
    };
    for (const [name, row] of Object.entries(wrong)) {
      assert.equal(await w.write(robot, row), 'standing.attribution', name);
      assert.equal(
        await w.write(robot, { ...row, outcome: 'DENIED' }),
        'standing.attribution',
        `${name}, in a refusal's row`,
      );
    }
    // A run never carries a person's approval, the holder's own included (S10).
    assert.equal(
      await w.write(robot, { approving: w.ann.principalId }),
      'standing.needsAPerson',
      'a named approving person is refused',
    );
    // A refusal is evidence: it is recorded whatever it was about.
    assert.equal(
      await w.write(robot, {
        outcome: 'DENIED',
        action: OTHER_OPERATION,
        company: null,
      }),
      'ok',
    );
    // Nobody else writes under the authority, and other rows are untouched.
    const ann = {
      kind: 'HUMAN',
      execution: w.ann.principalId,
      initiating: w.ann.principalId,
    };
    const { authority } = (
      await w.admin.query<{ authority: string }>(
        "SELECT authority_id AS authority FROM platform.standing_authorities WHERE tenant_id=$1 AND state='live'",
        [w.scope.tenantId],
      )
    ).rows[0]!;
    assert.equal(
      await w.write(w.ann.context, { ...ann, authority }),
      'standing.attribution',
    );
    assert.equal(
      await w.write(w.ann.context, { ...ann, authority: null }),
      'ok',
    );
    const workflow = await personContext(w.scope, randomUUID());
    assert.equal(
      await w.write(workflow, { authority: null, initiating: null }),
      'ok',
      'workflow automation is recorded exactly as before',
    );
  }));

test('the audit guard refuses another operation, another company and a write that names none', () =>
  withWorld(async (w) => {
    const { robot } = await running(w);
    assert.equal(
      await w.write(robot, { action: OTHER_OPERATION }),
      'standing.notListed',
    );
    assert.equal(
      await w.write(robot, { action: READ.permission }),
      'standing.notListed',
    );
    assert.equal(
      await w.write(robot, { company: w.east }),
      'standing.otherCompany',
    );
    assert.equal(
      await w.write(robot, { company: null }),
      'standing.otherCompany',
      'a write that names no company is refused',
    );
    assert.equal(await w.write(robot), 'ok');
  }));

test('a lease that is stale, finished, paused or of an edited schedule carries nothing', () =>
  withWorld(async (w) => {
    const refusedNow = async (
      robot: TrustedRequestContext,
      occurrence: ClaimedOccurrence,
      why: string,
    ) => {
      assert.equal(await w.write(robot), 'standing.notOpen', why);
      assert.equal(await w.rights(robot, CREATE), 0, why);
      assert.equal(await standingRunIdentity(w.worker, occurrence), null, why);
    };
    const expired = await running(w);
    assert.equal(await w.rights(expired.robot, CREATE), 1);
    await w.admin.query(
      "UPDATE platform.schedule_occurrences SET lease_until=clock_timestamp()-interval '1 second' WHERE lease_token=$1",
      [expired.occurrence.leaseToken],
    );
    await refusedNow(expired.robot, expired.occurrence, 'the lease ran out');
    // Another worker has it now, under a new token.
    await w.admin.query(
      "UPDATE platform.schedule_occurrences SET lease_token=gen_random_uuid(), lease_until=clock_timestamp()+interval '5 minutes' WHERE lease_token=$1",
      [expired.occurrence.leaseToken],
    );
    await refusedNow(expired.robot, expired.occurrence, 'a stale claimer');

    const paused = await running(w);
    await w.schedules.pause(w.ann.context, w.west, paused.scheduleId);
    await refusedNow(paused.robot, paused.occurrence, 'the schedule is paused');
    await w.schedules.resume(w.ann.context, w.west, paused.scheduleId);
    await refusedNow(
      paused.robot,
      paused.occurrence,
      'a pause outlives a quick resume for the lease of the time',
    );

    const edited = await running(w);
    await w.schedules.save(w.ann.context, {
      companyId: w.west,
      scheduleId: edited.scheduleId,
      kind: TEST_RECORD_KIND,
      rule: { at: '09:00', start: '2026-01-01' },
      payload: { changed: true },
      expectedRevision: 1,
    });
    // The old occurrence is what was signed; the next one is not.
    assert.equal(await w.write(edited.robot), 'ok');
    await w.admin.query(
      "UPDATE platform.schedule_occurrences SET state='done', finished_at=now(), lease_token=NULL, lease_until=NULL WHERE lease_token=$1",
      [edited.occurrence.leaseToken],
    );
    await refusedNow(edited.robot, edited.occurrence, 'the work is finished');
    const next = await leaseOccurrence(
      w.admin,
      w.worker,
      w.scope,
      edited.scheduleId,
      1,
    );
    assert.equal(
      await standingRunIdentity(w.worker, next),
      null,
      'an edited schedule needs a new yes',
    );

    // The last date of a rule that has run out still runs.
    const last = await running(w);
    await w.admin.query(
      "UPDATE platform.schedules SET state='ended', next_key=NULL, next_due_at=NULL WHERE schedule_id=$1",
      [last.scheduleId],
    );
    assert.equal(await w.write(last.robot), 'ok');
    await w.schedules.end(w.ann.context, w.west, last.scheduleId);
    await refusedNow(last.robot, last.occurrence, 'its owner ended it');
  }));

test('the live check cuts the holder’s rights to the list and the company', () =>
  withWorld(async (w) => {
    const { robot } = await running(w);
    assert.equal(await w.rights(robot, CREATE), 1);
    assert.equal(await w.rights(robot, READ), 1);
    // Ann holds more than she listed; the run does not.
    await w.admin.query(
      `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT tenant_id,environment_id,role_id,'test.app:permission.note_archive','test.app:entity.note'
         FROM platform.current_policy_roles WHERE tenant_id=$1 AND role_key='notes'`,
      [w.scope.tenantId],
    );
    assert.equal(
      await w.rights(robot, {
        ...CREATE,
        operation: OTHER_OPERATION,
        permission: 'test.app:permission.note_archive',
      }),
      0,
      'a right the holder has but did not list is refused',
    );
    assert.equal(
      await w.rights(robot, { ...CREATE, operation: OTHER_OPERATION }),
      0,
      'a listed permission answers for its own operation only',
    );
    assert.equal(await w.rights(robot, { ...CREATE, operation: null }), 0);
    assert.equal(
      await w.rights(robot, CREATE, { company: w.east }),
      0,
      'another company is refused',
    );
    assert.equal(
      await w.rights(robot, CREATE, { holder: w.bob.principalId }),
      0,
      'another holder is refused',
    );
    // With the remembered stop switched off, the live read alone still refuses.
    await w.admin.query(
      'ALTER TABLE platform.current_policy_memberships DISABLE TRIGGER standing_suspend_lapsed',
    );
    try {
      await w.admin.query(
        `UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE principal_id=$1 AND legal_entity_id=$2`,
        [w.ann.principalId, w.west],
      );
      assert.equal(
        await w.rights(robot, CREATE),
        0,
        'a right the holder lost a moment ago is refused',
      );
      assert.equal(await w.write(robot), 'standing.notOpen');
    } finally {
      await w.admin.query(
        'ALTER TABLE platform.current_policy_memberships ENABLE TRIGGER standing_suspend_lapsed',
      );
    }
  }));

test('losing a right, the company, the seat or the account stops it for good', () =>
  withWorld(async (w) => {
    const book = `principal_id='${w.ann.principalId}' AND legal_entity_id IS NOT NULL`;
    const seat = `principal_id='${w.ann.principalId}' AND legal_entity_id IS NULL`;
    const role = `tenant_id='${w.scope.tenantId}' AND role_key='notes'`;
    const cases: [string, string, string][] = [
      [
        'suspended: right',
        `UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE ${book}`,
        `UPDATE platform.current_policy_memberships SET revoked_at=NULL WHERE ${book}`,
      ],
      [
        'suspended: right',
        `UPDATE platform.current_policy_roles SET revoked_at=now() WHERE ${role}`,
        `UPDATE platform.current_policy_roles SET revoked_at=NULL WHERE ${role}`,
      ],
      [
        'suspended: right',
        `UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE tenant_id='${w.scope.tenantId}' AND permission_id='${READ.permission}'`,
        `UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id='${w.scope.tenantId}'`,
      ],
      [
        'suspended: company',
        `UPDATE platform.current_policy_memberships SET legal_entity_id='${w.east}' WHERE ${book}`,
        `UPDATE platform.current_policy_memberships SET legal_entity_id='${w.west}' WHERE ${book}`,
      ],
      [
        'suspended: seat',
        `UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE ${seat}`,
        `UPDATE platform.current_policy_memberships SET revoked_at=NULL WHERE ${seat}`,
      ],
      [
        'suspended: account',
        `UPDATE platform.staff_accounts SET status='inactive' WHERE principal_id='${w.ann.principalId}'`,
        `UPDATE platform.staff_accounts SET status='active' WHERE principal_id='${w.ann.principalId}'`,
      ],
    ];
    for (const [expected, lose, giveBack] of cases) {
      const { authority, robot } = await running(w);
      assert.equal(await w.write(robot), 'ok');
      await w.admin.query(lose);
      assert.equal(await w.stateOf(authority), expected);
      assert.equal(await w.write(robot), 'standing.notOpen', expected);
      await w.admin.query(giveBack);
      assert.equal(
        await w.write(robot),
        'standing.notOpen',
        `${expected}: rights that come back restart nothing`,
      );
      assert.equal(await w.rights(robot, CREATE), 0);
    }
    // A role moved to its next version inside one transaction loses nothing.
    const { authority } = await running(w);
    const client = await w.admin.connect();
    try {
      await client.query('BEGIN');
      await client.query(cases[0]![1]);
      await client.query(cases[0]![2]);
      await client.query('COMMIT');
    } finally {
      client.release();
    }
    assert.equal(await w.stateOf(authority), 'live');
  }));

test('any owner ends it at once; another takes over by their own new authority', () =>
  withWorld(async (w) => {
    const { authority, robot, scheduleId, occurrence } = await running(w);
    const clerk = await signedIn(w.admin, w.scope, false);
    assert.equal(
      await outcomeOf(w.authorities.end(clerk.context, authority)),
      'standing.ownerOnly',
    );
    assert.equal(await w.authorities.end(w.bob.context, authority), true);
    assert.equal(await w.stateOf(authority), 'ended: owner');
    assert.equal(await w.write(robot), 'standing.notOpen');
    assert.equal(await w.authorities.end(w.bob.context, authority), false);
    assert.equal(
      await outcomeOf(
        w.admin.query(
          "UPDATE platform.standing_authorities SET state='live' WHERE authority_id=$1",
          [authority],
        ),
      ),
      'standing.onlyEnds',
    );
    // Bob signs his own; the same robot now acts for him, not for Ann.
    const taken = await w.grant(w.bob, scheduleId);
    const next = await w.run(occurrence);
    assert.equal(next.principalId, robot.principalId);
    const forBob = {
      initiating: w.bob.principalId,
      delegator: w.bob.principalId,
    };
    assert.equal(await w.write(next, forBob), 'ok');
    assert.equal(
      await w.write(next),
      'standing.attribution',
      'the run is never put on the earlier holder',
    );
    // A later yes replaces the one that stands; there is never a second.
    const again = await w.grant(w.ann, scheduleId);
    assert.equal(await w.stateOf(taken), 'ended: replaced');
    assert.equal(await w.stateOf(again), 'live');
    const listed = await w.authorities.list(w.bob.context, w.west);
    assert.deepEqual(
      listed.map(({ state }) => state),
      ['ended', 'ended', 'live'],
    );
    assert.deepEqual(await w.authorities.list(clerk.context, w.west), []);
  }));

test('two connections: a right lost between two writes stops the second', () =>
  withWorld(async (w) => {
    const { robot, authority } = await running(w);
    assert.equal(await w.write(robot), 'ok');
    const loser = await w.admin.connect();
    try {
      await loser.query('BEGIN');
      await loser.query(
        'UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE principal_id=$1 AND legal_entity_id=$2',
        [w.ann.principalId, w.west],
      );
      const pid = Promise.withResolvers<number>();
      const second = outcomeOf(
        withTrustedRequestTransaction(w.runtime, robot, async (client) => {
          pid.resolve(await backend(client));
          await w.audit(client, robot);
          throw new w.Undo('ok');
        }),
      );
      // The loss is not committed yet: the write waits instead of guessing.
      await untilBlocked(w.admin, await pid.promise);
      await loser.query('COMMIT');
      assert.equal(await second, 'standing.notOpen');
      assert.equal(await w.stateOf(authority), 'suspended: right');
    } finally {
      loser.release();
    }
  }));

test('two connections: ended while a write waits is refused; a write under way finishes first', () =>
  withWorld(async (w) => {
    const first = await running(w);
    const ender = await w.admin.connect();
    try {
      await ender.query('BEGIN');
      await ender.query(
        "UPDATE platform.standing_authorities SET state='ended', stopped_at=now(), stopped_by=$2, stop_reason='owner' WHERE authority_id=$1",
        [first.authority, w.bob.principalId],
      );
      const pid = Promise.withResolvers<number>();
      const waiting = outcomeOf(
        withTrustedRequestTransaction(
          w.runtime,
          first.robot,
          async (client) => {
            pid.resolve(await backend(client));
            await w.audit(client, first.robot);
            throw new w.Undo('ok');
          },
        ),
      );
      await untilBlocked(w.admin, await pid.promise);
      await ender.query('COMMIT');
      assert.equal(await waiting, 'standing.notOpen');
    } finally {
      ender.release();
    }

    const second = await running(w);
    let ended: Promise<boolean> | undefined;
    let done = false;
    const under = outcomeOf(
      withTrustedRequestTransaction(w.runtime, second.robot, async (client) => {
        await w.audit(client, second.robot);
        const pid = Promise.withResolvers<number>();
        const { bob } = w;
        ended = withTrustedRequestTransaction(
          w.runtime,
          bob.context,
          async (other) => {
            pid.resolve(await backend(other));
            return (
              await other.query<{ ended: boolean }>(
                'SELECT platform.standing_authority_end($1) AS ended',
                [second.authority],
              )
            ).rows[0]!.ended;
          },
        ).finally(() => {
          done = true;
        });
        await untilBlocked(w.admin, await pid.promise);
        assert.equal(done, false, 'the stop waits for the write under way');
        throw new w.Undo('ok');
      }),
    );
    assert.equal(await under, 'ok');
    assert.equal(await ended, true);
    assert.equal(await w.write(second.robot), 'standing.notOpen');
  }));

test('an AI routine writes only under an authority issued to that same AI employee', () =>
  withWorld(async (w) => {
    const ai = async () => {
      const id = randomUUID();
      await w.admin.query(
        `INSERT INTO platform.ai_employee_accounts(tenant_id,environment_id,principal_id,display_name,created_by) VALUES($1,$2,$3,'Rae',$4)`,
        [w.scope.tenantId, w.scope.environmentId, id, w.ann.principalId],
      );
      return id;
    };
    const rae = await ai();
    const kim = await ai();
    const { robot: run, authority } = await running(w, { aiEmployeeId: rae });
    assert.equal(run.principalId, rae);
    const row = { kind: 'AGENT' };
    assert.equal(await w.write(run, row), 'ok');
    const asKim = await personContext(w.scope, kim);
    assert.equal(
      await w.write(asKim, { ...row, authority }),
      'ai_employee.attribution',
      'another AI employee’s authority is refused',
    );
    assert.equal(
      await w.write(run, {
        ...row,
        initiating: w.bob.principalId,
        delegator: w.bob.principalId,
      }),
      'standing.attribution',
      'another holder’s authority is refused',
    );
    assert.equal(
      await w.write(run, { ...row, approving: w.ann.principalId }),
      'standing.needsAPerson',
    );
    // The off switch of 0156 stops a routine as it stops a chat.
    await w.admin.query(
      'UPDATE platform.ai_employee_accounts SET stopped=true WHERE principal_id=$1',
      [rae],
    );
    assert.equal(await w.write(run, row), 'standing.notOpen');
  }));

/** Runs `work` as the database owner with the transaction naming `context`. */
async function asOwner<T>(
  w: World,
  context: TrustedRequestContext,
  work: (client: pg.PoolClient) => Promise<T>,
  lease?: { authority: string; occurrence: ClaimedOccurrence },
): Promise<T> {
  const client = await w.admin.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true),
              set_config('north_star.principal_id',$3,true), set_config('north_star.request_id',$4,true),
              set_config('north_star.standing_authority_id',$5,true), set_config('north_star.standing_work',$6,true),
              set_config('north_star.standing_lease',$7,true)`,
      [
        context.tenantId,
        context.environmentId,
        context.principalId,
        context.requestId,
        lease?.authority ?? '',
        lease
          ? `occurrence:${lease.occurrence.scheduleId}:${lease.occurrence.occurrenceKey}`
          : '',
        lease?.occurrence.leaseToken ?? '',
      ],
    );
    return await work(client);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}

test('every place that asks whether somebody is a person answers no for a robot', () =>
  withWorld(async (w) => {
    const { robot } = await running(w);
    const { tenantId, environmentId } = w.scope;
    const p = robot.principalId;
    const some = randomUUID();
    const rule = randomUUID();
    // Each question with a robot asking, or named: false or null, or a refusal.
    const asked: Record<string, [string, unknown[]]> = {
      'north_star_internal.is_not_a_person': [
        'NOT north_star_internal.is_not_a_person($1,$2,$3)',
        [tenantId, environmentId, p],
      ],
      'north_star_internal.standing_is_owner': [
        'north_star_internal.standing_is_owner($1,$2,$3)',
        [tenantId, environmentId, p],
      ],
      'north_star_internal.move_approval_is_person': [
        'north_star_internal.move_approval_is_person($1)',
        [p],
      ],
      // PAY-ONLINE-1: who books what came online, or takes it back.
      'north_star_internal.pay_presser': [
        'north_star_internal.pay_presser() IS NOT NULL',
        [],
      ],
      'north_star_internal.ai_require_owner': [
        'north_star_internal.ai_require_owner()',
        [],
      ],
      'north_star_internal.staff_require_decision_authority': [
        'north_star_internal.staff_require_decision_authority($1,$2,$3,NULL)',
        [tenantId, environmentId, p],
      ],
      'north_star_internal.staff_membership_authority': [
        "north_star_internal.staff_membership_authority($1,$2,$3,$4,'revoke','revoke',ARRAY[$5::uuid])",
        [tenantId, environmentId, p, w.west, w.bob.principalId],
      ],
      'north_star_internal.staff_reviewer_authority': [
        "north_star_internal.staff_reviewer_authority($1,$2,$3,NULL,'approver','appoint',ARRAY[$4::uuid])",
        [tenantId, environmentId, p, w.bob.principalId],
      ],
      'north_star_internal.staff_reviewer_target': [
        "north_star_internal.staff_reviewer_target($1,$2,$3,NULL,'approver','appoint',$4)",
        [tenantId, environmentId, w.ann.principalId, p],
      ],
      'north_star_internal.staff_sole_owner': [
        'north_star_internal.staff_sole_owner($1,$2,$3,NULL)',
        [tenantId, environmentId, p],
      ],
      // OWNER-WHEN-STUCK-1: the owner where everybody who can approve made changes.
      'north_star_internal.staff_owner_decides': [
        'north_star_internal.staff_owner_decides($1,$2,$3,$4,$4)',
        [tenantId, environmentId, p, some],
      ],
      'north_star_internal.staff_approver_choices': [
        'nullif(EXISTS (SELECT FROM north_star_internal.staff_approver_choices($1,$2) c WHERE c.id=$3),false)',
        [tenantId, environmentId, p],
      ],
      'north_star_internal.staff_holds_customize_author': [
        'north_star_internal.staff_holds_customize_author($1,$2,$3)',
        [tenantId, environmentId, p],
      ],
      'north_star_internal.ledger_may': [
        'north_star_internal.ledger_may($1,$2,$3)',
        [w.west, CREATE.permission, CREATE.resource],
      ],
      'north_star_internal.labour_rates_readable': [
        'north_star_internal.labour_rates_readable($1,$2,$3,$4,$5,$6)',
        [
          tenantId,
          environmentId,
          p,
          w.west,
          CREATE.permission,
          CREATE.resource,
        ],
      ],
      'platform.ai_employee_issue': [
        'platform.ai_employee_issue($1,$2)',
        [some, w.west],
      ],
      'platform.ai_employee_revoke_role': [
        "platform.ai_employee_revoke_role($1,'notes',NULL)",
        [some],
      ],
      'platform.ai_settings_set': [
        'platform.ai_settings_set(NULL,platform.ai_settings_seeded_default())',
        [],
      ],
      'platform.workflow_apply_remedy': [
        "platform.workflow_apply_remedy($1,1,2,'retry',0)",
        [some],
      ],
      'platform.workflow_approval_worklist': [
        'nullif(EXISTS (SELECT FROM platform.workflow_approval_worklist($1)),false)',
        [some],
      ],
      'platform.workflow_lock_runnable_effect': [
        'platform.workflow_lock_runnable_effect($1,$1,$1,1,$1)',
        [some],
      ],
      'north_star_internal.staff_workflow_deciders': [
        "nullif(EXISTS (SELECT FROM north_star_internal.staff_workflow_deciders($1,$2,$4,'none','{}',$3)),false)",
        [tenantId, environmentId, p, some],
      ],
      // Asked by name of an account, a role or a seat alone.
      'platform.staff_has_role': [
        'platform.staff_has_role($1,$2,$3,NULL)',
        [tenantId, environmentId, p],
      ],
      'platform.staff_can_manage': [
        'platform.staff_can_manage($1,$2,$3,$4)',
        [tenantId, environmentId, p, w.bob.principalId],
      ],
      'platform.staff_activation_settings_owner': [
        'platform.staff_activation_settings_owner()',
        [],
      ],
      'platform.stock_tracking_owner': ['platform.stock_tracking_owner()', []],
      // PARTS-2: the same seat, for a part of a company.
      'north_star_internal.part_owner': [
        'north_star_internal.part_owner()',
        [],
      ],
      // SHOP-STOCK-1: who may add its parts, date a lot and say yes to an expired one.
      'north_star_internal.stock_part_person': [
        'north_star_internal.stock_part_person($1)',
        [w.west],
      ],
      // FINISH-COST-1: the owner, who may type and read what goods cost.
      'north_star_internal.stock_cost_owner': [
        'north_star_internal.stock_cost_owner($1,(SELECT p.release_id FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=($2,$3)))',
        [w.west, tenantId, environmentId],
      ],
      // SALES-TAX-T1: a tax right, in one company, for the whole group and anywhere.
      'north_star_internal.tax_granted': [
        "north_star_internal.tax_granted($1,'northstar.tax:permission.registration_write','company') OR north_star_internal.tax_granted(NULL,'northstar.tax:permission.tax_catalog_write','tenant') OR north_star_internal.tax_granted(NULL,'northstar.tax:permission.tax_catalog_read','any')",
        [w.west],
      ],
      // JOURNAL-READY-1: who asks that a journal is prepared by itself.
      'platform.ledger_repeat_prepare': [
        'platform.ledger_repeat_prepare($1,$2,$1,1,true)',
        [some, w.west],
      ],
      // SOLE-GIVER-1: who else may give roles, and who may give themself one.
      'north_star_internal.staff_role_givers': [
        'nullif(EXISTS (SELECT FROM north_star_internal.staff_role_givers($1,$2,NULL,$4) g WHERE g=$3),false)',
        [tenantId, environmentId, p, w.west],
      ],
      'north_star_internal.staff_self_grant_check': [
        'north_star_internal.staff_self_grant_check($1,$2,$3,$4,$5)',
        [tenantId, environmentId, p, w.west, some],
      ],
      'north_star_internal.schedule_member': [
        'north_star_internal.schedule_member($1)',
        [w.west],
      ],
      // ROLE-SHARED-1: whether a tick opens an owner's press to the caller.
      'north_star_internal.role_press_held': [
        "north_star_internal.role_press_held('prepareMonth',$1)",
        [w.west],
      ],
      // FACTS-OF-DATES-1: when a booked thing went out and came back.
      'platform.booking_moments_for_records': [
        'nullif(EXISTS (SELECT FROM platform.booking_moments_for_records($1,$2,$2,ARRAY[$3::uuid],ARRAY[$4::uuid])),false)',
        [CREATE.permission, CREATE.resource, some, w.west],
      ],
      // CODE-FLOW-1: who answers what a workflow proposes, is told of its runs, or stops one.
      // With rows to tell of and the rest in order: workflow-flow-kept.ts.
      'north_star_internal.workflow_answerable': [
        'north_star_internal.workflow_answerable($1,$2)',
        [some, 'digest'],
      ],
      // STANDING-YES-1: no robot says no, also not under a yes of an owner
      // (standing-yes-walls.test.ts, 'a robot never says no').
      'platform.workflow_decline_proposal': [
        'platform.workflow_decline_proposal($1,$2,$3)',
        [some, 'digest', 'No.'],
      ],
      'platform.workflow_proposal_rows': [
        'nullif(EXISTS (SELECT FROM platform.workflow_proposal_rows(NULL,NULL,NULL,10)),false)',
        [],
      ],
      'platform.workflow_run_rows': [
        'nullif(EXISTS (SELECT FROM platform.workflow_run_rows(NULL,NULL,NULL,10,false)),false)',
        [],
      ],
      // FILE-SEARCH-1: finds by the words in files; for an assistant, what its person may open too.
      'platform.file_text_find': [
        "nullif(EXISTS (SELECT FROM platform.file_text_find($1,ARRAY['none'],'e47','{}',1)),false)",
        [w.west],
      ],
      // FILE-SEARCH-3: which files were not read, asked the same way.
      'north_star_internal.file_text_askers': [
        'north_star_internal.file_text_askers($1) IS NOT NULL',
        [w.west],
      ],
      // BANK-LINK-1: who makes, ends or reads a connection that brings rows.
      'north_star_internal.outside_person': [
        "north_star_internal.outside_person($1,'northstar.outside:source.rows',north_star_internal.connection_principal())",
        [some],
      ],
      'north_star_internal.outside_mine': [
        '(north_star_internal.outside_mine($1,$1)).connection_id',
        [some],
      ],
      'platform.outside_review': [
        'platform.outside_review($1,NULL) IS NOT NULL',
        [some],
      ],
      'north_star_internal.connection_staff_authority': [
        "north_star_internal.connection_staff_authority($1,$2,north_star_internal.connection_principal(),$3,'connectionActivate','activate',ARRAY[$3]::uuid[])",
        [tenantId, environmentId, some],
      ],
      'platform.workflow_may_stop': ['platform.workflow_may_stop()', []],
      'platform.workflow_stop_run': ['platform.workflow_stop_run($1)', [some]],
      // START-1: who has a clock that starts a workflow, looks after one, or
      // lets a failed run go on.
      'north_star_internal.workflow_clock_may': [
        "north_star_internal.workflow_clock_may($1,$2,$3,$4,'none')",
        [tenantId, environmentId, p, w.west],
      ],
      'platform.workflow_own': [
        "platform.workflow_own($1,'none',$2)",
        [w.west, p],
      ],
      'platform.workflow_try_again': [
        'platform.workflow_try_again($1)',
        [some],
      ],
      // DOOR-1: who says the yes that turns a connection of any kind on, who makes and
      // ends the key of a program, and sees what it was refused.
      'north_star_internal.connection_owner': [
        'north_star_internal.connection_owner($1)',
        [w.west],
      ],
      'north_star_internal.workflow_somebody_may': [
        "north_star_internal.workflow_somebody_may($1,$2,'northstar.app:permission.only_a_robot',NULL)",
        [tenantId, environmentId],
      ],
      // BANK-RULES-1: who keeps, undoes, reads and looks at what a rule made.
      'platform.row_make_keep': [
        "platform.row_make_keep($1,$2,'{}')",
        [w.release, w.west],
      ],
      'platform.row_make_undo': [
        'platform.row_make_undo($1,$2,$3,false)',
        [w.release, w.west, some],
      ],
      'platform.row_makes_of': [
        "nullif(EXISTS (SELECT FROM platform.row_makes_of($2,$1,'a:thing',NULL)),false)",
        [w.release, w.west],
      ],
      'platform.row_rule_looked': [
        "platform.row_rule_looked($2,$1,'{}')",
        [w.release, w.west],
      ],
      // DOOR-1: who reads what an app asked.
      'platform.program_ask_rows': [
        'EXISTS (SELECT FROM platform.program_ask_rows(NULL,$1,NULL,10))',
        [w.west],
      ],
      // ASK-PERSON-1, AI-SEND-1: who is asked or told something, and who tells it.
      'north_star_internal.person_works_in': [
        'north_star_internal.person_works_in($1,$2,$4,$3) OR north_star_internal.person_askable($1,$2,$4,$3)',
        [tenantId, environmentId, p, w.west],
      ],
      'platform.person_tell': [
        `platform.person_tell($1,$2,$3,'{"words":"Hello"}')->>'stands'`,
        [w.west, some, w.bob.principalId],
      ],
      // OUTSIDE-1: who writes down, signs, holds open, closes or reads of a door.
      'north_star_internal.outside_decision_authority': [
        "north_star_internal.outside_decision_authority($1,$2,$3,$4,'openOutside','open','{}')",
        [tenantId, environmentId, p, w.west],
      ],
      'north_star_internal.outside_holder_lapse': [
        `north_star_internal.outside_holder_lapse(jsonb_populate_record(NULL::platform.outside_doors,
           jsonb_build_object('tenant_id',$1::uuid,'environment_id',$2::uuid,'holder_principal_id',$3::uuid,'company_id',$4::uuid,'needs','[]'::jsonb))) IS NULL`,
        [tenantId, environmentId, p, w.west],
      ],
      'platform.outside_door_prepare': [
        "platform.outside_door_prepare($1,'everyone')",
        [w.west],
      ],
      'platform.outside_door_close': [
        "platform.outside_door_close($1,'everyone')",
        [w.west],
      ],
      'platform.outside_door_shown': [
        "platform.outside_door_shown($1,'everyone')",
        [w.west],
      ],
      'platform.outside_door_counts': [
        "platform.outside_door_counts($1,'everyone')",
        [w.west],
      ],
      // MAIL-1 and MAIL-2: who has a mailbox, reads what came, sends from it, looks
      // after it or empties it; and whose sign-in at Microsoft it was.
      'north_star_internal.mail_owner': [
        'north_star_internal.mail_owner($1)',
        [w.west],
      ],
      'north_star_internal.mail_boxes_read': [
        'nullif(EXISTS (SELECT FROM north_star_internal.mail_boxes_read($1)),false)',
        [w.west],
      ],
      'north_star_internal.mail_may_read': [
        'north_star_internal.mail_may_read($1,$2,$3,$4)',
        [tenantId, environmentId, p, some],
      ],
      'north_star_internal.mail_may_send': [
        `north_star_internal.mail_may_send($1,$2,$3,jsonb_populate_record(NULL::platform.document_emails,
           jsonb_build_object('tenant_id',$1::uuid,'environment_id',$2::uuid,'company_id',$4::uuid,'purpose','trial')))`,
        [tenantId, environmentId, p, w.west],
      ],
      'north_star_internal.mail_may_send_any': [
        'north_star_internal.mail_may_send_any($1,$2,$3,$4)',
        [tenantId, environmentId, p, w.west],
      ],
      'north_star_internal.mail_rights': [
        '(SELECT r.owner OR r.sends FROM north_star_internal.mail_rights($1) r)',
        [w.west],
      ],
      'north_star_internal.mail_rows_read': [
        'nullif(EXISTS (SELECT FROM north_star_internal.mail_rows_read($1,NULL,NULL,NULL,true)),false)',
        [w.west],
      ],
      'platform.mail_box_take_over': [
        'platform.mail_box_take_over($1,$2,1)',
        [w.west, some],
      ],
      'platform.mail_in_blank': [
        'platform.mail_in_blank($1,$2,NULL,false)',
        [w.west, some],
      ],
      'platform.mail_readers_put': [
        'platform.mail_readers_put($1,$2,$3,true)',
        [w.west, some, p],
      ],
      'platform.mail_sign_in_use': [
        "platform.mail_sign_in_use($1,$2,decode('00','hex'),'{}')",
        [w.west, some],
      ],
      // BILL-IN-1: whether a person handed a file in, so that it may start a workflow.
      'north_star_internal.file_by_person': [
        `north_star_internal.file_by_person(jsonb_populate_record(NULL::platform.document_versions,
           jsonb_build_object('tenant_id',$1::uuid,'environment_id',$2::uuid,'actor_id',$3::uuid)))`,
        [tenantId, environmentId, p],
      ],
      // BOOKS-START-1: who starts a ready-made set.
      'platform.ready_set_go': [
        "platform.ready_set_go($1,'books','[]',1,'begin','{}')",
        [w.west],
      ],
      // OUTSIDE-1-E1: who writes down, signs, stops, looks at or reads how long
      // something is kept, and who may press “Do not erase”. The installer's word
      // is given below, so what refuses is the question.
      'north_star_internal.erasing_approvers': [
        'nullif(EXISTS (SELECT FROM north_star_internal.erasing_approvers($1,$2,NULL) x WHERE x=$3),false)',
        [tenantId, environmentId, p],
      ],
      'north_star_internal.erasing_decision_authority': [
        "north_star_internal.erasing_decision_authority($1,$2,$3,$4,'eraseByRule','sign',ARRAY[$5]::uuid[])",
        [tenantId, environmentId, p, w.west, rule],
      ],
      'north_star_internal.erasing_may_hold': [
        'north_star_internal.erasing_may_hold($1,$2,$3,$4)',
        [tenantId, environmentId, p, w.west],
      ],
      'north_star_internal.erasing_reads': [
        `north_star_internal.erasing_reads($1,$2,$3,jsonb_populate_record(NULL::platform.erasing_notes,
           '{"stored":{"a:gone":{"gone":{}}},"note":{}}'),'a:gone',$4)`,
        [tenantId, environmentId, p, w.west],
      ],
      'platform.erasing_look': ['platform.erasing_look()', []],
      'platform.erasing_rule_prepare': [
        "platform.erasing_rule_prepare('a:rule',ARRAY[$1]::uuid[],'{}')",
        [w.west],
      ],
      'platform.erasing_rule_stop': ['platform.erasing_rule_stop($1)', [some]],
      'platform.erasing_preview': [
        "platform.erasing_preview('a:rule',ARRAY[$1]::uuid[])",
        [w.west],
      ],
      'platform.erasing_shown': [
        "platform.erasing_shown('a:rule') IS NOT NULL",
        [],
      ],
      'platform.erasing_news': ['platform.erasing_news() IS NOT NULL', []],
      // PROGRAMS-ROLE-1: which role a workflow has, and who gives it one.
      'platform.workflow_role_put': [
        "platform.workflow_role_put($1,'three-tallies',NULL)",
        [w.west],
      ],
      'platform.workflow_role_choices': [
        'EXISTS (SELECT FROM platform.workflow_role_choices($1))',
        [w.west],
      ],
      'platform.workflow_role_standing': [
        "EXISTS (SELECT FROM platform.workflow_role_standing($1,'{}'))",
        [w.west],
      ],
      'north_star_internal.is_workflow_robot': [
        'north_star_internal.is_workflow_robot($1,$2)',
        [tenantId, p],
      ],
    };
    // This world has no staff sign-in, so the word is written as its command writes it.
    const word = await w.admin.connect();
    try {
      await word.query("SET session_replication_role = 'replica'");
      await word.query(
        `INSERT INTO north_star_internal.staff_change_admissions (tenant_id, environment_id, change_kind, opened, ruling)
         VALUES ($1, $2, 'eraseRules', true, 'a test: the word is not what refuses')`,
        [tenantId, environmentId],
      );
      // And a rule that somebody wrote down, for the question who may sign it.
      await word.query(
        `INSERT INTO platform.erasing_rules (tenant_id, environment_id, rule_id, design_rule, company_id, companies, shared, signed, at_yes, release_id, fence, restore_generation, drafted_by)
         VALUES ($1, $2, $3, 'a:rule', $4, ARRAY[$4]::uuid[], false, '{"rule":{},"gone":[]}', 0, $3, 1, $3, $5)`,
        [tenantId, environmentId, rule, w.west, w.ann.principalId],
      );
    } finally {
      await word.query('SET session_replication_role = DEFAULT');
      word.release();
    }
    for (const [name, [question, values]] of Object.entries(asked)) {
      const answer = await asOwner(w, robot, (client) =>
        client
          .query<{ yes: unknown }>(`SELECT ${question} AS yes`, values)
          .then(({ rows }) => rows[0]?.yes ?? false, message),
      );
      assert.ok(
        answer === false ||
          (typeof answer === 'string' &&
            /refused|ownerOnly|issuanceRefused|unavailable|repeatRunPerson|denied|notAllowed|onlyAPerson/u.test(
              answer,
            )),
        `${name} took a robot for a person: ${String(answer)}`,
      );
    }
    // The list is the database's own: a new question has to be added above, or
    // named here as one that asks nothing of the caller.
    const others = new Set([
      // Guards on rows, tested by the rows they refuse.
      'north_star_internal.ai_accounts_disjoint',
      'north_star_internal.connection_kind_guard',
      'north_star_internal.ai_attribution_guard',
      'north_star_internal.ai_change_attribution_guard',
      'north_star_internal.ai_refuse_ai_decider',
      'north_star_internal.ai_refuse_policy_write',
      'north_star_internal.ai_requester_is_the_person',
      'north_star_internal.ledger_grant_immutable',
      // Behind a person's one-time grant, which no robot can be given (below).
      'platform.ledger_apply_stock_setup',
      // BANK-MATCH-1: the same; behind it a robot is refused, in bank-match.test.ts.
      'north_star_internal.bank_match_parts',
      // BOOKS-START-1: behind every right of a set; a robot that holds them is
      // refused in ready-set-people.test.ts.
      'platform.ready_set_go',
      // Rights reads: they need the caller's own role, which no robot has.
      'platform.ledger_stock_setup_read',
      'platform.open_item_receipt_cost',
      'platform.time_seconds_for_records',
      'north_star_internal.time_entries_read',
      'north_star_internal.time_spans_of',
      // They read the definition of a workflow, not who is calling.
      'north_star_internal.workflow_condition_source',
      'platform.workflow_date_occurrence',
      'platform.workflow_definition_digest',
      'platform.workflow_record_trigger_scope',
      // It looks for somebody else who could say yes, and a robot is nobody.
      'north_star_internal.workflow_only_they_answer',
      // For a workflow's own robot alone: by which roles its approver held a right.
      'platform.workflow_approved_roles',
      // MAIL-1 and MAIL-2, for the programs of the mail: they ask it of whoever connected
      // the mailbox or began the sign-in, and no robot can stand in those columns (below).
      'north_star_internal.document_email_hand_over',
      'platform.mail_in_begin',
      'platform.mail_sign_in_done',
      // BILL-IN-1: for a workflow's own robot, or whoever handed the paper in.
      'north_star_internal.paper_call',
      // OUTSIDE-1-E1: of one record or one press. Who may is asked by
      // `erasing_reads` and `erasing_may_hold`, above.
      'platform.erasing_held',
      'platform.erasing_hold',
      'platform.erasing_hold_off',
      'platform.erasing_listed',
      'platform.erasing_of_record',
      // PROGRAMS-ROLE-1: of a run, of a row of memberships, and behind a passkey:
      // they name a workflow's robot, and ask nothing of the caller.
      'platform.workflow_role_gone',
      'north_star_internal.program_stands_in_its_company',
      'north_star_internal.connection_consume',
    ]);
    const { rows } = await w.admin.query<{ name: string }>(
      `SELECT DISTINCT p.pronamespace::regnamespace::text||'.'||p.proname AS name FROM pg_proc p
        WHERE p.prosrc ~ 'is_ai_employee|automation_principal_id|is_not_a_person|standing_is_owner' ORDER BY 1`,
    );
    assert.deepEqual(
      rows
        .map(({ name }) => name)
        .filter(
          (name) =>
            !(name in asked) &&
            !others.has(name) &&
            !/\.(?:standing_|is_ai_employee|is_standing_robot)/u.test(name),
        ),
      [],
      'a new "is this a person" question must be tested with a robot',
    );
  }));

/**
 * Columns that say who carried a write out, whose page state or attempt a row
 * is, or which robot or AI employee it is about: none is a person's yes, and a
 * run must be able to stand in several. A new column belongs in the trigger
 * list, or here with a reason; the test is red until it is in one of them.
 */
const NOT_A_PERSONS_YES: ReadonlySet<string> = new Set([
  'address_geocodes.principal_id',
  'address_installation_history.principal_id',
  'ai_employee_decisions.principal_id',
  'ai_employee_issuances.principal_id',
  'ai_settings.principal_id',
  // Whose question a call to the AI provider was; it needs a live staff
  // sign-in, which no robot has.
  'assistant_spending_calls.principal_id',
  'bank_deposits.principal_id',
  'bank_deposits.void_principal_id',
  // BANK-LINES-1 and BANK-MATCH-1: who brought lines in or took them back, who named
  // the account's statements, who matched and who undid it. The yes stands in the
  // one-time grant of the press; by itself a match is made in a run of the AI.
  'bank_imports.back_principal_id',
  'bank_imports.principal_id',
  'bank_lines.gone_principal_id',
  'bank_match_sets.principal_id',
  'bank_match_sets.undone_principal_id',
  'bank_statement_accounts.principal_id',
  'bank_reconciliation_events.principal_id',
  'boundary_lock_events.principal_id',
  'connections_history.principal_id',
  // MADE-COST-1: who pressed when costs were set to wait, as for a run of
  // depreciation; the press uses up the person's signed yes (`cost_head`).
  'cost_waits.principal_id',
  // CURRENCY-1: who said a company has other currencies, exchanged money or closed a
  // month in them; each uses up the one-time grant of the press, as any posting does.
  'currency_exchanges.principal_id',
  'currency_month_ends.principal_id',
  'currency_setups.principal_id',
  'custody_events.principal_id',
  'dated_factors.recorded_by',
  'document_match_evaluations.principal_id',
  'document_tolerances.principal_id',
  'document_upload_staging.principal_id',
  // OUTSIDE-1-E1: the installer's login by its name, no account of a company.
  'erasing_settings.set_by',
  // IMPORT-FILE-1: who brought a file in, as for the jobs of an import; the
  // yes stands in the confirmation of the press.
  'file_imports.principal_id',
  'fixed_asset_runs.principal_id',
  'ledger_intercompany_reversals.principal_id',
  'ledger_intercompany_transactions.principal_id',
  'ledger_recognition_runs.principal_id',
  // Who wrote the line that names what its parts are for, a run too: the yes
  // to a move stands in the page's own confirmation.
  'line_cost_places.principal_id',
  // READY-BEFORE-1: who pressed what a list was asked for, a run too when the list
  // is empty. Going past an open one is a person's press on a page and nobody
  // else's: `ready_before_keep` refuses it, and `ready-before.test.ts` tries it.
  'ready_before_answers.principal_id',
  'record_import_artifacts.principal_id',
  'record_import_attempts.principal_id',
  'record_import_jobs.principal_id',
  'record_import_receipts.principal_id',
  'record_template_audit.principal_id',
  'record_template_creations.principal_id',
  'record_writer_attempts.principal_id',
  'release_activation_attempts.execution_principal_id',
  'release_activation_history.execution_principal_id',
  'saved_master_filters.owner_principal_id',
  'schedule_actions.actor_principal_id',
  'schedule_revisions.actor_principal_id',
  'semantic_operation_receipts.principal_id',
  'standing_authorities.ai_principal_id',
  'standing_authorities.robot_principal_id',
  'standing_robots.principal_id',
  // LOT-TRACE-1: who held it and who let it go, whoever has the tick for that;
  // each press still needs the yes it needs anywhere.
  'stock_hold_releases.principal_id',
  'stock_holds.principal_id',
  'task_journal_dismissals.starter_principal_id',
  'task_journals.principal_id',
  'tax_catalog_receipts.principal_id',
  'time_entry_heads.principal_id',
  'time_entry_revisions.actor_principal_id',
  'workflow_instances.trigger_principal_id',
]);

test('a robot is refused in every column that records a person or their yes', () =>
  withWorld(async (w) => {
    const { robot } = await running(w);
    const guarded = (
      await w.admin.query<{ tab: string; col: string }>(
        `SELECT c.relname AS tab, a.attname AS col FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
           JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum=ANY(t.tgattr::int2[]) WHERE t.tgname='standing_never_a_person'
          ORDER BY 1,2`,
      )
    ).rows;
    assert.ok(guarded.length >= 40, String(guarded.length));
    for (const { tab, col } of guarded) {
      const refused = await asOwner(w, w.ann.context, (client) =>
        outcomeOf(
          client.query(
            `INSERT INTO platform.${tab} (tenant_id, ${col}) VALUES ($1, $2)`,
            [w.scope.tenantId, robot.principalId],
          ),
        ),
      );
      assert.equal(refused, 'standing.notAPerson', `${tab}.${col}`);
    }
    // Every column named for a person's decision is guarded, new ones included.
    const named = new Set(guarded.map(({ tab, col }) => `${tab}.${col}`));
    // BATCH-257: `recorded_by` and `principal_id` too, in every table, unless
    // a foreign key to the staff accounts already keeps a robot out.
    const { rows } = await w.admin.query<{ at: string }>(
      `SELECT c.relname||'.'||a.attname AS at FROM pg_class c JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
        WHERE c.relnamespace='platform'::regnamespace AND c.relkind IN ('r','p') AND NOT c.relispartition
          AND a.attname ~ '(human_id|decided_by|signer_principal_id|confirmed_by|set_by|approver_id|signed_by|recorded_by|principal_id)$'
          AND c.relname NOT IN ('trust_action_invocations','trust_business_change_documents')
          AND NOT EXISTS (SELECT FROM pg_constraint f WHERE f.conrelid=c.oid AND f.contype='f'
            AND f.confrelid='platform.staff_accounts'::regclass AND a.attnum=ANY(f.conkey)) ORDER BY 1`,
    );
    assert.deepEqual(
      rows
        .map(({ at }) => at)
        .filter((at) => !named.has(at) && !NOT_A_PERSONS_YES.has(at)),
      [],
      'a new person column must refuse a robot',
    );
  }));

test('no run is ever given a person’s yes: ledger, open item, stock, custody and booking (S10)', () =>
  withWorld(async (w) => {
    const { robot } = await running(w);
    const { tenantId: t, environmentId: e } = w.scope;
    const r = w.release;
    const issuer = new pg.Pool({
      ...w.connection,
      user: 'north_star_approval_issuer',
    });
    const id = () => randomUUID();
    const attest: Record<
      string,
      (by: string, human: string) => Promise<unknown>
    > = {
      ledger: (by, human) =>
        issuer.query(
          "SELECT platform.ledger_attest_approval($1,'northstar.ledger:capability.journal',$2,$3,$4,$5,$6,1,'op.post',$7,'{}','SYSTEM')",
          [id(), t, e, by, human, r, id()],
        ),
      'open item': (by, human) =>
        issuer.query(
          "SELECT platform.open_item_attest_approval($1,'northstar.openitem:capability.open_item_issue',$2,$3,$4,$5,$6,1,'op.issue',$7,'{}','SYSTEM')",
          [id(), t, e, by, human, r, id()],
        ),
      stock: (by, human) =>
        issuer.query(
          "SELECT platform.inventory_attest_document($1,$2,$3,$4,$5,$6,1,'op.deliver',$7,'x:entity.y',$8,1,repeat('a',64),'SYSTEM','{}')",
          [id(), t, e, by, human, r, w.west, id()],
        ),
      booking: (by, human) =>
        issuer.query(
          "SELECT platform.attest_booking_approval($1,$2,$3,$4,$5,$6,1,'op.confirm',$7,'{}','SYSTEM')",
          [id(), t, e, by, human, r, id()],
        ),
    };
    try {
      for (const [writer, give] of Object.entries(attest)) {
        assert.equal(
          await outcomeOf(give(robot.principalId, w.ann.principalId)),
          'standing.notAPerson',
          `${writer}: a robot was given the holder's yes`,
        );
        assert.equal(
          await outcomeOf(give(w.ann.principalId, robot.principalId)),
          'standing.notAPerson',
          `${writer}: a robot gave a yes`,
        );
      }
      // The same calls for two people are taken, so the refusal is the robot's.
      assert.equal(
        await outcomeOf(attest.booking!(w.bob.principalId, w.ann.principalId)),
        'ok',
      );
    } finally {
      await issuer.end();
    }
  }));

test('what a run submits for approval is requested by its holder, in its company, for a listed operation', () =>
  withWorld(async (w) => {
    const { robot, authority, occurrence } = await running(w);
    const submit = (
      row: Record<string, unknown> = {},
      lease: Parameters<typeof asOwner>[3] = { authority, occurrence },
    ) =>
      asOwner(
        w,
        robot,
        (client) =>
          client
            .query<{ requested_by: string }>(
              `INSERT INTO platform.record_move_approvals SELECT (jsonb_populate_record(NULL::platform.record_move_approvals, $1::jsonb)).*
               RETURNING requested_by`,
              [
                JSON.stringify({
                  tenant_id: w.scope.tenantId,
                  environment_id: w.scope.environmentId,
                  approval_id: randomUUID(),
                  approval_kind: 'move',
                  record_type: 'test.app:entity.note',
                  record_id: randomUUID(),
                  legal_entity_id: w.west,
                  operation_id: CREATE.operation,
                  transition_id: 'send',
                  arguments_digest: 'a'.repeat(64),
                  image_digest: 'b'.repeat(64),
                  release_id: w.release,
                  pointer_fence: 1,
                  decider_permission_id: READ.permission,
                  decider_resource_id: READ.resource,
                  requester_may_decide: false,
                  requested_by: robot.principalId,
                  requested_at: new Date().toISOString(),
                  status: 'PENDING',
                  ...row,
                }),
              ],
            )
            .then(({ rows }) => rows[0]!.requested_by, message),
        lease,
      );
    assert.equal(
      await submit(),
      w.ann.principalId,
      'the holder is the requester, so they cannot also decide it',
    );
    for (const row of [
      { legal_entity_id: w.east },
      { legal_entity_id: null },
      { operation_id: OTHER_OPERATION },
    ])
      assert.equal(await submit(row), 'standing.requesterUnknown');
    await w.authorities.end(w.bob.context, authority);
    assert.equal(await submit(), 'standing.requesterUnknown');
  }));
