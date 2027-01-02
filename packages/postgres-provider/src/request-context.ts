import { nameProof } from './agent-proof.js';
import type { MintedUuid } from '@north-star/platform-runtime';
import { noteLostCommit } from '../../runtime/src/operation-fault.js';
import {
  PROGRAM_LOGIN,
  readsAsProgram,
  RUNTIME_LOGIN,
} from './runtime-logins.js';
import { requestDeadline } from '../../runtime/src/request-deadline.js';
import { isPartBusy, withPartLedger } from '../../runtime/src/part-press.js';
import { settleParts } from './part-ask.js';
import { AsyncLocalStorage } from 'node:async_hooks';

import {
  AuthenticationRequiredError,
  AuthenticatedRequestEntryAdapter,
  assertTrustedRequestContext,
  ruleByActor,
  whoActs,
} from '@north-star/runtime';
import { Client, type Pool, type PoolClient, type QueryResultRow } from 'pg';

import type {
  ProgramCallClaim,
  TrustedRequestContext,
} from '@north-star/runtime';

export class UnsafeDatabaseRoleError extends Error {
  override readonly name = 'UnsafeDatabaseRoleError';
}

/**
 * The live policy epoch moved while a page's read snapshot was held: the page
 * was assembled under a policy that is no longer current, so it is discarded
 * (assembled once more, then refused) rather than sent.
 */
export class ReadSnapshotPolicyChangedError extends Error {
  readonly code = 'READ_SNAPSHOT_POLICY_CHANGED' as const;
  override readonly name = 'ReadSnapshotPolicyChangedError';
}

/** A read snapshot was misused: a transaction of its own inside a joined read. */
export class ReadSnapshotIntegrityError extends Error {
  readonly code = 'READ_SNAPSHOT_INTEGRITY' as const;
  override readonly name = 'ReadSnapshotIntegrityError';
}

/**
 * One page's snapshot belongs to one tenant and environment: its policy epoch
 * is that scope's. A read in another scope inside the same page is refused.
 */
export class ReadSnapshotScopeError extends Error {
  readonly code = 'READ_SNAPSHOT_SCOPE_CHANGED' as const;
  override readonly name = 'ReadSnapshotScopeError';
}

/** Runs work that outlives the request that began it: it holds none of that
 * request's snapshot, lent connection or open transaction. */
export const outsideAnyRequest: <T>(work: () => T) => T =
  AsyncLocalStorage.snapshot();

export async function withTrustedRequestTransaction<T>(
  pool: Pool,
  context: TrustedRequestContext,
  run: (client: PoolClient) => Promise<T>,
  deadlineOrIsolation?: (() => number) | 'read committed',
  onCommitStart?: () => void,
): Promise<T> {
  assertTrustedRequestContext(context);
  // A transaction of its own never runs beside a held read snapshot on the
  // same pool: it takes the snapshot's turn, ends it, and runs outside it, so
  // one request never holds two connections and a full pool cannot deadlock.
  const snapshot = currentReadSnapshot(pool);
  const begin = () =>
    runTrustedTransaction(
      pool,
      context,
      run,
      typeof deadlineOrIsolation === 'function'
        ? deadlineOrIsolation
        : undefined,
      onCommitStart,
      { readCommitted: deadlineOrIsolation === 'read committed' },
    );
  return snapshot ? snapshot.runOutside(begin) : begin();
}

/** A booking and an ordinary record write may lock non-owning relation targets
 * in different orders. Retry the complete idempotent write after rollback. */
export async function withIdempotentTransaction<T>(
  pool: Pool,
  context: TrustedRequestContext,
  run: (client: PoolClient) => Promise<T>,
): Promise<T> {
  try {
    return await withTrustedRequestTransaction(pool, context, run);
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    const state =
      'providerMetadata' in error &&
      typeof error.providerMetadata === 'object' &&
      error.providerMetadata !== null &&
      'sqlstate' in error.providerMetadata
        ? error.providerMetadata.sqlstate
        : 'code' in error && error.code;
    // PARTS-2: a part changed while an older picture was read: done again.
    if (state !== '40P01' && !isPartBusy(error)) throw error;
    deadlockRetryNotice.getStore()?.(error);
  }
  return withTrustedRequestTransaction(pool, context, run);
}

/**
 * PUBLISH-SPEED-3-CLEANUP (review M1): told of each deadlock retry above, so
 * a caller that runs writes concurrently (release verification cleanup) can
 * log and count it. It observes only; the retry is unchanged.
 */
export const deadlockRetryNotice = new AsyncLocalStorage<
  (error: Error) => void
>();

/** Only the separately provisioned verifier process has this login. */
export async function withActivationVerifierTransaction<T>(
  pool: Pool,
  context: TrustedRequestContext,
  run: (client: PoolClient) => Promise<T>,
): Promise<T> {
  assertTrustedRequestContext(context);
  return runTrustedTransaction(pool, context, run, undefined, undefined, {
    role: 'north_star_activation_verifier',
  });
}

export async function setTransactionDeadline(
  client: PoolClient,
  remainingMilliseconds: () => number,
) {
  await client.query("SELECT set_config('statement_timeout', $1, true)", [
    String(remainingMilliseconds()),
  ]);
}

/**
 * Run `work` outside any read snapshot this request holds (SPEED-1 S1): the
 * snapshot is ended first and `work` sees none, so every policy decision on
 * a write path -- an invocation and everything it checks -- is read live in
 * its own transaction. Later reads of the page open a fresh snapshot.
 */
export async function withoutReadSnapshot<T>(
  work: () => Promise<T>,
): Promise<T> {
  const snapshot = heldSnapshots.getStore();
  if (!snapshot) return work();
  return snapshot.runOutside(work);
}

/**
 * Fail the page this request is reading (SPEED-1 fix read 1): evidence that
 * had to be written -- a denial -- was not, so the page must not be answered
 * as if it were, whatever its sections do with the error.
 */
export function failReadSnapshot(error: unknown): void {
  requestEvidence.getStore()?.fail(error);
}

/**
 * Run `work` detached from any page's read snapshot without ending it: for
 * shared work another request may also wait on (a release load), which must
 * never queue behind one page's turn (SPEED-1 fix read 4).
 */
export function detachedFromReadSnapshot<T>(
  work: () => Promise<T>,
): Promise<T> {
  return requestEvidence.run(undefined, () =>
    heldSnapshots.run(undefined, work),
  );
}

export type TransactionIsolationLevel = 'READ COMMITTED' | 'REPEATABLE READ';
const ISOLATION = Symbol('north_star.transactionIsolation');

/**
 * Tags a transaction body with the isolation level its BEGIN must name,
 * whatever the pool's default (WRITE-FENCE-1 ruling A4: the release swap
 * reads after its pointer lock and must see writes committed while it
 * waited). Every trusted transaction runner honours the tag; a body checks
 * `current_setting('transaction_isolation')` itself.
 */
export function atIsolation<T, F extends (client: PoolClient) => Promise<T>>(
  level: TransactionIsolationLevel,
  run: F,
): F {
  return Object.assign(run, { [ISOLATION]: level });
}

function beginStatement(run: unknown): string {
  const level = (run as { [ISOLATION]?: TransactionIsolationLevel })[ISOLATION];
  // The level is sent in lower case (SQL keywords are case-insensitive) so
  // the statement never carries the bytes of COMMIT: wire-level tooling that
  // recognises a commit by that text (release-activation's commit-dropping
  // proxy) must not mistake this BEGIN for one.
  return level === 'READ COMMITTED' || level === 'REPEATABLE READ'
    ? `BEGIN ISOLATION LEVEL ${level.toLowerCase()}`
    : 'BEGIN';
}

export interface WriterAttemptLimits {
  readonly statementMs: number;
  /** LOST-SAYS-1: a wait for a lock ends before its statement would, so that
   * the two are told apart. */
  readonly lockMs?: number;
  readonly totalMs: number;
}
const IMPORT_ATTEMPT_LIMITS: WriterAttemptLimits = {
  statementMs: 1000,
  totalMs: 5000,
};

/** The host chooses the outcome before the first statement. Mark the attempt
 * before giving the callback its connection, outside every child savepoint. */
