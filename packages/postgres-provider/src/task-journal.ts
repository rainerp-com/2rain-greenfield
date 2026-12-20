/**
 * TASKS-SURVIVE-1 S1: the Task journal store (migration 0204). A confirmed
 * Task writes its plan before the first step, each step's exact input before
 * the step, and what the step produced after it commits, so the person who
 * started it can finish it on any server after a restart. Every call runs in
 * a trusted transaction as the signed-in person; a staff session's handle is
 * verified inside the database before a private value is returned.
 */
import type { Pool } from 'pg';

import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  staffSessionHandleParameter,
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';

export interface TaskJournalOpening {
  readonly starterName: string | null;
  readonly surfaceId: string;
  readonly actionId: string;
  readonly recordId: string;
  readonly label: string;
  readonly runLabels: readonly string[];
  readonly frame: Readonly<Record<string, ImmutableJsonValue>>;
}

export interface ClaimedTaskJournal {
  readonly releaseId: string;
  readonly fence: number;
  readonly surfaceId: string;
  readonly actionId: string;
  readonly recordId: string;
  readonly frame: Readonly<Record<string, ImmutableJsonValue>>;
  readonly nextRun: number;
  readonly runCount: number;
  readonly steps: readonly {
    readonly run: number;
    readonly input: ImmutableJsonValue;
    readonly produced: ImmutableJsonValue;
    readonly committed: boolean;
  }[];
}

export interface TaskJournalStatus {
  readonly actionId: string;
  readonly label: string;
  readonly starterName: string | null;
  readonly startedByMe: boolean;
  readonly startedAt: Date;
  readonly releaseId: string;
  readonly fence: number;
  readonly runLabels: readonly string[];
  readonly nextRun: number;
  readonly runCount: number;
  /** The next step's input was written and its outcome is not recorded. */
  readonly uncertain: boolean;
}

/** A refusal of the journal itself (size, the per-person cap, the database). */
export class TaskJournalRefusal extends Error {
  override readonly name = 'TaskJournalRefusal';
  constructor(
    readonly reason: 'tooLarge' | 'limit' | 'refused' | 'unavailable',
  ) {
    super(`task journal ${reason}`);
  }
}

function refusal(error: unknown): TaskJournalRefusal {
  const message = error instanceof Error ? error.message : '';
  return new TaskJournalRefusal(
    message === 'taskJournal.tooLarge'
      ? 'tooLarge'
      : message === 'taskJournal.limit'
        ? 'limit'
        : message === 'taskJournal.refused'
          ? 'refused'
          : 'unavailable',
  );
}

export function createTaskJournal(pool: Pool) {
  const write = async <T>(
    view: RequestRuntimeView,
    sql: string,
    parameters: (
      context: ReturnType<typeof trustedContextForRequestRuntimeView>,
    ) => unknown[],
  ): Promise<T | undefined> => {
    const context = trustedContextForRequestRuntimeView(view);
    try {
      return await withTrustedRequestTransaction(
        pool,
        context,
        async (client) =>
          (await client.query<{ value: T }>(sql, parameters(context))).rows[0]
            ?.value,
      );
    } catch (error) {
      throw refusal(error);
    }
  };
  const handle = (view: RequestRuntimeView) =>
    staffSessionHandleParameter(trustedContextForRequestRuntimeView(view));
  return Object.freeze({
    async open(
      view: RequestRuntimeView,
      token: string,
      opening: TaskJournalOpening,
    ): Promise<void> {
      await write(
        view,
        'SELECT platform.task_journal_open($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb) AS value',
        (context) => [
          token,
          staffSessionHandleParameter(context),
          opening.starterName,
          view.release.releaseId,
          view.pointer.fence,
          opening.surfaceId,
          opening.actionId,
          opening.recordId,
          opening.label,
          JSON.stringify(opening.runLabels),
          JSON.stringify(opening.frame),
        ],
      );
    },
    async claim(
      view: RequestRuntimeView,
      token: string,
    ): Promise<ClaimedTaskJournal | null> {
      const context = trustedContextForRequestRuntimeView(view);
      try {
        return await withTrustedRequestRead(
          pool,
          context,
          async (client) =>
            (
              await client.query<{ value: ClaimedTaskJournal | null }>(
                'SELECT platform.task_journal_claim($1,$2) AS value',
                [token, handle(view)],
              )
            ).rows[0]?.value ?? null,
        );
      } catch (error) {
        throw refusal(error);
      }
    },
    async step(
      view: RequestRuntimeView,
      token: string,
      run: number,
      input: ImmutableJsonValue,
    ): Promise<ImmutableJsonValue> {
      const stored = await write<ImmutableJsonValue>(
        view,
        'SELECT platform.task_journal_step($1,$2,$3,$4::jsonb) AS value',
        (context) => [
          token,
          staffSessionHandleParameter(context),
          run,
          JSON.stringify(input),
        ],
      );
      if (stored === undefined) throw new TaskJournalRefusal('refused');
      return stored;
    },
    async committed(
      view: RequestRuntimeView,
      token: string,
      run: number,
    ): Promise<{ readonly recordId: string | null } | null> {
      const context = trustedContextForRequestRuntimeView(view);
      try {
        return await withTrustedRequestTransaction(
          pool,
          context,
          async (client) =>
            (
              await client.query<{
                value: { readonly recordId: string | null } | null;
              }>('SELECT platform.task_journal_committed($1,$2,$3) AS value', [
                token,
                staffSessionHandleParameter(context),
                run,
              ])
            ).rows[0]?.value ?? null,
        );
      } catch (error) {
        throw refusal(error);
      }
    },
    async done(
      view: RequestRuntimeView,
      token: string,
      run: number,
      produced: ImmutableJsonValue,
    ): Promise<void> {
      await write(
        view,
        'SELECT platform.task_journal_done($1,$2,$3,$4::jsonb) AS value',
        (context) => [
          token,
          staffSessionHandleParameter(context),
          run,
          produced === null ? null : JSON.stringify(produced),
        ],
      );
    },
    async close(view: RequestRuntimeView, token: string): Promise<void> {
      await write(
        view,
        'SELECT platform.task_journal_close($1,$2) AS value',
        (context) => [token, staffSessionHandleParameter(context)],
      );
    },
    async onRecord(
      view: RequestRuntimeView,
      recordId: string,
    ): Promise<readonly TaskJournalStatus[]> {
      const context = trustedContextForRequestRuntimeView(view);
      const rows = await withTrustedRequestRead(
        pool,
        context,
        async (client) =>
          (
            await client.query<{
              action_id: string;
              task_label: string;
              starter_name: string | null;
              started_by_me: boolean;
              started_at: Date;
              release_id: string;
              fence: string;
              run_labels: string[];
              next_run: number;
              run_count: number;
              uncertain: boolean;
            }>('SELECT * FROM platform.task_journal_on_record($1)', [recordId])
          ).rows,
      );
      return rows.map((row) => ({
        actionId: row.action_id,
        label: row.task_label,
        starterName: row.starter_name,
        startedByMe: row.started_by_me,
        startedAt: row.started_at,
        releaseId: row.release_id,
        fence: Number(row.fence),
        runLabels: row.run_labels,
        nextRun: row.next_run,
        runCount: row.run_count,
        uncertain: row.uncertain,
      }));
    },
  });
}

export type TaskJournalStore = ReturnType<typeof createTaskJournal>;
