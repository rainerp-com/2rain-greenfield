import type { Pool, PoolClient } from 'pg';

import { canonicalizeAndHash } from '@north-star/canonical-model';
import type { V6NormalizedApplicationPackage } from '../../canonical-model/src/schemas.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  parsePinnedOperationCatalog,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import {
  ModuleRuntimeInterpreterError,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { UNOPENABLE_RECORD, readRecordLabels } from './record-labels.js';
import {
  openReferences,
  type MergeRelease,
  type OpenReference,
} from './record-merge-references.js';
import {
  readMergeDocuments,
  runMerge,
  standingMerges,
  type MergeDocument,
  type MergeEntity,
} from './record-merge-state.js';
import { withTrustedRequestTransaction } from './request-context.js';

/**
 * MERGE-RECORDS-1 (docs/design-notes/MERGE-RECORDS.md): one duplicate record
 * becomes another of the same type. The write is the duplicate's own archive,
 * through the operation gateway with its permission, confirmation and audit;
 * this service decides whether it may happen and says why not.
 */
export interface MergeSide {
  readonly recordId: string;
  readonly label: string;
}
export interface MergeBlockerGroup {
  readonly typeLabel: string;
  readonly entityId: string;
  readonly count: number;
  /** Records of this type the person may open, the first few. */
  readonly shown: readonly MergeSide[];
}
/** What the database itself refuses, in a closed set of codes. */
export type MergeGuard =
  | 'booking'
  | 'staffLink'
  | 'runningClock'
  | 'contactAccount'
  | 'connection'
  | 'agreedPrices';
export type MergeRefusal =
  | 'unavailable'
  | 'notFound'
  | 'sameRecord'
  | 'otherCompany'
  | 'archived'
  | 'keepArchived'
  | 'mergedElsewhere'
  | 'notAllowed'
  | 'changed';

export interface RecordMergeStanding {
  readonly typeLabel: string;
  readonly record: MergeSide & { readonly archived: boolean };
  readonly company: string | null;
  /** Set when this record was merged away. */
  readonly into:
    (MergeSide & { readonly at: string; readonly stockMoved: boolean }) | null;
  /** The duplicates merged into this record, newest first. */
  readonly from: readonly (MergeSide & { readonly at: string })[];
  readonly mayMerge: boolean;
}

export type RecordMergeAnswer =
  | { readonly kind: 'refused'; readonly reason: MergeRefusal }
  | {
      readonly kind: 'preview';
      readonly typeLabel: string;
      readonly company: string | null;
      readonly duplicate: MergeSide;
      readonly keep: MergeSide;
      readonly blockers: readonly MergeBlockerGroup[];
      readonly guards: readonly MergeGuard[];
      /** Only when nothing blocks: what the confirmation must carry back. */
      readonly confirmation: {
        readonly token: string;
        readonly digest: string;
      } | null;
    }
  | {
      readonly kind: 'merged';
      readonly typeLabel: string;
      readonly company: string | null;
      readonly duplicate: MergeSide;
      readonly keep: MergeSide;
      readonly stockMoved: boolean;
    };

export interface MergePair {
  readonly entityId: string;
  readonly duplicateId: string;
  readonly keepId: string;
}

export interface RecordMergeGateway {
  standing(
    view: RequestRuntimeView,
    entityId: string,
    recordId: string,
  ): Promise<RecordMergeStanding | null>;
  preview(
    view: RequestRuntimeView,
    pair: MergePair,
  ): Promise<RecordMergeAnswer>;
  confirm(
    view: RequestRuntimeView,
    pair: MergePair & {
      readonly token: string;
      readonly digest: string;
      readonly requestKey: string;
    },
  ): Promise<RecordMergeAnswer>;
}

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
const SHOWN = 5;
const quoted = (name: string) => '"' + name.replaceAll('"', '""') + '"';

interface StoredSide {
  readonly recordId: string;
  readonly revision: string;
  readonly archived: boolean;
  readonly company: string | null;
}

/** Both rows, in id order so two opposite merges cannot wait on each other. */
async function readSides(
  client: PoolClient,
  entity: MergeEntity,
  ids: readonly string[],
  lock: boolean,
): Promise<ReadonlyMap<string, StoredSide>> {
  const id = quoted(entity.recordIdentity.column);
  const { rows } = await client.query<StoredSide>(
    [
      'SELECT ' + id + '::text AS "recordId",',
      quoted(entity.optimisticRevision.column) + '::text AS revision,',
      quoted(entity.archive.archivedAtColumn) + ' IS NOT NULL AS archived,',
      (entity.legalEntity
        ? quoted(entity.legalEntity.column) + '::text'
        : 'NULL::text') + ' AS company',
      'FROM north_star_module.' + quoted(entity.physicalTableName),
      'WHERE ' + id + ' = ANY($1::uuid[]) ORDER BY ' + id,
      lock ? 'FOR NO KEY UPDATE' : '',
    ].join(' '),
    [ids],
  );
  return new Map(rows.map((row) => [row.recordId, row]));
}