export function withTrustedWriterAttempt<T>(
  pool: Pool,
  context: TrustedRequestContext,
  mode: 'commit' | 'rehearsal',
  attemptId: string,
  run: (client: PoolClient) => Promise<T>,
  limits: WriterAttemptLimits = IMPORT_ATTEMPT_LIMITS,
): Promise<T> {
  assertTrustedRequestContext(context);
  return withoutReadSnapshot(() =>
    runTrustedTransaction(
      pool,
      context,
      async (client) => {
        await client.query(
          "SELECT set_config('lock_timeout',$1,true),set_config('statement_timeout',$2,true)",
          [
            String(limits.lockMs ?? limits.statementMs),
            String(limits.statementMs),
          ],
        );
        await client.query(
          'SELECT platform.begin_record_writer_attempt($1,$2)',
          [attemptId, mode],
        );
        return run(client);
      },
      undefined,
      undefined,
      { writerMode: mode, writerMs: limits.totalMs },
    ),
  );
}

/**
 * DAILY-STEP: work with nobody present tried to commit a write without the audit
 * row of an accepted write. The database guards a run on that row (0245), so a
 * write without one is outside every guard. The class is refused, not a list of
 * places. A refusal's own audit row may stand alone.
 */
export class UnauditedRunWriteError extends Error {
  readonly code = 'RUN_WRITE_UNAUDITED' as const;
  override readonly name = 'UnauditedRunWriteError';
}

const AUDIT_TABLE = 'platform.trust_action_invocations';
/**
 * DOOR-2: a question that an app puts to a person changes no record, and its row
 * is its own evidence: which app, which act, when. Only the functions of 0404 that
 * hold the app's live call write it, and the mark of that call. For an app alone;
 * together with any other table it needs its audit row as before.
 */
const QUESTION_TABLES: ReadonlySet<string> = new Set([
  'platform.connection_calls',
  // STANDING-YES-1: what it says that it would like, which allows nothing, likewise.
  'platform.program_wishes',
  'platform.workflow_proposals',
]);
const NO_TABLES: ReadonlySet<string> = new Set();

/**
 * Rows this session wrote, by table, whoever's rights it wrote them with. The
 * counters may still hold an earlier transaction's rows: compare two reads.
 */
async function rowsWritten(
  client: PoolClient,
): Promise<ReadonlyMap<string, number>> {
  const { rows } = await client.query<{ name: string; written: string }>(
    `SELECT n.nspname||'.'||c.relname AS name, w.written
       FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
      CROSS JOIN LATERAL (SELECT pg_catalog.pg_stat_get_xact_tuples_inserted(c.oid)
        +pg_catalog.pg_stat_get_xact_tuples_updated(c.oid)+pg_catalog.pg_stat_get_xact_tuples_deleted(c.oid) AS written) w
      WHERE c.relkind='r' AND n.nspname !~ '^pg_' AND w.written>0`,
  );
  return new Map(rows.map((row) => [row.name, Number(row.written)]));
}

async function refuseUnauditedRunWrite(
  client: PoolClient,
  before: ReadonlyMap<string, number>,
  ownEvidence: ReadonlySet<string>,
): Promise<void> {
  // The usual answers without reading every table: it wrote nothing at all, or
  // its accepted write is on record (0255 `standing_write_recorded`).
  const { rows } = await client.query<{ settled: boolean; counted: boolean }>(
    `SELECT pg_catalog.pg_current_xact_id_if_assigned() IS NULL
         OR coalesce(current_setting('north_star.standing_recorded', true), '') = 'yes' AS settled,
       current_setting('track_counts')::boolean AS counted`,
  );
  if (rows[0]!.settled) return;
  if (!rows[0]!.counted)
    throw new UnauditedRunWriteError(
      'scheduled work needs track_counts on: its writes cannot be told',
    );
  const written = [...(await rowsWritten(client))]
    .filter(
      ([name, count]) =>
        name !== AUDIT_TABLE && count > (before.get(name) ?? 0),
    )
    .map(([name]) => name);
  if (written.some((name) => !ownEvidence.has(name)))
    throw new UnauditedRunWriteError(
      `scheduled work wrote without an audit row: ${written.sort().join(', ')}`,
    );
}

/**
 * For every transaction that sets the trusted identity and commits by itself:
 * asked right after the identity is set, it returns what to ask before COMMIT.
 * Null for a person's request, which sends no statement for it.
 */
export async function runWriteCheck(
  client: PoolClient,
  context: TrustedRequestContext,
): Promise<(() => Promise<void>) | null> {
  // DOOR-1: a program is held to its audit row as a run is.
  const ownEvidence = ruleByActor(context, {
    person: () => null,
    // Its writes go through the gateways and its row is guarded in 0156.
    aiEmployee: () => null,
    scheduledRun: () => NO_TABLES,
    program: () => QUESTION_TABLES,
  });
  if (!ownEvidence) return null;
  const before = await rowsWritten(client);
  return () => refuseUnauditedRunWrite(client, before, ownEvidence);
}

async function runTrustedTransaction<T>(
  pool: Pool,
  context: TrustedRequestContext,
  run: (client: PoolClient) => Promise<T>,
  remainingMilliseconds = requestDeadline.getStore(),
  onCommitStart?: () => void,
  {
    role = RUNTIME_LOGIN,
    writerMode,
    writerMs = IMPORT_ATTEMPT_LIMITS.totalMs,
    readCommitted,
  }: {
    role?: string;
    writerMode?: 'commit' | 'rehearsal';
    writerMs?: number;
    readCommitted?: boolean;
  } = {},
): Promise<T> {
  const mode = holdsStaffSession(context) ? 'read' : 'write';
  // Before a connection is taken: this wait could never end.
  if (mode === 'write') refuseWaitForItself(context, null);
  const client = await connectionFrom(pool);
  const opened: OpenTransaction = {
    session: mode === 'write' ? staffSessions.get(context) : undefined,
    pool,
    client,
    outer: openTransactions.getStore(),
    open: true,
  };
  let hasPrimaryError = false;
  let primaryError: unknown;
  let result: T | undefined;
  let transactionOpen = false;
  let committing = false;
  let writerTimer: NodeJS.Timeout | undefined;
  let expired = false;

  try {
    // Closing a checked-out writer connection rolls back even if the host
    // stalls between SQL statements. Ordinary requests keep their own pool lifecycle.
    if (writerMode) {
      writerTimer = setTimeout(
        () => {
          expired = true;
          client.release(true);
        },
        Math.min(writerMs, remainingMilliseconds?.() ?? writerMs),
      );
    }
    await client.query(
      writerMode || readCommitted
        ? 'BEGIN ISOLATION LEVEL READ COMMITTED'
        : beginStatement(run),
    );
    transactionOpen = true;
    if (remainingMilliseconds)
      await setTransactionDeadline(client, remainingMilliseconds);
    await assertRuntimeLoginRole(client, loginFor(context, role));
    await setTrustedIdentity(client, context, mode);
    const settleRun = await runWriteCheck(client, context);
    result = await withPartLedger(async (parts) => {
      const value = await openTransactions.run(opened, () => run(client));
      // PARTS-2: whatever writer it was, before it counts.
      if (parts) await settleParts(client, parts);
      return value;
    });
    if (settleRun) await settleRun();
    remainingMilliseconds?.();
    onCommitStart?.();
    committing = true;
    await client.query(writerMode === 'rehearsal' ? 'ROLLBACK' : 'COMMIT');
    transactionOpen = false;
  } catch (error) {
    hasPrimaryError = true;
    primaryError = error;
    if (committing && transactionOpen) noteLostCommit(error);
    if (transactionOpen && !expired) {
      try {
        await client.query('ROLLBACK');
        transactionOpen = false;
      } catch (rollbackError) {
        primaryError = new AggregateError(
          [error, rollbackError],
          'request transaction and rollback both failed',
        );
      }
    }
  }

  opened.open = false;
  clearTimeout(writerTimer);
  if (expired)
    throw Object.assign(new Error('Record writer deadline exceeded'), {
      code: '57014',
    });
  const cleanupError = await releaseConnection(client);
  if (hasPrimaryError) {
    if (cleanupError) {
      throw new AggregateError(
        [primaryError, cleanupError],
        'request transaction and connection cleanup both failed',
      );
    }
    throw primaryError;
  }
  if (cleanupError) throw cleanupError;
  return result as T;
}

