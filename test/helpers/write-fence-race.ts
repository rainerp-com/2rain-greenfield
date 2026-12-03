/**
 * WRITE-FENCE-1: helpers that force a write/swap interleaving with a blocker
 * session holding the lock the next step needs (test/postgres/write-fence*.test.ts).
 */
import type pg from 'pg';
import type { Pool } from 'pg';

export type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };
export const settle = <T>(promise: Promise<T>): Promise<Settled<T>> =>
  promise.then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  );
export const codeOf = (outcome: Settled<unknown>): string | undefined =>
  outcome.ok
    ? (outcome.value as { error?: { code?: string } } | undefined)?.error?.code
    : (outcome.error as { code?: string }).code;

/** Resolves once `count` lock requests wait, or `settled` finishes first. */
export async function waiters(
  pool: Pool,
  count: number,
  settled: Promise<unknown>,
): Promise<boolean> {
  let done = false;
  void settled.finally(() => {
    done = true;
  });
  for (let attempt = 0; attempt < 600; attempt += 1) {
    const result = await pool.query<{ waiting: string }>(
      'SELECT count(*) AS waiting FROM pg_locks WHERE NOT granted',
    );
    if (Number(result.rows[0]?.waiting) >= count) return true;
    if (done) return false;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

/** Settles within `milliseconds`, or reports that it did not. */
export async function within<T>(
  promise: Promise<Settled<T>>,
  milliseconds: number,
): Promise<Settled<T> | 'pending'> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<'pending'>((resolve) => {
    timer = setTimeout(() => resolve('pending'), milliseconds);
  });
  try {
    return await Promise.race([promise, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** The trust service's request-key serializer for one operation and key. */
export const trustKeyLock = (
  scope: { tenantId: string; environmentId: string },
  actionId: string,
  key: string,
) => [
  [
    scope.tenantId.toLowerCase(),
    scope.environmentId.toLowerCase(),
    actionId,
    key.toLowerCase(),
  ].join('\u001f'),
];

export async function holding<T>(
  pool: Pool,
  lock: (client: pg.PoolClient) => Promise<unknown>,
  run: (release: () => Promise<void>) => Promise<T>,
): Promise<T> {
  const blocker = await pool.connect();
  let open = true;
  try {
    await blocker.query('BEGIN');
    await lock(blocker);
    return await run(async () => {
      if (!open) return;
      open = false;
      await blocker.query('COMMIT');
    });
  } finally {
    if (open) await blocker.query('ROLLBACK').catch(() => undefined);
    blocker.release();
  }
}
