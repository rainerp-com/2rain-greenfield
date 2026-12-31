import { stockSendBackMembers } from '../../canonical-model/src/inventory-document-posting.js';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import {
  assertTrustedRequestContext,
  type TrustedRequestContext,
} from '@north-star/runtime';
import type { Pool, PoolClient } from 'pg';

import { canonicalStockTrackingNumber } from '../../canonical-model/src/stock-tracking.js';

import {
  aggregateGenerationLockKey,
  expectedAggregateAnchorIntegrity,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { receiptBinding } from './goods-receipt.js';
import { reconcileReceivedQuantities } from './received-quantity-projection.js';
import { shippingOf, stockHoldBinding } from './fulfillment.js';
import { reconcileFulfillmentProjections } from './fulfillment-projections.js';
import { VERSIONED_ID_ANY_CASE } from '../../canonical-model/src/record-id.js';

export const INVENTORY_RECONCILIATION_REPORT_VERSION =
  'northstar.inventory-reconciliation-report/v1' as const;
const storedDecimalPattern = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]{1,18})?$/u;
const instantPattern =
  /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$/u;
const decimalScale = 18n;
const scaleFactor = 10n ** decimalScale;
const maximumScaledMagnitude = 10n ** 38n;

export type InventoryReconciliationArmIdV1 =
  | 'aggregateAnchors'
  | 'postedStockBalances'
  | 'sourceDocuments'
  | 'receivedQuantities'
  | 'reservationCoverage'
  | 'salesOrderShipped';

/**
 * Three outcomes, never two. ADR-0044's rule applied to reconciliation:
 * finding nothing wrong and being unable to look are different answers and
 * must never render the same way. A scope with no subjects is `indeterminate`,
 * so an empty sweep can never be read as a clean one.
 */
export type InventoryReconciliationOutcomeV1 =
  'consistent' | 'discrepant' | 'indeterminate';

/**
 * Two instruments, two verdicts. One word spanning both is what let nine review
 * rounds keep extending an unbounded conjunction: `consistent` meant "balances
 * agree AND provenance agrees AND the cache is intact", which has no completion
 * condition. Each verdict now has its own, and neither can mask the other.
 */
export type InventoryReconciliationAxisV1 = 'balance' | 'integrity';

export type InventoryReconciliationFindingCodeV1 =
  | 'RECEIVED_QUANTITY_LEDGER_DIVERGED'
  | 'RESERVATION_COVERAGE_DIVERGED'
  | 'SALES_ORDER_SHIPPED_DIVERGED'
  | 'AGGREGATE_ANCHOR_BALANCE_UNRECOGNIZED'
  | 'AGGREGATE_ANCHOR_DIGEST_DIVERGED'
  | 'AGGREGATE_ANCHOR_INTEGRITY_UNVERIFIABLE'
  | 'AGGREGATE_ANCHOR_LEDGER_DIVERGED'
  | 'AGGREGATE_ANCHOR_PARAMETERS_UNRECOGNIZED'
  | 'AGGREGATE_ANCHOR_QUERY_UNRECOGNIZED'
  | 'AGGREGATE_ANCHOR_SCOPE_DIVERGED'
  | 'POSTED_STOCK_BALANCE_DUPLICATED'
  | 'POSTED_STOCK_BALANCE_LEDGER_DIVERGED'
  | 'POSTED_STOCK_BALANCE_MISSING'
  | 'POSTED_STOCK_BALANCE_SHAPE_UNRECOGNIZED'
  | 'POSTED_STOCK_BALANCE_UNEXPECTED'
  | 'POSTED_STOCK_BALANCE_UNIT_DIVERGED'
  | 'RECORDED_ANCHOR_DISCREPANCY_PRESERVED'
  | 'SCOPE_OBSERVED_NO_SUBJECTS'
  | 'SOURCE_DOCUMENT_EFFECTIVE_AT_DIVERGED'
  | 'SOURCE_DOCUMENT_ITEM_DIVERGED'
  | 'SOURCE_DOCUMENT_LEGAL_ENTITY_DIVERGED'
  | 'SOURCE_DOCUMENT_LINE_SHAPE_UNRECOGNIZED'
  | 'SOURCE_DOCUMENT_MISSING_FOR_MOVEMENT'
  | 'SOURCE_DOCUMENT_MOVEMENT_COUNT_DIVERGED'
  | 'SOURCE_DOCUMENT_POSTING_ROLE_DIVERGED'
  | 'SOURCE_DOCUMENT_QUANTITY_DIVERGED'
  | 'SOURCE_DOCUMENT_REASON_DIVERGED'
  | 'SOURCE_DOCUMENT_SOURCE_IDENTITY_DIVERGED'
  | 'SOURCE_DOCUMENT_SOURCE_LINE_DIVERGED'
  | 'SOURCE_DOCUMENT_TRACKING_NUMBER_DIVERGED'
  | 'SOURCE_DOCUMENT_TRANSACTION_LINK_DIVERGED'
  | 'SOURCE_DOCUMENT_TYPE_UNRECOGNIZED'
  | 'SOURCE_DOCUMENT_UNIT_DIVERGED';

/**
 * Every column the movement contract carries, and what this reconciler does
 * with it. The ratchet in `resolveReconciliationStorage` requires this map and
 * the compiled column list to agree exactly, so a column added to the contract
 * fails construction until somebody decides which instrument owns it.
 *
 * This does NOT derive semantics -- that was tried and reversed, because the
 * compiled contract carries no field-level provenance. It makes silent omission
 * impossible, which is the part that was actually costing review rounds.
 */
const MOVEMENT_COLUMN_CLASSIFICATION: Readonly<Record<string, string>> =
  Object.freeze({
    inventory_movement_actor_id:
      'excluded: the posting actor, not a property of the document',
    inventory_movement_effective_at: 'balance',
    inventory_movement_item_id: 'balance',
    inventory_movement_location_id: 'balance',
    inventory_movement_posting_role: 'integrity',
    inventory_movement_quantity_delta: 'balance',
    inventory_movement_reason_code: 'integrity',
    inventory_movement_reason_narrative: 'integrity',
    // Balance-relevant -- it bounds ledger inclusion at the recorded-time
    // horizon -- but the document carries no counterpart instant to compare it
    // against: the header's recorded_at is set at draft creation and the
    // movement's at posting, so they legitimately differ. Uncompared, and that
    // is a DECLARED LIMIT of the balance set rather than an irrelevance.
    inventory_movement_recorded_at:
      'balance: declared limit, no document counterpart exists to compare against',
    // Document-derived, but by the stock-count line rather than the transaction
    // line, and this arm reads transactions. A declared limit, not an
    // irrelevance: the earlier wording conceded the provenance and then
    // excluded it anyway.
    inventory_movement_reversal_of_movement_id:
      'integrity: declared limit, declared by the stock-count line which this arm does not read',
    inventory_movement_source_id: 'integrity',
    inventory_movement_source_line: 'integrity',
    inventory_movement_source_revision:
      'excluded: the header revision advances on the draft-to-posted transition, so equality is false by construction',
    inventory_movement_source_type: 'integrity',
    inventory_movement_stock_dimension_set_version:
      'excluded: a command input with no header counterpart',
    // LOT-SERIAL-2 (ADR-0016 v2): a stock-identity member, compared with the
    // stock line's number in the one canonical form the movement stores.
    inventory_movement_tracking_number: 'balance',
    inventory_movement_unit_id: 'balance',
  });

/**
 * The ratchet's universe is the compiled FIELD column list. A movement also
 * carries infrastructure columns bound elsewhere on the entity -- `tenant_id`,
 * `environment_id`, `record_id`, the legal-entity column
 * (`entity.legalEntity.column`) and `business_period`
 * (`factStorage.businessPeriod.column`) -- and `entity.columns` does not contain
 * them, so `assertMovementColumnsClassified` structurally cannot force a
 * decision about any of them. That boundary is declared here rather than left
 * silent, because a confirm review found a reachable false-consistent hiding in
 * exactly this gap.
 */
const MOVEMENT_INFRASTRUCTURE_CLASSIFICATION: Readonly<Record<string, string>> =
  Object.freeze({
    business_period:
      'integrity: declared limit, derived transitively from the header-pinned effective date via the tenant calendar; no balance read consumes it',
    environment_id: 'excluded: ambient request context, not document-derived',
    // Balance-relevant and NOT compared, because the state a comparison would
    // catch is unrepresentable: the movement-to-line relation's foreign key is
    // entity-scoped (`storage.ts:1071,1077`), so a movement cannot reference a
    // line in another legal entity -- PostgreSQL rejects it with 23503. A
    // comparison here would be an unexercised branch, which AGENTS.md section 6
    // forbids; the constraint is observed by a control instead.
    legal_entity_id:
      'balance: compared, SOURCE_DOCUMENT_LEGAL_ENTITY_DIVERGED — the entity-scoped relation foreign key refuses it through ordinary writes but not through a constraint-disabled restore',
    record_id: 'excluded: minted per movement, with no document counterpart',
    tenant_id: 'excluded: ambient request context, not document-derived',
  });

/**
 * How a finding bears on the verdict it belongs to. A finding declares ONLY its
 * own axis: there is deliberately no value meaning "and the other axis is
 * fine". Whether the other axis is fine is decided by whether anything on it
 * ran, which is recorded rather than declared.
 */
export type InventoryReconciliationSeverityV1 = 'discrepant' | 'unverifiable';

export type InventoryReconciliationErrorCodeV1 =
  | 'INVENTORY_RECONCILIATION_SCOPE_INVALID'
  | 'INVENTORY_RECONCILIATION_STORAGE_INVALID'
  | 'INVENTORY_RECONCILIATION_TRANSACTION_NOT_READ_ONLY';

export class InventoryReconciliationError extends Error {
  override readonly name = 'InventoryReconciliationError';

  constructor(
    readonly code: InventoryReconciliationErrorCodeV1,
    message: string,
  ) {
    super(`${code}: ${message}`);
  }
}

/**
 * The reconciler is generic press: every module identity it needs is supplied
 * by the declaring package through this registration, exactly as the posting
 * capability supplies its own.
 */
export interface InventoryReconciliationRegistrationV1 {
  readonly aggregateParameterIds: {
    readonly atTime: string;
    readonly itemId: string;
    readonly legalEntityId: string;
    readonly locationId: string;
    readonly recordedAtHorizon: string;
  };
  readonly aggregateQueryId: string;
  readonly storageTarget: StorageTargetPayloadV1;
}

export interface InventoryReconciliationScopeV1 {
  readonly legalEntityIds: readonly string[];
  readonly scopeId: string;
}

export interface InventoryReconciliationFindingV1 {
  readonly armId: InventoryReconciliationArmIdV1 | null;
  /** The verdict this finding speaks to. It says nothing about the other. */
  readonly axis: InventoryReconciliationAxisV1;
  readonly code: InventoryReconciliationFindingCodeV1;
  /** What the source document or the cached anchor claims. */
  readonly declaredValue: string | null;
  readonly detail: Readonly<Record<string, string>>;
  /** What re-deriving from the movement ledger observes. */
  readonly observedValue: string | null;
  readonly severity: InventoryReconciliationSeverityV1;
  readonly subjectId: string;
}

export type InventoryReconciliationExclusionReasonV1 =
  'outOfScope' | 'supersededGeneration';

/** Exclusion is accounted for by name and reason, never as a bare count. */
export interface InventoryReconciliationExclusionV1 {
  readonly reason: InventoryReconciliationExclusionReasonV1;
  readonly subjectId: string;
}

export interface InventoryReconciliationVerdictV1 {
  readonly axis: InventoryReconciliationAxisV1;
  readonly consistentSubjectIds: readonly string[];
  readonly discrepantSubjectIds: readonly string[];
  readonly outcome: InventoryReconciliationOutcomeV1;
  readonly subjectCount: number;
  readonly unverifiableSubjectIds: readonly string[];
}

export interface InventoryReconciliationArmReportV1 {
  readonly armId: InventoryReconciliationArmIdV1;
  readonly consistentSubjectIds: readonly string[];
  /** Subjects for which a balance check actually executed. */
  readonly examinedBalanceSubjectIds: readonly string[];
  /** Subjects for which an integrity check actually executed. */
  readonly examinedIntegritySubjectIds: readonly string[];
  readonly discrepantSubjectIds: readonly string[];
  readonly excludedSubjects: readonly InventoryReconciliationExclusionV1[];
  readonly findings: readonly InventoryReconciliationFindingV1[];
  readonly outcome: InventoryReconciliationOutcomeV1;
  readonly subjectCount: number;
  readonly subjectIds: readonly string[];
  readonly unverifiableSubjectIds: readonly string[];
}

export interface InventoryReconciliationReportV1 {
  readonly arms: readonly InventoryReconciliationArmReportV1[];
  /** Movement sums, anchors and the quantities documents declare. Closed set. */
  readonly balances: InventoryReconciliationVerdictV1;
  readonly environmentId: string;
  readonly findings: readonly InventoryReconciliationFindingV1[];
  /** Provenance and cache integrity. Open instrument, separately scoped. */
  readonly integrity: InventoryReconciliationVerdictV1;
  readonly legalEntityIds: readonly string[];
  /**
   * The worse of the two verdicts, a convenience for alerting. **The two
   * verdicts are the authority** — this exists so an operator has one line to
   * decide whether to look, not so anything can be judged by it.
   */
  readonly outcome: InventoryReconciliationOutcomeV1;
  readonly repairedSubjectCount: 0;
  readonly schemaVersion: typeof INVENTORY_RECONCILIATION_REPORT_VERSION;
  readonly scopeId: string;
  readonly subjectCount: number;
  readonly tenantId: string;
  /** Observed, not assumed: `current_setting('transaction_read_only')`. */
  readonly transactionReadOnly: string;
}

