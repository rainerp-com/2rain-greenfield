import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { ImmutableJsonValue } from '@north-star/runtime/request-runtime-view';
import type { PoolClient } from 'pg';

/**
 * GENERALIZE-1: a state-dependent write invariant. While a record of
 * `entityId` holds `guardedStateId` in `stateFieldId`, an ordinary update may
 * not change any of the `frozenFields`. The state field may itself be frozen,
 * which means "leave this state only through the owning capability's own
 * command".
 *
 * The capability that owns the record type declares it. The generic record
 * writer enforces it and names no module, entity or field: a stock count
 * freezing its counting mode, a work order freezing its crew while in
 * progress and a clinic visit freezing its practitioner once checked in are
 * the same declaration with different IDs.
 */
export interface StateDependentWriteInvariant {
  readonly entityId: string;
  readonly stateFieldId: string;
  readonly guardedStateId: string;
  /**
   * The invariant binds only records that carry this field. A record written
   * under an earlier definition that had no such field is exempt.
   */
  readonly appliesToRecordsWithFieldId: string;
  /** Checked in order; the first changed field refuses with its message. */
  readonly frozenFields: readonly Readonly<{
    fieldId: string;
    refusal: string;
  }>[];
}

/**
 * LOT-SERIAL-1: a history-dependent write invariant. A create that sets
 * `fieldId`, or an update that changes it, runs `check` inside the write's own
 * transaction before anything is written; a non-null result refuses the write
 * with that sentence. The check reads what the record's history and settings
 * say (it may lock the record row first so a concurrent writer of that history
 * waits). The capability that owns the record type declares it; the generic
 * record writer names no module, entity or field: an item freezing its stock
 * tracking once it has stock, or a meter freezing its unit once it has
 * readings, are the same declaration.
 */
export interface HistoryDependentWriteInvariant {
  readonly entityId: string;
  readonly fieldId: string;
  /**
   * What a stored or sent value means, when two values mean the same (an
   * unset choice and its explicit default). Absent: the values themselves.
   */
  readonly meaning?: (value: ImmutableJsonValue | undefined) => unknown;
  readonly check: (
    client: PoolClient,
    write: Readonly<{
      recordId: string;
      /** The stored image; null on create. */
      prior: Readonly<Record<string, ImmutableJsonValue>> | null;
      value: ImmutableJsonValue | undefined;
    }>,
  ) => Promise<string | null>;
  /** PARTS-2: said in the same transaction once the value stands in its row, of
   * a write whose `check` refused nothing and that changes what it means. */
  readonly written?: (
    client: PoolClient,
    write: Readonly<{
      recordId: string;
      prior: Readonly<Record<string, ImmutableJsonValue>> | null;
      value: ImmutableJsonValue | undefined;
    }>,
  ) => Promise<void>;
}

/** What waits, on this connection, for the row of a record to be written. A
 * write that is judged again, or another one of the record, begins anew. */
const waiting = new WeakMap<
  PoolClient,
  Map<string, readonly (() => Promise<void>)[]>
>();

/** The row of this record stands: whoever waited for it is told. */
export async function recordWritten(
  client: PoolClient,
  recordId: string,
): Promise<void> {
  const asked = waiting.get(client)?.get(recordId);
  if (!asked) return;
  waiting.get(client)!.delete(recordId);
  for (const tell of asked) await tell();
}

/**
 * Capability-owned: resolves its declared invariants against one pinned
 * storage target. Product assembly supplies the providers; generic code never
 * constructs one.
 */
export interface ModuleWriteInvariantProvider {
  readonly providerId: string;
  bind(
    storage: StorageTargetPayloadV1,
  ): readonly StateDependentWriteInvariant[];
  /** LOT-SERIAL-1: optional history-dependent invariants. */
  bindHistory?(
    storage: StorageTargetPayloadV1,
  ): readonly HistoryDependentWriteInvariant[];
}

export const MODULE_WRITE_INVARIANT_REFUSAL_CODE =
  'MODULE_OPERATION_PRECONDITION_REFUSED' as const;

export function validatedWriteInvariantProviders(
  providers: readonly ModuleWriteInvariantProvider[],
): readonly ModuleWriteInvariantProvider[] {
  const seen = new Set<string>();
  for (const provider of providers) {
    if (
      typeof provider.providerId !== 'string' ||
      provider.providerId.trim() === '' ||
      typeof provider.bind !== 'function'
    )
      throw new TypeError('module write invariant provider is invalid');
    if (seen.has(provider.providerId))
      throw new TypeError(
        `module write invariant provider is duplicated: ${provider.providerId}`,
      );
    seen.add(provider.providerId);
  }
  return Object.freeze([...providers]);
}

