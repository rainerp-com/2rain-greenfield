/**
 * PUBLISH-SPEED-3-CLEANUP (design PUBLISH-SPEED-2 §A1): the order in which
 * release verification archives its probe records, and the bounded workers
 * that archive them.
 *
 * Order comes from the compiled storage relations, never from timing. Every
 * relation is an edge from its source entity to its target entity: a source
 * record (the child, which names its parent) is archived before any target
 * record (the parent). Strongly connected entities (a self-reference, a cycle,
 * or a set coupled by an archive guard that reads across no declared
 * relation) are one group. A group is ready when every group with an edge
 * into it has finished. Inside a group, records are archived one at a time,
 * newest first: the rule the serial cleanup always used. Ready groups run on
 * at most `workers` workers.
 *
 * The cleanup itself retries nothing. One retry happens below it: an archive
 * runs in `withIdempotentTransaction` (request-context.ts), which reruns the
 * whole transaction once, with the same idempotency key, when PostgreSQL
 * picks it as a deadlock victim (40P01); a second deadlock fails the archive.
 * Each such retry during a cleanup is written to the log (`console.warn`,
 * code VERIFICATION_CLEANUP_DEADLOCK_RETRY) and counted in the cleanup report.
 * On the first failure no further record is handed out, the archives already
 * in flight settle, and then the first error is thrown.
 *
 * Every statement the cleanup runs, per record, and why its order is safe
 * (review of 6661a99e4, H2; file:line at the time of writing):
 *
 * | statement | reads/locks beyond the record | ordered by |
 * |---|---|---|
 * | readability get (`#archiveProbeRecord`) | none (plain get by id) | nothing needed |
 * | fixture-clear update (quantity-mutation.ts `resolve`, :173-226) | base unit row by code, FOR SHARE; conversion and owner rows; a 2nd pool connection (`#quantityGrant` -> current-policy.ts:228) | `quantityEntryCouplings`: subject, unit, conversion and owner of EVERY quantity entry are one group (newest first = serial); `cleanupWorkers` keeps a connection for it |
 * | archive: live dependents, parent guards, progress floor, nothing-waiting, bookings, selection overlap, funded receipt | declared relations (packet record of 6661a99e4) | relation edges |
 * | archive: open-invoice lock (docgen-invoiced-guard.ts) | invoice line in platform.open_item_supplied_lines | `archiveGuardCouplings` |
 * | archive: `lockTotalledParents` (module-runtime-interpreter.ts) | header rows FOR NO KEY UPDATE, in each line entity's relation order | `totalledCouplings`: lines sharing a header with a line that locks two headers are one group |
 * | archive: `refreshStoredTotals` (batch 246) | updates the header row | relation edge line -> header (header archived later) |
 * | archive: `applyLineStockHold` (line-stock-hold.ts:766) | live reservation rows by `reservation_held_for_record` (a plain column) | `stockHoldCouplings`: host, line and reservation entities are one group |
 * | archive: `lock_record_allocations` (0088) | allocation rows, one key order, wait only | relation edges (allocation names its record) |
 * | archive: company of the record (system-input company column, not a relation) | the probe company row | `companyEdges`: every company-owned entity -> the legal-entity master |
 * | archive: posting rules | skipped while verifying | nothing needed |
 *
 * A dependency the declared facts cannot prove (a fixture on an entity no
 * quantity entry names, a stock hold whose reservation entity cannot be
 * resolved, unreadable totalled relations) makes that release use
 * `serialCleanupPlan`: the order before this packet.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

/** Most workers the cleanup runs on: the runtime pool's maximum (4) less one. */
export const VERIFICATION_CLEANUP_WORKERS = 3;

/**
 * How long a cleanup waits while the pool has waiters and hands out no
 * connection before it fails with VERIFICATION_CLEANUP_CONNECTION_WAIT. There
 * was no bound before (a wait could hang for ever), so this lowers none.
 */