export interface InventoryReconciliationObservationV1 {
  readonly armId: InventoryReconciliationArmIdV1 | null;
  readonly code: InventoryReconciliationFindingCodeV1 | null;
  readonly kind: 'finding' | 'reconciled';
  readonly outcome: InventoryReconciliationOutcomeV1 | null;
  readonly scopeId: string;
  readonly subjectId: string | null;
}

interface EntityBinding {
  readonly archiveColumn: string;
  readonly columns: ReadonlyMap<string, string>;
  readonly legalEntityColumn: string;
  readonly recordIdColumn: string;
  readonly tableName: string;
}

interface ReconciliationStorageBinding {
  readonly movement: EntityBinding;
  readonly movementPostingRoleAdjustment: string;
  readonly movementPostingRoleCorrection: string;
  readonly movementPostingRoleReceipt: string | null;
  /** `null` when the release carries no shipment family (no fulfilment). */
  readonly movementPostingRoleShipment: string | null;
  readonly movementPostingRoleCount: string;
  readonly movementPostingRoleTransfer: string;
  readonly movementQuantityColumn: string;
  readonly movementRelationToLineColumn: string;
  readonly movementRelationToTransactionColumn: string;
  readonly postedStockBalance: EntityBinding;
  readonly postedStockBalanceItemColumn: string;
  readonly postedStockBalanceLocationColumn: string;
  readonly postedStockBalanceQuantityColumn: string;
  readonly postedStockBalanceUnitColumn: string;
  readonly schemaName: string;
  readonly transaction: EntityBinding;
  readonly transactionAdjustmentType: string;
  readonly transactionCountCorrectionType: string;
  readonly documentTypes: ReadonlyMap<
    string,
    { role: string; negative: boolean }
  >;
  readonly transactionReceiptType: string | null;
  readonly transactionShipmentType: string | null;
  readonly transactionEffectiveAtColumn: string;
  readonly transactionLine: EntityBinding;
  readonly transactionLineFromLocationColumn: string;
  readonly transactionLineItemColumn: string;
  readonly transactionLineNumberColumn: string;
  readonly transactionLineQuantityColumn: string;
  readonly transactionLineRelationToTransactionColumn: string;
  readonly transactionLineToLocationColumn: string;
  /** Null for a release from before the tracking member (ADR-0016 v2). */
  readonly transactionLineTrackingColumn: string | null;
  readonly transactionLineUnitColumn: string;
  readonly transactionPostedState: string;
  readonly transactionReasonCodeColumn: string;
  readonly transactionReasonNarrativeColumn: string;
  readonly transactionSourceIdColumn: string;
  readonly transactionSourceTypeColumn: string;
  readonly transactionStateColumn: string;
  readonly transactionTransferType: string;
  readonly transactionTypeColumn: string;
}

interface SourceDocumentLineRow {
  readonly effectiveAt: string;
  readonly legalEntityId: string;
  readonly reasonCode: string | null;
  readonly reasonNarrative: string | null;
  readonly fromLocationId: string | null;
  readonly itemId: string;
  readonly lineNumber: string;
  readonly quantity: string;
  readonly toLocationId: string | null;
  readonly trackingNumber: string | null;
  readonly transactionId: string;
  readonly transactionLineId: string;
  readonly transactionSourceId: string;
  readonly transactionSourceType: string;
  readonly transactionType: string;
  readonly unitId: string;
}

interface LedgerMovementRow {
  readonly effectiveAt: string;
  readonly legalEntityId: string;
  readonly reasonCode: string | null;
  readonly reasonNarrative: string | null;
  readonly transactionId: string | null;
  readonly itemId: string;
  readonly postingRole: string;
  readonly locationId: string;
  readonly movementId: string;
  readonly quantityDelta: string;
  readonly sourceId: string;
  readonly sourceLine: string;
  readonly sourceType: string;
  readonly trackingNumber: string | null;
  readonly transactionLineId: string | null;
  readonly unitId: string;
}

interface SourceDocumentSnapshot {
  readonly lines: readonly SourceDocumentLineRow[];
  readonly movements: readonly LedgerMovementRow[];
}

interface PostedStockLedgerRow {
  readonly itemId: string;
  readonly legalEntityId: string;
  readonly locationId: string;
  readonly movementCount: string;
  readonly postedQuantity: string;
  readonly unitCount: string;
  readonly unitId: string;
}

interface PostedStockProjectionRow {
  readonly itemId: string;
  readonly legalEntityId: string;
  readonly locationId: string;
  readonly postedQuantity: string;
  readonly recordId: string;
  readonly unitId: string;
}

interface PostedStockSnapshot {
  readonly ledger: readonly PostedStockLedgerRow[];
  readonly projection: readonly PostedStockProjectionRow[];
}

/**
 * The stored scope after normalization. The raw driver value never escapes
 * `selectAnchors`: migration 0020 bounds `cardinality` but neither element
 * nullability nor DIMENSIONALITY, so what comes back is `unknown` in practice
 * and every consumer that treated it as `string[]` was one corrupt row from
 * aborting the sweep. Normalizing once, at the boundary, is what makes that a
 * closed class rather than a list of patched call sites.
 */
interface NormalizedAnchorScope {
  /** Only well-formed, lowercased UUID members. */
  readonly ids: readonly string[];
  /** The raw shape, rendered for an operator, whatever it turned out to be. */
  readonly rendered: string;
  /** True only for a flat array whose every member is a well-formed UUID. */
  readonly wellFormed: boolean;
}

interface AnchorRow {
  readonly anchorDigest: string;
  readonly balanceValue: string;
  readonly baseUnitId: string | null;
  readonly cacheKey: string;
  readonly environmentId: string;
  readonly filterPlanDigest: string;
  readonly principalId: string;
  readonly releaseContentHash: string;
  readonly resultKind: 'exactDecimalResult' | 'quantityResult';
  readonly resultPrecision: number;
  readonly resultScale: number;
  readonly selectionId: string;
  readonly temporalHorizons: Record<string, unknown>;
  readonly tenantId: string;
  readonly legalEntityScope: NormalizedAnchorScope;
  readonly movementGeneration: string;
  readonly parameterValues: Record<string, unknown>;
  readonly queryId: string;
  readonly recordedDiscrepancyCount: string;
}

/**
 * Invocable reconciliation over a named scope, admitted by plan §11.6 build 11.
 *
 * It compares movement sums, the materialized aggregate anchors, and the source
 * documents that produced the movements, and it **emits discrepancies without
 * repairing them**. That property is structural rather than merely intended:
 * the whole sweep runs inside one read-only transaction, so a repair is
 * refused by PostgreSQL rather than avoided by discipline.
 *
 * The arithmetic and the ledger re-derivation are deliberately re-expressed
 * here instead of reusing the posting service's helpers. A verifier that shares
 * a code path with the thing it verifies cannot observe that path being wrong
 * (AGENTS.md section 6).
 *
 * The sweep holds the shared aggregate-generation guard for its whole
 * transaction, because ordinary `READ COMMITTED` statement snapshots would let a
 * posting commit between the document read and the movement read and produce a
 * **false** discrepancy. The operational cost is real and deliberate: while a
 * scope reconciles, movement appends in that tenant and environment wait.
 */
export class PostgresInventoryReconciliationService {
  readonly #binding: ReconciliationStorageBinding;

  constructor(
    private readonly pool: Pool,
    private readonly registration: InventoryReconciliationRegistrationV1,
    private readonly observe?: (
      observation: InventoryReconciliationObservationV1,
    ) => void,
  ) {
    this.#binding = resolveReconciliationStorage(registration.storageTarget);
    validateRegistration(registration);
  }

