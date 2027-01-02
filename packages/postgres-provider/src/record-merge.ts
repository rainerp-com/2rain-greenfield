import type { Pool, PoolClient } from 'pg';

import { canonicalizeAndHash } from '@north-star/canonical-model';
import type { ChargeSoFar } from '../../canonical-model/src/billing-running-charge.js';
import { RUNNING_CHARGE_PAGE_LIMIT } from '../../canonical-model/src/surface-list.js';
import type { V6NormalizedApplicationPackage } from '../../canonical-model/src/schemas.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { DocumentPostingBinding } from '../../canonical-model/src/document-posting.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_POLICY_EVALUATOR_VERSION,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  parsePinnedOperationCatalog,
  requiresIssueReview,
  type RegisteredCapabilityOperationDefinition,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { documentStockBinding, readDocumentStock } from './document-stock.js';
import { readMergeCosts } from './document-stock-cost-inputs.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import {
  INVENTORY_POSTING_CAPABILITY_ID,
  INVENTORY_POSTING_CAPABILITY_VERSION,
  INVENTORY_POSTING_DEPENDENCY_SET_ROOT,
  PostgresInventoryPostingService,
} from './inventory-posting-service.js';
import { uuidV5 } from './linked-step-runner.js';
import {
  auditFieldId,
  ModuleRuntimeInterpreterError,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import {
  UNOPENABLE_RECORD,
  readRecordLabels,
  readableLabelFields,
  recordLabelFields,
} from './record-labels.js';
import type { chargesSoFar } from './charge-so-far.js';
import { creditsOwed, type CreditOwed } from './record-merge-credits.js';
import {
  ALIKE_GROUPS,
  readAlikeGroups,
  readSameName,
  SAME_READ,
} from './record-merge-alike.js';
import { billableTime, receivesWithoutBills } from './record-merge-owed.js';
import { lockForMerge } from './record-merge-lock.js';
import {
  eachOnce,
  finishedFamilies,
  judgeOwn,
  openReferences,
  type FamilyRow,
  type MergeRelease,
  type OpenReason,
  type OpenReference,
  type OwnLines,
} from './record-merge-references.js';
import {
  mergedInto,
  readMergeDocuments,
  runMerge,
  standingMerges,
  type MergeDocument,
  type MergeEntity,
} from './record-merge-state.js';
import { dueLeftBehind } from './due-merge.js';
import { mergePairs } from './record-merge-carry.js';
import {
  creditsOldSupplier,
  readMergeStock,
  type LaterReturns,
  type MergeStockGuard,
  type MergeStockPlan,
} from './record-merge-stock.js';
import { joinRecordWrites } from './record-writer-transaction.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { companyAccountHorizon } from './open-item-detail.js';
import type { TrustedActorEnvelopeIssuer } from './trust/trusted-actor-envelope.js';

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
  readonly shown: readonly (MergeSide & {
    /** What is open on a record that its own stage calls finished. */
    readonly why?: readonly OpenReason[];
  })[];
}
/** What the database itself refuses, in a closed set of codes. */
export type MergeGuard =
  | 'booking'
  | 'staffLink'
  | 'runningClock'
  | 'contactAccount'
  | 'connection'
  | 'agreedPrices'
  | 'taxProof'
  | 'ownCompany'
  | 'fixedAsset'
  | 'costWaits'
  | 'usedOpen'
  | 'held'
  | 'stockRight'
  | 'stockReviewed'
  | 'chargesUnread'
  | 'dueHistory'
  | MergeStockGuard;
export type MergeRefusal =
  | 'unavailable'
  | 'notFound'
  | 'sameRecord'
  | 'otherCompany'
  | 'archived'
  | 'keepArchived'
  | 'mergedElsewhere'
  | 'notAllowed'
  | 'changed'
  | 'stockPeriod'
  | 'stockReserved'
  | 'stockBooks'
  | 'stockApproval'
  | 'stockRefused'
  | 'stage';

