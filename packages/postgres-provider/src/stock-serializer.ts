import { createHash } from 'node:crypto';

import type { PoolClient } from 'pg';

/**
 * 0x4e535354 is the ASCII tag "NSST" (North Star stock).
 *
 * PostgreSQL keeps the two-integer advisory-lock family in a key space that is
 * disjoint from the one-bigint family used by migration locks. The existing
 * materializer generation lock is also two-integer: its first key is
 * hashtext('north-star:module-storage-generation:v1'), observed and pinned by
 * provider controls as -1322922032. NSST is 1314083668, so the namespaces are
 * distinct. Within the two-integer family NSST is reserved exclusively for
 * stock identities.
 */
export const STOCK_IDENTITY_LOCK_NAMESPACE = 0x4e535354;

const lockDerivationVersion = 'northstar.stock-identity-lock/v1';
const canonicalUuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const transactionContractSavepoint =
  'north_star_stock_identity_serializer_contract';

/**
 * The ratified v1 stock tuple qualified by its database tenancy scope.
 * Tenant and environment do not add stock dimensions; they prevent unrelated
 * scopes whose UUID values happen to match from contending on one global
 * PostgreSQL advisory lock.
 */
export interface ScopedStockIdentityV1 {
  readonly environmentId: string;
  readonly itemId: string;
  readonly legalEntityId: string;
  readonly locationId: string;
  readonly tenantId: string;
}

export interface StockIdentityLockTargetV1 {
  readonly identity: ScopedStockIdentityV1;
  readonly identityKey: number;
}

/**
 * Establishes the one allowed acquisition order for multi-identity postings:
 * ascending signed PostgreSQL identity key, then ascending canonical lowercase
 * UUID tuple as a collision tie-breaker. Ordering the physical keys first keeps
 * the order total even if distinct identities derive the same int4 key. Exact
 * identity duplicates are removed.
 */
export function planStockIdentityLocks(
  identities: readonly ScopedStockIdentityV1[],
): readonly StockIdentityLockTargetV1[] {
  const byCanonicalTuple = new Map<string, ScopedStockIdentityV1>();
  for (const identity of identities) {
    const canonical = validateAndCopyIdentity(identity);
    byCanonicalTuple.set(canonicalTuple(canonical), canonical);
  }

  return Object.freeze(
    [...byCanonicalTuple.entries()]
      .map(([canonical, identity]) => ({
        canonical,
        identity,
        identityKey: deriveIdentityKey(identity),
      }))
      .sort((left, right) =>
        left.identityKey === right.identityKey
          ? compareCodeUnits(left.canonical, right.canonical)
          : compareIntegers(left.identityKey, right.identityKey),
      )
      .map(({ identity, identityKey }) =>
        Object.freeze({
          identity,
          identityKey,
        }),
      ),
  );
}

/**
 * Acquires every affected stock identity inside the caller's open posting
 * transaction. The function never starts, commits, retries, or probes a lock.
 * Blocking is the concurrency contract.
 *
 * The caller MUST invoke this after trusted identity setup and before any
 * caller savepoint. PostgreSQL releases transaction-level locks acquired after
 * a savepoint when the caller rolls back to that savepoint, even though the
 * outer transaction remains open. Savepoints established after this function
 * returns are safe: the locks predate them. G3-P3 owns this top-level placement.
 *
 * A SAVEPOINT is deliberately used as a transaction-contract assertion.
 * PostgreSQL rejects it in autocommit mode, preventing a transaction-scoped
 * lock from becoming a statement-scoped silent no-op. It is not a business
 * preflight and reads no posting state.
 */
export async function acquireStockIdentityLocks(
  topLevelTransaction: PoolClient,
  identities: readonly ScopedStockIdentityV1[],
): Promise<readonly StockIdentityLockTargetV1[]> {
  const targets = planStockIdentityLocks(identities);
  if (targets.length === 0) {
    throw new TypeError('at least one stock identity is required');
  }
  // ATOMIC-TASK (note §4.3 item 2): on a connection a Task holds, every stock
  // lock was taken by the coordinator before any savepoint or row lock. A
  // posting there asserts its identities held and NEVER takes a late lock.
  const held = heldTaskStockKeys.get(topLevelTransaction);
  if (held) {
    await assertStockIdentityLocksHeld(topLevelTransaction, targets, held);
    return targets;
  }

  await topLevelTransaction.query(`SAVEPOINT ${transactionContractSavepoint}`);
  await topLevelTransaction.query(
    `RELEASE SAVEPOINT ${transactionContractSavepoint}`,
  );
  for (const target of targets) {
    await topLevelTransaction.query(
      'SELECT pg_advisory_xact_lock($1::integer, $2::integer)',
      [STOCK_IDENTITY_LOCK_NAMESPACE, target.identityKey],
    );
  }
  return targets;
}

/** Raised when a posting on a Task's connection names an identity the Task
 * did not lock before its first row lock. Never answered with a late lock. */