  async reconcile(
    context: TrustedRequestContext,
    scope: InventoryReconciliationScopeV1,
  ): Promise<InventoryReconciliationReportV1> {
    assertTrustedRequestContext(context);
    const legalEntityIds = validatedScope(scope);
    return withTrustedRequestTransaction(this.pool, context, (client) =>
      withModuleRuntimeRole(client, async () => {
        // Load-bearing: this is what makes "repairs nothing" a property of the
        // transaction rather than a promise about the statements below.
        await client.query('SET LOCAL transaction_read_only = on');
        const transactionReadOnly = await readTransactionReadOnly(client);
        if (transactionReadOnly !== 'on') {
          throw new InventoryReconciliationError(
            'INVENTORY_RECONCILIATION_TRANSACTION_NOT_READ_ONLY',
            'reconciliation refuses to run in a writable transaction',
          );
        }
        // Snapshot coherence. Every movement append advances the generation
        // inside its own transaction and therefore takes this key exclusively,
        // so holding it shared pins the ledger for the whole sweep. Without it
        // a posting committing between the two reads below makes a correct
        // movement look like it has no source document.
        await client.query(
          'SELECT pg_advisory_xact_lock_shared(hashtextextended($1, 0))',
          [aggregateGenerationLockKey(context.tenantId, context.environmentId)],
        );
        const sourceDocuments = await this.#reconcileSourceDocuments(
          client,
          context,
          legalEntityIds,
        );
        const postedStockBalances = await this.#reconcilePostedStockBalances(
          client,
          context,
          legalEntityIds,
        );
        const aggregateAnchors = await this.#reconcileAggregateAnchors(
          client,
          context,
          legalEntityIds,
        );
        const arms = [aggregateAnchors, postedStockBalances, sourceDocuments];
        const receiving = receiptBinding(this.registration.storageTarget);
        if (receiving) {
          const arm = new ArmAccumulator('receivedQuantities');
          const comparison = await reconcileReceivedQuantities(
            client,
            receiving,
            { ...context, legalEntityIds },
          );
          const divergent = new Set(
            comparison.discrepancies.map((row) =>
              JSON.stringify(row.subjectIdentity),
            ),
          );
          for (const row of comparison.expected) {
            const subjectId = JSON.stringify([
              context.tenantId,
              context.environmentId,
              row.legalEntityId,
              row.recordId,
            ]);
            arm.examined(subjectId, 'balance');
            // receivedFacts checked the persisted receipt/order attribution.
            arm.examined(subjectId, 'integrity');
            if (!divergent.has(subjectId)) arm.consistent(subjectId);
          }
          for (const row of comparison.discrepancies) {
            const subjectId = JSON.stringify(row.subjectIdentity);
            arm.examined(subjectId, 'balance');
            arm.discrepant(subjectId, {
              axis: 'balance',
              code: 'RECEIVED_QUANTITY_LEDGER_DIVERGED',
              severity: 'discrepant',
              declaredValue: JSON.stringify(row.stored),
              observedValue: JSON.stringify(row.recomputed),
              detail: { projectionEntityId: receiving.received.entityId },
            });
          }
          arms.push(arm.freeze());
        }
        // HOLDS-HOME-1: the holds are checked whatever orders there are; what
        // was shipped is an arm of its own, where there are shipments.
        const fulfillment = stockHoldBinding(this.registration.storageTarget);
        if (fulfillment) {
          const shipped = shippingOf(fulfillment)?.shipped;
          const comparison = await reconcileFulfillmentProjections(
            client,
            fulfillment,
            { ...context, legalEntityIds },
          );
          for (const family of [
            'reservation',
            ...(shipped ? (['shipped'] as const) : []),
          ] as const) {
            const arm = new ArmAccumulator(
              family === 'reservation'
                ? 'reservationCoverage'
                : 'salesOrderShipped',
            );
            const divergent = new Set(
              comparison.discrepancies
                .filter(
                  (row) =>
                    (family === 'reservation'
                      ? fulfillment.reservationBalance.entityId
                      : shipped?.entityId) === row.projectionEntityId,
                )
                .map((row) => JSON.stringify(row.subjectIdentity)),
            );
            for (const row of comparison.expected.filter(
              (candidate) => candidate.family === family,
            )) {
              const subjectId = JSON.stringify([
                context.tenantId,
                context.environmentId,
                row.legalEntityId,
                row.recordId,
              ]);
              arm.examined(subjectId, 'balance');
              arm.examined(subjectId, 'integrity');
              if (!divergent.has(subjectId)) arm.consistent(subjectId);
            }
            for (const row of comparison.discrepancies.filter(
              (candidate) =>
                candidate.projectionEntityId ===
                (family === 'reservation'
                  ? fulfillment.reservationBalance.entityId
                  : shipped?.entityId),
            )) {
              const subjectId = JSON.stringify(row.subjectIdentity);
              arm.examined(subjectId, 'balance');
              arm.discrepant(subjectId, {
                axis: 'balance',
                code:
                  family === 'reservation'
                    ? 'RESERVATION_COVERAGE_DIVERGED'
                    : 'SALES_ORDER_SHIPPED_DIVERGED',
                severity: 'discrepant',
                declaredValue: JSON.stringify(row.stored),
                observedValue: JSON.stringify(row.recomputed),
                detail: { projectionEntityId: row.projectionEntityId },
              });
            }
            arms.push(arm.freeze());
          }
        }
        const findings = arms.flatMap((arm) => arm.findings);
        const subjectCount = arms.reduce(
          (total, arm) => total + arm.subjectCount,
          0,
        );
        const balances = axisVerdict('balance', arms, findings);
        const integrity = axisVerdict('integrity', arms, findings);
        const report: InventoryReconciliationReportV1 = Object.freeze({
          arms: Object.freeze(arms),
          balances,
          environmentId: context.environmentId,
          integrity,
          findings: Object.freeze(findings),
          legalEntityIds: Object.freeze(legalEntityIds),
          outcome: combinedOutcome([
            ...arms.map((arm) => arm.outcome),
            balances.outcome,
            integrity.outcome,
          ]),
          repairedSubjectCount: 0,
          schemaVersion: INVENTORY_RECONCILIATION_REPORT_VERSION,
          scopeId: scope.scopeId,
          subjectCount,
          tenantId: context.tenantId,
          transactionReadOnly,
        });
        for (const finding of findings) {
          this.#observeSafely({
            armId: finding.armId,
            code: finding.code,
            kind: 'finding',
            outcome: null,
            scopeId: report.scopeId,
            subjectId: finding.subjectId,
          });
        }
        this.#observeSafely({
          armId: null,
          code: null,
          kind: 'reconciled',
          outcome: report.outcome,
          scopeId: report.scopeId,
          subjectId: null,
        });
        return report;
      }),
    );
  }

  /**
   * R1-a. The posting path checks its command against the persisted draft
   * lines; nothing has ever re-read the movements it wrote and asked whether
   * they still say what the document says. A posting that wrote a correct
   * header and wrong movements is invisible until this runs.
   */
  async #reconcileSourceDocuments(
    client: PoolClient,
    context: TrustedRequestContext,
    legalEntityIds: readonly string[],
  ): Promise<InventoryReconciliationArmReportV1> {
    const binding = this.#binding;
    const { lines, movements } = await selectSourceDocumentSnapshot(
      client,
      binding,
      context,
      legalEntityIds,
    );
    const byLine = new Map<string, LedgerMovementRow[]>();
    for (const movement of movements) {
      const key = movement.transactionLineId ?? '';
      const bucket = byLine.get(key);
      if (bucket) bucket.push(movement);
      else byLine.set(key, [movement]);
    }
    const arm = new ArmAccumulator('sourceDocuments');
    for (const line of lines) {
      const observed = byLine.get(line.transactionLineId) ?? [];
      this.#reconcileOneSourceDocumentLine(arm, line, observed);
    }
    const declaredLineIds = new Set(
      lines.map((line) => line.transactionLineId),
    );
    for (const movement of movements) {
      if (
        movement.transactionLineId !== null &&
        declaredLineIds.has(movement.transactionLineId)
      ) {
        continue;
      }
      arm.examined(movement.movementId, 'balance');
      arm.discrepant(movement.movementId, {
        axis: 'balance',
        code: 'SOURCE_DOCUMENT_MISSING_FOR_MOVEMENT',
        severity: 'discrepant',
        declaredValue: null,
        detail: {
          itemId: movement.itemId,
          locationId: movement.locationId,
          movementId: movement.movementId,
          transactionLineId: movement.transactionLineId ?? '',
        },
        observedValue: renderedStoredDecimal(movement.quantityDelta),
      });
    }
    return arm.freeze();
  }

  #reconcileOneSourceDocumentLine(
    arm: ArmAccumulator,
    line: SourceDocumentLineRow,
    observed: readonly LedgerMovementRow[],
  ): void {
    const binding = this.#binding;
    const subjectId = line.transactionLineId;
    const declaredQuantity = renderedStoredDecimal(line.quantity);
    const uncomparable =
      parseStoredDecimal(line.quantity) === null ||
      observed.some(
        (movement) => parseStoredDecimal(movement.quantityDelta) === null,
      );
    if (uncomparable) {
      // Out of the declared storage contract, so no comparison this arm could
      // make would mean anything. Named, never counted as consistent.
      arm.unverifiable(subjectId, {
        axis: 'balance',
        code: 'SOURCE_DOCUMENT_LINE_SHAPE_UNRECOGNIZED',
        severity: 'unverifiable',
        declaredValue: declaredQuantity,
        detail: {
          lineNumber: line.lineNumber,
          transactionId: line.transactionId,
          transactionLineId: subjectId,
          transactionType: line.transactionType,
        },
        observedValue: null,
      });
      return;
    }
    const expected = expectedLineEffects(binding, line);
    if (!expected) {
      arm.unverifiable(subjectId, {
        axis: 'balance',
        code: recognizedTransactionType(binding, line.transactionType)
          ? 'SOURCE_DOCUMENT_LINE_SHAPE_UNRECOGNIZED'
          : 'SOURCE_DOCUMENT_TYPE_UNRECOGNIZED',
        severity: 'unverifiable',
        declaredValue: declaredQuantity,
        detail: {
          fromLocationId: line.fromLocationId ?? '',
          lineNumber: line.lineNumber,
          toLocationId: line.toLocationId ?? '',
          transactionId: line.transactionId,
          transactionLineId: subjectId,
          transactionType: line.transactionType,
        },
        observedValue: null,
      });
      return;
    }
    // The balance comparison below is about to run for this line.
    arm.examined(subjectId, 'balance');
    let divergent = false;
    if (observed.length !== expected.movementCount) {
      divergent = true;
      arm.finding({
        axis: 'balance',
        code: 'SOURCE_DOCUMENT_MOVEMENT_COUNT_DIVERGED',
        severity: 'discrepant',
        declaredValue: String(expected.movementCount),
        detail: {
          lineNumber: line.lineNumber,
          transactionId: line.transactionId,
          transactionLineId: subjectId,
          transactionType: line.transactionType,
        },
        observedValue: String(observed.length),
        subjectId,
      });
    }
    const observedByLocation = new Map<string, bigint>();
    for (const movement of observed) {
      observedByLocation.set(
        movement.locationId,
        (observedByLocation.get(movement.locationId) ?? 0n) +
          (parseStoredDecimal(movement.quantityDelta) ?? 0n),
      );
      if (movement.itemId !== line.itemId) {
        divergent = true;
        arm.finding({
          axis: 'balance',
          code: 'SOURCE_DOCUMENT_ITEM_DIVERGED',
          severity: 'discrepant',
          declaredValue: line.itemId,
          detail: {
            movementId: movement.movementId,
            transactionId: line.transactionId,
            transactionLineId: subjectId,
          },
          observedValue: movement.itemId,
          subjectId,
        });
      }
      if (movement.unitId !== line.unitId) {
        divergent = true;
        arm.finding({
          axis: 'balance',
          code: 'SOURCE_DOCUMENT_UNIT_DIVERGED',
          severity: 'discrepant',
          declaredValue: line.unitId,
          detail: {
            movementId: movement.movementId,
            transactionId: line.transactionId,
            transactionLineId: subjectId,
          },
          observedValue: movement.unitId,
          subjectId,
        });
      }
      // Integrity is compared per MOVEMENT. With zero movements this loop
      // never runs, nothing on the integrity axis is examined, and the line
      // therefore cannot be reported integrity-consistent -- which is the
      // second of the three findings, made structurally impossible.
      arm.examined(subjectId, 'integrity');
      const expectedAtLocation = expected.byLocation.get(movement.locationId);
      if (
        expectedAtLocation !== undefined &&
        expectedAtLocation.sourceLine !== null &&
        movement.sourceLine !== expectedAtLocation.sourceLine
      ) {
        // The natural-effect identity: source line is part of the movement's
        // immutable provenance and of the uniqueness key that makes a posting
        // non-duplicable, so a movement filed under a line number its document
        // never issued is corrupt even when every quantity agrees.
        divergent = true;
        arm.finding({
          axis: 'integrity',
          code: 'SOURCE_DOCUMENT_SOURCE_LINE_DIVERGED',
          severity: 'discrepant',
          declaredValue: expectedAtLocation.sourceLine,
          detail: {
            movementId: movement.movementId,
            transactionId: line.transactionId,
            transactionLineId: subjectId,
          },
          observedValue: movement.sourceLine,
          subjectId,
        });
      }
      if (!expected.postingRoles.has(movement.postingRole)) {
        divergent = true;
        arm.finding({
          axis: 'integrity',
          code: 'SOURCE_DOCUMENT_POSTING_ROLE_DIVERGED',
          severity: 'discrepant',
          declaredValue: [...expected.postingRoles].toSorted().join('|'),
          detail: {
            movementId: movement.movementId,
            transactionId: line.transactionId,
            transactionLineId: subjectId,
            transactionType: line.transactionType,
          },
          observedValue: movement.postingRole,
          subjectId,
        });
      }
      if (movement.legalEntityId !== line.legalEntityId) {
        // Balances are entity-keyed, so the ledger key is (entity, location) and
        // comparing quantity by location alone compares half of it.
        //
        // The entity-scoped relation foreign key refuses this through every
        // ordinary write, and that was once the reason not to compare it. That
        // reasoning was wrong: `session_replication_role = replica` bypasses the
        // constraint, this repository already uses exactly that to build
        // adversarial fixtures, and a constraint-disabled restore is named in
        // the threat model. A guarantee that holds only while constraints are
        // enabled is not a guarantee against a restore.
        divergent = true;
        arm.finding({
          axis: 'balance',
          code: 'SOURCE_DOCUMENT_LEGAL_ENTITY_DIVERGED',
          declaredValue: line.legalEntityId,
          detail: {
            movementId: movement.movementId,
            transactionId: line.transactionId,
            transactionLineId: subjectId,
          },
          observedValue: movement.legalEntityId,
          severity: 'discrepant',
          subjectId,
        });
      }
      const declaredNumber = canonicalStockTrackingNumber(
        line.trackingNumber ?? '',
      );
      if ((movement.trackingNumber ?? '') !== declaredNumber) {
        // Which lot or serial moved is part of the balance's key: the same
        // quantity under another number is another stock.
        divergent = true;
        arm.finding({
          axis: 'balance',
          code: 'SOURCE_DOCUMENT_TRACKING_NUMBER_DIVERGED',
          declaredValue: declaredNumber,
          detail: {
            movementId: movement.movementId,
            transactionId: line.transactionId,
            transactionLineId: subjectId,
          },
          observedValue: movement.trackingNumber ?? '',
          severity: 'discrepant',
          subjectId,
        });
      }
      if (movement.transactionId !== line.transactionId) {
        // The movement carries its own foreign key to a transaction as well as
        // to a line. They can disagree, and nothing else notices. No balance
        // moves -- the on-hand query never joins the transaction -- so this is
        // an integrity fact, reported as one.
        divergent = true;
        arm.finding({
          axis: 'integrity',
          code: 'SOURCE_DOCUMENT_TRANSACTION_LINK_DIVERGED',
          severity: 'discrepant',
          declaredValue: line.transactionId,
          detail: {
            movementId: movement.movementId,
            transactionLineId: subjectId,
          },
          observedValue: movement.transactionId,
          subjectId,
        });
      }
      if (
        movement.reasonCode !== line.reasonCode ||
        movement.reasonNarrative !== line.reasonNarrative
      ) {
        divergent = true;
        arm.finding({
          axis: 'integrity',
          code: 'SOURCE_DOCUMENT_REASON_DIVERGED',
          severity: 'discrepant',
          declaredValue: `${line.reasonCode ?? ''}/${line.reasonNarrative ?? ''}`,
          detail: {
            movementId: movement.movementId,
            transactionId: line.transactionId,
            transactionLineId: subjectId,
          },
          observedValue: `${movement.reasonCode ?? ''}/${movement.reasonNarrative ?? ''}`,
          subjectId,
        });
      }
      if (movement.effectiveAt !== line.effectiveAt) {
        // The date a movement takes effect decides which period it lands in and
        // which as-of balance contains it, so a movement effective on a
        // different day than the document that produced it is a balance-
        // significant divergence even when every quantity agrees.
        divergent = true;
        arm.finding({
          axis: 'balance',
          code: 'SOURCE_DOCUMENT_EFFECTIVE_AT_DIVERGED',
          severity: 'discrepant',
          declaredValue: line.effectiveAt,
          detail: {
            movementId: movement.movementId,
            transactionId: line.transactionId,
            transactionLineId: subjectId,
          },
          observedValue: movement.effectiveAt,
          subjectId,
        });
      }
      if (
        movement.sourceType !== line.transactionSourceType ||
        movement.sourceId !== line.transactionSourceId
      ) {
        divergent = true;
        arm.finding({
          axis: 'integrity',
          code: 'SOURCE_DOCUMENT_SOURCE_IDENTITY_DIVERGED',
          severity: 'discrepant',
          declaredValue: `${line.transactionSourceType}/${line.transactionSourceId}`,
          detail: {
            movementId: movement.movementId,
            transactionId: line.transactionId,
            transactionLineId: subjectId,
          },
          observedValue: `${movement.sourceType}/${movement.sourceId}`,
          subjectId,
        });
      }
    }
    const locations = new Set([
      ...expected.byLocation.keys(),
      ...observedByLocation.keys(),
    ]);
    for (const locationId of [...locations].sort()) {
      const declared = expected.byLocation.get(locationId)?.quantity ?? 0n;
      const summed = observedByLocation.get(locationId) ?? 0n;
      if (declared === summed) continue;
      divergent = true;
      arm.finding({
        axis: 'balance',
        code: 'SOURCE_DOCUMENT_QUANTITY_DIVERGED',
        severity: 'discrepant',
        declaredValue: scaledToDecimal(declared),
        detail: {
          itemId: line.itemId,
          lineNumber: line.lineNumber,
          locationId,
          transactionId: line.transactionId,
          transactionLineId: subjectId,
          transactionType: line.transactionType,
          unitId: line.unitId,
        },
        observedValue: scaledToDecimal(summed),
        subjectId,
      });
    }
    if (divergent) arm.markDiscrepant(subjectId);
    else arm.consistent(subjectId);
  }

  /**
   * The browsable posted-stock rows are a derived promise, not inventory
   * truth. This arm independently groups the append-only ledger and compares
   * every stock identity in either side while the shared movement-generation
   * lock pins posting. It never calls the trigger or rebuild path it verifies.
   */
  async #reconcilePostedStockBalances(
    client: PoolClient,
    context: TrustedRequestContext,
    legalEntityIds: readonly string[],
  ): Promise<InventoryReconciliationArmReportV1> {
    const snapshot = await selectPostedStockSnapshot(
      client,
      this.#binding,
      context,
      legalEntityIds,
    );
    const ledger = new Map(
      snapshot.ledger.map((row) => [postedStockSubjectId(row), row]),
    );
    const projection = Map.groupBy(snapshot.projection, postedStockSubjectId);
    const subjectIds = new Set([...ledger.keys(), ...projection.keys()]);
    const arm = new ArmAccumulator('postedStockBalances');
    for (const subjectId of [...subjectIds].toSorted()) {
      const observed = ledger.get(subjectId);
      const declared = projection.get(subjectId) ?? [];
      arm.examined(subjectId, 'balance');
      arm.examined(subjectId, 'integrity');
      if (!observed) {
        arm.discrepant(subjectId, {
          axis: 'balance',
          code: 'POSTED_STOCK_BALANCE_UNEXPECTED',
          severity: 'discrepant',
          declaredValue: declared[0]?.postedQuantity ?? null,
          detail: {
            recordIds: declared.map((row) => row.recordId).join(','),
          },
          observedValue: null,
        });
        continue;
      }
      if (declared.length === 0) {
        arm.discrepant(subjectId, {
          axis: 'balance',
          code: 'POSTED_STOCK_BALANCE_MISSING',
          severity: 'discrepant',
          declaredValue: null,
          detail: {
            itemId: observed.itemId,
            legalEntityId: observed.legalEntityId,
            locationId: observed.locationId,
            movementCount: observed.movementCount,
          },
          observedValue: renderedStoredDecimal(observed.postedQuantity),
        });
        continue;
      }
      if (declared.length !== 1) {
        arm.discrepant(subjectId, {
          axis: 'integrity',
          code: 'POSTED_STOCK_BALANCE_DUPLICATED',
          severity: 'discrepant',
          declaredValue: String(declared.length),
          detail: {
            recordIds: declared.map((row) => row.recordId).join(','),
          },
          observedValue: '1',
        });
        continue;
      }
      const row = declared[0]!;
      if (observed.unitCount !== '1') {
        arm.unverifiable(subjectId, {
          axis: 'balance',
          code: 'POSTED_STOCK_BALANCE_SHAPE_UNRECOGNIZED',
          severity: 'unverifiable',
          declaredValue: row.unitId,
          detail: {
            itemId: observed.itemId,
            legalEntityId: observed.legalEntityId,
            locationId: observed.locationId,
            movementUnitCount: observed.unitCount,
          },
          observedValue: observed.unitId,
        });
        continue;
      }
      let divergent = false;
      if (row.unitId !== observed.unitId) {
        divergent = true;
        arm.finding({
          axis: 'balance',
          code: 'POSTED_STOCK_BALANCE_UNIT_DIVERGED',
          severity: 'discrepant',
          declaredValue: row.unitId,
          detail: {
            itemId: observed.itemId,
            legalEntityId: observed.legalEntityId,
            locationId: observed.locationId,
            recordId: row.recordId,
          },
          observedValue: observed.unitId,
          subjectId,
        });
      }
      const declaredQuantity = parseStoredDecimal(row.postedQuantity);
      const observedQuantity = parseStoredDecimal(observed.postedQuantity);
      if (declaredQuantity === null || observedQuantity === null) {
        arm.unverifiable(subjectId, {
          axis: 'balance',
          code: 'POSTED_STOCK_BALANCE_SHAPE_UNRECOGNIZED',
          severity: 'unverifiable',
          declaredValue: row.postedQuantity,
          detail: { recordId: row.recordId },
          observedValue: observed.postedQuantity,
        });
        continue;
      }
      if (declaredQuantity !== observedQuantity) {
        divergent = true;
        arm.finding({
          axis: 'balance',
          code: 'POSTED_STOCK_BALANCE_LEDGER_DIVERGED',
          severity: 'discrepant',
          declaredValue: scaledToDecimal(declaredQuantity),
          detail: {
            itemId: observed.itemId,
            legalEntityId: observed.legalEntityId,
            locationId: observed.locationId,
            movementCount: observed.movementCount,
            recordId: row.recordId,
          },
          observedValue: scaledToDecimal(observedQuantity),
          subjectId,
        });
      }
      if (divergent) arm.markDiscrepant(subjectId);
      else arm.consistent(subjectId);
    }
    return arm.freeze();
  }

  /**
   * R1-b. The read path verifies an anchor only when somebody reads it, so a
   * balance nobody looks at is never verified at all. This re-derives every
   * live anchor in the scope straight from the movement ledger, with no read
   * of the aggregate query involved.
   */
  async #reconcileAggregateAnchors(
    client: PoolClient,
    context: TrustedRequestContext,
    legalEntityIds: readonly string[],
  ): Promise<InventoryReconciliationArmReportV1> {
    const generation = await readMovementGeneration(client, context);
    const anchors = await selectAnchors(client, context);
    const arm = new ArmAccumulator('aggregateAnchors');
    for (const anchor of anchors) {
      const registered = anchor.queryId === this.registration.aggregateQueryId;
      const parameters = registered
        ? recognizedAnchorParameters(this.registration, anchor.parameterValues)
        : null;
      // Attribution takes the UNION of every authority the anchor carries, each
      // read independently of the others: the stored scope column, and the
      // query's own legal-entity operand read on its own. Trusting the stored
      // column alone lets a corrupt anchor -- operand A, stored scope B -- be
      // excluded from A as out of scope. Taking the operand only from
      // whole-parameter recognition is the same hole one step in, because that
      // recognition is all-or-nothing: a malformed SIBLING parameter would
      // discard a perfectly readable scope authority and make the anchor
      // unattributable to A as well.
      const attributedTo = new Set(anchor.legalEntityScope.ids);
      const operand = registered
        ? anchorScopeOperand(this.registration, anchor.parameterValues)
        : null;
      if (operand) attributedTo.add(operand);
      // No authority can place this anchor anywhere. Excluding it from this
      // scope would exclude it from EVERY scope, so it is a subject of all of
      // them until someone repairs it: the alternative is a live anchor no
      // report ever mentions.
      const placeable = attributedTo.size > 0;
      if (
        placeable &&
        ![...attributedTo].some((legalEntityId) =>
          legalEntityIds.includes(legalEntityId),
        )
      ) {
        arm.excluded(anchor.cacheKey, 'outOfScope');
        continue;
      }
      if (anchor.movementGeneration !== generation) {
        // A superseded anchor cannot be served, so there is nothing to
        // re-derive. A discrepancy RECORDED against it is a different fact and
        // still the only trace that the read path once caught something --
        // and excluding it would bury every recorded discrepancy the moment the
        // next posting advances the generation, which is to say almost always.
        if (anchor.recordedDiscrepancyCount !== '0') {
          arm.discrepant(anchor.cacheKey, {
            axis: 'integrity',
            code: 'RECORDED_ANCHOR_DISCREPANCY_PRESERVED',
            severity: 'discrepant',
            declaredValue: renderedStoredDecimal(anchor.balanceValue),
            detail: {
              cacheKey: anchor.cacheKey,
              movementGeneration: anchor.movementGeneration,
              queryId: anchor.queryId,
              recordedDiscrepancyCount: anchor.recordedDiscrepancyCount,
              supersededBy: generation,
            },
            observedValue: null,
          });
          continue;
        }
        arm.excluded(anchor.cacheKey, 'supersededGeneration');
        continue;
      }
      await this.#reconcileOneAnchor(client, context, arm, anchor, parameters);
    }
    return arm.freeze();
  }

  async #reconcileOneAnchor(
    client: PoolClient,
    context: TrustedRequestContext,
    arm: ArmAccumulator,
    anchor: AnchorRow,
    parameters: RecognizedAnchorParameters | null,
  ): Promise<void> {
    const subjectId = anchor.cacheKey;
    const declaredScaled = parseStoredDecimal(anchor.balanceValue);
    const declared =
      declaredScaled === null ? null : scaledToDecimal(declaredScaled);

    // INTEGRITY FIRST, deliberately. Every balance branch below can return
    // early, and when integrity ran after them a recorded discrepancy or a
    // corrupt digest on an anchor the balance arm could not read was simply
    // never reported. Ordering is what closes that, not a guard per branch.
    let integrityDivergent = false;
    if (anchor.recordedDiscrepancyCount !== '0') {
      // The read path already caught something here and preserved the evidence.
      // Nothing else in the system has ever shown it to anybody.
      integrityDivergent = true;
      arm.finding({
        axis: 'integrity',
        code: 'RECORDED_ANCHOR_DISCREPANCY_PRESERVED',
        severity: 'discrepant',
        declaredValue: declared ?? anchor.balanceValue,
        detail: {
          cacheKey: subjectId,
          queryId: anchor.queryId,
          recordedDiscrepancyCount: anchor.recordedDiscrepancyCount,
        },
        observedValue: null,
        subjectId,
      });
    }
    const integrity = anchorIntegrity(anchor);
    if (integrity) {
      // The digest comparison ran and produced an answer. Recording that here
      // is what stops an unrelated BALANCE failure from contaminating this
      // axis -- the third finding, made structurally impossible.
      arm.examined(subjectId, 'integrity');
    }
    if (!integrity) {
      // The digest was NOT checked. Saying nothing here let the integrity
      // verdict count this anchor as consistent -- ADR-0044's undeclared
      // inability, on the axis this packet created to prevent it.
      arm.unverifiable(subjectId, {
        axis: 'integrity',
        code: 'AGGREGATE_ANCHOR_INTEGRITY_UNVERIFIABLE',
        severity: 'unverifiable',
        declaredValue: anchor.anchorDigest,
        detail: {
          cacheKey: subjectId,
          queryId: anchor.queryId,
          storedScope: anchor.legalEntityScope.rendered,
        },
        observedValue: null,
      });
    }
    if (integrity) {
      if (integrity.anchorDigest !== anchor.anchorDigest) {
        // The read path verifies this on every read; until now the sweep
        // verified only the balance, so a restored or defectively computed
        // anchor with a correct value and a wrong digest read as consistent.
        integrityDivergent = true;
        arm.finding({
          axis: 'integrity',
          code: 'AGGREGATE_ANCHOR_DIGEST_DIVERGED',
          severity: 'discrepant',
          declaredValue: anchor.anchorDigest,
          detail: { cacheKey: subjectId, queryId: anchor.queryId },
          observedValue: integrity.anchorDigest,
          subjectId,
        });
      }
    }
    if (integrityDivergent) arm.markDiscrepant(subjectId);

    if (anchor.queryId !== this.registration.aggregateQueryId) {
      arm.unverifiable(subjectId, {
        axis: 'balance',
        code: 'AGGREGATE_ANCHOR_QUERY_UNRECOGNIZED',
        severity: 'unverifiable',
        declaredValue: declared,
        detail: { cacheKey: subjectId, queryId: anchor.queryId },
        observedValue: null,
      });
      return;
    }
    if (declared === null) {
      // A stored balance outside numeric(38,18) is not comparable. Refusing to
      // compare it is the only honest answer; treating it as zero would report
      // a corrupt anchor as clean.
      arm.unverifiable(subjectId, {
        axis: 'balance',
        code: 'AGGREGATE_ANCHOR_BALANCE_UNRECOGNIZED',
        severity: 'unverifiable',
        declaredValue: anchor.balanceValue,
        detail: { cacheKey: subjectId, queryId: anchor.queryId },
        observedValue: null,
      });
      return;
    }
    if (!parameters) {
      arm.unverifiable(subjectId, {
        axis: 'balance',
        code: 'AGGREGATE_ANCHOR_PARAMETERS_UNRECOGNIZED',
        severity: 'unverifiable',
        declaredValue: declared,
        detail: { cacheKey: subjectId, queryId: anchor.queryId },
        observedValue: null,
      });
      return;
    }
    // The registered query scopes itself with exactly one legal entity taken
    // from its own operand, so a stored scope that disagrees with that operand
    // is an anchor whose cached value answers a different question than its key
    // claims. Summing over either side would launder the defect.
    const storedScope = anchor.legalEntityScope;
    if (
      !storedScope.wellFormed ||
      storedScope.ids.length !== 1 ||
      storedScope.ids[0] !== parameters.legalEntityId
    ) {
      arm.discrepant(subjectId, {
        axis: 'integrity',
        code: 'AGGREGATE_ANCHOR_SCOPE_DIVERGED',
        severity: 'discrepant',
        declaredValue: storedScope.rendered,
        detail: {
          cacheKey: subjectId,
          queryId: anchor.queryId,
        },
        observedValue: parameters.legalEntityId,
      });
      return;
    }
    const observed = await sumMovementLedger(
      client,
      this.#binding,
      context,
      [parameters.legalEntityId],
      parameters,
    );
    if (observed === null) {
      arm.unverifiable(subjectId, {
        axis: 'balance',
        code: 'AGGREGATE_ANCHOR_BALANCE_UNRECOGNIZED',
        severity: 'unverifiable',
        declaredValue: declared,
        detail: { cacheKey: subjectId, queryId: anchor.queryId },
        observedValue: null,
      });
      return;
    }
    // The one place an anchor's balance is actually re-derived. The superseded
    // branch above never reaches it -- "there is nothing to re-derive" -- so a
    // superseded anchor cannot be balance-consistent. First finding, made
    // structurally impossible.
    arm.examined(subjectId, 'balance');
    let divergent = false;
    if (declared !== observed) {
      divergent = true;
      arm.finding({
        axis: 'balance',
        code: 'AGGREGATE_ANCHOR_LEDGER_DIVERGED',
        severity: 'discrepant',
        declaredValue: declared,
        detail: {
          atTime: parameters.atTime,
          cacheKey: subjectId,
          itemId: parameters.itemId,
          legalEntityIds: parameters.legalEntityId,
          locationId: parameters.locationId,
          queryId: anchor.queryId,
          recordedAtHorizon: parameters.recordedAtHorizon,
        },
        observedValue: observed,
        subjectId,
      });
    }
    if (divergent || integrityDivergent) arm.markDiscrepant(subjectId);
    else arm.consistent(subjectId);
  }

  #observeSafely(observation: InventoryReconciliationObservationV1): void {
    try {
      this.observe?.(Object.freeze(observation));
    } catch {
      // Instrumentation is evidence, never reconciliation authority.
    }
  }
}

