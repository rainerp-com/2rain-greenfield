import { recordWriterHost } from '../../runtime/src/record-writer-host.js';
import { createHash } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { TrustedRequestContext } from '@north-star/runtime';
import type { Pool, PoolClient } from 'pg';
import {
  issueRecordWriterChildView,
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { assertUuid } from '../../platform-runtime/src/trust/contracts.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';

import {
  bindWriterChildSession,
  setTrustedIdentity,
  withIdempotentTransaction,
  withTrustedWriterAttempt,
  withTrustedRequestRead,
  withTrustedRequestTransaction,
  type ReadSnapshotHandle,
  type SnapshotRoleSwitch,
} from './request-context.js';

type Write<T> = (client: PoolClient) => Promise<T>;

interface HeldWriter {
  readonly pool: Pool;
  readonly context: TrustedRequestContext;
  readonly client: PoolClient;
  active: boolean;
  pending?: Promise<unknown>;
  /** ATOMIC-TASK: set when the held transaction is a Task's, not an import's. */
  readonly task?: HeldTask;
}

/**
 * ATOMIC-TASK (note §4.2): the state of one held Task transaction. Steps join
 * it through the same helpers an import's rows use; the trust service and the
 * posting kernel read it to refuse a step replay and to report their writes.
 */
export interface HeldTask {
  readonly client: PoolClient;
  /** True once the Task's own receipt lookup is done and steps run. */
  stepsRunning: boolean;
  /** Per relation, the rows enlisted postings wrote (summed over steps). */
  readonly kernelWrites: Map<string, bigint>;
  /** The stock fact relations an enlisted posting names (§4.3 item 6). */
  readonly factRelations: Set<string>;
}

const held = new AsyncLocalStorage<HeldWriter>();

/** Only the host opens the outer transaction. The ordinary interpreter and trust
 * service opt in at their own database boundaries. Other executors keep their
 * own transaction semantics and cannot be used as children on that basis. */
async function runRecordWriterAttempt<T>(
  mode: RecordWriterMode,
  pool: Pool,
  context: TrustedRequestContext,
  attemptId: string,
  work: Write<T>,
): Promise<T> {
  if (held.getStore()) throw new Error('Nested record writer transaction');
  return withTrustedWriterAttempt(
    pool,
    context,
    mode,
    attemptId,
    async (client) => {
      const writer: HeldWriter = { pool, context, client, active: true };
      try {
        const value = await held.run(writer, () => work(client));
        writer.active = false;
        if (writer.pending)
          throw new Error(
            'Record writer child outlived its transaction callback',
          );
        await checkDeferredWriterConstraints(client, mode);
        return value;
      } finally {
        writer.active = false;
        await writer.pending;
      }
    },
  );
}

async function join<T>(
  writer: HeldWriter,
  pool: Pool,
  context: TrustedRequestContext,
  run: Write<T>,
): Promise<T> {
  if (!writer.active || writer.pool !== pool || writer.context !== context)
    throw new Error('Record writer transaction belongs to a different request');
  if (writer.pending)
    throw new Error('Record writer children must run in order');
  // A refused SQL statement aborts its subtransaction. Restore both data and
  // SET LOCAL ROLE before the gateway records the denial or reads the next row.
  const runChild = async () => {
    const { client } = writer;
    await client.query('SAVEPOINT record_writer_child');
    try {
      const value = await run(client);
      await client.query('RELEASE SAVEPOINT record_writer_child');
      return value;
    } catch (error) {
      await client.query('ROLLBACK TO SAVEPOINT record_writer_child');
      await client.query('RELEASE SAVEPOINT record_writer_child');
      throw error;
    }
  };
  const pending = runChild();
  writer.pending = pending;
  try {
    return await pending;
  } finally {
    delete writer.pending;
  }
}

/** Keep a distinct outbox/occurrence batch for each row of the same action.
 * Only this host can bind a child request to its parent's transaction. */
export async function withRecordWriterChildRequest<T>(
  view: RequestRuntimeView,
  run: (child: RequestRuntimeView) => Promise<T>,
): Promise<T> {
  const parent = held.getStore();
  if (
    !parent?.active ||
    parent.pending ||
    parent.context !== trustedContextForRequestRuntimeView(view)
  )
    throw new Error('A row needs its own active host request');
  const work = async () => {
    const viewForRow = await issueRecordWriterChildView(view, recordWriterHost);
    const child: HeldWriter = {
      pool: parent.pool,
      client: parent.client,
      active: true,
      context: trustedContextForRequestRuntimeView(viewForRow),
    };
    const client = parent.client;
    await client.query('SAVEPOINT record_writer_request');
    try {
      bindWriterChildSession(parent.context, child.context);
      await setTrustedIdentity(client, child.context);
      const result = await held.run(child, () => run(viewForRow));
      if (child.pending) throw new Error('A row outlived its request');
      await client.query("SELECT set_config('north_star.request_id',$1,true)", [
        parent.context.requestId,
      ]);
      await client.query('RELEASE SAVEPOINT record_writer_request');
      return result;
    } catch (error) {
      await client.query('ROLLBACK TO SAVEPOINT record_writer_request');
      await client.query('RELEASE SAVEPOINT record_writer_request');
      throw error;
    } finally {
      child.active = false;
      await child.pending;
    }
  };
  const pending = work();
  parent.pending = pending;
  try {
    return await pending;
  } finally {
    delete parent.pending;
  }
}

/** Live policy reads use the host connection that already holds the staff
 * session and policy epoch. A different request or pool cannot borrow it. */
export function recordWriterPolicyClient(
  pool: Pool,
  context: TrustedRequestContext,
) {
  const writer = held.getStore();
  return writer?.active && writer.pool === pool && writer.context === context
    ? writer.client
    : undefined;
}

/** ATOMIC-TASK coordinator only (`atomic-task.ts`): run `work` with the
 * Task's transaction held, so every step joins it. */
export async function runHeldTask<T>(
  pool: Pool,
  context: TrustedRequestContext,
  task: HeldTask,
  work: () => Promise<T>,
): Promise<T> {
  if (held.getStore()) throw new Error('Nested record writer transaction');
  const writer: HeldWriter = {
    pool,
    context,
    client: task.client,
    active: true,
    task,
  };
  try {
    const value = await held.run(writer, work);
    if (writer.pending)
      throw new Error('A Task step outlived its transaction callback');
    return value;
  } finally {
    writer.active = false;
    await writer.pending;
  }
}

/** The Task this request holds on this pool, if any (kernel and trust service). */
export function heldTask(
  pool: Pool,
  context: TrustedRequestContext,
): HeldTask | undefined {
  const writer = held.getStore();
  return writer?.task &&
    writer.active &&
    writer.pool === pool &&
    writer.context === context
    ? writer.task
    : undefined;
}

/** Any held Task in this async context (a different pool or request is a
 * misuse the caller refuses). */
export function anyHeldTask(): HeldTask | undefined {
  const writer = held.getStore();
  return writer?.active ? writer.task : undefined;
}

export function withRecordWrite<T>(
  pool: Pool,
  context: TrustedRequestContext,
  run: Write<T>,
): Promise<T> {
  const writer = held.getStore();
  return writer
    ? join(writer, pool, context, run)
    : withTrustedRequestTransaction(pool, context, run);
}

export function withIdempotentRecordWrite<T>(
  pool: Pool,
  context: TrustedRequestContext,
  run: Write<T>,
): Promise<T> {
  const writer = held.getStore();
  // Only the owner may retry a whole job after serialization failure.
  return writer
    ? join(writer, pool, context, run)
    : withIdempotentTransaction(pool, context, run);
}

export function withRecordRead<T>(
  pool: Pool,
  context: TrustedRequestContext,
  run: (client: PoolClient, snapshot: ReadSnapshotHandle | null) => Promise<T>,
  role?: SnapshotRoleSwitch,
): Promise<T> {
  const writer = held.getStore();
  return writer
    ? join(writer, pool, context, (client) => run(client, null))
    : withTrustedRequestRead(pool, context, run, role);
}

export type RecordWriterMode = 'commit' | 'rehearsal';

/** Each (job revision, row, step) is stable across retries in one mode. A
 * rehearsal key and a committed key never share the same UUID namespace. */
export function recordWriterRequestKey(
  mode: RecordWriterMode,
  jobId: string,
  revision: number,
  row: number,
  step: number,
): string {
  assertUuid(jobId, 'jobId');
  if (
    ![revision, row, step].every(
      (part) => Number.isSafeInteger(part) && part > 0,
    )
  )
    throw new RangeError(
      'A record writer revision, row and step must be positive integers',
    );
  const bytes = createHash('sha256')
    .update(
      JSON.stringify([
        'northstar.record-writer.request/v1',
        mode,
        jobId.toLowerCase(),
        revision,
        row,
        step,
      ]),
    )
    .digest();
  bytes[6] = (bytes[6]! & 15) | 0x80;
  bytes[8] = (bytes[8]! & 63) | 0x80;
  const hex = bytes.toString('hex', 0, 16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}

async function checkDeferredWriterConstraints(
  client: PoolClient,
  mode: RecordWriterMode,
): Promise<void> {
  if (mode === 'commit') {
    await client.query('SET CONSTRAINTS ALL IMMEDIATE');
    return;
  }
  // The rehearsal fence must stay deferred until rollback. Check all other
  // constraints using the role that can resolve their schema-qualified names.
  const { rows } = await client.query<{ module: boolean; names: string }>(
    `SELECT n.nspname = 'north_star_module' AS module,
            string_agg(DISTINCT format('%I.%I', n.nspname, c.conname), ', ') AS names
       FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_namespace n ON n.oid = c.connamespace
      WHERE c.condeferrable AND NOT pg_catalog.pg_is_other_temp_schema(n.oid)
        AND NOT (n.nspname = 'platform' AND c.conname = 'record_writer_rehearsal_fence')
      GROUP BY n.nspname = 'north_star_module'
      ORDER BY module`,
  );
  for (const { module, names } of rows) {
    const check = () => client.query('SET CONSTRAINTS ' + names + ' IMMEDIATE');
    if (module) await withModuleRuntimeRole(client, check);
    else await check();
  }
}

export function rehearseRecordWrites<T>(
  pool: Pool,
  context: TrustedRequestContext,
  attemptId: string,
  work: Write<T>,
): Promise<T> {
  return runRecordWriterAttempt('rehearsal', pool, context, attemptId, work);
}

export function commitRecordWrites<T>(
  pool: Pool,
  context: TrustedRequestContext,
  attemptId: string,
  work: Write<T>,
): Promise<T> {
  return runRecordWriterAttempt('commit', pool, context, attemptId, work);
}
