/**
 * EVERY-LINKED-1: asked by every writer of a record that hangs on another one
 * (`module-runtime-interpreter.ts`), after its own row is written and in the
 * same transaction: may it stand as it now does on the record it belongs to?
 *
 * The record is read FOR SHARE. The action that finished it holds it from its
 * own write to its commit, and takes what hangs on it without waiting. So
 * either that action sees this row or says "Try again", or this waits for it
 * and reads the finished stage. Two that hang on one record never wait for
 * each other.
 */
import type { PoolClient } from 'pg';

import type { CompiledMoveCondition } from '../../canonical-model/src/move-condition.js';
import { MOVE_CONDITION_SENTENCES } from '../../canonical-model/src/move-condition.js';
import type { ConditionNames, Storage } from './record-facts.js';

type Staying = Extract<
  CompiledMoveCondition,
  { kind: 'linkedHereIn' | 'linesIn' }
> & { readonly stays: { stateFieldId: string; stateIds: readonly string[] } };
export interface StayOperation {
  readonly operationId: string;
  readonly lifecycle?: unknown;
  readonly effect: {
    readonly kind: string;
    readonly toStateId?: string;
    readonly conditions?: readonly CompiledMoveCondition[];
    readonly linkedSteps?: readonly {
      readonly operationKind: string;
      readonly relationId?: string;
      readonly operationId?: string;
      readonly whenRefused?: string;
    }[];
  };
}

const typeOf = (condition: Staying) =>
  condition.kind === 'linkedHereIn'
    ? condition.sourceEntityId
    : condition.lineEntityId;
/** The rules that keep records of this type so, each once. */
export function staysOf(
  operations: readonly unknown[],
  entityId: string,
): readonly Staying[] {
  const found = new Map<string, Staying>();
  for (const { lifecycle, effect } of operations as readonly StayOperation[])
    if (lifecycle !== 'retired')
      for (const condition of effect.conditions ?? [])
        if (
          (condition.kind === 'linkedHereIn' || condition.kind === 'linesIn') &&
          condition.stays &&
          typeOf(condition as Staying) === entityId
        )
          found.set(JSON.stringify(condition), condition as Staying);
  return [...found.values()];
}

/** Whether the pressed action itself takes that record out of its finished
 * stages: a step that may stay undone brings nothing about. */
function takesItOut(
  operations: readonly unknown[],
  pressed: string | undefined,
  { relationId, stays }: Staying,
): boolean {
  const all = operations as readonly StayOperation[];
  const own = all.find((one) => one.operationId === pressed);
  return (own?.effect.linkedSteps ?? []).some((step) => {
    if (
      step.operationKind !== 'move' ||
      step.relationId !== relationId ||
      step.whenRefused === 'goOn'
    )
      return false;
    const to = all.find((one) => one.operationId === step.operationId)?.effect
      .toStateId;
    return to !== undefined && !stays.stateIds.includes(to);
  });
}

const q = (name: string) => {
  if (!/^[a-z_][a-z0-9_]{0,62}$/u.test(name))
    throw new Error('stays storage name is not an identifier');
  return `"${name}"`;
};

/** Null when the written record may stand; else why not, in words that name
 * no record: the person may not be allowed to read the finished one. */
export async function notWhileFinished(
  client: PoolClient,
  storage: Storage,
  operations: readonly unknown[],
  written: {
    readonly entityId: string;
    readonly recordId: string;
    /** The action that wrote it. */
    readonly operationId?: string | undefined;
  },
  names: Pick<ConditionNames, 'type' | 'state'>,
): Promise<string | null> {
  for (const rule of staysOf(operations, written.entityId)) {
    if (takesItOut(operations, written.operationId, rule)) continue;
    const link = storage.relations.find(
      (r) =>
        r.relationId === rule.relationId &&
        r.sourceEntityId === written.entityId,
    );
    const child = storage.entities.find((e) => e.entityId === written.entityId);
    const parent = storage.entities.find(
      (e) => e.entityId === link?.targetEntityId,
    );
    const column = (of: typeof child, fieldId: string) => {
      const found = of?.columns.find((c) => c.canonicalFieldId === fieldId);
      if (!found) throw new Error(`stays ${fieldId} has no storage`);
      return q(found.physicalName);
    };
    if (!link || !child || !parent)
      throw new Error(`stays ${rule.relationId} has no storage`);
    const asks =
      rule.kind === 'linkedHereIn'
        ? { field: rule.sourceStateFieldId, good: rule.stateIds, when: null }
        : {
            field: rule.fieldId,
            good: rule.values,
            when: rule.whenFieldId ?? null,
          };
    const here = `tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()`;
    const { rows } = await client.query<{
      parent: string | null;
      answer: string | null;
    }>(
      `SELECT ${q(link.relationColumn.physicalName)}::text AS parent,
              ${column(child, asks.field)}::text AS answer
         FROM north_star_module.${q(child.physicalTableName)}
        WHERE ${here} AND ${q(child.recordIdentity.column)} = $1
          AND ${q(child.archive.archivedAtColumn)} IS NULL
          AND COALESCE(${column(child, asks.field)}::text <> ALL($2::text[]), true)
          ${asks.when ? `AND ${column(child, asks.when)} IS TRUE` : ''}`,
      [written.recordId, asks.good],
    );
    const row = rows[0];
    if (!row?.parent) continue;
    const finished = await client.query<{ state: string | null }>(
      `SELECT ${column(parent, rule.stays.stateFieldId)}::text AS state
         FROM north_star_module.${q(parent.physicalTableName)}
        WHERE ${here} AND ${q(parent.recordIdentity.column)} = $1
        FOR SHARE`,
      [row.parent],
    );
    const state = finished.rows[0]?.state;
    if (state == null || !rule.stays.stateIds.includes(state)) continue;
    return MOVE_CONDITION_SENTENCES.staysFinished(
      names.type(written.entityId),
      names.type(parent.entityId),
      rule.kind === 'linkedHereIn'
        ? rule.stateIds.map((id) => names.state(rule.sourceEntityId, id))
        : rule.values.map(
            (id) => rule.options.find((o) => o.id === id)?.label ?? id,
          ),
    );
  }
  return null;
}