/**
 * A read that joins the request's read snapshot when one is held for `pool`;
 * otherwise an ordinary trusted transaction of its own. Only reads use this
 * entry point, and the snapshot is `READ ONLY`, so a write sent through it
 * fails at the database. `snapshot` is the open snapshot's handle (its policy
 * epoch and a memo that lives as long as it), null outside a snapshot; the
 * snapshot sees (null outside a snapshot).
 */
export async function withTrustedRequestRead<T>(
  pool: Pool,
  context: TrustedRequestContext,
  run: (client: PoolClient, snapshot: ReadSnapshotHandle | null) => Promise<T>,
  /**
   * The role the read runs as inside a snapshot (the snapshot assumes it, and
   * verifies the switch once per snapshot); absent, the trusted runtime login
   * role. Outside a snapshot `run` receives `null` and switches itself.
   */
  role: SnapshotRoleSwitch | null = null,
): Promise<T> {
  assertTrustedRequestContext(context);
  const snapshot = currentReadSnapshot(pool);
  if (snapshot) return snapshot.join(context, run, role);
  return withTrustedRequestCheck(pool, context, (client) => run(client, null));
}

/**
 * GENERATE-POOL-1: a read that may lock rows while it looks (so it never
 * joins a page's read-only snapshot) and keeps nothing. Inside
 * `readsOnHeldConnection` it runs on the connection already held; otherwise
 * in a transaction of its own. Either way its locks end with it.
 */
export function withTrustedRequestCheck<T>(
  pool: Pool,
  context: TrustedRequestContext,
  run: (client: PoolClient) => Promise<T>,
): Promise<T> {
  assertTrustedRequestContext(context);
  const lent = lentConnections.getStore();
  return lent?.pool === pool && lent.context === context
    ? readOnLent(lent, run)
    : withTrustedRequestTransaction(pool, context, run);
}

/**
 * GENERATE-POOL-1: the reads `work` makes on `pool` for `context` run on
 * `client`, whose transaction is open and already carries that identity.
 * A read that asked the pool instead would wait for a connection that only
 * another waiting request can give back. Each read is one savepoint, rolled
 * back when it ends: its role, settings and row locks end with it, as they
 * did in a transaction of its own, and nothing it wrote could stay.
 */
export function readsOnHeldConnection<T>(
  pool: Pool,
  context: TrustedRequestContext,
  client: PoolClient,
  work: () => Promise<T>,
): Promise<T> {
  assertTrustedRequestContext(context);
  const lent = { pool, context, client, turn: Promise.resolve(), open: true };
  return withinHeldStaffSession(context, () =>
    lentConnections.run(lent, work),
  ).finally(() => {
    lent.open = false;
    return lent.turn;
  });
}
/** LOST-UNIT-1B: whether such a read has `client` to run on. */
export function readsOnLent(
  pool: Pool,
  context: TrustedRequestContext,
  client: PoolClient,
): boolean {
  const lent = lentConnections.getStore();
  return (
    !!lent?.open &&
    lent.pool === pool &&
    lent.context === context &&
    connectionOf(lent.client) === connectionOf(client)
  );
}
/** CLOSE-LIST-1: whether reads on `pool` for `context` are on such a client. */
export function readsAreLent(
  pool: Pool,
  context: TrustedRequestContext,
): boolean {
  const lent = lentConnections.getStore();
  return !!lent?.open && lent.pool === pool && lent.context === context;
}
/** What a snapshot's handle says, of the open transaction as it is now. It
 * remembers nothing: the next read may see more. */
export async function heldNow(
  client: PoolClient,
  { tenantId, environmentId }: TrustedRequestContext,
): Promise<ReadSnapshotHandle> {
  const { rows } = await client.query<{ live_policy_version: string }>(
    LIVE_POLICY_VERSION_SQL,
    [tenantId, environmentId],
  );
  return Object.freeze({
    policyVersion: rows[0]!.live_policy_version,
    openingRead: () => undefined,
    memo: <T>(_key: string, load: () => Promise<T>) => load(),
    memoAtEpoch: <T>(_key: string, load: () => Promise<T>) => load(),
  });
}
interface LentConnection {
  readonly pool: Pool;
  readonly context: TrustedRequestContext;
  readonly client: PoolClient;
  /** Reads asked for side by side run one after another. */
  turn: Promise<unknown>;
  open: boolean;
}
const lentConnections = new AsyncLocalStorage<LentConnection>();

function readOnLent<T>(
  lent: LentConnection,
  run: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const { client, context } = lent;
  const read = lent.turn.then(async () => {
    if (!lent.open)
      throw new ReadSnapshotIntegrityError(
        'a read outlived the transaction whose connection it was lent',
      );
    // A read inside a read (one savepoint in another) starts as the login role.
    await client.query('SAVEPOINT held_read; SET LOCAL ROLE NONE');
    let failed = false;
    try {
      await verifyHeldStaffSession(client, context);
      return await lentConnections.run(
        { ...lent, turn: Promise.resolve() },
        () => run(client),
      );
    } catch (error) {
      failed = true;
      throw error;
    } finally {
      const undone = client.query(
        'ROLLBACK TO SAVEPOINT held_read; RELEASE SAVEPOINT held_read',
      );
      // The read's own error says what went wrong; a dead connection says so
      // again at the holder's next statement.
      await (failed ? undone.catch(() => undefined) : undone);
    }
  });
  lent.turn = read.catch(() => undefined);
  return read;
}

/**
 * GENERATE-POOL-1: a request that already holds a connection of `pool` with
 * its transaction open waits only this long for another. If everybody who
 * holds one waits for one, nobody gives one back: the wait must end by itself.
 */
export const SECOND_CONNECTION_WAIT_MILLISECONDS = 5_000;
export class NoSpareConnectionError extends Error {
  readonly code = 'NO_SPARE_CONNECTION' as const;
  override readonly name = 'NoSpareConnectionError';
}
async function connectionFrom(pool: Pool): Promise<PoolClient> {
  let held = openTransactions.getStore();
  while (held && !(held.open && held.pool === pool)) held = held.outer;
  if (!held) return pool.connect();
  const asked = pool.connect();
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(resolve, SECOND_CONNECTION_WAIT_MILLISECONDS, null);
  });
  const client = await Promise.race([asked, late]).finally(() =>
    clearTimeout(timer),
  );
  if (client) return client;
  // The pool cannot take the question back: what comes late goes back unused.
  asked.then(
    (unused) => unused.release(),
    () => undefined,
  );
  throw new NoSpareConnectionError(
    'Many people are saving at once. Nothing was changed. Try again.',
  );
}

export function joinOrOpenReadSnapshot<T>(
  pool: Pool,
  work: () => Promise<T>,
): Promise<T> {
  return currentReadSnapshot(pool) ? work() : withReadSnapshot(pool, work);
}

/**
 * BATCH-281: many reads an invocation makes before its door, in one snapshot
 * of their own. It opens after the invocation began, never joins the page's,
 * and ends with the live policy: when that moved, the reads are made again,
 * the second time each in a transaction of its own. Inside a snapshot, an open
 * write or a lent connection `work` runs as it always did.
 */
export async function withManyReads<T>(
  pool: Pool,
  work: () => Promise<T>,
  /** What is left for these reads, where the request itself has no limit. */
  within?: () => number,
): Promise<T> {
  if (
    currentReadSnapshot(pool) ||
    lentConnections.getStore() ||
    openTransactions.getStore()?.open
  )
    return work();
  try {
    return await withReadSnapshot(
      pool,
      () => {
        manyReads.add(currentReadSnapshot(pool)!);
        return work();
      },
      { retry: false, ...(within && { within }) },
    );
  } catch (error) {
    if (!(error instanceof ReadSnapshotPolicyChangedError)) throw error;
    if (!within) return work();
    const outer = requestDeadline.getStore();
    return requestDeadline.run(
      () => Math.min(within(), outer?.() ?? Infinity),
      work,
    );
  }
}
/** The snapshots `withManyReads` opened: of an invocation, never of a page. */
const manyReads = new WeakSet<ReadSnapshot>();

