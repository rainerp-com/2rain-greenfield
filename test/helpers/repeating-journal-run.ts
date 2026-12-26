/**
 * JOURNAL-READY-1: the daily run over the journals of monthly-books-world.ts, as
 * its host runs it: the schedule store, the items, the product's own due reader and
 * step, and the application's own press. Only an owner's passkey is a fixture.
 */
import { randomUUID } from 'node:crypto';
import pg from 'pg';

import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import {
  calendarDays,
  dailyAct,
  dailyRefusalWords,
  postgresDailyItemsPort,
} from '../../packages/postgres-provider/src/daily-items.js';
import {
  repeatingJournalsWork,
  setUpRepeatingJournals,
  type JournalsForRun,
} from '../../packages/postgres-provider/src/repeating-journal-run.js';
import { postgresScheduleWorkPort } from '../../packages/postgres-provider/src/schedules.js';
import {
  PostgresStandingAuthorities,
  type StandingAuthorityEntry,
} from '../../packages/postgres-provider/src/standing-authority.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  dailyListing,
  drainDailyItems,
  type ClaimedItem,
} from '../../packages/runtime/src/daily-work.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { runSchedulePass } from '../../packages/runtime/src/schedule-work.js';
import { COMPANY } from '../agent/agent-world.js';
import type { MonthlyBooksWorld } from './monthly-books-world.js';
import {
  decisionDesk,
  giveRole,
  signedIn,
  type SignedInOwner,
} from './standing-authority.js';

export const RUN_ROLE = 'local-demo-full-release';

export async function journalRun({ app, pool }: MonthlyBooksWorld) {
  const { host, port, database } = pool.options;
  const connection = { host, port, database } as pg.PoolConfig;
  const login = (user: string) => new pg.Pool({ ...connection, user, max: 6 });
  const runtime = login('north_star_runtime');
  const worker = login('north_star_workflow_worker');
  const { tenantId, environmentId } = app.runtime.identity;
  const scope = { tenantId, environmentId };
  const desk = decisionDesk(connection, scope);
  const journals = app.runtime.repeatingJournals;
  const view = <T>(run: (v: RequestRuntimeView) => Promise<T>) =>
    app.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      run,
    );
  /** A request of one signed-in person. */
  const as = <T>(
    person: SignedInOwner,
    run: (v: RequestRuntimeView) => Promise<T>,
  ) =>
    new AuthenticatedRequestRuntimeEntryAdapter(
      new AuthenticatedRequestEntryAdapter(async () => ({
        ...scope,
        principalId: person.principalId,
      })),
      new PostgresRequestRuntimeViewService(runtime),
      new PostgresCurrentPolicyGateway(runtime, []),
    ).run({}, run);
  const owner = async (company: string | null = COMPANY) => {
    const person = await signedIn(pool, scope);
    await giveRole(pool, scope, person.principalId, RUN_ROLE, company);
    return person;
  };
  /** The owner's schedule and permission; `more` is what a careless list adds. */
  const setUp = async (
    by: SignedInOwner,
    {
      company = COMPANY,
      signed = true,
      more = [] as readonly StandingAuthorityEntry[],
    } = {},
  ) => {
    const scheduleId = randomUUID();
    const authority = await view((v) =>
      setUpRepeatingJournals(
        runtime,
        by.context,
        v,
        {
          runRights: async (at) => {
            const rights = await journals.runRights(at);
            return (
              rights && { ...rights, allowed: [...rights.allowed, ...more] }
            );
          },
        },
        { companyId: company, scheduleId, at: '05:00', start: '2026-01-01' },
      ),
    );
    if (signed) await desk.sign(by, company, authority);
    return { scheduleId, authority };
  };
  const items = {
    ...postgresDailyItemsPort(
      runtime,
      worker,
      new PostgresCurrentPolicyGateway(runtime, []),
    ),
    scopes: async () => [scope],
  };
  let days = 0;
  /** The next day of one schedule falls due, and one pass lists it. */
  const list = async (
    scheduleId: string,
    /** What a test does as the run while it only lists. */
    listing?: (view: RequestRuntimeView) => Promise<void>,
  ) => {
    const work = repeatingJournalsWork(journals);
    days += 1;
    const day = new Date(Date.UTC(2027, 0, days)).toISOString().slice(0, 10);
    await pool.query(
      `UPDATE platform.schedules SET next_key=$2::date, next_due_at=clock_timestamp()-interval '1 minute',
              armed_at=clock_timestamp()-interval '1 day' WHERE schedule_id=$1`,
      [scheduleId, day],
    );
    await runSchedulePass(
      { ...postgresScheduleWorkPort(worker), scopes: async () => [scope] },
      {
        kinds: [
          dailyListing(
            {
              ...work,
              due: {
                async read(question) {
                  await listing?.(question.view);
                  return work.due.read(question);
                },
              },
            },
            items,
            dailyRefusalWords,
          ),
        ],
        recurrence: calendarDays,
        passBudgetMs: 60_000,
      },
    );
    return day;
  };
  const drain = (
    through: (journals: JournalsForRun) => JournalsForRun = (same) => same,
  ) =>
    drainDailyItems(items, {
      works: [repeatingJournalsWork(through(journals))],
      act: dailyAct(
        app.runtime.operationGateway,
        app.runtime.operationMediation,
      ),
      words: dailyRefusalWords,
      passBudgetMs: 60_000,
    }).catch((error: unknown) => {
      const chain = (e: unknown): string =>
        e instanceof Error
          ? `${e.name} ${String((e as { code?: unknown }).code)}: ${e.message}${e.cause ? ` <- ${chain(e.cause)}` : ''}`
          : String(e);
      if (error instanceof AggregateError)
        error.message += `: ${error.errors.map(chain).join('; ')}`;
      throw error;
    });
  return {
    scope,
    runtime,
    worker,
    desk,
    journals,
    view,
    as,
    owner,
    end: (by: SignedInOwner, authority: string) =>
      new PostgresStandingAuthorities(runtime).end(by.context, authority),
    setUp,
    items,
    list,
    drain,
    /** One whole day of one schedule. */
    async run(scheduleId: string) {
      const day = await list(scheduleId);
      return { day, ...(await drain()) };
    },
    /** One item as its worker holds it: a run that is under way. */
    claim: (): Promise<ClaimedItem | null> => items.claim(scope, null),
    async itemsOf(scheduleId: string) {
      return (
        await pool.query<{
          record: string;
          state: string;
          reason: string | null;
        }>(
          `SELECT record_id::text AS record, state, reason FROM platform.daily_items
            WHERE schedule_id=$1 ORDER BY occurrence_key, finished_at, record_id`,
          [scheduleId],
        )
      ).rows;
    },
    async close() {
      await desk.close();
      await Promise.all([runtime.end(), worker.end()]);
    },
  };
}
export type JournalRun = Awaited<ReturnType<typeof journalRun>>;