/**
 * R1-c. A discrepancy nobody can read is a discrepancy nobody acts on, so the
 * report has one deterministic human-readable rendering and the counts are
 * stated even when they are zero.
 */
export function renderInventoryReconciliationReport(
  report: InventoryReconciliationReportV1,
): readonly string[] {
  const lines = [
    `inventory reconciliation ${report.scopeId}: ${report.outcome.toUpperCase()}`,
    `  tenant=${report.tenantId} environment=${report.environmentId} legalEntities=${report.legalEntityIds.join(',')}`,
    `  balances=${report.balances.outcome.toUpperCase()} integrity=${report.integrity.outcome.toUpperCase()}`,
    `  subjects=${String(report.subjectCount)} findings=${String(report.findings.length)} repaired=${String(report.repairedSubjectCount)} transactionReadOnly=${report.transactionReadOnly}`,
  ];
  for (const arm of report.arms) {
    lines.push(
      `  arm ${arm.armId}: ${arm.outcome.toUpperCase()} — ${String(arm.subjectCount)} subject(s), ${String(arm.consistentSubjectIds.length)} consistent, ${String(arm.discrepantSubjectIds.length)} discrepant, ${String(arm.unverifiableSubjectIds.length)} unverifiable, ${String(arm.excludedSubjects.length)} excluded`,
    );
    for (const subjectId of arm.consistentSubjectIds) {
      lines.push(`    consistent ${subjectId}`);
    }
    for (const excluded of arm.excludedSubjects) {
      lines.push(`    excluded ${excluded.subjectId} (${excluded.reason})`);
    }
    for (const finding of arm.findings) {
      lines.push(`    ${renderFinding(finding)}`);
    }
  }
  return Object.freeze(lines);
}

