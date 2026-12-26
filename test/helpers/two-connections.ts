/**
 * SEVERAL-UNITS-1: two writers of one order, step by step on connections of
 * their own, with the locks the product takes and through the product's own
 * functions. A step that waits is seen to wait by the database, not by a clock.
 */
import assert from 'node:assert/strict';
import { setTimeout as pause } from 'node:timers/promises';

import type { Pool, PoolClient } from 'pg';

import { withModuleRuntimeRole } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';

type Context = Parameters<typeof withTrustedRequestTransaction>[1];

/** One open transaction whose steps are given one at a time. */
export interface Writer {
  /** Starts a step; it may wait for a lock. */
  step<T>(run: (client: PoolClient) => Promise<T>): Promise<T>;
  /** Whether its step waits for a lock another one holds. */
  waits(): Promise<boolean>;
  commit(): Promise<void>;
  /** Takes everything back, also after an error of its own. */
  undo(): Promise<void>;
}

class Undone extends Error {}

const open = new Set<Writer>();
/** Ends every writer a failed proof left open: none may hold up the next. */
export const endWriters = async (): Promise<void> => {
  for (const writer of [...open]) await writer.undo();
};

export async function openWriter(
  pool: Pool,
  observer: Pool,
  context: Context,
): Promise<Writer> {
  let client!: PoolClient;
  let end!: (undo: boolean) => void;
  const ended = new Promise<boolean>((resolve) => (end = resolve));
  let opened!: () => void;
  const started = new Promise<void>((resolve) => (opened = resolve));
  const whole = withTrustedRequestTransaction(pool, context, async (c) => {
    client = c;
    opened();
    if (await ended) throw new Undone();
  }).catch((error: unknown) => {
    if (!(error instanceof Undone)) throw error;
  });
  await Promise.race([started, whole]);
  const pid = (
    await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
  ).rows[0]!.pid;
  const writer: Writer = {
    step: (run) => run(client),
    waits: async () =>
      (
        await observer.query<{ waits: boolean }>(
          'SELECT cardinality(pg_blocking_pids($1)) > 0 AS waits',
          [pid],
        )
      ).rows[0]!.waits,
    commit: async () => {
      open.delete(writer);
      end(false);
      await whole;
    },
    undo: async () => {
      open.delete(writer);
      end(true);
      await whole;
    },
  };
  open.add(writer);
  return writer;
}

/** The step has reached a lock of another writer; fails if it ends instead. */
export async function untilItWaits(
  waits: () => Promise<boolean>,
  step: Promise<unknown>,
): Promise<void> {
  let ended = false;
  const mark = () => {
    ended = true;
  };
  step.then(mark, mark);
  for (let k = 0; k < 400; k += 1) {
    if (await waits()) return;
    assert.ok(!ended, 'the step ended and never waited');
    await pause(25);
  }
  assert.fail('the step neither waited nor ended');
}

/** Whether any session of this database waits for a lock. */
export const anyoneWaits = (observer: Pool) => async (): Promise<boolean> =>
  (
    await observer.query<{ waits: boolean }>(
      `SELECT EXISTS (SELECT FROM pg_stat_activity
         WHERE datname=current_database() AND cardinality(pg_blocking_pids(pid)) > 0) AS waits`,
    )
  ).rows[0]!.waits;

/** Until so many sessions of this database wait for a lock at once. */
export const untilTheyWait = async (
  observer: Pool,
  many: number,
): Promise<void> => {
  for (let k = 0; k < 800; k += 1) {
    const { rows } = await observer.query<{ waiting: number }>(
      `SELECT count(*)::int AS waiting FROM pg_stat_activity
        WHERE datname=current_database() AND cardinality(pg_blocking_pids(pid)) > 0`,
    );
    if (rows[0]!.waiting >= many) return;
    await pause(10);
  }
  assert.fail(`fewer than ${String(many)} sessions wait`);
};

/** 'done', or the code the database ended the step with ('40P01': a circle). */
export const endOf = (step: Promise<unknown>): Promise<string> =>
  step.then(
    () => 'done',
    (error: unknown) => String((error as { code?: unknown }).code ?? error),
  );

/** One record held as a source, as Generate and Issue hold it. */
export const holdRecord = (
  client: PoolClient,
  table: string,
  recordId: string,
  how: 'FOR SHARE' | 'FOR UPDATE' = 'FOR SHARE',
) =>
  withModuleRuntimeRole(client, async () => {
    const { rows } = await client.query<{ revision: number }>(
      `SELECT revision::int AS revision FROM north_star_module."${table}" WHERE record_id=$1 AND archived_at IS NULL ${how}`,
      [recordId],
    );
    return rows[0]?.revision;
  });
