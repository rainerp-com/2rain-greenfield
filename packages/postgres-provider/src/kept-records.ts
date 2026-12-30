/**
 * JOB-RIGHT-1: holds back a write of a record that stays as it was agreed
 * (`whileLinked` of `canonical-model/kept-records.ts`). Asked in the one place
 * every write of a record is prepared, under the record's own lock, with the
 * linked record held still: an Agree and an Archive at one moment cannot both
 * win.
 *
 * A move is judged by its result as well: the figures of the kept record are
 * read before the write and again once every value that follows it is written.
 * No list of actions says which ones are harmless.
 */
import type { PoolClient, QueryResultRow } from 'pg';

import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  KEPT_SENTENCES,
  figureLabels,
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
  /** The company the record is written in. An id is unique only there, so
   * every read and lock below carries it. */
  readonly company: () => Promise<string | null>;
  /** The move it makes, if it is one. */
  readonly move?:
    | {
        readonly transitionId: string;
        readonly from: string;
        readonly to: string;
      }
    | undefined;
  /** The platform keeping stored values current after the press itself was
   * judged (a total, a line that reads its header): no person's edit. */
  readonly follows: boolean;
}
/** A record that is kept, and the one it is kept for. */
export interface KeptRecord {
  readonly entityId: string;
  readonly rule: CompiledKeptWhile;
  readonly recordId: string;
  readonly linkedId: string;
  readonly company: string;
}
/** What the rule asks of the program around it. */
export interface KeptReads {
  /** The held figures, each by its id. */
  readonly figures: (kept: KeptRecord) => Promise<ReadonlyMap<string, string>>;
  /** Whether the person may open this very record there (OWN-NAMES-1). */
  readonly mayOpen: (
    linked: { readonly entityId: string; readonly recordId: string },
    company: string,
  ) => Promise<boolean>;
}
/** Asked once every value that follows the write is written. */
export type KeptAfter = () => Promise<void>;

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
  reads: KeptReads,
  refuse: (message: string) => Error,
): Promise<KeptAfter | null> {
  if (write.follows) return null;
  const { move } = write;
  const rules = keptRules(catalog).filter(({ entityId, rule }) =>
    entityId === write.entityId
      ? !move ||
        ((rule.stateIds.includes(move.from) ||
          rule.stateIds.includes(move.to)) &&
          !rule.transitionIds.includes(move.transitionId))
      : rule.lines.some((line) => line.entityId === write.entityId),
  );
  if (!rules.length) return null;
  const company = await write.company();
  // Both types belong to a company (the compiler's condition).
  if (company === null)
    throw new Error('a record that may be kept is written without a company');
  const compared: KeptAfter[] = [];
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
          WHERE ${HERE} AND ${q(entity.recordIdentity.column)} = $1
            AND ${q(entity.legalEntity!.column)} = $2::uuid ${lock}`,
        [recordId, company],
      )
    ).rows[0];
  for (const { entityId, rule } of rules) {
    /** The linked record where the rule holds, held still; else null. */
    const standing = async (linkedId: string) => {
      const other = entityOf(rule.linkedEntityId);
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
          throw refuse(
            KEPT_SENTENCES.busy(keptWhileWords(labels, entityId, rule)),
          );
        throw error;
      }
      // Another company's record is not there at all: the write's own check of
      // the link refuses it as an unknown one.
      return rule.linkedStateIds.includes(now?.state ?? '') ? now!.state : null;
    };
    const words = async (
      own: string | null,
      linked: string,
      recordId: string,
    ) =>
      keptWhileWords(labels, entityId, rule, {
        own,
        linked: (await reads.mayOpen(
          { entityId: rule.linkedEntityId, recordId },
          company,
        ))
          ? linked
          : null,
      });
    // From a line up to the record it belongs to.
    let at = write.entityId;
    let id: string | null = write.recordId;
    let creating = write.effectKind === 'createRecordEffect';
    const relinks =
      write.entityId === entityId &&
      write.linkSet?.relationId === rule.relationId;
    /** Taken off one record and put on another: either may be agreed. */
    const linked = new Set<string | null>();
    let kept = false;
    let own: string | null = null;
    if (at === entityId && creating) {
      // A new record starts in the first stage, which is never kept.
      if (rule.open) continue;
      linked.add(write.relations[rule.relationId] ?? null);
    } else {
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
      const type = entityOf(entityId);
      const record = await read<{
        state: string | null;
        linked: string | null;
      }>(
        type,
        id,
        `${stateOf(type, rule.stateFieldId)}::text AS state,
              ${linkOf(entityId, rule.relationId)}::text AS linked`,
        // Of two moves of its lines the second waits, and reads the figures the
        // first one left.
        write.entityId === entityId || move ? 'FOR NO KEY UPDATE' : 'FOR SHARE',
      );
      if (!record) continue;
      own = record.state;
      kept = rule.stateIds.includes(own ?? '');
      if (
        move &&
        (write.entityId !== entityId ||
          rule.stateIds.includes(move.from) === rule.stateIds.includes(move.to))
      ) {
        const { linked: linkedId } = record;
        const recordId = id;
        if (!kept || linkedId === null) continue;
        const figures = () =>
          reads.figures({ entityId, rule, recordId, linkedId, company });
        const before = await figures();
        if (before.size)
          compared.push(async () => {
            const after = await figures();
            const changed = [...before.keys()].filter(
              (one) => after.get(one) !== before.get(one),
            );
            if (!changed.length) return;
            const state = await standing(linkedId);
            if (state !== null)
              throw refuse(
                KEPT_SENTENCES.figures(
                  await words(record.state, state, linkedId),
                  figureLabels(labels, changed),
                ),
              );
          });
        continue;
      }
      // One that is not agreed itself may be written; what it may not do is
      // join or leave.
      if (!kept && !move && !(relinks && !rule.open)) continue;
      linked.add(record.linked);
      if (relinks) linked.add(write.linkSet!.target);
    }
    for (const linkedId of linked) {
      if (linkedId === null) continue;
      const state = await standing(linkedId);
      if (state === null) continue;
      const said = await words(own, state, linkedId);
      throw refuse(
        kept ? KEPT_SENTENCES.refused(said) : KEPT_SENTENCES.joins(said),
      );
    }
  }
  return compared.length
    ? async () => {
        for (const compare of compared) await compare();
      }
    : null;
}
