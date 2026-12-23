/**
 * BOOKING-EDGES-1: every record that blocks a bookable record keeps its own
 * hold on it. Nothing new is declared: the owner already said which states of
 * a bookable type stop bookings (`resourceBlocks`, `memberBlocks`), and which
 * moves of another type take the linked record into such a state and out of it
 * (linked steps). A record holds from the move that takes until the one that
 * gives back or passes on (`holdSteps` states the rule), and while any does, no move takes that record out
 * of the blocked states: not the other holder's step, not a press by hand.
 */
import type { PoolClient } from 'pg';

import {
  blockedStatesOf,
  holdSteps,
  type HoldMove,
} from '../../canonical-model/src/record-hold.js';
import type {
  RegisteredOperationDefinition,
  RegisteredTransitionOperationDefinition,
} from '../../runtime/src/semantic-operation-gateway.js';

/** The refusal of a by-hand (or raced) move while a record still holds. */
export const RECORD_STILL_HELD = 'MODULE_RECORD_STILL_HELD';

export interface RecordHolder {
  readonly entityId: string;
  readonly recordId: string;
}
interface HolderType {
  readonly entityId: string;
  readonly relationId: string;
  readonly stateFieldId: string;
  readonly states: readonly string[];
  /** The holder type's own get, which decides whether it may be named. */
  readonly readQueryId: string;
}

type Move = RegisteredTransitionOperationDefinition;
type Effect = RegisteredOperationDefinition['effect'];
const moveOf = (operation: RegisteredOperationDefinition): Move[] =>
  operation.lifecycle !== 'retired' &&
  operation.effect.kind === 'transitionStateEffect'
    ? [operation as Move]
    : [];

/** Every type whose linked steps move this one, by link: its own moves with a
 * step, the stages each step goes between, and what `holdSteps` says. */
function linkedHolds(
  catalog: readonly RegisteredOperationDefinition[],
  effect: Move['effect'],
  blocked: ReadonlySet<string>,
) {
  interface Own extends HoldMove {
    readonly move: Move;
  }
  const moves = catalog.flatMap(moveOf);
  const own = moves.map((move): Own => ({
    move,
    from: move.effect.fromStateId,
    to: move.effect.toStateId,
    cancels: move.effect.cancels === true,
  }));
  const byLink = new Map<string, { own: Own; from: string; to: string }[]>();
  for (const one of own)
    for (const step of one.move.effect.linkedSteps ?? []) {
      if (
        step.operationKind !== 'move' ||
        step.targetEntityId !== effect.entity.targetId
      )
        continue;
      const target = moves.find((m) => m.operationId === step.operationId);
      if (target?.effect.stateFieldId !== effect.stateFieldId) continue;
      const { fromStateId: from, toStateId: to } = target.effect;
      byLink.set(step.relationId, [
        ...(byLink.get(step.relationId) ?? []),
        { own: one, from, to },
      ]);
    }
  return [...byLink].map(([relationId, steps]) => {
    const { move } = steps[0]!.own;
    const type = own.filter(
      (m) =>
        m.move.effect.entity.targetId === move.effect.entity.targetId &&
        m.move.effect.stateFieldId === move.effect.stateFieldId,
    );
    return { relationId, move, ...holdSteps(steps, type, blocked) };
  });
}

/**
 * What this record's linked step does to its hold, by the rule of `holdSteps`,
 * and the stages in which the linked record cannot be booked. `lets`: it gives
 * the record back or passes it on. `again`: it takes one this record had let
 * go before, so nobody else may hold it by now. `other`: any other step.
 */
export function stepHold(
  catalog: readonly RegisteredOperationDefinition[],
  /** The holder's own move, and its step's move of the linked record. */
  source: { readonly operationId: string },
  relationId: string,
  effect: Effect,
): {
  readonly does: 'lets' | 'again' | 'other';
  readonly blocked: ReadonlySet<string>;
} {
  if (effect.kind !== 'transitionStateEffect')
    return { does: 'other', blocked: new Set() };
  const blocked = blockedStatesOf(
    catalog,
    effect.entity.targetId,
    effect.stateFieldId,
  );
  if (!blocked.has(effect.fromStateId) && !blocked.has(effect.toStateId))
    return { does: 'other', blocked };
  if (!blocked.has(effect.toStateId)) return { does: 'lets', blocked };
  const link = linkedHolds(catalog, effect, blocked).find(
    (one) => one.relationId === relationId,
  );
  const has = (moves: readonly { readonly move: Move }[] | undefined) =>
    moves?.some((own) => own.move.operationId === source.operationId) === true;
  return {
    does: has(link?.again)
      ? 'again'
      : has(link?.gives) && !has(link?.takes)
        ? 'lets'
        : 'other',
    blocked,
  };
}

