/**
 * BOOKING-EDGES-1: every record that blocks a bookable record keeps its own
 * hold on it. Nothing new is declared: the owner already said which states of
 * a bookable type stop bookings (`resourceBlocks`, `memberBlocks`), and which
 * moves of another type take the linked record into such a state and out of it
 * (linked steps). A record whose own state lies between the two moves holds
 * the record it links to, and while any does, no move takes that record out
 * of the blocked states: not the other holder's step, not a press by hand.
 */
import type { PoolClient } from 'pg';

import {
  blockedStatesOf,
  holdStates,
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
const moveOf = (operation: RegisteredOperationDefinition): Move[] =>
  operation.lifecycle !== 'retired' &&
  operation.effect.kind === 'transitionStateEffect'
    ? [operation as Move]
    : [];

/**
 * The blocked states of the record this move brings back to a state in which
 * it can be booked; null when the move gives nothing back.
 */
export function givesBack(
  catalog: readonly RegisteredOperationDefinition[],
  effect: RegisteredOperationDefinition['effect'],
): ReadonlySet<string> | null {
  if (effect.kind !== 'transitionStateEffect') return null;
  const blocked = blockedStatesOf(
    catalog,
    effect.entity.targetId,
    effect.stateFieldId,
  );
  return blocked.has(effect.fromStateId) && !blocked.has(effect.toStateId)
    ? blocked
    : null;
}

/**
 * The record types that may hold the record this move would let go, and the
 * states they hold it in; empty when the move does not take a bookable record
 * out of its blocked states (`holdStates`).
 */
export function holdersOfMove(
  catalog: readonly RegisteredOperationDefinition[],
  effect: RegisteredOperationDefinition['effect'],
): readonly HolderType[] {
  if (effect.kind !== 'transitionStateEffect') return [];
  const entityId = effect.entity.targetId;
  const blocked = givesBack(catalog, effect);
  if (!blocked) return [];
  const moves = catalog.flatMap(moveOf);
  const byLink = new Map<string, { takes: Move[]; gives: Move[] }>();
  for (const move of moves)
    for (const step of move.effect.linkedSteps ?? []) {
      if (step.operationKind !== 'move' || step.targetEntityId !== entityId)
        continue;
      const target = moves.find((m) => m.operationId === step.operationId);
      if (target?.effect.stateFieldId !== effect.stateFieldId) continue;
      const found = byLink.get(step.relationId) ?? { takes: [], gives: [] };
      byLink.set(step.relationId, found);
      if (blocked.has(target.effect.toStateId)) found.takes.push(move);
      else if (blocked.has(target.effect.fromStateId)) found.gives.push(move);
    }
  return [...byLink].flatMap(([relationId, { takes, gives }]) => {
    const first = takes[0];
    if (!first || !gives.length) return [];
    const own = moves.filter(
      (m) =>
        m.effect.entity.targetId === first.effect.entity.targetId &&
        m.effect.stateFieldId === first.effect.stateFieldId,
    );
    const edge = ({ effect: { fromStateId, toStateId, cancels } }: Move) => ({
      from: fromStateId,
      to: toStateId,
      cancels: cancels === true,
    });
    const states = holdStates(takes.map(edge), gives.map(edge), own.map(edge));
    return states.length
      ? [
          {
            entityId: first.effect.entity.targetId,
            relationId,
            stateFieldId: first.effect.stateFieldId,
            states,
            readQueryId: first.readBackQueryId,
          },
        ]
      : [];
  });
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