export class TaskStockNotPlannedError extends Error {
  readonly code = 'TASK_STOCK_NOT_PLANNED' as const;
  override readonly name = 'TaskStockNotPlannedError';
  constructor() {
    super('The record changed; check and confirm again.');
  }
}

/** Connections a Task holds, with the identity keys it locked up front. Only
 * `atomic-task.ts` registers (`registerTaskStockLocks`); a WeakMap, so a
 * released connection is never mistaken for a held one after the Task. */
const heldTaskStockKeys = new WeakMap<PoolClient, ReadonlySet<number>>();

/** ATOMIC-TASK coordinator only: take every planned identity (ascending,
 * before any savepoint or row lock) and mark the connection as a Task's, so
 * any later acquisition on it asserts instead of locking. An empty plan takes
 * no lock (a Task with nothing to take). */
export async function acquireTaskStockLocks(
  topLevelTransaction: PoolClient,
  identities: readonly ScopedStockIdentityV1[],
): Promise<readonly StockIdentityLockTargetV1[]> {
  if (heldTaskStockKeys.has(topLevelTransaction))
    throw new Error('A Task already holds this connection');
  const targets = planStockIdentityLocks(identities);
  if (targets.length > 0) {
    await topLevelTransaction.query(
      `SAVEPOINT ${transactionContractSavepoint}`,
    );
    await topLevelTransaction.query(
      `RELEASE SAVEPOINT ${transactionContractSavepoint}`,
    );
    for (const target of targets)
      await topLevelTransaction.query(
        'SELECT pg_advisory_xact_lock($1::integer, $2::integer)',
        [STOCK_IDENTITY_LOCK_NAMESPACE, target.identityKey],
      );
  }
  heldTaskStockKeys.set(
    topLevelTransaction,
    new Set(targets.map((target) => target.identityKey)),
  );
  return targets;
}

/** The coordinator's `finally`: the connection is no longer a Task's. */
export function releaseTaskStockLocks(topLevelTransaction: PoolClient): void {
  heldTaskStockKeys.delete(topLevelTransaction);
}

/**
 * The gate observes the fact it asserts: each key must be in the Task's
 * planned set AND granted to this backend now. `pg_locks` shows a two-key
 * advisory lock with `classid` = first key, `objid` = second key, both as
 * unsigned oid, and `objsubid` = 2 (note §4.3 item 2).
 */
export async function assertStockIdentityLocksHeld(
  client: PoolClient,
  targets: readonly StockIdentityLockTargetV1[],
  held: ReadonlySet<number>,
): Promise<void> {
  if (targets.some((target) => !held.has(target.identityKey)))
    throw new TaskStockNotPlannedError();
  const keys = targets.map((target) => target.identityKey);
  const granted = await client.query<{ n: string }>(
    `SELECT count(DISTINCT l.objid)::text AS n
       FROM pg_catalog.pg_locks l
      WHERE l.locktype = 'advisory'
        AND l.database = (SELECT oid FROM pg_catalog.pg_database WHERE datname = current_database())
        AND l.classid = $1::bigint::oid
        AND l.objid = ANY (SELECT ((k::bigint + 4294967296) % 4294967296)::oid FROM unnest($2::integer[]) AS k)
        AND l.objsubid = 2
        AND l.pid = pg_backend_pid()
        AND l.granted`,
    [STOCK_IDENTITY_LOCK_NAMESPACE, keys],
  );
  if (Number(granted.rows[0]?.n ?? 0) !== new Set(keys).size)
    throw new TaskStockNotPlannedError();
}

function validateAndCopyIdentity(
  identity: ScopedStockIdentityV1,
): ScopedStockIdentityV1 {
  const copy = Object.freeze({
    environmentId: canonicalUuid(identity.environmentId, 'environmentId'),
    itemId: canonicalUuid(identity.itemId, 'itemId'),
    legalEntityId: canonicalUuid(identity.legalEntityId, 'legalEntityId'),
    locationId: canonicalUuid(identity.locationId, 'locationId'),
    tenantId: canonicalUuid(identity.tenantId, 'tenantId'),
  });
  return copy;
}

function canonicalUuid(value: string, field: string): string {
  if (!canonicalUuidPattern.test(value)) {
    throw new TypeError(`${field} must be a canonical lowercase UUID`);
  }
  return value;
}

function canonicalTuple(identity: ScopedStockIdentityV1): string {
  return [
    identity.tenantId,
    identity.environmentId,
    identity.legalEntityId,
    identity.itemId,
    identity.locationId,
  ].join('\0');
}

function deriveIdentityKey(identity: ScopedStockIdentityV1): number {
  const digest = createHash('sha256')
    .update(lockDerivationVersion)
    .update('\0')
    .update(canonicalTuple(identity))
    .digest();
  // PostgreSQL's second key is int4. A collision conservatively serializes two
  // unrelated identities; it cannot let equal identities bypass each other.
  return digest.readInt32BE(0);
}

function compareCodeUnits(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function compareIntegers(left: number, right: number): number {
  return left < right ? -1 : 1;
}
