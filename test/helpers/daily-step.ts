/**
 * DAILY-STEP test parts. `testDailyWork` is the only due reader and step there is;
 * no runtime code can import it (test/unit/daily-work.test.ts). `withDailyWorld`
 * drives the real tables, logins and guards with the test's own effect: a row in
 * `public.daily_test_effects` keyed by the request key, written with its audit row
 * in one transaction, as the application's gateway writes a receipt.
 */
import { AssertionError } from 'node:assert';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';

import {
  dailyListing,
  drainDailyItems,
  type DailyAct,
  type DailyItemsPort,
  type DailyWork,
  type DueRecord,
} from '../../packages/runtime/src/daily-work.js';
import {
  dailyRefusalWords,
  dailyWorkIdentity,
  postgresDailyItemsPort,
} from '../../packages/postgres-provider/src/daily-items.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import {
  PostgresSchedules,
  postgresScheduleWorkPort,
} from '../../packages/postgres-provider/src/schedules.js';
import {
  PostgresStandingAuthorities,
  type StandingAuthorityEntry,
} from '../../packages/postgres-provider/src/standing-authority.js';
import {
  AuthenticatedRequestEntryAdapter,
  type TrustedRequestContext,
} from '../../packages/runtime/src/request-context.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  runSchedulePass,
  scheduleRecurrenceFrom,
  type ScheduleRecurrence,
} from '../../packages/runtime/src/schedule-work.js';
import { seedBusinessCalendar } from './business-calendar-seed.js';
import { dailyAtRecurrence } from './schedule-test-kind.js';
import { decisionDesk, giveRole, signedIn } from './standing-authority.js';

export const TEST_DAILY_KIND = 'test.daily';
export const TOUCH: StandingAuthorityEntry = {
  operation: 'test.app:operation.note_touch',
  permission: 'test.app:permission.note_touch',
  resource: 'test.app:entity.note',
};
export const OTHER: StandingAuthorityEntry = {
  operation: 'test.app:operation.note_other',
  permission: 'test.app:permission.note_other',
  resource: 'test.app:entity.note',
};
export const recurrence: ScheduleRecurrence = scheduleRecurrenceFrom(
  dailyAtRecurrence,
  (date) => date.getTime(),
  (instant) => new Date(instant),
);

/** Record `n`: IDs ascend with it. */
export const recordNo = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const dueRecords = (count: number, because = 'reached its state') =>
  Array.from({ length: count }, (_, n): DueRecord => ({
    recordId: recordNo(n + 1),
    because,
  }));

/** The test-only X and Y: X answers from `due()`, in pages of `page`. */
export function testDailyWork(
  due: () => readonly DueRecord[],
  {
    operationId = TOUCH.operation!,
    page = 200,
    days = [] as string[],
    prepare = async ({ recordId }: DueRecord) => ({
      input: { recordId },
    }),
  }: {
    operationId?: string;
    page?: number;
    days?: string[];
    prepare?: DailyWork['step']['prepare'];
  } = {},
): DailyWork {
  return {
    kind: TEST_DAILY_KIND,
    due: {
      async read({ after, day, limit }) {
        days.push(day);
        const left = due().filter(
          ({ recordId }) => after === null || recordId > after,
        );
        const shown = left.slice(0, Math.min(limit, page));
        return {
          due: shown,
          next: shown.length < left.length ? shown.at(-1)!.recordId : null,
        };
      },
    },
    step: { operationId, prepare },
  };
}

/** The effect table every world shares; made once, after the migrations. */
export async function installDailyEffects(admin: pg.Pool) {
  await admin.query(`CREATE TABLE public.daily_test_effects (
    request_key uuid PRIMARY KEY, company_id uuid NOT NULL, record_id uuid NOT NULL, request jsonb NOT NULL)`);
  await admin.query(
    'GRANT SELECT, INSERT ON public.daily_test_effects TO north_star_runtime',
  );
  // These audit rows stand alone: the change document, event and outbox a real
  // gateway writes beside them are checked at the commit, and are not the subject.
  await admin.query(`DO $$ DECLARE x record; BEGIN
    FOR x IN SELECT conname FROM pg_constraint WHERE conrelid='platform.trust_action_invocations'::regclass AND condeferred LOOP
      EXECUTE format('ALTER TABLE platform.trust_action_invocations DROP CONSTRAINT %I', x.conname); END LOOP; END $$`);
}

export interface AuditRow {
  readonly action?: string;
  readonly outcome?: 'SUCCEEDED' | 'FAILED';
  readonly company?: string;
}