export const VERIFICATION_CLEANUP_CONNECTION_WAIT_MS = 10_000;

/**
 * Lowers the cleanup to one worker over one group: exactly the serial
 * cleanup (every record, newest first). It can only lower the width; the
 * comparison test and the measurement use it.
 */
export const serialVerificationCleanup = new AsyncLocalStorage<true>();

export interface CleanupRelation {
  readonly sourceEntityId: string;
  readonly targetEntityId: string;
}

export interface CleanupPlan {
  /** Entity ids of each group, sorted. */
  readonly groups: readonly (readonly string[])[];
  readonly groupOf: ReadonlyMap<string, number>;
  /** Groups that may start only after this group has finished. */
  readonly successors: readonly (readonly number[])[];
  /** Number of distinct groups that must finish before this one starts. */
  readonly predecessors: readonly number[];
}

/**
 * The group graph over `entityIds`: every relation is an edge from source to
 * target, and each `coupled` set is made strongly connected (one group).
 * Relations or coupled members naming an entity outside `entityIds` add it.
 */
export function cleanupPlan(
  entityIds: Iterable<string>,
  relations: readonly CleanupRelation[],
  coupled: readonly (readonly string[])[] = [],
): CleanupPlan {
  const nodes = new Set(entityIds);
  const edges = new Map<string, Set<string>>();
  const edge = (from: string, to: string) => {
    nodes.add(from);
    nodes.add(to);
    let out = edges.get(from);
    if (!out) edges.set(from, (out = new Set()));
    out.add(to);
  };
  for (const relation of relations)
    edge(relation.sourceEntityId, relation.targetEntityId);
  for (const set of coupled)
    for (let i = 1; i < set.length; i++) {
      edge(set[i - 1]!, set[i]!);
      edge(set[i]!, set[i - 1]!);
    }
  const sorted = [...nodes].sort();
  // Tarjan's strongly connected components, iterative.
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const components: string[][] = [];
  let next = 0;
  for (const root of sorted) {
    if (index.has(root)) continue;
    const frames: { node: string; out: string[]; at: number }[] = [];
    const open = (node: string) => {
      index.set(node, next);
      low.set(node, next);
      next++;
      stack.push(node);
      onStack.add(node);
      frames.push({ node, out: [...(edges.get(node) ?? [])].sort(), at: 0 });
    };
    open(root);
    while (frames.length > 0) {
      const frame = frames[frames.length - 1]!;
      if (frame.at < frame.out.length) {
        const to = frame.out[frame.at++]!;
        if (!index.has(to)) open(to);
        else if (onStack.has(to))
          low.set(frame.node, Math.min(low.get(frame.node)!, index.get(to)!));
        continue;
      }
      frames.pop();
      const parent = frames[frames.length - 1];
      if (parent)
        low.set(
          parent.node,
          Math.min(low.get(parent.node)!, low.get(frame.node)!),
        );
      if (low.get(frame.node) === index.get(frame.node)) {
        const component: string[] = [];
        let member: string;
        do {
          member = stack.pop()!;
          onStack.delete(member);
          component.push(member);
        } while (member !== frame.node);
        components.push(component.sort());
      }
    }
  }
  components.sort((a, b) => (a[0]! < b[0]! ? -1 : 1));
  const groupOf = new Map<string, number>();
  components.forEach((component, group) => {
    for (const entityId of component) groupOf.set(entityId, group);
  });
  const successors = components.map(() => new Set<number>());
  for (const [from, out] of edges)
    for (const to of out) {
      const a = groupOf.get(from)!;
      const b = groupOf.get(to)!;
      if (a !== b) successors[a]!.add(b);
    }
  const predecessors = components.map(() => 0);
  for (const out of successors) for (const b of out) predecessors[b]!++;
  return Object.freeze({
    groups: components,
    groupOf,
    successors: successors.map((out) => [...out].sort((a, b) => a - b)),
    predecessors,
  });
}