const GUARDS: Readonly<Record<string, MergeGuard>> = {
  'booking.activeAllocation': 'booking',
  'booking.classMemberActive': 'booking',
  'merge.staffLink': 'staffLink',
  'merge.runningClock': 'runningClock',
  'merge.contactAccount': 'contactAccount',
  'merge.connection': 'connection',
  'merge.agreedPrices': 'agreedPrices',
};

/** The archive's own database guard, asked without archiving. */
async function databaseGuard(
  client: PoolClient,
  entityId: string,
  recordId: string,
): Promise<readonly MergeGuard[]> {
  await client.query("SELECT set_config('north_star.merging_record',$1,true)", [
    recordId,
  ]);
  await client.query('SAVEPOINT merge_guard');
  try {
    await client.query(
      'SELECT north_star_internal.require_record_archivable($1,$2)',
      [entityId, recordId],
    );
    await client.query('RELEASE SAVEPOINT merge_guard');
    return [];
  } catch (error) {
    const guard = error instanceof Error ? GUARDS[error.message] : undefined;
    if (!guard) throw error;
    await client.query('ROLLBACK TO SAVEPOINT merge_guard');
    await client.query('RELEASE SAVEPOINT merge_guard');
    return [guard];
  }
}

interface MergePlan {
  readonly refusal: MergeRefusal | null;
  readonly company: string | null;
  readonly duplicate: StoredSide | undefined;
  readonly keep: StoredSide | undefined;
  readonly open: readonly OpenReference[];
  readonly guards: readonly MergeGuard[];
}

/** One reading for the preview and, under both row locks, for the write. */
async function readPlan(
  client: PoolClient,
  release: MergeRelease,
  entity: MergeEntity,
  pair: MergePair,
  lock: boolean,
): Promise<MergePlan> {
  const sides = await readSides(
    client,
    entity,
    [pair.duplicateId, pair.keepId],
    lock,
  );
  const duplicate = sides.get(pair.duplicateId);
  const keep = sides.get(pair.keepId);
  const refusal: MergeRefusal | null =
    !duplicate || !keep
      ? 'notFound'
      : duplicate.recordId === keep.recordId
        ? 'sameRecord'
        : duplicate.company !== keep.company
          ? 'otherCompany'
          : duplicate.archived
            ? 'archived'
            : keep.archived
              ? 'keepArchived'
              : null;
  const judged = refusal === null;
  return {
    refusal,
    company: duplicate?.company ?? null,
    duplicate,
    keep,
    open: judged
      ? await openReferences(client, release, entity, pair.duplicateId)
      : [],
    guards: judged
      ? await databaseGuard(client, entity.entityId, pair.duplicateId)
      : [],
  };
}

/** What the person saw: both records at their revisions, and nothing open. */
const planDigest = (pair: MergePair, plan: MergePlan) =>
  canonicalizeAndHash({
    schema: 'northstar.record-merge/v1',
    entityId: pair.entityId,
    duplicate: [pair.duplicateId, plan.duplicate?.revision ?? null],
    keep: [pair.keepId, plan.keep?.revision ?? null],
  }).contentHash;

const refusedWrite = (message: string, recordId: string) =>
  new ModuleRuntimeInterpreterError('MODULE_MERGE_REFUSED', message, recordId);