function renderFinding(finding: InventoryReconciliationFindingV1): string {
  const detail = Object.keys(finding.detail)
    .sort()
    .map((key) => `${key}=${finding.detail[key] ?? ''}`)
    .join(' ');
  return `[${finding.code}] ${finding.subjectId}: document declares ${finding.declaredValue ?? '(none)'}, movement ledger observes ${finding.observedValue ?? '(unchecked)'} — ${detail}`;
}

class ArmAccumulator {
  readonly #consistent: string[] = [];
  readonly #discrepant = new Set<string>();
  readonly #findings: InventoryReconciliationFindingV1[] = [];
  readonly #unverifiable = new Set<string>();
  readonly #excluded: InventoryReconciliationExclusionV1[] = [];
  readonly #subjects = new Set<string>();
  /** Subjects for which a check on this axis actually executed. */
  readonly #examined: Readonly<
    Record<InventoryReconciliationAxisV1, Set<string>>
  > = Object.freeze({
    balance: new Set<string>(),
    integrity: new Set<string>(),
  });

  constructor(private readonly armId: InventoryReconciliationArmIdV1) {}

  consistent(subjectId: string): void {
    this.#consistent.push(subjectId);
    this.#subjects.add(subjectId);
  }

  /**
   * Declare that a check on `axis` RAN for this subject. Called from the site
   * that performs the check, never from a lookup table -- the whole defect this
   * replaces was a table asserting an axis was fine when nothing had run.
   */
  examined(subjectId: string, axis: InventoryReconciliationAxisV1): void {
    this.#examined[axis].add(subjectId);
    this.#subjects.add(subjectId);
  }

  examinedSubjectIds(axis: InventoryReconciliationAxisV1): ReadonlySet<string> {
    return this.#examined[axis];
  }

  excluded(
    subjectId: string,
    reason: InventoryReconciliationExclusionReasonV1,
  ): void {
    this.#excluded.push(Object.freeze({ reason, subjectId }));
  }

