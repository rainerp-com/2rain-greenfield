/**
 * REPEAT-BILL-1: the daily run over the hires and agreements of rate-hires.ts, as
 * its host runs it: the schedule store, the items, the product's own due reader and
 * step, and the application's own gateways. Only an owner's passkey is a fixture.
 *
 * Hires, tools and units are a test case only (rule 17).
 */
import { randomUUID } from 'node:crypto';
import pg from 'pg';

import {
  calendarDays,
  PREPARED_BILLS_KIND,
  preparedBillsWork,
  setUpPreparedBills,
} from '../../packages/postgres-provider/src/prepared-bills.js';
import { chargesSoFar } from '../../packages/postgres-provider/src/charge-so-far.js';
import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import {
  dailyAct,
  dailyRefusalWords,
  postgresDailyItemsPort,
} from '../../packages/postgres-provider/src/daily-items.js';
import { postgresScheduleWorkPort } from '../../packages/postgres-provider/src/schedules.js';
import {
  dailyListing,
  drainDailyItems,
  type DailyAct,
} from '../../packages/runtime/src/daily-work.js';
import { whoActs } from '../../packages/runtime/src/request-context.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { runSchedulePass } from '../../packages/runtime/src/schedule-work.js';
import { COMPANY } from '../agent/agent-world.js';
import type { Hires } from './rate-hires.js';
import {
  decisionDesk,
  giveRole,
  signedIn,
  type SignedInOwner,
} from './standing-authority.js';

const ROLE = 'local-demo-full-release';
export const generateOf = (local: string) =>
  `northstar.app:operation.${local}_billing_generate`;