/** `withoutReadSnapshot`, for a read that `withManyReads` may hold with the
 * others: it leaves the snapshot of a page and stays in one of those. */
export function withoutPageSnapshot<T>(work: () => Promise<T>): Promise<T> {
  const snapshot = heldSnapshots.getStore();
  return snapshot && manyReads.has(snapshot)
    ? work()
    : withoutReadSnapshot(work);
}

/**
 * SPEED-1: hold one read-only `REPEATABLE READ` snapshot for the reads `work`
 * makes on `pool`. It opens at the first joined read with one envelope (the
 * login-role check, the identity `set_config`, the snapshot's policy epoch)
 * and ends when `work` calls `finishReads` or returns. Ending it commits, then
 * reads the live policy epoch in a transaction of its own; if the epoch moved
 * since the snapshot was taken, `work`'s result is discarded and `work` runs
 * once more, and a second change refuses the request with
 * `ReadSnapshotPolicyChangedError`.
 */
export async function withReadSnapshot<T>(
  pool: Pool,
  work: (finishReads: () => Promise<void>) => Promise<T>,
  /**
   * `false` for work that is not safe to run twice (a task step's POST):
   * a policy change then refuses the request at once.
   */
  options: {
    readonly retry?: boolean;
    /** Read by the statement that opens each snapshot; `openingRead` answers. */
    readonly opening?: SnapshotOpeningRead;
    /** Compose a bounded read inside the caller’s current transaction, when available. */
    readonly joinExisting?: boolean;
    readonly deadline?: {
      readonly signal: AbortSignal;
      readonly remainingMilliseconds: () => number;
    };
    /** What is left for all of it, set where it opens and where it ends: its
     * reads keep the time it opened with, at no statement of their own. */
    readonly within?: () => number;
  } = {},
): Promise<T> {
  const existing = options.joinExisting && currentReadSnapshot(pool);
  if (existing && existing.acceptsReads) return work(() => existing.finish());
  const attempts = options.retry === false ? 1 : 2;
  for (let attempt = 1; ; attempt += 1) {
    const snapshot = new ReadSnapshot(
      pool,
      options.deadline,
      options.opening,
      options.within,
    );
    try {
      const result = await requestEvidence.run(snapshot, () =>
        heldSnapshots.run(snapshot, () => work(() => snapshot.finish())),
      );
      await snapshot.finish();
      return result;
    } catch (error) {
      await snapshot.abandon();
      snapshot.assertEvidenceRecorded();
      if (error instanceof ReadSnapshotPolicyChangedError && attempt < attempts)
        continue;
      throw error;
    }
  }
}

/**
 * A role a snapshot's reads may assume (SPEED-1 slice 4: the module role).
 * `assume` sets it; `restore` returns to the trusted runtime login role. Each
 * verifies the resulting role facts when `verify` is set, which the snapshot
 * asks for the first time each direction is taken in that snapshot; the
 * login role itself is verified when the snapshot opens.
 */
export interface SnapshotRoleSwitch {
  assume(client: PoolClient, verify: boolean): Promise<void>;
  restore(client: PoolClient, verify: boolean): Promise<void>;
}

/**
 * BATCH-272: a question every page asks, carried by the statement that opens
 * the page's snapshot, so it costs none of its own. `sql` is one scalar JSON
 * expression without parameters: it runs after the identity is set, as the
 * runtime login role, and so sees exactly what the same read would see alone.
 */
export interface SnapshotOpeningRead {
  readonly sql: string;
}

/**
 * What a joined read sees of the open snapshot: the live-policy epoch it was
 * taken at, and a memo that lives exactly as long as it. A memoised read is
 * reused only within this one snapshot of this one request.
 */
export interface ReadSnapshotHandle {
  readonly policyVersion: string;
  /**
   * What the open snapshot read of `read` when it opened, or undefined when it
   * was opened without it. It belongs to this snapshot alone: another person,
   * or a read after a write, opens a new one and asks again.
   */
  openingRead(read: SnapshotOpeningRead): unknown;
  memo<T>(key: string, load: () => Promise<T>): Promise<T>;
  /**
   * BATCH-249D: a read whose answer is fixed by the live-policy epoch (the
   * principal's grants: every policy row change bumps it), reused by this
   * request's later snapshots at the same epoch. Every snapshot of one
   * request is opened at the epoch its first one saw, or the request is
   * refused, so the answer cannot change inside the request. Kept per epoch
   * and per identity (tenant, environment, person).
   */
  memoAtEpoch<T>(key: string, load: () => Promise<T>): Promise<T>;
}

function snapshotHandle(
  policyVersion: string,
  atEpoch: Map<string, Promise<unknown>>,
  identity: TrustedRequestContext,
  opening: {
    readonly read: SnapshotOpeningRead;
    readonly answer: unknown;
  } | null,
): ReadSnapshotHandle {
  const scope = `${policyVersion}\u0000${identity.tenantId}\u0000${identity.environmentId}\u0000${identity.principalId}\u0000`;
  const memo = new Map<string, Promise<unknown>>();
  const remember = <T>(
    store: Map<string, Promise<unknown>>,
    key: string,
    load: () => Promise<T>,
  ): Promise<T> => {
    let value = store.get(key) as Promise<T> | undefined;
    if (!value) {
      value = load();
      store.set(key, value);
    }
    return value;
  };
  return Object.freeze({
    policyVersion,
    openingRead: (read: SnapshotOpeningRead): unknown =>
      opening?.read === read ? opening.answer : undefined,
    memo<T>(key: string, load: () => Promise<T>): Promise<T> {
      return remember(memo, key, load);
    },
    memoAtEpoch<T>(key: string, load: () => Promise<T>): Promise<T> {
      return remember(atEpoch, `${scope}${key}`, load);
    },
  });
}

// A live invocation releases the read snapshot but still owes the request its denial evidence.
const requestEvidence = new AsyncLocalStorage<ReadSnapshot | undefined>();
/** Left by `run(undefined, …)`, never by `exit`: where work that left one opens
 * a snapshot of its own before its first wait, Node gives the one it left back
 * afterwards, and the page waits for itself. */
const heldSnapshots = new AsyncLocalStorage<ReadSnapshot | undefined>();
/** Set while a joined read runs, so a nested read reuses its turn. */
const joinedReads = new AsyncLocalStorage<ReadSnapshot>();

function currentReadSnapshot(pool: Pool): ReadSnapshot | undefined {
  const snapshot = heldSnapshots.getStore();
  return snapshot?.pool === pool ? snapshot : undefined;
}

/** Whether `withTrustedRequestRead` on `pool` would join a page's snapshot here. */
export function readSnapshotAcceptsReads(pool: Pool): boolean {
  return currentReadSnapshot(pool)?.acceptsReads === true;
}

const snapshotOpeningSql = (opening?: SnapshotOpeningRead) => `SELECT COALESCE(
           (SELECT policy_version::text
              FROM platform.current_policy_epochs
             WHERE tenant_id = $1 AND environment_id = $2),
           '0'
         ) AS policy_version, pg_backend_pid() AS backend_pid${opening ? `, (${opening.sql}) AS opening` : ''}`;

const LIVE_POLICY_VERSION_SQL = `SELECT COALESCE(
           (SELECT policy_version::text
              FROM platform.current_policy_epochs
             WHERE tenant_id = $1 AND environment_id = $2),
           '0'
         ) AS live_policy_version`;

class ReadSnapshot {
  #client: PoolClient | null = null;
  #identity: TrustedRequestContext | null = null;
  /** The epoch the request's first snapshot saw; every later one must agree. */
  #policyVersion: string | null = null;
  /** Reads fixed by that epoch, for every snapshot of this request. */
  readonly #atEpoch = new Map<string, Promise<unknown>>();
  #held: ReadSnapshotHandle | null = null;
  /** The role the open snapshot runs as (null: the runtime login role). */
  #role: SnapshotRoleSwitch | null = null;
  /** Role switches already verified in the open snapshot, per direction. */
  #assumed = new Set<SnapshotRoleSwitch>();
  #restored = new Set<SnapshotRoleSwitch>();
  #finished = false;
  #failure: { readonly error: unknown } | null = null;
  #turn: Promise<unknown> = Promise.resolve();
  /** The tenant and environment this page's snapshots belong to. */
  #scope: string | null = null;