/** What moves with the duplicate, for the preview. */
export interface MergeStockPreview {
  readonly quantity: string;
  readonly unitId: string;
  readonly locations: number;
  readonly values: readonly string[];
  readonly uncosted: string;
}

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
  /** Records with almost the same code; this record's own group first. */
  readonly alike: readonly (readonly MergeSide[])[];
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
      readonly stock: MergeStockPreview | null;
      /** What becomes of goods returned later on its old documents. */
      readonly laterReturns: LaterReturns | null;
      /** Received goods that this release has no bill for. */
      readonly receivedWithoutBill: boolean;
      /** Goods received from it can still go back, in a company where the
       * supplier's credit for them has to name it. */
      readonly creditNeedsRestore: boolean;
      /** RETURN-CREDIT-1: goods of finished records that came back from this
       * customer and are not credited yet. */
      readonly creditsOwed: readonly CreditOwed[];
      /** Its own lines, aliases and addresses, which stay with it. */
      readonly lines: readonly {
        readonly typeLabel: string;
        readonly count: number;
      }[];
      /** Only when nothing blocks: what the confirmation must carry back. */
      readonly confirmation: {
        readonly token: string;
        readonly digest: string;
        /** The person's confirmation of the stock posting, when stock moves. */
        readonly stockToken: string | null;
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

/** A part on goods to be put back that was merged into another one. */
export interface LandingPart {
  readonly from: string;
  readonly into: string;
}

/** ROLE-SHARED-2: whether a record of this name is there already. */
export type SameNameAnswer =
  | { readonly status: 'none' }
  | {
      readonly status: 'found';
      readonly records: readonly MergeSide[];
      readonly more: boolean;
    }
  /** It took too long, or could not be read: never "there is none". */
  | { readonly status: 'notMade' };

export interface RecordMergeGateway {
  /**
   * ROLE-SHARED-2: the records that are called the same as one that is about
   * to be saved, by the rule Merge finds duplicates with, and only those this
   * person can open and whose name or number they are shown.
   */
  sameName(
    view: RequestRuntimeView,
    asked: {
      readonly entityId: string;
      /** The new record's own id, or the one that is given another name. */
      readonly recordId: string;
      readonly company: string | null;
      readonly values: Readonly<Record<string, unknown>>;
    },
  ): Promise<SameNameAnswer>;
  /**
   * Goods put back on documents not posted yet that will come in as another
   * part, because theirs was merged away after the document was made. Only
   * for records the caller already shows to this person.
   */
  landing(
    view: RequestRuntimeView,
    documents: readonly {
      readonly entityId: string;
      readonly recordId: string;
      readonly company: string | null;
    }[],
  ): Promise<ReadonlyMap<string, readonly LandingPart[]>>;
  standing(
    view: RequestRuntimeView,
    entityId: string,
    recordId: string,
  ): Promise<RecordMergeStanding | null>;
  /** Whether this person may archive and edit records of the type there. */
  may(
    view: RequestRuntimeView,
    entityId: string,
    company: string | null,
  ): Promise<boolean>;
  /** The archive a merge is written by; null: the type is not merged. */
  archives(view: RequestRuntimeView, entityId: string): Promise<string | null>;
  /** The links of the type, and what its fields and links are called. */
  fields(
    view: RequestRuntimeView,
    entityId: string,
  ): Promise<{
    /** Each link of the type, and the type it leads to. */
    readonly links: ReadonlyMap<string, string>;
    readonly label: (id: string) => string;
  }>;
  preview(
    view: RequestRuntimeView,
    pair: MergePair,
  ): Promise<RecordMergeAnswer>;
  confirm(
    view: RequestRuntimeView,
    pair: MergePair & {
      readonly token: string;
      readonly digest: string;
      readonly stockToken?: string | null;
      readonly requestKey: string;
    },
  ): Promise<RecordMergeAnswer>;
}

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
const SHOWN = 5;
/** Finished records whose billed time one look works out. */
const CHARGED_RECORDS = 100;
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
  'booking.kindHasThings': 'booking',
  'merge.staffLink': 'staffLink',
  'merge.runningClock': 'runningClock',
  'merge.contactAccount': 'contactAccount',
  'merge.connection': 'connection',
  'merge.agreedPrices': 'agreedPrices',
  'merge.fixedAsset': 'fixedAsset',
  'stockFinish.stillWaits': 'costWaits',
  'goodsOdd.stillOpen': 'usedOpen',
  'merge.held': 'held',
};