/** Two owners of two companies, Ann and Bob, who hold the same rights in both. */
export async function dailyWorld(
  admin: pg.Pool,
  runtime: pg.Pool,
  worker: pg.Pool,
  connection: pg.PoolConfig,
) {
  const scope = { tenantId: randomUUID(), environmentId: randomUUID() };
  const { tenantId, environmentId } = scope;
  const west = randomUUID();
  const east = randomUUID();
  const release = randomUUID();
  await admin.query('INSERT INTO platform.tenants(id,slug) VALUES ($1,$2)', [
    tenantId,
    'daily-' + tenantId,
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
      TOUCH.permission,
      OTHER.permission,
      TOUCH.resource,
    ],
  );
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
  for (const { principalId } of [ann, bob])
    for (const company of [west, east])
      await giveRole(admin, scope, principalId, 'notes', company);
  const schedules = new PostgresSchedules(runtime, recurrence, [
    TEST_DAILY_KIND,
  ]);
  const authorities = new PostgresStandingAuthorities(runtime);
  const desk = decisionDesk(connection, scope);
  const save = async (company: string, scheduleId: string, revision: number) =>
    schedules.save(ann.context, {
      companyId: company,
      scheduleId,
      kind: TEST_DAILY_KIND,
      rule: { at: '08:00', start: '2026-01-01' },
      payload: { revision },
      expectedRevision: revision,
    });
  const sign = async (
    company: string,
    scheduleId: string,
    owner = ann,
    allowed: readonly StandingAuthorityEntry[] = [TOUCH],
    scheduleRevision = 1,
  ) => {
    const id = await authorities.prepare(owner.context, {
      companyId: company,
      scheduleId,
      scheduleRevision,
      allowed,
    });
    await desk.sign(owner, company, id);
    return id;
  };
  /** A saved schedule with Ann's yes, in one company. */
  const daily = async (
    company = west,
    allowed?: readonly StandingAuthorityEntry[],
  ) => {
    const scheduleId = randomUUID();
    await save(company, scheduleId, 0);
    return {
      scheduleId,
      authority: await sign(company, scheduleId, ann, allowed),
    };
  };
  const contexts = new WeakMap<object, TrustedRequestContext>();
  const port = (): DailyItemsPort => ({
    ...postgresDailyItemsPort(runtime, worker, undefined as never),
    // Only the test's own scope, and a view that carries no release.
    scopes: async () => [scope],
    async asRun(work, run) {
      const context = await new AuthenticatedRequestEntryAdapter(() =>
        dailyWorkIdentity(worker, work),
      ).enter({});
      const view = Object.freeze({ principalId: context.principalId });
      contexts.set(view, context);
      return run(view as never);
    },
  });
  const contextOf = (view: RequestRuntimeView) => contexts.get(view)!;
  /** One accepted write's audit row, as every writer inserts it. */
  const audit = (
    client: pg.PoolClient,
    context: TrustedRequestContext,
    {
      action = TOUCH.operation!,
      company = west,
      outcome = 'SUCCEEDED',
    }: AuditRow = {},
  ) =>
    client.query(
      `INSERT INTO platform.trust_action_invocations(tenant_id,environment_id,invocation_id,invocation_version,request_id,action_id,
         channel,outcome,correlation_id,release_id,release_content_hash,execution_principal_kind,execution_principal_id,
         initiating_human_id,delegation_id,delegating_principal_kind,delegating_principal_id,delegated_to_principal_kind,
         delegated_to_principal_id,policy_evidence_version,policy_decision,policy_version,policy_evaluator_version,policy_inputs,
         metadata,failure_code,change_document_id,domain_event_id,outbox_id)
       SELECT $1,$2,gen_random_uuid(),'northstar.action-invocation/v1',$3,$4,'SYSTEM',$9,gen_random_uuid(),$5,repeat('a',64),
         'AUTOMATION',$6,a.holder,a.id,'HUMAN',a.holder,'AUTOMATION',$6,
         'northstar.policy-decision-evidence/v1','ALLOW','1','test/v1',$7,'{}',CASE $9 WHEN 'FAILED' THEN 'TEST_REFUSED' END,
         doc,doc,doc
         FROM (SELECT current_setting('north_star.standing_authority_id')::uuid AS id, $8::uuid AS holder,
               CASE $9::text WHEN 'SUCCEEDED' THEN gen_random_uuid() END AS doc) a`,
      [
        tenantId,
        environmentId,
        context.requestId,
        action,
        release,
        context.principalId,
        JSON.stringify({
          legalEntityId: {
            classification: 'INTERNAL',
            representation: 'VALUE',
            value: company,
          },
        }),
        ann.principalId,
        outcome,
      ],
    );
  /** The operation: found by its request key, or done with its audit row. */
  const act = (row: AuditRow = {}): DailyAct =>
    async function touch(view, { operationId, input, idempotencyKey }) {
      const context = contextOf(view);
      await withTrustedRequestTransaction(runtime, context, async (client) => {
        const company = row.company ?? (await companyOf(view));
        const { rowCount } = await client.query(
          'INSERT INTO public.daily_test_effects VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING',
          [
            idempotencyKey,
            company,
            (input as { recordId: string }).recordId,
            JSON.stringify(input),
          ],
        );
        if (rowCount)
          await audit(client, context, {
            action: operationId,
            ...row,
            company,
          });
      });
      return { succeeded: true, result: { requestKey: idempotencyKey } };
    };
  const companyOf = async (view: RequestRuntimeView) =>
    (
      await admin.query<{ company: string }>(
        'SELECT company_id AS company FROM platform.standing_robots WHERE principal_id=$1',
        [contextOf(view).principalId],
      )
    ).rows[0]!.company;
  /** The schedule falls due `daysAgo` days back; one pass lists it. */
  const list = async (
    work: DailyWork,
    scheduleId: string,
    day: string,
    limits: Parameters<typeof dailyListing>[3] = {},
  ) => {
    await admin.query(
      `UPDATE platform.schedules SET next_key=$2::date, next_due_at=clock_timestamp()-interval '1 minute',
              armed_at=clock_timestamp()-interval '30 days' WHERE schedule_id=$1`,
      [scheduleId, day],
    );
    return runSchedulePass(
      { ...postgresScheduleWorkPort(worker), scopes: async () => [scope] },
      {
        kinds: [dailyListing(work, port(), dailyRefusalWords, limits)],
        recurrence: () => ({
          key: new Date(Date.parse(day) + 86_400_000)
            .toISOString()
            .slice(0, 10),
          dueAt: new Date(Date.now() + 86_400_000),
        }),
        passBudgetMs: 30_000,
      },
    );
  };
  const drain = async (
    work: DailyWork,
    does: DailyAct = act(),
    options: { maxItemsPerPass?: number } = {},
  ) => {
    // The drain takes a throw for the record's own refusal; a test's failed
    // assertion inside a step must still fail the test.
    let broken: AssertionError | undefined;
    try {
      return await drainDailyItems(port(), {
        works: [work],
        act: async (view, request) => {
          try {
            return await does(view, request);
          } catch (error) {
            if (error instanceof AssertionError) broken ??= error;
            throw error;
          }
        },
        words: dailyRefusalWords,
        passBudgetMs: 60_000,
        ...options,
      });
    } finally {
      // eslint-disable-next-line no-unsafe-finally
      if (broken) throw broken;
    }
  };
  const items = async (scheduleId: string) =>
    (
      await admin.query<{
        day: string;
        record: string;
        state: string;
        reason: string | null;
        attempts: number;
        item: string;
      }>(
        `SELECT occurrence_key::text AS day, record_id AS record, state, reason, attempts, item_id AS item
           FROM platform.daily_items WHERE schedule_id=$1 ORDER BY occurrence_key, record_id`,
        [scheduleId],
      )
    ).rows;
  /** How many items stand in each state. */
  const tally = async (scheduleId: string) => {
    const counted: Record<string, number> = {};
    for (const { state } of await items(scheduleId))
      counted[state] = (counted[state] ?? 0) + 1;
    return counted;
  };
  const effects = async (company = west) =>
    (
      await admin.query<{ record: string; request: unknown }>(
        'SELECT record_id AS record, request FROM public.daily_test_effects WHERE company_id=$1 ORDER BY record_id',
        [company],
      )
    ).rows;
  const scheduleState = async (scheduleId: string) => {
    const row = (
      await admin.query<{ state: string; code: string | null }>(
        'SELECT state, suspended_code AS code FROM platform.schedules WHERE schedule_id=$1',
        [scheduleId],
      )
    ).rows[0]!;
    return row.code ? `${row.state}: ${row.code}` : row.state;
  };
  const expire = (scheduleId: string) =>
    admin.query(
      "UPDATE platform.daily_items SET lease_until=clock_timestamp()-interval '1 second' WHERE schedule_id=$1 AND state='claimed'",
      [scheduleId],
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
    schedules,
    authorities,
    desk,
    save,
    sign,
    daily,
    port,
    contextOf,
    audit,
    act,
    list,
    drain,
    items,
    tally,
    effects,
    scheduleState,
    expire,
  };
}
export type DailyWorld = Awaited<ReturnType<typeof dailyWorld>>;