  #stopWatching: (() => Promise<void>) | undefined;

  constructor(
    readonly pool: Pool,
    private readonly deadline?: {
      readonly signal: AbortSignal;
      readonly remainingMilliseconds: () => number;
    },
    private readonly opening?: SnapshotOpeningRead,
    private readonly within?: () => number,
  ) {}

  get acceptsReads(): boolean {
    return !this.#finished;
  }

  /**
   * End the open snapshot and run `work` outside it, holding the page's turn
   * so no sibling read reopens one meanwhile: one connection per request.
   */
  async runOutside<T>(work: () => Promise<T>): Promise<T> {
    if (joinedReads.getStore() === this)
      throw new ReadSnapshotIntegrityError(
        'a joined read may not open a transaction of its own',
      );
    return this.#exclusive(async () => {
      await this.#end();
      return heldSnapshots.run(undefined, work);
    });
  }

  #watchAbort(backendPid: number): void {
    const signal = this.deadline?.signal;
    if (!signal) return;
    signal.throwIfAborted();
    let cancelling: Promise<void> | undefined;
    const abort = () => {
      cancelling = this.#cancelRead(backendPid);
    };
    signal.addEventListener('abort', abort, { once: true });
    this.#stopWatching = async () => {
      signal.removeEventListener('abort', abort);
      await cancelling;
    };
  }

  async #cancelRead(backendPid: number): Promise<void> {
    // This connection cannot wait for a slot held by the query it cancels.
    // Hold the snapshot connection until the cancellation attempt has finished.
    const config = this.pool.options;
    const cancel = new Client({
      ...config,
      password: config.password,
      connectionTimeoutMillis: 1_000,
      query_timeout: 1_000,
    });
    try {
      await cancel.connect();
      await cancel.query('SELECT pg_cancel_backend($1)', [backendPid]);
    } catch {
      // PostgreSQL's statement timeout remains in force if cancellation fails.
    } finally {
      await cancel.end().catch(() => undefined);
    }
  }

  async #finishWatching(): Promise<void> {
    const stop = this.#stopWatching;
    this.#stopWatching = undefined;
    await stop?.();
  }

  #assertScope(context: TrustedRequestContext): void {
    const scope = `${context.tenantId}/${context.environmentId}`;
    if (this.#scope === null) this.#scope = scope;
    else if (this.#scope !== scope)
      throw new ReadSnapshotScopeError(
        'a page reads one tenant and environment; another scope is refused',
      );
  }

  async join<T>(
    context: TrustedRequestContext,
    run: (
      client: PoolClient,
      snapshot: ReadSnapshotHandle | null,
    ) => Promise<T>,
    role: SnapshotRoleSwitch | null,
  ): Promise<T> {
    this.#assertScope(context);
    if (joinedReads.getStore() === this) {
      // A read nested inside a joined read: same turn, client and role.
      if (
        !this.#client ||
        !sameIdentity(this.#identity, context) ||
        this.#role !== role
      )
        throw new ReadSnapshotIntegrityError(
          'a nested read must use the open snapshot, its identity and its role',
        );
      return run(this.#roleBound(this.#client, role), this.#held);
    }
    return this.#exclusive(async () => {
      if (this.#finished)
        return runTrustedTransaction(this.pool, context, (client) =>
          run(client, null),
        );
      if (
        this.#client &&
        this.#identity &&
        !sameIdentity(this.#identity, context)
      )
        await this.#end();
      if (!this.#client || !this.#identity) await this.#open(context);
      const client = this.#client!;
      try {
        const left =
          this.deadline || requestDeadline.getStore() ? this.#left() : null;
        if (left) await setTransactionDeadline(client, left);
        return await joinedReads.run(this, () =>
          run(this.#roleBound(client, role), this.#held),
        );
      } catch (error) {
        // A failed read leaves the shared transaction unusable, and may have
        // left the module role assumed: end it; a later read opens anew.
        await this.#discard();
        throw error;
      }
    });
  }

  /** What is left for whatever the snapshot does next, where anybody says. */
  #left(): (() => number) | null {
    const limits = [
      requestDeadline.getStore(),
      this.deadline?.remainingMilliseconds,
      this.within,
    ].filter((one) => one !== undefined);
    return limits.length > 0
      ? () => Math.min(...limits.map((left) => left()))
      : null;
  }

  /** The time that is left holds for the opening of a snapshot and for its end
   * too, as for each read: the end asks for the live session of a signed-in
   * person, which a long save of the same person may be holding. It goes in one
   * message with BEGIN, so that no page makes a statement more for it. */
  async #begin(client: PoolClient, begin: string): Promise<void> {
    const left = this.#left();
    await client.query(
      left
        ? `${begin}; SET LOCAL statement_timeout = ${String(Math.max(1, Math.floor(left())))}`
        : begin,
    );
  }

  /**
   * The snapshot's client as a read sees it: its role is switched only when
   * the read actually sends a statement, so a read answered from the memo
   * costs nothing.
   */
  #roleBound(client: PoolClient, role: SnapshotRoleSwitch | null): PoolClient {
    if (this.#role === role) return client;
    const switchRole = () => this.#switchRole(client, role);
    return new Proxy(client, {
      get(target, property) {
        if (property === 'query')
          return async (...args: Parameters<PoolClient['query']>) => {
            await switchRole();
            return (target.query as (...a: unknown[]) => unknown)(...args);
          };
        const value: unknown = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  }

  /** Assume `role` (null: the runtime login role) on the open snapshot. */
  async #switchRole(
    client: PoolClient,
    role: SnapshotRoleSwitch | null,
  ): Promise<void> {
    if (this.#role === role) return;
    if (this.#role) {
      const verify = !this.#restored.has(this.#role);
      await this.#role.restore(client, verify);
      this.#restored.add(this.#role);
      this.#role = null;
    }
    if (role) {
      const verify = !this.#assumed.has(role);
      await role.assume(client, verify);
      this.#assumed.add(role);
      this.#role = role;
    }
  }

  fail(error: unknown): void {
    this.#failure ??= { error };
  }

  assertEvidenceRecorded(): void {
    if (this.#failure) throw this.#failure.error;
  }

  /** No more reads join; the snapshot ends and the live policy is checked. */
  async finish(): Promise<void> {
    await this.#exclusive(async () => {
      this.assertEvidenceRecorded();
      if (this.#finished) return;
      this.#finished = true;
      if (this.#client) await this.#endWithLivePolicy();
      else await this.#checkLivePolicy();
    });
  }

  /**
   * Commit the open snapshot, then read the live epoch in a transaction of
   * its own on the same connection (its identity set again; the login role
   * was verified when the connection opened the snapshot) before releasing it.
   */
  async #endWithLivePolicy(): Promise<void> {
    const client = this.#client!;
    const identity = this.#identity!;
    this.#client = null;
    this.#held = null;
    this.#role = null;
    let live: string | undefined;
    let failure: unknown;
    let open = true;
    try {
      this.deadline?.signal.throwIfAborted();
      await client.query('COMMIT');
      open = false;
      await this.#begin(
        client,
        staffSessions.has(identity) ? 'BEGIN' : 'BEGIN READ ONLY',
      );
      open = true;
      await setTrustedIdentity(
        client,
        identity,
        // A program's call is only looked at: this transaction may not lock.
        whoActs(identity).kind === 'program' ? 'read' : 'write',
      );
      live =
        (
          await client.query<{ live_policy_version: string }>(
            LIVE_POLICY_VERSION_SQL,
            [identity.tenantId, identity.environmentId],
          )
        ).rows[0]?.live_policy_version ?? '0';
      await client.query('COMMIT');
      open = false;
    } catch (error) {
      failure = error;
      if (open) await client.query('ROLLBACK').catch(() => undefined);
    }
    await this.#finishWatching();
    const cleanupError = await releaseConnection(client, failure);
    if (failure !== undefined) throw failure;
    if (cleanupError) throw cleanupError;
    if (live !== this.#policyVersion)
      throw new ReadSnapshotPolicyChangedError(
        'the live policy changed while the page was read',
      );
  }

  /** On failure: end without the policy check, keeping the original error. */
  async abandon(): Promise<void> {
    this.#finished = true;
    await this.#exclusive(() => this.#discard());
  }

  #exclusive<T>(step: () => Promise<T>): Promise<T> {
    const result = this.#turn.then(step, step);
    this.#turn = result.catch(() => undefined);
    return result;
  }

  async #open(context: TrustedRequestContext): Promise<void> {
    const client = await connectionFrom(this.pool);
    this.#client = client;
    this.#identity = context;
    try {
      await this.#begin(
        client,
        staffSessions.has(context)
          ? 'BEGIN ISOLATION LEVEL REPEATABLE READ'
          : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',
      );
      await assertRuntimeLoginRole(client, loginFor(context, RUNTIME_LOGIN));
      await setTrustedIdentity(client, context, 'read');
      // Session verification publishes a database clock observation. Seal the
      // snapshot read-only before handing this client to any application read.
      if (staffSessions.has(context))
        await client.query('SET TRANSACTION READ ONLY');
      const result = await client.query<{
        policy_version: string;
        backend_pid: number;
        opening?: unknown;
      }>(snapshotOpeningSql(this.opening), [
        context.tenantId,
        context.environmentId,
      ]);
      this.#watchAbort(result.rows[0]!.backend_pid);
      const version = result.rows[0]?.policy_version ?? '0';
      this.#held = snapshotHandle(
        version,
        this.#atEpoch,
        context,
        this.opening
          ? { read: this.opening, answer: result.rows[0]?.opening }
          : null,
      );
      if (this.#policyVersion === null) this.#policyVersion = version;
      else if (this.#policyVersion !== version)
        throw new ReadSnapshotPolicyChangedError(
          'the live policy changed between two read snapshots of one request',
        );
    } catch (error) {
      await this.#discard();
      throw error;
    }
  }

  /** Commit and release the open snapshot, if any; a later read reopens one. */
  async #end(): Promise<void> {
    const client = this.#client;
    if (!client) return;
    this.#client = null;
    this.#held = null;
    this.#role = null;
    this.#assumed = new Set();
    this.#restored = new Set();
    let commitError: unknown;
    try {
      await client.query('COMMIT');
    } catch (error) {
      commitError = error;
    }
    await this.#finishWatching();
    const cleanupError = await releaseConnection(client, commitError);
    if (commitError !== undefined) throw commitError;
    if (cleanupError) throw cleanupError;
  }

  /** Roll back and release the open snapshot, if any. */
  async #discard(): Promise<void> {
    const client = this.#client;
    if (!client) return;
    this.#client = null;
    this.#held = null;
    this.#role = null;
    this.#assumed = new Set();
    this.#restored = new Set();
    await this.#finishWatching();
    let rollbackError: unknown;
    try {
      await client.query('ROLLBACK');
    } catch (error) {
      rollbackError = error;
    }
    await releaseConnection(client, rollbackError);
  }

  /** The epoch read live after the snapshot ends: unchanged, or the page is discarded. */
  async #checkLivePolicy(): Promise<void> {
    const identity = this.#identity;
    if (!identity || this.#policyVersion === null) return;
    const live = await runTrustedTransaction(
      this.pool,
      identity,
      async (client) =>
        (
          await client.query<{ live_policy_version: string }>(
            LIVE_POLICY_VERSION_SQL,
            [identity.tenantId, identity.environmentId],
          )
        ).rows[0]?.live_policy_version ?? '0',
    );
    if (live !== this.#policyVersion)
      throw new ReadSnapshotPolicyChangedError(
        'the live policy changed while the page was read',
      );
  }
}

function sameIdentity(
  left: TrustedRequestContext | null,
  right: TrustedRequestContext,
): boolean {
  return (
    left !== null &&
    left.tenantId === right.tenantId &&
    left.environmentId === right.environmentId &&
    left.principalId === right.principalId &&
    left.requestId === right.requestId
  );
}

/** DOOR-1: a program's calls run on a login of their own, so the database tells
 * the two apart. Neither login serves the other's requests. */
const loginFor = (context: TrustedRequestContext, role: string): string =>
  whoActs(context).kind === 'program' ? PROGRAM_LOGIN : role;

async function assertRuntimeLoginRole(
  client: PoolClient,
  expectedRole: string,
): Promise<void> {
  const role = await client.query<{
    bypass_rls: boolean;
    can_login: boolean;
    create_database: boolean;
    create_role: boolean;
    inherits_privileges: boolean;
    replication: boolean;
    role: string;
    session_role: string;
    superuser: boolean;
  }>(`
      SELECT current_user AS role,
             session_user AS session_role,
             r.rolbypassrls AS bypass_rls,
             r.rolcanlogin AS can_login,
             r.rolcreatedb AS create_database,
             r.rolcreaterole AS create_role,
             r.rolinherit AS inherits_privileges,
             r.rolreplication AS replication,
             r.rolsuper AS superuser
      FROM pg_catalog.pg_roles r
      WHERE r.rolname = current_user
    `);
  const runtimeRole = role.rows[0];
  if (
    runtimeRole?.role !== expectedRole ||
    runtimeRole.session_role !== expectedRole ||
    runtimeRole.bypass_rls ||
    !runtimeRole.can_login ||
    runtimeRole.create_database ||
    runtimeRole.create_role ||
    runtimeRole.inherits_privileges ||
    runtimeRole.replication ||
    runtimeRole.superuser
  ) {
    throw new UnsafeDatabaseRoleError(
      'trusted request transactions require the unprivileged north_star_runtime login role',
    );
  }
}

export interface StaffRequestSession {
  readonly tenantId: string;
  readonly environmentId: string;
  readonly digest: Buffer;
  readonly foreground: boolean;
}
const staffSessions = new WeakMap<TrustedRequestContext, StaffRequestSession>();

/** Report the kind of issued context without releasing its session binding. */
export function isStaffRequest(context: TrustedRequestContext): boolean {
  return staffSessions.has(context);
}

/**
 * TASKS-SURVIVE-1: the staff session handle, passed only as a parameter to a
 * SECURITY DEFINER function that verifies it (`staff_session_principal`)
 * before it returns a person's own Task journal. Null outside a staff session.
 */
export function staffSessionHandleParameter(
  context: TrustedRequestContext,
): Buffer | null {
  assertTrustedRequestContext(context);
  return staffSessions.get(context)?.digest ?? null;
}
/**
 * BATCH-249D: one statement on `pool`, outside this request's read snapshot
 * and outside any transaction of its own, calling a SECURITY DEFINER function
 * that takes the trusted identity as its first five parameters (tenant,
 * environment, person, the staff session handle or null, foreground) and
 * verifies and sets it itself, as the envelope would (the login role, the
 * staff session). An AI employee's context is refused: its envelope names
 * its issuance, which such a call cannot carry. So is a run's (SCHED-3A):
 * its envelope names its authority, its work and its lease.
 */
export async function callTrustedDefiner<R extends QueryResultRow>(
  pool: Pool,
  context: TrustedRequestContext,
  sql: string,
  parameters: readonly unknown[],
): Promise<R | undefined> {
  assertTrustedRequestContext(context);
  const refused = ruleByActor(context, {
    person: () => null,
    aiEmployee: () => 'AI employee issuance',
    scheduledRun: () => 'standing authority',
    // DOOR-1: it would take the program's name without asking its call.
    program: () => 'call of a program',
  });
  if (refused)
    throw new UnsafeDatabaseRoleError(
      `a trusted definer call carries no ${refused}`,
    );
  const session = staffSessions.get(context);
  refuseWaitForItself(context, null);
  return withoutReadSnapshot(
    async () =>
      (
        await pool.query<R>(sql, [
          context.tenantId,
          context.environmentId,
          context.principalId,
          session?.digest ?? null,
          session?.foreground ?? false,
          ...parameters,
        ])
      ).rows[0],
  );
}
/** Keep the original verified staff credential private when the host assigns
 * a separate audit request to a row of the same signed-in person's job. */
export function bindWriterChildSession(
  parent: TrustedRequestContext,
  child: TrustedRequestContext,
) {
  assertTrustedRequestContext(parent);
  assertTrustedRequestContext(child);
  if (
    parent.tenantId !== child.tenantId ||
    parent.environmentId !== child.environmentId ||
    parent.principalId !== child.principalId
  )
    throw new AuthenticationRequiredError('staff request identity differs');
  const session = staffSessions.get(parent);
  if (session) staffSessions.set(child, session);
}

async function lookupStaffPrincipal(
  client: Pool | PoolClient,
  session: StaffRequestSession,
) {
  const row = await client.query<{ principal: string | null }>(
    'SELECT platform.staff_session_principal($1,$2,$3,false,false) AS principal',
    [session.tenantId, session.environmentId, session.digest],
  );
  if (!row.rows[0]?.principal)
    throw new AuthenticationRequiredError('staff session required');
  return row.rows[0].principal;
}

/** The binding is private to the issued context and never enters a view, audit or model input. */
export function staffRequestEntry(
  pool: Pool,
  fromRequest: (
    req: Parameters<AuthenticatedRequestEntryAdapter['enter']>[0],
  ) => StaffRequestSession | null,
): AuthenticatedRequestEntryAdapter {
  return new (class extends AuthenticatedRequestEntryAdapter {
    constructor() {
      super(async () => null);
    }
    override async enter(
      request: Parameters<AuthenticatedRequestEntryAdapter['enter']>[0],
    ) {
      const session = fromRequest(request);
      const adapter = new AuthenticatedRequestEntryAdapter(async () => {
        if (!session) return null;
        const snapshot = currentReadSnapshot(pool);
        const principalId = snapshot
          ? await snapshot.runOutside(() => lookupStaffPrincipal(pool, session))
          : await lookupStaffPrincipal(pool, session);
        return {
          tenantId: session.tenantId,
          environmentId: session.environmentId,
          principalId,
        };
      });
      const context = await adapter.enter(request);
      staffSessions.set(context, session!);
      return context;
    }
  })();
}

/**
 * Check before looking up an identical proposal. A retry skips the INSERT
 * guard in staff_propose_customization, but must require the same live grant.
 * Keep the policy lock until the lookup transaction ends.
 */
export async function assertStaffCustomizationAuthor(
  client: PoolClient,
  context: TrustedRequestContext,
): Promise<string | undefined> {
  if (!staffSessions.has(context)) return;
  const epoch = await client.query<{ version: string }>(
    'SELECT platform.lock_current_policy_epoch($1,$2) AS version',
    [context.tenantId, context.environmentId],
  );
  const roles = await client.query(
    'SELECT 1 FROM platform.customization_permission_roles() LIMIT 1',
  );
  if (roles.rows.length !== 1)
    throw new Error('customization author grant required');
  return epoch.rows[0]!.version;
}

/**
 * Pass the private session binding directly to the database authoring boundary.
 * A null result identifies a context issued outside staff request entry.
 */
export async function recordStaffCustomizationProposal(
  client: PoolClient,
  context: TrustedRequestContext,
  proposal: Readonly<Record<string, unknown>>,
): Promise<MintedUuid | null> {
  const session = staffSessions.get(context);
  if (!session) return null;
  const { rows } = await client.query<{ patch_id: MintedUuid }>(
    'SELECT platform.staff_propose_customization($1,$2,$3,$4) AS patch_id',
    [context.tenantId, context.environmentId, session.digest, proposal],
  );
  return rows[0]!.patch_id;
}

/**
 * STAFF-DRAFTS-1: call one of the session-bound review functions with the
 * private session binding. The database derives the person from it; null
 * identifies a context issued outside staff request entry.
 */
export async function callStaffReviewFunction<R extends QueryResultRow>(
  client: PoolClient,
  context: TrustedRequestContext,
  call:
    | 'staff_request_customize_review'
    | 'staff_review_open_kinds'
    | 'staff_review_request_status'
    | 'staff_withdraw_review_request'
    | 'staff_request_step_back'
    | 'staff_step_back_state'
    | 'staff_send_upgrade_answers'
    | 'staff_upgrade_answers_state'
    | 'staff_role_holder_losses'
    | 'staff_role_waiting',
  args: readonly unknown[],
): Promise<R[] | null> {
  const session = staffSessions.get(context);
  if (!session) return null;
  const placeholders = args.map((_, index) => '$' + (index + 4)).join(',');
  const { rows } = await client.query<R>(
    `SELECT * FROM platform.${call}($1,$2,$3${placeholders ? ',' + placeholders : ''})`,
    [context.tenantId, context.environmentId, session.digest, ...args],
  );
  return rows;
}

/**
 * SIGNIN-KEY-1: count one call to the AI provider before it is made (0279).
 * Null identifies a context issued outside staff request entry.
 */
export async function staffAssistantReservation(
  client: PoolClient,
  context: TrustedRequestContext,
  call: {
    readonly purpose: string;
    readonly modelId: string;
    readonly mostMicros: number;
  },
) {
  const session = staffSessions.get(context);
  if (!session) return null;
  const { rows } = await client.query<{
    outcome: 'reserved' | 'chatClosed' | 'noLimit' | 'limitReached';
    call_id: string | null;
    limit_micros: string | null;
  }>('SELECT * FROM platform.assistant_spending_reserve($1,$2,$3,$4,$5,$6)', [
    context.tenantId,
    context.environmentId,
    session.digest,
    call.purpose,
    call.modelId,
    Math.ceil(call.mostMicros),
  ]);
  return rows[0] ?? null;
}

/** SIGNIN-KEY-1: whether this sign-in is offered the chat (0279). */
export async function staffChatStanding(
  client: PoolClient,
  context: TrustedRequestContext,
): Promise<'open' | 'closed' | 'notHeld'> {
  const session = staffSessions.get(context);
  if (!session) return 'notHeld';
  const { rows } = await client.query<{
    standing: 'open' | 'closed' | 'notHeld';
  }>('SELECT platform.assistant_chat_standing($1,$2,$3) AS standing', [
    context.tenantId,
    context.environmentId,
    session.digest,
  ]);
  return rows[0]?.standing ?? 'notHeld';
}

/**
 * TASKS-SURVIVE-2: write a rendered confirmation grant row (0213). `issuer`
 * must be the approval issuer pool: only that login may execute the issue
 * function. The staff session digest stays private to this module; the
 * database writes the row only while that session is live for the person.
 */
export async function issueConfirmationGrantRow(
  issuer: Pool,
  context: TrustedRequestContext,
  tokenDigest: Buffer,
  claims: {
    readonly releaseId: string;
    readonly releaseContentHash: string;
    readonly releaseFence: number;
    readonly operationId: string;
    readonly targetRecordId: string;
    readonly expectedRevision: number | null;
    readonly inputDigest: string;
    readonly reviewedInput?: Readonly<Record<string, unknown>>;
    readonly grantId: string | null;
  },
): Promise<void> {
  await issuer.query(
    'SELECT platform.confirmation_grant_issue($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',
    [
      tokenDigest,
      context.tenantId,
      context.environmentId,
      context.principalId,
      staffSessions.get(context)?.digest ?? null,
      claims.releaseId,
      claims.releaseContentHash,
      claims.releaseFence,
      claims.operationId,
      claims.targetRecordId,
      claims.expectedRevision,
      claims.inputDigest,
      claims.reviewedInput === undefined
        ? null
        : JSON.stringify(claims.reviewedInput),
      claims.grantId,
    ],
  );
}

/** TASKS-SURVIVE-2: read a confirmation grant row on the runtime login. */
export async function readConfirmationGrantRow(
  runtime: Pool,
  context: TrustedRequestContext,
  tokenDigest: Buffer,
) {
  const { rows } = await runtime.query<{
    release_id: string;
    release_content_hash: string;
    fence: string;
    operation_id: string;
    target_record_id: string;
    expected_revision: string | null;
    input_digest: string;
    reviewed_input: Record<string, unknown> | null;
    single_use_id: string | null;
  }>('SELECT * FROM platform.confirmation_grant_read($1,$2,$3,$4,$5)', [
    tokenDigest,
    context.tenantId,
    context.environmentId,
    context.principalId,
    staffSessions.get(context)?.digest ?? null,
  ]);
  return rows[0];
}

/**
 * RENTAL-FORMS-1: reads a write makes on a second connection while its own
 * transaction is open. For a signed-in person that open transaction holds
 * their session row FOR UPDATE and their account FOR SHARE, so a second
 * write-mode check would wait for the first for ever. Inside `work` the same
 * session is verified by the same function without taking the locks again:
 * the session cannot be revoked, nor the account disabled, before the
 * holding transaction ends. Call it only from inside that transaction.
 */
const heldStaffSession = new AsyncLocalStorage<StaffRequestSession>();
export function withinHeldStaffSession<T>(
  context: TrustedRequestContext,
  work: () => Promise<T>,
): Promise<T> {
  const session = staffSessions.get(context);
  return session ? heldStaffSession.run(session, work) : work();
}
const holdsStaffSession = (context: TrustedRequestContext) => {
  const held = heldStaffSession.getStore();
  return held !== undefined && held === staffSessions.get(context);
};

/**
 * HELD-SESSION-2, GENERATE-POOL-1: the transactions open around this call,
 * innermost first. Each holds its connection until it ends, and a signed-in
 * person's write (`session`) holds their session row too.
 */
interface OpenTransaction {
  readonly session: StaffRequestSession | undefined;
  readonly pool: Pool;
  readonly client: PoolClient;
  readonly outer: OpenTransaction | undefined;
  open: boolean;
}
const openTransactions = new AsyncLocalStorage<OpenTransaction>();

/**
 * A second transaction of the same staff session, asked for from inside the
 * one that holds its row, would wait for a lock only its own caller can
 * release. PostgreSQL sees no deadlock: the holder is merely idle.
 */
export class StaffSessionHeldError extends Error {
  readonly code = 'STAFF_SESSION_HELD' as const;
  override readonly name = 'StaffSessionHeldError';
}
/** The session's own refusals, and the pool's: they keep their name, never a
 * provider's. */
export function isStaffSessionRefusal(error: unknown): boolean {
  return (
    error instanceof NoSpareConnectionError ||
    error instanceof StaffSessionHeldError ||
    error instanceof AuthenticationRequiredError
  );
}
/** GREEN-TAG-1: a connection a host lends to a kernel, wrapped, is still the
 * connection that holds the session. */
const wrapped = new WeakMap<PoolClient, PoolClient>();
export function wrapsConnection(
  wrapper: PoolClient,
  client: PoolClient,
): PoolClient {
  wrapped.set(wrapper, client);
  return wrapper;
}
/** The connection itself, where `client` is a lent one. */
export const connectionOf = (client: PoolClient): PoolClient =>
  wrapped.get(client) ?? client;

function refuseWaitForItself(
  context: TrustedRequestContext,
  /** The connection that asks; the one already holding the row may ask again. */
  asking: PoolClient | null,
): void {
  const client = asking && connectionOf(asking);
  const session = staffSessions.get(context);
  if (!session) return;
  for (let held = openTransactions.getStore(); held; held = held.outer)
    if (
      held.session &&
      held.open &&
      held.client !== client &&
      held.session.tenantId === session.tenantId &&
      held.session.environmentId === session.environmentId &&
      held.session.digest.equals(session.digest)
    )
      throw new StaffSessionHeldError(
        'This could not be saved because one of its checks would have waited for the save itself. Nothing was changed.',
      );
}

/**
 * HELD-SESSION-2: verify a signed-in person's session again on the connection
 * that already holds it, before that connection decides something more for
 * them. The row's lock keeps the session from being revoked and the account
 * from being disabled meanwhile, but a deadline passes by itself.
 */
export async function verifyHeldStaffSession(
  client: PoolClient,
  context: TrustedRequestContext,
): Promise<void> {
  if (staffSessions.has(context))
    await setTrustedIdentity(client, context, 'read');
}

/**
 * Says for this transaction whose it is. It also turns the compiling of
 * queries (`jit`) off: what a page or a press asks is many short steps over few
 * rows, and compiling them first took up to eight seconds where the answer took
 * forty milliseconds. Whether it did hung on an estimate, so the same press
 * went through one time and ran out of its time the next.
 */
export async function setTrustedIdentity(
  client: PoolClient,
  context: TrustedRequestContext,
  mode: 'read' | 'write' = 'write',
): Promise<void> {
  const session = staffSessions.get(context);
  if (session) {
    if (mode === 'write') refuseWaitForItself(context, client);
    const result = await client.query(
      `SELECT set_config('north_star.tenant_id',$1,true),
      set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',verified::text,true),
      set_config('north_star.request_id',$4,true),set_config('jit','off',true)
      FROM platform.staff_session_principal($1::text::uuid,$2::text::uuid,$5,$6,$7) AS verified
      WHERE verified=$3::uuid`,
      [
        context.tenantId,
        context.environmentId,
        context.principalId,
        context.requestId,
        session.digest,
        mode === 'write',
        session.foreground,
      ],
    );
    if (!result.rowCount)
      throw new AuthenticationRequiredError('staff session expired');
    if (mode === 'write') await nameProof(client);
    return;
  }
  // ADR-0015 keeps legal entity as explicit business scope. Only tenancy,
  // environment, and request identity are ambient database context axes.
  // AI-EMPLOYEE-S1: an AI employee's transaction also names its issuance, so
  // SQL can record the asking person where a person of record is owed (0156).
  // SCHED-3A: work with nobody present names its authority, its work and its
  // lease, which SQL reads again on every decision and every write (0245).
  const who = whoActs(context);
  const agent = who.kind === 'aiEmployee' ? who.claim : null;
  const standing = who.kind === 'scheduledRun' ? who.claim : null;
  if (who.kind === 'program')
    return setProgramIdentity(client, context, who.claim, mode);
  await client.query(
    `SELECT set_config('north_star.tenant_id', $1, true),
              set_config('north_star.environment_id', $2, true),
              set_config('north_star.principal_id', $3, true),
              set_config('north_star.request_id', $4, true),
              set_config('north_star.ai_issuance_id', $5, true),
              set_config('north_star.standing_authority_id', $6, true),
              set_config('north_star.standing_work', $7, true),
              set_config('north_star.standing_lease', $8, true),
              set_config('jit', 'off', true)`,
    [
      context.tenantId,
      context.environmentId,
      context.principalId,
      context.requestId,
      agent?.issuanceId ?? '',
      standing?.authorityId ?? '',
      standing?.work ?? '',
      standing?.leaseToken ?? '',
    ],
  );
  if (mode === 'write') await nameProof(client);
}

/**
 * DOOR-1: a program's transaction shows the handle of its call, and the
 * database says whose it is: the call open and in time, for this very request,
 * the program on, its key live. A write also locks the connection, so that
 * switching it off and a write happen one after the other. Only the login of
 * the answering process may ask.
 */
async function setProgramIdentity(
  client: PoolClient,
  context: TrustedRequestContext,
  call: ProgramCallClaim,
  mode: 'read' | 'write',
): Promise<void> {
  const { rowCount } = await client.query(
    `SELECT set_config('north_star.tenant_id',$1,true),
      set_config('north_star.environment_id',$2,true),
      set_config('north_star.principal_id',verified::text,true),
      set_config('north_star.request_id',$4,true),
      set_config('north_star.program_call',$5,true),
      set_config('north_star.program_request',$6,true),
      set_config('jit','off',true)
      FROM platform.connection_call_principal($1::text::uuid,$2::text::uuid,$5,$6,$7) AS verified
      WHERE verified=$3::uuid`,
    [
      context.tenantId,
      context.environmentId,
      context.principalId,
      context.requestId,
      call.handle,
      call.requestDigest,
      mode === 'write',
    ],
  );
  if (!rowCount) throw new AuthenticationRequiredError('program call ended');
  readsAsProgram(client);
}

/**
 * Reset the session and return the connection to the pool. A failed reset, or
 * a transaction end that failed (`failure`), destroys the connection instead.
 */
async function releaseConnection(
  client: PoolClient,
  failure?: unknown,
): Promise<unknown> {
  let cleanupError: unknown;
  try {
    // PUBLISH-SPEED-1: one simple query, run in order; a failure in either
    // statement fails the call and destroys the connection, as before.
    await client.query('RESET ROLE; RESET ALL');
  } catch (error) {
    cleanupError = error;
  } finally {
    const destroy = cleanupError ?? failure;
    client.release(destroy === undefined ? undefined : asError(destroy));
  }
  return cleanupError;
}

function asError(value: unknown): Error {
  return value instanceof Error ? value : new Error(String(value));
}