/** One group of every entity: the serial cleanup, newest record first. */
export function serialCleanupPlan(entityIds: Iterable<string>): CleanupPlan {
  const all = [...new Set(entityIds)].sort();
  return cleanupPlan(all, [], [all]);
}

export class CleanupScheduleError extends Error {
  readonly code = 'VERIFICATION_CLEANUP_SCHEDULE_STALLED';
}

/**
 * Archives `records` (given in creation order) in the plan's order on at most
 * `workers` workers. `archive` is called once per record; the records of one
 * group are never archived concurrently. The first error is thrown only
 * after every archive in flight has settled, and no record is handed out
 * after it.
 */
export function archiveInDependencyOrder<
  R extends { readonly entityId: string },
>(
  records: readonly R[],
  plan: CleanupPlan,
  workers: number,
  archive: (record: R) => Promise<void>,
): Promise<void> {
  if (
    !Number.isSafeInteger(workers) ||
    workers < 1 ||
    workers > VERIFICATION_CLEANUP_WORKERS
  )
    throw new RangeError(`cleanup workers must be 1-3, not ${workers}`);
  const queues = plan.groups.map((): R[] => []);
  const newest = plan.groups.map(() => -1);
  for (let i = records.length - 1; i >= 0; i--) {
    const record = records[i]!;
    const group = plan.groupOf.get(record.entityId);
    if (group === undefined)
      throw new CleanupScheduleError(
        `cleanup plan has no group for ${record.entityId}`,
      );
    queues[group]!.push(record);
    if (newest[group] === -1) newest[group] = i;
  }
  const waiting = [...plan.predecessors];
  const ready: number[] = [];
  let finished = 0;
  const finish = (group: number) => {
    finished++;
    for (const successor of plan.successors[group]!) {
      if (--waiting[successor]! !== 0) continue;
      if (queues[successor]!.length === 0) finish(successor);
      else ready.push(successor);
    }
  };
  // The groups nothing precedes, by the plan and not by `waiting`: finishing an
  // empty group here may already have started a later one, and a second start
  // would release its successors while its records are still live.
  plan.groups.forEach((_, group) => {
    if (plan.predecessors[group] !== 0) return;
    if (queues[group]!.length === 0) finish(group);
    else ready.push(group);
  });
  return new Promise<void>((resolve, reject) => {
    let running = 0;
    let archived = 0;
    let failed: { readonly error: unknown } | null = null;
    const runGroup = async (group: number) => {
      for (const record of queues[group]!) {
        if (failed) return false;
        await archive(record);
        archived++;
      }
      return true;
    };
    const pump = () => {
      while (!failed && running < workers && ready.length > 0) {
        // The ready group holding the newest record goes first.
        ready.sort((a, b) => newest[a]! - newest[b]!);
        const group = ready.pop()!;
        running++;
        runGroup(group).then(
          (complete) => {
            running--;
            if (complete && !failed) finish(group);
            pump();
          },
          (error: unknown) => {
            running--;
            failed ??= { error };
            pump();
          },
        );
      }
      if (running > 0) return;
      if (failed) reject(failed.error);
      else if (archived !== records.length)
        // Every record verification created is archived exactly once.
        reject(
          new CleanupScheduleError(
            `cleanup archived ${archived} of the ${records.length} records verification created`,
          ),
        );
      else if (finished === plan.groups.length) resolve();
      else
        reject(
          new CleanupScheduleError(
            `cleanup stopped with ${plan.groups.length - finished} groups unfinished`,
          ),
        );
    };
    pump();
  });
}

/**
 * Entities an archive guard couples across no declared relation; each set
 * becomes one serial group (newest first, the serial order).
 *
 * The audit of every archive-time refusal (packet record) found one: the
 * open-invoice lock (`requireNotInvoiced`, docgen-invoiced-guard.ts) refuses
 * archiving a billed line while its invoice line and invoice are live, and
 * the invoice line names the billed line only inside
 * `platform.open_item_supplied_lines`. So the billed line's entity, the
 * invoice entity and every entity with a relation to the invoice are coupled.
 * A surface payload whose generations cannot be read couples every entity.
 */