  finding(finding: Omit<InventoryReconciliationFindingV1, 'armId'>): void {
    this.#findings.push(
      Object.freeze({
        ...finding,
        armId: this.armId,
        detail: Object.freeze({ ...finding.detail }),
      }),
    );
  }

  markDiscrepant(subjectId: string): void {
    this.#discrepant.add(subjectId);
    this.#subjects.add(subjectId);
  }

  discrepant(
    subjectId: string,
    finding: Omit<InventoryReconciliationFindingV1, 'armId' | 'subjectId'>,
  ): void {
    this.finding({ ...finding, subjectId });
    this.markDiscrepant(subjectId);
  }

  unverifiable(
    subjectId: string,
    finding: Omit<InventoryReconciliationFindingV1, 'armId' | 'subjectId'>,
  ): void {
    this.finding({ ...finding, subjectId });
    this.#unverifiable.add(subjectId);
    this.#subjects.add(subjectId);
  }

  freeze(): InventoryReconciliationArmReportV1 {
    // A subject can be classified twice -- integrity unverifiable, then
    // parameters unrecognized -- so consistency and the count are taken over
    // DISTINCT subjects. Counting the raw pushes inflated both.
    const consistent = this.#consistent.filter(
      (subjectId) =>
        !this.#discrepant.has(subjectId) && !this.#unverifiable.has(subjectId),
    );
    // Discrepant wins over unverifiable, so the three states partition and a
    // subject classified on both severities is one subject, counted once.
    const unverifiable = [...this.#unverifiable].filter(
      (subjectId) => !this.#discrepant.has(subjectId),
    );
    const subjectCount = new Set([
      ...consistent,
      ...this.#discrepant,
      ...unverifiable,
    ]).size;
    if (subjectCount === 0) {
      this.finding({
        axis: 'balance',
        code: 'SCOPE_OBSERVED_NO_SUBJECTS',
        severity: 'unverifiable',
        declaredValue: null,
        detail: { armId: this.armId },
        observedValue: null,
        subjectId: this.armId,
      });
    }
    return Object.freeze({
      armId: this.armId,
      consistentSubjectIds: Object.freeze(consistent.toSorted()),
      discrepantSubjectIds: Object.freeze([...this.#discrepant].toSorted()),
      excludedSubjects: Object.freeze([...this.#excluded]),
      findings: Object.freeze([...this.#findings]),
      outcome:
        subjectCount === 0
          ? 'indeterminate'
          : this.#discrepant.size > 0
            ? 'discrepant'
            : unverifiable.length > 0
              ? 'indeterminate'
              : 'consistent',
      examinedBalanceSubjectIds: Object.freeze(
        [...this.#examined.balance].toSorted(),
      ),
      examinedIntegritySubjectIds: Object.freeze(
        [...this.#examined.integrity].toSorted(),
      ),
      subjectCount,
      subjectIds: Object.freeze([...this.#subjects].toSorted()),
      unverifiableSubjectIds: Object.freeze(unverifiable.toSorted()),
    });
  }
}

/**
 * One verdict over one axis. A subject is consistent on an axis when nothing
 * found against it says otherwise ON THAT AXIS — so a provenance defect leaves
 * the balance verdict clean, and a wrong balance leaves provenance clean.
 */
function axisVerdict(
  axis: InventoryReconciliationAxisV1,
  arms: readonly InventoryReconciliationArmReportV1[],
  findings: readonly InventoryReconciliationFindingV1[],
): InventoryReconciliationVerdictV1 {
  const subjects = new Set(arms.flatMap((arm) => [...arm.subjectIds]));
  // What actually RAN on this axis, as recorded by the arms that ran it.
  const examined = new Set(
    arms.flatMap((arm) => [
      ...(axis === 'balance'
        ? arm.examinedBalanceSubjectIds
        : arm.examinedIntegritySubjectIds),
    ]),
  );
  // An arm that observed no subjects at all is blind, and that has to reach the
  // authoritative verdicts rather than being averaged away by the other arm.
  const blindArms = arms.filter((arm) => arm.subjectCount === 0);
  const discrepant = new Set<string>();
  const unverifiable = new Set<string>();
  for (const finding of findings) {
    if (finding.axis !== axis) continue;
    if (!subjects.has(finding.subjectId)) continue;
    if (finding.severity === 'discrepant') discrepant.add(finding.subjectId);
    else unverifiable.add(finding.subjectId);
  }
  // THE RULE, and the whole point of this packet: consistent requires that
  // something on this axis ran. A subject nothing examined is unverifiable, so
  // silence can never be read as a clean bill of health.
  for (const subjectId of discrepant) unverifiable.delete(subjectId);
  const consistent: string[] = [];
  for (const subjectId of subjects) {
    if (discrepant.has(subjectId)) continue;
    if (unverifiable.has(subjectId) || !examined.has(subjectId)) {
      unverifiable.add(subjectId);
      continue;
    }
    consistent.push(subjectId);
  }
  return Object.freeze({
    axis,
    consistentSubjectIds: Object.freeze(consistent.toSorted()),
    discrepantSubjectIds: Object.freeze([...discrepant].toSorted()),
    outcome:
      subjects.size === 0
        ? 'indeterminate'
        : discrepant.size > 0
          ? 'discrepant'
          : unverifiable.size > 0 || blindArms.length > 0
            ? 'indeterminate'
            : 'consistent',
    subjectCount: subjects.size,
    unverifiableSubjectIds: Object.freeze([...unverifiable].toSorted()),
  });
}

function combinedOutcome(
  outcomes: readonly InventoryReconciliationOutcomeV1[],
): InventoryReconciliationOutcomeV1 {
  if (outcomes.includes('discrepant')) return 'discrepant';
  if (outcomes.includes('indeterminate')) return 'indeterminate';
  if (outcomes.length === 0) return 'indeterminate';
  return 'consistent';
}

interface ExpectedLocationEffect {
  readonly quantity: bigint;
  readonly sourceLine: string | null;
}

/**
 * The complete set of movement facts this arm derives from the document.
 * Enumerated deliberately: two review rounds each found "one more field nobody
 * compares", which is a signal that the comparison set was never written down
 * rather than that any single field mattered most.
 */
interface ExpectedLineEffects {
  readonly byLocation: ReadonlyMap<string, ExpectedLocationEffect>;
  readonly movementCount: number;
  readonly postingRoles: ReadonlySet<string>;
}

/**
 * The document's own statement of what the ledger must contain, derived from
 * the persisted line and its transaction type — never from the posting command
 * that produced them, which no longer exists by the time this runs.
 */
function expectedLineEffects(
  binding: ReconciliationStorageBinding,
  line: SourceDocumentLineRow,
): ExpectedLineEffects | null {
  const quantity = parseStoredDecimal(line.quantity);
  if (quantity === null) return null;
  if (line.transactionType === binding.transactionTransferType) {
    if (
      line.fromLocationId === null ||
      line.toLocationId === null ||
      line.fromLocationId === line.toLocationId
    ) {
      return null;
    }
    return {
      byLocation: new Map([
        [
          line.fromLocationId,
          {
            quantity: -quantity,
            sourceLine: `${line.lineNumber}:out`,
          },
        ],
        [line.toLocationId, { quantity, sourceLine: `${line.lineNumber}:in` }],
      ]),
      movementCount: 2,
      postingRoles: new Set([binding.movementPostingRoleTransfer]),
    };
  }
  const declared = binding.documentTypes.get(line.transactionType);
  if (
    !declared &&
    line.transactionType !== binding.transactionAdjustmentType &&
    line.transactionType !== binding.transactionCountCorrectionType &&
    line.transactionType !== binding.transactionReceiptType &&
    line.transactionType !== binding.transactionShipmentType
  ) {
    return null;
  }
  const declaredLocations = [line.fromLocationId, line.toLocationId].filter(
    (locationId): locationId is string => locationId !== null,
  );
  if (declaredLocations.length !== 1) return null;
  const negative = quantity < 0n;
  if (
    (declared && (quantity === 0n || negative !== declared.negative)) ||
    negative !== (line.fromLocationId !== null)
  )
    return null;
  return {
    byLocation: new Map([
      [
        declaredLocations[0]!,
        {
          quantity,
          // A receipt or shipment movement files its source line under the
          // source document LINE's record id, which the companion transaction
          // line does not carry; the line number is not its counterpart.
          sourceLine:
            declared ||
            line.transactionType === binding.transactionReceiptType ||
            line.transactionType === binding.transactionShipmentType
              ? null
              : line.lineNumber,
        },
      ],
    ]),
    movementCount: 1,
    // A count correction posts as either an initial count or a correction, and
    // which one is a fact about the stock-count session rather than about the
    // transaction, so both are admissible from the document alone. A shipment
    // posts every kind -- initial (outbound, negative, from the
    // location), correction and reversal (inbound, positive, to it) -- under
    // the one shipment role; the sign/side agreement above is the outbound
    // check, and the per-location quantity comparison pins the sign.
    postingRoles: declared
      ? new Set([declared.role])
      : line.transactionType === binding.transactionShipmentType &&
          binding.movementPostingRoleShipment
        ? new Set([binding.movementPostingRoleShipment])
        : line.transactionType === binding.transactionReceiptType &&
            binding.movementPostingRoleReceipt
          ? new Set([
              binding.movementPostingRoleReceipt,
              binding.movementPostingRoleCorrection,
            ])
          : line.transactionType === binding.transactionAdjustmentType
            ? new Set([binding.movementPostingRoleAdjustment])
            : new Set([
                binding.movementPostingRoleCount,
                binding.movementPostingRoleCorrection,
              ]),
  };
}

/**
 * Every transaction type a posting family on this platform writes and this arm
 * derives an expected effect for. A type outside this set (on main: `opening`
 * and `reBaseline`, which no writer posts) stays SOURCE_DOCUMENT_TYPE_UNRECOGNIZED;
 * a type inside it whose line cannot be derived is a shape finding instead.
 */
function recognizedTransactionType(
  binding: ReconciliationStorageBinding,
  transactionType: string,
): boolean {
  return (
    [
      binding.transactionAdjustmentType,
      binding.transactionCountCorrectionType,
      binding.transactionReceiptType,
      binding.transactionShipmentType,
      binding.transactionTransferType,
    ].includes(transactionType) || binding.documentTypes.has(transactionType)
  );
}

interface RecognizedAnchorParameters {
  readonly atTime: string;
  readonly itemId: string;
  /** The query's own legal-entity operand, which is the scope authority. */
  readonly legalEntityId: string;
  readonly locationId: string;
  readonly recordedAtHorizon: string;
}

/**
 * The integrity digests this anchor's own stored content implies, or `null`
 * when the stored content cannot be read at all. Routed through the read
 * path's exported derivation so the sweep cannot drift from the check it
 * extends.
 */
function anchorIntegrity(
  anchor: AnchorRow,
): { readonly anchorDigest: string; readonly cacheKey: string } | null {
  // The digest is taken over the stored identity, and a malformed stored scope
  // is not an identity. Such an anchor is already reported by the scope rule;
  // deriving a digest from a repaired reading of it would compare nothing.
  if (!anchor.legalEntityScope.wellFormed) return null;
  try {
    return expectedAggregateAnchorIntegrity({
      anchorDigest: anchor.anchorDigest,
      balanceValue: anchor.balanceValue,
      baseUnitId: anchor.baseUnitId,
      cacheKey: anchor.cacheKey,
      environmentId: anchor.environmentId,
      filterPlanDigest: anchor.filterPlanDigest,
      legalEntityIds: anchor.legalEntityScope.ids,
      movementGeneration: anchor.movementGeneration,
      parameterValues: anchor.parameterValues as Parameters<
        typeof expectedAggregateAnchorIntegrity
      >[0]['parameterValues'],
      principalId: anchor.principalId,
      queryId: anchor.queryId,
      releaseContentHash: anchor.releaseContentHash,
      resultKind: anchor.resultKind,
      resultPrecision: anchor.resultPrecision,
      resultScale: anchor.resultScale,
      selectionId: anchor.selectionId,
      temporalHorizons: anchor.temporalHorizons as Parameters<
        typeof expectedAggregateAnchorIntegrity
      >[0]['temporalHorizons'],
      tenantId: anchor.tenantId,
    });
  } catch {
    // An anchor whose stored content the read path itself cannot decode is
    // reported by the balance arm as unrecognized; there is no digest to check.
    return null;
  }
}

/**
 * The scope authority alone, read independently of every sibling parameter and
 * of whole-parameter recognition.
 *
 * `recognizedAnchorParameters` is deliberately all-or-nothing: it gates whether
 * a balance can be RE-DERIVED, and a malformed horizon makes that impossible.
 * Attribution is a different question and must not inherit that verdict. An
 * anchor whose stored scope is wrong and whose horizon is corrupt still names a
 * legal entity here, and that is the one authority that can put it in front of
 * the scope it actually concerns.
 */
function anchorScopeOperand(
  registration: InventoryReconciliationRegistrationV1,
  parameterValues: Record<string, unknown>,
): string | null {
  const value =
    parameterValues[registration.aggregateParameterIds.legalEntityId];
  return typeof value === 'string' && VERSIONED_ID_ANY_CASE.test(value)
    ? value.toLowerCase()
    : null;
}

function recognizedAnchorParameters(
  registration: InventoryReconciliationRegistrationV1,
  parameterValues: Record<string, unknown>,
): RecognizedAnchorParameters | null {
  const ids = registration.aggregateParameterIds;
  const expectedIds = [
    ids.atTime,
    ids.itemId,
    ids.legalEntityId,
    ids.locationId,
    ids.recordedAtHorizon,
  ].toSorted();
  const presentIds = Object.keys(parameterValues).toSorted();
  if (
    presentIds.length !== expectedIds.length ||
    presentIds.some((id, index) => id !== expectedIds[index])
  ) {
    return null;
  }
  const itemId = parameterValues[ids.itemId];
  const legalEntityId = parameterValues[ids.legalEntityId];
  const locationId = parameterValues[ids.locationId];
  const atTime = parameterValues[ids.atTime];
  const recordedAtHorizon = parameterValues[ids.recordedAtHorizon];
  if (
    typeof itemId !== 'string' ||
    typeof legalEntityId !== 'string' ||
    typeof locationId !== 'string' ||
    typeof atTime !== 'string' ||
    typeof recordedAtHorizon !== 'string' ||
    !VERSIONED_ID_ANY_CASE.test(itemId) ||
    !VERSIONED_ID_ANY_CASE.test(legalEntityId) ||
    !VERSIONED_ID_ANY_CASE.test(locationId) ||
    !instantPattern.test(atTime) ||
    !instantPattern.test(recordedAtHorizon)
  ) {
    return null;
  }
  return Object.freeze({
    atTime,
    itemId,
    legalEntityId: legalEntityId.toLowerCase(),
    locationId,
    recordedAtHorizon,
  });
}

async function readTransactionReadOnly(client: PoolClient): Promise<string> {
  const result = await client.query<{ readOnly: string }>(
    `SELECT current_setting('transaction_read_only') AS "readOnly"`,
  );
  return String(result.rows[0]?.readOnly ?? '');
}

async function readMovementGeneration(
  client: PoolClient,
  context: TrustedRequestContext,
): Promise<string> {
  const result = await client.query<{ movementGeneration: string }>(
    `SELECT movement_generation::text AS "movementGeneration"
       FROM north_star_internal.semantic_aggregate_generations
      WHERE tenant_id = $1 AND environment_id = $2`,
    [context.tenantId, context.environmentId],
  );
  return result.rows[0]?.movementGeneration ?? '0';
}

/**
 * Exported only as a test seam: the raw-property absence is a fact about the
 * returned OBJECT, and the type already claims the property is gone, so a
 * control has to observe the object itself.
 */
export async function selectAnchors(
  client: PoolClient,
  context: TrustedRequestContext,
): Promise<AnchorRow[]> {
  const result = await client.query<AnchorRow>(
    `SELECT anchor.cache_key AS "cacheKey",
            anchor.tenant_id::text AS "tenantId",
            anchor.environment_id::text AS "environmentId",
            anchor.principal_id::text AS "principalId",
            anchor.release_content_hash AS "releaseContentHash",
            anchor.filter_plan_digest AS "filterPlanDigest",
            anchor.temporal_horizons AS "temporalHorizons",
            anchor.result_kind AS "resultKind",
            anchor.result_precision AS "resultPrecision",
            anchor.result_scale AS "resultScale",
            anchor.selection_id AS "selectionId",
            anchor.base_unit_id AS "baseUnitId",
            anchor.anchor_digest AS "anchorDigest",
            anchor.movement_generation::text AS "movementGeneration",
            anchor.query_id AS "queryId",
            anchor.legal_entity_ids::text[] AS "legalEntityIds",
            anchor.parameter_values AS "parameterValues",
            anchor.balance_value AS "balanceValue",
            (
              SELECT count(*)::text
                FROM north_star_internal.semantic_aggregate_anchor_discrepancies
                       AS recorded
               WHERE recorded.tenant_id = anchor.tenant_id
                 AND recorded.environment_id = anchor.environment_id
                 AND recorded.cache_key = anchor.cache_key
            ) AS "recordedDiscrepancyCount"
       FROM north_star_internal.semantic_aggregate_anchors AS anchor
      WHERE anchor.tenant_id = $1 AND anchor.environment_id = $2
      ORDER BY anchor.cache_key`,
    [context.tenantId, context.environmentId],
  );
  return result.rows.map((row) => {
    // Destructured out, not merely undeclared. Spreading the row carried the
    // raw array onto every anchor object beside its normalized form: invisible
    // to the type, present at runtime, and reusable by the next consumer.
    const { legalEntityIds, ...rest } = row as unknown as Omit<
      AnchorRow,
      'legalEntityScope'
    > & { legalEntityIds: unknown };
    return Object.freeze({
      ...rest,
      legalEntityScope: normalizeAnchorScope(legalEntityIds),
    });
  });
}

function normalizeAnchorScope(value: unknown): NormalizedAnchorScope {
  if (!Array.isArray(value) || value.length === 0) {
    return Object.freeze({
      ids: Object.freeze([]),
      rendered: renderStoredScope(value),
      wellFormed: false,
    });
  }
  const ids: string[] = [];
  let wellFormed = true;
  for (const member of value) {
    if (typeof member === 'string' && VERSIONED_ID_ANY_CASE.test(member)) {
      ids.push(member.toLowerCase());
    } else {
      wellFormed = false;
    }
  }
  // A well-formed scope reads as the identifiers themselves; only a malformed
  // one costs the operator the raw shape, which is exactly when they need it.
  return Object.freeze({
    ids: Object.freeze(ids),
    rendered: wellFormed ? ids.join(',') : renderStoredScope(value),
    wellFormed,
  });
}

function renderStoredScope(value: unknown): string {
  let rendered: string;
  try {
    rendered = JSON.stringify(value) ?? String(value);
  } catch {
    rendered = '(unrenderable)';
  }
  return rendered.length > 200 ? `${rendered.slice(0, 200)}…` : rendered;
}

async function sumMovementLedger(
  client: PoolClient,
  binding: ReconciliationStorageBinding,
  context: TrustedRequestContext,
  legalEntityIds: readonly string[],
  parameters: RecognizedAnchorParameters,
): Promise<string | null> {
  const movement = binding.movement;
  const result = await client.query<{ balance: string }>(
    `SELECT COALESCE(SUM(${quoted(binding.movementQuantityColumn)}), 0)::text
              AS balance
       FROM ${table(binding, movement)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(movement.legalEntityColumn)} = ANY($3::uuid[])
        AND ${quoted(requiredColumn(movement, 'inventory_movement_item_id'))} = $4
        AND ${quoted(requiredColumn(movement, 'inventory_movement_location_id'))} = $5
        AND ${quoted(requiredColumn(movement, 'inventory_movement_effective_at'))} <= $6::timestamptz
        AND ${quoted(requiredColumn(movement, 'inventory_movement_recorded_at'))} <= $7::timestamptz
        AND ${quoted(movement.archiveColumn)} IS NULL`,
    [
      context.tenantId,
      context.environmentId,
      [...legalEntityIds],
      parameters.itemId,
      parameters.locationId,
      parameters.atTime,
      parameters.recordedAtHorizon,
    ],
  );
  const scaled = parseStoredDecimal(result.rows[0]?.balance ?? '0');
  return scaled === null ? null : scaledToDecimal(scaled);
}

/**
 * Both sides in ONE statement, deliberately.
 *
 * Two statements would be two `READ COMMITTED` snapshots, and any writer that
 * commits between them splits the comparison: a transaction line is an ordinary
 * updatable entity whose updates do not advance the aggregate generation, so the
 * generation guard alone cannot make the pair coherent. Reading the documents
 * and the movements they produced in a single statement removes the race for
 * every writer rather than for the one this module happens to know about.
 */
async function selectSourceDocumentSnapshot(
  client: PoolClient,
  binding: ReconciliationStorageBinding,
  context: TrustedRequestContext,
  legalEntityIds: readonly string[],
): Promise<SourceDocumentSnapshot> {
  const line = binding.transactionLine;
  const header = binding.transaction;
  const movement = binding.movement;
  const result = await client.query<{
    lines: SourceDocumentLineRow[];
    movements: LedgerMovementRow[];
  }>(
    `WITH document_line AS (
       SELECT line.${quoted(line.recordIdColumn)}::text AS "transactionLineId",
              header.${quoted(header.recordIdColumn)}::text AS "transactionId",
              line.${quoted(binding.transactionLineItemColumn)}::text AS "itemId",
              line.${quoted(binding.transactionLineFromLocationColumn)}::text
                AS "fromLocationId",
              line.${quoted(binding.transactionLineToLocationColumn)}::text
                AS "toLocationId",
              line.${quoted(binding.transactionLineQuantityColumn)}::text
                AS "quantity",
              line.${quoted(binding.transactionLineNumberColumn)}::text
                AS "lineNumber",
              line.${quoted(binding.transactionLineUnitColumn)}::text AS "unitId",
              ${binding.transactionLineTrackingColumn ? `line.${quoted(binding.transactionLineTrackingColumn)}::text` : 'NULL::text'}
                AS "trackingNumber",
              header.${quoted(binding.transactionTypeColumn)}::text
                AS "transactionType",
              header.${quoted(binding.transactionSourceTypeColumn)}::text
                AS "transactionSourceType",
              header.${quoted(binding.transactionSourceIdColumn)}::text
                AS "transactionSourceId",
              line.${quoted(line.legalEntityColumn)}::text AS "legalEntityId",
              header.${quoted(binding.transactionReasonCodeColumn)}::text
                AS "reasonCode",
              header.${quoted(binding.transactionReasonNarrativeColumn)}::text
                AS "reasonNarrative",
              to_char(
                header.${quoted(binding.transactionEffectiveAtColumn)}
                  AT TIME ZONE 'UTC',
                'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'
              ) AS "effectiveAt"
         FROM ${table(binding, line)} AS line
         JOIN ${table(binding, header)} AS header
           ON header.tenant_id = line.tenant_id
          AND header.environment_id = line.environment_id
          AND header.${quoted(header.recordIdColumn)} =
              line.${quoted(binding.transactionLineRelationToTransactionColumn)}
        WHERE line.tenant_id = $1 AND line.environment_id = $2
          AND line.${quoted(line.legalEntityColumn)} = ANY($3::uuid[])
          AND line.${quoted(line.archiveColumn)} IS NULL
          AND header.${quoted(header.archiveColumn)} IS NULL
          AND header.${quoted(binding.transactionStateColumn)} = $4
     ), linked_movement AS (
       SELECT ${quoted(movement.recordIdColumn)}::text AS "movementId",
              ${quoted(binding.movementRelationToLineColumn)}::text
                AS "transactionLineId",
              ${quoted(requiredColumn(movement, 'inventory_movement_item_id'))}::text
                AS "itemId",
              ${quoted(requiredColumn(movement, 'inventory_movement_location_id'))}::text
                AS "locationId",
              ${quoted(binding.movementQuantityColumn)}::text AS "quantityDelta",
              ${movement.columns.has('inventory_movement_tracking_number') ? `${quoted(requiredColumn(movement, 'inventory_movement_tracking_number'))}::text` : 'NULL::text'}
                AS "trackingNumber",
              ${quoted(requiredColumn(movement, 'inventory_movement_unit_id'))}::text
                AS "unitId",
              ${quoted(requiredColumn(movement, 'inventory_movement_source_type'))}::text
                AS "sourceType",
              ${quoted(requiredColumn(movement, 'inventory_movement_source_id'))}::text
                AS "sourceId",
              ${quoted(movement.legalEntityColumn)}::text AS "legalEntityId",
              ${quoted(requiredColumn(movement, 'inventory_movement_source_line'))}::text
                AS "sourceLine",
              ${quoted(requiredColumn(movement, 'inventory_movement_posting_role'))}::text
                AS "postingRole",
              ${quoted(requiredColumn(movement, 'inventory_movement_reason_code'))}::text
                AS "reasonCode",
              ${quoted(requiredColumn(movement, 'inventory_movement_reason_narrative'))}::text
                AS "reasonNarrative",
              ${quoted(binding.movementRelationToTransactionColumn)}::text
                AS "transactionId",
              to_char(
                ${quoted(requiredColumn(movement, 'inventory_movement_effective_at'))}
                  AT TIME ZONE 'UTC',
                'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'
              ) AS "effectiveAt"
         FROM ${table(binding, movement)}
        WHERE tenant_id = $1 AND environment_id = $2
          AND ${quoted(movement.legalEntityColumn)} = ANY($3::uuid[])
          AND ${quoted(movement.archiveColumn)} IS NULL
     )
     SELECT
       COALESCE(
         (
           SELECT jsonb_agg(
                    to_jsonb(document_line)
                    ORDER BY document_line."transactionLineId"
                  )
             FROM document_line
         ),
         '[]'::jsonb
       ) AS lines,
       COALESCE(
         (
           SELECT jsonb_agg(
                    to_jsonb(linked_movement)
                    ORDER BY linked_movement."movementId"
                  )
             FROM linked_movement
         ),
         '[]'::jsonb
       ) AS movements`,
    [
      context.tenantId,
      context.environmentId,
      [...legalEntityIds],
      binding.transactionPostedState,
    ],
  );
  const snapshot = result.rows[0];
  if (!snapshot) {
    throw new InventoryReconciliationError(
      'INVENTORY_RECONCILIATION_STORAGE_INVALID',
      'source-document snapshot returned no row',
    );
  }
  return Object.freeze({
    lines: snapshot.lines,
    movements: snapshot.movements,
  });
}

function postedStockSubjectId(
  row: Pick<
    PostedStockLedgerRow | PostedStockProjectionRow,
    'itemId' | 'legalEntityId' | 'locationId'
  >,
): string {
  return `posted-stock:${row.legalEntityId}:${row.itemId}:${row.locationId}`;
}

async function selectPostedStockSnapshot(
  client: PoolClient,
  binding: ReconciliationStorageBinding,
  context: TrustedRequestContext,
  legalEntityIds: readonly string[],
): Promise<PostedStockSnapshot> {
  const movement = binding.movement;
  const balance = binding.postedStockBalance;
  const result = await client.query<{
    ledger: PostedStockLedgerRow[];
    projection: PostedStockProjectionRow[];
  }>(
    `WITH ledger AS (
       SELECT ${quoted(movement.legalEntityColumn)}::text AS "legalEntityId",
              ${quoted(requiredColumn(movement, 'inventory_movement_item_id'))}::text AS "itemId",
              ${quoted(requiredColumn(movement, 'inventory_movement_location_id'))}::text AS "locationId",
              SUM(${quoted(binding.movementQuantityColumn)})::text AS "postedQuantity",
              MIN(${quoted(requiredColumn(movement, 'inventory_movement_unit_id'))})::text AS "unitId",
              count(DISTINCT ${quoted(requiredColumn(movement, 'inventory_movement_unit_id'))})::text AS "unitCount",
              count(*)::text AS "movementCount"
         FROM ${table(binding, movement)}
        WHERE tenant_id = $1 AND environment_id = $2
          AND ${quoted(movement.legalEntityColumn)} = ANY($3::uuid[])
          AND ${quoted(movement.archiveColumn)} IS NULL
        GROUP BY ${quoted(movement.legalEntityColumn)},
                 ${quoted(requiredColumn(movement, 'inventory_movement_item_id'))},
                 ${quoted(requiredColumn(movement, 'inventory_movement_location_id'))}
     ), projection AS (
       SELECT ${quoted(balance.recordIdColumn)}::text AS "recordId",
              ${quoted(balance.legalEntityColumn)}::text AS "legalEntityId",
              ${quoted(binding.postedStockBalanceItemColumn)}::text AS "itemId",
              ${quoted(binding.postedStockBalanceLocationColumn)}::text AS "locationId",
              ${quoted(binding.postedStockBalanceQuantityColumn)}::text AS "postedQuantity",
              ${quoted(binding.postedStockBalanceUnitColumn)}::text AS "unitId"
         FROM ${table(binding, balance)}
        WHERE tenant_id = $1 AND environment_id = $2
          AND ${quoted(balance.legalEntityColumn)} = ANY($3::uuid[])
          AND ${quoted(balance.archiveColumn)} IS NULL
     )
     SELECT COALESCE(
              (SELECT jsonb_agg(to_jsonb(ledger)
                                ORDER BY "legalEntityId", "itemId", "locationId")
                 FROM ledger),
              '[]'::jsonb
            ) AS ledger,
            COALESCE(
              (SELECT jsonb_agg(to_jsonb(projection)
                                ORDER BY "legalEntityId", "itemId", "locationId", "recordId")
                 FROM projection),
              '[]'::jsonb
            ) AS projection`,
    [context.tenantId, context.environmentId, [...legalEntityIds]],
  );
  const snapshot = result.rows[0];
  if (!snapshot) {
    throw new InventoryReconciliationError(
      'INVENTORY_RECONCILIATION_STORAGE_INVALID',
      'posted-stock snapshot returned no row',
    );
  }
  return Object.freeze({
    ledger: Object.freeze(snapshot.ledger),
    projection: Object.freeze(snapshot.projection),
  });
}

function validatedScope(scope: InventoryReconciliationScopeV1): string[] {
  if (typeof scope.scopeId !== 'string' || scope.scopeId.trim() === '') {
    throw new InventoryReconciliationError(
      'INVENTORY_RECONCILIATION_SCOPE_INVALID',
      'a reconciliation scope must be named',
    );
  }
  if (
    !Array.isArray(scope.legalEntityIds) ||
    scope.legalEntityIds.length === 0
  ) {
    throw new InventoryReconciliationError(
      'INVENTORY_RECONCILIATION_SCOPE_INVALID',
      'a reconciliation scope must name at least one legal entity',
    );
  }
  const legalEntityIds = scope.legalEntityIds.map((legalEntityId) => {
    if (
      typeof legalEntityId !== 'string' ||
      !VERSIONED_ID_ANY_CASE.test(legalEntityId)
    ) {
      throw new InventoryReconciliationError(
        'INVENTORY_RECONCILIATION_SCOPE_INVALID',
        'a reconciliation scope legal entity must be a UUID',
      );
    }
    return legalEntityId.toLowerCase();
  });
  if (new Set(legalEntityIds).size !== legalEntityIds.length) {
    throw new InventoryReconciliationError(
      'INVENTORY_RECONCILIATION_SCOPE_INVALID',
      'a reconciliation scope repeats a legal entity',
    );
  }
  return legalEntityIds;
}

function validateRegistration(
  registration: InventoryReconciliationRegistrationV1,
): void {
  const ids = registration.aggregateParameterIds;
  const declared = [
    registration.aggregateQueryId,
    ids.atTime,
    ids.itemId,
    ids.legalEntityId,
    ids.locationId,
    ids.recordedAtHorizon,
  ];
  if (declared.some((id) => typeof id !== 'string' || id.trim() === '')) {
    throw new InventoryReconciliationError(
      'INVENTORY_RECONCILIATION_STORAGE_INVALID',
      'reconciliation requires the declaring package aggregate identities',
    );
  }
  if (new Set(declared).size !== declared.length) {
    throw new InventoryReconciliationError(
      'INVENTORY_RECONCILIATION_STORAGE_INVALID',
      'reconciliation aggregate identities must be distinct',
    );
  }
  if (
    registration.storageTarget.providerAbi.managedSchema !==
      'north_star_module' ||
    registration.storageTarget.providerAbi.runtimeRole !==
      'north_star_module_runtime'
  ) {
    throw new InventoryReconciliationError(
      'INVENTORY_RECONCILIATION_STORAGE_INVALID',
      'reconciliation requires the admitted managed storage ABI',
    );
  }
}

type StorageEntityTarget = StorageTargetPayloadV1['entities'][number];

function resolveReconciliationStorage(
  target: StorageTargetPayloadV1,
): ReconciliationStorageBinding {
  const entity = (suffix: string): StorageEntityTarget => {
    const matches = target.entities.filter((candidate) =>
      candidate.entityId.endsWith(`:entity.${suffix}`),
    );
    if (matches.length !== 1) {
      throw new InventoryReconciliationError(
        'INVENTORY_RECONCILIATION_STORAGE_INVALID',
        `storage target must contain exactly one ${suffix} entity`,
      );
    }
    return matches[0]!;
  };
  const movementEntity = entity('inventory_movement');
  const postedStockBalanceEntity = entity('posted_stock_balance');
  const transactionEntity = entity('inventory_transaction');
  const transactionLineEntity = entity('inventory_transaction_line');
  if (
    !movementEntity.factStorage ||
    movementEntity.factStorage.mutability !== 'appendOnly'
  ) {
    throw new InventoryReconciliationError(
      'INVENTORY_RECONCILIATION_STORAGE_INVALID',
      'storage target lacks the frozen append-only movement contract',
    );
  }
  assertMovementColumnsClassified(movementEntity);
  const movement = bindEntity(movementEntity);
  const postedStockBalance = bindEntity(postedStockBalanceEntity);
  const transaction = bindEntity(transactionEntity);
  const transactionLine = bindEntity(transactionLineEntity);
  const movementPostingRole = enumOptions(
    movementEntity,
    'inventory_movement_posting_role',
  );
  const transactionState = enumOptions(
    transactionEntity,
    'inventory_transaction_state',
  );
  const transactionType = enumOptions(
    transactionEntity,
    'inventory_transaction_type',
  );
  const pins = stockSendBackMembers(movementEntity.entityId.split(':')[0]!);
  const documentTypes = new Map<string, { role: string; negative: boolean }>();
  for (const { block } of target.documentStock?.operations ?? []) {
    // A unit's transfer reconciles as every transfer does.
    if (block.effect === 'transfer') continue;
    const role = pins.movement[block.effect],
      type = pins.transaction[block.effect];
    if (movementPostingRole.includes(role) && transactionType.includes(type))
      documentTypes.set(type, {
        role,
        negative: block.effect === 'issue' || block.effect === 'sendBack',
      });
  }
  // SUPPLIER-RETURN-1: goods sent back leave under their own role and type.
  const returned = (options: readonly string[]) =>
    options.find((option) => option.endsWith('_supplier_return'));
  const returnRole = returned(movementPostingRole),
    returnType = returned(transactionType);
  if (returnRole && returnType)
    documentTypes.set(returnType, { role: returnRole, negative: true });
  return Object.freeze({
    movement,
    documentTypes,
    movementPostingRoleReceipt:
      movementPostingRole.find((option) => option.endsWith('_receipt')) ?? null,
    transactionReceiptType: target.entities.some((entity) =>
      entity.entityId.endsWith(':entity.goods_receipt'),
    )
      ? (transactionType.find((option) => option.endsWith('_goods_receipt')) ??
        null)
      : null,
    // RECONCILE-SHIPMENTS-1. The shipment family exists exactly when the
    // release carries the shipment entity; both options are then required, so
    // a release that ships but lost either option fails construction instead
    // of silently reconciling every shipment as an unknown type.
    ...(target.entities.some((entity) =>
      entity.entityId.endsWith(':entity.shipment'),
    )
      ? {
          movementPostingRoleShipment: uniqueEnumOption(
            movementPostingRole,
            'shipment',
          ),
          transactionShipmentType: uniqueEnumOption(
            transactionType,
            'shipment',
          ),
        }
      : { movementPostingRoleShipment: null, transactionShipmentType: null }),
    movementPostingRoleAdjustment: uniqueEnumOption(
      movementPostingRole,
      'adjustment',
    ),
    movementPostingRoleCorrection: uniqueEnumOption(
      movementPostingRole,
      'correction',
    ),
    movementPostingRoleCount: uniqueEnumOption(movementPostingRole, 'count'),
    movementPostingRoleTransfer: uniqueEnumOption(
      movementPostingRole,
      'transfer',
    ),
    movementQuantityColumn: requiredColumn(
      movement,
      'inventory_movement_quantity_delta',
    ),
    movementRelationToLineColumn: requiredRelationColumn(
      target,
      movementEntity,
      'inventory_transaction_line',
    ),
    movementRelationToTransactionColumn: requiredRelationColumn(
      target,
      movementEntity,
      'inventory_transaction',
    ),
    postedStockBalance,
    postedStockBalanceItemColumn: requiredColumn(
      postedStockBalance,
      'posted_stock_balance_item_id',
    ),
    postedStockBalanceLocationColumn: requiredColumn(
      postedStockBalance,
      'posted_stock_balance_location_id',
    ),
    postedStockBalanceQuantityColumn: requiredColumn(
      postedStockBalance,
      'posted_stock_balance_posted_quantity',
    ),
    postedStockBalanceUnitColumn: requiredColumn(
      postedStockBalance,
      'posted_stock_balance_unit_id',
    ),
    schemaName: target.providerAbi.managedSchema,
    transaction,
    transactionAdjustmentType: uniqueEnumOption(transactionType, 'adjustment'),
    transactionCountCorrectionType: uniqueEnumOption(
      transactionType,
      'count_correction',
    ),
    transactionEffectiveAtColumn: requiredColumn(
      transaction,
      'inventory_transaction_effective_at',
    ),
    transactionLine,
    transactionLineFromLocationColumn: requiredColumn(
      transactionLine,
      'inventory_transaction_line_from_location_id',
    ),
    transactionLineItemColumn: requiredColumn(
      transactionLine,
      'inventory_transaction_line_item_id',
    ),
    transactionLineNumberColumn: requiredColumn(
      transactionLine,
      'inventory_transaction_line_line_number',
    ),
    transactionLineQuantityColumn: requiredColumn(
      transactionLine,
      'inventory_transaction_line_quantity',
    ),
    transactionLineRelationToTransactionColumn: requiredRelationColumn(
      target,
      transactionLineEntity,
      'inventory_transaction',
    ),
    transactionLineToLocationColumn: requiredColumn(
      transactionLine,
      'inventory_transaction_line_to_location_id',
    ),
    transactionLineTrackingColumn:
      transactionLine.columns.get(
        'inventory_transaction_line_tracking_number',
      ) ?? null,
    transactionLineUnitColumn: requiredColumn(
      transactionLine,
      'inventory_transaction_line_unit_id',
    ),
    transactionPostedState: uniqueEnumOption(transactionState, 'posted'),
    transactionReasonCodeColumn: requiredColumn(
      transaction,
      'inventory_transaction_reason_code',
    ),
    transactionReasonNarrativeColumn: requiredColumn(
      transaction,
      'inventory_transaction_reason_narrative',
    ),
    transactionSourceIdColumn: requiredColumn(
      transaction,
      'inventory_transaction_source_id',
    ),
    transactionSourceTypeColumn: requiredColumn(
      transaction,
      'inventory_transaction_source_type',
    ),
    transactionStateColumn: requiredColumn(
      transaction,
      'inventory_transaction_state',
    ),
    transactionTransferType: uniqueEnumOption(transactionType, 'transfer'),
    transactionTypeColumn: requiredColumn(
      transaction,
      'inventory_transaction_type',
    ),
  });
}

/**
 * The completeness ratchet. Reads the produced artifact -- the compiled column
 * list -- rather than parsing source, so it observes rather than proxies
 * (AGENTS.md section 6).
 */
function assertMovementColumnsClassified(entity: StorageEntityTarget): void {
  // The infrastructure columns this ratchet cannot see are enumerated so the
  // boundary is checkable rather than prose: every one the entity actually
  // carries must carry a recorded decision.
  const infrastructure = [
    ...entity.scopeKeyColumns,
    entity.recordIdentity.column,
    ...(entity.legalEntity ? [entity.legalEntity.column] : []),
    ...(entity.factStorage ? [entity.factStorage.businessPeriod.column] : []),
  ];
  const undecided = infrastructure.filter(
    (column) => !Object.hasOwn(MOVEMENT_INFRASTRUCTURE_CLASSIFICATION, column),
  );
  if (undecided.length > 0) {
    throw new InventoryReconciliationError(
      'INVENTORY_RECONCILIATION_STORAGE_INVALID',
      `movement infrastructure columns are unclassified: ${undecided.join(', ')}`,
    );
  }
  const columns = entity.columns
    .map((column) => column.canonicalFieldId.split(':field.').at(-1))
    .filter((local): local is string => local !== undefined)
    .toSorted();
  const classified = Object.keys(MOVEMENT_COLUMN_CLASSIFICATION).toSorted();
  const unclassified = columns.filter(
    (local) => !Object.hasOwn(MOVEMENT_COLUMN_CLASSIFICATION, local),
  );
  if (unclassified.length > 0) {
    throw new InventoryReconciliationError(
      'INVENTORY_RECONCILIATION_STORAGE_INVALID',
      `movement columns are unclassified: ${unclassified.join(', ')}`,
    );
  }
  const absent = classified.filter((local) => !columns.includes(local));
  if (absent.length > 0) {
    throw new InventoryReconciliationError(
      'INVENTORY_RECONCILIATION_STORAGE_INVALID',
      `classified movement columns no longer exist: ${absent.join(', ')}`,
    );
  }
}

function bindEntity(entity: StorageEntityTarget): EntityBinding {
  if (!entity.legalEntity) {
    throw new InventoryReconciliationError(
      'INVENTORY_RECONCILIATION_STORAGE_INVALID',
      `entity ${entity.entityId} is not legal-entity scoped`,
    );
  }
  const columns = new Map<string, string>();
  for (const column of entity.columns) {
    const local = column.canonicalFieldId.split(':field.').at(-1);
    if (!local || columns.has(local)) {
      throw new InventoryReconciliationError(
        'INVENTORY_RECONCILIATION_STORAGE_INVALID',
        `entity ${entity.entityId} contains ambiguous field metadata`,
      );
    }
    columns.set(local, safeIdentifier(column.physicalName));
  }
  return Object.freeze({
    archiveColumn: safeIdentifier(entity.archive.archivedAtColumn),
    columns,
    legalEntityColumn: safeIdentifier(entity.legalEntity.column),
    recordIdColumn: safeIdentifier(entity.recordIdentity.column),
    tableName: safeIdentifier(entity.physicalTableName),
  });
}

function requiredColumn(entity: EntityBinding, localId: string): string {
  const column = entity.columns.get(localId);
  if (!column) {
    throw new InventoryReconciliationError(
      'INVENTORY_RECONCILIATION_STORAGE_INVALID',
      `storage target lacks field ${localId}`,
    );
  }
  return column;
}

function enumOptions(
  entity: StorageEntityTarget,
  localId: string,
): readonly string[] {
  const column = entity.columns.find(
    (candidate) =>
      candidate.canonicalFieldId.split(':field.').at(-1) === localId,
  );
  if (!column) {
    throw new InventoryReconciliationError(
      'INVENTORY_RECONCILIATION_STORAGE_INVALID',
      `storage target lacks field ${localId}`,
    );
  }
  return column.fieldContract.enumOptionIds;
}

function uniqueEnumOption(
  optionIds: readonly string[],
  suffix: string,
): string {
  const matches = optionIds.filter((option) => option.endsWith(`_${suffix}`));
  if (matches.length !== 1) {
    throw new InventoryReconciliationError(
      'INVENTORY_RECONCILIATION_STORAGE_INVALID',
      `storage target lacks unique enum option ${suffix}`,
    );
  }
  return matches[0]!;
}

function requiredRelationColumn(
  target: StorageTargetPayloadV1,
  source: StorageEntityTarget,
  targetSuffix: string,
): string {
  const relations = target.relations.filter(
    (relation) =>
      relation.sourceEntityId === source.entityId &&
      relation.targetEntityId.endsWith(`:entity.${targetSuffix}`) &&
      relation.relationColumn.origin !== 'field',
  );
  if (relations.length !== 1) {
    throw new InventoryReconciliationError(
      'INVENTORY_RECONCILIATION_STORAGE_INVALID',
      `${source.entityId} lacks unique relation to ${targetSuffix}`,
    );
  }
  return safeIdentifier(relations[0]!.relationColumn.physicalName);
}

function safeIdentifier(identifier: string): string {
  if (!/^[a-z][a-z0-9_]{0,62}$/u.test(identifier)) {
    throw new InventoryReconciliationError(
      'INVENTORY_RECONCILIATION_STORAGE_INVALID',
      `storage identifier ${identifier} is not a safe lowercase identifier`,
    );
  }
  return identifier;
}

function table(
  binding: ReconciliationStorageBinding,
  entity: EntityBinding,
): string {
  return `${quoted(binding.schemaName)}.${quoted(entity.tableName)}`;
}

function quoted(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

/**
 * Returns `null` rather than throwing, and rather than coercing, for anything
 * outside `numeric(38,18)`. The declared column bound is 38 significant digits;
 * an unbounded sum of two maximal movements exceeds it, and the compiled query
 * would raise on the same value. Silently comparing such a value would let a
 * corrupt anchor reconcile as consistent, so the caller reports it unverifiable.
 */
function parseStoredDecimal(value: string): bigint | null {
  if (!storedDecimalPattern.test(value)) return null;
  const negative = value.startsWith('-');
  const unsigned = negative ? value.slice(1) : value;
  const [whole = '0', fraction = ''] = unsigned.split('.');
  if (fraction.length > 18) return null;
  const scaled =
    BigInt(whole) * scaleFactor + BigInt(fraction.padEnd(18, '0') || '0');
  // The bound is on the SCALED magnitude, not on the digits written. A
  // twenty-one digit integer carries no fraction yet still needs thirty-nine
  // digits once scaled, so a "total digits" test would admit a value the column
  // cannot hold.
  if (scaled >= maximumScaledMagnitude) return null;
  return negative ? -scaled : scaled;
}

/** The canonical form when the value is in contract, the raw text when not. */
function renderedStoredDecimal(value: string): string {
  const scaled = parseStoredDecimal(value);
  return scaled === null ? value : scaledToDecimal(scaled);
}

function scaledToDecimal(value: bigint): string {
  const negative = value < 0n;
  const absoluteValue = negative ? -value : value;
  const whole = absoluteValue / scaleFactor;
  const fraction = String(absoluteValue % scaleFactor)
    .padStart(18, '0')
    .replace(/0+$/u, '');
  const rendered =
    fraction.length === 0 ? String(whole) : `${String(whole)}.${fraction}`;
  return negative && absoluteValue !== 0n ? `-${rendered}` : rendered;
}