/** Whether a move goes from one blocked stage to another. */
export function betweenBlockedStates(
  catalog: readonly RegisteredOperationDefinition[],
  effect: Move['effect'],
): boolean {
  const blocked = blockedStatesOf(
    catalog,
    effect.entity.targetId,
    effect.stateFieldId,
  );
  return blocked.has(effect.fromStateId) && blocked.has(effect.toStateId);
}

/** The record types that may hold a record of the type this move moves, and
 * the states they hold it in. */
export function holderTypes(
  catalog: readonly RegisteredOperationDefinition[],
  effect: Effect,
): readonly HolderType[] {
  if (effect.kind !== 'transitionStateEffect') return [];
  const blocked = blockedStatesOf(
    catalog,
    effect.entity.targetId,
    effect.stateFieldId,
  );
  if (!blocked.size) return [];
  return linkedHolds(catalog, effect, blocked).flatMap(
    ({ relationId, move, states }) =>
      states.length
        ? [
            {
              entityId: move.effect.entity.targetId,
              relationId,
              stateFieldId: move.effect.stateFieldId,
              states,
              readQueryId: move.readBackQueryId,
            },
          ]
        : [],
  );
}

/**
 * The same, for a move that takes a bookable record out of its blocked
 * states; empty for any other. The state writer refuses such a move, by hand
 * or by a step, while one of them holds the record.
 */
export function holdersOfMove(
  catalog: readonly RegisteredOperationDefinition[],
  effect: Effect,
): readonly HolderType[] {
  if (effect.kind !== 'transitionStateEffect') return [];
  const blocked = blockedStatesOf(
    catalog,
    effect.entity.targetId,
    effect.stateFieldId,
  );
  return blocked.has(effect.fromStateId) && !blocked.has(effect.toStateId)
    ? holderTypes(catalog, effect)
    : [];
}

type HoldStorage = {
  readonly entities: readonly {
    readonly entityId: string;
    readonly physicalTableName: string;
    readonly columns: readonly {
      readonly canonicalFieldId?: string | null;
      readonly physicalName: string;
    }[];
    readonly legalEntity?: { readonly column: string } | undefined;
    readonly recordIdentity: { readonly column: string };
    readonly archive: { readonly archivedAtColumn: string };
  }[];
  readonly relations: readonly {
    readonly relationId: string;
    readonly sourceEntityId: string;
    readonly relationColumn: { readonly physicalName: string };
  }[];
};
const q = (name: string) => {
  if (!/^[a-z_][a-z0-9_]{0,62}$/u.test(name))
    throw new Error('record hold storage name is not an identifier');
  return `"${name}"`;
};

/**
 * The live records of the same company that hold this one, under the module
 * role. The caller has the held record's row locked, and a taking step locks
 * that row too, so a hold is never missed: the later of the two waits.
 */
export async function readRecordHolders(
  client: PoolClient,
  storage: HoldStorage,
  holders: readonly HolderType[],
  recordId: string,
  company: string | null,
  except: string | null = null,
): Promise<readonly RecordHolder[]> {
  const found: RecordHolder[] = [];
  for (const holder of holders) {
    const entity = storage.entities.find((e) => e.entityId === holder.entityId);
    const link = storage.relations.find(
      (r) =>
        r.relationId === holder.relationId &&
        r.sourceEntityId === holder.entityId,
    );
    const state = entity?.columns.find(
      (c) => c.canonicalFieldId === holder.stateFieldId,
    );
    if (!entity || !link || !state)
      throw new Error(`record hold ${holder.relationId} has no storage`);
    const { rows } = await client.query<{ id: string }>(
      `SELECT ${q(entity.recordIdentity.column)}::text AS id
         FROM north_star_module.${q(entity.physicalTableName)}
        WHERE tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()
          AND ${q(link.relationColumn.physicalName)} = $1
          AND ${q(state.physicalName)}::text = ANY($2::text[])
          AND ${q(entity.archive.archivedAtColumn)} IS NULL
          AND ($3::uuid IS NULL OR ${q(entity.recordIdentity.column)} <> $3::uuid)
          ${entity.legalEntity ? `AND ${q(entity.legalEntity.column)} IS NOT DISTINCT FROM $4::uuid` : 'AND ($4::uuid IS NULL OR true)'}
        ORDER BY 1 LIMIT 4`,
      [recordId, holder.states, except, company],
    );
    for (const row of rows)
      found.push({ entityId: holder.entityId, recordId: row.id });
  }
  return found;
}