export function archiveGuardCouplings(
  relations: readonly (CleanupRelation & { readonly relationId: string })[],
  surfacePayload: unknown,
  entityIds: readonly string[],
): string[][] {
  if (
    typeof surfacePayload !== 'object' ||
    surfacePayload === null ||
    !('documentGenerations' in surfacePayload) ||
    surfacePayload.documentGenerations === undefined
  )
    return [];
  const generations: unknown = surfacePayload.documentGenerations;
  if (!Array.isArray(generations)) return [[...entityIds]];
  const coupled: string[][] = [];
  for (const generation of generations) {
    const target: unknown =
      typeof generation === 'object' && generation !== null
        ? (generation as { target?: unknown }).target
        : undefined;
    if (typeof target !== 'object' || target === null) return [[...entityIds]];
    const { kind, lines, documentEntityId } = target as {
      kind?: unknown;
      lines?: { lock?: unknown; relationId?: unknown };
      documentEntityId?: unknown;
    };
    if (kind !== 'bill' || !lines?.lock) continue;
    const billed = relations.find(
      (relation) => relation.relationId === lines.relationId,
    );
    if (!billed || typeof documentEntityId !== 'string')
      return [[...entityIds]];
    coupled.push([
      ...new Set([
        billed.sourceEntityId,
        documentEntityId,
        ...relations
          .filter((relation) => relation.targetEntityId === documentEntityId)
          .map((relation) => relation.sourceEntityId),
      ]),
    ]);
  }
  return coupled;
}

/** The declared facts the cleanup order is built from (see the table above). */
export interface CleanupFacts {
  readonly entityIds: readonly string[];
  readonly relations: readonly (CleanupRelation & {
    readonly relationId: string;
  })[];
  readonly surfacePayload: unknown;
  /** The legal-entity master (probe companies), if the release has one. */
  readonly masterEntityId: string | null;
  /** Entities whose rows carry a company column. */
  readonly companyEntityIds: readonly string[];
  /** Each quantity entry: subject, unit, conversion and (if any) owner. */
  readonly quantityEntries: readonly (readonly string[])[];
  /** Entities of the records a fixture-clear update will change. */
  readonly fixtureEntityIds: readonly string[];
  /** Each stock-holding binding: host, line and reservation (null: unresolved). */
  readonly stockHolds: readonly {
    readonly host: string;
    readonly line: string;
    readonly reservation: string | null;
  }[];
  /** Each line entity's totalled header entities (null: unreadable). */
  readonly totalled: readonly {
    readonly lineEntityId: string;
    readonly headerEntityIds: readonly string[] | null;
  }[];
}

export interface VerificationCleanupOrder {
  readonly plan: CleanupPlan;
  /** Why the serial order is used, or null for the scheduled order. */
  readonly serialReason: string | null;
  /** True when a fixture-clear update (a second connection) will run. */
  readonly nested: boolean;
}

/**
 * Every quantity entry's subject, unit, conversion and owner, all entries
 * together, as one coupled set: the fixture-clear update reads the unit, the
 * conversion and the owner of its subject across no relation the subject
 * declares, and holds a second connection while it does. One set means one
 * worker at a time runs it, newest first (the serial order).
 */
export function quantityEntryCouplings(
  entries: readonly (readonly string[])[],
): string[][] {
  const all = [...new Set(entries.flat())].sort();
  return all.length > 1 ? [all] : [];
}

/** A holding binding's host, line and reservation entities, one set each. */
export function stockHoldCouplings(
  holds: CleanupFacts['stockHolds'],
): string[][] {
  return holds.map((hold) =>
    [
      ...new Set([
        hold.host,
        hold.line,
        ...(hold.reservation ? [hold.reservation] : []),
      ]),
    ].sort(),
  );
}