/** Every provider's invariants for one storage target, grouped by entity. */
export function bindWriteInvariants(
  providers: readonly ModuleWriteInvariantProvider[],
  storage: StorageTargetPayloadV1,
): ReadonlyMap<string, readonly StateDependentWriteInvariant[]> {
  const byEntity = new Map<string, StateDependentWriteInvariant[]>();
  for (const provider of providers) {
    for (const invariant of provider.bind(storage)) {
      const nonEmpty = (value: unknown) =>
        typeof value === 'string' && value.trim() !== '';
      if (
        !nonEmpty(invariant.entityId) ||
        !nonEmpty(invariant.stateFieldId) ||
        !nonEmpty(invariant.guardedStateId) ||
        !nonEmpty(invariant.appliesToRecordsWithFieldId) ||
        invariant.frozenFields.length === 0 ||
        invariant.frozenFields.some(
          (frozen) => !nonEmpty(frozen.fieldId) || !nonEmpty(frozen.refusal),
        )
      )
        throw new TypeError(
          `module write invariant is invalid: ${provider.providerId}`,
        );
      const list = byEntity.get(invariant.entityId) ?? [];
      list.push(Object.freeze({ ...invariant }));
      byEntity.set(invariant.entityId, list);
    }
  }
  return new Map(
    [...byEntity].map(([entityId, list]) => [entityId, Object.freeze(list)]),
  );
}

/**
 * The refusal an ordinary update earns, or null. `prior` is the stored image
 * and `patch` the caller's change; neither is trusted for the guard beyond
 * what the stored state says.
 */
export function stateWriteInvariantRefusal(
  invariants: readonly StateDependentWriteInvariant[],
  prior: Readonly<Record<string, ImmutableJsonValue>>,
  patch: Readonly<Record<string, ImmutableJsonValue>>,
): string | null {
  for (const invariant of invariants) {
    if (
      !Object.hasOwn(prior, invariant.appliesToRecordsWithFieldId) ||
      prior[invariant.stateFieldId] !== invariant.guardedStateId
    )
      continue;
    for (const { fieldId, refusal } of invariant.frozenFields) {
      if (Object.hasOwn(patch, fieldId) && patch[fieldId] !== prior[fieldId])
        return refusal;
    }
  }
  return null;
}

/** Every provider's history-dependent invariants for one target, by entity. */
export function bindHistoryWriteInvariants(
  providers: readonly ModuleWriteInvariantProvider[],
  storage: StorageTargetPayloadV1,
): ReadonlyMap<string, readonly HistoryDependentWriteInvariant[]> {
  const byEntity = new Map<string, HistoryDependentWriteInvariant[]>();
  for (const provider of providers) {
    for (const invariant of provider.bindHistory?.(storage) ?? []) {
      if (
        typeof invariant.entityId !== 'string' ||
        invariant.entityId.trim() === '' ||
        typeof invariant.fieldId !== 'string' ||
        invariant.fieldId.trim() === '' ||
        typeof invariant.check !== 'function'
      )
        throw new TypeError(
          `module write invariant is invalid: ${provider.providerId}`,
        );
      const list = byEntity.get(invariant.entityId) ?? [];
      list.push(Object.freeze({ ...invariant }));
      byEntity.set(invariant.entityId, list);
    }
  }
  return new Map(
    [...byEntity].map(([entityId, list]) => [entityId, Object.freeze(list)]),
  );
}

/**
 * The refusal a create (`prior` null) or an update earns from the
 * history-dependent invariants whose field it sets or changes, or null.
 */
export async function historyWriteInvariantRefusal(
  invariants: readonly HistoryDependentWriteInvariant[],
  client: PoolClient,
  recordId: string,
  prior: Readonly<Record<string, ImmutableJsonValue>> | null,
  patch: Readonly<Record<string, ImmutableJsonValue>>,
): Promise<string | null> {
  const tells: (() => Promise<void>)[] = [];
  waiting.get(client)?.delete(recordId);
  for (const invariant of invariants) {
    if (!Object.hasOwn(patch, invariant.fieldId)) continue;
    const meaning = invariant.meaning ?? ((value) => value);
    if (
      prior !== null &&
      meaning(patch[invariant.fieldId]) === meaning(prior[invariant.fieldId])
    )
      continue;
    const write = { recordId, prior, value: patch[invariant.fieldId] };
    const refusal = await invariant.check(client, write);
    if (refusal !== null) return refusal;
    if (invariant.written) tells.push(() => invariant.written!(client, write));
  }
  if (tells.length) {
    if (!waiting.has(client)) waiting.set(client, new Map());
    waiting.get(client)!.set(recordId, tells);
  }
  return null;
}