/** The archive's own database guard, asked without archiving. */
async function databaseGuard(
  client: PoolClient,
  entityId: string,
  recordId: string,
  company: string | null,
): Promise<readonly MergeGuard[]> {
  await client.query("SELECT set_config('north_star.merging_record',$1,true)", [
    recordId,
  ]);
  await client.query('SAVEPOINT merge_guard');
  try {
    await client.query(
      'SELECT north_star_internal.require_record_archivable($1,$2,$3)',
      [entityId, recordId, company],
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

/** SALES-TAX-T5: a proof stays with its customer, so the next bill of the
 * record that stays would bear the tax without a word. */
async function proofGuard(
  client: PoolClient,
  entityId: string,
  recordId: string,
): Promise<readonly MergeGuard[]> {
  const { rows } = await client.query<{ stands: boolean }>(
    'SELECT north_star_internal.tax_proof_stands($1,$2) AS stands',
    [entityId, recordId],
  );
  return rows[0]!.stands ? ['taxProof'] : [];
}
/** INTERCO-BILL-1: a person said which record is which of our companies. It
 * stays with that record, so the next invoice to the one that stays would make
 * no bill without a word. */
async function ownCompanyGuard(
  client: PoolClient,
  entityId: string,
  recordId: string,
): Promise<readonly MergeGuard[]> {
  const { rows } = await client.query<{ stands: boolean }>(
    'SELECT north_star_internal.intercompany_party_stands($1,$2) AS stands',
    [entityId, recordId],
  );
  return rows[0]!.stands ? ['ownCompany'] : [];
}

/**
 * What the booking engine, the clock, the customer links, clocked time and a
 * supplier's credit still hold on records that are finished by their stage,
 * asked in one statement of the same database guard the archive runs through.
 */
async function liveOn(
  client: PoolClient,
  release: MergeRelease,
  rows: readonly FamilyRow[],
  /** Its own booking and clock are `databaseGuard`'s to say. */
  duplicateId: string,
): Promise<readonly OpenReference[]> {
  if (!rows.length) return [];
  const name = (value: string) =>
    client.query("SELECT set_config('north_star.merging_names',$1,true)", [
      value,
    ]);
  const names: object[] = rows.map((r) => ({ e: r.entityId, r: r.recordId }));
  for (const entity of release.storage.entities) {
    const ids = rows
      .filter((r) => r.entityId === entity.entityId)
      .map((r) => r.recordId);
    if (!ids.length) continue;
    for (const { text, values, approved } of billableTime(release, entity, ids))
      for (const row of (
        await client.query<{
          id: string;
          party: string | null;
          currency: string | null;
        }>(text, values)
      ).rows)
        names.push({
          e: entity.entityId,
          r: row.id,
          t: {
            party: row.party,
            currency: row.currency,
            ...(approved && {
              approved: approved.states,
              field: auditFieldId(approved.stateFieldId),
            }),
          },
        });
  }
  await client.query('SAVEPOINT merge_names');
  try {
    await name(JSON.stringify(names));
    // No record of its own: only the names are asked.
    await client.query(
      "SELECT north_star_internal.require_record_archivable('','00000000-0000-0000-0000-000000000000')",
    );
    await name('');
    await client.query('RELEASE SAVEPOINT merge_names');
    return [];
  } catch (error) {
    if (!(error instanceof Error) || error.message !== 'merge.namedLive')
      throw error;
    await client.query('ROLLBACK TO SAVEPOINT merge_names');
    await client.query('RELEASE SAVEPOINT merge_names');
    const holders = new Map(rows.map((r) => [r.recordId, r.holder]));
    return (
      JSON.parse((error as Error & { detail: string }).detail) as {
        readonly r: string;
        readonly why: OpenReason['kind'];
      }[]
    )
      .filter(
        ({ r, why }) =>
          r !== duplicateId ||
          !['out', 'booked', 'clock', 'held'].includes(why),
      )
      .map(({ r, why }) => ({ ...holders.get(r)!, why: [{ kind: why }] }));
  }
}

/** What the billing engine's answer for a finished record leaves open. */
export function chargeReasons(
  cell: ChargeSoFar | undefined,
): readonly OpenReason[] {
  if (cell?.status === 'refused' && cell.leaves)
    return cell.leaves === 'credit' ? [{ kind: 'overBilled' }] : [];
  // A record it cannot answer for is not finished; its own words say why.
  if (cell?.status !== 'charge')
    return [{ kind: 'unknown', ...(cell && { say: cell.reason }) }];
  return [
    ...(/^0+(?:\.0+)?$/u.test(cell.unbilled)
      ? []
      : [{ kind: 'unbilled' as const }]),
    // Nothing due YET is not billed: time still runs.
    ...(cell.running
      ? [{ kind: 'runs' as const, day: cell.running.nextBill }]
      : // Its time ended: only a credit can take that off now.
        cell.overBilled
        ? [{ kind: 'overBilled' as const }]
        : []),
  ];
}

interface MergePlan {
  readonly refusal: MergeRefusal | null;
  readonly company: string | null;
  readonly duplicate: StoredSide | undefined;
  readonly keep: StoredSide | undefined;
  readonly open: readonly OpenReference[];
  readonly guards: readonly MergeGuard[];
  readonly stock: MergeStockPlan | null;
  readonly laterReturns: LaterReturns | null;
  /** The duplicate and every finished record that names it, with their
   * lines: what a price rule may still charge. */
  readonly finished: readonly FamilyRow[];
  readonly lines: readonly OwnLines[];
}

/** One reading for the preview and, under both row locks, for the write. */
async function readPlan(
  client: PoolClient,
  view: RequestRuntimeView,
  release: MergeRelease,
  entity: MergeEntity,
  pair: MergePair,
  lock: boolean,
): Promise<MergePlan> {
  // Before anything is read: a writer that names the duplicate by its stored
  // id either committed already, and is seen below, or waits for this merge.
  if (lock) await lockForMerge(client, pair.duplicateId);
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
  const own = judged
    ? await judgeOwn(client, release, entity, pair.duplicateId)
    : { open: false, ids: [], family: [], lines: [] };
  const named = judged
    ? await finishedFamilies(client, release, entity, own.ids)
    : { rows: [], more: [] };
  const finished = [...own.family, ...named.rows];
  const stock = judged
    ? await readMergeStock(
        client,
        trustedContextForRequestRuntimeView(view),
        release,
        view.release.releaseId,
        entity,
        pair,
      )
    : null;
  const due = judged
    ? await dueLeftBehind(
        client,
        release.storage,
        view.projections.surface.payload,
        entity.entityId,
        pair.duplicateId,
        pair.keepId,
        duplicate!.company,
      )
    : [];
  return {
    refusal,
    company: duplicate?.company ?? null,
    duplicate,
    keep,
    open: judged
      ? [
          ...(own.open
            ? [
                {
                  entityId: entity.entityId,
                  recordId: pair.duplicateId,
                  company: duplicate!.company,
                },
              ]
            : []),
          ...(await openReferences(client, release, entity, own.ids)),
          ...named.more,
          ...(await liveOn(client, release, finished, pair.duplicateId)),
          ...stock!.open,
          ...due,
        ]
      : [],
    guards: judged
      ? [
          ...(await databaseGuard(
            client,
            entity.entityId,
            pair.duplicateId,
            duplicate!.company,
          )),
          ...(await proofGuard(client, entity.entityId, pair.duplicateId)),
          ...(await ownCompanyGuard(client, entity.entityId, pair.duplicateId)),
          ...stock!.guards,
          ...(due.length ? (['dueHistory'] as const) : []),
        ]
      : [],
    stock: stock?.plan ?? null,
    laterReturns: stock?.laterReturns ?? null,
    finished,
    lines: own.lines,
  };
}

/** What the person saw: both records at their revisions, and nothing open. */
const planDigest = (
  pair: MergePair,
  plan: MergePlan,
  stock: MergeStockPlan | null = plan.stock,
) =>
  canonicalizeAndHash({
    schema: 'northstar.record-merge/v1',
    entityId: pair.entityId,
    duplicate: [pair.duplicateId, plan.duplicate?.revision ?? null],
    keep: [pair.keepId, plan.keep?.revision ?? null],
    stock: stock && [stock.digest, stock.costDigest],
  }).contentHash;

/** The same, and the credits still owed that the page named: goods that came
 * back since are read before the yes. */
const seenDigest = (plan: string, credits: readonly CreditOwed[]) =>
  credits.length
    ? `${plan}.${
        canonicalizeAndHash({
          schema: 'northstar.record-merge-credits/v1',
          credits: credits.map((c) => [c.recordId, c.amount]),
        }).contentHash
      }`
    : plan;
const planPart = (digest: string) => digest.split('.')[0]!;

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
  readonly actorIssuer: TrustedActorEnvelopeIssuer;
  /** Without the approval issuer no stock can be moved. */
  readonly approvalPool?: Pool | undefined;
  readonly storageHash: (releaseId: string) => Promise<string>;
  readonly charges: ReturnType<typeof chargesSoFar>;
}): RecordMergeGateway {
  const { pool, operationGateway, mediation, queryGateway } = options;

  /**
   * The existing right to post stock by hand: the operation, and the grant the
   * kernel asks for again inside the posting's transaction.
   */
  const stockRight = (view: RequestRuntimeView, release: MergeRelease) => {
    const { permissions } =
      release.definition as V6NormalizedApplicationPackage;
    const operation = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).find(
      (op) =>
        op.lifecycle === 'active' &&
        op.confirmation === 'humanRequired' &&
        op.effect.kind === 'registeredCapabilityEffect' &&
        op.effect.capability.targetId === INVENTORY_POSTING_CAPABILITY_ID &&
        permissions.some(
          (p) =>
            p.permissionId === op.permissionId &&
            p.action === 'transition' &&
            p.resource.targetId.endsWith(':entity.inventory_transaction'),
        ),
    );
    const permission = permissions.find(
      (p) => p.permissionId === operation?.permissionId,
    );
    return operation && permission
      ? {
          operation,
          read: {
            permissionId: permission.permissionId,
            resourceId: permission.resource.targetId,
          },
        }
      : null;
  };

  /** What the stock confirmation binds: the exact lines and their cost. */
  const stockInput = (
    pair: MergePair,
    revision: number,
    stock: MergeStockPlan,
  ) => ({
    recordId: pair.duplicateId,
    expectedRevision: revision,
    arguments: {
      into: pair.keepId,
      company: stock.company,
      lineSetDigest: stock.digest,
      costDigest: stock.costDigest,
    },
  });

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

  const zoneOf = (view: RequestRuntimeView, company: string) =>
    withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) => (await companyAccountHorizon(client, company)).zone,
    ).catch(() => null);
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

  /** Probable duplicates, only the ones this person can open. */
  const alikeOf = async (
    view: RequestRuntimeView,
    entity: MergeEntity,
    recordId: string,
    company: string | null,
  ): Promise<readonly (readonly MergeSide[])[]> => {
    // Only what this person may read is compared: two records grouped by a
    // hidden code would tell them that the codes are nearly the same.
    const fields = await readableLabelFields(
      queryGateway,
      view,
      entity.entityId,
      recordId,
      company ?? '',
    );
    const groups = await read(view, (client) =>
      withModuleRuntimeRole(client, () =>
        readAlikeGroups(client, entity, fields, recordId),
      ),
    ).catch((error: unknown) => {
      // It took too long: the page goes without the list.
      if ((error as { code?: unknown }).code === '57014') return [];
      throw error;
    });
    const shown: (readonly MergeSide[])[] = [];
    for (const ids of groups) {
      if (shown.length === ALIKE_GROUPS) break;
      const names = await labels(view, entity.entityId, ids, company);
      const group = ids
        .map((id) => ({ recordId: id, label: names.get(id)! }))
        .filter((side) => side.label !== UNOPENABLE_RECORD);
      if (group.length > 1) shown.push(group);
    }
    return shown;
  };

  /**
   * Records in their last stage that a price rule bills by time: whether all
   * of it is on an invoice, and whether time alone can still add to it, is the
   * billing engine's own answer, read as this person. A record it cannot
   * answer for is not finished.
   */
  const unbilledTime = async (
    view: RequestRuntimeView,
    pair: MergePair,
    plan: MergePlan,
  ): Promise<{
    readonly open: readonly OpenReference[];
    readonly guards: readonly MergeGuard[];
  }> => {
    const quoteOf = (entityId: string) =>
      options.charges.quoteFor(view, entityId);
    // The duplicate's own stage already says that it is open.
    const own = plan.open.some(
      (one) => one.recordId === pair.duplicateId && !one.why,
    );
    const asked = plan.finished.filter(
      (row) =>
        quoteOf(row.entityId) !== null &&
        !(own && row.holder.recordId === pair.duplicateId),
    );
    // More than can be worked out in one look are not known to be billed.
    const open: OpenReference[] = asked
      .slice(CHARGED_RECORDS)
      .map(({ holder }) => ({ ...holder, why: [{ kind: 'unknown' }] }));
    let unread = false;
    const pages = new Map<string, FamilyRow[][]>();
    for (const one of asked.slice(0, CHARGED_RECORDS)) {
      const key = one.entityId + ' ' + (one.holder.company ?? '');
      const list = pages.get(key) ?? [[]];
      if (list.at(-1)!.length === RUNNING_CHARGE_PAGE_LIMIT) list.push([]);
      list.at(-1)!.push(one);
      pages.set(key, list);
    }
    for (const page of [...pages.values()].flat()) {
      const { entityId, holder } = page[0]!;
      const answer = await options.charges.read(view, {
        quoteQueryId: quoteOf(entityId)!,
        records: page,
        company: holder.company,
        finished: true,
      });
      if (answer.status === 'withheld') {
        unread = true;
        continue;
      }
      for (const one of page) {
        const why = chargeReasons(answer.cells[one.recordId]);
        if (why.length) open.push({ ...one.holder, why });
      }
    }
    return { open, guards: unread ? ['chargesUnread'] : [] };
  };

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
        readPlan(client, view, release, type.entity, pair, false),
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
    const input = {
      recordId: pair.duplicateId,
      expectedRevision: Number(plan.duplicate!.revision),
    };
    const { stock } = plan;
    const right = stock && stockRight(view, release);
    const guards: readonly MergeGuard[] =
      stock &&
      (!right ||
        !options.approvalPool ||
        (await operationGateway.previewTaskEligibility(
          view,
          [right.operation.operationId],
          stock.company,
        )) !== 'eligible')
        ? [...plan.guards, 'stockRight']
        : right && requiresIssueReview(view, right.operation.operationId)
          ? [...plan.guards, 'stockReviewed']
          : plan.guards;
    const time = await unbilledTime(view, pair, plan);
    const open = eachOnce([...plan.open, ...time.open]);
    const blocked = open.length > 0 || guards.length + time.guards.length > 0;
    const typeLabels = new Map<string, string>(
      (release.definition as V6NormalizedApplicationPackage).entities.map(
        (e) => [e.entityId, e.label],
      ),
    );
    const credits = await creditsOwed(
      pool,
      queryGateway,
      view,
      release.storage,
      { entityId: pair.entityId, recordId: pair.duplicateId },
      plan.finished,
    );
    return {
      kind: 'preview',
      typeLabel: type.label,
      company: plan.company,
      duplicate: {
        recordId: pair.duplicateId,
        label: names.get(pair.duplicateId)!,
      },
      keep: { recordId: pair.keepId, label: names.get(pair.keepId)! },
      blockers: await namedBlockers(view, release, open),
      guards: [...guards, ...time.guards],
      laterReturns: plan.laterReturns,
      receivedWithoutBill:
        plan.laterReturns !== null && receivesWithoutBills(release),
      creditNeedsRestore: await read(view, (client) =>
        withModuleRuntimeRole(client, () =>
          creditsOldSupplier(client, release, plan.finished),
        ),
      ),
      creditsOwed: credits,
      lines: plan.lines.map(({ entityId, count }) => ({
        typeLabel: typeLabels.get(entityId) ?? 'Line',
        count,
      })),
      stock: stock && {
        quantity: stock.quantity,
        unitId: stock.unitId,
        locations: stock.locations,
        values: stock.values,
        uncosted: stock.uncosted,
      },
      confirmation: blocked
        ? null
        : {
            token: await mediation.renderConfirmationGrant(
              view,
              mediation.issueOrdinaryGrant(view, type.archive, input),
            ),
            digest: seenDigest(planDigest(pair, plan), credits),
            stockToken:
              stock && right
                ? await mediation.renderConfirmationGrant(
                    view,
                    mediation.issueOrdinaryGrant(
                      view,
                      right.operation.operationId,
                      stockInput(pair, input.expectedRevision, stock),
                    ),
                  )
                : null,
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
    const definition = release.definition as V6NormalizedApplicationPackage;
    const groups: MergeBlockerGroup[] = [];
    for (const [entityId, records] of byType) {
      const shown: MergeBlockerGroup['shown'][number][] = [];
      for (const one of records.slice(0, SHOWN)) {
        const label = (
          await readRecordLabels(
            queryGateway,
            view,
            entityId,
            [one.recordId],
            one.company ?? '',
            false,
            definition.openItems?.find((item) => item.entityId === entityId)
              ?.numberFieldId,
          )
        ).get(one.recordId)!;
        if (label !== UNOPENABLE_RECORD)
          shown.push({
            recordId: one.recordId,
            label,
            ...(one.why && { why: one.why }),
          });
      }
      groups.push({
        entityId,
        typeLabel:
          definition.entities.find((e) => e.entityId === entityId)?.label ??
          'Record',
        count: records.length,
        shown,
      });
    }
    return groups;
  };

  /**
   * One transaction in the stock kernel: every line out of the duplicate and
   * into the part that stays, their opposite costs, then the archive.
   */
  const postStock = async (
    view: RequestRuntimeView,
    release: MergeRelease,
    pair: MergePair & {
      readonly stockToken?: string | null;
      readonly requestKey: string;
    },
    revision: number,
    stock: MergeStockPlan,
    names: { readonly duplicate: MergeSide; readonly keep: MergeSide },
    archive: () => Promise<unknown>,
  ) => {
    const { approvalPool } = options;
    const right = stockRight(view, release);
    const context = trustedContextForRequestRuntimeView(view);
    const token = pair.stockToken ?? null;
    if (!right || !approvalPool || !token)
      throw refusedWrite('unavailable', pair.duplicateId);
    await mediation.resolveConfirmationGrant(view, token);
    const confirmed = mediation.assertConfirmationGrant(
      view,
      right.operation,
      stockInput(pair, revision, stock),
      token,
    );
    const grantId = confirmed ?? uuidV5(pair.requestKey, 'merge-stock');
    const actor = await options.actorIssuer.issue(context);
    if (actor.actor.executionPrincipal.kind !== 'HUMAN')
      throw refusedWrite('unavailable', pair.duplicateId);
    const { operationId } = right.operation;
    const { releaseId } = view.release;
    await approvalPool.query(
      'SELECT platform.inventory_attest_document($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb)',
      [
        grantId,
        context.tenantId,
        context.environmentId,
        context.principalId,
        context.principalId,
        releaseId,
        view.pointer.fence,
        operationId,
        stock.company,
        pair.entityId,
        pair.duplicateId,
        revision,
        stock.digest,
        'UI',
        JSON.stringify({
          merge: { into: pair.keepId },
          costDigest: stock.costDigest,
          figuresDigest: stock.figuresDigest,
          ...(stock.stockJournal ? { stockJournal: true } : {}),
          lineEntity: pair.entityId,
          lines: stock.lines.map(
            ({ id, itemId, locationId, unitId, quantity }) => ({
              id,
              itemId,
              locationId,
              unitId,
              quantity,
            }),
          ),
        }),
      ],
    );
    const kernel = new PostgresInventoryPostingService(
      pool,
      {
        capabilityId: INVENTORY_POSTING_CAPABILITY_ID,
        capabilityVersion: INVENTORY_POSTING_CAPABILITY_VERSION,
        dependencySetRoot: INVENTORY_POSTING_DEPENDENCY_SET_ROOT,
        releaseContentHash: view.release.contentHash,
        releaseId,
        releaseOperations: view.projections.operation.payload,
        storageTarget: release.storage,
        storageTargetContentHash: await options.storageHash(releaseId),
      },
      { currentInstant: () => new Date().toISOString() },
    );
    await kernel.postMerge(context, actor, {
      ...view.pointer,
      entityId: pair.entityId,
      duplicateId: pair.duplicateId,
      revision,
      company: stock.company,
      transactionId: stock.transactionId,
      lines: stock.lines,
      narrative: (
        'Merged ' +
        names.duplicate.label +
        ' into ' +
        names.keep.label
      ).slice(0, 1000),
      digest: stock.digest,
      costDigest: stock.costDigest,
      operationId,
      grantId,
      humanId: context.principalId,
      releaseId,
      channel: 'UI',
      idempotencyKey: pair.requestKey,
      authorization: {
        decision: 'ALLOW',
        policyVersion: view.entryPolicyVersion,
        evaluatorVersion: SEMANTIC_OPERATION_POLICY_EVALUATOR_VERSION,
      },
      reads: [right.read, ...stock.dependencies.reads],
      costs: (client, proposed) =>
        readMergeCosts(
          client,
          release.storage,
          context,
          stock.dependencies,
          stock.company,
          proposed,
          releaseId,
          mergePairs(stock.lines),
        ),
      archive: async (client) => {
        await joinRecordWrites(pool, context, client, archive);
      },
    });
  };

  return Object.freeze({
    async sameName(
      view: RequestRuntimeView,
      asked: Parameters<RecordMergeGateway['sameName']>[1],
    ): Promise<SameNameAnswer> {
      const { entityId, recordId, company, values } = asked;
      const text = (fieldId: string | undefined) => {
        const value = fieldId === undefined ? undefined : values[fieldId];
        return typeof value === 'string' && value.trim() ? value : null;
      };
      try {
        const declared = recordLabelFields(view as never, entityId);
        const fields = {
          code: declared.code,
          title: declared.title ?? declared.name,
        };
        const typed = { code: text(fields.code), title: text(fields.title) };
        const type =
          UUID.test(recordId) && (typed.code ?? typed.title) !== null
            ? typeOf(
                view,
                await options.release(view.release.releaseId),
                entityId,
              )
            : null;
        if (!type) return { status: 'none' };
        const found = await read(view, (client) =>
          withModuleRuntimeRole(client, () =>
            readSameName(client, type.entity, fields, typed, recordId, company),
          ),
        );
        const records: MergeSide[] = [];
        for (const { id, kinds } of found) {
          if (records.length > SHOWN) break;
          // That a hidden number is the same is told to nobody.
          const shown = await readableLabelFields(
            queryGateway,
            view as never,
            entityId,
            id,
            company ?? '',
          );
          if (
            !(kinds.includes('code') && shown.code) &&
            !(
              kinds.includes('name') &&
              (declared.title ? shown.title : shown.name)
            )
          )
            continue;
          records.push({
            recordId: id,
            label: (await labels(view, entityId, [id], company)).get(id)!,
          });
        }
        return records.length
          ? {
              status: 'found',
              records: records.slice(0, SHOWN),
              more: records.length > SHOWN,
            }
          : // What was read may have kept others back that could be shown.
            { status: found.length === SAME_READ ? 'notMade' : 'none' };
      } catch {
        return { status: 'notMade' };
      }
    },
    async landing(
      view: RequestRuntimeView,
      documents: Parameters<RecordMergeGateway['landing']>[1],
    ) {
      const found = new Map<string, readonly LandingPart[]>();
      const catalog = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      );
      const returns = new Map(
        catalog.flatMap((op) => {
          const posting = DocumentPostingBinding.safeParse(
            'documentPosting' in op ? op.documentPosting : undefined,
          );
          return posting.success &&
            'effect' in posting.data &&
            !('custody' in posting.data) &&
            posting.data.effect === 'return' &&
            op.effect.kind === 'registeredCapabilityEffect'
            ? [
                [
                  posting.data.header.entity,
                  op as RegisteredCapabilityOperationDefinition,
                ] as const,
              ]
            : [];
        }),
      );
      for (const { entityId, recordId, company } of documents) {
        const operation = returns.get(entityId);
        if (!operation || !company || !UUID.test(recordId)) continue;
        const { storage } = await options.release(view.release.releaseId);
        const binding = documentStockBinding(storage, operation);
        const item = binding.item.target.entityId;
        const leads = await read(view, async (client) => {
          const { state, lines } = await withModuleRuntimeRole(client, () =>
            readDocumentStock(
              client,
              trustedContextForRequestRuntimeView(view),
              binding,
              company,
              recordId,
              false,
            ),
          );
          return state === binding.block.state.to
            ? new Map<string, string>()
            : mergedInto(
                client,
                storage,
                item,
                [...new Set(lines.map((line) => line.itemId))],
                (run) => withModuleRuntimeRole(client, run),
              );
        }).catch((error: unknown) => {
          // A document that is not complete yet has nothing to land.
          if (error instanceof InventoryPostingError)
            return new Map<string, string>();
          throw error;
        });
        if (!leads.size) continue;
        const names = await labels(view, item, [...leads].flat(), company);
        found.set(
          recordId,
          [...leads].map(([from, into]) => ({
            from: names.get(from)!,
            into: names.get(into)!,
          })),
        );
      }
      return found;
    },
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
      const may = !side.archived && (await mayMerge(view, type, side.company));
      return {
        typeLabel: type.label,
        company: side.company,
        zone:
          side.company && (into || from.length)
            ? await zoneOf(view, side.company)
            : null,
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
        mayMerge: may,
        alike: may
          ? await alikeOf(view, type.entity, recordId, side.company)
          : [],
      };
    },
    async may(
      view: RequestRuntimeView,
      entityId: string,
      company: string | null,
    ) {
      const release = await options.release(view.release.releaseId);
      const type = typeOf(view, release, entityId);
      return type !== null && mayMerge(view, type, company);
    },
    async archives(view: RequestRuntimeView, entityId: string) {
      const release = await options.release(view.release.releaseId);
      return typeOf(view, release, entityId)?.archive ?? null;
    },
    async fields(view: RequestRuntimeView, entityId: string) {
      const { definition } = await options.release(view.release.releaseId);
      const { entities, fields, relations } =
        definition as V6NormalizedApplicationPackage;
      const links = relations.filter(
        (one) =>
          one.lifecycle !== 'retired' &&
          one.ownership === 'reference' &&
          one.sourceEntity.targetId === entityId,
      );
      const target = new Map<string, string>(
        links.map((one) => [one.relationId, one.targetEntity.targetId]),
      );
      return {
        links: target,
        label: (id: string) =>
          fields.find(({ fieldId }) => fieldId === id)?.label ??
          entities.find((one) => one.entityId === target.get(id))?.label ??
          'Link',
      };
    },
    preview,
    async confirm(
      view: RequestRuntimeView,
      pair: MergePair & {
        readonly token: string;
        readonly digest: string;
        readonly stockToken?: string | null;
        readonly requestKey: string;
      },
    ): Promise<RecordMergeAnswer> {
      const now = await preview(view, pair);
      // A second press, or another person's, finds it done.
      if (now.kind !== 'preview' || !now.confirmation) return now;
      if (
        now.confirmation.digest !== pair.digest ||
        !UUID.test(pair.requestKey)
      )
        return { kind: 'refused', reason: 'changed' };
      const release = await options.release(view.release.releaseId);
      const type = typeOf(view, release, pair.entityId)!;
      const plan = await read(view, (client) =>
        withModuleRuntimeRole(client, () =>
          readPlan(client, view, release, type.entity, pair, false),
        ),
      );
      if (plan.refusal || planDigest(pair, plan) !== planPart(pair.digest))
        return { kind: 'refused', reason: 'changed' };
      const revision = Number(plan.duplicate!.revision);
      await mediation.resolveConfirmationGrant(view, pair.token);
      const { stock } = plan;
      /** Under both row locks, in the write's own transaction. */
      const prepare = async (
        client: PoolClient,
        storage: StorageTargetPayloadV1,
      ) => {
        const entity = storage.entities.find(
          (e) => e.entityId === pair.entityId,
        );
        if (!entity) throw refusedWrite('unavailable', pair.duplicateId);
        const locked = await readPlan(
          client,
          view,
          { ...release, storage },
          entity,
          pair,
          true,
        );
        if (locked.refusal)
          throw refusedWrite(locked.refusal, pair.duplicateId);
        // The reviewed stock has left by now; any other stock arrived since.
        if (locked.open.length || locked.guards.length || locked.stock)
          throw refusedWrite('open', pair.duplicateId);
        if (planDigest(pair, locked, stock) !== planPart(pair.digest))
          throw refusedWrite('changed', pair.duplicateId);
      };
      const archive = () =>
        runMerge(
          {
            entityId: pair.entityId,
            recordId: pair.duplicateId,
            into: pair.keepId,
            stockTransactionId: stock?.transactionId ?? null,
            prepare,
            checked: false,
          },
          () =>
            operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: type.archive,
                input: {
                  recordId: pair.duplicateId,
                  expectedRevision: revision,
                },
                confirmationGrant: pair.token,
                idempotencyKey: pair.requestKey,
              },
              mediation.issueInvocation(view, 'UI', now.company),
            ),
        );
      try {
        if (stock)
          await postStock(view, release, pair, revision, stock, now, archive);
        else await archive();
      } catch (error) {
        // Whatever changed meanwhile is shown as it is now, or raised.
        const after = await preview(view, pair);
        if (after.kind !== 'preview' || !after.confirmation) return after;
        const reason = stockRefusal(error);
        if (reason) return { kind: 'refused', reason };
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

/** A refusal of the write in this page's words; null raises it. */
function stockRefusal(error: unknown): MergeRefusal | null {
  for (let e: unknown = error, depth = 0; e && depth < 4; depth++) {
    if (e instanceof ModuleRuntimeInterpreterError)
      return e.code === 'MODULE_OPERATION_PRECONDITION_REFUSED'
        ? 'stage'
        : e.code === 'MODULE_MERGE_REFUSED' ||
            e.code === 'MODULE_REVISION_CONFLICT'
          ? 'changed'
          : null;
    const { code, message } = e as { code?: unknown; message?: unknown };
    if (typeof message === 'string' && message.includes('stockAccounting.'))
      return 'stockBooks';
    if (e instanceof InventoryPostingError)
      switch (code) {
        case 'INVENTORY_PERIOD_CLOSED':
          return 'stockPeriod';
        case 'INVENTORY_NEGATIVE_STOCK_REJECTED':
          return 'stockReserved';
        case 'INVENTORY_ADJUSTMENT_APPROVAL_REQUIRED':
          return 'stockApproval';
        case 'INVENTORY_DOCUMENT_REVIEW_CHANGED':
          return 'changed';
        default:
          return 'stockRefused';
      }
    e = (e as { cause?: unknown }).cause;
  }
  return null;
}