/**
 * Line entities that lock their totalled headers in their own relation order
 * (`lockTotalledParents`): any line entity that locks two or more headers is
 * coupled with every line entity sharing one of them (transitively), so two
 * line archives never lock the same headers in opposite orders at once.
 */
export function totalledCouplings(
  totalled: CleanupFacts['totalled'],
): string[][] {
  const lines = totalled.filter(
    (t): t is typeof t & { headerEntityIds: readonly string[] } =>
      t.headerEntityIds !== null,
  );
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let root = x;
    while (parent.get(root) !== root) root = parent.get(root)!;
    parent.set(x, root);
    return root;
  };
  const union = (a: string, b: string) => {
    for (const x of [a, b]) if (!parent.has(x)) parent.set(x, x);
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra < rb ? rb : ra, ra < rb ? ra : rb);
  };
  for (const line of lines)
    for (const header of line.headerEntityIds)
      union(`line:${line.lineEntityId}`, `header:${header}`);
  const multi = new Set(
    lines
      .filter((line) => new Set(line.headerEntityIds).size > 1)
      .map((line) => find(`line:${line.lineEntityId}`)),
  );
  const sets = new Map<string, Set<string>>();
  for (const line of lines) {
    const root = find(`line:${line.lineEntityId}`);
    if (!multi.has(root)) continue;
    let set = sets.get(root);
    if (!set) sets.set(root, (set = new Set()));
    set.add(line.lineEntityId);
  }
  return [...sets.values()]
    .filter((set) => set.size > 1)
    .map((set) => [...set].sort());
}

/** Every company-owned entity before the legal-entity master (probe companies). */
export function companyEdges(
  masterEntityId: string | null,
  companyEntityIds: readonly string[],
): CleanupRelation[] {
  if (masterEntityId === null) return [];
  return [...new Set(companyEntityIds)]
    .filter((entityId) => entityId !== masterEntityId)
    .sort()
    .map((sourceEntityId) => ({
      sourceEntityId,
      targetEntityId: masterEntityId,
    }));
}

/**
 * The cleanup order for one release: the scheduled order over every declared
 * fact, or the serial order when asked to or when a dependency cannot be
 * proven from declared facts.
 */
export function verificationCleanupOrder(
  facts: CleanupFacts,
  serial = false,
): VerificationCleanupOrder {
  const nested = facts.fixtureEntityIds.length > 0;
  const serialOrder = (serialReason: string) =>
    Object.freeze({
      plan: serialCleanupPlan(facts.entityIds),
      serialReason,
      nested,
    });
  if (serial) return serialOrder('serial order requested');
  const quantity = new Set(facts.quantityEntries.flat());
  const unproven = facts.fixtureEntityIds.find(
    (entityId) => !quantity.has(entityId),
  );
  if (unproven !== undefined)
    return serialOrder(
      `a fixture on ${unproven}, which no quantity entry names`,
    );
  const unresolved = facts.stockHolds.find((hold) => hold.reservation === null);
  if (unresolved)
    return serialOrder(
      `the stock hold of ${unresolved.host} has no resolvable reservation entity`,
    );
  const unread = facts.totalled.find((t) => t.headerEntityIds === null);
  if (unread)
    return serialOrder(
      `the totalled relations of ${unread.lineEntityId} cannot be read`,
    );
  return Object.freeze({
    plan: cleanupPlan(
      facts.entityIds,
      [
        ...facts.relations,
        ...companyEdges(facts.masterEntityId, facts.companyEntityIds),
      ],
      [
        ...archiveGuardCouplings(
          facts.relations,
          facts.surfacePayload,
          facts.entityIds,
        ),
        ...quantityEntryCouplings(facts.quantityEntries),
        ...stockHoldCouplings(facts.stockHolds),
        ...totalledCouplings(facts.totalled),
      ],
    ),
    serialReason: null,
    nested,
  });
}

