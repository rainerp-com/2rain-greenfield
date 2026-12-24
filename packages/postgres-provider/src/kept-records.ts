/**
 * JOB-RIGHT-1: holds back a write of a record that stays as it was agreed
 * (`whileLinked` of `canonical-model/kept-records.ts`). Asked in the one place
 * every write of a record is prepared, under the record's own lock, with the
 * linked record held still: an Agree and an Archive at one moment cannot both
 * win. A move of the record is its own action and is not asked about.
 */
import type { PoolClient, QueryResultRow } from 'pg';

import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  KEPT_SENTENCES,
  keptWhileWords,
  linksKeptAfterArchive,
  type CompiledKeptRecords,
  type CompiledKeptWhile,
} from '../../canonical-model/src/kept-records.js';

type Entity = StorageTargetPayloadV1['entities'][number];
export interface KeptWrite {
  readonly effectKind: string;
  readonly entityId: string;
  readonly recordId: string;
  /** What a new record links to. */
  readonly relations: Readonly<Record<string, string | null>>;
  readonly linkSet?:
    { readonly relationId: string; readonly target: string | null } | undefined;
  /** The platform keeping a stored total current: no person's edit. */
  readonly totalsOnly: boolean;
}

const q = (name: string) => `"${name.replaceAll('"', '""')}"`;
const HERE = `tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()`;

interface Rule {
  readonly entityId: string;
  readonly rule: CompiledKeptWhile;
}
const catalogOperations = (catalog: unknown) =>
  ((catalog as { operations?: readonly Record<string, unknown>[] } | null)
    ?.operations ?? []) as readonly {
    readonly lifecycle?: string;
    readonly effect?: {
      readonly kind?: string;
      readonly entity?: { readonly targetId: string };
      readonly keeps?: CompiledKeptRecords;
    };
  }[];
function keptRules(catalog: unknown): Rule[] {
  return catalogOperations(catalog).flatMap(({ lifecycle, effect }) =>
    lifecycle !== 'retired' &&
    effect?.kind === 'archiveRecordEffect' &&
    effect.entity
      ? (effect.keeps?.whileLinked ?? []).map((rule) => ({
          entityId: effect.entity!.targetId,
          rule,
        }))
      : [],
  );
}

/** The links that stay when the record they name is archived. */
export const keptAfterArchive = (catalog: unknown): ReadonlySet<string> =>
  linksKeptAfterArchive(catalog);

export async function requireNotKept(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  catalog: unknown,
  /** The pinned definition's labels, for the sentence. */
  labels: unknown,
  write: KeptWrite,
  refuse: (message: string) => Error,
): Promise<void> {
  if (write.effectKind === 'transitionStateEffect' || write.totalsOnly) return;
  const rules = keptRules(catalog).filter(
    ({ entityId, rule }) =>
      entityId === write.entityId ||
      rule.lines.some((line) => line.entityId === write.entityId),
  );
  if (!rules.length) return;
  const entityOf = (entityId: string): Entity => {
    const entity = storage.entities.find((e) => e.entityId === entityId);
    if (!entity) throw new Error(`kept record ${entityId} has no storage`);
    return entity;
  };
  const linkOf = (entityId: string, relationId: string) => {
    const relation = storage.relations.find(
      (r) => r.relationId === relationId && r.sourceEntityId === entityId,
    );
    if (!relation) throw new Error(`kept link ${relationId} has no storage`);
    return q(relation.relationColumn.physicalName);
  };
  const stateOf = (entity: Entity, fieldId: string) => {
    const column =
      entity.columns.find((c) => c.canonicalFieldId === fieldId) ??
      entity.derivedStateFields.find((d) => d.fieldId === fieldId);
    if (!column) throw new Error(`kept state ${fieldId} has no storage`);
    return q(column.physicalName);
  };
  // A company-owned record is written in its own company, and the row is found
  // by its ID, which no other company's record has.
  const read = async <R extends QueryResultRow>(
    entity: Entity,
    recordId: string,
    columns: string,
    lock: string,
  ) =>
    (
      await client.query<R>(
        `SELECT ${columns}
           FROM north_star_module.${q(entity.physicalTableName)}
          WHERE ${HERE} AND ${q(entity.recordIdentity.column)} = $1 ${lock}`,
        [recordId],
      )
    ).rows[0];
  for (const { entityId, rule } of rules) {
    // From a line up to the record it belongs to.
    let at = write.entityId;
    let id: string | null = write.recordId;
    let creating = write.effectKind === 'createRecordEffect';
    // A new record starts in the first stage, which is never kept.
    if (at === entityId && creating) continue;
    while (at !== entityId && id !== null) {
      const line: CompiledKeptWhile['lines'][number] = rule.lines.find(
        (one) => one.entityId === at,
      )!;
      id = creating
        ? (write.relations[line.relationId] ?? null)
        : ((
            await read<{ parent: string | null }>(
              entityOf(at),
              id,
              `${linkOf(at, line.relationId)}::text AS parent`,
              '',
            )
          )?.parent ?? null);
      creating = false;
      at = line.parentEntityId;
    }
    // No such record: the write's own checks say that.
    if (id === null) continue;
    const own = entityOf(entityId);
    const record = await read<{ state: string | null; linked: string | null }>(
      own,
      id,
      `${stateOf(own, rule.stateFieldId)}::text AS state,
              ${linkOf(entityId, rule.relationId)}::text AS linked`,
      write.entityId === entityId ? 'FOR NO KEY UPDATE' : 'FOR SHARE',
    );
    if (!record || !rule.stateIds.includes(record.state ?? '')) continue;
    // Taken off the old one and put on the new one: either may be agreed.
    const linked = new Set([
      record.linked,
      ...(write.entityId === entityId &&
      write.linkSet?.relationId === rule.relationId
        ? [write.linkSet.target]
        : []),
    ]);
    const words = () => keptWhileWords(labels, entityId, rule);
    const other = entityOf(rule.linkedEntityId);
    for (const linkedId of linked) {
      if (linkedId === null) continue;
      let now: { state: string | null } | undefined;
      try {
        // Never waits: a step of the linked record's own action holds that one
        // and waits for this one, so waiting here would be a deadlock.
        now = await read<{ state: string | null }>(
          other,
          linkedId,
          `${stateOf(other, rule.linkedStateFieldId)}::text AS state`,
          'FOR SHARE NOWAIT',
        );
      } catch (error) {
        if ((error as { code?: unknown }).code === '55P03')
          throw refuse(KEPT_SENTENCES.busy(words()));
        throw error;
      }
      if (now && rule.linkedStateIds.includes(now.state ?? ''))
        throw refuse(KEPT_SENTENCES.refused(words()));
    }
  }
}