export async function preparing(
  { app, pool }: Pick<Hires, 'app' | 'pool'>,
  /** Another way to the charges, for a test of what the run does with them. */
  through: (
    charges: ReturnType<typeof chargesSoFar>,
  ) => Pick<ReturnType<typeof chargesSoFar>, 'read'> = (charges) => charges,
) {
  const { host, port, database } = pool.options;
  const connection = { host, port, database } as pg.PoolConfig;
  const login = (user: string) => new pg.Pool({ ...connection, user, max: 6 });
  const runtime = login('north_star_runtime');
  const worker = login('north_star_workflow_worker');
  const { tenantId, environmentId } = app.runtime.identity;
  const scope = { tenantId, environmentId };
  const desk = decisionDesk(connection, scope);
  /** Signed in, in the owner's seat; without a role of its own when undefined. */
  const stranger = () => signedIn(pool, scope);
  const owner = async (company: string | null = COMPANY) => {
    const person = await stranger();
    await giveRole(pool, scope, person.principalId, ROLE, company);
    return person;
  };
  const work = preparedBillsWork(
    runtime,
    through(chargesSoFar(runtime, app.runtime.queryGateway)),
  );
  const items = {
    ...postgresDailyItemsPort(
      runtime,
      worker,
      new PostgresCurrentPolicyGateway(runtime, []),
    ),
    scopes: async () => [scope],
  };
  const act = dailyAct(
    app.runtime.operationGateway,
    app.runtime.operationMediation,
  );
  const view = <T>(run: Parameters<typeof app.runtime.entry.run<T>>[1]) =>
    app.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      run,
    );
  /** The owner's schedule and permission; `signed` is their passkey. */
  const setUp = async (
    by: SignedInOwner,
    local: string,
    { company = COMPANY, signed = true } = {},
  ) => {
    const scheduleId = randomUUID();
    const authority = await view((release) =>
      setUpPreparedBills(runtime, by.context, release, {
        companyId: company,
        generateOperationId: generateOf(local),
        scheduleId,
        at: '05:00',
        start: '2026-01-01',
      }),
    );
    if (signed) await desk.sign(by, company, authority);
    return { scheduleId, authority };
  };
  /** The day falls due, and one pass lists it. */
  const list = async (scheduleId: string, day: string) => {
    await pool.query(
      `UPDATE platform.schedules SET next_key=$2::date, next_due_at=clock_timestamp()-interval '1 minute',
              armed_at=clock_timestamp()-interval '1 day' WHERE schedule_id=$1`,
      [scheduleId, day],
    );
    await runSchedulePass(
      { ...postgresScheduleWorkPort(worker), scopes: async () => [scope] },
      {
        kinds: [dailyListing(work, items, dailyRefusalWords)],
        recurrence: calendarDays,
        passBudgetMs: 60_000,
      },
    );
  };
  const drain = (does: DailyAct = act) =>
    drainDailyItems(items, {
      works: [work],
      act: does,
      words: dailyRefusalWords,
      passBudgetMs: 120_000,
    }).catch((error: unknown) => {
      // What went wrong underneath, not only that a pass failed.
      const chain = (e: unknown): string =>
        e instanceof Error
          ? `${e.name} ${String((e as { code?: unknown }).code)}: ${e.message}${e.cause ? ` <- ${chain(e.cause)}` : ''}`
          : String(e);
      if (error instanceof AggregateError)
        error.message += `: ${error.errors.map(chain).join('; ')}`;
      throw error;
    });
  const said = (work: Promise<unknown>) =>
    work.then(
      () => 'done',
      (error: Error) => error.message,
    );
  /** The audit row of an accepted operation, written as the run in the database's
   * own rules, without the application's gateway. */
  const recordAs = (
    view: RequestRuntimeView,
    action: string,
    record: string,
  ) => {
    const context = trustedContextForRequestRuntimeView(view);
    const who = whoActs(context);
    if (who.kind !== 'scheduledRun') throw new Error('not a scheduled run');
    const standing = who.claim;
    const human = { kind: 'HUMAN' as const, principalId: standing.holderId };
    const robot = {
      kind: 'AUTOMATION' as const,
      principalId: context.principalId,
    };
    const metadata = {
      companyId: {
        classification: 'INTERNAL' as const,
        value: standing.companyId,
      },
      legalEntityId: {
        classification: 'INTERNAL' as const,
        value: standing.companyId,
      },
    };
    return said(
      withTrustedRequestTransaction(runtime, context, async (client) => {
        await client.query(
          `INSERT INTO platform.trust_action_invocations(tenant_id,environment_id,invocation_id,invocation_version,request_id,action_id,
             channel,outcome,correlation_id,release_id,release_content_hash,execution_principal_kind,execution_principal_id,
             initiating_human_id,delegation_id,delegating_principal_kind,delegating_principal_id,delegated_to_principal_kind,
             delegated_to_principal_id,policy_evidence_version,policy_decision,policy_version,policy_evaluator_version,policy_inputs,
             metadata,change_document_id,domain_event_id,outbox_id)
           VALUES ($1,$2,gen_random_uuid(),'northstar.action-invocation/v1',$3,$4,'SYSTEM','SUCCEEDED',gen_random_uuid(),$5,$6,
             $7,$8,$9,$10,$11,$9,$7,$8,'northstar.policy-decision-evidence/v1','ALLOW','1','test/v1',$12,'{}',$13,$13,$13)`,
          [
            context.tenantId,
            context.environmentId,
            context.requestId,
            action,
            view.release.releaseId,
            view.release.contentHash,
            robot.kind,
            robot.principalId,
            human.principalId,
            standing.authorityId,
            human.kind,
            JSON.stringify(
              Object.fromEntries(
                Object.entries(metadata).map(([key, value]) => [
                  key,
                  { ...value, representation: 'VALUE' },
                ]),
              ),
            ),
            record,
          ],
        );
      }),
    );
  };
  /** Entering a price, asked of its own database function as the run. */
  const publishAs = (view: RequestRuntimeView) =>
    said(
      withTrustedRequestTransaction(
        runtime,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query('SELECT platform.billing_publish($1,$2,$3,$4)', [
            'northstar.app:operation.any',
            randomUUID(),
            '{}',
            '{}',
          ]),
      ),
    );
  /** What stands behind one company's charges, asked as the run. */
  const factsAs = (view: RequestRuntimeView, company: string) =>
    said(
      withTrustedRequestTransaction(
        runtime,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query('SELECT * FROM platform.billing_page_facts($1,$2,$3)', [
            company,
            'northstar.app:entity.any',
            [randomUUID()],
          ]),
      ),
    );
  /** The prepared drafts, asked of the database by a person. */
  const linesAs = async (person: SignedInOwner, local: string) => {
    const release = await view(async (v) => v.release.releaseId);
    return said(
      withTrustedRequestTransaction(runtime, person.context, (client) =>
        client.query(
          'SELECT * FROM platform.billing_prepared_lines($1,$2,$3,NULL,25,0)',
          [release, COMPANY, generateOf(local)],
        ),
      ),
    );
  };
  let days = 0;
  /** One whole day of one schedule; each call is a day later. */
  const run = async (scheduleId: string) => {
    days += 1;
    const day = new Date(Date.UTC(2027, 0, days)).toISOString().slice(0, 10);
    await list(scheduleId, day);
    const report = await drain();
    return { day, ...report };
  };
  const itemsOf = async (scheduleId: string, record?: string) =>
    (
      await pool.query<{
        day: string;
        record: string;
        state: string;
        reason: string | null;
      }>(
        `SELECT occurrence_key::text AS day, record_id::text AS record, state, reason FROM platform.daily_items
          WHERE schedule_id=$1 AND ($2::uuid IS NULL OR record_id=$2) ORDER BY occurrence_key, record_id`,
        [scheduleId, record ?? null],
      )
    ).rows;
  /** The charges of one record that stand on a draft or an issued invoice. */
  const standing = async (record: string) =>
    (
      await pool.query<{
        cents: string;
        from: string;
        to: string;
        invoice: string;
        line: string;
        run: boolean;
      }>(
        `SELECT l.cents::text AS cents, (l.period_start AT TIME ZONE 'America/Edmonton')::date::text AS from,
                (l.period_end AT TIME ZONE 'America/Edmonton')::date::text AS to, s.item_id::text AS invoice, l.line_id::text AS line,
                i.execution_principal_kind='AUTOMATION' AS run
           FROM platform.billing_charge_lines l
           JOIN platform.billing_charge_sets cs USING (tenant_id,environment_id,charge_set_id)
           JOIN platform.open_item_supplied_lines s USING (tenant_id,environment_id,line_id)
           JOIN platform.trust_action_invocations i ON i.invocation_id=cs.invocation_id
          WHERE cs.service_record=$1 AND s.released_at IS NULL ORDER BY l.period_start, l.component_id`,
        [record],
      )
    ).rows;
  return {
    connection,
    company: COMPANY,
    scope,
    runtime,
    worker,
    desk,
    owner,
    stranger,
    work,
    items,
    act,
    view,
    setUp,
    list,
    drain,
    run,
    itemsOf,
    standing,
    recordAs,
    publishAs,
    factsAs,
    linesAs,
    async close() {
      await desk.close();
      await Promise.all([runtime.end(), worker.end()]);
    },
  };
}
export type Preparing = Awaited<ReturnType<typeof preparing>>;
export { PREPARED_BILLS_KIND };
