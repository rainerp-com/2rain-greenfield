/**
 * TASKS-SURVIVE-1 S1: the Task journal store (migration 0214). A confirmed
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
  /** Names the journal for Dismiss; not a secret. */
  readonly journalId: string;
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
  /** A step's input was written: a new Task on this record and action waits. */
  readonly started: boolean;
  /**
   * BATCH-249B (P2): touched in the last two minutes, so its process may
   * still be running a step: no Dismiss (the database refuses it too).
   */
  readonly running: boolean;
  /**
   * BATCH-249E: the next step's own door refused it, for certain (its plain
   * sentence; null otherwise). Neither running nor uncertain: Dismiss is
   * offered at once and a new Task on the record is not blocked.
   */
  readonly refusedReason: string | null;
}

/** What a Dismiss wrote to the audit line, by step label. */
export interface TaskJournalDismissal {
  readonly label: string;
  readonly done: readonly string[];
  readonly never: readonly string[];
  readonly unknown: readonly string[];
}

/** A refusal of the journal itself (size, the per-person cap, the database). */
export class TaskJournalRefusal extends Error {
  override readonly name = 'TaskJournalRefusal';
  constructor(
    readonly reason:
      'tooLarge' | 'limit' | 'started' | 'running' | 'refused' | 'unavailable',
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
        : message === 'taskJournal.started'
          ? 'started'
          : message === 'taskJournal.running'
            ? 'running'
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
        // Read-write on purpose (TASKS-SURVIVE-3, B3): a staff journal's
        // owner check verifies the live session, which publishes a database
        // clock observation (setval); a request's read-only snapshot refuses
        // it.
        return await withTrustedRequestTransaction(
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
      attempt: string,
    ): Promise<ImmutableJsonValue> {
      const stored = await write<ImmutableJsonValue>(
        view,
        'SELECT platform.task_journal_step($1,$2,$3,$4::jsonb,$5::uuid) AS value',
        (context) => [
          token,
          staffSessionHandleParameter(context),
          run,
          JSON.stringify(input),
          attempt,
        ],
      );
      if (stored === undefined) throw new TaskJournalRefusal('refused');
      return stored;
    },
    async committed(
      view: RequestRuntimeView,
      token: string,
      key: string,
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
                key,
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
    /**
     * BATCH-249E: the door of the step `attempt` wrote refused it. The
     * database records it only when the refusal is certain (that attempt is
     * the last writer, the step's door writes its receipt with its business
     * write, and no receipt under its key exists); false otherwise, and the
     * journal stays unknown.
     */
    async refused(
      view: RequestRuntimeView,
      token: string,
      run: number,
      attempt: string,
      reason: string,
    ): Promise<boolean> {
      return (
        (await write<boolean>(
          view,
          'SELECT platform.task_journal_refused($1,$2,$3,$4::uuid,$5) AS value',
          (context) => [
            token,
            staffSessionHandleParameter(context),
            run,
            attempt,
            reason,
          ],
        )) === true
      );
    },
    async close(view: RequestRuntimeView, token: string): Promise<void> {
      await write(
        view,
        'SELECT platform.task_journal_close($1,$2) AS value',
        (context) => [token, staffSessionHandleParameter(context)],
      );
    },
    /**
     * TASKS-SURVIVE-3 (M3): the starter, or a person the caller found may
     * edit the record, dismisses an unfinished Task. Null when there is no
     * such unfinished journal or the person may not dismiss it. Throws a
     * `TaskJournalRefusal('running')` while the Task may still be running.
     * BATCH-249F: `refusedOnly` (the starter's restart) dismisses only a
     * journal the database holds refused at that moment; null otherwise.
     */
    async dismiss(
      view: RequestRuntimeView,
      journalId: string,
      mayEdit: boolean,
      dismisserName: string | null,
      refusedOnly = false,
    ): Promise<TaskJournalDismissal | null> {
      return (
        (await write<TaskJournalDismissal | null>(
          view,
          'SELECT platform.task_journal_dismiss($1,$2,$3,$4,$5) AS value',
          (context) => [
            journalId,
            staffSessionHandleParameter(context),
            mayEdit,
            dismisserName,
            refusedOnly,
          ],
        )) ?? null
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
              journal_id: string;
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
              started: boolean;
              running: boolean;
              refused_reason: string | null;
            }>('SELECT * FROM platform.task_journal_on_record($1)', [recordId])
          ).rows,
      );
      return rows.map((row) => ({
        journalId: row.journal_id,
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
        started: row.started,
        running: row.running,
        refusedReason: row.refused_reason,
      }));
    },
  });
}

export type TaskJournalStore = ReturnType<typeof createTaskJournal>;

/**
 * TASKS-SURVIVE-3 (M4): the Task journal's retention sweep, on the workflow
 * worker login, at most once a minute, in bounded batches. The staff worker
 * calls it beside the confirmation grant sweep; it returns only a count.
 */
export function registerTaskJournalSweep(workerPool: Pool) {
  let next = 0;
  return {
    async poll(): Promise<number | null> {
      if (Date.now() < next) return null;
      next = Date.now() + 60_000;
      const result = await workerPool.query<{ swept: number }>(
        'SELECT platform.task_journal_sweep(500) AS swept',
      );
      return result.rows[0]?.swept ?? 0;
    },
  };
}
