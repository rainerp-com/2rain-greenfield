/**
 * TASKS-SURVIVE-1 S1: the Task journal store (migration 0214). A confirmed
 * Task writes its plan before the first step, each step's exact input before
 * the step, and what the step produced after it commits, so the person who
 * started it can finish it on any server after a restart. Every call runs in
 * a trusted transaction as the signed-in person; a staff session's handle is
 * verified inside the database before a private value is returned.
 */
import type { Pool, PoolClient } from 'pg';

import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  callTrustedDefiner,
  staffSessionHandleParameter,
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';

export interface TaskJournalOpening {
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

/**
 * BATCH-249D: what the journal learns at one boundary of a confirmed Task,
 * written in one statement: the opening (at Confirm), the run that just
 * committed with what it produced, then the next run's exact input or the
 * end. The opening always comes with the first run's input.
 */
export interface TaskJournalBoundary {
  readonly opening?: TaskJournalOpening;
  readonly done?: {
    readonly run: number;
    readonly produced: ImmutableJsonValue;
  };
  /** BATCH-249F (J1): `attempt` is this write's attempt id (BATCH-249E). */
  readonly next?: {
    readonly run: number;
    readonly input: ImmutableJsonValue;
    readonly attempt: string;
  };
  readonly finish?: true;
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

export interface TaskJournalStatusRow {
  journal_id: string;
  action_id: string;
  task_label: string;
  starter_name: string | null;
  started_by_me: boolean;
  started_at: Date | string;
  release_id: string;
  fence: string | number;
  run_labels: string[];
  next_run: number;
  run_count: number;
  uncertain: boolean;
  started: boolean;
  running: boolean;
  /** BATCH-249E; absent (an older row shape) reads as not refused. */
  refused_reason?: string | null;
}

export function journalStatus(row: TaskJournalStatusRow): TaskJournalStatus {
  return {
    journalId: row.journal_id,
    actionId: row.action_id,
    label: row.task_label,
    starterName: row.starter_name,
    startedByMe: row.started_by_me,
    startedAt: new Date(row.started_at),
    releaseId: row.release_id,
    fence: Number(row.fence),
    runLabels: row.run_labels,
    nextRun: row.next_run,
    runCount: row.run_count,
    uncertain: row.uncertain,
    started: row.started,
    running: row.running,
    refusedReason:
      typeof row.refused_reason === 'string' ? row.refused_reason : null,
  };
}

export function createTaskJournal(pool: Pool) {
  /**
   * BATCH-249D: the record's unfinished Tasks as the statement that finished
   * a Task returned them, for the rest of that one request (its page).
   */
  const answered = new WeakMap<
    RequestRuntimeView,
    { readonly recordId: string; readonly rows: readonly TaskJournalStatus[] }
  >();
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
    /**
     * BATCH-249D: one boundary, one statement (`task_journal_write`), outside
     * any transaction of its own: the function checks the login and the
     * person itself. Returns the next run's input as stored (null at the end).
     */
    async write(
      view: RequestRuntimeView,
      token: string,
      boundary: TaskJournalBoundary,
    ): Promise<ImmutableJsonValue> {
      const { opening, done, next, finish } = boundary;
      if (opening && next?.run !== 0) throw new TaskJournalRefusal('refused');
      let row: { value: ImmutableJsonValue } | undefined;
      try {
        row = await callTrustedDefiner<{ value: ImmutableJsonValue }>(
          pool,
          trustedContextForRequestRuntimeView(view),
          'SELECT platform.task_journal_write($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9::jsonb,$10,$11::jsonb,$12,$13::uuid) AS value',
          [
            token,
            opening
              ? JSON.stringify({
                  releaseId: view.release.releaseId,
                  fence: view.pointer.fence,
                  surfaceId: opening.surfaceId,
                  actionId: opening.actionId,
                  recordId: opening.recordId,
                  label: opening.label,
                  runLabels: opening.runLabels,
                  frame: opening.frame,
                })
              : null,
            done?.run ?? null,
            done && done.produced !== null
              ? JSON.stringify(done.produced)
              : null,
            finish ? null : (next?.run ?? null),
            finish || !next ? null : JSON.stringify(next.input),
            finish === true,
            finish || !next ? null : next.attempt,
          ],
        );
      } catch (error) {
        throw refusal(error);
      }
      const stored = row?.value ?? null;
      if (finish) {
        const end = stored as {
          readonly recordId?: unknown;
          readonly journals?: unknown;
        } | null;
        if (typeof end?.recordId === 'string' && Array.isArray(end.journals))
          answered.set(view, {
            recordId: end.recordId,
            rows: (end.journals as TaskJournalStatusRow[]).map(journalStatus),
          });
        return null;
      }
      if (next && stored === null) throw new TaskJournalRefusal('refused');
      return stored;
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
      const known = answered.get(view);
      if (known?.recordId === recordId) return known.rows;
      const context = trustedContextForRequestRuntimeView(view);
      // BATCH-249D: asked once per read snapshot (its memo), so a page and a
      // task step read the record's journals once; a write ends the snapshot,
      // so a read after it is fresh.
      const load = async (client: PoolClient) =>
        (
          await client.query<TaskJournalStatusRow>(
            'SELECT * FROM platform.task_journal_on_record($1)',
            [recordId],
          )
        ).rows;
      const rows = await withTrustedRequestRead(
        pool,
        context,
        (client, held) =>
          held
            ? held.memo(`task-journal-on-record:${recordId}`, () =>
                load(client),
              )
            : load(client),
      );
      return rows.map(journalStatus);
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