export function createRecordMergeGateway(options: {
  readonly pool: Pool;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'invoke' | 'previewTaskEligibility'
  >;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly queryGateway: SemanticQueryGateway;
  readonly release: (releaseId: string) => Promise<MergeRelease>;
}): RecordMergeGateway {
  const { pool, operationGateway, mediation, queryGateway } = options;

  /** The type, when it can be archived and edited by its own operations. */
  const typeOf = (
    view: RequestRuntimeView,
    release: MergeRelease,
    entityId: string,
  ) => {
    const entity = release.storage.entities.find(
      (e) => e.entityId === entityId && e.lifecycle === 'active',
    );
    const catalog = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    );
    const operation = (kind: 'archiveRecordEffect' | 'updateRecordEffect') =>
      catalog.find(
        (op) =>
          op.lifecycle === 'active' &&
          op.effect.kind === kind &&
          op.effect.entity.targetId === entityId,
      )?.operationId;
    const archive = operation('archiveRecordEffect');
    const update = operation('updateRecordEffect');
    // A line, an address or a role belongs to its record: merge the record.
    const child = release.storage.relations.some(
      (r) =>
        r.sourceEntityId === entityId && r.ownership === 'parentScopedChild',
    );
    const label = (
      release.definition as V6NormalizedApplicationPackage
    ).entities.find((e) => e.entityId === entityId)?.label;
    return entity && !entity.legalEntityMaster && archive && update && !child
      ? { entity, archive, update, label: label ?? 'Record' }
      : null;
  };

  const read = <T>(
    view: RequestRuntimeView,
    run: (client: PoolClient) => Promise<T>,
  ) =>
    withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      run,
      'read committed',
    );

  const labels = async (
    view: RequestRuntimeView,
    entityId: string,
    ids: readonly string[],
    company: string | null,
  ) => readRecordLabels(queryGateway, view, entityId, ids, company ?? '', true);

  const standingOf = async (
    view: RequestRuntimeView,
    entity: MergeEntity,
    recordId: string,
  ) =>
    read(view, async (client) => {
      const documents = await readMergeDocuments(client, entity.entityId);
      return withModuleRuntimeRole(client, async () => {
        const side = (await readSides(client, entity, [recordId], false)).get(
          recordId,
        );
        const merges = await standingMerges(client, entity, documents);
        return {
          side,
          into: merges.find((m) => m.source === recordId) ?? null,
          from: merges
            .filter((m) => m.target === recordId)
            .sort((a, b) => (a.at < b.at ? 1 : -1)),
        };
      });
    });

  const merged = async (
    view: RequestRuntimeView,
    entity: MergeEntity,
    typeLabel: string,
    duplicateId: string,
    company: string | null,
    into: MergeDocument,
  ): Promise<RecordMergeAnswer> => {
    const names = await labels(
      view,
      entity.entityId,
      [duplicateId, into.target],
      company,
    );
    return {
      kind: 'merged',
      typeLabel,
      company,
      duplicate: { recordId: duplicateId, label: names.get(duplicateId)! },
      keep: { recordId: into.target, label: names.get(into.target)! },
      stockMoved: into.stockTransactionId !== null,
    };
  };

  const mayMerge = async (
    view: RequestRuntimeView,
    type: NonNullable<ReturnType<typeof typeOf>>,
    company: string | null,
  ) =>
    (await operationGateway.previewTaskEligibility(
      view,
      [type.archive, type.update],
      company,
    )) === 'eligible';

  const preview = async (
    view: RequestRuntimeView,
    pair: MergePair,
  ): Promise<RecordMergeAnswer> => {
    const release = await options.release(view.release.releaseId);
    const type = typeOf(view, release, pair.entityId);
    if (!type || !UUID.test(pair.duplicateId) || !UUID.test(pair.keepId))
      return { kind: 'refused', reason: 'unavailable' };
    const plan = await read(view, (client) =>
      withModuleRuntimeRole(client, () =>
        readPlan(client, release, type.entity, pair, false),
      ),
    );
    if (plan.refusal === 'notFound')
      return { kind: 'refused', reason: 'notFound' };
    // A record of a company the person does not work in is not described.
    if (!(await mayMerge(view, type, plan.company)))
      return { kind: 'refused', reason: 'notAllowed' };
    if (plan.refusal) {
      const { into } = await standingOf(view, type.entity, pair.duplicateId);
      if (into?.target === pair.keepId)
        return merged(
          view,
          type.entity,
          type.label,
          pair.duplicateId,
          plan.company,
          into,
        );
      return {
        kind: 'refused',
        reason: into ? 'mergedElsewhere' : plan.refusal,
      };
    }
    const names = await labels(
      view,
      pair.entityId,
      [pair.duplicateId, pair.keepId],
      plan.company,
    );
    const blocked = plan.open.length > 0 || plan.guards.length > 0;
    const input = {
      recordId: pair.duplicateId,
      expectedRevision: Number(plan.duplicate!.revision),
    };
    return {
      kind: 'preview',
      typeLabel: type.label,
      company: plan.company,
      duplicate: {
        recordId: pair.duplicateId,
        label: names.get(pair.duplicateId)!,
      },
      keep: { recordId: pair.keepId, label: names.get(pair.keepId)! },
      blockers: await namedBlockers(view, release, plan.open),
      guards: plan.guards,
      confirmation: blocked
        ? null
        : {
            token: await mediation.renderConfirmationGrant(
              view,
              mediation.issueOrdinaryGrant(view, type.archive, input),
            ),
            digest: planDigest(pair, plan),
          },
    };
  };

  /** Grouped by type; a record the person may not open is only counted. */
  const namedBlockers = async (
    view: RequestRuntimeView,
    release: MergeRelease,
    open: readonly OpenReference[],
  ): Promise<readonly MergeBlockerGroup[]> => {
    const byType = new Map<string, OpenReference[]>();
    for (const one of open)
      byType.set(one.entityId, [...(byType.get(one.entityId) ?? []), one]);
    const groups: MergeBlockerGroup[] = [];
    for (const [entityId, records] of byType) {
      const shown: MergeSide[] = [];
      for (const one of records.slice(0, SHOWN)) {
        const label = (
          await readRecordLabels(
            queryGateway,
            view,
            entityId,
            [one.recordId],
            one.company ?? '',
          )
        ).get(one.recordId)!;
        if (label !== UNOPENABLE_RECORD)
          shown.push({ recordId: one.recordId, label });
      }
      groups.push({
        entityId,
        typeLabel:
          (release.definition as V6NormalizedApplicationPackage).entities.find(
            (e) => e.entityId === entityId,
          )?.label ?? 'Record',
        count: records.length,
        shown,
      });
    }
    return groups;
  };

  return Object.freeze({
    async standing(
      view: RequestRuntimeView,
      entityId: string,
      recordId: string,
    ) {
      const release = await options.release(view.release.releaseId);
      const type = typeOf(view, release, entityId);
      if (!type || !UUID.test(recordId)) return null;
      const { side, into, from } = await standingOf(
        view,
        type.entity,
        recordId,
      );
      if (!side) return null;
      const names = await labels(
        view,
        entityId,
        [
          recordId,
          ...(into ? [into.target] : []),
          ...from.map((m) => m.source),
        ],
        side.company,
      );
      // The person cannot open this record: nothing is said about it.
      if (names.get(recordId) === UNOPENABLE_RECORD) return null;
      return {
        typeLabel: type.label,
        company: side.company,
        record: {
          recordId,
          label: names.get(recordId)!,
          archived: side.archived,
        },
        into: into && {
          recordId: into.target,
          label: names.get(into.target)!,
          at: into.at,
          stockMoved: into.stockTransactionId !== null,
        },
        from: from.map((m) => ({
          recordId: m.source,
          label: names.get(m.source)!,
          at: m.at,
        })),
        mayMerge: !side.archived && (await mayMerge(view, type, side.company)),
      };
    },
    preview,
    async confirm(
      view: RequestRuntimeView,
      pair: MergePair & {
        readonly token: string;
        readonly digest: string;
        readonly requestKey: string;
      },
    ): Promise<RecordMergeAnswer> {
      const now = await preview(view, pair);
      // A second press, or another person's, finds it done.
      if (now.kind !== 'preview') return now;
      if (!now.confirmation) return now;
      if (
        now.confirmation.digest !== pair.digest ||
        !UUID.test(pair.requestKey)
      )
        return { kind: 'refused', reason: 'changed' };
      const release = await options.release(view.release.releaseId);
      const type = typeOf(view, release, pair.entityId)!;
      await mediation.resolveConfirmationGrant(view, pair.token);
      const prepare = async (
        client: PoolClient,
        storage: StorageTargetPayloadV1,
      ) => {
        const entity = storage.entities.find(
          (e) => e.entityId === pair.entityId,
        );
        if (!entity) throw refusedWrite('unavailable', pair.duplicateId);
        const plan = await readPlan(
          client,
          { ...release, storage },
          entity,
          pair,
          true,
        );
        if (plan.refusal) throw refusedWrite(plan.refusal, pair.duplicateId);
        if (plan.open.length || plan.guards.length)
          throw refusedWrite('open', pair.duplicateId);
        if (planDigest(pair, plan) !== pair.digest)
          throw refusedWrite('changed', pair.duplicateId);
      };
      const expectedRevision = await read(view, (client) =>
        withModuleRuntimeRole(client, async () =>
          Number(
            (
              await readSides(client, type.entity, [pair.duplicateId], false)
            ).get(pair.duplicateId)?.revision ?? 0,
          ),
        ),
      );
      try {
        await runMerge(
          {
            entityId: pair.entityId,
            recordId: pair.duplicateId,
            into: pair.keepId,
            stockTransactionId: null,
            prepare,
            checked: false,
          },
          () =>
            operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: type.archive,
                input: { recordId: pair.duplicateId, expectedRevision },
                confirmationGrant: pair.token,
                idempotencyKey: pair.requestKey,
              },
              mediation.issueInvocation(view, 'UI', now.company),
            ),
        );
      } catch (error) {
        // Whatever changed meanwhile is shown as it is now, or raised.
        const after = await preview(view, pair);
        if (after.kind === 'merged' || after.kind === 'refused') return after;
        if (!after.confirmation) return after;
        if (
          error instanceof ModuleRuntimeInterpreterError &&
          (error.code === 'MODULE_MERGE_REFUSED' ||
            error.code === 'MODULE_REVISION_CONFLICT')
        )
          return { kind: 'refused', reason: 'changed' };
        throw error;
      }
      const { into } = await standingOf(view, type.entity, pair.duplicateId);
      return into
        ? merged(
            view,
            type.entity,
            type.label,
            pair.duplicateId,
            now.company,
            into,
          )
        : { kind: 'refused', reason: 'changed' };
    },
  });
}
