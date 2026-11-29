import { AsyncLocalStorage } from 'node:async_hooks';
import type { TrustedRequestContext } from '@north-star/runtime';
import type { Pool, PoolClient } from 'pg';

import {
  withIdempotentTransaction,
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
}

const held = new AsyncLocalStorage<HeldWriter>();

/** Only the host opens the outer transaction. The ordinary interpreter and trust
 * service opt in at their own database boundaries. Other executors keep their
 * own transaction semantics and cannot be used as children on that basis. */
export async function withRecordWriterTransaction<T>(
  pool: Pool,
  context: TrustedRequestContext,
  work: Write<T>,
): Promise<T> {
  if (held.getStore()) throw new Error('Nested record writer transaction');
  return withTrustedRequestTransaction(pool, context, async (client) => {
    const writer: HeldWriter = { pool, context, client, active: true };
    try {
      const value = await held.run(writer, () => work(client));
      if (writer.pending)
        throw new Error(
          'Record writer child outlived its transaction callback',
        );
      return value;
    } finally {
      writer.active = false;
      await writer.pending;
    }
  });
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
