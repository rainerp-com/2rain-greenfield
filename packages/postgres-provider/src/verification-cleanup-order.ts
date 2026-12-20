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
 * Nothing is retried. On the first failure no further record is handed out,
 * the archives already in flight settle, and then the first error is thrown.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

/** Workers the cleanup runs on: the runtime pool's maximum (4) less one. */
export const VERIFICATION_CLEANUP_WORKERS = 3;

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
  plan.groups.forEach((_, group) => {
    if (waiting[group] !== 0) return;
    if (queues[group]!.length === 0) finish(group);
    else ready.push(group);
  });
  return new Promise<void>((resolve, reject) => {
    let running = 0;
    let failed: { readonly error: unknown } | null = null;
    const runGroup = async (group: number) => {
      for (const record of queues[group]!) {
        if (failed) return false;
        await archive(record);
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