/** The pool facts the cleanup sizes itself from (a `pg.Pool`). */
export interface CleanupPool {
  readonly options: { readonly max?: number | undefined };
  readonly totalCount: number;
  readonly idleCount: number;
  readonly waitingCount: number;
  on(event: 'acquire', listener: () => void): unknown;
  off(event: 'acquire', listener: () => void): unknown;
}

/**
 * Workers sized from the pool so the cleanup never needs more connections
 * than are free when it starts: one connection is left free, one more is kept
 * for the fixture-clear update's second connection when one will run (all
 * quantity entities are one group, so at most one worker needs it at a time),
 * and the result is between 1 and VERIFICATION_CLEANUP_WORKERS.
 */
export function cleanupWorkers(pool: CleanupPool, nested: boolean): number {
  const max = pool.options.max ?? 10;
  const free = max - (pool.totalCount - pool.idleCount);
  return Math.max(
    1,
    Math.min(VERIFICATION_CLEANUP_WORKERS, free - 1 - (nested ? 1 : 0)),
  );
}

export class CleanupConnectionWaitError extends Error {
  readonly code = 'VERIFICATION_CLEANUP_CONNECTION_WAIT';
}

/**
 * Turns a connection wait into a named error: while the pool has waiters and
 * hands out no connection for `limitMs`, `wait` rejects with
 * VERIFICATION_CLEANUP_CONNECTION_WAIT. Race each archive against it.
 */
export function watchConnectionWaits(
  pool: CleanupPool,
  limitMs = VERIFICATION_CLEANUP_CONNECTION_WAIT_MS,
  pollMs = Math.min(250, limitMs),
): { readonly wait: Promise<never>; stop(): void } {
  let since: number | null = null;
  let fail!: (error: Error) => void;
  const wait = new Promise<never>((_, reject) => {
    fail = reject;
  });
  // A rejection nobody raced against is not an unhandled one.
  wait.catch(() => undefined);
  const acquired = () => {
    since = null;
  };
  pool.on('acquire', acquired);
  const timer = setInterval(() => {
    if (pool.waitingCount === 0) {
      since = null;
      return;
    }
    const now = Date.now();
    since ??= now;
    if (now - since < limitMs) return;
    stop();
    fail(
      new CleanupConnectionWaitError(
        `release verification cleanup waited ${limitMs} ms for a database connection (${pool.waitingCount} waiting, pool of ${pool.options.max ?? 10})`,
      ),
    );
  }, pollMs);
  timer.unref();
  const stop = () => {
    clearInterval(timer);
    pool.off('acquire', acquired);
  };
  return { wait, stop };
}

/** What one cleanup did; pushed into `cleanupReports` when a test listens. */
export interface CleanupReport {
  readonly serialReason: string | null;
  readonly groups: number;
  readonly workers: number;
  readonly created: number;
  readonly archived: number;
  readonly fixtureClears: number;
  readonly maxInFlight: number;
  readonly deadlockRetries: number;
  /**
   * PUBLISH-RETRY-1: set on the cleanup that archives an earlier, unfinished
   * verification's leftovers before the scenarios start (how many, and their
   * names, oldest first, at most 20).
   */
  readonly leftovers?: number;
  readonly leftoverNames?: readonly string[];
}

/** Collects cleanup reports (the PostgreSQL proof listens; production does not). */
export const cleanupReports = new AsyncLocalStorage<CleanupReport[]>();

/**
 * Called before each archive, and awaited; a throw fails that archive. It can
 * only add a failure (the H1 proof makes one cleanup fail) or a delay in
 * which a test writes as someone else (PUBLISH-RETRY-1 H3), never skip or
 * widen.
 */
export const verificationCleanupFault = new AsyncLocalStorage<
  (archivedSoFar: number, lane: number) => void | Promise<void>
>();
