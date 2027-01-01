import { toldShort } from '../../runtime/src/asked-short.js';
import {
  absentColumns,
  requireAllowedChange,
  type AbsentColumns,
} from './absent-row.js';
import { saysItWaits, settlePress } from './ready-before.js';
import { isRuntimeLogin, worksAsRuntimeLogin } from './runtime-logins.js';
import { currencySentence } from '../../canonical-model/src/currency-words.js';
import type { StateWriter } from './record-state-move.js';
import type { LegacyStockApproval } from './stock-accounting-approval.js';
import { supplierCreditRefusal } from './supplier-credit-words.js';
import { stockTransferSentence } from './stock-transfer-books.js';
import {
  RETURN_VALUE_SENTENCE,
  VOID_VALUE_SENTENCE,
} from './document-stock-back-cost.js';
import {
  afterItsArrival,
  readStockCosts,
} from './document-stock-cost-inputs.js';
import type { FrozenCost } from './document-stock-cost.js';
import type { CostMovement } from './inventory-valuation.js';
import { ModuleRuntimeInterpreterError } from './module-runtime-interpreter.js';
import {
  POSTING_KERNEL_DOCUMENT_FAMILIES,
  stockDocumentMembers,
  stockSendBackMembers,
} from '../../canonical-model/src/inventory-document-posting.js';
import {
  DOCUMENT_STOCK_DEPENDENCY_ROOT,
  DOCUMENT_RETURN_DEPENDENCY_ROOT,
  DOCUMENT_VALUED_DEPENDENCY_ROOT,
  DOCUMENT_RECEIVE_DEPENDENCY_ROOT,
  DOCUMENT_PRICED_RECEIVE_DEPENDENCY_ROOT,
  DOCUMENT_TRANSFER_DEPENDENCY_ROOT,
  DOCUMENT_PART_RETURN_DEPENDENCY_ROOT,
  DOCUMENT_SEND_BACK_DEPENDENCY_ROOT,
  receiveMembers,
} from '../../compiler/src/document-stock-dependencies.js';
import {
  approvalRequired,
  costsNotSeen,
  landed,
  readDocumentStock,
  stale,
  transitionDocumentStock,
  unavailable,
  type DocumentStockBinding,
  type DocumentStockImage,
  DocumentReferenceChanged,
} from './document-stock.js';
import {
  CustodyBookingRefused,
  CustodyImageChanged,
  readCustodyImage,
  type CustodyBinding,
  type CustodyBookingCommand,
  type CustodyBookingResult,
  type CustodyImage,
  type CustodyPhase,
  type CustodySubject,
} from './document-stock-custody.js';
import type { UnitTransferHost } from './unit-stock-transfer.js';
import { refuseHeldStock, type HeldHere } from './held-stock.js';
import {
  itemFollowed,
  recordedBefore,
  type FollowedMode,
  type FollowedOf,
} from './item-followed.js';
import { expiredLotRefusal, takeExpiredLots } from './stock-lot-expiry.js';
import { bookedStockRefusal } from './booked-stock-refusal.js';
import { currentPolicyVersionOf } from './current-policy.js';
import {
  carryFault,
  noteLostCommit,
} from '../../runtime/src/operation-fault.js';
import { leasedAsk } from '../../runtime/src/request-context.js';
import { runWriteCheck, setTrustedIdentity } from './request-context.js';
import { closedThroughWords } from '../../runtime/src/company-time.js';
import { calendarAt, daySpans } from './day-spans.js';
import { companyAccountHorizon } from './open-item-detail.js';
import {
  recordWriterAttempt,
  writerConnection,
} from './record-writer-transaction.js';
import { passesThrough } from './direct-delivery.js';
import { recordCreations } from './record-creation-occurrences.js';
import { asRuntime, ExchangeMoveRefused } from './record-holds.js';
import {
  givingHosts,
  holdForWaiting,
  leftForWaiting,
  planGivingWay,
  waitingHosts,
} from './waiting-stock.js';
import {
  applyLineStockHoldRelief,
  lineStockHoldIdentityKey,
  lineStockHoldReadBackColumns,
  holdReliefEnds,
  lineStockHoldReliefAt,
  lockArrivalHosts,
  lockWaitingHosts,
  lockLineStockHost,
  planLineStockArrivals,
  planLineStockHoldRelief,
  planLineStockPutBackHold,
  planLineStockSentBack,
  type FreedStock,
  type LineStockHoldRelief,
  type LineStockHoldReliefWrite,
} from './line-stock-hold.js';
import { closeReturnedLines, planReturnClosing } from './line-stock-owed.js';
import { createHash, randomUUID } from 'node:crypto';
import { overtakenError } from './count-overtaken.js';
import type { PostedCounts } from './later-count.js';
import type { StockMoves } from './moved-since-count.js';
import { mergedAway } from './record-merge-lock.js';
import { MERGED_CARRY, mergedInto } from './record-merge-state.js';
import { planCarry, stockInBooks } from './record-merge-carry.js';
import {
  InventoryPostingError,
  type InventoryPostingErrorCode,
  itemMergedSentence,
} from './inventory-posting-error.js';

import {
  canonicalize,
  canonicalizeAndHash,
  readsStockCost,
  sharedRecordPermissionId,
  STOCK_COST_UNSEEN_PERMISSION_ID,
  STOCK_COST_UNSEEN_RESOURCE_ID,
} from '@north-star/canonical-model';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import {
  assertTrustedRequestContext,
  type TrustedRequestContext,
} from '@north-star/runtime';
import type { Pool, PoolClient } from 'pg';

import { INVENTORY_CONTRACT_V1 } from '../../domain/src/inventory/contracts.js';
import {
  billPriceSentence,
  stockCostSentence,
} from '../../canonical-model/src/stock-cost.js';
import { lockFinishedRecord } from './document-stock-finish.js';
import { openingItem, stockDifferenceSentence } from './stock-difference.js';
import { leavingUnpriced } from './stock-waits.js';
import { NO_CALENDAR } from '../../canonical-model/src/calendar-words.js';
import {
  bringsGoodsIn,
  stockBackDays,
} from '../../canonical-model/src/far-dates.js';
import { stockFinishSentence } from '../../canonical-model/src/stock-finish.js';
import {
  canonicalStockTrackingNumber,
  STOCK_TRACKING_NUMBER_MAX_LENGTH,
  STOCK_TRACKING_SETTING,
} from '../../canonical-model/src/stock-tracking.js';
import {
  ACTION_INVOCATION_VERSION,
  BUSINESS_CHANGE_DOCUMENT_VERSION,
  POLICY_DECISION_EVIDENCE_VERSION,
  TRUST_DOMAIN_EVENT_VERSION,
  TRUST_OUTBOX_VERSION,
  redactBusinessChanges,
  redactEvidenceMetadata,
  type BusinessFieldChangeInput,
  type InvocationChannel,
  type ResolvedActorAttribution,
  type TrustedActorEnvelope,
} from '../../platform-runtime/src/trust/contracts.js';
import {
  loadInventoryPostingConfiguration,
  type InventoryPostingConfiguration,
} from './migrations.js';
import {
  acquireStockIdentityLocks,
  STOCK_IDENTITY_LOCK_NAMESPACE,
  type ScopedStockIdentityV1,
} from './stock-serializer.js';
import {
  askedRows,
  byQuestion,
  ofStocks,
  stockKey,
  stockParameters,
  together,
  writeRows,
  type Stock,
} from './posting-rows.js';
import { lockReservedStocks, shippedBy } from './reserved-stock.js';
import { assertTrustedActorEnvelope } from './trust/trusted-actor-envelope.js';
import {
  RECEIPT_KIND_OPTIONS,
  RECEIVING_CAPABILITY_ID,
  RECEIVING_CAPABILITY_VERSION,
  receiptBinding,
  lockReceipt,
  assertReceiptBounds,
  writeReceivedProjection,
  receivedLedgers,
  receiptRow,
  receiptRows,
  receiptColumn,
  receiptLineColumn,
  receiptRelation,
  receiptTable,
  receiptOption,
  receiptQuantity,
  receiptDecimal,
  receivedIdentity,
  quoteReceiptIdentifier,
  type ReceiptBinding,
  type LockedReceipt,
  type GoodsReceiptCommand,
  type DerivedGoodsReceiptCommand,
  SUPPLIER_RETURN_CAPABILITY_ID,
} from './goods-receipt.js';
import {
  FULFILLMENT_CAPABILITY_ID,
  FULFILLMENT_CAPABILITY_VERSION,
  fulfillmentBinding,
  fulfillmentColumn,
  canonicalNumber,
  fulfillmentLineColumn,
  heldNumberOf,
  optionalColumn,
  optionalFulfillmentLineColumn,
  storedNumber,
  fulfillmentDecimal,
  fulfillmentOption,
  fulfillmentProjectionIdentity,
  fulfillmentQuantity,
  fulfillmentRelation,
  fulfillmentTable,
  quoteFulfillmentIdentifier,
  type DerivedShipmentCommand,
  stockHoldBinding,
  type FulfillmentBinding,
  type StockHoldBinding,
  type ShipmentCommand,
} from './fulfillment.js';
import {
  holdBusinessWriteFence,
  WRITE_FENCE_REFUSAL_CODE,
  WRITE_FENCE_REFUSAL_MESSAGE,
  type AdmittingGeneration,
} from './write-fence.js';

/**
 * WRITE-FENCE-1: the pointer generation that admitted a posting request
 * (its view's pointer). Required on every posting entry, so no caller can
 * post unfenced; the release is the registration's.
 */
export type PostingAdmission = Pick<AdmittingGeneration, 'pointerId' | 'fence'>;

/**
 * The version this provider IMPLEMENTS, imported from the frozen contract that
 * is its one authority (posting-kernel-admission, 5g3-prog R1). PUR-2b bumped
 * it to 2 because PUR-2a changed the PUBLIC stock-count command's key set, and
 * left three encodings that nothing reconciled: this constant, the contract's
 * `capabilityVersion`, and the module definition's `capabilityRequirement`
 * that `buildCapabilityFacts` carries into a release manifest. The definition
 * now reads the contract, this constant now is the contract's value, and
 * `assertRegisteredCapabilityVersionIsDeclared` -- which runs on entry to
 * `#post`, ahead of the stored-receipt lookup, so that no path can return
 * without it -- refuses a release whose declared fact is not exactly this
 * version. Exact, because ADR-0063 decision 3 defines the number as a MAJOR
 * version with no minor axis: a caller written against one version is refused
 * by another, so no other version satisfies a fact. `assertActiveRelease` is a
 * SEPARATE later check that binds the active pointer and the exact storage
 * artifact, and a stored-receipt replay returns before reaching it; the two
 * halves are stated in ADR-0063's amendment and must not be conflated.
 */
export const INVENTORY_POSTING_CAPABILITY_VERSION =
  INVENTORY_CONTRACT_V1.capabilityVersion;
export const INVENTORY_POSTING_CAPABILITY_ID =
  'northstar.inventory:capability.posting' as const;
export const INVENTORY_POSTING_DEPENDENCY_SET_ROOT =
  'ffd4e9f6103b5c6053c39b62fe64e69dd255cb0c86cfd349ae465ab25179b3d3' as const;
/**
 * PUR-2a. The posting-family roster, keyed by `(capabilityId, familyId)`.
 *
 * A FAMILY is the source entity family a posting executes for, in the same
 * vocabulary the inventory contract already uses for families. `origin` is
 * ADR-0049 section 4's authored/companion axis:
 *
 *  - `authored`  — the caller authored an inventory transaction and hands it
 *                  to the kernel, which validates the draft it was given.
 *  - `companion` — the caller authored the SOURCE document; the inventory
 *                  transaction is a COMPANION the kernel derives and writes
 *                  inside the posting transaction. The source may, and before
 *                  posting must, exist without one.
 *
 * This table is the ROSTER ONLY. Every part each entry names -- entities,
 * relation columns, enum options -- is resolved out of the active release's
 * compiled storage target by `resolvePostingFamilies`, so an entry the release
 * cannot satisfy fails service construction rather than posting. What is
 * frozen here is which families exist; what is compiled and release-verified
 * is everything each family is made of. The packet record states that limit.
 */
interface PostingFamilyRoleDeclarationV1 {
  readonly movementOption: string;
  readonly postingRole: InventoryPostingRoleV1;
  readonly transactionTypeOption: string;
}

interface PostingFamilyCompanionDeclarationV1 {
  readonly companionEntitySuffix: string;
  readonly companionLineEntitySuffix: string;
  readonly numberPrefix: string;
  readonly sourceLineEntitySuffix: string;
}

interface PostingFamilyDeclarationV1 {
  readonly capabilityId:
    | typeof INVENTORY_POSTING_CAPABILITY_ID
    | typeof RECEIVING_CAPABILITY_ID
    | typeof FULFILLMENT_CAPABILITY_ID;
  readonly companion: PostingFamilyCompanionDeclarationV1 | null;
  readonly familyId: string;
  readonly origin: 'authored' | 'companion';
  readonly roles: readonly PostingFamilyRoleDeclarationV1[];
  readonly sourceEntitySuffix: string;
  /** `null` means the caller declares `sourceType`; a string pins it. */
  readonly sourceType: string | null;
}

const INVENTORY_POSTING_FAMILIES_V1 = Object.freeze([
  Object.freeze({
    capabilityId: FULFILLMENT_CAPABILITY_ID,
    companion: {
      companionEntitySuffix: 'inventory_transaction',
      companionLineEntitySuffix: 'inventory_transaction_line',
      numberPrefix: 'SH',
      sourceLineEntitySuffix: 'shipment_line',
    },
    familyId: 'shipment',
    origin: 'companion',
    roles: [
      {
        movementOption: 'shipment',
        postingRole: 'shipment' as const,
        transactionTypeOption: 'shipment',
      },
    ],
    sourceEntitySuffix: 'shipment',
    sourceType: 'shipment',
  }),
  Object.freeze({
    capabilityId: RECEIVING_CAPABILITY_ID,
    companion: {
      companionEntitySuffix: 'inventory_transaction',
      companionLineEntitySuffix: 'inventory_transaction_line',
      numberPrefix: 'GR',
      sourceLineEntitySuffix: 'goods_receipt_line',
    },
    familyId: 'goods_receipt',
    origin: 'companion',
    roles: [
      {
        movementOption: 'receipt',
        postingRole: 'receipt' as const,
        transactionTypeOption: 'goods_receipt',
      },
      // SUPPLIER-RETURN-1: goods sent back, on the same source document.
      {
        movementOption: 'supplier_return',
        postingRole: 'supplierReturn' as const,
        transactionTypeOption: 'supplier_return',
      },
    ],
    sourceEntitySuffix: 'goods_receipt',
    sourceType: 'goodsReceipt',
  }),
  Object.freeze({
    capabilityId: INVENTORY_POSTING_CAPABILITY_ID,
    companion: null,
    familyId: 'inventory_transaction',
    origin: 'authored',
    roles: Object.freeze([
      Object.freeze({
        movementOption: 'adjustment',
        postingRole: 'adjustment',
        transactionTypeOption: 'adjustment',
      }),
      Object.freeze({
        movementOption: 'transfer',
        postingRole: 'transfer',
        transactionTypeOption: 'transfer',
      }),
    ]),
    sourceEntitySuffix: 'inventory_transaction',
    sourceType: null,
  }),
  Object.freeze({
    capabilityId: INVENTORY_POSTING_CAPABILITY_ID,
    companion: Object.freeze({
      companionEntitySuffix: 'inventory_transaction',
      companionLineEntitySuffix: 'inventory_transaction_line',
      numberPrefix: 'SC',
      sourceLineEntitySuffix: 'stock_count_line',
    }),
    familyId: 'stock_count',
    origin: 'companion',
    roles: Object.freeze([
      Object.freeze({
        movementOption: 'count',
        postingRole: 'count',
        transactionTypeOption: 'count_correction',
      }),
      Object.freeze({
        movementOption: 'correction',
        postingRole: 'correction',
        transactionTypeOption: 'count_correction',
      }),
    ]),
    sourceEntitySuffix: 'stock_count',
    sourceType: 'stockCount',
  }),
] as const satisfies readonly PostingFamilyDeclarationV1[]);

const stockCountFamilyId = 'stock_count' as const;
const authoredTransactionFamilyId = 'inventory_transaction' as const;

// Finite hang-prevention bound, not a posting-latency budget or SLA. Fifteen
// seconds leaves room for lock-holder coordination while still terminating an
// acyclic lock convoy that PostgreSQL's deadlock detector cannot break.
const inventoryPostingLockTimeoutMilliseconds = 15_000;
/**
 * PUR-2a. Namespace for companion identity derivation. It is part of the
 * derived name, so changing it changes every companion id this kernel would
 * derive; it is versioned for exactly that reason.
 */
const companionDerivationNamespace = 'northstar.inventory-posting-companion/v1';
/**
 * The compiled storage contract declares an entity's optimistic revision with
 * `initialValue: '1'`, and the generic mutation interpreter gives every create
 * `projectedRevision: 1`. A kernel-written companion is a create, so it takes
 * the same initial revision rather than one derived from its source.
 */
const companionInitialRevision = 1;
const requestKeyLockDerivationVersion =
  'northstar.inventory-posting-request-lock/v1';
const legacyInventoryPostingInputDigestVersion = 1 as const;
const standardInventoryPostingInputDigestVersion = 2 as const;
const stockCountInventoryPostingInputDigestVersion = 3 as const;
const companionDerivedInventoryPostingInputDigestVersion = 4 as const;
/**
 * PUR-2b. The stock-count digest input version, and what it covers.
 *
 * PUR-2a changed the stock-count digest INPUT: `transactionId` and every line's
 * `transactionLineId` used to be values the CALLER sent and are now values the
 * KERNEL derives. The digest SHAPE did not move, which is why an exemption
 * looked arguable, but migration `0016`'s rule is about the input -- a writer
 * "retains the v1 default until their own digest input changes under a
 * versioned migration" -- and the input changed. That argument is withdrawn.
 *
 * Version 4 is that versioned migration's write, and it EXCLUDES the derived
 * companion ids rather than merely renumbering them (ADR-0063). Two reasons,
 * and the first is the decisive one:
 *
 *  - they add NO discriminating power. Each is a pure function of a value the
 *    digest already covers -- `transactionId = f(stockCountId)` and
 *    `transactionLineId = f(stockCountLineId)` -- so two commands cannot differ
 *    in a derived id without differing in the source id that produced it.
 *    Excluding them loses nothing a digest is for.
 *  - they are kernel OUTPUTS. Covering an output couples every stored digest to
 *    the derivation function, so changing the namespace or either family id
 *    would silently invalidate receipts that no migration could repair -- the
 *    input is not stored, so it cannot be recomputed. That is precisely the
 *    defect this version exists to close, and keeping them re-arms it.
 *
 * `idempotencyKey` is already excluded because it is the KEY rather than the
 * input; the derived ids are excluded for the mirror-image reason.
 *
 * posting-kernel-admission (5g3-prog R2): the derived `postingRole` is
 * excluded for the same reason. `postStockCount` sets it to `count` for kind
 * `initial` and `correction` otherwise -- a pure function of `kind`, which the
 * input already covers -- so it carried no information, and it was the one
 * kernel-derived value still in the version-4 input. Corrected IN PLACE at
 * version 4 rather than cut as version 5, because ADR-0063 section 4 proves
 * no version-4 receipt existed in released data: `postStockCount` had no
 * production caller. The standard version 2 keeps its role, because version 2
 * receipts ARE released data.
 *
 * STOCK-COUNTS ends that premise: a stock count's Post on the posting route
 * is `postStockCount`'s first production caller, so version-4 receipts are
 * now released data and version 4 is frozen. Any change to the stock-count digest
 * input needs a new version with its own `CHECK` migration (ADR-0063, amended).
 *
 * A stored version-3 receipt is still DECODED under version 3 -- nothing is
 * rewritten and nothing is removed. What it may not do is have a fresh version-3
 * digest computed for it, because the caller-supplied ids that digest covered
 * are unreachable from a command the kernel now derives. See
 * `unreconstructibleReceiptVersion`.
 */
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const sha256Pattern = /^[0-9a-f]{64}$/u;
const canonicalDecimalPattern =
  /^(?:0|-?(?:[1-9][0-9]*(?:\.[0-9]*[1-9])?|0\.[0-9]*[1-9]))$/u;
const instantPattern =
  /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$/u;
const identifierPattern = /^[a-z][a-z0-9_]{0,62}$/u;
const baseUnitImmutableDetailPattern =
  /^itemId=(\S+) bindingMovementId=(\S+) bindingUnitId=(\S+) requestedUnitId=(\S+)$/u;

export interface InventoryRecordedAtAuthority {
  currentInstant(): string;
}

export interface InventoryPostingRegistrationV1 {
  readonly documentStock?: DocumentStockBinding & StateWriter;
  /** UNIT-STOCK-1: the booked unit's transfer this service posts. */
  readonly custody?: CustodyBinding;
  readonly capabilityId:
    | typeof INVENTORY_POSTING_CAPABILITY_ID
    | typeof RECEIVING_CAPABILITY_ID
    | typeof FULFILLMENT_CAPABILITY_ID;
  readonly capabilityVersion:
    | typeof INVENTORY_POSTING_CAPABILITY_VERSION
    | typeof RECEIVING_CAPABILITY_VERSION
    | typeof FULFILLMENT_CAPABILITY_VERSION;
  readonly dependencySetRoot: string;
  readonly releaseContentHash: string;
  readonly releaseId: string;
  readonly storageTarget: StorageTargetPayloadV1;
  readonly storageTargetContentHash: string;
  /** PARTS-1: the operations of the release; they say what is not there, and the
   * slip beside a document is held to it. */
  readonly releaseOperations: unknown;
  /** WAITING-STOCK-1: what a count reads to know whose hold gives way. */
  readonly operationCatalog?: unknown;
  /** And, with it, which lines wait for opening stock; BILL-FIRST-1: and how
   * many days back this company lets stock be dated. Where a document of the
   * design posts, its own view of the release says it. */
  readonly surfaceManifest?: unknown;
}

export interface InventoryPostingAuthorizationV1 {
  readonly decision: 'ALLOW';
  readonly evaluatorVersion: string;
  readonly policyVersion: string;
}

export interface InventoryAdjustmentLineV1 {
  readonly itemId: string;
  readonly locationId: string;
  readonly quantityDelta: string;
  readonly sourceLine: string;
  /** LOT-SERIAL-1: the lot or serial; present exactly for a tracked item. */
  readonly trackingNumber?: string;
  readonly transactionLineId: string;
  readonly unitId: string;
}

export interface InventoryTransferLineV1 {
  readonly fromLocationId: string;
  readonly itemId: string;
  readonly quantity: string;
  readonly sourceLine: string;
  readonly toLocationId: string;
  /** LOT-SERIAL-1: the lot or serial; present exactly for a tracked item. */
  readonly trackingNumber?: string;
  readonly transactionLineId: string;
  readonly unitId: string;
}

export interface InventoryAdjustmentPostingCommandV1 {
  readonly authorization: InventoryPostingAuthorizationV1;
  readonly channel: InvocationChannel;
  readonly effectiveAt: string;
  readonly idempotencyKey: string;
  readonly legalEntityId: string;
  readonly lines: readonly InventoryAdjustmentLineV1[];
  readonly reason: {
    readonly code: string;
    readonly narrative: string | null;
  };
  readonly sourceId: string;
  readonly sourceRevision: number;
  readonly sourceType: string;
  readonly stockDimensionSetVersion: 'v1';
  readonly transactionId: string;
}

export interface InventoryTransferPostingCommandV1 {
  readonly authorization: InventoryPostingAuthorizationV1;
  readonly channel: InvocationChannel;
  readonly effectiveAt: string;
  readonly idempotencyKey: string;
  readonly legalEntityId: string;
  readonly lines: readonly InventoryTransferLineV1[];
  readonly reason: {
    readonly code: string;
    readonly narrative: string | null;
  };
  readonly sourceId: string;
  readonly sourceRevision: number;
  readonly sourceType: string;
  readonly stockDimensionSetVersion: 'v1';
  readonly transactionId: string;
}

export type InventoryStockCountKindV1 = 'initial' | 'correction' | 'reversal';

/**
 * PUR-2a. **V2, and the version is the point.** A stock-count line names its own
 * companion transaction-line id is DERIVED from `stockCountLineId` and written
 * by the kernel; a command that supplies one is refused by `exactKeys`.
 */
export interface InventoryStockCountLineV2 {
  readonly countedQuantity: string;
  readonly expectedQuantity: string;
  readonly itemId: string;
  readonly reversalOfMovementId: string | null;
  readonly sourceLine: string;
  readonly stockCountLineId: string;
  /** LOT-SERIAL-2: the lot or serial counted, as typed; for a tracked item. */
  readonly trackingNumber?: string;
  readonly unitId: string;
  readonly varianceQuantity: string;
}

/**
 * PUR-2a. A stock-count posting command carries the SOURCE only. There is no
 * `transactionId`: the companion transaction is derived from `stockCountId`
 * and written by the kernel inside the posting transaction.
 */
export interface InventoryStockCountPostingCommandV2 {
  readonly authorization: InventoryPostingAuthorizationV1;
  readonly channel: InvocationChannel;
  readonly effectiveAt: string;
  readonly idempotencyKey: string;
  readonly kind: InventoryStockCountKindV1;
  readonly legalEntityId: string;
  readonly lines: readonly InventoryStockCountLineV2[];
  readonly locationId: string;
  readonly reason: {
    readonly code: string;
    readonly narrative: string | null;
  };
  readonly sourceId: string;
  readonly sourceRevision: number;
  readonly sourceType: 'stockCount';
  readonly stockCountId: string;
  readonly stockDimensionSetVersion: 'v1';
  readonly supersedesStockCountId: string | null;
}

/**
 * The kernel's own view of a stock-count posting, after companion derivation.
 * The two companion ids present here are OUTPUTS the kernel computed, never
 * anything a caller supplied.
 */
interface DerivedStockCountLine extends InventoryStockCountLineV2 {
  readonly transactionLineId: string;
}

interface DerivedStockCountCommand extends Omit<
  InventoryStockCountPostingCommandV2,
  'lines'
> {
  readonly lines: readonly DerivedStockCountLine[];
  readonly transactionId: string;
  /** COUNT-BOOKS-1: set where the difference is booked. The movements are then
   * effective on the day of the press, and this stays the count's instant. */
  readonly countedAt?: string;
}

export type InventoryPostingCommandV1 =
  | GoodsReceiptCommand
  | ShipmentCommand
  | InventoryAdjustmentPostingCommandV1
  | InventoryStockCountPostingCommandV2
  | InventoryTransferPostingCommandV1;

/**
 * The command shape the kernel executes against: identical to the caller's
 * for authored-origin families, and companion-augmented for companion-origin
 * ones. Everything downstream of validation reads this, so a companion id is
 * read from exactly one place whether it was authored or derived.
 */
type DerivedPostingCommand =
  | DerivedGoodsReceiptCommand
  | DerivedShipmentCommand
  | InventoryAdjustmentPostingCommandV1
  | DerivedStockCountCommand
  | InventoryTransferPostingCommandV1;

export type InventoryPostingRoleV1 =
  | 'receive'
  | 'sendBack'
  | 'takeBack'
  | 'issue'
  | 'return'
  | 'adjustment'
  | 'correction'
  | 'count'
  | 'transfer'
  | 'receipt'
  | 'supplierReturn'
  | 'shipment';

export interface InventoryMovementOrderEntryV1 {
  readonly effectiveAt: string;
  readonly movementId: string;
  readonly postingRole: string;
  readonly recordedAt: string;
  readonly sourceId: string;
  readonly sourceLine: string;
  readonly sourceType: string;
}

export interface PostedInventoryMovementV1 {
  readonly reversalOfMovementId?: string;
  readonly businessPeriod: string;
  readonly effectiveAt: string;
  readonly itemId: string;
  readonly locationId: string;
  readonly movementId: string;
  readonly postingRole: InventoryPostingRoleV1;
  readonly quantityDelta: string;
  readonly recordedAt: string;
  readonly sourceId: string;
  readonly sourceLine: string;
  readonly sourceRevision: number;
  readonly sourceType: string;
  /** LOT-SERIAL-1: v2 exactly when the movement carries a tracking number. */
  readonly stockDimensionSetVersion: 'v1' | 'v2';
  readonly trackingNumber?: string;
  readonly transactionLineId: string;
  readonly unitId: string;
}

export interface PostedStockCountLineEvidenceV1 {
  readonly countedQuantity: string;
  readonly expectedQuantity: string;
  readonly itemId: string;
  readonly movementId: string;
  readonly reversalOfMovementId: string | null;
  readonly sourceLine: string;
  readonly stockCountLineId: string;
  readonly transactionLineId: string;
  readonly unitId: string;
  readonly varianceQuantity: string;
}

export interface PostedStockCountEvidenceV1 {
  readonly kind: InventoryStockCountKindV1;
  readonly lines: readonly PostedStockCountLineEvidenceV1[];
  readonly locationId: string;
  readonly stockCountId: string;
  readonly supersedesStockCountId: string | null;
}

export interface InventoryPostingTrustLinksV1 {
  readonly changeDocumentId: string;
  readonly correlationId: string;
  readonly domainEventId: string;
  readonly invocationId: string;
  readonly outboxId: string;
}

export interface InventoryPostingRequestLockTargetV1 {
  readonly namespace: typeof STOCK_IDENTITY_LOCK_NAMESPACE;
  readonly requestKey: number;
}

export interface InventoryPostingResultV1 {
  readonly capabilityId: string;
  readonly capabilityVersion:
    | typeof INVENTORY_POSTING_CAPABILITY_VERSION
    | typeof RECEIVING_CAPABILITY_VERSION
    | typeof FULFILLMENT_CAPABILITY_VERSION;
  readonly movements: readonly PostedInventoryMovementV1[];
  readonly negativeStockFlag: boolean;
  readonly recordedAt: string;
  readonly replayed: boolean;
  readonly stockCountEvidence: PostedStockCountEvidenceV1 | null;
  readonly transactionId: string;
  readonly trust: InventoryPostingTrustLinksV1;
}

export type InventoryAdjustmentPostingResultV1 = InventoryPostingResultV1;
export type InventoryTransferPostingResultV1 = InventoryPostingResultV1;
export type InventoryStockCountPostingResultV1 = InventoryPostingResultV1;

type RecordedInventoryPostingResult = Omit<
  InventoryPostingResultV1,
  'movements' | 'stockCountEvidence'
> & {
  readonly confirmedLineSetDigest?: string;
  readonly stockCountEvidence?: PostedStockCountEvidenceV1 | null;
  readonly movements: readonly (Omit<
    PostedInventoryMovementV1,
    'postingRole'
  > & {
    readonly postingRole?: InventoryPostingRoleV1;
  })[];
};

export {
  InventoryPostingError,
  type InventoryPostingErrorCode,
} from './inventory-posting-error.js';

interface EntityBinding {
  archiveColumn: string;
  entityId: string;
  fields: ReadonlyMap<string, FieldBinding>;
  /**
   * Storage-GENERATED columns, each derived by the database from a source
   * column. The kernel never writes one, so the class check admits it only
   * when its source is itself compared -- see
   * `assertPersistedRowVerified`.
   */
  foldedColumns: readonly { name: string; sourceColumn: string }[];
  legalEntityColumn: string | null;
  recordIdColumn: string;
  revisionColumn: string;
  tableName: string;
}

interface FieldBinding {
  enumOptionIds: readonly string[];
  name: string;
}

interface ResolvedPostingRole {
  readonly movementPostingRoleOption: string;
  readonly postingRole: InventoryPostingRoleV1;
  readonly transactionTypeOption: string;
}

interface ResolvedPostingCompanion {
  readonly companionEntityId: string;
  readonly companionLineEntityId: string;
  readonly numberPrefix: string;
}

interface ResolvedPostingFamily {
  readonly sourceLineEntityId?: string;
  readonly capabilityId: string;
  readonly companion: ResolvedPostingCompanion | null;
  readonly familyId: string;
  readonly origin: 'authored' | 'companion';
  readonly roles: ReadonlyMap<InventoryPostingRoleV1, ResolvedPostingRole>;
  readonly sourceType: string | null;
}

interface PostedStockProjectionBinding {
  readonly entity: EntityBinding;
  readonly itemColumn: string;
  readonly locationColumn: string;
  readonly quantityColumn: string;
  readonly unitColumn: string;
}

/**
 * A physical relation this posting writes, and the compiled declaration that
 * says so. `origin` is what the target declared, not what the kernel assumed.
 */
export type PostingWriterOrigin =
  'entityTable' | 'factCompanion' | 'factPartition' | 'triggerProjection';

export /**
 * A read-back registered against a physical relation, named by REFERENCE so it
 * cannot name something absent. `name` is read off the function object itself.
 */
/**
 * A read-back, named by the FUNCTION ITSELF. `{ name: string }` was not enough
 * and round 2 was right to call it out: a plain object literal satisfies a
 * name-bearing type, so `{ name: 'assertDraftTransaction' }` would have
 * recreated the round-1 defect verbatim while typechecking. The type is
 * callable, so only a real function satisfies it and `.name` comes off that
 * function rather than out of a string a caller chose.
 */
type PostingReadBack = (...parameters: never[]) => unknown;

interface PostingWriterRegistration {
  readonly relation: string;
  readonly verifiedBy: readonly PostingReadBack[];
}

interface PostingWriterRelation {
  readonly origin: PostingWriterOrigin;
  readonly relation: string;
  readonly rootEntityId: string;
}

/**
 * posting-kernel-admission (5g3-prog R3). What a verifier RAN against, as a
 * ledger of tokens each naming the physical relation PostgreSQL says the
 * verifier read a row from.
 *
 * `assertPostingWriterInventoryRegistered` proves at construction that every
 * derived relation has a verifier REGISTERED. It cannot prove the verifier
 * runs on the path a given posting takes: a family could omit the call and
 * satisfy both the registry and the observed-write-set backstop, because the
 * backstop asks only whether a written relation is DERIVED. This ledger is the
 * runtime half. A verifier mints a token only from a row it actually read --
 * the relation name comes off the row's `tableoid`, resolved by PostgreSQL,
 * never from a string the verifier chose -- and before commit
 * `assertExecutedVerifiersCoverWriteSet` compares the token set EXACTLY with
 * the observed write set, in both directions, through no code the verifiers
 * share.
 */
class ExecutedVerifierCoverage {
  readonly #tokens = new Map<string, Set<string>>();

  observed(verifier: PostingReadBack, observedRelation: unknown): void {
    const relation = String(observedRelation);
    if (!identifierPattern.test(relation)) {
      throw postingError(
        'INVENTORY_POSTING_STORAGE_REJECTED',
        'a verifier recorded coverage for a relation PostgreSQL did not name',
        { relation, verifier: verifier.name },
      );
    }
    const verifiers = this.#tokens.get(relation) ?? new Set<string>();
    verifiers.add(verifier.name);
    this.#tokens.set(relation, verifiers);
  }

  get tokens(): ReadonlyMap<string, ReadonlySet<string>> {
    return this.#tokens;
  }
}

/**
 * A relation some OTHER relation's insert trigger writes, as the compiled
 * target declares the pair. Listed for both the projection a posting does
 * reach and the one it does not, so the exclusion is derived rather than
 * assumed -- see `derivePostingWriterInventory`.
 */
interface TriggerInstalledProjection {
  readonly installedOnEntityId: string;
  readonly writes: StorageEntityTarget;
}

/**
 * `movement.factStorage.companion`, bound from the active compiled target.
 *
 * Nothing here is reconstructed locally: every column name is read from
 * `companion.columns` or `factStorage.fieldColumns`, and a name the compiled
 * companion does not declare refuses at construction.
 */
interface MovementEffectReservationBinding {
  readonly businessPeriodColumn: string;
  readonly effectTuple: {
    readonly postingRole: string;
    readonly sourceId: string;
    readonly sourceLine: string;
    readonly sourceRevision: string;
    readonly sourceType: string;
  };
  readonly environmentColumn: string;
  /**
   * Storage-GENERATED columns the reservation carries, DERIVED as the
   * intersection of the movement's generated columns with the columns the
   * companion declares -- measured empty today, and it stays correct if the
   * compiler ever copies one, because `assertPersistedRowVerified` still
   * requires the generating source column to be compared.
   */
  readonly foldedColumns: readonly { name: string; sourceColumn: string }[];
  readonly legalEntityColumn: string;
  readonly movementIdColumn: string;
  readonly tableName: string;
  readonly tenantColumn: string;
}

/**
 * LOT-SERIAL-1 (ADR-0016 v2). The columns the tracking member lives in: the
 * item's tracking mode (read under the item row lock), the movement's tracking
 * number and v2 stamp, and the stock document line's number.
 */
interface TrackingBinding {
  readonly movementStockVersionV2: string;
  readonly movementTrackingColumn: string;
  readonly transactionLineTrackingColumn: string;
}

interface PostingStorageBinding {
  /** PARTS-1: what the slip beside a document and its lines are held to, when
   * they are written and again when what was written is proved. */
  absent: (entity: Pick<EntityBinding, 'entityId'>) => AbsentColumns;
  receipt: ReceiptBinding | null;
  fulfillment: FulfillmentBinding | null;
  /** HOLDS-HOME-1: the holds, whether or not the release has shipments. */
  holds: StockHoldBinding | null;
  item: EntityBinding;
  itemBaseUnitColumn: string;
  legalEntity: EntityBinding;
  legalEntityActiveStatus: string;
  legalEntityStatusColumn: string;
  location: EntityBinding;
  families: ReadonlyMap<string, ResolvedPostingFamily>;
  movement: EntityBinding;
  movementBusinessPeriodColumn: string;
  movementPostingRoleByOption: ReadonlyMap<string, InventoryPostingRoleV1>;
  movementRelationToLineColumn: string;
  movementRelationToTransactionColumn: string;
  movementReversalOfMovementColumn: string;
  movementStockVersionV1: string;
  /** LOT-SERIAL-1: null for a release from before the tracking member. */
  tracking: TrackingBinding | null;
  // PUR-2a round 9's eighth writer. Bound from the active compiled target so
  // the reservation the `23505` raced-replay branch depends on is observed
  // rather than trusted; see `assertMovementEffectReservations`.
  movementEffectReservation: MovementEffectReservationBinding;
  periodLock: EntityBinding;
  periodLockClosedThroughColumn: string;
  // PUR-2a, round 8. The posting does not write these columns; an AFTER INSERT
  // trigger on the movement table does, inside the same transaction. The
  // binding is here so the posting can OBSERVE that write before it commits.
  //
  // It is null for exactly one reason: the active release carries no balance
  // entity, in which case the materializer installs no trigger and there is no
  // write to observe. This mirrors the materializer's own resolution, which
  // returns nothing when the entity is absent and refuses anything else.
  postedStockProjection: PostedStockProjectionBinding | null;
  schemaName: string;
  postingRoles: ReadonlyMap<InventoryPostingRoleV1, ResolvedPostingRole>;
  transaction: EntityBinding;
  transactionDraftState: string;
  transactionPostedState: string;
  transactionStateColumn: string;
  transactionTypeColumn: string;
  transactionLine: EntityBinding;
  transactionLineFromLocationColumn: string;
  transactionLineItemColumn: string;
  transactionLineLineNumberColumn: string;
  transactionLineQuantityColumn: string;
  transactionLineRelationToTransactionColumn: string;
  transactionLineToLocationColumn: string;
  transactionLineUnitColumn: string;
  // Every physical relation a posting writes, DERIVED from the compiled
  // storage target rather than enumerated. Keyed by physical relation name.
  writerInventory: ReadonlyMap<string, PostingWriterRelation>;
  // The verifier NAMES registered against each derived relation, kept so the
  // runtime coverage ledger can be checked against the same registry that
  // construction proved complete (posting-kernel-admission).
  writerVerifiers: ReadonlyMap<string, ReadonlySet<string>>;
  /** The same, for whoever asks which posted count came later. */
  counts: PostedCounts;
  /** And for whoever asks what moved since a count was made. */
  moves: StockMoves;
  stockCount: EntityBinding;
  stockCountActorColumn: string;
  stockCountInitialKind: string;
  stockCountCorrectionKind: string;
  stockCountReasonCodeColumn: string;
  stockCountReasonNarrativeColumn: string;
  stockCountRecordedAtColumn: string;
  stockCountRelationToTransactionColumn: string;
  stockCountReviewedState: string;
  stockCountSupersedesColumn: string;
  stockCountLine: EntityBinding;
  stockCountLineCountedColumn: string;
  stockCountLineExpectedColumn: string;
  stockCountLineLineNumberColumn: string;
  stockCountLineRelationToTransactionLineColumn: string;
  stockCountLineReversalColumn: string;
  stockCountLineUnitColumn: string;
  stockCountLineVarianceColumn: string;
}

type StorageEntityTarget = StorageTargetPayloadV1['entities'][number];

interface PlannedMovement {
  readonly businessPeriod: string;
  readonly effectiveAt: string;
  readonly itemId: string;
  readonly locationId: string;
  readonly movementId: string;
  readonly postingRole: InventoryPostingRoleV1;
  readonly quantityDelta: string;
  readonly quantityScaled: bigint;
  readonly recordedAt: string;
  readonly reversalOfMovementId: string | null;
  readonly sourceId: string;
  readonly sourceLine: string;
  readonly sourceRevision: number;
  readonly sourceType: string;
  readonly stockDimensionSetVersion: 'v1' | 'v2';
  /** LOT-SERIAL-1 (ADR-0016 v2): null exactly on a v1 movement. */
  readonly trackingNumber: string | null;
  readonly transactionLineId: string;
  readonly unitId: string;
}

interface RecordedReceiptRow {
  change_document_id: string;
  correlation_id: string;
  domain_event_id: string;
  input_digest: string;
  input_digest_version: number;
  invocation_id: string;
  mutation_result: RecordedInventoryPostingResult;
  outbox_id: string;
  principal_id: string;
  recorded_at: Date;
}

/**
 * PUR-2a, round 8. What the stock-count evidence lock captured: the digest the
 * compare-and-set posts against, and the pre-write bytes of every source row
 * the posting is about to touch.
 */
interface StockCountEvidenceCapture {
  readonly digest: string;
  readonly priorLineRows: ReadonlyMap<string, Record<string, unknown>>;
  readonly priorSessionRow: Record<string, unknown>;
}

interface VersionedInputDigest {
  readonly confirmedLineSetDigest?: string;
  readonly value: string;
  readonly version:
    | typeof standardInventoryPostingInputDigestVersion
    | typeof companionDerivedInventoryPostingInputDigestVersion
    | 5
    | 6
    | 7;
}

interface EvidenceIds {
  changeDocumentId: string;
  correlationId: string;
  domainEventId: string;
  invocationId: string;
  outboxId: string;
}

// PUR-2a, corrected on review. The family the kernel EXECUTES is the one
// resolved by the `(capabilityId, familyId)` pair, carried here from the entry
// point. An earlier version resolved a family by pair for validation and then
// reselected one by posting role inside `#post`, so the pair-keyed binding was
// not what executed and the reviewer was right that the key was decorative.
export interface DocumentStockRequest extends PostingAdmission {
  /** GOING-OUT-1: what else has to be so, or is written, in this one
   * transaction, once it is posted; what it throws undoes all of it. */
  readonly within?: ((client: PoolClient) => Promise<void>) | undefined;
  readonly image: DocumentStockImage;
  readonly operationId: string;
  readonly recordId: string;
  readonly expectedRevision: number;
  readonly company: string;
  readonly grantId: string;
  readonly humanId: string;
  readonly releaseId: string;
  readonly policyVersion: string;
  readonly channel: InvocationChannel;
  readonly idempotencyKey: string;
  readonly authorization: InventoryPostingAuthorizationV1;
}
/**
 * UNIT-STOCK-1 (ruling K1): a booked unit's stock transfer. `booking` is the
 * reviewed Hand over or Return, applied by the booking engine on the kernel's
 * own connection; the transfer commits with it or not at all.
 */
export interface UnitTransferRequest extends PostingAdmission {
  /** EXCHANGE-ASKS-1: a review's rehearsal, which nobody has approved yet: the
   * movement whose approval the trial writes and takes back itself (0281). */
  /** GOING-OUT-1: what else has to be so, or is written, in this one
   * transaction, once it is posted; what it throws undoes all of it. */
  readonly within?: ((client: PoolClient) => Promise<void>) | undefined;
  readonly trial?: string;
  readonly image: CustodyImage;
  readonly subject: CustodySubject;
  readonly booking: CustodyBookingCommand;
  readonly grantId: string;
  readonly humanId: string;
  readonly releaseId: string;
  readonly channel: InvocationChannel;
  readonly idempotencyKey: string;
  readonly authorization: InventoryPostingAuthorizationV1;
}
/**
 * MERGE-RECORDS-1: the whole stock of a merged part. The reviewed lines come
 * in pairs, out of the duplicate and into the part that stays; `archive` runs
 * on the kernel's own connection, last, and the posting commits with it or not
 * at all (`inventory_document_receipt` checks the pair again at commit).
 */
export interface MergeStockRequest extends PostingAdmission {
  readonly entityId: string;
  readonly duplicateId: string;
  readonly revision: number;
  readonly company: string;
  readonly transactionId: string;
  readonly lines: readonly {
    readonly id: string;
    readonly transactionLineId: string;
    readonly itemId: string;
    readonly locationId: string;
    readonly unitId: string;
    /** Signed: negative out of the duplicate, positive into the other. */
    readonly quantity: string;
  }[];
  readonly narrative: string;
  readonly digest: string;
  readonly costDigest: string;
  readonly operationId: string;
  readonly grantId: string;
  readonly humanId: string;
  readonly releaseId: string;
  readonly channel: InvocationChannel;
  readonly idempotencyKey: string;
  readonly authorization: InventoryPostingAuthorizationV1;
  /** The person's own live grants, asked again under the policy lock. */
  readonly reads: Parameters<typeof requireDocumentReads>[3];
  readonly costs: (
    client: PoolClient,
    proposed: CostMovement[],
  ) => Promise<{
    readonly digest: string;
    readonly costs: Readonly<Record<string, FrozenCost>>;
  }>;
  /** The archive of the same transaction. Absent when `carry` is given. */
  readonly archive?: (client: PoolClient) => Promise<void>;
  /** Goods that came back under a part merged away earlier, carried on in the
   * return's own transaction, never before the return itself. */
  readonly carry?: {
    readonly transactionId: string;
    readonly effectiveAt: string;
    readonly recordedAt: string;
  };
}
/**
 * INTERCO-STOCK-1: one half of a move between two companies: an ordinary
 * adjustment of its own company, which only `postCompanyMoveHalf` can post. The
 * other half is posted in the same transaction, and the database holds both to
 * the row `moveId` names, at the latest at commit (`stock_company_move_whole`).
 */
export interface CompanyMoveHalf {
  readonly moveId: string;
  /** By line: the movement an undo takes back. */
  readonly takesBack: ReadonlyMap<string, string>;
  /** A review: every check of the posting and nothing after them. */
  readonly checkOnly: boolean;
  /**
   * MADE-COST-1: no half, but one whole document of one company: a piece that
   * becomes own equipment, or comes back into stock. `stands`: what its row of
   * this very transaction makes of the record.
   */
  readonly ownEquipment?: {
    readonly entityId: string;
    readonly recordId: string;
    readonly stands: boolean;
  };
}
/** The end of a half that was only to be checked. It never leaves this file. */
class CompanyMoveChecked extends Error {}
type MergePosting = {
  readonly postingRole: 'adjustment';
  readonly family: ResolvedPostingFamily;
  readonly command: InventoryAdjustmentPostingCommandV1;
  readonly merge: MergeStockRequest;
};
type UnitTransferPosting = {
  readonly postingRole: 'transfer';
  readonly family: ResolvedPostingFamily;
  readonly command: InventoryTransferPostingCommandV1;
  readonly unit: UnitTransferRequest;
  readonly custody: CustodyBinding;
};
type DeclaredStockPosting = {
  readonly postingRole:
    'issue' | 'return' | 'receive' | 'sendBack' | 'takeBack';
  readonly family: ResolvedPostingFamily;
  readonly command: InventoryAdjustmentPostingCommandV1;
  readonly request: DocumentStockRequest;
  readonly binding: DocumentStockBinding & StateWriter;
};
function isDocumentPosting(
  posting: ParsedPosting,
): posting is DeclaredStockPosting {
  return (
    posting.postingRole === 'issue' ||
    posting.postingRole === 'return' ||
    posting.postingRole === 'receive' ||
    posting.postingRole === 'sendBack' ||
    posting.postingRole === 'takeBack'
  );
}
function isUnitTransfer(
  posting: ParsedPosting,
): posting is UnitTransferPosting {
  return 'custody' in posting;
}
function isMerge(posting: ParsedPosting): posting is MergePosting {
  return 'merge' in posting;
}
const companyMoveOf = (posting: ParsedPosting): CompanyMoveHalf | undefined =>
  'companyMove' in posting ? posting.companyMove : undefined;
/** Each spends its own reviewed document grant in this transaction. */
function isReviewedDocument(
  posting: ParsedPosting,
): posting is DeclaredStockPosting | UnitTransferPosting | MergePosting {
  return (
    isDocumentPosting(posting) || isUnitTransfer(posting) || isMerge(posting)
  );
}
const reviewedGrant = (
  posting: DeclaredStockPosting | UnitTransferPosting | MergePosting,
) =>
  isMerge(posting)
    ? posting.merge.grantId
    : isUnitTransfer(posting)
      ? posting.unit.grantId
      : posting.request.grantId;
type ReceiptPosting = {
  readonly command: DerivedGoodsReceiptCommand;
  readonly family: ResolvedPostingFamily;
  readonly postingRole: 'receipt' | 'supplierReturn';
};
/** A goods receipt document: goods received, or received goods sent back. */
function isReceiptPosting(posting: ParsedPosting): posting is ReceiptPosting {
  return (
    posting.postingRole === 'receipt' ||
    posting.postingRole === 'supplierReturn'
  );
}
type ParsedPosting =
  | MergePosting
  | DeclaredStockPosting
  | UnitTransferPosting
  | {
      readonly command: DerivedShipmentCommand;
      readonly family: ResolvedPostingFamily;
      readonly postingRole: 'shipment';
    }
  | ReceiptPosting
  | {
      readonly command: InventoryAdjustmentPostingCommandV1;
      readonly family: ResolvedPostingFamily;
      readonly postingRole: 'adjustment';
      readonly companyMove?: CompanyMoveHalf;
    }
  | {
      readonly command: InventoryTransferPostingCommandV1;
      readonly family: ResolvedPostingFamily;
      readonly postingRole: 'transfer';
    }
  | {
      readonly command: DerivedStockCountCommand;
      readonly family: ResolvedPostingFamily;
      readonly postingRole: 'correction' | 'count';
    };

/**
 * Capability-local posting adapter admitted by ADR-0026. It owns the complete
 * top-level transaction so the stock serializer runs immediately after BEGIN,
 * before a caller can establish a savepoint. The generic O0 interpreter stays
 * movement-read-only.
 */
export class PostgresInventoryPostingService {
  readonly #binding: PostingStorageBinding;

  constructor(
    private readonly pool: Pool,
    private readonly registration: InventoryPostingRegistrationV1,
    private readonly recordedAtAuthority: InventoryRecordedAtAuthority,
    private readonly mintUuid: () => string = randomUUID,
    /** Attests what is carried on after a return (`#carryOn`). */
    private readonly issuer?: Pool,
  ) {
    this.#binding = resolvePostingStorage(
      registration.storageTarget,
      registration.documentStock,
      registration.releaseOperations,
    );
    validateRegistration(registration);
  }

  /** BILL-FIRST-1: how many days back a document may be dated that brings goods
   * in or sends them back to where they came from. No other posting has a limit
   * of the company's own: a count, a transfer, a slip and a unit handed over
   * keep the provisioned one, whatever is said of all. */
  #daysBack(posting: ParsedPosting): number | undefined {
    if (isDocumentPosting(posting))
      return bringsGoodsIn(posting.binding.block)
        ? stockBackDays(
            posting.binding.view.projections.surface.payload,
            posting.binding.header.entityId,
          )
        : undefined;
    return isReceiptPosting(posting)
      ? stockBackDays(
          this.registration.surfaceManifest,
          this.#binding.receipt?.receipt.entityId,
        )
      : undefined;
  }

  async postDocumentIssue(
    context: TrustedRequestContext,
    actor: TrustedActorEnvelope,
    request: DocumentStockRequest,
    /** STEPS-2 (b): the transaction of a confirmed list, which its caller
     * commits or undoes whole; its stock was locked when the list began. */
    list?: PoolClient,
  ) {
    const binding = this.registration.documentStock;
    if (
      !binding ||
      this.registration.capabilityId !== INVENTORY_POSTING_CAPABILITY_ID ||
      this.registration.releaseId !== request.releaseId ||
      binding.dependencies.operationId !== request.operationId
    )
      return unavailable();
    const family = this.#familyFor('document_stock');
    const derive = (entity: string, source: string) =>
      documentStockCompanionId(binding, entity, source);
    const transactionId = derive(
      this.#binding.transaction.entityId,
      request.recordId,
    );
    const lines = request.image.lines.map((l, index) => {
      if (decimalToScaled(l.quantity, 'quantity') <= 0n)
        throw inputError(
          binding.block.effect === 'receive'
            ? 'Receiving requires a positive base quantity.'
            : 'An issue requires a positive base quantity.',
        );
      return {
        itemId: l.itemId,
        locationId: l.locationId,
        unitId: l.unitId,
        quantityDelta:
          binding.block.effect === 'issue' ||
          binding.block.effect === 'sendBack'
            ? '-' + l.quantity
            : l.quantity,
        sourceLine: String(index + 1),
        ...documentLineNumber(l),
        transactionLineId:
          binding.original && l.originalMovementId
            ? derive(
                this.#binding.transactionLine.entityId + '|' + request.recordId,
                l.originalMovementId,
              )
            : derive(this.#binding.transactionLine.entityId, l.id),
      };
    });
    if (!lines.length)
      throw inputError(
        binding.block.effect === 'receive'
          ? 'Receiving requires at least one line.'
          : 'An issue requires at least one line.',
      );
    const posting = {
      postingRole: binding.block.effect,
      family,
      request,
      binding,
      command: {
        authorization: request.authorization,
        channel: request.channel,
        idempotencyKey: request.idempotencyKey,
        legalEntityId: request.company,
        transactionId,
        sourceId: transactionId,
        sourceType: 'documentStock',
        sourceRevision: request.expectedRevision,
        effectiveAt: request.image.effectiveAt,
        stockDimensionSetVersion: 'v1',
        reason: {
          code:
            binding.block.effect === 'receive'
              ? 'RECEIVE'
              : binding.original
                ? 'RETURN'
                : 'ISSUE',
          narrative: null,
        },
        lines,
      },
    } as const;
    if (!list) return this.#post(context, actor, request, posting);
    // The engine waits longer for a lock than a list does; what follows in the
    // list waits as long as it did.
    const { rows } = await list.query<{ wait: string }>(
      "SELECT current_setting('lock_timeout') AS wait",
    );
    const posted = await this.#post(
      context,
      actor,
      request,
      posting,
      undefined,
      {
        client: list,
      },
    );
    await list.query("SELECT set_config('lock_timeout',$1,true)", [
      rows[0]!.wait,
    ]);
    return posted;
  }

  /**
   * UNIT-STOCK-1: the confirmed Hand over or Return of a unit that is stock.
   * One transaction: stock locks, request key, release, receipt, then the
   * booking engine (its own lock order intact), then the paired movements.
   */
  async postUnitTransfer(
    context: TrustedRequestContext,
    actor: TrustedActorEnvelope,
    request: UnitTransferRequest,
    /**
     * DELIVER-UNIT-1: a linked step's transaction, which its caller opened,
     * commits and rolls back. The caller locked this stock before any row.
     */
    host?: UnitTransferHost,
  ): Promise<InventoryPostingResultV1 & { booking: CustodyBookingResult }> {
    const posted = await this.#post(
      context,
      actor,
      request,
      this.#unitPosting(request),
      undefined,
      host && {
        client: host.client,
        as: { requestId: host.requestId, correlationId: host.correlationId },
      },
    );
    return posted.booking
      ? { ...posted, booking: posted.booking }
      : unavailable();
  }

  /**
   * UNIT-EXCHANGE-1: one confirmed exchange of a booked unit that is stock. The
   * other unit goes out with the booking event, then the first one comes back,
   * in ONE transaction: both transfers and the event, or nothing. In this order
   * the other unit must be in stock by itself; what comes back never stands in
   * for it. `back` is null when the first unit left without moving stock.
   */
  async postUnitExchange(
    context: TrustedRequestContext,
    actor: TrustedActorEnvelope,
    out: UnitTransferRequest,
    back: UnitTransferRequest | null,
    /** BOOKING-EDGES-1: the hold, and the stage, that go over to the other. */
    settle?: (client: PoolClient) => Promise<void>,
  ): Promise<CustodyBookingResult> {
    const halves = back ? [out, back] : [out];
    if (
      halves.some(
        (half, i) =>
          half.subject.phase !== (i === 0 ? 'out' : 'back') ||
          half.booking.moves === undefined ||
          half.subject.company !== out.subject.company ||
          half.subject.bookingId !== out.subject.bookingId,
      )
    )
      return unavailable();
    return this.#postUnitHalves(context, actor, halves, settle);
  }

  /**
   * HIRE-CORRECT-1: one confirmed correction of a hand-over or a return of a
   * unit that is stock, or its next hand-over or return after one. One transfer
   * that stays, where the unit is somewhere else afterwards, and two for each
   * stretch of time that was wrong (`stretchesToCorrect`), with one booking
   * event in ONE transaction: all of it, or nothing. A stretch may leave a place
   * short until it is closed, so stock is asked for all of them together.
   */
  async postUnitCorrection(
    context: TrustedRequestContext,
    actor: TrustedActorEnvelope,
    halves: readonly UnitTransferRequest[],
    /** What else has to be so in this one transaction. */
    settle?: (client: PoolClient) => Promise<void>,
  ): Promise<CustodyBookingResult> {
    const first = halves[0];
    const stretches = halves.filter((h) => h.subject.corrects === 'time');
    if (
      !first ||
      halves.length - stretches.length > 1 ||
      stretches.some((half, i) => {
        const pair = stretches[i % 2 === 0 ? i + 1 : i - 1];
        return (
          half.subject.effectiveAt === null ||
          pair?.subject.leg !== half.subject.leg ||
          pair.subject.phase === half.subject.phase
        );
      }) ||
      halves.some(
        (half) =>
          half.booking.moves === undefined ||
          half.subject.company !== first.subject.company ||
          half.subject.unitId !== first.subject.unitId ||
          half.subject.bookingId !== first.subject.bookingId,
      )
    )
      return unavailable();
    return this.#postUnitHalves(context, actor, halves, settle, true);
  }

  async #postUnitHalves(
    context: TrustedRequestContext,
    actor: TrustedActorEnvelope,
    halves: readonly UnitTransferRequest[],
    settle?: (client: PoolClient) => Promise<void>,
    together = false,
  ): Promise<CustodyBookingResult> {
    const [first, ...others] = halves;
    if (!first) return unavailable();
    const postings = halves.map((half) => this.#unitPosting(half));
    // What the postings after this one move, asked for with it.
    const beside = (posting: number) =>
      together
        ? postings
            .slice(posting + 1)
            .flatMap((after) => plannedMovements(after, this.mintUuid))
        : [];
    // The stock locks of all, before any does anything else.
    const identities = postings.flatMap((posting) =>
      plannedMovements(posting, this.mintUuid).map((movement) =>
        stockIdentity(context, first.subject.company, movement),
      ),
    );
    // GREEN-TAG-1: or the host's, when the exchange also opens a record.
    const client = await writerConnection(this.pool, context);
    let transactionOpen = false;
    let committing = false;
    try {
      await client.query('BEGIN');
      transactionOpen = true;
      const posted = await this.#post(
        context,
        actor,
        first,
        postings[0]!,
        undefined,
        { client, identities, beside: beside(0) },
      );
      const booking = posted.booking ?? unavailable();
      for (const [i, other] of others.entries())
        await this.#post(context, actor, other, postings[i + 1]!, undefined, {
          client,
          identities,
          beside: beside(i + 1),
          booking,
          as: {
            requestId: other.idempotencyKey,
            correlationId: posted.trust.correlationId,
          },
        });
      // After both transfers: who has the units, written with them or not at all.
      if (settle) {
        // The way back was a request of its own; this is the press again.
        await client.query(
          "SELECT set_config('north_star.request_id',$1,true)",
          [context.requestId],
        );
        await settle(client);
      }
      // Each half has asked what work with nobody present must answer, and
      // nothing is posted after the second. The deferred checks
      // (booking_stock_paired, 0254) speak here.
      committing = true;
      await client.query('COMMIT');
      transactionOpen = false;
      return booking;
    } catch (error) {
      if (committing && transactionOpen) noteLostCommit(error);
      if (transactionOpen)
        try {
          await client.query('ROLLBACK');
        } catch (rollbackError) {
          throw new AggregateError(
            [translateInventoryPostingError(error), rollbackError],
            'unit exchange and rollback both failed',
          );
        }
      if (error instanceof ExchangeMoveRefused || saysItWaits(error))
        throw error;
      throw error instanceof CustodyBookingRefused ||
        error instanceof CustodyImageChanged
        ? error
        : (unitBookingRefusal(error) ?? translateInventoryPostingError(error));
    } finally {
      try {
        await client.query('RESET ROLE');
        await client.query('RESET ALL');
      } finally {
        client.release();
      }
    }
  }

  #unitPosting(request: UnitTransferRequest): UnitTransferPosting {
    const custody = this.registration.custody;
    const { moves, operationId } = request.booking;
    if (
      !custody ||
      this.registration.capabilityId !== INVENTORY_POSTING_CAPABILITY_ID ||
      this.registration.releaseId !== request.releaseId ||
      (moves === undefined
        ? custody.block.custody[request.subject.phase] !== operationId
        : custody.block.custody.slotId !== moves)
    )
      return unavailable();
    const { line } = request.image;
    const transactionId = request.subject.transactions[request.subject.phase];
    return {
      postingRole: 'transfer',
      family: this.#familyFor('document_stock'),
      unit: request,
      custody,
      command: {
        authorization: request.authorization,
        channel: request.channel,
        // Replaced by the posting's own recorded instant when the person
        // stated none (see `#post`).
        effectiveAt: request.subject.effectiveAt ?? '',
        idempotencyKey: request.idempotencyKey,
        legalEntityId: request.subject.company,
        lines: [
          {
            fromLocationId: line.fromLocationId,
            itemId: line.itemId,
            quantity: line.quantity,
            sourceLine: '1',
            toLocationId: line.toLocationId,
            transactionLineId: unitTransferCompanionId(
              custody,
              this.#binding.transactionLine.entityId,
              request.subject.bookingId,
              request.subject.phase,
              request.subject.leg,
            ),
            unitId: line.unitId,
            ...documentLineNumber(line),
          },
        ],
        reason: {
          code: request.subject.phase === 'out' ? 'HAND_OVER' : 'HAND_BACK',
          narrative: null,
        },
        sourceId: transactionId,
        sourceRevision: request.image.revision,
        sourceType: 'documentStock',
        stockDimensionSetVersion: 'v1',
        transactionId,
      },
    };
  }

  /** MERGE-RECORDS-1: a merged part's stock, with the duplicate's archive. */
  async postMerge(
    context: TrustedRequestContext,
    actor: TrustedActorEnvelope,
    request: MergeStockRequest,
  ): Promise<InventoryPostingResultV1> {
    if (
      this.registration.capabilityId !== INVENTORY_POSTING_CAPABILITY_ID ||
      this.registration.releaseId !== request.releaseId ||
      !request.lines.length
    )
      return unavailable();
    return this.#post(context, actor, request, this.#mergePosting(request));
  }

  #mergePosting(request: MergeStockRequest): MergePosting {
    const authored = this.#familyFor(authoredTransactionFamilyId);
    return {
      postingRole: 'adjustment',
      merge: request,
      // The movement and transaction kinds of a stock adjustment; the kernel
      // writes the companion itself, as for every reviewed document.
      family: {
        capabilityId: authored.capabilityId,
        familyId: authored.familyId,
        origin: 'companion',
        roles: authored.roles,
        sourceType: 'documentStock',
        companion: {
          companionEntityId: this.#binding.transaction.entityId,
          companionLineEntityId: this.#binding.transactionLine.entityId,
          numberPrefix: 'MG',
        },
      },
      command: {
        authorization: request.authorization,
        channel: request.channel,
        // Replaced by the posting's own recorded instant (see `#post`).
        effectiveAt: '',
        idempotencyKey: request.idempotencyKey,
        legalEntityId: request.company,
        lines: request.lines.map((line, index) => ({
          itemId: line.itemId,
          locationId: line.locationId,
          quantityDelta: line.quantity,
          sourceLine: String(index + 1),
          transactionLineId: line.transactionLineId,
          unitId: line.unitId,
        })),
        reason: { code: 'MERGE', narrative: request.narrative },
        sourceId: request.transactionId,
        sourceRevision: request.revision,
        sourceType: 'documentStock',
        stockDimensionSetVersion: 'v1',
        transactionId: request.transactionId,
      },
    };
  }

  async postAdjustment(
    context: TrustedRequestContext,
    actorEnvelope: TrustedActorEnvelope,
    command: InventoryAdjustmentPostingCommandV1,
    admission: PostingAdmission,
    approval?: LegacyStockApproval,
  ): Promise<InventoryAdjustmentPostingResultV1> {
    return this.#post(
      context,
      actorEnvelope,
      admission,
      {
        command: validateAdjustmentCommand(command),
        family: this.#familyFor(authoredTransactionFamilyId),
        postingRole: 'adjustment',
      },
      approval,
    );
  }

  /** INTERCO-STOCK-1: one half, in the transaction and under the stock keys of
   * its caller, which posts the lower company's half first and commits or
   * undoes both. */
  async postCompanyMoveHalf(
    context: TrustedRequestContext,
    actorEnvelope: TrustedActorEnvelope,
    command: InventoryAdjustmentPostingCommandV1,
    admission: PostingAdmission,
    approval: LegacyStockApproval,
    half: CompanyMoveHalf,
    host: {
      readonly client: PoolClient;
      readonly identities: readonly ScopedStockIdentityV1[];
    },
  ): Promise<InventoryAdjustmentPostingResultV1 | null> {
    try {
      return await this.#post(
        context,
        actorEnvelope,
        admission,
        {
          command: validateAdjustmentCommand(command),
          family: this.#familyFor(authoredTransactionFamilyId),
          postingRole: 'adjustment',
          companyMove: half,
        },
        approval,
        host,
      );
    } catch (error) {
      if (!(error instanceof CompanyMoveChecked)) throw error;
      // The checks ended in the kernel's own role; the other half starts anew.
      await resetModuleRole(host.client);
      return null;
    }
  }

  async postTransfer(
    context: TrustedRequestContext,
    actorEnvelope: TrustedActorEnvelope,
    command: InventoryTransferPostingCommandV1,
    admission: PostingAdmission,
    approval?: LegacyStockApproval,
  ): Promise<InventoryTransferPostingResultV1> {
    return this.#post(
      context,
      actorEnvelope,
      admission,
      {
        command: validateTransferCommand(command),
        family: this.#familyFor(authoredTransactionFamilyId),
        postingRole: 'transfer',
      },
      approval,
    );
  }

  async postStockCount(
    context: TrustedRequestContext,
    actorEnvelope: TrustedActorEnvelope,
    command: InventoryStockCountPostingCommandV2,
    admission: PostingAdmission,
    approval?: LegacyStockApproval,
  ): Promise<InventoryStockCountPostingResultV1> {
    const family = this.#familyFor(stockCountFamilyId);
    const parsed = validateStockCountCommand(family, command);
    return this.#post(
      context,
      actorEnvelope,
      admission,
      {
        command: parsed,
        family,
        postingRole: parsed.kind === 'initial' ? 'count' : 'correction',
      },
      approval,
    );
  }

  /**
   * Every physical relation this posting writes, derived from the active
   * compiled storage target. Exposed so the derivation can be OBSERVED
   * directly rather than only through the refusal it produces -- a negative
   * control proves an unverified relation is refused, and this proves the
   * derivation reaches the partitions, the effect-reservation companion and
   * the trigger-written projection in the first place.
   */
  get writerInventory(): ReadonlyMap<string, PostingWriterRelation> {
    return this.#binding.writerInventory;
  }

  async postGoodsReceipt(
    context: TrustedRequestContext,
    actorEnvelope: TrustedActorEnvelope,
    command: GoodsReceiptCommand,
    admission: PostingAdmission,
    approval?: LegacyStockApproval,
  ): Promise<InventoryPostingResultV1> {
    const family = this.#familyFor('goods_receipt');
    validateCommandEnvelope(
      command,
      ['kind', 'receiptNumber', 'orderId', 'locationId', 'supersedesReceiptId'],
      family,
    );
    requiredUuid(command.orderId, 'orderId');
    requiredUuid(command.locationId, 'locationId');
    requiredUuid(command.sourceId, 'sourceId');
    if (
      command.sourceType !== 'goodsReceipt' ||
      !Object.hasOwn(RECEIPT_KIND_OPTIONS, command.kind) ||
      !command.lines.length
    )
      throw inputError('Invalid receipt source');
    if ((command.kind === 'initial') !== (command.supersedesReceiptId === null))
      throw inputError('Correction must name the original receipt');
    if (command.supersedesReceiptId !== null)
      requiredUuid(command.supersedesReceiptId, 'supersedesReceiptId');
    requiredText(command.receiptNumber, 'receiptNumber', 60);
    for (const line of command.lines) {
      exactKeys(line, [
        'receiptLineId',
        'orderLineId',
        'sourceLine',
        'itemId',
        'unitId',
        'quantityDelta',
        'costStatus',
        'unitCost',
        'currency',
        'reversalOfMovementId',
        ...trackingKey(line),
      ]);
      validateTrackingNumber(line);
      requiredUuid(line.receiptLineId, 'receiptLineId');
      requiredUuid(line.orderLineId, 'orderLineId');
      requiredUuid(line.itemId, 'itemId');
      requiredText(line.unitId, 'unitId', 32);
      requiredText(line.sourceLine, 'sourceLine', 80);
      if (!['known', 'absent'].includes(line.costStatus))
        throw inputError('Actual cost status must be known or absent');
      if (line.reversalOfMovementId !== null)
        requiredUuid(line.reversalOfMovementId, 'reversalOfMovementId');
    }
    command = {
      ...normalizeCommandEnvelope(structuredClone(command)),
      sourceId: command.sourceId.toLowerCase(),
      orderId: command.orderId.toLowerCase(),
      locationId: command.locationId.toLowerCase(),
      supersedesReceiptId: command.supersedesReceiptId?.toLowerCase() ?? null,
      lines: command.lines.map((line) => ({
        ...line,
        receiptLineId: line.receiptLineId.toLowerCase(),
        orderLineId: line.orderLineId.toLowerCase(),
        itemId: line.itemId.toLowerCase(),
        reversalOfMovementId: line.reversalOfMovementId?.toLowerCase() ?? null,
      })),
    };
    const ids = new Set<string>();
    const derived: DerivedGoodsReceiptCommand = {
      ...command,
      transactionId: deriveInventoryPostingCompanionId({
        capabilityId: RECEIVING_CAPABILITY_ID,
        familyId: 'goods_receipt',
        companionFamilyId: family.companion!.companionEntityId,
        sourceRecordId: command.sourceId,
      }),
      lines: command.lines.map((line) => {
        requiredUuid(line.receiptLineId, 'receiptLineId');
        requiredUuid(line.orderLineId, 'orderLineId');
        requiredUuid(line.itemId, 'itemId');
        if (ids.has(line.receiptLineId))
          throw inputError('Duplicate receipt line');
        ids.add(line.receiptLineId);
        const quantity = receiptQuantity(line.quantityDelta);
        if (
          quantity === 0n ||
          (command.kind === 'initial'
            ? quantity < 0n || line.reversalOfMovementId !== null
            : quantity > 0n || line.reversalOfMovementId === null)
        )
          throw command.kind === 'supplierReturn'
            ? postingError(
                'SUPPLIER_RETURN_INVALID',
                'A line sent back states its quantity as a minus and names the receipt it came from',
              )
            : inputError(
                'Receive positive quantities; corrections compensate original movements',
              );
        return {
          ...line,
          quantityDelta: receiptDecimal(quantity),
          unitCost:
            line.unitCost === null
              ? null
              : receiptDecimal(receiptQuantity(line.unitCost)),
          transactionLineId: deriveInventoryPostingCompanionId({
            capabilityId: RECEIVING_CAPABILITY_ID,
            familyId: 'goods_receipt',
            companionFamilyId: family.companion!.companionLineEntityId,
            sourceRecordId: line.receiptLineId,
          }),
        };
      }),
    };
    return this.#post(
      context,
      actorEnvelope,
      admission,
      {
        command: derived,
        family,
        postingRole:
          command.kind === 'supplierReturn' ? 'supplierReturn' : 'receipt',
      },
      approval,
    );
  }

  async postShipment(
    context: TrustedRequestContext,
    actorEnvelope: TrustedActorEnvelope,
    command: ShipmentCommand,
    admission: PostingAdmission,
    approval?: LegacyStockApproval,
  ): Promise<InventoryPostingResultV1> {
    const family = this.#familyFor('shipment');
    validateCommandEnvelope(
      command,
      [
        'kind',
        'shipmentNumber',
        'orderId',
        'locationId',
        'supersedesShipmentId',
      ],
      family,
    );
    requiredUuid(command.orderId, 'orderId');
    requiredUuid(command.locationId, 'locationId');
    requiredUuid(command.sourceId, 'sourceId');
    requiredText(command.shipmentNumber, 'shipmentNumber', 60);
    if (
      command.sourceType !== 'shipment' ||
      !['initial', 'correction', 'reversal'].includes(command.kind) ||
      command.lines.length === 0 ||
      (command.kind === 'initial') !== (command.supersedesShipmentId === null)
    )
      throw inputError('Invalid shipment source or correction link');
    if (command.supersedesShipmentId !== null)
      requiredUuid(command.supersedesShipmentId, 'supersedesShipmentId');
    const normalized = {
      ...normalizeCommandEnvelope(structuredClone(command)),
      sourceId: command.sourceId.toLowerCase(),
      orderId: command.orderId.toLowerCase(),
      locationId: command.locationId.toLowerCase(),
      supersedesShipmentId: command.supersedesShipmentId?.toLowerCase() ?? null,
      lines: command.lines.map((line) => ({
        ...line,
        shipmentLineId: line.shipmentLineId.toLowerCase(),
        orderLineId: line.orderLineId.toLowerCase(),
        reservationId: line.reservationId.toLowerCase(),
        itemId: line.itemId.toLowerCase(),
        reversalOfMovementId: line.reversalOfMovementId?.toLowerCase() ?? null,
      })),
    };
    const ids = new Set<string>();
    const derived: DerivedShipmentCommand = {
      ...normalized,
      transactionId: deriveInventoryPostingCompanionId({
        capabilityId: FULFILLMENT_CAPABILITY_ID,
        familyId: 'shipment',
        companionFamilyId: family.companion!.companionEntityId,
        sourceRecordId: normalized.sourceId,
      }),
      lines: normalized.lines.map((line) => {
        for (const [value, label] of [
          [line.shipmentLineId, 'shipmentLineId'],
          [line.orderLineId, 'orderLineId'],
          [line.reservationId, 'reservationId'],
          [line.itemId, 'itemId'],
        ] as const)
          requiredUuid(value, label);
        requiredText(line.sourceLine, 'sourceLine', 80);
        requiredText(line.unitId, 'unitId', 32);
        validateTrackingNumber(line);
        if (ids.has(line.shipmentLineId))
          throw inputError('Duplicate shipment line');
        ids.add(line.shipmentLineId);
        const quantity = fulfillmentQuantity(line.quantityDelta);
        if (
          quantity === 0n ||
          (normalized.kind === 'initial'
            ? quantity > 0n || line.reversalOfMovementId !== null
            : quantity < 0n || line.reversalOfMovementId === null)
        )
          throw inputError(
            'Ship positive entered quantities; corrections must restore a named shipment movement',
          );
        return {
          ...line,
          quantityDelta: fulfillmentDecimal(quantity),
          transactionLineId: deriveInventoryPostingCompanionId({
            capabilityId: FULFILLMENT_CAPABILITY_ID,
            familyId: 'shipment',
            companionFamilyId: family.companion!.companionLineEntityId,
            sourceRecordId: line.shipmentLineId,
          }),
        };
      }),
    };
    return this.#post(
      context,
      actorEnvelope,
      admission,
      {
        command: derived,
        family,
        postingRole: 'shipment',
      },
      approval,
    );
  }

  #familyFor(familyId: string): ResolvedPostingFamily {
    return requiredPostingFamily(
      this.#binding,
      this.registration.capabilityId,
      familyId,
    );
  }

  async #post(
    context: TrustedRequestContext,
    actorEnvelope: TrustedActorEnvelope,
    admission: PostingAdmission,
    received: ParsedPosting,
    approval?: LegacyStockApproval,
    /**
     * UNIT-EXCHANGE-1: a transaction the caller opened, commits and rolls back,
     * and the stock it locks. `booking`: the event the posting before this one
     * of the same action applied. `as`: one outbox batch names what one request
     * created (0070), so this one is a request of its own, as each row of a
     * record writer is, under the same correlation.
     * MERGE-RECORDS-1: what is carried on after a return joins the return's
     * transaction, and locks its own stock.
     */
    joined?: {
      readonly client: PoolClient;
      readonly identities?: readonly ReturnType<typeof stockIdentity>[];
      readonly booking?: CustodyBookingResult;
      readonly as?: {
        readonly requestId: string;
        readonly correlationId: string;
      };
      /** HIRE-CORRECT-1: what the posting after this one moves, which stock is
       * asked for with it. */
      readonly beside?: readonly PlannedMovement[];
    },
  ): Promise<InventoryPostingResultV1 & { booking?: CustodyBookingResult }> {
    assertTrustedRequestContext(context);
    assertTrustedActorEnvelope(actorEnvelope);
    assertActorContext(context, actorEnvelope);
    let posting = received;
    let parsed = posting.command;
    let booking: CustodyBookingResult | undefined;
    // SUPPLIER-CREDIT-1: goods sent back are booked on the receipt's route.
    const sendsBack = posting.postingRole === 'supplierReturn';
    const stockEffect = sendsBack ? 'receipt' : posting.postingRole;
    const legacyApproval =
      approval?.binding.effect === stockEffect ? approval : undefined;
    const action = isDocumentPosting(posting)
      ? posting.request.operationId
      : isUnitTransfer(posting)
        ? posting.custody.operationId
        : isMerge(posting)
          ? posting.merge.operationId
          : this.registration.capabilityId;
    const moving = companyMoveOf(posting);
    const movements = plannedMovements(posting, this.mintUuid);
    const identities = movements.map((movement) =>
      stockIdentity(context, parsed.legalEntityId, movement),
    );
    // GREEN-TAG-1: its own connection, or that of the host transaction this
    // posting is one part of (a Return that also opens a record).
    const client =
      joined?.client ?? (await writerConnection(this.pool, context));
    let transactionOpen = false;
    let committing = false;
    let settleRun: Awaited<ReturnType<typeof runWriteCheck>> = null;
    // DAILY-STEP: every way out of this transaction that keeps what it wrote.
    // For work with nobody present it asks what every other request
    // transaction asks; for a person it is the COMMIT alone. In a transaction the
    // caller opened (UNIT-EXCHANGE-1) it asks here too, and the caller commits.
    const commit = async () => {
      if (settleRun) await settleRun();
      if (joined) return;
      committing = true;
      await client.query('COMMIT');
      transactionOpen = false;
    };
    try {
      if (!joined) {
        await client.query('BEGIN');
        transactionOpen = true;
      }
      // The baseline for the observed write set. Taken INSIDE the transaction
      // because these counters are not reset at transaction boundaries and the
      // pool hands out reused connections; see `moduleWriteCounters`.
      const writeBaseline = await moduleWriteCounters(client, this.#binding);
      // posting-kernel-admission. The runtime coverage ledger for THIS posting.
      // Every verifier below mints into it from rows it read; the comparison
      // before commit is the only reader.
      const coverage = new ExecutedVerifierCoverage();
      // Transaction-local so the bounded wait cannot leak through the pool.
      // This precedes every lock acquisition and caller savepoint, preserving
      // the serializer's top-level transaction placement contract.
      await client.query("SELECT set_config('lock_timeout', $1::text, true)", [
        `${String(inventoryPostingLockTimeoutMilliseconds)}ms`,
      ]);
      // Staff writes lock the account and session during identity setup.
      // Fulfillment takes these same locks before serializing stock on replay.
      await assertRuntimeLogin(client);
      await setTrustedIdentity(client, context);
      settleRun = await runWriteCheck(client, context);
      // MERGE-RECORDS-1: what is put back of a slip whose part was merged away
      // goes on to the part that stayed, whose stock is locked here with it.
      const leads =
        posting.postingRole === 'return'
          ? await this.#whereReturnsLead(client, movements)
          : new Map<string, string>();
      await acquireStockIdentityLocks(client, [
        ...(joined?.identities ?? identities),
        ...movements.flatMap((movement) => {
          const itemId = leads.get(movement.itemId);
          return itemId
            ? [
                stockIdentity(context, parsed.legalEntityId, {
                  ...movement,
                  itemId,
                }),
              ]
            : [];
        }),
      ]);
      if (joined?.as)
        await client.query(
          "SELECT set_config('north_star.request_id',$1,true)",
          [joined.as.requestId],
        );
      await acquirePostingRequestKeyLock(
        client,
        context,
        action,
        parsed.idempotencyKey,
      );
      // posting-kernel-admission, corrected on round-1 review. This precedes
      // the receipt lookup because a STORED RECEIPT RETURNS WITHOUT REACHING
      // `assertActiveRelease`: `findReceipt` keys on tenant, environment,
      // capability and idempotency key only, and `validateReceiptReplay`
      // compares the principal and the digest. Placed after that lookup, the
      // check was skipped on exactly the path that serves a result recorded
      // under a DIFFERENT release -- which is the mismatch this packet exists
      // to refuse, so the first round's "checked on every posting" was false.
      await assertRegisteredCapabilityVersionIsDeclared(
        client,
        this.registration,
      );

      const receipt = await findReceipt(
        client,
        context,
        action,
        parsed.idempotencyKey,
      );
      if (!receipt) {
        if (!isReviewedDocument(posting))
          await assertActiveRelease(client, context, this.registration);
        // WRITE-FENCE-1 (ruling A1): the one exact-generation fence, after the
        // stored-receipt miss and before any posting row lock. The admitting
        // pointer and fence come from the request, so a pointer that moved and
        // came back (R1 -> R2 -> R1) refuses too: the fence is a new number.
        if (
          !(await holdBusinessWriteFence(client, {
            pointerId: admission.pointerId,
            releaseId: this.registration.releaseId,
            fence: admission.fence,
          }))
        )
          throw postingError(
            WRITE_FENCE_REFUSAL_CODE,
            WRITE_FENCE_REFUSAL_MESSAGE,
          );
      } else if (
        (approval || isReviewedDocument(posting)) &&
        !(await holdBusinessWriteFence(
          client,
          { ...admission, releaseId: this.registration.releaseId },
          'answered',
        ))
      ) {
        return unavailable();
      }
      if (approval) {
        if (approval.fence !== admission.fence) return unavailable();
        await lockReviewedStockPolicy(
          client,
          context,
          parsed.authorization.policyVersion,
        );
      }
      let costPlan: string | undefined;
      let documentImage: DocumentStockImage | undefined;
      if (isDocumentPosting(posting)) {
        const r = posting.request;
        if (!receipt)
          await client.query(
            'SELECT platform.inventory_lock_document_grant($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
            [
              r.grantId,
              r.releaseId,
              r.fence,
              action,
              r.company,
              posting.binding.header.entityId,
              r.recordId,
              r.expectedRevision,
              r.image.digest,
              r.channel,
              r.humanId,
            ],
          );
        await lockReviewedStockPolicy(client, context, r.policyVersion);
        if (r.policyVersion !== r.authorization.policyVersion)
          return unavailable();
        // Bind the reading authority and the storage resolution to the same live
        // pointer, locked epoch and stored company on fresh posts and replays.
        await assertActiveRelease(client, context, this.registration);
        // MERGE-RECORDS-1: the person read where these goods land; a part merged
        // away since then is a review to ask for again.
        if (
          !receipt &&
          canonicalize([...leads].sort()) !==
            canonicalize([...(r.image.leads ?? [])].sort())
        )
          return stale();
        await requireDocumentReads(
          client,
          context,
          r.company,
          posting.binding.dependencies.reads,
          posting.binding.block.effect,
        );
        await assumeModuleRole(client);
        documentImage = await readDocumentStock(
          client,
          context,
          posting.binding,
          r.company,
          r.recordId,
          !receipt,
          r.image.original?.record,
        );
        if (
          documentImage.references !== r.image.references ||
          documentImage.original?.revision !== r.image.original?.revision ||
          canonicalize(documentImage.part?.lines ?? null) !==
            canonicalize(r.image.part?.lines ?? null)
        )
          throw new DocumentReferenceChanged();
        if (
          canonicalize(documentImage.lines) !== canonicalize(r.image.lines) ||
          documentImage.effectiveAt !== r.image.effectiveAt
        )
          return stale();
        documentImage = landed(documentImage, r.image.leads ?? new Map());
        await resetModuleRole(client);
      }
      if (isUnitTransfer(posting)) {
        const u = posting.unit;
        const trial = (movement: string) =>
          client.query(
            "SELECT set_config('north_star.tried_unit_stock',$1,true)",
            [movement],
          );
        if (u.trial && !receipt) await trial(u.trial);
        if (!receipt)
          await client.query(
            'SELECT platform.inventory_lock_document_grant($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
            [
              u.grantId,
              u.releaseId,
              u.fence,
              action,
              u.subject.company,
              posting.custody.header.entityId,
              u.subject.unitId,
              u.image.revision,
              u.image.digest,
              u.channel,
              u.humanId,
            ],
          );
        if (u.trial && !receipt) await trial('');
        // Ruling K1, amendment A: the booking engine runs BEFORE the kernel
        // takes the policy epoch or any module row, so its own order (diary,
        // then owner and unit rows) is the only order anyone takes them in.
        booking = joined?.booking ?? (await applyUnitBooking(client, u));
        await lockReviewedStockPolicy(
          client,
          context,
          u.authorization.policyVersion,
        );
        await assertActiveRelease(client, context, this.registration);
        await requireDocumentReads(
          client,
          context,
          u.subject.company,
          posting.custody.reads,
          'transfer',
        );
        await assumeModuleRole(client);
        // The unit's row is held by booking_apply's own lock now.
        const image = await readCustodyImage(
          client,
          context,
          posting.custody,
          u.subject,
        );
        if (image?.digest !== u.image.digest) throw new CustodyImageChanged();
        await resetModuleRole(client);
      }
      if (isMerge(posting)) {
        const m = posting.merge;
        if (!receipt)
          await client.query(
            'SELECT platform.inventory_lock_document_grant($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
            [
              m.grantId,
              m.releaseId,
              m.fence,
              action,
              m.company,
              m.entityId,
              m.duplicateId,
              m.revision,
              m.digest,
              m.channel,
              m.humanId,
            ],
          );
        await lockReviewedStockPolicy(
          client,
          context,
          m.authorization.policyVersion,
        );
        await assertActiveRelease(client, context, this.registration);
        await requireDocumentReads(client, context, m.company, m.reads, null);
      }
      // The accounting binding selects which effect it can attest. The signed
      // lines bind every effect of the operation, including a retry under its key.
      const signedLineSetDigest = isDocumentPosting(posting)
        ? posting.request.image.digest
        : isUnitTransfer(posting)
          ? posting.unit.image.digest
          : isMerge(posting)
            ? posting.merge.digest
            : approval?.lineSetDigest;
      const confirmedLineSetDigest =
        receipt?.mutation_result.confirmedLineSetDigest ??
        documentImage?.digest ??
        (isUnitTransfer(posting) ? posting.unit.image.digest : undefined) ??
        (isMerge(posting) ? posting.merge.digest : undefined) ??
        (signedLineSetDigest === undefined
          ? undefined
          : canonicalizeAndHash(parsed.lines).contentHash);
      if (
        signedLineSetDigest !== confirmedLineSetDigest ||
        (documentImage && documentImage.digest !== confirmedLineSetDigest)
      )
        return stale();
      if (receipt) {
        const replay = await validateReceiptReplay(
          receipt,
          context,
          posting,
          parsed.idempotencyKey,
          client,
        );
        if (isDocumentPosting(posting))
          await verifyDocumentFacts(client, posting, replay);
        if (isUnitTransfer(posting))
          await verifyUnitFacts(client, posting, replay);
        if (isMerge(posting)) await verifyMergeFacts(client, posting, replay);
        await commit();
        return booking ? { ...replay, booking } : replay;
      }

      const inputDigest: VersionedInputDigest = {
        ...currentCommandDigest(posting),
        ...(confirmedLineSetDigest !== undefined
          ? { confirmedLineSetDigest }
          : {}),
      };
      // UNIT-STOCK-2: with no stated time, a hand-over's stock moves at the
      // booking event's own instant, never at a second clock's: near midnight
      // two clocks could name two business days.
      let recordedAt =
        booking &&
        isUnitTransfer(posting) &&
        posting.unit.subject.effectiveAt === null
          ? await bookedInstant(client, booking.domainEventId)
          : latest(
              canonicalInstant(
                this.recordedAtAuthority.currentInstant(),
                'recordedAt authority',
              ),
              isMerge(posting) ? posting.merge.carry?.recordedAt : undefined,
            );
      const goesBack = posting.postingRole === 'sendBack';
      if (
        documentImage &&
        (goesBack || documentImage.lines.some((line) => line.deliveredWith))
      ) {
        await assumeModuleRole(client);
        recordedAt = await afterItsArrival(
          client,
          this.registration.storageTarget,
          context,
          documentImage.lines,
          goesBack,
          recordedAt,
        );
        await resetModuleRole(client);
      }
      if (isUnitTransfer(posting) && posting.unit.subject.effectiveAt === null)
        posting = {
          ...posting,
          command: { ...posting.command, effectiveAt: recordedAt },
        };
      if (isMerge(posting))
        posting = {
          ...posting,
          command: {
            ...posting.command,
            effectiveAt: latest(recordedAt, posting.merge.carry?.effectiveAt),
          },
        };
      // COUNT-BOOKS-1: booked the day somebody says yes, not the day of the count.
      if (isStockCountPosting(posting) && legacyApproval?.difference)
        posting = {
          ...posting,
          command: {
            ...posting.command,
            countedAt: posting.command.effectiveAt,
            effectiveAt: latest(recordedAt, posting.command.effectiveAt),
          },
        };
      // MOVE-IN-1: opening stock stands at the end of the day before the books
      // start, so all that is dated later comes after it.
      if (isStockCountPosting(posting) && legacyApproval?.openingAt)
        posting = {
          ...posting,
          command: {
            ...posting.command,
            effectiveAt: legacyApproval.openingAt,
          },
        };
      parsed = posting.command;
      const { effectiveAt } = parsed;
      const businessPeriod = await businessPeriodFor(
        client,
        context.tenantId,
        parsed.effectiveAt,
      );
      const recordedPeriod = await businessPeriodFor(
        client,
        context.tenantId,
        recordedAt,
      );
      const provisioned = await loadInventoryPostingConfiguration(client, {
        environmentId: context.environmentId,
        legalEntityId: parsed.legalEntityId,
        tenantId: context.tenantId,
      });
      // BILL-FIRST-1: the company's own limit of days back, from the release
      // this posting is pinned to; else the one it was provisioned with.
      const configuration = {
        ...provisioned,
        maximumBackdateDays:
          this.#daysBack(posting) ?? provisioned.maximumBackdateDays,
      };
      if (
        configuration.contractReleaseRoot !==
        this.registration.releaseContentHash
      ) {
        throw postingError(
          'INVENTORY_POSTING_RELEASE_MISMATCH',
          'posting configuration is not recorded for the active release',
          {
            activeReleaseRoot: this.registration.releaseContentHash,
            configurationReleaseRoot: configuration.contractReleaseRoot,
          },
        );
      }
      const ordered = movements
        .map((movement) => ({
          ...movement,
          businessPeriod,
          effectiveAt,
          recordedAt,
        }))
        .toSorted(compareInventoryMovementOrderEntries);

      await assumeModuleRole(client);
      const receiptEvidence = isReceiptPosting(posting)
        ? await lockReceipt(
            client,
            this.#binding.receipt!,
            context,
            posting.command,
          )
        : null;
      const shipmentEvidence =
        posting.postingRole === 'shipment'
          ? await lockShipment(
              client,
              this.#binding.fulfillment!,
              context,
              posting.command,
            )
          : null;
      // PUR-2a. Execution is selected by the compiled family binding the entry
      // point resolved by `(capabilityId, familyId)`, not by a source-type
      // literal and not by a second lookup keyed on the role. An
      // authored-origin family hands the kernel a draft transaction to
      // validate; a companion-origin family hands it a source, and the kernel
      // writes the transaction itself further down.
      const { family } = posting;
      assertFamilyDeclaresRole(family, posting.postingRole);
      const companionOrigin = family.origin === 'companion';
      let lineSetDigest = '';
      let authoredHeaderPriorRow: Record<string, unknown> | null = null;
      if (!companionOrigin) {
        authoredHeaderPriorRow = await lockInventoryTransactionHeader(
          client,
          this.#binding,
          context,
          parsed,
        );
        lineSetDigest = await captureInventoryLineSetDigest(
          client,
          this.#binding,
          context,
          parsed,
        );
        await assertInventoryLineSet(client, this.#binding, context, posting);
      }
      const countEvidence = isStockCountPosting(posting)
        ? await lockAndAssertStockCountEvidence(
            client,
            this.#binding,
            context,
            posting,
          )
        : null;
      const naturalReplay = await findNaturalReplay(
        client,
        this.#binding,
        context,
        posting,
        ordered,
      );
      // Its booking was applied afresh above, so an earlier transfer of the
      // same booking and phase can only be a broken pairing.
      if (naturalReplay && (isUnitTransfer(posting) || isMerge(posting)))
        return stale();
      if (naturalReplay && legacyApproval?.difference) throw alreadyPosted();
      if (naturalReplay) {
        await resetModuleRole(client);
        const replay = await persistAdditionalReceipt(
          client,
          context,
          this.registration,
          parsed.idempotencyKey,
          posting,
          inputDigest,
          naturalReplay,
        );
        await commit();
        return replay;
      }

      if (
        isDocumentPosting(posting) &&
        (documentImage?.revision !== parsed.sourceRevision ||
          documentImage.state !== posting.binding.block.state.from)
      )
        return stale();
      if (!companionOrigin) {
        await assertInventoryDraftHeader(
          client,
          this.#binding,
          context,
          posting,
        );
      }
      const sameNumberBack: SameNumberBack = (itemId, original, line) =>
        assertSameNumberBack(
          client,
          this.registration.storageTarget,
          this.#binding,
          parsed.legalEntityId,
          itemId,
          original,
          line,
        );
      if (isReceiptPosting(posting)) {
        await assertReceiptBounds(
          client,
          this.#binding.receipt!,
          context,
          posting.command,
          receiptEvidence!,
        );
        await assertReceiptCompensation(
          client,
          this.#binding,
          this.#binding.receipt!,
          context,
          posting.command,
          sameNumberBack,
        );
      }
      if (posting.postingRole === 'shipment') {
        await assertShipmentBounds(
          client,
          this.#binding.fulfillment!,
          context,
          posting.command,
          shipmentEvidence!,
        );
        await assertShipmentCompensation(
          client,
          this.#binding,
          this.#binding.fulfillment!,
          context,
          posting.command,
          sameNumberBack,
        );
      }
      if (isStockCountPosting(posting)) {
        await assertStockCountCompensationAvailable(
          client,
          this.#binding,
          context,
          posting,
          sameNumberBack,
        );
        // COUNT-ORDER-1: read under the same stock locks, so of two counts of
        // one stock posted at once the second one sees the first.
        // COUNT-ORDER-2: with it every other line that something overtook.
        await assertNotOvertaken(client, this.#binding, context, posting);
        // STOCK-COUNTS. A count's expected is the ledger at its location as of
        // its own instant, read under the stock locks taken at BEGIN, so the
        // posted variance leaves on-hand at what was counted.
        await assertCountExpectedIsLedger(
          client,
          this.#binding,
          context,
          posting,
        );
      }
      // POSTING-FORWARD-DATE. One rule for every family, at the point the
      // receipt and shipment checks it replaces used to run, so those two
      // families refuse in the same order as before. Both stored replays have
      // already returned above, and nothing has been written yet.
      enforceForwardDate(posting.postingRole, businessPeriod, recordedPeriod);
      // The record whose stock a slip or put-back moves, before the item rows:
      // the order a unit's hand-over takes them in (UNIT-STOCK-1).
      // WAITING-STOCK-1: what comes in or back is held for the lines that wait
      // for it, below; their records are locked with these, in one order. What
      // is set aside is nobody's, and what a supplier delivers straight to the
      // customer (DROP-SHIP-1) never lies here.
      const straight =
        isDocumentPosting(posting) && this.#binding.holds !== null
          ? await passesThrough(
              client,
              this.registration.storageTarget,
              posting.binding.view.projections.operation.payload,
              {
                effect: posting.binding.block.effect,
                operationId: posting.request.operationId,
                original:
                  posting.request.image.original?.record ??
                  posting.request.recordId,
                company: posting.request.company,
                together:
                  recordWriterAttempt(this.pool, context)?.whole === true,
              },
            )
          : false;
      // MOVE-IN-1: opening stock is goods that become free, as an arrival's
      // are; its undo is a count that takes them away again, below.
      const opening =
        isStockCountPosting(posting) &&
        this.#binding.holds !== null &&
        !!legacyApproval?.openingAt;
      const freeing =
        isDocumentPosting(posting) &&
        ['receive', 'takeBack', 'return'].includes(
          posting.binding.block.effect,
        ) &&
        this.#binding.holds &&
        !straight
          ? {
              at: {
                client,
                target: this.registration.storageTarget,
                view: posting.binding.view,
                scope: context,
                company: posting.request.company,
              },
              stock: posting.request.image.lines
                .filter((line) => !line.returnPlace)
                .map((line) => ({
                  item: line.itemId,
                  location: line.locationId,
                  quantity: fulfillmentQuantity(line.quantity),
                })),
            }
          : opening
            ? {
                at: {
                  client,
                  target: this.registration.storageTarget,
                  view: {
                    projections: {
                      operation: {
                        payload: this.registration.operationCatalog,
                      },
                      surface: { payload: this.registration.surfaceManifest },
                    },
                  },
                  scope: context,
                  company: parsed.legalEntityId,
                },
                stock: leavingStock(ordered).map((one) => ({
                  ...one,
                  quantity: -one.quantity,
                })),
              }
            : null;
      const waiting = freeing
        ? await waitingHosts(freeing.at, freeing.stock)
        : [];
      // And goods that must leave: a return to the supplier, or what a count
      // did not find. Holds of free stock give way to them.
      const leaving =
        this.#binding.holds &&
        !straight &&
        (isStockCountPosting(posting) || posting.postingRole === 'sendBack')
          ? {
              at: {
                client,
                target: this.registration.storageTarget,
                catalog: isDocumentPosting(posting)
                  ? posting.binding.view.projections.operation.payload
                  : this.registration.operationCatalog,
                scope: context,
                company: parsed.legalEntityId,
              },
              stock: leavingStock(ordered),
            }
          : null;
      const giving = leaving
        ? await givingHosts(leaving.at, leaving.stock)
        : [];
      let hosts: ReadonlySet<string> = new Set();
      if (!isDocumentPosting(posting) && giving.length + waiting.length)
        hosts = await lockWaitingHosts(
          client,
          this.registration.storageTarget,
          parsed.legalEntityId,
          [...giving, ...waiting],
        );
      if (isDocumentPosting(posting) && this.#binding.holds)
        hosts = await lockLineStockHost(
          client,
          this.registration.storageTarget,
          posting.binding.view.projections.operation.payload,
          posting.request.operationId,
          posting.request.company,
          posting.request.image.original?.record ?? posting.request.recordId,
          posting.binding.block.effect === 'return' ? waiting : [],
        );
      // PART-FOR-JOB-1: and the records a receipt brings something in for, or
      // whose goods go back to the supplier or come in from there again. The
      // lines of all three are the receipt's own.
      const incoming =
        isDocumentPosting(posting) &&
        ['receive', 'sendBack', 'takeBack'].includes(
          posting.binding.block.effect,
        ) &&
        this.#binding.holds
          ? posting
          : null;
      const awaiting = incoming
        ? await lockArrivalHosts(
            client,
            this.registration.storageTarget,
            incoming.binding.view.projections.operation.payload,
            incoming.request.operationId,
            incoming.request.company,
            incoming.request.image.lines.map((line) => line.id),
            [...waiting, ...giving],
          )
        : null;
      if (isDocumentPosting(posting))
        await lockFinishedRecord(
          client,
          posting.binding,
          context,
          posting.request.company,
          posting.request.image.lines,
        );
      const { trackingModes, followed } = await assertPostingMasters(
        client,
        this.registration.storageTarget,
        this.#binding,
        context,
        parsed.legalEntityId,
        ordered,
        posting.postingRole === 'return' ||
          posting.postingRole === 'sendBack' ||
          posting.postingRole === 'takeBack' ||
          (isUnitTransfer(posting) && posting.unit.subject.phase === 'back'),
        isMerge(posting) && posting.merge.carry
          ? new Map([[posting.merge.duplicateId, '']])
          : leads,
        isDocumentPosting(posting) && posting.postingRole === 'return',
        isDocumentPosting(posting) &&
          ['issue', 'return'].includes(posting.binding.block.effect),
      );
      if (
        isDocumentPosting(posting) &&
        posting.binding.block.costing !== 'quantityOnly'
      ) {
        const locked = await readStockCosts(
          client,
          this.registration.storageTarget,
          context,
          posting.binding,
          parsed.legalEntityId,
          costMovements(ordered),
          posting.request.releaseId,
          posting.request.image.lines,
          posting.request.image.part?.positions,
          posting.request.image.original?.transaction,
          posting.request.recordId,
        );
        if (locked.digest !== posting.request.image.costDigest) return stale();
        costPlan = canonicalize(locked.costs);
      }
      if (isMerge(posting)) {
        const locked = await posting.merge.costs(
          client,
          costMovements(ordered),
        );
        if (locked.digest !== posting.merge.costDigest) return stale();
        costPlan = canonicalize(locked.costs);
      }
      // CUSTOM-RESERVATION-SOURCE-1: a slip of a record that holds stock
      // relieves the record's own holds of the lines it posts, by no more
      // than it posts, in this transaction; read here, under the stock locks.
      // APPROVAL-COMPOSES-1 (ruling b): a put-back of a record that still
      // holds holds what comes back again, in this transaction.
      const holdRelief =
        isDocumentPosting(posting) &&
        posting.binding.block.effect === 'issue' &&
        this.#binding.holds
          ? await planLineStockHoldRelief(
              client,
              this.registration.storageTarget,
              posting.binding.view.projections.operation.payload,
              posting.request.operationId,
              context,
              posting.request.company,
              posting.request.recordId,
              posting.request.image.lines.map((line) => ({
                slipLineId: line.id,
                itemId: line.itemId,
                locationId: line.locationId,
                quantity: line.quantity,
              })),
            )
          : isDocumentPosting(posting) &&
              posting.binding.block.effect === 'return' &&
              posting.request.image.original &&
              this.#binding.holds
            ? await planLineStockPutBackHold(
                client,
                this.registration.storageTarget,
                posting.binding.view.projections.operation.payload,
                posting.request.operationId,
                context,
                posting.request.company,
                posting.request.image.original.record,
                // RETURN-PART-2: what is set aside is never held for a record.
                posting.request.image.lines
                  .filter((line) => !line.returnPlace)
                  .map((line) => ({
                    slipLineId: line.id,
                    itemId: line.itemId,
                    locationId: line.locationId,
                    unitId: line.unitId,
                    quantity: line.quantity,
                  })),
              )
            : null;
      // PART-FOR-JOB-1: what a receipt brings in, or takes in again, for the
      // lines of records its order was made for is held for them, in this
      // transaction; what goes back to the supplier takes its hold with it.
      const namedReliefs = incoming
        ? await (
            incoming.binding.block.effect === 'sendBack'
              ? planLineStockSentBack
              : planLineStockArrivals
          )(
            client,
            this.registration.storageTarget,
            incoming.binding.view.projections.operation.payload,
            incoming.request.operationId,
            context,
            incoming.request.company,
            awaiting!,
            incoming.request.image.lines.map((line) => ({
              receiptLineId: line.id,
              itemId: line.itemId,
              locationId: line.locationId,
              unitId: line.unitId,
              quantity: line.quantity,
            })),
          )
        : holdRelief
          ? [holdRelief]
          : [];
      const holdReliefs = leaving
        ? (
            await planGivingWay(
              leaving.at,
              leaving.stock,
              namedReliefs,
              posting.postingRole === 'sendBack'
                ? 'Gave way: the goods went back to the supplier'
                : 'Gave way: a count did not find the goods',
              awaiting ?? new Set(giving.map(({ recordId }) => recordId)),
            )
          ).reliefs
        : namedReliefs;
      // What a record whose declined approval waits gets of it: not held, and
      // given to nobody else, for the approved move holds it.
      const staysFree: FreedStock[] = [];
      const applyReliefs = async () => {
        const kept: LineStockHoldReliefWrite[] = [];
        for (const relief of holdReliefs) {
          const prior = await priorHoldRows(
            client,
            this.#binding,
            context,
            relief,
          );
          const written = await applyLineStockHoldRelief(
            client,
            relief,
            staysFree,
          );
          kept.push(...written);
          await verifyLineStockHoldRelief(
            client,
            this.#binding,
            context,
            relief,
            prior,
            written,
            coverage,
          );
        }
        return kept;
      };
      // WAITING-STOCK-1: the rest, for the lines that wait longest.
      const serve = async (
        kept: readonly LineStockHoldReliefWrite[],
        locked: ReadonlySet<string>,
        arrivalId: string,
      ) => {
        for (const { relief, written } of freeing
          ? await holdForWaiting(
              freeing.at,
              [
                ...leftForWaiting(freeing.stock, kept),
                ...staysFree.map((stock) => ({
                  ...stock,
                  quantity: -stock.quantity,
                })),
              ],
              locked,
              arrivalId,
            )
          : [])
          await verifyLineStockHoldRelief(
            client,
            this.#binding,
            context,
            relief,
            await priorHoldRows(client, this.#binding, context, relief),
            written,
            coverage,
          );
      };
      // RETURN-PART-2: what a return's "No" closes is decided at its confirm,
      // under the lock of the record it belongs to.
      const closing =
        isDocumentPosting(posting) && posting.binding.part
          ? await planReturnClosing(
              client,
              this.registration.storageTarget,
              posting.binding.view.projections.operation.payload,
              posting.request.operationId,
              posting.request.company,
              posting.request.recordId,
            )
          : null;
      const judged = [
        ...ordered,
        ...(joined?.beside ?? []).map((movement) => ({
          ...movement,
          recordedAt,
        })),
      ];
      // LOT-TRACE-1: nothing that is held leaves, by whatever posting. Every
      // family is asked, also one that comes later: there is no list of them.
      // A booked unit that comes back is no way out: the customer has it.
      const holds =
        isUnitTransfer(posting) && posting.unit.subject.phase === 'back'
          ? null
          : await refuseHeldStock(
              client,
              this.registration.storageTarget,
              parsed.legalEntityId,
              ordered,
              {
                // The undo of a finish is written as a return to the supplier
                // is; its goods come from nobody and go back to nobody.
                toSupplier:
                  sendsBack ||
                  (isDocumentPosting(posting) &&
                    posting.postingRole === 'sendBack' &&
                    posting.binding.gathered === undefined),
                stays: isMerge(posting)
                  ? 'same'
                  : posting.postingRole === 'transfer' &&
                      !isUnitTransfer(posting)
                    ? 'moved'
                    : null,
              },
            );
      const negativeStockFlag = await enforceNegativeStock(
        client,
        this.#binding,
        context,
        parsed.legalEntityId,
        configuration,
        judged,
        posting.postingRole === 'shipment'
          ? {
              binding: this.#binding.fulfillment!,
              command: posting.command,
            }
          : null,
        lineStockHoldReliefAt(holdReliefs),
        holds,
      );
      // LOT-SERIAL-1: a unit-tracked number is on hand at most once in the
      // company, under the item row locks `assertPostingMasters` now holds.
      await enforceTrackedUnits(
        client,
        this.#binding,
        context,
        parsed.legalEntityId,
        judged,
        trackingModes,
        followed,
      );
      // SHOP-STOCK-1: a lot past its date leaves only on this person's yes.
      if (
        posting.postingRole === 'shipment' ||
        (isDocumentPosting(posting) && posting.binding.block.effect === 'issue')
      )
        await takeExpiredLots(
          client,
          parsed.legalEntityId,
          { type: parsed.sourceType, id: parsed.sourceId },
          // The day it leaves, not the day its document states.
          recordedPeriod,
          ordered.filter(({ itemId }) => trackingModes.get(itemId) === 'batch'),
        );
      enforceReasonAndApproval(configuration, actorEnvelope.actor, posting);
      // MOVE-IN-1: nobody types the day of opening stock; it is the company's.
      if (!legacyApproval?.openingAt) {
        await sayLateStock(
          client,
          this.#binding,
          context,
          parsed.legalEntityId,
          configuration,
          businessPeriod,
          recordedPeriod,
          isDocumentPosting(posting) &&
            ['issue', 'return'].includes(posting.binding.block.effect),
        );
        enforceBackdate(configuration, businessPeriod, recordedPeriod);
      }
      await enforcePeriodLock(
        client,
        this.#binding,
        context,
        parsed.legalEntityId,
        parsed.effectiveAt,
      );

      // The function scan checks cutover before setting write provenance.
      if (isReviewedDocument(posting)) {
        await client.query(
          `SELECT set_config('north_star.creation_action', $3, true)
             FROM north_star_internal.stock_check_document($1,$2)`,
          [parsed.legalEntityId, reviewedGrant(posting), action],
        );
      } else if (moving) {
        if (moving.ownEquipment) {
          const { entityId, recordId, stands } = moving.ownEquipment;
          const { rowCount } = await client.query(
            `SELECT set_config('north_star.creation_action', $1, true)
              WHERE north_star_internal.own_equipment_stands($2,$3)=$4`,
            [action, entityId, recordId, stands],
          );
          if (rowCount !== 1 || !legacyApproval)
            throw new Error('ownEquipment.changed');
        } else
          await client.query(
            `SELECT set_config('north_star.creation_action', $5, true)
               FROM north_star_internal.stock_check_company_move($1,$2,$3,$4)`,
            [
              parsed.legalEntityId,
              moving.moveId,
              parsed.transactionId,
              legacyApproval?.grantId ?? null,
              action,
            ],
          );
        if (moving.checkOnly) {
          // What is booked is judged by the movements themselves.
          await insertMovements(
            client,
            this.#binding,
            context,
            actorEnvelope,
            posting,
            ordered,
          );
          await client.query(
            'SELECT north_star_internal.stock_company_move_booked($1,$2)',
            [parsed.legalEntityId, parsed.transactionId],
          );
          throw new CompanyMoveChecked();
        }
      } else {
        await client.query(
          `SELECT set_config('north_star.creation_action', $4, true)
             FROM north_star_internal.stock_check_fresh($1,$2,$3)`,
          [
            parsed.legalEntityId,
            legacyApproval?.openingAt
              ? 'opening'
              : legacyApproval
                ? stockEffect
                : posting.postingRole,
            legacyApproval?.grantId ?? null,
            action,
          ],
        );
      }
      if (legacyApproval && !isReviewedDocument(posting)) {
        const human =
          actorEnvelope.actor.approvingHumanId ??
          (actorEnvelope.actor.executionPrincipal.kind === 'HUMAN'
            ? context.principalId
            : null);
        if (!human) return approvalRequired();
        const sourceLines = new Map(
          posting.command.lines.map((line) => [
            line.transactionLineId,
            'stockCountLineId' in line
              ? line.stockCountLineId
              : 'receiptLineId' in line
                ? line.receiptLineId
                : 'shipmentLineId' in line
                  ? line.shipmentLineId
                  : line.transactionLineId,
          ]),
        );
        // INV-BOOKS-RECEIVE: the receipt's actual cost is part of what was confirmed.
        const receiptCosts = new Map(
          posting.command.lines.flatMap((line) =>
            'costStatus' in line
              ? [
                  [
                    line.transactionLineId,
                    {
                      costStatus: line.costStatus,
                      unitCost: line.unitCost,
                      currency: line.currency,
                    },
                  ] as const,
                ]
              : [],
          ),
        );
        // The stored line's cost columns: SQL re-reads the line's cost against this image (finding 1).
        const pricedReceipt = this.#binding.receipt;
        const costLine = pricedReceipt?.line;
        const costColumns =
          receiptCosts.size > 0 && pricedReceipt && costLine
            ? {
                status: receiptColumn(
                  costLine,
                  'goods_receipt_line_cost_status',
                ),
                known: receiptOption(
                  costLine,
                  'goods_receipt_line_cost_status',
                  'known',
                ),
                unitCost: receiptLineColumn(pricedReceipt, 'unit_cost'),
                currency: receiptColumn(
                  costLine,
                  'goods_receipt_line_currency',
                ),
              }
            : undefined;
        const review = {
          ...(costColumns ? { costColumns } : {}),
          // COUNT-BOOKS-1: the costs stated for what was found, and the figures read.
          ...(legacyApproval.difference?.foundCosts && {
            foundCosts: legacyApproval.difference.foundCosts,
          }),
          ...('countedAt' in parsed && { countedAt: parsed.countedAt }),
          ...(legacyApproval.openingAt && { opening: true }),
          ...(moving &&
            (moving.ownEquipment
              ? { ownEquipment: moving.moveId }
              : { companyMove: moving.moveId })),
          ...(legacyApproval.confirmationId && {
            confirmation: legacyApproval.confirmationId,
          }),
          ...(legacyApproval.difference?.digest && {
            differenceDigest: legacyApproval.difference.digest,
          }),
          transaction: parsed.transactionId,
          sourceId: parsed.sourceId,
          sourceType: parsed.sourceType,
          record:
            family.origin === 'authored'
              ? parsed.transactionId
              : parsed.sourceId,
          revision: parsed.sourceRevision,
          effect: stockEffect,
          ...(sendsBack ? { sendBack: true } : {}),
          effectiveAt: parsed.effectiveAt,
          entity: legacyApproval.binding.familyId,
          lineEntity:
            family.sourceLineEntityId ?? this.#binding.transactionLine.entityId,
          policyVersion: parsed.authorization.policyVersion,
          roleOption: movementPostingRole(this.#binding, posting.postingRole),
          transactionColumn: this.#binding.movementRelationToTransactionColumn,
          lineColumn: this.#binding.movementRelationToLineColumn,
          reversalColumn: this.#binding.movementReversalOfMovementColumn,
          lines: Object.fromEntries(
            ordered.map((m) => [
              m.sourceLine,
              {
                transactionLine: m.transactionLineId,
                record: sourceLines.get(m.transactionLineId),
                item: m.itemId,
                unit: m.unitId,
                location: m.locationId,
                quantity: m.quantityDelta,
                reversal: m.reversalOfMovementId,
                ...receiptCosts.get(m.transactionLineId),
              },
            ]),
          ),
        };
        await legacyApproval.issuer.query(
          'SELECT platform.stock_attest_legacy($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb)',
          [
            legacyApproval.grantId,
            context.tenantId,
            context.environmentId,
            parsed.legalEntityId,
            context.principalId,
            human,
            this.registration.releaseId,
            legacyApproval.fence,
            legacyApproval.operationId,
            parsed.channel,
            JSON.stringify(review),
          ],
        );
      }

      // PUR-2a, round 8. The pre-write snapshot of the posted-stock
      // projection. Every movement insert below fires a trigger that mutates
      // it inside this transaction, and proving the trigger did what it must
      // needs the bytes and the revision it carried first.
      const postedStockProjection = this.#binding.postedStockProjection;
      const priorBalances = postedStockProjection
        ? await capturePostedStockBalances(
            client,
            this.#binding,
            postedStockProjection,
            context,
            parsed.legalEntityId,
            ordered,
          )
        : null;
      if (!isReviewedDocument(posting))
        await client.query('SAVEPOINT inventory_posting_write');
      let transactionRevision = -1;
      let stockCountRevision: number | null = null;
      try {
        // The companion must exist before the movements that reference it.
        if (
          companionOrigin &&
          (isStockCountPosting(posting) ||
            isReviewedDocument(posting) ||
            isReceiptPosting(posting) ||
            posting.postingRole === 'shipment')
        ) {
          transactionRevision = await writeCompanionTransaction(
            client,
            this.#binding,
            context,
            actorEnvelope,
            family,
            posting,
            recordedAt,
          );
        }
        await insertMovements(
          client,
          this.#binding,
          context,
          actorEnvelope,
          posting,
          ordered,
        );
        if (isReceiptPosting(posting)) {
          const b = this.#binding.receipt!;
          const posted = receiptOption(
            b.receipt,
            'goods_receipt_state',
            'posted',
          );
          requireAllowedChange(this.#binding.absent(b.receipt), [
            [
              quoteReceiptIdentifier(
                receiptColumn(b.receipt, 'goods_receipt_state'),
              ),
              posted,
            ],
          ]);
          const updated = await client.query(
            `UPDATE ${receiptTable(b.receipt)} SET ${quoteReceiptIdentifier(receiptColumn(b.receipt, 'goods_receipt_state'))}=$5,revision=revision+1 WHERE tenant_id=$1 AND environment_id=$2 AND ${quoteReceiptIdentifier(b.receipt.legalEntity!.column)}=$3 AND record_id=$4 AND revision=$6`,
            [
              context.tenantId,
              context.environmentId,
              parsed.legalEntityId,
              parsed.sourceId,
              posted,
              parsed.sourceRevision,
            ],
          );
          if (updated.rowCount !== 1)
            throw postingError(
              'INVENTORY_TRANSACTION_STATE_CONFLICT',
              'Receipt changed during posting',
            );
          await client.query(
            'SET LOCAL ROLE north_star_receipt_projection_writer',
          );
          await writeReceivedProjection(client, b, context, posting.command);
          await client.query('SET LOCAL ROLE north_star_module_runtime');
          await verifyGoodsReceiptPosting(
            client,
            this.#binding,
            context,
            posting,
            receiptEvidence!,
            actorEnvelope.actor.executionPrincipal.principalId,
            recordedAt,
            coverage,
          );
          stockCountRevision = parsed.sourceRevision + 1;
        }
        if (posting.postingRole === 'shipment') {
          stockCountRevision = await writeShipmentConsequences(
            client,
            this.#binding,
            context,
            posting,
            shipmentEvidence!,
            actorEnvelope.actor.executionPrincipal.principalId,
            recordedAt,
            coverage,
          );
        }
        if (!companionOrigin) {
          transactionRevision = await transitionTransactionToPosted(
            client,
            this.#binding,
            context,
            posting,
            lineSetDigest,
          );
          await assertAuthoredTransactionPersisted(
            client,
            this.#binding,
            context,
            parsed,
            transactionRevision,
            authoredHeaderPriorRow!,
            coverage,
          );
        }
        if (isStockCountPosting(posting)) {
          stockCountRevision = await transitionStockCountToPosted(
            client,
            this.#binding,
            context,
            actorEnvelope,
            posting,
            countEvidence!.digest,
            recordedAt,
          );
          if (companionOrigin) {
            const sourceLineRevisions = await writeCompanionLineIdentities(
              client,
              this.#binding,
              context,
              posting,
            );
            await assertCompanionIdentitiesPersisted(
              client,
              this.#binding,
              context,
              family,
              posting,
              actorEnvelope.actor.executionPrincipal.principalId,
              recordedAt,
              sourceLineRevisions,
              countEvidence!,
              coverage,
            );
          }
        }
        if (!isReviewedDocument(posting))
          await client.query('RELEASE SAVEPOINT inventory_posting_write');
      } catch (error) {
        if (isReviewedDocument(posting)) throw error;
        if (postgresCode(error) !== '23505') throw error;
        await client.query('ROLLBACK TO SAVEPOINT inventory_posting_write');
        const racedReplay = await findNaturalReplay(
          client,
          this.#binding,
          context,
          posting,
          ordered,
        );
        if (!racedReplay) {
          throw postingError(
            'INVENTORY_POSTING_IDEMPOTENCY_CONFLICT',
            'a natural effect identity was claimed by a different posting',
          );
        }
        await resetModuleRole(client);
        const replay = await persistAdditionalReceipt(
          client,
          context,
          this.registration,
          parsed.idempotencyKey,
          posting,
          inputDigest,
          racedReplay,
        );
        await commit();
        return replay;
      }

      if (isDocumentPosting(posting)) {
        const r = posting.request;
        const relation = await transitionDocumentStock(
          client,
          context,
          posting.binding,
          r.company,
          r.recordId,
          r.expectedRevision,
          documentImage!.prior,
        );
        coverage.observed(transitionDocumentStock, relation);
        stockCountRevision = r.expectedRevision + 1;
        // Before the hold, which holds only what the record still needs.
        for (const written of closing
          ? await closeReturnedLines(client, closing)
          : [])
          coverage.observed(closeReturnedLines, written);
        await serve(await applyReliefs(), awaiting ?? hosts, r.recordId);
        await verifyDocumentCompanions(
          client,
          this.#binding,
          context,
          posting,
          recordedAt,
          coverage,
        );
      }
      if (isStockCountPosting(posting))
        await serve(await applyReliefs(), hosts, parsed.sourceId);
      if (isUnitTransfer(posting)) {
        // The unit's own row is not written: its transition is the booking
        // event, outside the module schema, which the deferred pairing check
        // (booking_stock_paired, 0221) requires at commit.
        stockCountRevision = parsed.sourceRevision;
        await verifyDocumentCompanions(
          client,
          this.#binding,
          context,
          posting,
          recordedAt,
          coverage,
        );
      }
      if (isMerge(posting)) {
        // The duplicate's row is written by its archive, below, in this same
        // transaction; the posting itself changes no field of it.
        stockCountRevision = parsed.sourceRevision;
        await verifyDocumentCompanions(
          client,
          this.#binding,
          context,
          posting,
          recordedAt,
          coverage,
        );
      }
      const persistedMovements = await readBackMovements(
        client,
        this.#binding,
        context,
        parsed.legalEntityId,
        ordered,
        posting,
        actorEnvelope.actor.executionPrincipal.principalId,
        coverage,
      );
      // What this posting ACTUALLY wrote, counted by PostgreSQL rather than
      // derived. This is the backstop for the one expansion the compiled target
      // does not declare -- the projection edge -- and it runs before any trust
      // document or receipt, so an undeclared writer refuses instead of
      // committing.
      await assertObservedWriteSetIsDerived(
        client,
        this.#binding,
        writeBaseline,
      );
      // The natural effect this posting RESERVED, observed before any trust
      // document or receipt is written. The reservation is what makes the
      // raced-replay refusal reachable at all, and nothing else in the kernel
      // reads it.
      await assertMovementEffectReservations(
        client,
        this.#binding,
        context,
        parsed.legalEntityId,
        ordered,
        coverage,
      );
      // The trigger-written half of this posting's effect, observed before any
      // evidence or receipt is persisted. A balance that does not equal the
      // ledger refuses the posting rather than committing and waiting for
      // reconciliation to find it.
      if (postedStockProjection && priorBalances) {
        await assertPostedStockBalancesReconcile(
          client,
          this.#binding,
          postedStockProjection,
          context,
          parsed.legalEntityId,
          ordered,
          priorBalances,
          coverage,
        );
      }
      const stockCountEvidence = isStockCountPosting(posting)
        ? await readBackStockCountEvidence(
            client,
            this.#binding,
            context,
            posting,
            persistedMovements,
            coverage,
          )
        : null;
      // posting-kernel-admission. Every verifier has now run that is going to
      // run. What they OBSERVED is compared exactly with what this transaction
      // WROTE, before any trust document or receipt exists: a written relation
      // no executed verifier read refuses, and so does a verifier claiming a
      // relation this posting never wrote.
      await assertExecutedVerifiersCoverWriteSet(
        client,
        this.#binding,
        writeBaseline,
        coverage,
      );
      await resetModuleRole(client);
      const ids = {
        ...mintEvidenceIds(this.mintUuid),
        ...(joined?.as && { correlationId: joined.as.correlationId }),
      };
      const resultWithoutTrust = {
        capabilityId: this.registration.capabilityId,
        capabilityVersion: this.registration.capabilityVersion,
        movements: persistedMovements,
        negativeStockFlag,
        recordedAt,
        replayed: false,
        stockCountEvidence,
        transactionId: parsed.transactionId,
      } as const;
      if (isDocumentPosting(posting)) {
        await client.query(
          'SELECT platform.inventory_finish_document($1,$2,$3,$4::jsonb)',
          [
            posting.request.grantId,
            ids.invocationId,
            parsed.transactionId,
            JSON.stringify(
              documentFacts(posting, persistedMovements).map((f, i) =>
                costPlan && i === 0 ? { ...f, cost_plan: costPlan } : f,
              ),
            ),
          ],
        );
        await verifyDocumentFacts(client, posting, {
          movements: persistedMovements,
          transactionId: parsed.transactionId,
          trust: ids,
        });
      }
      if (isUnitTransfer(posting)) {
        await client.query(
          'SELECT platform.inventory_finish_document($1,$2,$3,$4::jsonb)',
          [
            posting.unit.grantId,
            ids.invocationId,
            parsed.transactionId,
            JSON.stringify(unitFacts(posting, persistedMovements)),
          ],
        );
        await verifyUnitFacts(client, posting, {
          movements: persistedMovements,
          transactionId: parsed.transactionId,
          trust: ids,
        });
      }
      if (isMerge(posting)) {
        await client.query(
          'SELECT platform.inventory_finish_document($1,$2,$3,$4::jsonb)',
          [
            posting.merge.grantId,
            ids.invocationId,
            parsed.transactionId,
            JSON.stringify(
              mergeFacts(posting, persistedMovements).map((f, i) =>
                i === 0 ? { ...f, cost_plan: costPlan } : f,
              ),
            ),
          ],
        );
        await verifyMergeFacts(client, posting, {
          movements: persistedMovements,
          transactionId: parsed.transactionId,
          trust: ids,
        });
      }
      if (legacyApproval) {
        // The route is checked against the capability that was confirmed: a
        // return has its own, though the receiving family posts it.
        if (sendsBack)
          await client.query(
            "SELECT set_config('north_star.creation_action',$1,true)",
            [SUPPLIER_RETURN_CAPABILITY_ID],
          );
        await client.query(
          moving?.ownEquipment
            ? "SELECT platform.own_equipment_apply('finish',NULL,NULL,NULL,NULL,NULL,NULL,$3,NULL,NULL,NULL,$1,$2)"
            : moving
              ? 'SELECT platform.stock_finish_company_move($1,$2,$3)'
              : legacyApproval.difference
                ? 'SELECT platform.stock_finish_difference($1,$2,$3)'
                : 'SELECT platform.stock_finish_legacy($1,$2,$3)',
          [legacyApproval.grantId, ids.invocationId, parsed.transactionId],
        );
        if (sendsBack)
          await client.query(
            "SELECT set_config('north_star.creation_action',$1,true)",
            [action],
          );
      }
      const trust = await persistAcceptedEvidence(
        client,
        joined?.as ? { ...context, requestId: joined.as.requestId } : context,
        actorEnvelope.actor,
        posting,
        this.registration,
        configuration,
        resultWithoutTrust,
        ids,
        stockCountRevision ?? transactionRevision,
        action,
      );
      const result = Object.freeze({ ...resultWithoutTrust, trust });
      await insertReceipt(
        client,
        context,
        this.registration,
        parsed.idempotencyKey,
        inputDigest,
        result,
        action,
      );
      if (isMerge(posting)) await posting.merge.archive?.(client);
      if (leads.size && isDocumentPosting(posting))
        await this.#carryOn(client, context, actorEnvelope, admission, {
          posting,
          ordered,
          leads,
        });
      if (isDocumentPosting(posting)) await posting.request.within?.(client);
      if (isUnitTransfer(posting)) await posting.unit.within?.(client);
      // CLOSE-LIST-1: the lists this press, and a booking made with it, wait for.
      await settlePress(this.pool, context, client, {
        operationId:
          action === this.registration.capabilityId ? undefined : action,
        recordId: isDocumentPosting(posting)
          ? posting.request.recordId
          : isUnitTransfer(posting)
            ? posting.unit.subject.unitId
            : undefined,
        invocationId: trust.invocationId,
      });
      if (isUnitTransfer(posting) && booking && !joined?.booking)
        await settlePress(this.pool, context, client, {
          operationId: posting.unit.booking.operationId,
          recordId: String(posting.unit.booking.command.recordId),
          invocationId: booking.invocationId,
        });
      await commit();
      return booking ? { ...result, booking } : result;
    } catch (error) {
      // The return's own transaction answers, and rolls both back.
      if (joined && isMerge(posting)) throw error;
      if (error instanceof CompanyMoveChecked) throw error;
      if (committing && transactionOpen) noteLostCommit(error);
      if (transactionOpen) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackError) {
          throw new AggregateError(
            [translateInventoryPostingError(error), rollbackError],
            'inventory posting and rollback both failed',
          );
        }
      }
      // GOING-OUT-1: and so is what else had to be so in this transaction.
      if (error instanceof ExchangeMoveRefused || saysItWaits(error))
        throw error;
      // The archive's own refusal is said as it is.
      if (isMerge(posting) && error instanceof ModuleRuntimeInterpreterError)
        throw error;
      if (isUnitTransfer(posting)) {
        if (
          error instanceof CustodyBookingRefused ||
          error instanceof CustodyImageChanged
        )
          throw error;
        const refusal = unitBookingRefusal(error);
        if (refusal) throw refusal;
      }
      if (isReviewedDocument(posting)) {
        if (
          error instanceof Error &&
          'constraint' in error &&
          error.constraint === 'inventory_full_return_source'
        )
          return stale();
        // RETURN-PART-1: more came back than this review saw.
        if (
          error instanceof Error &&
          error.message === 'inventory.returnExceedsIssue'
        )
          return stale();
        if (
          error instanceof Error &&
          error.message === 'inventory.documentApprovalRequired'
        )
          return approvalRequired();
        if (
          error instanceof InventoryPostingError &&
          [
            'INVENTORY_ITEM_INACTIVE',
            'INVENTORY_LOCATION_INACTIVE',
            'INVENTORY_LEGAL_ENTITY_INACTIVE',
          ].includes(error.code)
        )
          return unavailable();
      }
      const refusal = translateInventoryPostingError(error);
      // SUPPLIER-RETURN-1: the general sentence would not say what to do.
      throw sendsBack &&
        !legacyApproval &&
        refusal instanceof InventoryPostingError &&
        refusal.code.startsWith('INVENTORY_STOCK_ACCOUNTING_')
        ? postingError(
            refusal.code,
            'This company keeps its stock in the books. Goods cannot be sent back to a supplier here yet; nothing was changed.',
          )
        : refusal;
    } finally {
      if (!joined) {
        try {
          await client.query('RESET ROLE');
          await client.query('RESET ALL');
        } finally {
          client.release();
        }
      }
    }
  }

  /** The part each returned item was merged into, along chains. Read before
   * any lock, and judged again once the item rows are locked. */
  async #whereReturnsLead(
    client: PoolClient,
    movements: readonly PlannedMovement[],
  ): Promise<ReadonlyMap<string, string>> {
    const items = movements
      .filter((m) => m.reversalOfMovementId !== null && m.quantityScaled > 0n)
      .map((m) => m.itemId);
    if (!items.length) return new Map();
    return mergedInto(
      client,
      this.registration.storageTarget,
      this.#binding.item.entityId,
      [...new Set(items)],
      async (read) => {
        await assumeModuleRole(client);
        const result = await read();
        await resetModuleRole(client);
        return result;
      },
    );
  }

  /**
   * MERGE-RECORDS-1: the return above landed on the old part exactly as it
   * always does. Here, in the same transaction, a merge's own pair takes those
   * goods and exactly what they cost on to the part that stayed. The kernel
   * and the database judge it as any merge; the old part is at zero again.
   */
  async #carryOn(
    client: PoolClient,
    context: TrustedRequestContext,
    actorEnvelope: TrustedActorEnvelope,
    admission: PostingAdmission,
    back: {
      readonly leads: ReadonlyMap<string, string>;
      readonly posting: DeclaredStockPosting;
      readonly ordered: readonly PlannedMovement[];
    },
  ): Promise<void> {
    const { command, request: returned } = back.posting;
    if (!this.issuer) return approvalRequired();
    const kernel = new PostgresInventoryPostingService(
      this.pool,
      { ...this.registration, capabilityId: INVENTORY_POSTING_CAPABILITY_ID },
      this.recordedAtAuthority,
      this.mintUuid,
    );
    // Again under the item's own lock: a part restored since keeps its goods.
    const leads = await this.#whereReturnsLead(client, back.ordered);
    for (const [duplicateId, keepId] of leads) {
      if (back.leads.get(duplicateId) !== keepId) return stale();
      await assumeModuleRole(client);
      const plan = await planCarry(client, context, {
        storage: this.registration.storageTarget,
        releaseId: this.registration.releaseId,
        entityId: this.#binding.item.entityId,
        company: command.legalEntityId,
        transactionId: command.transactionId,
        operationId: back.posting.request.operationId,
        duplicateId,
        keepId,
        movements: back.ordered,
      });
      await resetModuleRole(client);
      const grantId = this.mintUuid();
      await this.issuer.query(
        'SELECT platform.inventory_attest_document($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb)',
        [
          grantId,
          context.tenantId,
          context.environmentId,
          context.principalId,
          returned.humanId,
          this.registration.releaseId,
          admission.fence,
          INVENTORY_POSTING_CAPABILITY_ID,
          command.legalEntityId,
          this.#binding.item.entityId,
          duplicateId,
          plan.revision,
          plan.digest,
          command.channel,
          JSON.stringify(plan.reviewed),
        ],
      );
      const request: MergeStockRequest = {
        pointerId: admission.pointerId,
        fence: admission.fence,
        entityId: this.#binding.item.entityId,
        duplicateId,
        revision: plan.revision,
        company: command.legalEntityId,
        transactionId: plan.transactionId,
        lines: plan.lines,
        narrative: 'Came back under a part that was merged into this one',
        digest: plan.digest,
        costDigest: plan.costDigest,
        // Its own action beside the return's, as a transaction seals each
        // action's records once: the kernel's own name, which no role holds.
        operationId: INVENTORY_POSTING_CAPABILITY_ID,
        grantId,
        humanId: returned.humanId,
        releaseId: this.registration.releaseId,
        channel: command.channel,
        idempotencyKey: plan.requestKey,
        authorization: command.authorization,
        reads: plan.reads,
        costs: plan.costs,
        carry: {
          transactionId: command.transactionId,
          effectiveAt: back.ordered[0]!.effectiveAt,
          recordedAt: new Date(
            Date.parse(back.ordered[0]!.recordedAt) + 1,
          ).toISOString(),
        },
      };
      await kernel.#post(
        context,
        actorEnvelope,
        admission,
        kernel.#mergePosting(request),
        undefined,
        { client },
      );
    }
  }
}
/** The later of two canonical instants. */
const latest = (instant: string, other: string | undefined) =>
  other !== undefined && other > instant ? other : instant;

/** The person's own live grants on every record type the posting reads. */
/** The tick of a role that stands in for one read of a stock action. */
function withTick(
  read: {
    readonly permissionId: string | null;
    readonly resourceId: string | null;
    readonly costSource?: true;
  },
  effect: string | null,
) {
  const { permissionId, resourceId } = read;
  const shared = resourceId && sharedRecordPermissionId(resourceId);
  const unseen =
    (effect === 'issue' || effect === 'return') && readsStockCost(read);
  return {
    permissionId,
    resourceId,
    ...(permissionId !== null &&
      effect !== null &&
      (shared
        ? { tickId: shared, tickOn: resourceId }
        : unseen
          ? {
              tickId: STOCK_COST_UNSEEN_PERMISSION_ID,
              tickOn: STOCK_COST_UNSEEN_RESOURCE_ID,
            }
          : {})),
  };
}

export async function requireDocumentReads(
  client: PoolClient,
  context: TrustedRequestContext,
  company: string,
  reads: readonly {
    readonly permissionId: string | null;
    readonly resourceId: string | null;
    readonly costSource?: true;
  }[],
  /** The stock effect; null: no tick stands in for a read. */
  effect: string | null,
) {
  // ROLE-CHOICES-1: 0301's `stock_read_held` asks the same of the database.
  // STANDING-YES-1: a program holds nothing itself; the database says what the
  // owner who answers for it signed and holds.
  const missing = leasedAsk(context)
    ? await client.query<{ resource: string | null }>(
        `SELECT need."resourceId" AS resource FROM jsonb_to_recordset($2::jsonb) AS need("permissionId" text,"resourceId" text)
      WHERE NOT platform.standing_ask_may($1,need."permissionId",need."resourceId")`,
        [company, JSON.stringify(reads)],
      )
    : await client.query<{ resource: string | null }>(
        `SELECT need."resourceId" AS resource FROM jsonb_to_recordset($5::jsonb) AS need("permissionId" text,"resourceId" text,"tickId" text,"tickOn" text)
           WHERE NOT EXISTS (SELECT FROM platform.current_policy_memberships member
             JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
             JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
             WHERE (member.tenant_id,member.environment_id,member.principal_id)=($1,$2,$3)
               AND (member.legal_entity_id IS NULL OR member.legal_entity_id=$4)
               AND member.revoked_at IS NULL AND role.revoked_at IS NULL AND g.revoked_at IS NULL
               AND ((g.permission_id,g.resource_id)=(need."permissionId",need."resourceId")
                 OR (g.permission_id,g.resource_id)=(need."tickId",need."tickOn")))`,
        [
          context.tenantId,
          context.environmentId,
          context.principalId,
          company,
          JSON.stringify(reads.map((read) => withTick(read, effect))),
        ],
      );
  if (!missing.rowCount) return;
  // LOST-UNIT-2: that costs are the reason, where nothing else is missing.
  const costs = new Set(
    reads.filter(readsStockCost).map(({ resourceId }) => resourceId),
  );
  if (missing.rows.every(({ resource }) => costs.has(resource)))
    throw costsNotSeen();
  return unavailable();
}

/**
 * UNIT-STOCK-1: the booking half, on the posting's own connection. A returned
 * `{refused}` and a raised `booking.*` both throw, so the stock half and the
 * booking half roll back together. A retry of a committed press gets the
 * booking engine's own stored receipt back.
 */
async function applyUnitBooking(
  client: PoolClient,
  request: UnitTransferRequest,
): Promise<CustodyBookingResult> {
  const { rows } = await client
    .query<{ result: CustodyBookingResult & { refused?: string } }>(
      'SELECT platform.booking_apply($1,$2,$3,$4,$5,$6) AS result',
      [
        request.releaseId,
        request.fence,
        request.booking.operationId,
        request.idempotencyKey,
        request.booking.command,
        request.booking.actor,
      ],
    )
    .catch((error: unknown) => {
      throw unitBookingRefusal(error) ?? error;
    });
  const { refused, ...result } = rows[0]!.result;
  if (refused) throw new CustodyBookingRefused(refused);
  return result;
}

/**
 * The instant the booking engine just recorded, from its event in this same
 * transaction, cut to the millisecond stock keeps. `booking_stock_matches`
 * (0224) compares the two again at commit.
 */
async function bookedInstant(
  client: PoolClient,
  domainEventId: string,
): Promise<string> {
  const { rows } = await client.query<{ at: string | null }>(
    `SELECT to_char(date_trunc('milliseconds',(payload#>>'{effectiveAt,value}')::timestamptz) AT TIME ZONE 'UTC',
              'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS at
       FROM platform.trust_domain_events WHERE domain_event_id=$1`,
    [domainEventId],
  );
  return rows[0]?.at ?? unavailable();
}

/** A named booking refusal raised by the engine or its deferred pairing. */
function unitBookingRefusal(error: unknown): CustodyBookingRefused | null {
  const message = postgresErrorProperty(error, 'message');
  return postgresCode(error) === 'P0001' &&
    typeof message === 'string' &&
    /^booking\.[A-Za-z]+$/u.test(message)
    ? new CustodyBookingRefused(message)
    : null;
}

async function lockReviewedStockPolicy(
  client: PoolClient,
  context: TrustedRequestContext,
  policyVersion: string,
) {
  const epoch = await client.query<{ epoch: string }>(
    'SELECT platform.lock_current_policy_epoch($1,$2) AS epoch',
    [context.tenantId, context.environmentId],
  );
  if (currentPolicyVersionOf(epoch.rows[0]?.epoch) !== policyVersion)
    return unavailable();
}

async function acquirePostingRequestKeyLock(
  client: PoolClient,
  context: TrustedRequestContext,
  capabilityId: string,
  idempotencyKey: string,
): Promise<void> {
  const target = planInventoryPostingRequestLock(
    context,
    capabilityId,
    idempotencyKey,
  );
  // All stock locks are already held. Sharing NSST makes a hash collision
  // conservatively serialize unrelated work; it cannot bypass idempotency.
  await client.query('SELECT pg_advisory_xact_lock($1::integer, $2::integer)', [
    target.namespace,
    target.requestKey,
  ]);
}

/**
 * Derives the request-key serializer in the reserved NSST two-int namespace.
 * The versioned, NUL-delimited SHA-256 preimage keeps request keys distributed
 * independently of stock identities; PostgreSQL consumes the first signed
 * int32 because that is the width of the namespace's second key.
 */
export function planInventoryPostingRequestLock(
  context: Pick<TrustedRequestContext, 'environmentId' | 'tenantId'>,
  capabilityId: string,
  idempotencyKey: string,
): InventoryPostingRequestLockTargetV1 {
  const requestKey = createHash('sha256')
    .update(requestKeyLockDerivationVersion)
    .update('\0')
    .update(context.tenantId)
    .update('\0')
    .update(context.environmentId)
    .update('\0')
    .update(capabilityId)
    .update('\0')
    .update(idempotencyKey)
    .digest()
    .readInt32BE(0);
  return Object.freeze({
    namespace: STOCK_IDENTITY_LOCK_NAMESPACE,
    requestKey,
  });
}

function validateRegistration(
  registration: InventoryPostingRegistrationV1,
): void {
  if (
    !(
      (registration.capabilityId === INVENTORY_POSTING_CAPABILITY_ID &&
        registration.capabilityVersion ===
          INVENTORY_POSTING_CAPABILITY_VERSION) ||
      (registration.capabilityId === RECEIVING_CAPABILITY_ID &&
        registration.capabilityVersion === RECEIVING_CAPABILITY_VERSION) ||
      (registration.capabilityId === FULFILLMENT_CAPABILITY_ID &&
        registration.capabilityVersion === FULFILLMENT_CAPABILITY_VERSION)
    ) ||
    registration.dependencySetRoot !==
      (registration.documentStock || registration.custody
        ? registration.storageTarget.documentStock?.dependencySetRoot
        : INVENTORY_POSTING_DEPENDENCY_SET_ROOT) ||
    ((registration.documentStock || registration.custody) &&
      registration.dependencySetRoot !==
        (registration.storageTarget.documentStock?.operations.some(
          (o) => o.block.bindingVersion === 'documentStock/v8',
        )
          ? DOCUMENT_SEND_BACK_DEPENDENCY_ROOT
          : registration.storageTarget.documentStock?.operations.some(
                (o) => o.block.bindingVersion === 'documentStock/v7',
              )
            ? DOCUMENT_PART_RETURN_DEPENDENCY_ROOT
            : registration.storageTarget.documentStock?.operations.some(
                  (o) => o.block.bindingVersion === 'documentStock/v6',
                )
              ? DOCUMENT_TRANSFER_DEPENDENCY_ROOT
              : registration.storageTarget.documentStock?.operations.some(
                    (o) =>
                      o.block.bindingVersion === 'documentStock/v5' ||
                      o.block.bindingVersion === 'documentStock/v9',
                  )
                ? DOCUMENT_PRICED_RECEIVE_DEPENDENCY_ROOT
                : registration.storageTarget.documentStock?.operations.some(
                      (o) => o.block.bindingVersion === 'documentStock/v4',
                    )
                  ? DOCUMENT_RECEIVE_DEPENDENCY_ROOT
                  : registration.storageTarget.documentStock?.operations.some(
                        (o) => o.block.bindingVersion === 'documentStock/v3',
                      )
                    ? DOCUMENT_VALUED_DEPENDENCY_ROOT
                    : registration.storageTarget.documentStock?.operations.some(
                          (o) => o.block.bindingVersion === 'documentStock/v2',
                        )
                      ? DOCUMENT_RETURN_DEPENDENCY_ROOT
                      : DOCUMENT_STOCK_DEPENDENCY_ROOT))
  ) {
    throw postingError(
      'INVENTORY_POSTING_CAPABILITY_MISMATCH',
      'posting registration does not match the frozen capability contract',
    );
  }
  requiredUuid(registration.releaseId, 'releaseId');
  if (!sha256Pattern.test(registration.releaseContentHash)) {
    throw postingError(
      'INVENTORY_POSTING_CAPABILITY_MISMATCH',
      'releaseContentHash must be a lowercase SHA-256 digest',
    );
  }
  if (!sha256Pattern.test(registration.storageTargetContentHash)) {
    throw postingError(
      'INVENTORY_POSTING_CAPABILITY_MISMATCH',
      'storageTargetContentHash must be a lowercase SHA-256 digest',
    );
  }
  if (
    registration.storageTarget.schemaVersion !==
      'northstar.storage-target-payload/v3' ||
    registration.storageTarget.providerAbi.managedSchema !==
      'north_star_module' ||
    registration.storageTarget.providerAbi.runtimeRole !==
      'north_star_module_runtime'
  ) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      'posting requires the admitted v3 managed storage ABI',
    );
  }
}

function resolvePostingStorage(
  target: StorageTargetPayloadV1,
  document?: DocumentStockBinding,
  releaseOperations?: unknown,
): PostingStorageBinding {
  const entity = (suffix: string): StorageEntityTarget => {
    const matches = target.entities.filter((candidate) =>
      candidate.entityId.endsWith(`:entity.${suffix}`),
    );
    if (matches.length !== 1) {
      throw postingError(
        'INVENTORY_POSTING_STORAGE_INVALID',
        `storage target must contain exactly one ${suffix} entity`,
      );
    }
    return matches[0]!;
  };
  const itemEntity = entity('item');
  const legalEntity = entity('legal_entity');
  const locationEntity = entity('location');
  const movementEntity = entity('inventory_movement');
  const periodLockEntity = entity('inventory_period_lock');
  const postedStockBalanceEntities = target.entities.filter((candidate) =>
    candidate.entityId.endsWith(':entity.posted_stock_balance'),
  );
  if (postedStockBalanceEntities.length > 1) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      'storage target must contain at most one posted_stock_balance entity',
    );
  }
  const stockCountEntity = entity('stock_count');
  const stockCountLineEntity = entity('stock_count_line');
  const transactionEntity = entity('inventory_transaction');
  const transactionLineEntity = entity('inventory_transaction_line');
  if (
    !movementEntity.factStorage ||
    movementEntity.factStorage.mutability !== 'appendOnly' ||
    !movementEntity.legalEntity ||
    !periodLockEntity.periodLock ||
    !legalEntity.legalEntityMaster
  ) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      'storage target lacks the frozen movement, period-lock, or legal-master contract',
    );
  }
  const item = bindEntity(itemEntity);
  const legal = bindEntity(legalEntity);
  const location = bindEntity(locationEntity);
  const movement = bindEntity(movementEntity);
  const periodLock = bindEntity(periodLockEntity);
  const postedStockBalanceEntity = postedStockBalanceEntities[0];
  const stockCount = bindEntity(stockCountEntity);
  const stockCountLine = bindEntity(stockCountLineEntity);
  const transaction = bindEntity(transactionEntity);
  const transactionLine = bindEntity(transactionLineEntity);
  const transactionState = requiredField(
    transaction,
    'inventory_transaction_state',
  );
  const transactionType = requiredField(
    transaction,
    'inventory_transaction_type',
  );
  const legalStatus = requiredField(legal, 'legal_entity_status');
  const movementPostingRole = requiredField(
    movement,
    'inventory_movement_posting_role',
  );
  const movementStockVersion = requiredField(
    movement,
    'inventory_movement_stock_dimension_set_version',
  );
  const stockCountKind = requiredField(stockCount, 'stock_count_kind');
  const stockCountState = requiredField(stockCount, 'stock_count_state');
  const countedAt = requiredField(stockCount, 'stock_count_counted_at').name;
  const countRecordedAt = requiredField(
    stockCount,
    'stock_count_recorded_at',
  ).name;
  const countSupersedes = requiredRelationColumn(
    target,
    stockCountEntity,
    'stock_count',
  );
  // PUR-2a. Every declared family is resolved against the compiled storage
  // target before the service exists. A family naming an entity, a relation or
  // an enum option the active release does not carry throws here.
  const families = resolvePostingFamilies(
    target,
    movementPostingRole,
    transactionType,
  );
  const postingRoles = new Map<InventoryPostingRoleV1, ResolvedPostingRole>();
  const movementPostingRoleByOption = new Map<string, InventoryPostingRoleV1>();
  for (const family of families.values()) {
    for (const role of family.roles.values()) {
      const claimed = postingRoles.get(role.postingRole);
      // UNIT-STOCK-1: a unit's transfer is the same stock effect as an
      // authored transfer, on the same two released options. Nothing else may
      // be claimed twice, and never with another option.
      if (
        claimed &&
        role.postingRole === 'transfer' &&
        family.familyId === 'document_stock' &&
        claimed.movementPostingRoleOption === role.movementPostingRoleOption &&
        claimed.transactionTypeOption === role.transactionTypeOption
      )
        continue;
      if (
        claimed ||
        movementPostingRoleByOption.has(role.movementPostingRoleOption)
      ) {
        throw postingError(
          'INVENTORY_POSTING_STORAGE_INVALID',
          `posting role ${role.postingRole} is claimed by more than one family`,
        );
      }
      postingRoles.set(role.postingRole, role);
      movementPostingRoleByOption.set(
        role.movementPostingRoleOption,
        role.postingRole,
      );
    }
  }
  const movementEffectReservation = movementEffectReservationBinding(
    movementEntity,
    movement,
  );
  // The relations whose insert triggers the compiled target declares. BOTH are
  // listed: the posted-stock projection, which a posting DOES reach, and the
  // period-lock provisioning trigger, which it does not. The derivation
  // excludes the second by testing where its trigger is installed, so the
  // exclusion is measured rather than assumed.
  const triggerProjections: TriggerInstalledProjection[] = [
    ...(postedStockBalanceEntity
      ? [
          {
            installedOnEntityId: movementEntity.entityId,
            writes: postedStockBalanceEntity,
          },
        ]
      : []),
    {
      installedOnEntityId: legalEntity.entityId,
      writes: periodLockEntity,
    },
  ];
  // The kernel's own declaration of the entities it writes. The compiled
  // target cannot supply this: `consumerWriterRoots.writerOperationIds` records
  // AUTHORED operations and is empty for the movement, because the posting
  // kernel is a capability rather than an authored operation. Item, location,
  // legal entity and period lock are absent because the posting only READS
  // them -- and a write that appeared on one of them would be caught by the
  // relation's own read-back, not here.
  // The declaration is shared (`POSTING_KERNEL_WRITTEN_FAMILIES`): the
  // compiler reads the same list to keep derived columns off these rows.
  const postingWriteRoots = [
    ...(document ? [document.header.entityId] : []),
    ...(document?.part ? [document.part.line.entityId] : []),
    ...target.entities
      .filter((entity) =>
        POSTING_KERNEL_DOCUMENT_FAMILIES.some((family) =>
          entity.entityId.endsWith(`:entity.${family}`),
        ),
      )
      .map((entity) => entity.entityId),
    movementEntity.entityId,
    stockCountEntity.entityId,
    stockCountLineEntity.entityId,
    transactionEntity.entityId,
    transactionLineEntity.entityId,
  ];
  const writerInventory = derivePostingWriterInventory(
    target,
    postingWriteRoots,
    triggerProjections,
  );
  // Each registration names the read-back that observes the relation
  // column-for-column through `assertPersistedRowVerified`.
  const registrations: PostingWriterRegistration[] = [
    ...target.entities
      .filter(
        (entity) =>
          entity.entityId.endsWith(':entity.goods_receipt') ||
          entity.entityId.endsWith(':entity.purchase_order_received'),
      )
      .map((entity) => ({
        relation: entity.physicalTableName,
        verifiedBy: [verifyGoodsReceiptPosting],
      })),
    ...target.entities
      .filter(
        (entity) =>
          entity.entityId.endsWith(':entity.shipment') ||
          entity.entityId.endsWith(':entity.sales_order_shipped'),
      )
      .map((entity) => ({
        relation: entity.physicalTableName,
        verifiedBy: [verifyShipmentPosting],
      })),
    // CUSTOM-RESERVATION-SOURCE-1: a slip's posting relieves holds on the
    // same reservation rows.
    ...target.entities
      .filter(
        (entity) =>
          entity.entityId.endsWith(':entity.reservation') ||
          entity.entityId.endsWith(':entity.reservation_balance'),
      )
      .map((entity) => ({
        relation: entity.physicalTableName,
        verifiedBy: [verifyShipmentPosting, verifyLineStockHoldRelief],
      })),
    { relation: movement.tableName, verifiedBy: [readBackMovements] },
    // A routed row is observed by reading the PARTITIONED PARENT, which is the
    // only correct way to read one: reading a partition directly would mean
    // re-deriving the partition hash here. Detaching a partition makes the
    // parent read-back return an incomplete set, which it refuses.
    ...movementEntity.factStorage.partitioning.partitions.map((partition) => ({
      relation: partition.physicalTableName,
      verifiedBy: [readBackMovements],
    })),
    {
      relation: movementEffectReservation.tableName,
      verifiedBy: [assertMovementEffectReservations],
    },
    {
      relation: stockCount.tableName,
      verifiedBy: [readBackStockCountEvidence],
    },
    {
      relation: stockCountLine.tableName,
      verifiedBy: [readBackStockCountEvidence],
    },
    {
      relation: transaction.tableName,
      verifiedBy: [
        verifyDocumentCompanions,
        assertCompanionIdentitiesPersisted,
        assertAuthoredTransactionPersisted,
        verifyGoodsReceiptPosting,
        verifyShipmentPosting,
      ],
    },
    {
      relation: transactionLine.tableName,
      verifiedBy: [
        verifyDocumentCompanions,
        assertCompanionIdentitiesPersisted,
        verifyGoodsReceiptPosting,
        verifyShipmentPosting,
      ],
    },
    ...(postedStockBalanceEntity
      ? [
          {
            relation: postedStockBalanceEntity.physicalTableName,
            verifiedBy: [assertPostedStockBalancesReconcile],
          },
        ]
      : []),
  ];
  if (document) {
    const relation = document.header.physicalTableName;
    const slot = registrations.findIndex((r) => r.relation === relation);
    if (slot < 0)
      registrations.push({ relation, verifiedBy: [transitionDocumentStock] });
    else
      registrations[slot] = {
        relation,
        verifiedBy: [
          ...registrations[slot]!.verifiedBy,
          transitionDocumentStock,
        ],
      };
  }
  if (document?.part)
    registrations.push({
      relation: document.part.line.physicalTableName,
      verifiedBy: [closeReturnedLines],
    });
  const writerVerifiers = assertPostingWriterInventoryRegistered(
    writerInventory,
    registrations,
  );
  const tracking = trackingBinding(
    item,
    movement,
    movementStockVersion,
    transactionLine,
  );
  const counted = stockCountLine;
  return Object.freeze({
    families,
    receipt: receiptBinding(target),
    fulfillment: fulfillmentBinding(target),
    holds: stockHoldBinding(target),
    movementPostingRoleByOption,
    postingRoles,
    absent: ({ entityId }: Pick<EntityBinding, 'entityId'>) =>
      absentColumns(target, releaseOperations, entityId),
    item,
    itemBaseUnitColumn: requiredField(item, 'item_base_unit').name,
    legalEntity: legal,
    legalEntityActiveStatus: requiredEnumOption(legalStatus, 'active'),
    legalEntityStatusColumn: legalStatus.name,
    location,
    movement,
    movementBusinessPeriodColumn:
      movementEntity.factStorage.businessPeriod.column,
    movementEffectReservation,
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
    movementReversalOfMovementColumn: requiredField(
      movement,
      'inventory_movement_reversal_of_movement_id',
    ).name,
    movementStockVersionV1: requiredEnumOption(movementStockVersion, 'v1'),
    tracking,
    periodLock,
    periodLockClosedThroughColumn:
      periodLockEntity.periodLock.closedThroughColumn,
    postedStockProjection: postedStockBalanceEntity
      ? postedStockProjectionBinding(bindEntity(postedStockBalanceEntity))
      : null,
    schemaName: target.providerAbi.managedSchema,
    transaction,
    transactionDraftState: requiredEnumOption(transactionState, 'draft'),
    transactionPostedState: requiredEnumOption(transactionState, 'posted'),
    transactionStateColumn: transactionState.name,
    transactionTypeColumn: transactionType.name,
    transactionLine,
    transactionLineFromLocationColumn: requiredField(
      transactionLine,
      'inventory_transaction_line_from_location_id',
    ).name,
    transactionLineItemColumn: requiredField(
      transactionLine,
      'inventory_transaction_line_item_id',
    ).name,
    transactionLineLineNumberColumn: requiredField(
      transactionLine,
      'inventory_transaction_line_line_number',
    ).name,
    transactionLineQuantityColumn: requiredField(
      transactionLine,
      'inventory_transaction_line_quantity',
    ).name,
    transactionLineRelationToTransactionColumn: requiredRelationColumn(
      target,
      transactionLineEntity,
      'inventory_transaction',
    ),
    transactionLineToLocationColumn: requiredField(
      transactionLine,
      'inventory_transaction_line_to_location_id',
    ).name,
    transactionLineUnitColumn: requiredField(
      transactionLine,
      'inventory_transaction_line_unit_id',
    ).name,
    moves: Object.freeze({
      table: movement.tableName,
      id: movement.recordIdColumn,
      company: movement.legalEntityColumn!,
      archived: movement.archiveColumn,
      item: requiredField(movement, 'inventory_movement_item_id').name,
      place: requiredField(movement, 'inventory_movement_location_id').name,
      number: tracking?.movementTrackingColumn ?? null,
      quantity: requiredField(movement, 'inventory_movement_quantity_delta')
        .name,
      unit: requiredField(movement, 'inventory_movement_unit_id').name,
      effectiveAt: requiredField(movement, 'inventory_movement_effective_at')
        .name,
      recordedAt: requiredField(movement, 'inventory_movement_recorded_at')
        .name,
      role: movementPostingRole.name,
      byHand: requiredEnumOption(movementPostingRole, 'adjustment'),
      notByHand: 'documentStock',
      sourceType: requiredField(movement, 'inventory_movement_source_type')
        .name,
      sourceId: requiredField(movement, 'inventory_movement_source_id').name,
    }),
    counts: Object.freeze({
      entityId: stockCount.entityId,
      itemEntityId: item.entityId,
      placeEntityId: location.entityId,
      countedAtFieldId: stockCountEntity.columns.find(
        ({ physicalName }) => physicalName === countedAt,
      )!.canonicalFieldId,
      table: stockCount.tableName,
      id: stockCount.recordIdColumn,
      company: stockCount.legalEntityColumn!,
      archived: stockCount.archiveColumn,
      countedAt,
      recordedAt: countRecordedAt,
      kind: stockCountKind.name,
      place: requiredField(stockCount, 'stock_count_location_id').name,
      state: stockCountState.name,
      supersedes: countSupersedes,
      posted: requiredEnumOption(stockCountState, 'posted'),
      takenBack: requiredEnumOption(stockCountKind, 'reversal'),
      line: Object.freeze({
        entityId: counted.entityId,
        table: counted.tableName,
        id: counted.recordIdColumn,
        company: counted.legalEntityColumn!,
        archived: counted.archiveColumn,
        count: requiredRelationColumn(
          target,
          stockCountLineEntity,
          'stock_count',
        ),
        item: requiredField(counted, 'stock_count_line_item_id').name,
        number:
          counted.fields.get('stock_count_line_tracking_number')?.name ?? null,
      }),
    }),
    stockCount,
    stockCountActorColumn: requiredField(stockCount, 'stock_count_actor_id')
      .name,
    stockCountCorrectionKind: requiredEnumOption(stockCountKind, 'correction'),
    stockCountInitialKind: requiredEnumOption(stockCountKind, 'initial'),
    stockCountReasonCodeColumn: requiredField(
      stockCount,
      'stock_count_reason_code',
    ).name,
    stockCountReasonNarrativeColumn: requiredField(
      stockCount,
      'stock_count_reason_narrative',
    ).name,
    stockCountRecordedAtColumn: countRecordedAt,
    stockCountRelationToTransactionColumn: requiredRelationColumn(
      target,
      stockCountEntity,
      'inventory_transaction',
    ),
    stockCountReviewedState: requiredEnumOption(stockCountState, 'reviewed'),
    stockCountSupersedesColumn: countSupersedes,
    stockCountLine,
    stockCountLineCountedColumn: requiredField(
      stockCountLine,
      'stock_count_line_counted_quantity',
    ).name,
    stockCountLineExpectedColumn: requiredField(
      stockCountLine,
      'stock_count_line_expected_quantity',
    ).name,
    stockCountLineLineNumberColumn: requiredField(
      stockCountLine,
      'stock_count_line_line_number',
    ).name,
    stockCountLineRelationToTransactionLineColumn: requiredRelationColumn(
      target,
      stockCountLineEntity,
      'inventory_transaction_line',
    ),
    stockCountLineReversalColumn: requiredField(
      stockCountLine,
      'stock_count_line_reversal_of_movement_id',
    ).name,
    stockCountLineUnitColumn: requiredField(
      stockCountLine,
      'stock_count_line_unit_id',
    ).name,
    stockCountLineVarianceColumn: requiredField(
      stockCountLine,
      'stock_count_line_variance_quantity',
    ).name,
    writerInventory,
    writerVerifiers,
  });
}

/**
 * PUR-2a's root cause, narrowed. A posting writes more physical relations than
 * it names entities: a partitioned fact routes its row into a partition, and an
 * `AFTER INSERT` trigger the target declares copies it into the effect
 * reservation companion. Nine review rounds enumerated those consequences BY
 * HAND and each round found one more, so this DERIVES them instead.
 *
 * **THE TARGET DOES NOT DECLARE EVERY WRITER, and an earlier version of this
 * comment said it did.** It declares the entity's table, its partitions and its
 * `factStorage.companion`. It declares NOTHING about the posted-stock balance
 * edge -- that trigger is a materializer convention reconstructed here, which
 * is why `triggerProjections` is supplied by the caller rather than read out of
 * the target. See ADR-0062, which overrides the older premise, and
 * `module-writer-edges-are-convention-not-declaration`. Do not restore the
 * stronger sentence: it is the exact claim two review rounds refuted.
 *
 * WHAT IS DERIVED AND WHAT IS NOT -- the boundary of the claim, stated because
 * the difference is the whole point:
 *
 *  - DERIVED: given an entity the kernel writes, every physical relation that
 *    write reaches. That is the enumeration round 9 found incomplete.
 *  - NOT DERIVED: WHICH entities the kernel writes at all. The target's
 *    `consumerWriterRoots.writerOperationIds` records AUTHORED operations,
 *    and it is MEASURED EMPTY for `inventory_movement` and
 *    `posted_stock_balance` -- the posting kernel is a capability, not an
 *    authored operation, so the target does not record that the kernel writes
 *    them. `postingWriteRoots` below is the kernel's own declaration.
 *
 * Round 7 ruled that coverage must not be derived from the compiled binding.
 * That ruling holds for column VALUES inside a row -- deriving both the row
 * and its expectation from one source hides a shared omission -- and it does
 * not reach here. WHICH TABLES a write reaches is declared data, and a
 * hand-written table list is precisely what failed nine times. The value
 * comparisons stay independent. See ADR-0062; this reads as a reversal of
 * round 7 and it is not.
 *
 * The derivation is fail-closed in the direction that matters: a relation it
 * lists and no verifier covers REFUSES CONSTRUCTION, so over-listing costs a
 * registration while under-listing is the failure this exists to prevent.
 *
 * SCOPED TO THE MODULE PLANE. `reserve_inventory_movement_effect` also calls
 * `north_star_internal.advance_semantic_aggregate_generation`, a platform-plane
 * row the compiled target does not declare as a relation and this derivation
 * therefore cannot see. That is filed as
 * `posting-platform-plane-writes-not-row-complete` and must not be read as
 * covered here.
 */
function derivePostingWriterInventory(
  target: StorageTargetPayloadV1,
  postingWriteRoots: readonly string[],
  triggerProjections: readonly TriggerInstalledProjection[],
): ReadonlyMap<string, PostingWriterRelation> {
  const inventory = new Map<string, PostingWriterRelation>();
  const claim = (
    relation: string,
    origin: PostingWriterOrigin,
    rootEntityId: string,
  ): void => {
    const existing = inventory.get(relation);
    if (existing) {
      // Two declarations resolving to one physical relation would let a
      // single verifier stand in for two distinct writes.
      throw postingError(
        'INVENTORY_POSTING_STORAGE_INVALID',
        'the storage target declares one physical relation as two distinct writers',
        {
          first: `${existing.rootEntityId}/${existing.origin}`,
          relation,
          second: `${rootEntityId}/${origin}`,
        },
      );
    }
    inventory.set(relation, Object.freeze({ origin, relation, rootEntityId }));
  };
  const roots = new Set(postingWriteRoots);
  const written = target.entities.filter((candidate) =>
    roots.has(candidate.entityId),
  );
  if (written.length !== roots.size) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      'the storage target does not carry every entity this posting writes',
      {
        declared: [...roots].sort().join(', '),
        resolved: written
          .map((candidate) => candidate.entityId)
          .sort()
          .join(', '),
      },
    );
  }
  // A TRANSITIVE CLOSURE, not one pass over the roots.
  //
  // Corrected after review. The first version tested each trigger edge against
  // the ORIGINAL root set, so a trigger installed on a relation the posting
  // reaches only THROUGH another trigger was silently skipped: writing a
  // movement writes the balance, and a trigger installed on the balance writes
  // something this posting also causes. Reachability is transitive and the
  // traversal has to be too.
  //
  // Each queued entity carries the ORIGIN by which it was reached, so a
  // projection's table is claimed once, as a projection. Claiming it at the
  // edge AND again on dequeue is what the first attempt at this loop did, and
  // the duplicate guard caught it.
  const reached = new Set<string>();
  const pending: {
    entity: StorageEntityTarget;
    origin: PostingWriterOrigin;
  }[] = written.map((entity) => ({ entity, origin: 'entityTable' as const }));
  while (pending.length > 0) {
    const { entity, origin } = pending.shift()!;
    if (reached.has(entity.entityId)) continue;
    reached.add(entity.entityId);
    claim(entity.physicalTableName, origin, entity.entityId);
    const fact = entity.factStorage;
    if (fact) {
      // A partitioned insert names the parent and lands in a partition, so the
      // partition is a relation this posting writes.
      for (const partition of fact.partitioning.partitions) {
        claim(partition.physicalTableName, 'factPartition', entity.entityId);
      }
      // `reservationTriggerName` is a trigger the target declares ON THIS
      // ENTITY'S OWN TABLE, and the relation it writes is the companion it
      // names in the same declaration.
      claim(fact.companion.physicalTableName, 'factCompanion', entity.entityId);
    }
    // Every edge installed on a relation reached SO FAR, including one reached
    // by an earlier edge. The period-lock provisioning trigger is supplied to
    // this traversal on the same footing and is EXCLUDED by this test rather
    // than by an assumption: it fires on the legal-entity master, which a
    // posting never reaches.
    for (const projection of triggerProjections) {
      if (projection.installedOnEntityId !== entity.entityId) continue;
      pending.push({ entity: projection.writes, origin: 'triggerProjection' });
    }
  }
  return Object.freeze(inventory);
}

/**
 * Every relation the derivation names must have a REGISTERED VERIFIER, proved
 * at construction rather than at posting time: a release whose compiled target
 * reaches a relation this kernel does not observe must not accept a posting at
 * all.
 *
 * The check is a set EQUALITY, for the same reason `assertPersistedRowVerified`
 * is. An unregistered relation is an unobserved write. A registration for a
 * relation the derivation does not name means the registration went stale --
 * a verifier pointed at a table the target no longer reaches -- and that is
 * refused rather than read as coverage.
 */
function assertPostingWriterInventoryRegistered(
  inventory: ReadonlyMap<string, PostingWriterRelation>,
  registrations: readonly PostingWriterRegistration[],
): ReadonlyMap<string, ReadonlySet<string>> {
  const registered = new Map<string, string>();
  const verifiersByRelation = new Map<string, ReadonlySet<string>>();
  for (const registration of registrations) {
    // A registration names its verifier by passing the FUNCTION, and the id is
    // read off that function object. Corrected after review: this was an
    // arbitrary string, and one shipped registration named
    // `assertDraftTransaction`, which does not exist anywhere in this file --
    // proving the strings were decorative rather than binding. A reference
    // cannot name a verifier that is absent, because deleting or renaming one
    // fails to compile.
    //
    // WHAT THIS DOES NOT PROVE: that the named verifier RUNS for that relation
    // on the path a given posting takes. That half is runtime, not
    // construction -- `ExecutedVerifierCoverage` and
    // `assertExecutedVerifiersCoverWriteSet`, which compare what actually ran
    // with what was actually written, before commit, on every posting
    // (posting-kernel-admission, closing
    // `posting-writer-coverage-is-declared-not-observed`).
    if (registration.verifiedBy.length === 0) {
      throw postingError(
        'INVENTORY_POSTING_STORAGE_INVALID',
        'a physical relation is registered with no verifier at all',
        { relation: registration.relation },
      );
    }
    const verifierId = registration.verifiedBy
      .map((verifier) => verifier.name)
      .join('+');
    const existing = registered.get(registration.relation);
    if (existing !== undefined) {
      throw postingError(
        'INVENTORY_POSTING_STORAGE_INVALID',
        'two verifiers are registered for one physical relation',
        {
          first: existing,
          relation: registration.relation,
          second: verifierId,
        },
      );
    }
    registered.set(registration.relation, verifierId);
    verifiersByRelation.set(
      registration.relation,
      new Set(registration.verifiedBy.map((verifier) => verifier.name)),
    );
  }
  const unverified = [...inventory.values()]
    .filter((relation) => !registered.has(relation.relation))
    .map((relation) => `${relation.relation} (${relation.origin})`)
    .sort();
  if (unverified.length > 0) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      `the compiled storage target reaches physical relations no read-back verifies: ${unverified.join(', ')}`,
    );
  }
  const stale = [...registered.keys()]
    .filter((relation) => !inventory.has(relation))
    .sort();
  if (stale.length > 0) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      `read-backs are registered for physical relations this posting does not write: ${stale.join(', ')}`,
    );
  }
  return verifiersByRelation;
}

/**
 * Bind `movement.factStorage.companion` from the active compiled target. Every
 * name is READ from the target; none is reconstructed here, and a column the
 * compiled companion does not declare refuses at construction.
 */
function movementEffectReservationBinding(
  movementEntity: StorageEntityTarget,
  movement: EntityBinding,
): MovementEffectReservationBinding {
  const fact = movementEntity.factStorage;
  if (!fact) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      'the movement entity carries no fact storage to reserve effects in',
    );
  }
  const declared = new Set(fact.companion.columns.map((column) => column.name));
  const required = (column: string): string => {
    if (!declared.has(column)) {
      throw postingError(
        'INVENTORY_POSTING_STORAGE_INVALID',
        'the compiled effect reservation does not declare a column this read-back compares',
        { column },
      );
    }
    return column;
  };
  return Object.freeze({
    businessPeriodColumn: required(fact.businessPeriod.column),
    effectTuple: Object.freeze({
      postingRole: required(fact.fieldColumns.postingRole),
      sourceId: required(fact.fieldColumns.sourceId),
      sourceLine: required(fact.fieldColumns.sourceLine),
      sourceRevision: required(fact.fieldColumns.sourceRevision),
      sourceType: required(fact.fieldColumns.sourceType),
    }),
    environmentColumn: required('environment_id'),
    foldedColumns: Object.freeze(
      movement.foldedColumns.filter((folded) => declared.has(folded.name)),
    ),
    legalEntityColumn: required(movementEntity.legalEntity!.column),
    movementIdColumn: required(movementEntity.recordIdentity.column),
    tableName: fact.companion.physicalTableName,
    tenantColumn: required('tenant_id'),
  });
}

function postedStockProjectionBinding(
  entity: EntityBinding,
): PostedStockProjectionBinding {
  return Object.freeze({
    entity,
    itemColumn: requiredField(entity, 'posted_stock_balance_item_id').name,
    locationColumn: requiredField(entity, 'posted_stock_balance_location_id')
      .name,
    quantityColumn: requiredField(
      entity,
      'posted_stock_balance_posted_quantity',
    ).name,
    unitColumn: requiredField(entity, 'posted_stock_balance_unit_id').name,
  });
}

/**
 * PUR-2a. Resolve the frozen family roster against the compiled storage
 * target. Nothing here consults a module identity the release does not carry:
 * each entity is located by its compiled entity id suffix, each relation
 * column by the compiled relation, and each enum option by the compiled field
 * contract. A roster entry the active release cannot satisfy throws.
 */
function resolvePostingFamilies(
  target: StorageTargetPayloadV1,
  movementPostingRoleField: FieldBinding,
  transactionTypeField: FieldBinding,
): ReadonlyMap<string, ResolvedPostingFamily> {
  const uniqueEntity = (suffix: string): StorageEntityTarget => {
    const matches = target.entities.filter((candidate) =>
      candidate.entityId.endsWith(`:entity.${suffix}`),
    );
    if (matches.length !== 1) {
      throw postingError(
        'INVENTORY_POSTING_STORAGE_INVALID',
        `storage target must contain exactly one ${suffix} entity`,
      );
    }
    return matches[0]!;
  };
  const families = new Map<string, ResolvedPostingFamily>();
  for (const declaration of INVENTORY_POSTING_FAMILIES_V1) {
    if (
      declaration.familyId === 'goods_receipt' &&
      !target.entities.some((entry) =>
        entry.entityId.endsWith(':entity.goods_receipt'),
      )
    )
      continue;
    if (
      declaration.familyId === 'shipment' &&
      !target.entities.some((entry) =>
        entry.entityId.endsWith(':entity.shipment'),
      )
    )
      continue;
    const key = postingFamilyKey(
      declaration.capabilityId,
      declaration.familyId,
    );
    if (families.has(key)) {
      throw postingError(
        'INVENTORY_POSTING_STORAGE_INVALID',
        `posting family ${key} is declared more than once`,
      );
    }
    const roles = new Map<InventoryPostingRoleV1, ResolvedPostingRole>();
    for (const role of declaration.roles) {
      if (roles.has(role.postingRole)) {
        throw postingError(
          'INVENTORY_POSTING_STORAGE_INVALID',
          `posting family ${key} declares role ${role.postingRole} twice`,
        );
      }
      // SUPPLIER-RETURN-1: a release from before returns receives as it always
      // did and has no such role, so posting one there is refused by name.
      if (
        role.postingRole === 'supplierReturn' &&
        ![movementPostingRoleField, transactionTypeField].some((field) =>
          field.enumOptionIds.some((id) => id.endsWith('_supplier_return')),
        )
      )
        continue;
      roles.set(
        role.postingRole,
        Object.freeze({
          movementPostingRoleOption: requiredEnumOption(
            movementPostingRoleField,
            role.movementOption,
          ),
          postingRole: role.postingRole,
          transactionTypeOption: requiredEnumOption(
            transactionTypeField,
            role.transactionTypeOption,
          ),
        }),
      );
    }
    if (roles.size === 0) {
      throw postingError(
        'INVENTORY_POSTING_STORAGE_INVALID',
        `posting family ${key} declares no posting role`,
      );
    }
    // The legacy approval carries the released source and line types.
    uniqueEntity(declaration.sourceEntitySuffix);
    const companionDeclaration = declaration.companion;
    families.set(
      key,
      Object.freeze({
        ...(companionDeclaration
          ? {
              sourceLineEntityId: uniqueEntity(
                companionDeclaration.sourceLineEntitySuffix,
              ).entityId,
            }
          : {}),
        capabilityId: declaration.capabilityId,
        companion:
          companionDeclaration === null
            ? null
            : Object.freeze({
                companionEntityId: uniqueEntity(
                  companionDeclaration.companionEntitySuffix,
                ).entityId,
                companionLineEntityId: uniqueEntity(
                  companionDeclaration.companionLineEntitySuffix,
                ).entityId,
                numberPrefix: companionDeclaration.numberPrefix,
              }),
        familyId: declaration.familyId,
        origin: declaration.origin,
        roles,
        sourceType: declaration.sourceType,
      }),
    );
  }
  if (target.documentStock) {
    const pins =
      'members' in target.documentStock
        ? target.documentStock.members
        : stockDocumentMembers(
            uniqueEntity('inventory_movement').entityId.split(':')[0]!,
          );
    const roles = new Map<InventoryPostingRoleV1, ResolvedPostingRole>();
    const receives = receiveMembers(target.documentStock);
    const sentBack = stockSendBackMembers(
      uniqueEntity('inventory_movement').entityId.split(':')[0]!,
    );
    const effects = new Set(
      target.documentStock.operations.map((o) => o.block.effect),
    );
    for (const effect of effects) {
      const movementPostingRoleOption =
          effect === 'receive'
            ? (receives?.movement.receive ?? unavailable())
            : effect === 'sendBack' || effect === 'takeBack'
              ? sentBack.movement[effect]
              : pins.movement[effect],
        transactionTypeOption =
          effect === 'receive'
            ? (receives?.transaction.receive ?? unavailable())
            : effect === 'sendBack' || effect === 'takeBack'
              ? sentBack.transaction[effect]
              : pins.transaction[effect];
      if (
        !movementPostingRoleField.enumOptionIds.includes(
          movementPostingRoleOption,
        ) ||
        !transactionTypeField.enumOptionIds.includes(transactionTypeOption)
      )
        return unavailable();
      roles.set(effect, {
        postingRole: effect,
        movementPostingRoleOption,
        transactionTypeOption,
      });
    }
    families.set(
      postingFamilyKey(INVENTORY_POSTING_CAPABILITY_ID, 'document_stock'),
      {
        capabilityId: INVENTORY_POSTING_CAPABILITY_ID,
        familyId: 'document_stock',
        origin: 'companion',
        sourceType: 'documentStock',
        roles,
        companion: {
          companionEntityId: uniqueEntity('inventory_transaction').entityId,
          companionLineEntityId: uniqueEntity('inventory_transaction_line')
            .entityId,
          numberPrefix: 'DS',
        },
      },
    );
  }
  return families;
}

function postingFamilyKey(capabilityId: string, familyId: string): string {
  return `${capabilityId}\u001f${familyId}`;
}

/**
 * The carried family must be the one that declares the role being executed.
 * This is a membership check on the binding the entry point resolved, not a
 * second selection: selecting again is what made the pair key decorative.
 */
function assertFamilyDeclaresRole(
  family: ResolvedPostingFamily,
  postingRole: InventoryPostingRoleV1,
): void {
  if (!family.roles.has(postingRole)) {
    throw postingError(
      'INVENTORY_POSTING_CAPABILITY_MISMATCH',
      `posting family ${family.familyId} does not declare role ${postingRole}`,
    );
  }
}

function requiredPostingFamily(
  binding: PostingStorageBinding,
  capabilityId: string,
  familyId: string,
): ResolvedPostingFamily {
  const family = binding.families.get(postingFamilyKey(capabilityId, familyId));
  if (!family) {
    throw postingError(
      'INVENTORY_POSTING_CAPABILITY_MISMATCH',
      `no posting family execution is bound for ${capabilityId} ${familyId}`,
    );
  }
  return family;
}

function bindEntity(entity: StorageEntityTarget): EntityBinding {
  const fields = new Map<string, FieldBinding>();
  for (const column of entity.columns) {
    const local = column.canonicalFieldId.split(':field.').at(-1);
    if (!local || fields.has(local)) {
      throw postingError(
        'INVENTORY_POSTING_STORAGE_INVALID',
        `entity ${entity.entityId} contains ambiguous field metadata`,
      );
    }
    fields.set(local, {
      enumOptionIds: [...column.fieldContract.enumOptionIds],
      name: safeIdentifier(column.physicalName),
    });
  }
  return Object.freeze({
    archiveColumn: safeIdentifier(entity.archive.archivedAtColumn),
    entityId: entity.entityId,
    fields,
    foldedColumns: Object.freeze(
      (entity.foldedColumns ?? []).map((folded) =>
        Object.freeze({
          name: safeIdentifier(folded.physicalName),
          sourceColumn: safeIdentifier(folded.sourceColumn),
        }),
      ),
    ),
    legalEntityColumn: entity.legalEntity
      ? safeIdentifier(entity.legalEntity.column)
      : null,
    recordIdColumn: safeIdentifier(entity.recordIdentity.column),
    revisionColumn: safeIdentifier(entity.optimisticRevision.column),
    tableName: safeIdentifier(entity.physicalTableName),
  });
}

/**
 * LOT-SERIAL-1. A release declares the tracking member on all three relations
 * or on none (a release from before ADR-0016 v2); a partial set is refused, so
 * no posting can write a tracked movement the item or the document cannot see.
 */
function trackingBinding(
  item: EntityBinding,
  movement: EntityBinding,
  movementStockVersion: FieldBinding,
  transactionLine: EntityBinding,
): TrackingBinding | null {
  const itemTracking = item.fields.get('item_tracking');
  const movementTracking = movement.fields.get(
    'inventory_movement_tracking_number',
  );
  const lineTracking = transactionLine.fields.get(
    'inventory_transaction_line_tracking_number',
  );
  if (!itemTracking && !movementTracking && !lineTracking) return null;
  if (!itemTracking || !movementTracking || !lineTracking)
    throw postingError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      'storage target declares the tracking number on only some of item, movement and stock line',
    );
  return Object.freeze({
    movementStockVersionV2: requiredEnumOption(movementStockVersion, 'v2'),
    movementTrackingColumn: movementTracking.name,
    transactionLineTrackingColumn: lineTracking.name,
  });
}

function requiredField(entity: EntityBinding, localId: string): FieldBinding {
  const field = entity.fields.get(localId);
  if (!field) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      `entity ${entity.entityId} lacks field ${localId}`,
    );
  }
  return field;
}

function requiredEnumOption(field: FieldBinding, suffix: string): string {
  const matches = field.enumOptionIds.filter((option) =>
    option.endsWith(`_${suffix}`),
  );
  if (matches.length !== 1) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      `field ${field.name} lacks unique enum option ${suffix}`,
    );
  }
  return matches[0]!;
}

// PUR-2a. These three were `switch` statements over a closed role literal.
// They are now lookups in the compiled family binding, so a family adds its
// roles as roster data rather than as three new switch arms.
function resolvedPostingRole(
  binding: PostingStorageBinding,
  postingRole: InventoryPostingRoleV1,
): ResolvedPostingRole {
  const resolved = binding.postingRoles.get(postingRole);
  if (!resolved) {
    throw postingError(
      'INVENTORY_POSTING_CAPABILITY_MISMATCH',
      `no posting family execution is bound for role ${postingRole}`,
    );
  }
  return resolved;
}

function movementPostingRole(
  binding: PostingStorageBinding,
  postingRole: InventoryPostingRoleV1,
): string {
  return resolvedPostingRole(binding, postingRole).movementPostingRoleOption;
}

function postingRoleFromStorage(
  binding: PostingStorageBinding,
  value: string,
): InventoryPostingRoleV1 {
  const postingRole = binding.movementPostingRoleByOption.get(value);
  if (postingRole === undefined) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_REJECTED',
      `movement read-back returned unsupported posting role ${value}`,
    );
  }
  return postingRole;
}

/**
 * The transaction type comes from the EXECUTING family's own role binding --
 * the family the entry point resolved by `(capabilityId, familyId)` and that
 * `#post` carries, rather than one selected again from the role.
 *
 * *Corrected on review.* An earlier comment here said two families may map the
 * same role to different transaction types. `resolvePostingFamilies` forbids
 * exactly that: a role claimed by two families throws at construction. So
 * today a role still identifies its family uniquely, and reading through the
 * carried family is a dataflow correction rather than a new capability. The
 * per-family form is what a second capability would need; it is not yet what
 * this binding proves.
 */
function transactionType(
  family: ResolvedPostingFamily,
  postingRole: InventoryPostingRoleV1,
): string {
  const role = family.roles.get(postingRole);
  if (!role) {
    throw postingError(
      'INVENTORY_POSTING_CAPABILITY_MISMATCH',
      `posting family ${family.familyId} does not declare role ${postingRole}`,
    );
  }
  return role.transactionTypeOption;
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
    throw postingError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      `${source.entityId} lacks unique relation to ${targetSuffix}`,
    );
  }
  return safeIdentifier(relations[0]!.relationColumn.physicalName);
}

function validateAdjustmentCommand(
  command: InventoryAdjustmentPostingCommandV1,
): InventoryAdjustmentPostingCommandV1 {
  validateCommandEnvelope(command);
  if (!Array.isArray(command.lines) || command.lines.length === 0) {
    throw inputError('an adjustment requires at least one line');
  }
  const naturalKeys = new Set<string>();
  for (const line of command.lines) {
    exactKeys(line, [
      'itemId',
      'locationId',
      'quantityDelta',
      'sourceLine',
      'transactionLineId',
      'unitId',
      ...trackingKey(line),
    ]);
    validateLineIdentity(line);
    validateTrackingNumber(line);
    requiredUuid(line.locationId, 'line.locationId');
    const quantity = decimalToScaled(line.quantityDelta, 'line.quantityDelta');
    if (quantity === 0n) throw inputError('quantityDelta must not be zero');
    assertUniqueSourceLine(naturalKeys, line.sourceLine, 'adjustment');
  }
  const parsed = structuredClone(command);
  return {
    ...normalizeCommandEnvelope(parsed),
    lines: parsed.lines.map((line) => ({
      ...line,
      itemId: line.itemId.toLowerCase(),
      locationId: line.locationId.toLowerCase(),
      quantityDelta: normalizeDecimal(line.quantityDelta),
      transactionLineId: line.transactionLineId.toLowerCase(),
    })),
  };
}

function validateTransferCommand(
  command: InventoryTransferPostingCommandV1,
): InventoryTransferPostingCommandV1 {
  validateCommandEnvelope(command);
  if (!Array.isArray(command.lines) || command.lines.length === 0) {
    throw inputError('a transfer requires at least one line');
  }
  const naturalKeys = new Set<string>();
  for (const line of command.lines) {
    exactKeys(line, [
      'fromLocationId',
      'itemId',
      'quantity',
      'sourceLine',
      'toLocationId',
      'transactionLineId',
      'unitId',
      ...trackingKey(line),
    ]);
    validateLineIdentity(line, 76);
    validateTrackingNumber(line);
    requiredUuid(line.fromLocationId, 'line.fromLocationId');
    requiredUuid(line.toLocationId, 'line.toLocationId');
    if (line.fromLocationId.toLowerCase() === line.toLocationId.toLowerCase()) {
      throw inputError(
        'transfer fromLocationId and toLocationId must be distinct',
      );
    }
    const quantity = decimalToScaled(line.quantity, 'line.quantity');
    if (quantity <= 0n) {
      throw inputError('transfer quantity must be greater than zero');
    }
    assertUniqueSourceLine(naturalKeys, line.sourceLine, 'transfer');
  }
  const parsed = structuredClone(command);
  return {
    ...normalizeCommandEnvelope(parsed),
    lines: parsed.lines.map((line) => ({
      ...line,
      fromLocationId: line.fromLocationId.toLowerCase(),
      itemId: line.itemId.toLowerCase(),
      quantity: normalizeDecimal(line.quantity),
      toLocationId: line.toLocationId.toLowerCase(),
      transactionLineId: line.transactionLineId.toLowerCase(),
    })),
  };
}

export function documentStockCompanionId(
  binding: {
    readonly block: Pick<DocumentStockBinding['block'], 'engine'>;
    readonly header: { readonly entityId: string };
  },
  entity: string,
  source: string,
) {
  return deriveInventoryPostingCompanionId({
    capabilityId: binding.block.engine,
    familyId: 'document_stock|' + binding.header.entityId,
    companionFamilyId: entity,
    sourceRecordId: source,
  });
}

/** UNIT-STOCK-1: one derived transaction (and line) per booking and phase, and
 * per leg when an exchange took the unit out (UNIT-EXCHANGE-1). */
export function unitTransferCompanionId(
  binding: CustodyBinding,
  entity: string,
  bookingId: string,
  phase: CustodyPhase,
  leg: number | null,
) {
  return deriveInventoryPostingCompanionId({
    capabilityId: binding.block.engine,
    familyId: `document_stock|${binding.header.entityId}|${phase}${leg === null ? '' : `|${String(leg)}`}`,
    companionFamilyId: entity,
    sourceRecordId: bookingId,
  });
}

/**
 * PUR-2a. Derive a companion record identity from the SOURCE record alone.
 *
 * The derived name is
 * `namespace | capabilityId | familyId | companionFamilyId | sourceRecordId`,
 * SHA-256'd, with the first sixteen octets stamped as an RFC 9562 version-8
 * UUID. Version 8 is the registered form for a custom derived UUID, and the
 * repository's uuid pattern admits versions 1-8.
 *
 * Two properties matter and both come from purity:
 *
 *  - it is a FUNCTION OF THE SOURCE, so nothing a caller sends can steer the
 *    companion identity, and
 *  - it is DETERMINISTIC, so a retry derives the same identity and collides on
 *    the primary key rather than minting a second companion for one source.
 *
 * Exported so a reconciliation reader can recompute a companion identity
 * without the posting kernel and compare it to what is stored.
 */
export function deriveInventoryPostingCompanionId(input: {
  readonly capabilityId: string;
  readonly companionFamilyId: string;
  readonly familyId: string;
  readonly sourceRecordId: string;
}): string {
  requiredUuid(input.sourceRecordId, 'companion sourceRecordId');
  const name = [
    companionDerivationNamespace,
    input.capabilityId,
    input.familyId,
    input.companionFamilyId,
    input.sourceRecordId.toLowerCase(),
  ].join('\u001f');
  const digest = createHash('sha256').update(name, 'utf8').digest();
  const bytes = Uint8Array.prototype.slice.call(digest, 0, 16);
  // RFC 9562: version in the high nibble of octet 6, variant 0b10 in octet 8.
  bytes[6] = (bytes[6]! & 0x0f) | 0x80;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Buffer.from(bytes).toString('hex');
  const derived = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  requiredUuid(derived, 'derived companion id');
  return derived;
}

/**
 * The companion transaction's business key. `inventory_transaction_number` is
 * `tenantEnvironmentCaseInsensitiveUnique`, so the companion needs a number no
 * authored transaction is likely to have chosen and that is unique whenever
 * the derived id is. Prefix plus the derived uuid is 39 characters against the
 * field's 60. A collision with an authored number is a unique-violation, so it
 * refuses the posting rather than overwriting anything.
 */
function companionTransactionNumber(
  family: ResolvedPostingFamily,
  transactionId: string,
): string {
  const companion = family.companion;
  if (!companion) {
    throw postingError(
      'INVENTORY_POSTING_CAPABILITY_MISMATCH',
      `posting family ${family.familyId} derives no companion`,
    );
  }
  return `${companion.numberPrefix}-${transactionId}`;
}

function validateStockCountCommand(
  family: ResolvedPostingFamily,
  command: InventoryStockCountPostingCommandV2,
): DerivedStockCountCommand {
  validateCommandEnvelope(
    command,
    ['kind', 'locationId', 'stockCountId', 'supersedesStockCountId'],
    family,
  );
  if (!['initial', 'correction', 'reversal'].includes(command.kind)) {
    throw inputError('stock count kind is not supported');
  }
  requiredUuid(command.locationId, 'locationId');
  requiredUuid(command.stockCountId, 'stockCountId');
  // PUR-2a. The admitted sourceType is the family's, not a literal written
  // into the validator. A family whose roster entry pins no sourceType leaves
  // the caller's declaration alone, which is what adjustment and transfer do.
  if (family.sourceType !== null && command.sourceType !== family.sourceType) {
    throw inputError(
      `${family.familyId} sourceType must be ${family.sourceType}`,
    );
  }
  if (command.sourceId.toLowerCase() !== command.stockCountId.toLowerCase()) {
    throw inputError('stock-count sourceId must equal stockCountId');
  }
  if (command.kind === 'initial') {
    if (command.supersedesStockCountId !== null) {
      throw inputError('an initial stock count cannot supersede another count');
    }
  } else {
    if (command.supersedesStockCountId === null) {
      throw inputError('a correction or reversal must supersede a stock count');
    }
    requiredUuid(command.supersedesStockCountId, 'supersedesStockCountId');
    if (
      command.supersedesStockCountId.toLowerCase() ===
      command.stockCountId.toLowerCase()
    ) {
      throw inputError('a stock count cannot supersede itself');
    }
  }
  if (!Array.isArray(command.lines) || command.lines.length === 0) {
    throw inputError('a stock count requires at least one line');
  }
  const naturalKeys = new Set<string>();
  const evidenceIds = new Set<string>();
  // STOCK-COUNTS. An initial count or a correction names each stock once: every
  // line's expected is the whole ledger for its item (LOT-SERIAL-2: and its lot
  // or serial number), so a second line would post its variance twice.
  const countedItems = new Set<string>();
  for (const line of command.lines) {
    exactKeys(line, [
      'countedQuantity',
      'expectedQuantity',
      'itemId',
      'reversalOfMovementId',
      'sourceLine',
      'stockCountLineId',
      'unitId',
      'varianceQuantity',
      ...trackingKey(line),
    ]);
    validateLineIdentity(line, 80, false);
    validateTrackingNumber(line);
    requiredUuid(line.stockCountLineId, 'line.stockCountLineId');
    if (evidenceIds.has(line.stockCountLineId.toLowerCase())) {
      throw inputError('stock-count lines repeat a stockCountLineId');
    }
    evidenceIds.add(line.stockCountLineId.toLowerCase());
    if (command.kind !== 'reversal') {
      const counted = countedStockKey(line);
      if (countedItems.has(counted)) {
        throw inputError(
          'a stock count names each item, or each of its numbers, once',
        );
      }
      countedItems.add(counted);
    }
    const expected = decimalToScaled(
      line.expectedQuantity,
      'line.expectedQuantity',
    );
    const counted = decimalToScaled(
      line.countedQuantity,
      'line.countedQuantity',
    );
    const variance = decimalToScaled(
      line.varianceQuantity,
      'line.varianceQuantity',
    );
    if (expected < 0n || counted < 0n) {
      throw inputError('expected and counted quantities cannot be negative');
    }
    if (counted - expected !== variance) {
      throw inputError('varianceQuantity must equal counted minus expected');
    }
    if (command.kind === 'reversal') {
      if (line.reversalOfMovementId === null) {
        throw inputError('a reversal line must name reversalOfMovementId');
      }
      requiredUuid(line.reversalOfMovementId, 'line.reversalOfMovementId');
    } else if (line.reversalOfMovementId !== null) {
      throw inputError('only reversal lines may name reversalOfMovementId');
    }
    assertUniqueSourceLine(naturalKeys, line.sourceLine, 'correction');
  }
  const parsed = structuredClone(command);
  const companion = family.companion;
  if (!companion) {
    throw postingError(
      'INVENTORY_POSTING_CAPABILITY_MISMATCH',
      `posting family ${family.familyId} derives no companion`,
    );
  }
  const stockCountId = parsed.stockCountId.toLowerCase();
  // PUR-2a. Companion identity is minted HERE, from the source, and every
  // later reader takes it from the parsed command. Nothing downstream can tell
  // a derived companion id apart from an authored one, which is the point:
  // there is one companion-reading path, not two.
  const derivedTransactionId = deriveInventoryPostingCompanionId({
    capabilityId: family.capabilityId,
    companionFamilyId: companion.companionEntityId,
    familyId: family.familyId,
    sourceRecordId: stockCountId,
  });
  const derivedLines = parsed.lines.map((line) => ({
    ...line,
    countedQuantity: normalizeDecimal(line.countedQuantity),
    expectedQuantity: normalizeDecimal(line.expectedQuantity),
    itemId: line.itemId.toLowerCase(),
    reversalOfMovementId: line.reversalOfMovementId?.toLowerCase() ?? null,
    stockCountLineId: line.stockCountLineId.toLowerCase(),
    transactionLineId: deriveInventoryPostingCompanionId({
      capabilityId: family.capabilityId,
      companionFamilyId: companion.companionLineEntityId,
      familyId: family.familyId,
      sourceRecordId: line.stockCountLineId.toLowerCase(),
    }),
    varianceQuantity: normalizeDecimal(line.varianceQuantity),
  }));
  const companionIds = new Set(
    derivedLines.map((line) => line.transactionLineId),
  );
  if (companionIds.size !== derivedLines.length) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      'companion line derivation is not injective over this line set',
    );
  }
  return {
    ...normalizeCommandEnvelope(parsed),
    locationId: parsed.locationId.toLowerCase(),
    sourceId: parsed.sourceId.toLowerCase(),
    stockCountId,
    supersedesStockCountId:
      parsed.supersedesStockCountId?.toLowerCase() ?? null,
    lines: derivedLines,
    transactionId: derivedTransactionId,
  };
}

function validateCommandEnvelope(
  command: InventoryPostingCommandV1,
  additionalKeys: readonly string[] = [],
  family?: ResolvedPostingFamily,
): void {
  // PUR-2a. `transactionId` is an envelope key only where the caller authors
  // the transaction. For a companion-origin family it is a kernel output, so a
  // command that carries one is refused here rather than quietly ignored.
  const authoredCompanion =
    family === undefined || family.origin === 'authored';
  exactKeys(command, [
    'authorization',
    'channel',
    'effectiveAt',
    'idempotencyKey',
    'legalEntityId',
    'lines',
    'reason',
    'sourceId',
    'sourceRevision',
    'sourceType',
    'stockDimensionSetVersion',
    ...(authoredCompanion ? ['transactionId'] : []),
    ...additionalKeys,
  ]);
  exactKeys(command.authorization, [
    'decision',
    'evaluatorVersion',
    'policyVersion',
  ]);
  exactKeys(command.reason, ['code', 'narrative']);
  if (command.authorization.decision !== 'ALLOW') {
    throw inputError('posting authorization must be ALLOW');
  }
  requiredText(command.authorization.evaluatorVersion, 'evaluatorVersion', 180);
  requiredText(command.authorization.policyVersion, 'policyVersion', 180);
  if (!isChannel(command.channel)) throw inputError('channel is not supported');
  canonicalInstant(command.effectiveAt, 'effectiveAt');
  requiredUuid(command.idempotencyKey, 'idempotencyKey');
  requiredUuid(command.legalEntityId, 'legalEntityId');
  if (authoredCompanion) {
    requiredUuid(
      (command as { readonly transactionId: string }).transactionId,
      'transactionId',
    );
  }
  requiredText(command.sourceId, 'sourceId', 80);
  requiredText(command.sourceType, 'sourceType', 80);
  if (command.sourceType === 'documentStock')
    throw inputError('This source is reserved for declared stock documents.');
  if (
    !Number.isSafeInteger(command.sourceRevision) ||
    command.sourceRevision <= 0
  ) {
    throw inputError('sourceRevision must be a positive safe integer');
  }
  if (command.stockDimensionSetVersion !== 'v1') {
    throw inputError('stockDimensionSetVersion must be v1');
  }
  boundedText(command.reason.code, 'reason.code', 80);
  if (command.reason.narrative !== null) {
    boundedText(command.reason.narrative, 'reason.narrative', 1000);
  }
}

function normalizeCommandEnvelope<T extends InventoryPostingCommandV1>(
  parsed: T,
): T {
  return {
    ...parsed,
    idempotencyKey: parsed.idempotencyKey.toLowerCase(),
    legalEntityId: parsed.legalEntityId.toLowerCase(),
    ...('transactionId' in parsed
      ? { transactionId: (parsed.transactionId as string).toLowerCase() }
      : {}),
  };
}

function validateLineIdentity(
  line: {
    readonly itemId: string;
    readonly sourceLine: string;
    readonly transactionLineId?: string;
    readonly unitId: string;
  },
  maximumSourceLineLength = 80,
  authoredCompanionLine = true,
): void {
  requiredUuid(line.itemId, 'line.itemId');
  if (authoredCompanionLine) {
    requiredUuid(line.transactionLineId!, 'line.transactionLineId');
  }
  requiredText(line.sourceLine, 'line.sourceLine', maximumSourceLineLength);
  requiredText(line.unitId, 'line.unitId', 32);
}

/** LOT-SERIAL-1: the optional tracking number joins the closed line shape. */
function trackingKey(line: object): readonly string[] {
  return 'trackingNumber' in line ? ['trackingNumber'] : [];
}

/**
 * LOT-SERIAL-1. A tracking number is the owner's lot or serial, as typed: at
 * most 80 characters, whose canonical form (`canonicalStockTrackingNumber`:
 * NFKC, invisible and control characters removed, spaces trimmed and
 * collapsed, case-insensitive) is not empty, at most 80 characters and never
 * the declared unspecified member. The canonical form is the stock identity;
 * whether the item needs one is decided under the item lock, not here.
 */
function validateTrackingNumber(line: {
  readonly trackingNumber?: string;
}): void {
  if (!('trackingNumber' in line)) return;
  const value = line.trackingNumber;
  const key =
    typeof value === 'string' ? canonicalStockTrackingNumber(value) : '';
  if (
    typeof value !== 'string' ||
    value.length > STOCK_TRACKING_NUMBER_MAX_LENGTH ||
    key.length === 0 ||
    key.length > STOCK_TRACKING_NUMBER_MAX_LENGTH ||
    key ===
      canonicalStockTrackingNumber(
        INVENTORY_CONTRACT_V1.stockDimensionSet.v2.unspecifiedMember,
      )
  )
    throw postingError(
      'INVENTORY_TRACKING_NUMBER_INVALID',
      'a tracking number has 1 to 80 visible characters',
    );
}

function assertUniqueSourceLine(
  sourceLines: Set<string>,
  sourceLine: string,
  postingRole: InventoryPostingRoleV1,
): void {
  if (sourceLines.has(sourceLine)) {
    throw inputError(`${postingRole} lines repeat the natural effect identity`);
  }
  sourceLines.add(sourceLine);
}

function plannedMovements(
  posting: ParsedPosting,
  mintUuid: () => string,
): PlannedMovement[] {
  if (isReceiptPosting(posting))
    return posting.command.lines.map((line) =>
      plannedMovement(
        posting.command,
        line,
        posting.command.locationId,
        line.quantityDelta,
        line.receiptLineId,
        posting.postingRole,
        mintUuid,
        line.reversalOfMovementId,
      ),
    );
  if (posting.postingRole === 'shipment')
    return posting.command.lines.map((line) =>
      plannedMovement(
        posting.command,
        line,
        posting.command.locationId,
        line.quantityDelta,
        line.shipmentLineId,
        'shipment',
        mintUuid,
        line.reversalOfMovementId,
      ),
    );
  if (posting.postingRole === 'adjustment' || isDocumentPosting(posting)) {
    return posting.command.lines.map((line, index) =>
      plannedMovement(
        posting.command,
        line,
        line.locationId,
        line.quantityDelta,
        isDocumentPosting(posting)
          ? posting.request.image.lines[index]!.id
          : isMerge(posting)
            ? posting.merge.lines[index]!.id
            : line.sourceLine,
        posting.postingRole,
        mintUuid,
        isDocumentPosting(posting)
          ? posting.request.image.lines[index]!.originalMovementId
          : companyMoveOf(posting)?.takesBack.get(line.sourceLine),
      ),
    );
  }
  if (isStockCountPosting(posting)) {
    return posting.command.lines.map((line) =>
      plannedMovement(
        posting.command,
        line,
        posting.command.locationId,
        line.varianceQuantity,
        line.sourceLine,
        posting.postingRole,
        mintUuid,
        line.reversalOfMovementId,
      ),
    );
  }
  return posting.command.lines.flatMap((line) => [
    plannedMovement(
      posting.command,
      line,
      line.fromLocationId,
      `-${line.quantity}`,
      transferEffectSourceLine(line.sourceLine, 'out'),
      posting.postingRole,
      mintUuid,
    ),
    plannedMovement(
      posting.command,
      line,
      line.toLocationId,
      line.quantity,
      transferEffectSourceLine(line.sourceLine, 'in'),
      posting.postingRole,
      mintUuid,
    ),
  ]);
}

function plannedMovement(
  command: DerivedPostingCommand,
  line:
    | InventoryAdjustmentLineV1
    | DerivedStockCountLine
    | InventoryTransferLineV1
    | DerivedGoodsReceiptCommand['lines'][number]
    | DerivedShipmentCommand['lines'][number],
  locationId: string,
  quantityDelta: string,
  sourceLine: string,
  postingRole: InventoryPostingRoleV1,
  mintUuid: () => string,
  reversalOfMovementId: string | null = null,
): PlannedMovement {
  const movementId = mintUuid();
  requiredUuid(movementId, 'minted movementId');
  return {
    businessPeriod: '',
    effectiveAt: command.effectiveAt,
    itemId: line.itemId,
    locationId,
    movementId,
    postingRole,
    quantityDelta: normalizeDecimal(quantityDelta),
    quantityScaled: decimalToScaled(quantityDelta, 'movement.quantityDelta'),
    recordedAt: '',
    reversalOfMovementId,
    sourceId: command.sourceId,
    sourceLine,
    sourceRevision: command.sourceRevision,
    sourceType: command.sourceType,
    // LOT-SERIAL-1 (ADR-0016 v2): a movement that carries a tracking number is
    // posted under the v2 set; every other movement stays v1, whose stamp
    // resolves the member to "Not tracked".
    stockDimensionSetVersion:
      trackingNumberOf(line) === null ? command.stockDimensionSetVersion : 'v2',
    trackingNumber: trackingNumberOf(line),
    transactionLineId: line.transactionLineId,
    unitId: line.unitId,
  };
}

/** LOT-SERIAL-2: the stock one count line speaks for: its item and number. */
function countedStockKey(line: { readonly itemId: string }): string {
  return `${line.itemId.toLowerCase()}\u001f${trackingNumberOf(line) ?? ''}`;
}

/**
 * LOT-SERIAL-2: what comes back is what went. A movement that names an
 * earlier one -- a correction, a reversal, goods sent back or put back --
 * carries that movement's own number, so a number that never left cannot
 * return and a lot is never exchanged for another on the way.
 *
 * PARTS-2: but for goods that left before the company began or ended to follow
 * the item. Across a beginning they come back under the number they are given,
 * across an end under none. The caller holds the stock keys of the item, which
 * whoever begins or ends takes first.
 */
type SameNumberBack = (
  itemId: string,
  original: Readonly<Record<string, unknown>>,
  line: object,
) => Promise<void>;
async function assertSameNumberBack(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  binding: PostingStorageBinding,
  company: string,
  itemId: string,
  original: Readonly<Record<string, unknown>>,
  line: object,
): Promise<void> {
  const column = binding.tracking?.movementTrackingColumn;
  const went = column ? (original[column] ?? null) : null;
  const back = trackingNumberOf(line);
  if (went === back) return;
  const now = (await itemFollowed(client, target, company, [itemId]))(itemId);
  const recorded = original[binding.moves.recordedAt];
  if (
    recorded instanceof Date &&
    recordedBefore(recorded.toISOString(), now.since) &&
    (now.mode === 'none') === (back === null)
  )
    return;
  throw postingError(
    'INVENTORY_TRACKING_NUMBER_NOT_THE_SAME',
    went === null
      ? 'the movement this line takes back carried no lot or serial number'
      : `only number ${String(went)} left under this line, so only it can come back`,
    {
      ...(went === null ? {} : { wentAs: String(went) }),
      ...(back === null ? {} : { cameBackAs: back }),
    },
  );
}

/**
 * LOT-SERIAL-1 (ruling b): the movement carries the CANONICAL form, the one
 * stock identity and every uniqueness check compare; the line keeps the form
 * as typed for display.
 */
function trackingNumberOf(line: object): string | null {
  return 'trackingNumber' in line && typeof line.trackingNumber === 'string'
    ? canonicalStockTrackingNumber(line.trackingNumber)
    : null;
}

function transferEffectSourceLine(
  sourceLine: string,
  side: 'in' | 'out',
): string {
  return `${sourceLine}:${side}`;
}

function stockIdentity(
  context: TrustedRequestContext,
  legalEntityId: string,
  movement: PlannedMovement,
): ScopedStockIdentityV1 {
  return {
    environmentId: context.environmentId.toLowerCase(),
    itemId: movement.itemId.toLowerCase(),
    legalEntityId: legalEntityId.toLowerCase(),
    locationId: movement.locationId.toLowerCase(),
    tenantId: context.tenantId.toLowerCase(),
  };
}

export function compareInventoryMovementOrderEntries(
  left: InventoryMovementOrderEntryV1,
  right: InventoryMovementOrderEntryV1,
): number {
  for (const [a, b] of [
    [left.effectiveAt, right.effectiveAt],
    [left.recordedAt, right.recordedAt],
    [left.sourceType, right.sourceType],
    [left.sourceId, right.sourceId],
    [left.sourceLine, right.sourceLine],
    [left.postingRole, right.postingRole],
    [left.movementId, right.movementId],
  ] as const) {
    if (a !== b) return a < b ? -1 : 1;
  }
  return 0;
}

async function assertRuntimeLogin(client: PoolClient): Promise<void> {
  const result = await client.query<{
    bypassRls: boolean;
    currentRole: string;
    sessionRole: string;
    superuser: boolean;
  }>(`SELECT current_user AS "currentRole",
             session_user AS "sessionRole",
             role.rolsuper AS superuser,
             role.rolbypassrls AS "bypassRls"
        FROM pg_roles AS role
       WHERE role.rolname = current_user`);
  const role = result.rows[0];
  if (
    !role ||
    !worksAsRuntimeLogin(role.currentRole, role.sessionRole) ||
    role.superuser ||
    role.bypassRls
  ) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      'posting requires the unprivileged trusted runtime login',
    );
  }
}

async function assumeModuleRole(client: PoolClient): Promise<void> {
  await client.query('SET LOCAL ROLE north_star_module_runtime');
  const role = await client.query<{
    bypassRls: boolean;
    currentRole: string;
    sessionRole: string;
    superuser: boolean;
  }>(`SELECT current_user AS "currentRole",
             session_user AS "sessionRole",
             role.rolsuper AS superuser,
             role.rolbypassrls AS "bypassRls"
        FROM pg_roles AS role
       WHERE role.rolname = current_user`);
  const assumed = role.rows[0];
  if (
    assumed?.currentRole !== 'north_star_module_runtime' ||
    !isRuntimeLogin(assumed.sessionRole) ||
    assumed.superuser ||
    assumed.bypassRls
  ) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      'module runtime role assumption violated least privilege',
    );
  }
}

async function resetModuleRole(client: PoolClient): Promise<void> {
  await client.query('RESET ROLE');
  const role = await client.query<{ currentRole: string; sessionRole: string }>(
    `SELECT current_user AS "currentRole", session_user AS "sessionRole"`,
  );
  if (
    !worksAsRuntimeLogin(role.rows[0]?.currentRole, role.rows[0]?.sessionRole)
  ) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      'trusted runtime role was not restored before evidence writes',
    );
  }
}

async function assertActiveRelease(
  client: PoolClient,
  context: TrustedRequestContext,
  registration: InventoryPostingRegistrationV1,
): Promise<void> {
  const result = await client.query<{ content_hash: string }>(
    `SELECT release.content_hash
       FROM platform.active_release_pointers AS pointer
       JOIN platform.tenant_releases AS release
         ON release.tenant_id = pointer.tenant_id
        AND release.environment_id = pointer.environment_id
        AND release.release_id = pointer.release_id
      WHERE pointer.tenant_id = $1
        AND pointer.environment_id = $2
        AND pointer.release_id = $3`,
    [context.tenantId, context.environmentId, registration.releaseId],
  );
  if (result.rows[0]?.content_hash !== registration.releaseContentHash) {
    throw postingError(
      'INVENTORY_POSTING_RELEASE_MISMATCH',
      'posting registration is not the active tenant release',
    );
  }
  const storageTargetBytes = Buffer.from(
    canonicalize(registration.storageTarget),
  );
  const artifact = await client.query<{ content_hash: string }>(
    `SELECT content_hash
       FROM platform.read_tenant_release_artifacts($1)
      WHERE artifact_kind = 'projectionChunk'
        AND content_hash = $2
        AND canonical_bytes = $3::bytea`,
    [
      registration.releaseId,
      registration.storageTargetContentHash,
      storageTargetBytes,
    ],
  );
  if (
    artifact.rows[0]?.content_hash !== registration.storageTargetContentHash
  ) {
    throw postingError(
      'INVENTORY_POSTING_RELEASE_MISMATCH',
      'posting storage target is not the exact artifact persisted by the active release',
      { storageTargetContentHash: registration.storageTargetContentHash },
    );
  }
}

/**
 * posting-kernel-admission (5g3-prog R1). The release this provider is
 * REGISTERED against must DECLARE the capability version this provider
 * IMPLEMENTS -- exactly, on every entry into `#post`, before any path can
 * return.
 *
 * WHAT THIS PROVES AND WHERE THE OTHER HALF LIVES, because the split matters
 * and the first round of this packet got it wrong. This function binds the
 * REGISTRATION to its own release's declared fact. `assertActiveRelease`
 * separately binds that registration to the ACTIVE pointer and to the exact
 * persisted storage artifact -- but only on a fresh posting, because a stored
 * receipt returns before it. So the composed guarantee is: every posting,
 * replay included, is served by a provider whose version the release it is
 * registered against declares; and every posting that actually writes is
 * additionally proved to be running on the active release. Hoisting this one
 * check is what makes the first half true; moving the pointer and artifact
 * binding earlier would re-adjudicate PUR-2a's replay design, which is not
 * this packet's to change.
 *
 * The fact is read from the persisted release manifest, the artifact whose
 * content hash IS the release root, so what is compared is what the release
 * kernel verified and stored rather than anything the caller or the compiled
 * projection in memory says. Exact, not a floor: ADR-0063 decision 3 defines
 * the number as a major version with no minor axis, so a release declaring 1
 * is not served by a provider implementing 2 and vice versa. It is checked at
 * posting time because admission cannot see it: the shipped head release was
 * admitted declaring 1, and PUR-2b moved the provider to 2 underneath it
 * without any gate noticing.
 *
 * A manifest with no fact for this capability, or with more than one, refuses
 * as well: an observer that finds nothing must not pass.
 */
async function assertRegisteredCapabilityVersionIsDeclared(
  client: PoolClient,
  registration: InventoryPostingRegistrationV1,
): Promise<void> {
  const manifest = await client.query<{ canonical_bytes: Buffer }>(
    `SELECT canonical_bytes
       FROM platform.read_tenant_release_artifacts($1)
      WHERE artifact_kind = 'releaseManifest'
        AND content_hash = $2`,
    [registration.releaseId, registration.releaseContentHash],
  );
  const bytes = manifest.rows[0]?.canonical_bytes;
  if (manifest.rows.length !== 1 || !bytes) {
    throw postingError(
      'INVENTORY_POSTING_CAPABILITY_MISMATCH',
      'the release manifest for this posting could not be read to check its posting capability fact',
      { releaseContentHash: registration.releaseContentHash },
    );
  }
  const parsed: unknown = JSON.parse(Buffer.from(bytes).toString('utf8'));
  const isJsonRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
  const facts =
    isJsonRecord(parsed) && Array.isArray(parsed.capabilityFacts)
      ? parsed.capabilityFacts.filter(
          (fact: unknown): fact is Record<string, unknown> =>
            isJsonRecord(fact) &&
            fact.capabilityId === registration.capabilityId,
        )
      : [];
  if (facts.length !== 1) {
    throw postingError(
      'INVENTORY_POSTING_CAPABILITY_MISMATCH',
      `the release this posting is registered against declares ${String(facts.length)} facts for the posting capability, so its version cannot be checked`,
      { capabilityId: registration.capabilityId },
    );
  }
  const declared = facts[0]!.capabilityVersion;
  if (declared !== registration.capabilityVersion) {
    throw postingError(
      'INVENTORY_POSTING_CAPABILITY_MISMATCH',
      `the release declares posting capability version ${String(declared)} while the registered provider implements version ${String(registration.capabilityVersion)}`,
      {
        declaredCapabilityVersion: String(declared),
        registeredCapabilityVersion: String(registration.capabilityVersion),
      },
    );
  }
}

async function businessPeriodFor(
  client: PoolClient,
  tenantId: string,
  instant: string,
): Promise<string> {
  const result = await client.query<{ businessPeriod: string }>(
    `SELECT north_star_internal.inventory_business_period($1, $2)::text
       AS "businessPeriod"`,
    [tenantId, instant],
  );
  const period = result.rows[0]?.businessPeriod;
  if (!period) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      'tenant business period could not be resolved',
    );
  }
  return period;
}

async function assertPostingMasters(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  legalEntityId: string,
  movements: readonly PlannedMovement[],
  storedReturn: boolean,
  /** Parts merged away whose goods go on in this transaction. */
  carried: ReadonlyMap<string, string>,
  /** Goods put back: the same press lands them once their review is read again. */
  lands: boolean,
  /** Nobody types the day of a prepared slip. */
  prepared: boolean,
): Promise<{
  readonly trackingModes: ReadonlyMap<string, FollowedMode>;
  readonly followed: FollowedOf;
}> {
  const itemIds = [
    ...new Set(movements.map((movement) => movement.itemId)),
  ].toSorted();
  const items = await client.query<{
    archived: boolean;
    baseUnit: string;
    itemId: string;
  }>(
    `SELECT ${quoted(binding.item.recordIdColumn)}::text AS "itemId",
            ${quoted(binding.itemBaseUnitColumn)}::text AS "baseUnit",
            ${quoted(binding.item.archiveColumn)} IS NOT NULL AS archived
       FROM ${table(binding, binding.item)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.item.recordIdColumn)} = ANY($3::uuid[])
      ORDER BY ${quoted(binding.item.recordIdColumn)}
      FOR NO KEY UPDATE`,
    [context.tenantId, context.environmentId, itemIds],
  );
  // MERGE-RECORDS-1: stock never comes back under an item that was merged
  // away: it could not be issued, counted, merged or restored there.
  // Goods that come back are carried on to the part that stayed.
  const archivedItems = items.rows
    .filter((item) => item.archived && !carried.has(item.itemId))
    .map((item) => item.itemId);
  if (
    archivedItems.length &&
    (await mergedAway(client, storage, archivedItems, async (read) => {
      await resetModuleRole(client);
      const result = await read();
      await assumeModuleRole(client);
      return result;
    })) !== null
  ) {
    // The merge committed while this one waited for the item.
    if (lands) return stale();
    throw postingError(
      'INVENTORY_ITEM_MERGED',
      itemMergedSentence(await stockInBooks(client, legalEntityId)),
    );
  }
  const checkedItems = new Map(
    items.rows
      .filter(
        (item) => storedReturn || !item.archived || carried.has(item.itemId),
      )
      .map((item) => [item.itemId.toLowerCase(), item.baseUnit]),
  );
  // PARTS-2: how THIS company follows each item now, read behind the lock of the
  // item's row: whoever begins or ends takes it as well. Of a day before the
  // newest beginning or end nothing is posted, so now is the posting's day too.
  const { businessPeriod, recordedAt } = movements[0]!;
  const followed = await itemFollowed(
    client,
    storage,
    legalEntityId,
    items.rows.map((item) => item.itemId),
  );
  const trackingModes = new Map<string, FollowedMode>();
  for (const { itemId } of items.rows) {
    const { mode, firstDay, since } = followed(itemId);
    // What lay there on that day was restated: nothing slips in before it.
    if (firstDay !== null && businessPeriod < firstDay)
      throw postingError(
        'INVENTORY_FOLLOWED_LATER',
        `item ${itemId} is followed in another way since ${firstDay}, so nothing is posted for ${businessPeriod}`,
        {
          itemId,
          effectivePeriod: businessPeriod,
          firstDay,
          mode,
          ...(prepared && { prepared: 'slip' }),
        },
      );
    // A posting that took its moment before that row and waited for its lock.
    if (recordedBefore(recordedAt, since))
      throw postingError(
        'INVENTORY_RECORDED_AT_REGRESSION',
        `this posting records ${recordedAt}, and item ${itemId} is followed in another way since ${since!}`,
        { itemId },
      );
    trackingModes.set(itemId.toLowerCase(), mode);
  }
  const legal = await client.query<{ status: string }>(
    `SELECT ${quoted(binding.legalEntityStatusColumn)} AS status
       FROM ${table(binding, binding.legalEntity)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.legalEntity.recordIdColumn)} = $3
        AND ${quoted(binding.legalEntity.archiveColumn)} IS NULL`,
    [context.tenantId, context.environmentId, legalEntityId],
  );
  if (legal.rows[0]?.status !== binding.legalEntityActiveStatus) {
    throw postingError(
      'INVENTORY_LEGAL_ENTITY_INACTIVE',
      `legal entity ${legalEntityId} is not active`,
      { legalEntityId },
    );
  }
  const checkedLocations = new Set<string>();
  for (const movement of movements) {
    const baseUnit = checkedItems.get(movement.itemId);
    if (baseUnit === undefined) {
      throw postingError(
        'INVENTORY_ITEM_INACTIVE',
        `item ${movement.itemId} is missing or archived`,
        { itemId: movement.itemId },
      );
    }
    const expectedUnit = checkedItems.get(movement.itemId)!;
    if (expectedUnit !== movement.unitId) {
      throw postingError(
        'INVENTORY_ITEM_UNIT_MISMATCH',
        `item ${movement.itemId} posts in ${expectedUnit}, not ${movement.unitId}`,
        {
          expectedUnit,
          itemId: movement.itemId,
          requestedUnit: movement.unitId,
        },
      );
    }
    enforceTrackingNumber(movement, trackingModes.get(movement.itemId)!);
    if (!checkedLocations.has(movement.locationId)) {
      const location = await client.query<{ present: boolean }>(
        `SELECT true AS present
           FROM ${table(binding, binding.location)}
          WHERE tenant_id = $1 AND environment_id = $2
            AND ${quoted(binding.location.recordIdColumn)} = $3
            ${storedReturn ? 'FOR SHARE' : 'AND ' + quoted(binding.location.archiveColumn) + ' IS NULL'}`,
        [context.tenantId, context.environmentId, movement.locationId],
      );
      if (!location.rows[0]?.present) {
        throw postingError(
          'INVENTORY_LOCATION_INACTIVE',
          `location ${movement.locationId} is missing or archived`,
          { locationId: movement.locationId },
        );
      }
      checkedLocations.add(movement.locationId);
    }
  }
  if (binding.tracking) {
    await enforceTrackingHistory(
      client,
      binding,
      binding.tracking,
      context,
      legalEntityId,
      followed,
      trackingModes,
    );
    // LOT-SERIAL-1 (ruling d): THE DOOR. No movement carrying a tracking
    // number posts in a company whose owner has not turned on "Track lots and
    // serial numbers" (migration 0244).
    if (movements.some((movement) => movement.trackingNumber !== null)) {
      const open = await client.query<{ enabled: boolean }>(
        'SELECT north_star_internal.stock_tracking_enabled($1::uuid) AS enabled',
        [legalEntityId],
      );
      if (open.rows[0]?.enabled !== true)
        throw postingError(
          'INVENTORY_TRACKING_SWITCH_OFF',
          `${STOCK_TRACKING_SETTING.label} is off for this company, so no movement may carry a lot or serial number`,
          { legalEntityId },
        );
    }
  }
  return { trackingModes, followed };
}

/**
 * LOT-SERIAL-1 (review defect 1): fail closed when an item's history and its
 * current mode disagree. The item write path refuses a mode change once the
 * item has stock history; this is the kernel's own check that nothing got
 * past it: an untracked item with a numbered movement anywhere, or a tracked
 * item with an unnumbered one, posts nothing. Read under the item row locks.
 *
 * PARTS-2: of this company alone, and recorded since the newest beginning or
 * end there: what moved before it moved under the answer of before.
 *
 * ONE earlier movement answers for all of them (LOT-SERIAL-2): every posting
 * of the item passes here first, so its history is all numbered or all not.
 * The lookup stops at the first row of the movement's own item index and never
 * reads the item's whole history. A batch-to-unit change leaves every number
 * in place, so only the item write path can refuse that one.
 */
async function enforceTrackingHistory(
  client: PoolClient,
  binding: PostingStorageBinding,
  tracking: TrackingBinding,
  context: TrustedRequestContext,
  company: string,
  followed: FollowedOf,
  modes: ReadonlyMap<string, FollowedMode>,
): Promise<void> {
  const itemIds = [...modes.keys()].toSorted();
  if (itemIds.length === 0) return;
  const item = quoted(
    requiredField(binding.movement, 'inventory_movement_item_id').name,
  );
  const number = quoted(tracking.movementTrackingColumn);
  const history = await client.query<{
    itemId: string;
    numbered: boolean | null;
  }>(
    `SELECT ids.item_id::text AS "itemId",
            (SELECT movement.${number} IS NOT NULL
               FROM ${table(binding, binding.movement)} AS movement
              WHERE movement.tenant_id = $1 AND movement.environment_id = $2
                AND movement.${quoted(binding.movement.legalEntityColumn!)} = $5
                AND movement.${item} = ids.item_id
                AND (ids.since IS NULL OR movement.${quoted(binding.moves.recordedAt)} > ids.since)
              LIMIT 1) AS numbered
       FROM unnest($3::uuid[], $4::timestamptz[]) AS ids(item_id, since)`,
    [
      context.tenantId,
      context.environmentId,
      itemIds,
      itemIds.map((itemId) => followed(itemId).since),
      company,
    ],
  );
  for (const row of history.rows) {
    const mode = modes.get(row.itemId)!;
    if (row.numbered !== null && row.numbered !== (mode !== 'none'))
      throw postingError(
        'INVENTORY_TRACKING_HISTORY_MISMATCH',
        mode === 'none'
          ? `item ${row.itemId} has stock with tracking numbers but now reads as not tracked`
          : `item ${row.itemId} has stock without tracking numbers but now reads as tracked by ${mode}`,
        { itemId: row.itemId, mode },
      );
  }
}

/**
 * LOT-SERIAL-1 (ADR-0016 v2). The kernel's own refusals of the tracking
 * member, against the item's mode read under its row lock: an untracked item
 * refuses a number, a tracked item requires one, and a unit-tracked number
 * moves exactly one unit per movement.
 */
function enforceTrackingNumber(
  movement: PlannedMovement,
  mode: FollowedMode,
): void {
  if (mode === 'none') {
    if (movement.trackingNumber !== null)
      throw postingError(
        'INVENTORY_TRACKING_NUMBER_NOT_TRACKED',
        `item ${movement.itemId} is not tracked, so its stock carries no tracking number`,
        { itemId: movement.itemId },
      );
    return;
  }
  if (movement.trackingNumber === null)
    throw postingError(
      'INVENTORY_TRACKING_NUMBER_REQUIRED',
      `item ${movement.itemId} is tracked by ${mode}, so every movement names its tracking number`,
      { itemId: movement.itemId, mode },
    );
  // A count that finds a serial where the ledger has it moves nothing.
  const counting =
    movement.postingRole === 'count' || movement.postingRole === 'correction';
  if (
    mode === 'unit' &&
    absolute(movement.quantityScaled) !== SCALED_ONE &&
    !(counting && movement.quantityScaled === 0n)
  )
    throw postingError(
      'INVENTORY_TRACKING_UNIT_QUANTITY',
      `item ${movement.itemId} is tracked by unit, so each tracking number moves exactly one`,
      {
        itemId: movement.itemId,
        quantityDelta: movement.quantityDelta,
        trackingNumber: movement.trackingNumber,
      },
    );
}

const SCALED_ONE = decimalToScaled('1', 'one');

/**
 * LOT-SERIAL-1 (ruling c). A transfer's two legs tie on every order key up to
 * `sourceLine`, where `n:in` sorts before `n:out`, so a serial moving between
 * places would count as on hand twice. For the on-hand-once bound only, the
 * out leg of a line counts before its in leg; the frozen seven-key order
 * (`compareInventoryMovementOrderEntries`) is unchanged everywhere else.
 */
function compareTrackedUnitEntries(
  left: InventoryMovementOrderEntryV1,
  right: InventoryMovementOrderEntryV1,
): number {
  const outFirst = (entry: InventoryMovementOrderEntryV1) => ({
    ...entry,
    sourceLine: entry.sourceLine.replace(/:(in|out)$/u, (_, side) =>
      side === 'out' ? ':0out' : ':1in',
    ),
  });
  return compareInventoryMovementOrderEntries(outFirst(left), outFirst(right));
}

/**
 * LOT-SERIAL-1 (ADR-0016 v2). A unit-tracked number is on hand at most once
 * across every place of the company, at every point of its history: a serial
 * received twice, or received at a second place while still on hand at the
 * first, refuses. The per-place negative check already refuses a serial
 * shipped twice. Runs under the item row locks, which every posting of the
 * item takes, so two sessions cannot both pass.
 */
async function enforceTrackedUnits(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  legalEntityId: string,
  movements: readonly PlannedMovement[],
  modes: ReadonlyMap<string, FollowedMode>,
  followed: FollowedOf,
): Promise<void> {
  if (!binding.tracking) return;
  const tracked = movements.filter(
    (movement) =>
      movement.trackingNumber !== null && modes.get(movement.itemId) === 'unit',
  );
  const grouped = Map.groupBy(
    tracked,
    (movement) => `${movement.itemId}\u001f${movement.trackingNumber!}`,
  );
  if (!grouped.size) return;
  const units = [...grouped.values()];
  const itemColumn = quoted(binding.moves.item);
  const numberColumn = quoted(binding.tracking.movementTrackingColumn);
  const read = await client.query<{
    asked: string;
    effectiveAt: string;
    movementId: string;
    postingRole: string;
    quantityDelta: string;
    recordedAt: string;
    sourceId: string;
    sourceLine: string;
    sourceType: string;
  }>(
    `SELECT asked.ordinality::text AS asked, persisted.*
         FROM ${askedRows(table(binding, binding.movement), 4)}
        CROSS JOIN LATERAL (
       SELECT to_char(${quoted(binding.moves.effectiveAt)} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "effectiveAt",
              to_char(${quoted(binding.moves.recordedAt)} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "recordedAt",
              ${quoted(binding.moves.sourceType)} AS "sourceType",
              ${quoted(binding.moves.sourceId)} AS "sourceId",
              ${quoted(requiredField(binding.movement, 'inventory_movement_source_line').name)} AS "sourceLine",
              ${quoted(requiredField(binding.movement, 'inventory_movement_posting_role').name)} AS "postingRole",
              ${quoted(binding.movement.recordIdColumn)}::text AS "movementId",
              ${quoted(binding.moves.quantity)}::text AS "quantityDelta"
         FROM ${table(binding, binding.movement)} AS movement
        WHERE movement.tenant_id = $1 AND movement.environment_id = $2
          AND movement.${quoted(binding.movement.legalEntityColumn!)} = $3
          AND movement.${itemColumn} = asked.${itemColumn}
          AND movement.${numberColumn} = asked.${numberColumn}
          AND movement.${quoted(binding.movement.archiveColumn)} IS NULL
        OFFSET 0) persisted`,
    [
      context.tenantId,
      context.environmentId,
      legalEntityId,
      JSON.stringify(
        units.map(([unit]) => ({
          [binding.moves.item]: unit!.itemId,
          [binding.tracking!.movementTrackingColumn]: unit!.trackingNumber,
        })),
      ),
    ],
  );
  const persistedOf = byQuestion(read.rows);
  for (const [question, unitMovements] of units.entries()) {
    const unit = unitMovements[0]!;
    // PARTS-2: under another answer the same letters were no piece but a batch,
    // or stood for another time. What is left of that counts; its way does not.
    const { since } = followed(unit.itemId);
    const { true: earlier = [], false: persisted = [] } = Object.groupBy(
      persistedOf(question),
      (row) =>
        String(recordedBefore(row.recordedAt, since)) as 'true' | 'false',
    );
    const ordered = [
      ...persisted.map((row) => ({
        ...row,
        quantityScaled: databaseDecimalToScaled(row.quantityDelta),
      })),
      ...unitMovements.map((movement) => ({
        effectiveAt: movement.effectiveAt,
        movementId: movement.movementId,
        postingRole: movementPostingRole(binding, movement.postingRole),
        quantityDelta: movement.quantityDelta,
        quantityScaled: movement.quantityScaled,
        recordedAt: movement.recordedAt,
        sourceId: movement.sourceId,
        sourceLine: movement.sourceLine,
        sourceType: movement.sourceType,
      })),
    ].toSorted(compareTrackedUnitEntries);
    let onHand = earlier.reduce(
      (sum, row) => sum + databaseDecimalToScaled(row.quantityDelta),
      0n,
    );
    for (const movement of ordered) {
      onHand += movement.quantityScaled;
      if (onHand <= SCALED_ONE) continue;
      throw postingError(
        'INVENTORY_TRACKING_UNIT_DUPLICATE',
        `tracking number ${unit.trackingNumber!} of item ${unit.itemId} would be on hand more than once`,
        {
          itemId: unit.itemId,
          movementId: movement.movementId,
          trackingNumber: unit.trackingNumber!,
        },
      );
    }
  }
}

function enforceReasonAndApproval(
  configuration: InventoryPostingConfiguration,
  actor: ResolvedActorAttribution,
  posting: ParsedPosting,
): void {
  if (isDocumentPosting(posting) || isUnitTransfer(posting)) return; // Declared stock operations spend their own reviewed grant.
  // What is carried on follows a return that was admitted by its own rules.
  if (isMerge(posting) && posting.merge.carry) return;
  const { command } = posting;
  const postingRole =
    isReceiptPosting(posting) || posting.postingRole === 'shipment'
      ? posting.command.kind === 'initial'
        ? 'adjustment'
        : 'correction'
      : posting.postingRole;
  const reason = configuration.reasonRequirements[postingRole];
  if (
    command.reason.code.trim().length === 0 ||
    (reason === 'codeAndNarrative' &&
      (command.reason.narrative === null ||
        command.reason.narrative.trim().length === 0))
  ) {
    const code =
      postingRole === 'adjustment'
        ? 'INVENTORY_ADJUSTMENT_REASON_REQUIRED'
        : postingRole === 'transfer'
          ? 'INVENTORY_TRANSFER_REASON_REQUIRED'
          : 'INVENTORY_COUNT_REASON_REQUIRED';
    throw postingError(code, `${postingRole} requires ${reason}`);
  }
  const threshold = configuration.approvalThresholds[postingRole];
  if (threshold === null) return;
  const scaledThreshold = decimalToScaled(threshold, 'approval threshold');
  const exceeds =
    posting.postingRole === 'adjustment' ||
    isReceiptPosting(posting) ||
    posting.postingRole === 'shipment'
      ? posting.command.lines.some(
          (line) =>
            absolute(decimalToScaled(line.quantityDelta, 'quantity')) >
            scaledThreshold,
        )
      : posting.postingRole === 'transfer'
        ? posting.command.lines.some(
            (line) =>
              decimalToScaled(line.quantity, 'quantity') > scaledThreshold,
          )
        : posting.command.lines.some(
            (line) =>
              absolute(
                decimalToScaled(line.varianceQuantity, 'varianceQuantity'),
              ) > scaledThreshold,
          );
  if (exceeds && actor.approvingHumanId === null) {
    const code =
      postingRole === 'adjustment'
        ? 'INVENTORY_ADJUSTMENT_APPROVAL_REQUIRED'
        : postingRole === 'transfer'
          ? 'INVENTORY_TRANSFER_APPROVAL_REQUIRED'
          : 'INVENTORY_COUNT_APPROVAL_REQUIRED';
    throw postingError(
      code,
      `${postingRole} exceeds approval threshold ${threshold}`,
      { threshold },
    );
  }
}

/**
 * SHOP-STOCK-1: the refusal of `enforceBackdate`, with what its sentence needs
 * beside the days: the first day still open where the limit alone would name a
 * closed one, and that nobody types the day of a prepared slip.
 */
async function sayLateStock(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  legalEntityId: string,
  configuration: InventoryPostingConfiguration,
  effectivePeriod: string,
  recordedPeriod: string,
  prepared: boolean,
): Promise<void> {
  const days = configuration.maximumBackdateDays;
  if (dateOrdinal(recordedPeriod) - dateOrdinal(effectivePeriod) <= days)
    return;
  const { rows } = await client.query<{ open: string | null }>(
    `SELECT greatest(
              (SELECT max(north_star_internal.inventory_business_period($1,${quoted(binding.periodLockClosedThroughColumn)}+interval '1 millisecond'))
                 FROM ${table(binding, binding.periodLock)}
                WHERE tenant_id=$1 AND environment_id=$2 AND ${quoted(binding.periodLock.legalEntityColumn!)}=$3
                  AND ${quoted(binding.periodLock.archiveColumn)} IS NULL),
              north_star_internal.stock_books_closed_through($3)+1)::text AS open`,
    [context.tenantId, context.environmentId, legalEntityId],
  );
  const open = rows[0]!.open;
  const closed =
    open !== null && dateOrdinal(recordedPeriod) - dateOrdinal(open) < days;
  if (closed || prepared)
    throw postingError(
      'INVENTORY_BACKDATE_LIMIT_EXCEEDED',
      `effective period ${effectivePeriod} exceeds the ${String(days)} day backdate window`,
      {
        effectivePeriod,
        recordedPeriod,
        ...(closed && { openFrom: open }),
        ...(prepared && { prepared: 'slip' }),
      },
    );
}

function enforceBackdate(
  configuration: InventoryPostingConfiguration,
  effectivePeriod: string,
  recordedPeriod: string,
): void {
  const effective = dateOrdinal(effectivePeriod);
  const recorded = dateOrdinal(recordedPeriod);
  if (recorded - effective > configuration.maximumBackdateDays) {
    throw postingError(
      'INVENTORY_BACKDATE_LIMIT_EXCEEDED',
      `effective period ${effectivePeriod} exceeds the ${String(configuration.maximumBackdateDays)} day backdate window`,
      { effectivePeriod, recordedPeriod },
    );
  }
}

/**
 * POSTING-FORWARD-DATE (ADR-0018, amendment 2026-09-30). No family commits an
 * effective tenant business day after the recorded one: zero days of slack,
 * compared by day and never by instant, so a later instant of the recorded day
 * is admitted. Both periods are `inventory_business_period` values -- the
 * tenant's declared zone and boundary -- never the UTC date of either instant.
 * Receipts and shipments keep the codes, messages and details their own checks
 * refused with before the rule was shared; every other family refuses by the
 * one inventory code.
 */
function enforceForwardDate(
  postingRole: ParsedPosting['postingRole'],
  effectivePeriod: string,
  recordedPeriod: string,
): void {
  const effective = dateOrdinal(effectivePeriod);
  const recorded = dateOrdinal(recordedPeriod);
  if (effective <= recorded) return;
  if (postingRole === 'receipt' || postingRole === 'supplierReturn') {
    throw postingError(
      'RECEIPT_FORWARD_DATE_REFUSED',
      'Receipts cannot be posted after the current tenant business day',
      { effectivePeriod, recordedPeriod, maximumForwardDateDays: '0' },
    );
  }
  if (postingRole === 'shipment') {
    throw postingError(
      'FULFILLMENT_SHIPMENT_INVALID',
      'Shipments cannot be posted after the current tenant business day',
    );
  }
  throw postingError(
    'INVENTORY_FORWARD_DATE_REFUSED',
    `effective period ${effectivePeriod} is after the recorded business day ${recordedPeriod}`,
    { effectivePeriod, recordedPeriod, maximumForwardDateDays: '0' },
  );
}

async function enforcePeriodLock(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  legalEntityId: string,
  effectiveAt: string,
): Promise<void> {
  const result = await client.query<{ closedThrough: Date | null }>(
    `SELECT ${quoted(binding.periodLockClosedThroughColumn)} AS "closedThrough"
       FROM ${table(binding, binding.periodLock)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.periodLock.legalEntityColumn!)} = $3
        AND ${quoted(binding.periodLock.archiveColumn)} IS NULL
      FOR NO KEY UPDATE`,
    [context.tenantId, context.environmentId, legalEntityId],
  );
  if (result.rows.length !== 1) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      'period-lock scope did not resolve exactly one row',
    );
  }
  const closedThrough = result.rows[0]!.closedThrough;
  if (closedThrough && Date.parse(effectiveAt) <= closedThrough.getTime()) {
    const lock = closedThrough.toISOString();
    // LOST-SAYS-1: the day a person reads is the company's own.
    // Whatever happens to that read, this is still the refusal.
    const calendar = await asRuntime(client, async () =>
      calendarAt(
        closedThrough,
        await daySpans(client, legalEntityId),
        await companyAccountHorizon(client, legalEntityId),
      ),
    ).catch(() => null);
    throw postingError(
      'INVENTORY_PERIOD_CLOSED',
      `effectiveAt ${effectiveAt} is at or before closedThrough ${lock}`,
      {
        closedThrough: lock,
        ...(calendar && {
          closedThroughWords: closedThroughWords(
            lock,
            calendar.zone,
            calendar.boundary,
          ),
        }),
        effectiveAt,
        legalEntityId,
      },
    );
  }
}

/** WAITING-STOCK-1: what leaves each place in all, of the movements posted. */
function leavingStock(movements: readonly PlannedMovement[]) {
  return [
    ...Map.groupBy(movements, (m) =>
      lineStockHoldIdentityKey(m.itemId, m.locationId),
    ).values(),
  ].map((moved) => ({
    item: moved[0]!.itemId,
    location: moved[0]!.locationId,
    quantity: -moved.reduce(
      (sum, m) => sum + fulfillmentQuantity(m.quantityDelta),
      0n,
    ),
  }));
}

async function enforceNegativeStock(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  legalEntityId: string,
  configuration: InventoryPostingConfiguration,
  movements: readonly PlannedMovement[],
  shipment: {
    readonly binding: FulfillmentBinding;
    readonly command: DerivedShipmentCommand;
  } | null = null,
  holdRelief: ReadonlyMap<string, bigint> = new Map(),
  /** LOT-TRACE-1: what is held in the company, where anything is. */
  holds: HeldHere | null = null,
): Promise<boolean> {
  let flagged = false;
  const grouped = Map.groupBy(
    movements,
    (movement) => `${movement.itemId}\u001f${movement.locationId}`,
  );
  // Read for many stocks at once and judged one by one, in the order in which
  // they were always judged: the first that fails is the one that is named.
  const stocks = together([...grouped.values()]).map((part) =>
    part.map((identityMovements) => ({
      identityMovements,
      identity: identityMovements[0]!,
    })),
  );
  const shipped =
    shipment && Map.groupBy(shipment.command.lines, (line) => line.itemId);
  const selectedOf =
    shipment &&
    (await fulfillmentRowsForPosting(
      client,
      shipment.binding,
      context,
      legalEntityId,
      shipment.command.lines.map((line) => line.reservationId),
    ));
  const reservations = shipment?.binding ?? binding.holds;
  const heldOf =
    reservations &&
    (await lockReservedStocks(
      client,
      reservations,
      context,
      legalEntityId,
      [...grouped.values()].map(([identity]) => identity!),
    ));
  for (const part of stocks) {
    const identities = part.map(({ identity }) => identity);
    const read = await client.query<{
      asked: string;
      effectiveAt: string;
      movementId: string;
      postingRole: string;
      quantityDelta: string;
      recordedAt: string;
      sourceId: string;
      sourceLine: string;
      sourceType: string;
      trackingNumber: string | null;
    }>(
      `SELECT asked.ordinality::text AS asked, persisted.*
         FROM ${askedRows(table(binding, binding.movement), 4)}
        CROSS JOIN LATERAL (
       SELECT to_char(${quoted(requiredField(binding.movement, 'inventory_movement_effective_at').name)} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "effectiveAt",
              to_char(${quoted(requiredField(binding.movement, 'inventory_movement_recorded_at').name)} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "recordedAt",
              ${quoted(requiredField(binding.movement, 'inventory_movement_source_type').name)} AS "sourceType",
              ${quoted(requiredField(binding.movement, 'inventory_movement_source_id').name)} AS "sourceId",
              ${quoted(requiredField(binding.movement, 'inventory_movement_source_line').name)} AS "sourceLine",
              ${quoted(requiredField(binding.movement, 'inventory_movement_posting_role').name)} AS "postingRole",
              ${quoted(binding.movement.recordIdColumn)}::text AS "movementId",
              ${quoted(requiredField(binding.movement, 'inventory_movement_quantity_delta').name)}::text AS "quantityDelta",
              ${binding.tracking ? quoted(binding.tracking.movementTrackingColumn) : 'NULL::text'} AS "trackingNumber"
         FROM ${table(binding, binding.movement)} AS movement
        WHERE movement.tenant_id = $1 AND movement.environment_id = $2
          AND movement.${quoted(binding.movement.legalEntityColumn!)} = $3
          AND movement.${quoted(binding.moves.item)} = asked.${quoted(binding.moves.item)}
          AND movement.${quoted(binding.moves.place)} = asked.${quoted(binding.moves.place)}
          AND movement.${quoted(binding.movement.archiveColumn)} IS NULL
        OFFSET 0) persisted`,
      [
        context.tenantId,
        context.environmentId,
        legalEntityId,
        askedStocks(binding, identities),
      ],
    );
    const persistedOf = byQuestion(read.rows);
    for (const [question, { identity, identityMovements }] of part.entries()) {
      const persisted = { rows: persistedOf(question) };
      // posting-kernel-admission, `5g3-prog` A3. THE MONOTONIC FLOOR ON
      // `recordedAt`, per stock identity, under the locks this posting already
      // holds.
      //
      // SCOPE, NARROWED ON ROUND-3 REVIEW AND NOT TO BE RESTATED MORE STRONGLY:
      // this runs on the path that APPENDS movements. `findNaturalReplay`
      // returns above it, so a request that matches an already-accepted natural
      // effect is not floored. That is deliberate and harmless rather than a
      // hole: such a request appends no movement, and `persistAdditionalReceipt`
      // stores the REPLAYED result -- whose `recordedAt` is the instant the
      // original posting recorded -- so the regressed sample reaches no row.
      // The invariant this enforces is therefore: BEFORE APPENDING, the sampled
      // instant is at least the newest already persisted for every affected
      // identity. The 23505 raced-replay branch is below this check and does
      // pass it.
      //
      // `recordedAt` is sampled once per posting from a WALL CLOCK, and
      // `AGENTS.md` section 7 records that this machine steps its clock backward
      // ~2s under CPU load. The comparator orders by `effectiveAt` FIRST and only
      // then by `recordedAt`, so a backward step is invisible to the negative
      // check below: a +10 recorded at 10:00 with an earlier effective time and a
      // -5 recorded at 09:00 with a later effective time sort as (+10, -5) and
      // never project a negative prefix. Admission is satisfied -- and yet an
      // as-of read whose recorded-time horizon falls between 09:00 and 10:00 sees
      // ONLY the -5 and returns a negative balance, under a policy that refuses
      // negative stock. The kernel would have published a balance it never
      // admitted, which is silent until someone reads history.
      //
      // REFUSED rather than clamped, and the alternative was real: the review
      // sanctioned either. Clamping the sample up to the floor keeps the posting
      // alive and removes the window too, but it stores an instant the clock
      // never produced -- a falsified fact in the trust substrate and in every
      // receipt derived from it. This platform refuses rather than rewrites
      // business data, and a clock that ran backward is an environment fault an
      // operator needs to SEE. The cost is stated in the packet record: a
      // posting can fail on a machine whose clock regresses.
      //
      // EQUALITY IS ADMITTED, and that is load-bearing rather than incidental --
      // two postings inside one clock tick, and every test with a fixed instant
      // authority, record the same instant. Only a STRICTLY earlier instant
      // refuses; the remaining tuple fields order the tie deterministically.
      //
      // Both sides are fixed-width canonical UTC (`YYYY-MM-DDTHH:MM:SS.mmmZ`), so
      // lexicographic order is chronological order -- the same property the
      // comparator already depends on. No extra query: the persisted rows are the
      // ones already read for the negative check.
      const plannedRecordedAt = identityMovements
        .map((movement) => movement.recordedAt)
        .toSorted()[0]!;
      const recordedAtFloor = persisted.rows
        .map((row) => row.recordedAt)
        .toSorted()
        .at(-1);
      if (
        recordedAtFloor !== undefined &&
        plannedRecordedAt < recordedAtFloor
      ) {
        throw postingError(
          'INVENTORY_RECORDED_AT_REGRESSION',
          `this posting records ${plannedRecordedAt}, earlier than ${recordedAtFloor} already recorded for the same stock identity, so an as-of read between the two could show a balance this posting never admitted`,
          {
            itemId: identity.itemId,
            locationId: identity.locationId,
            plannedRecordedAt,
            recordedAtFloor,
          },
        );
      }
      const ordered = [
        ...persisted.rows.map((row) => ({
          ...row,
          quantityScaled: databaseDecimalToScaled(row.quantityDelta),
        })),
        ...identityMovements.map((movement) => ({
          effectiveAt: movement.effectiveAt,
          movementId: movement.movementId,
          postingRole: movementPostingRole(binding, movement.postingRole),
          quantityDelta: movement.quantityDelta,
          quantityScaled: movement.quantityScaled,
          recordedAt: movement.recordedAt,
          sourceId: movement.sourceId,
          sourceLine: movement.sourceLine,
          sourceType: movement.sourceType,
          trackingNumber: movement.trackingNumber,
        })),
      ].toSorted(compareInventoryMovementOrderEntries);
      // LOT-SERIAL-1 (ADR-0016 v2): the projection runs per full stock identity,
      // tracking number included (a v1 movement's member is "Not tracked"). A
      // tracked identity refuses a negative prefix whatever the company's dial
      // says: that is how issuing a lot that is not there, or shipping a serial
      // twice, refuses in the kernel.
      // ASKED-SHORT-1: what this posting asks for of one item at one place.
      const wanted = -identityMovements.reduce(
        (sum, { quantityScaled }) => sum + quantityScaled,
        0n,
      );
      const missing = (refusal: InventoryPostingError, by: bigint) =>
        wanted > 0n && by > 0n
          ? toldShort(refusal, {
              asking: {
                entityId: binding.transaction.entityId,
                recordId: identity.sourceId,
              },
              thing: {
                entityId: binding.item.entityId,
                recordId: identity.itemId,
              },
              place: {
                entityId: binding.location.entityId,
                recordId: identity.locationId,
              },
              asked: scaledToDecimal(wanted),
              short: scaledToDecimal(by < wanted ? by : wanted),
              // Checked before: it is the unit the item is counted in.
              unit: identity.unitId,
            })
          : refusal;
      const projected = new Map<string | null, bigint>();
      for (const movement of ordered) {
        const member = movement.trackingNumber ?? null;
        const balance = (projected.get(member) ?? 0n) + movement.quantityScaled;
        projected.set(member, balance);
        if (balance >= 0n) continue;
        if (member !== null || configuration.negativeStock === 'reject') {
          throw missing(
            postingError(
              'INVENTORY_STOCK_NEGATIVE',
              `movement ${movement.movementId} projects stock below zero`,
              {
                itemId: identity.itemId,
                locationId: identity.locationId,
                movementId: movement.movementId,
                projectedBalance: scaledToDecimal(balance),
                ...(member === null ? {} : { trackingNumber: member }),
              },
            ),
            -balance,
          );
        }
        if (configuration.negativeStock === 'allowWithFlag') flagged = true;
      }
      if (heldOf) {
        // What is held now, with this posting's own part still in it.
        const reserved = { total: 0n, byNumber: new Map<string, bigint>() };
        for (const { remaining, number } of heldOf(identity)) {
          if (remaining < 0n)
            throw postingError(
              'FULFILLMENT_RESERVATION_STATE_CONFLICT',
              'Reservation history reconstructs a negative remaining quantity',
            );
          reserved.total += remaining;
          // LOT-SERIAL-2: of the total, what is held under one number each.
          if (number !== null)
            reserved.byNumber.set(
              number,
              (reserved.byNumber.get(number) ?? 0n) + remaining,
            );
        }
        const reservedBefore = reserved.total;
        const heldByNumber = new Map(reserved.byNumber);
        // CUSTOM-RESERVATION-SOURCE-1: the posting record's own holds of what
        // this slip posts are relief, as a shipment's selected reservation is.
        let relief =
          holdRelief.get(
            lineStockHoldIdentityKey(identity.itemId, identity.locationId),
          ) ?? 0n;
        if (shipment) {
          for (const line of shipment.command.locationId === identity.locationId
            ? (shipped?.get(identity.itemId) ?? [])
            : []) {
            const selected = selectedOf!(line.reservationId);
            const released =
              selected[
                fulfillmentColumn(
                  shipment.binding.reservation,
                  'reservation_state',
                )
              ] ===
              fulfillmentOption(
                shipment.binding.reservation,
                'reservation_state',
                'released',
              );
            if (!released) {
              const taken = -fulfillmentQuantity(line.quantityDelta);
              relief += taken;
              const held = heldNumberOf(shipment.binding, selected);
              if (held !== null)
                heldByNumber.set(held, (heldByNumber.get(held) ?? 0n) - taken);
            }
          }
        }
        // LOT-SERIAL-2: stock held by number is that number's stock. A posting
        // that takes a held lot or serial for something else refuses even when
        // the item as a whole has enough.
        for (const [number, held] of heldByNumber) {
          const left = projected.get(number) ?? 0n;
          if (held <= 0n || left >= held) continue;
          throw postingError(
            'FULFILLMENT_RESERVATION_SHORTAGE',
            `Number ${number} is held by a live reservation`,
            {
              itemId: identity.itemId,
              locationId: identity.locationId,
              trackingNumber: number,
              onHandAfter: scaledToDecimal(left),
              reservedAfter: scaledToDecimal(held),
            },
          );
        }
        const finalOnHand = ordered.reduce(
          (sum, movement) => sum + movement.quantityScaled,
          0n,
        );
        const reservedAfter = reservedBefore - relief;
        if (
          reservedAfter < 0n ||
          (reservedAfter > 0n && finalOnHand < reservedAfter)
        )
          throw missing(
            postingError(
              'FULFILLMENT_RESERVATION_SHORTAGE',
              'Stock-reducing posting would consume inventory held by live reservations',
              {
                itemId: identity.itemId,
                locationId: identity.locationId,
                onHandAfter: scaledToDecimal(finalOnHand),
                reservedAfter: scaledToDecimal(reservedAfter),
              },
            ),
            reservedAfter - finalOnHand,
          );
        // LOT-TRACE-1: held stock covers no reservation, or what is left for one
        // could never be delivered and nobody would be told. A posting is refused
        // only where it makes that worse: the reserved goods themselves leave.
        if (holds && reservedAfter > 0n) {
          const uncovered = (
            onHand: ReadonlyMap<string | null, bigint>,
            total: bigint,
            byNumber: ReadonlyMap<string, bigint>,
          ) => {
            let cover = 0n;
            let needed = total;
            for (const [number, quantity] of onHand)
              if (!holds.held(identity.itemId, identity.locationId, number))
                cover += quantity;
            for (const [number, kept] of byNumber)
              if (holds.held(identity.itemId, identity.locationId, number))
                needed -= kept;
            return needed > cover ? needed - cover : 0n;
          };
          const before = new Map(projected);
          for (const { trackingNumber, quantityScaled } of identityMovements)
            before.set(
              trackingNumber ?? null,
              (before.get(trackingNumber ?? null) ?? 0n) - quantityScaled,
            );
          const missing = uncovered(projected, reservedAfter, heldByNumber);
          if (missing > uncovered(before, reservedBefore, reserved.byNumber))
            throw postingError(
              'FULFILLMENT_RESERVATION_SHORTAGE',
              `Some of the stock at this place is held and cannot be delivered, and what is not held is reserved: ${scaledToDecimal(missing)} would be missing for a reservation`,
              {
                itemId: identity.itemId,
                locationId: identity.locationId,
                onHandAfter: scaledToDecimal(finalOnHand),
                reservedAfter: scaledToDecimal(reservedAfter),
                held: 'true',
              },
            );
        }
      }
    }
  }
  return flagged;
}

async function fulfillmentRowsForPosting(
  client: PoolClient,
  binding: FulfillmentBinding,
  context: TrustedRequestContext,
  legalEntityId: string,
  recordIds: readonly string[],
): Promise<(recordId: string) => Record<string, unknown>> {
  const { rows } = await client.query<Record<string, unknown>>(
    `SELECT * FROM ${fulfillmentTable(binding.reservation)}
      WHERE tenant_id=$1 AND environment_id=$2
        AND ${quoteFulfillmentIdentifier(binding.reservation.legalEntity!.column)}=$3
        AND record_id=ANY($4::uuid[])`,
    [context.tenantId, context.environmentId, legalEntityId, recordIds],
  );
  const byId = new Map(rows.map((row) => [String(row.record_id), row]));
  return (recordId) => {
    const row = byId.get(recordId.toLowerCase());
    if (!row)
      throw postingError(
        'FULFILLMENT_RESERVATION_STATE_CONFLICT',
        'Selected reservation is missing',
      );
    return row;
  };
}

/**
 * PUR-2a, round 8. A single COLUMN PROOF: a comparison that was executed, and
 * the name of the column it was executed on. The two are one value on purpose.
 *
 * Round 7's mechanism took the compared columns as a hand-written `string[]`
 * standing beside the comparisons, and round 8 showed what that buys: deleting
 * a comparison and leaving its name behind still passed, so the guard
 * authenticated an allowlist rather than a verification. A proof cannot be
 * produced without evaluating something, and it cannot be evaluated without
 * naming the column, so a dropped comparison drops its coverage with it.
 */
interface PersistedColumnProof {
  readonly column: string;
  readonly held: boolean;
  readonly reason: string;
}

/**
 * The verifier compared the persisted value against an expectation it derived
 * independently of the writer -- from the command, from the family binding, or
 * from a value the kernel computed before the write.
 */
function verified(
  column: string,
  held: boolean,
  reason: string,
): PersistedColumnProof {
  return Object.freeze({ column, held, reason });
}

/**
 * The verifier proved the persisted value is IDENTICAL to the one the row
 * carried before the posting wrote anything -- the snapshot being taken under
 * the same row lock the writer holds.
 *
 * This is the proof for a column the posting does not write, and it is
 * self-enforcing in the direction that matters: a column the writer DOES write
 * cannot be quietly reclassified as preserved, because the write makes the
 * comparison fail and the posting refuses.
 */
function preserved(
  column: string,
  prior: Readonly<Record<string, unknown>>,
  current: Readonly<Record<string, unknown>>,
  reason: string,
): PersistedColumnProof {
  return verified(
    column,
    Object.hasOwn(prior, column) &&
      Object.hasOwn(current, column) &&
      JSON.stringify(prior[column] ?? null) ===
        JSON.stringify(current[column] ?? null),
    reason,
  );
}

/**
 * STOCK-COUNTS. The physical columns of fields a release MAY declare, named by
 * explicit local id -- never every field the binding holds, which would derive
 * a proof list from the row it proves. A release that does not declare a field
 * has no such column; a column the row carries and no proof covers is refused
 * by `assertPersistedRowVerified`.
 */
function declaredColumns(
  entity: EntityBinding,
  localIds: readonly string[],
): string[] {
  return localIds.flatMap((localId) => {
    const field = entity.fields.get(localId);
    return field ? [field.name] : [];
  });
}

/**
 * STOCK-COUNTS, review round 1 (C6). A row as each column's exact JSON text,
 * for a preservation proof: a numeric(38,18) read through `to_jsonb` arrives
 * as a JavaScript number, and 1.000000000000000001 and ...002 are one number.
 * The keys are the row's columns, so the coverage equality reads them as
 * before; each value is the column's jsonb text, compared as a string.
 */
function exactRowSql(alias: string): string {
  return `(SELECT jsonb_object_agg(exact_column.key, exact_column.value::text) FROM jsonb_each(to_jsonb(${alias})) AS exact_column)`;
}

function preservedColumns(
  prior: Readonly<Record<string, unknown>>,
  current: Readonly<Record<string, unknown>>,
  reason: string,
  columns: readonly string[],
): readonly PersistedColumnProof[] {
  return columns.map((column) => preserved(column, prior, current, reason));
}

function persistedRowObject(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

/**
 * PUR-2a, round 8. THE CLASS-LEVEL CLOSURE, rebuilt so that it proves what it
 * claims.
 *
 * Rounds 2, 3, 5, 6 and 7 each found exactly one more column a posting wrote
 * and no read-back observed. Round 7 answered with coverage, and round 8
 * showed the coverage was an allowlist: it asked only whether the persisted
 * row carried a column the list omitted, so an empty row passed, a partial row
 * passed, and a comparison deleted with its name left behind passed.
 *
 * What this asserts now is an EQUALITY between two sets:
 *
 *   columns the row actually carries
 *     = columns an executed proof verified or preserved
 *       + generated columns whose SOURCE an executed proof covered
 *
 * Both directions are load-bearing. A column the row carries and no proof
 * covers is an unobserved write. A column a proof covers and the row does not
 * carry means the observation itself was narrowed -- a `to_jsonb` replaced by
 * a projection, or a column name that no longer exists -- and that is refused
 * rather than read as full coverage.
 *
 * The proof list is deliberately NOT derived from the compiled binding:
 * deriving both the row and its coverage from one source would make a shared
 * omission invisible.
 */
function assertPersistedRowVerified(
  subject: string,
  code: InventoryPostingErrorCode,
  // Only the GENERATED columns are read here, so the parameter is the shape
  // this function actually uses rather than a whole `EntityBinding`. That lets
  // the effect reservation -- a compiled companion relation, not an entity --
  // be verified by the same mechanism instead of a parallel one.
  entity: {
    readonly foldedColumns: readonly { name: string; sourceColumn: string }[];
  },
  persistedRow: unknown,
  details: Readonly<Record<string, string>>,
  proofs: readonly PersistedColumnProof[],
): void {
  const row = persistedRowObject(persistedRow);
  if (!row) {
    throw postingError(
      code,
      `${subject} read-back returned no inspectable row`,
      details,
    );
  }
  const failed = proofs.filter((proof) => !proof.held);
  if (failed[0]) {
    const { reason } = failed[0];
    throw postingError(code, `${subject} ${reason}`, {
      ...details,
      columns: failed
        .filter((proof) => proof.reason === reason)
        .map((proof) => proof.column)
        .sort()
        .join(', '),
    });
  }
  const covered = new Set<string>();
  for (const proof of proofs) {
    // Two proofs on one column would let a real one stand in for a deleted
    // one, which is the substitution this mechanism exists to refuse.
    if (covered.has(proof.column)) {
      throw postingError(code, `${subject} was verified twice on one column`, {
        ...details,
        column: proof.column,
      });
    }
    covered.add(proof.column);
  }
  // A storage-GENERATED column is admitted by DERIVATION, not by comparison:
  // the database computes it from a source column under a pinned expression,
  // so comparing it would be comparing the database to itself. Admission is
  // conditional on an EXECUTED proof of that source -- drop the source's proof
  // and the derived column loses its admission with it.
  for (const folded of entity.foldedColumns) {
    if (covered.has(folded.sourceColumn)) covered.add(folded.name);
  }
  const carried = new Set(Object.keys(row));
  const unaccounted = [...carried].filter((column) => !covered.has(column));
  if (unaccounted.length > 0) {
    // A generated column loses its admission with its source, so name that
    // case separately: an operator reading this needs to know the derived
    // column is a consequence rather than a second independent omission.
    const derived = entity.foldedColumns.filter(
      (folded) =>
        unaccounted.includes(folded.name) && !covered.has(folded.sourceColumn),
    );
    throw postingError(
      code,
      `${subject} carries persisted columns no read-back compares: ${unaccounted.sort().join(', ')}${
        derived.length > 0
          ? `; ${String(derived.length)} of them are generated columns whose source column is itself uncompared`
          : ''
      }`,
      details,
    );
  }
  const unobserved = [...covered].filter((column) => !carried.has(column));
  if (unobserved.length > 0) {
    throw postingError(
      code,
      `${subject} was verified on columns its read-back did not observe: ${unobserved.sort().join(', ')}`,
      details,
    );
  }
}

async function insertMovements(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  actorEnvelope: TrustedActorEnvelope,
  posting: ParsedPosting,
  movements: readonly PlannedMovement[],
): Promise<void> {
  const { command } = posting;
  if (
    movements.some((movement) => movement.trackingNumber !== null) &&
    !binding.tracking
  )
    throw postingError(
      'INVENTORY_TRACKING_NUMBER_NOT_TRACKED',
      'this release does not carry tracking numbers',
    );
  const named = (
    fields: Readonly<Record<string, string | number | null>>,
  ): Record<string, string | number | null> =>
    Object.fromEntries(
      Object.entries(fields).map(([local, value]) => [
        requiredField(binding.movement, local).name,
        value,
      ]),
    );
  const written = await writeRows(
    client,
    table(binding, binding.movement),
    {
      tenant_id: context.tenantId,
      environment_id: context.environmentId,
      [binding.movement.legalEntityColumn!]: command.legalEntityId,
      // A movement is a create, so the kernel writes its initial revision rather
      // than leaving the column default to supply it -- the same rule the
      // companion header and line follow. Round 7 found this the last writer
      // still relying on the default.
      [binding.movement.revisionColumn]: companionInitialRevision,
      [binding.movementRelationToTransactionColumn]: command.transactionId,
      ...named({
        inventory_movement_reason_code: command.reason.code,
        inventory_movement_reason_narrative: command.reason.narrative,
        inventory_movement_actor_id:
          actorEnvelope.actor.executionPrincipal.principalId,
      }),
    },
    movements.map((movement) => ({
      [binding.movementBusinessPeriodColumn]: movement.businessPeriod,
      [binding.movement.recordIdColumn]: movement.movementId,
      [binding.movementRelationToLineColumn]: movement.transactionLineId,
      ...named({
        inventory_movement_stock_dimension_set_version:
          movement.stockDimensionSetVersion === 'v2'
            ? binding.tracking!.movementStockVersionV2
            : binding.movementStockVersionV1,
        ...(binding.tracking && {
          inventory_movement_tracking_number: movement.trackingNumber,
        }),
        inventory_movement_item_id: movement.itemId,
        inventory_movement_location_id: movement.locationId,
        inventory_movement_quantity_delta: movement.quantityDelta,
        inventory_movement_unit_id: movement.unitId,
        inventory_movement_effective_at: movement.effectiveAt,
        inventory_movement_recorded_at: movement.recordedAt,
        inventory_movement_source_type: movement.sourceType,
        inventory_movement_source_id: movement.sourceId,
        inventory_movement_source_line: movement.sourceLine,
        inventory_movement_source_revision: movement.sourceRevision,
        inventory_movement_posting_role: movementPostingRole(
          binding,
          movement.postingRole,
        ),
        inventory_movement_reversal_of_movement_id:
          movement.reversalOfMovementId,
      }),
    })),
  );
  if (written !== movements.length)
    throw postingError(
      'INVENTORY_POSTING_STORAGE_REJECTED',
      `the movements of transaction ${command.transactionId} were not all written`,
      { transactionId: command.transactionId },
    );
}

/**
 * PUR-2a. Write the companion transaction and its lines for a
 * companion-origin family. THE KERNEL IS THE WRITER: nothing outside this
 * function creates the row, the row is created inside the posting
 * transaction, and its identity is the derived one -- so a second attempt
 * collides on the primary key instead of minting a second companion.
 *
 * The header is written directly in `posted` state. There is deliberately no
 * draft phase and no line-set digest compare-and-set: those exist to protect
 * an AUTHORED draft against edits between validation and posting, and a row
 * created inside this transaction has no such window. Re-running the authored
 * verifiers over rows this same function just wrote would be a verifier
 * sharing a code path with the writer, which `AGENTS.md` section 6 names as a
 * vacuity vector rather than as evidence.
 *
 * Returns the revision it wrote.
 */
async function assertReceiptCompensation(
  client: PoolClient,
  storage: PostingStorageBinding,
  binding: ReceiptBinding,
  context: TrustedRequestContext,
  command: DerivedGoodsReceiptCommand,
  sameNumberBack: SameNumberBack,
): Promise<void> {
  if (command.kind === 'initial') return;
  const source = await receiptRow(
    client,
    binding.receipt,
    context,
    command.legalEntityId,
    command.supersedesReceiptId!,
  );
  if (
    source[receiptColumn(binding.receipt, 'goods_receipt_state')] !==
      receiptOption(binding.receipt, 'goods_receipt_state', 'posted') ||
    source[receiptRelation(binding, binding.receipt, 'goods_receipt_order')] !==
      command.orderId
  )
    throw postingError(
      'RECEIPT_CORRECTION_INVALID',
      'Correction must name a posted receipt of this order',
    );
  const m = binding.movement;
  const originalMovements = await client.query(
    `SELECT * FROM ${receiptTable(m)} WHERE tenant_id=$1 AND environment_id=$2 AND ${quoted(m.legalEntity!.column)}=$3 AND ${quoted(receiptColumn(m, 'inventory_movement_source_type'))}='goodsReceipt' AND ${quoted(receiptColumn(m, 'inventory_movement_source_id'))}=$4 AND archived_at IS NULL ORDER BY record_id`,
    [
      context.tenantId,
      context.environmentId,
      command.legalEntityId,
      command.supersedesReceiptId,
    ],
  );
  const returning = command.kind === 'supplierReturn';
  if (
    returning &&
    source[receiptColumn(binding.receipt, 'goods_receipt_kind')] !==
      receiptOption(binding.receipt, 'goods_receipt_kind', 'initial')
  )
    throw postingError(
      'SUPPLIER_RETURN_INVALID',
      'Goods are sent back from the receipt that brought them in',
    );
  const used = new Set<string>();
  const remainingByMovement = new Map<string, bigint>();
  const reversalOf = quoted(
    receiptColumn(m, 'inventory_movement_reversal_of_movement_id'),
  );
  const compensated = new Map(
    (
      await client.query<{ id: string; quantity: string }>(
        `SELECT ${reversalOf} AS id, sum(${quoted(receiptColumn(m, 'inventory_movement_quantity_delta'))})::text AS quantity FROM ${receiptTable(m)} WHERE tenant_id=$1 AND environment_id=$2 AND ${quoted(m.legalEntity!.column)}=$3 AND ${reversalOf}=ANY($4::text[]) AND archived_at IS NULL GROUP BY 1`,
        [
          context.tenantId,
          context.environmentId,
          command.legalEntityId,
          originalMovements.rows.map((original) => String(original.record_id)),
        ],
      )
    ).rows.map((row) => [row.id, row.quantity]),
  );
  for (const original of originalMovements.rows)
    remainingByMovement.set(
      String(original.record_id),
      receiptQuantity(
        String(original[receiptColumn(m, 'inventory_movement_quantity_delta')]),
      ) + receiptQuantity(compensated.get(String(original.record_id)) ?? '0'),
    );
  const originals = new Map(
    originalMovements.rows.map((row) => [String(row.record_id), row]),
  );
  const originalLines = await receiptRows(
    client,
    binding.line,
    context,
    command.legalEntityId,
    originalMovements.rows.map((row) =>
      String(row[receiptColumn(m, 'inventory_movement_source_line')]),
    ),
  );
  for (const line of command.lines) {
    if (used.has(line.reversalOfMovementId!))
      throw postingError(
        'RECEIPT_CORRECTION_INVALID',
        'A correction must reference each original movement once',
      );
    used.add(line.reversalOfMovementId!);
    const original = originals.get(line.reversalOfMovementId!);
    if (!original)
      throw postingError(
        'RECEIPT_CORRECTION_INVALID',
        'Compensated movement is not part of the named receipt',
      );
    const originalLineId = String(
      original[receiptColumn(m, 'inventory_movement_source_line')],
    );
    const originalLine = originalLines.get(originalLineId);
    if (!originalLine)
      throw postingError(
        'INVENTORY_POSTING_INPUT_INVALID',
        'Record is absent from the requested entity',
        { recordId: originalLineId },
      );
    if (
      originalLine[
        receiptRelation(binding, binding.line, 'goods_receipt_line_order_line')
      ] !== line.orderLineId ||
      original[receiptColumn(m, 'inventory_movement_item_id')] !==
        line.itemId ||
      original[receiptColumn(m, 'inventory_movement_location_id')] !==
        command.locationId ||
      original[receiptColumn(m, 'inventory_movement_unit_id')] !== line.unitId
    )
      throw postingError(
        'RECEIPT_CORRECTION_INVALID',
        'Correction must preserve order-line, item, location and unit attribution',
      );
    await sameNumberBack(line.itemId, original, line);
    // SUPPLIER-RETURN-1: the goods leave at the cost the receipt line froze,
    // never at a cost the return states for itself.
    if (
      returning &&
      ['cost_status', 'unit_cost', 'currency'].some((name) => {
        const frozen = originalLine[receiptLineColumn(binding, name)];
        const stated =
          name === 'cost_status'
            ? receiptOption(
                binding.line,
                'goods_receipt_line_cost_status',
                line.costStatus,
              )
            : name === 'unit_cost'
              ? line.unitCost
              : line.currency;
        return name === 'unit_cost' && frozen !== null && stated !== null
          ? receiptQuantity(String(frozen)) !== receiptQuantity(stated)
          : frozen !== stated;
      })
    )
      throw postingError(
        'SUPPLIER_RETURN_INVALID',
        'Goods are sent back at the cost their receipt line recorded',
      );
    const remaining = remainingByMovement.get(String(original.record_id))!;
    const attempted = -receiptQuantity(line.quantityDelta);
    if (
      attempted <= 0n ||
      attempted > remaining ||
      (command.kind === 'reversal' && attempted !== remaining)
    )
      throw returning
        ? postingError(
            'SUPPLIER_RETURN_INVALID',
            'More is being sent back than this receipt line still holds',
            {
              remainingQuantity: receiptDecimal(remaining),
              attemptedQuantity: receiptDecimal(attempted),
            },
          )
        : postingError(
            'RECEIPT_CORRECTION_INVALID',
            'Correction exceeds the uncompensated receipt quantity',
          );
  }
  if (
    command.kind === 'reversal' &&
    originalMovements.rows.some(
      (row) =>
        remainingByMovement.get(String(row.record_id))! > 0n &&
        !used.has(String(row.record_id)),
    )
  )
    throw postingError(
      'RECEIPT_CORRECTION_INVALID',
      'Reversal must include every uncompensated original receipt movement',
    );
}

interface LockedShipment {
  readonly header: Record<string, unknown>;
  readonly lines: readonly Record<string, unknown>[];
  readonly order: Record<string, unknown>;
  readonly orderLines: ReadonlyMap<string, Record<string, unknown>>;
  readonly reservations: ReadonlyMap<string, Record<string, unknown>>;
  readonly priorReservationBalances: ReadonlyMap<
    string,
    Record<string, unknown> | null
  >;
  readonly priorProgress: ReadonlyMap<string, Record<string, unknown> | null>;
}

async function fulfillmentRowForEntity(
  client: PoolClient,
  entity: StorageEntityTarget,
  context: TrustedRequestContext,
  legalEntityId: string,
  recordId: string,
  lock: boolean,
): Promise<Record<string, unknown>> {
  const result = await client.query<Record<string, unknown>>(
    `SELECT row.*, (SELECT relname FROM pg_class WHERE oid=row.tableoid) AS "__relation"
       FROM ${fulfillmentTable(entity)} row
      WHERE tenant_id=$1 AND environment_id=$2
        AND ${quoteFulfillmentIdentifier(entity.legalEntity!.column)}=$3
        AND record_id=$4 ${lock ? 'FOR NO KEY UPDATE OF row' : ''}`,
    [context.tenantId, context.environmentId, legalEntityId, recordId],
  );
  if (result.rows.length !== 1)
    throw postingError(
      'FULFILLMENT_SHIPMENT_INVALID',
      'Fulfillment record is missing or outside the legal-entity scope',
      { recordId },
    );
  return result.rows[0]!;
}

/** Many of them by their ids, each missing one refused as above when it is asked
 * for; locked in the order of the ids where that is asked. */
async function fulfillmentRowsForEntity(
  client: PoolClient,
  entity: StorageEntityTarget,
  context: TrustedRequestContext,
  legalEntityId: string,
  recordIds: readonly string[],
  lock: boolean,
): Promise<(recordId: string) => Record<string, unknown>> {
  const { rows } = await client.query<Record<string, unknown>>(
    `SELECT row.*, (SELECT relname FROM pg_class WHERE oid=row.tableoid) AS "__relation"
       FROM ${fulfillmentTable(entity)} row
      WHERE tenant_id=$1 AND environment_id=$2
        AND ${quoteFulfillmentIdentifier(entity.legalEntity!.column)}=$3
        AND record_id=ANY($4::uuid[]) ORDER BY record_id ${lock ? 'FOR NO KEY UPDATE OF row' : ''}`,
    [context.tenantId, context.environmentId, legalEntityId, recordIds],
  );
  const byId = new Map(rows.map((row) => [String(row.record_id), row]));
  return (recordId) => {
    const row = byId.get(recordId);
    if (!row)
      throw postingError(
        'FULFILLMENT_SHIPMENT_INVALID',
        'Fulfillment record is missing or outside the legal-entity scope',
        { recordId },
      );
    return row;
  };
}

function assertReleasedSalesOrder(
  binding: FulfillmentBinding,
  order: Record<string, unknown>,
): void {
  if (
    order.archived_at !== null ||
    !String(
      order[
        fulfillmentColumn(
          binding.order,
          'derived_state_field.machine.sales_order_lifecycle',
        )
      ],
    ).endsWith(':state.sales_order_released')
  )
    throw postingError(
      'FULFILLMENT_ORDER_NOT_RELEASED',
      'Shipments require a released sales order',
    );
}

async function assertShipmentCustomer(
  client: PoolClient,
  binding: FulfillmentBinding,
  context: TrustedRequestContext,
  order: Record<string, unknown>,
): Promise<void> {
  const partyId = String(
    order[fulfillmentColumn(binding.order, 'sales_order_customer_party_id')],
  );
  const result = await client.query(
    `SELECT 1 FROM ${fulfillmentTable(binding.party)} p
      JOIN ${fulfillmentTable(binding.partyRole)} r
        ON r.tenant_id=p.tenant_id AND r.environment_id=p.environment_id
       AND r.${quoteFulfillmentIdentifier(fulfillmentRelation(binding, binding.partyRole, 'party_role_party'))}=p.record_id
      WHERE p.tenant_id=$1 AND p.environment_id=$2 AND p.record_id=$3
        AND p.archived_at IS NULL AND r.archived_at IS NULL
        AND r.${quoteFulfillmentIdentifier(fulfillmentColumn(binding.partyRole, 'party_role_kind'))}=$4
        AND r.${quoteFulfillmentIdentifier(fulfillmentColumn(binding.partyRole, 'party_role_status'))}=$5
      LIMIT 1 FOR NO KEY UPDATE OF p, r`,
    [
      context.tenantId,
      context.environmentId,
      partyId,
      fulfillmentOption(binding.partyRole, 'party_role_kind', 'customer'),
      fulfillmentOption(binding.partyRole, 'party_role_status', 'active'),
    ],
  );
  if (result.rows.length !== 1)
    throw postingError(
      'FULFILLMENT_CUSTOMER_INELIGIBLE',
      'Shipment customer must be an active, unarchived customer party',
      { partyId },
    );
}

async function reservationsRemainingForPosting(
  client: PoolClient,
  binding: FulfillmentBinding,
  context: TrustedRequestContext,
  legalEntityId: string,
  reservations: readonly Record<string, unknown>[],
): Promise<(reservation: Record<string, unknown>) => bigint> {
  const shippedOf = await shippedBy(
    client,
    binding,
    context,
    legalEntityId,
    'shipment_line_reservation',
    reservations.map((reservation) => String(reservation.record_id)),
  );
  return (reservation) =>
    fulfillmentQuantity(
      String(
        reservation[
          fulfillmentColumn(binding.reservation, 'reservation_quantity')
        ],
      ),
    ) - shippedOf(String(reservation.record_id)).quantity;
}

async function shippedLedgers(
  client: PoolClient,
  binding: FulfillmentBinding,
  context: TrustedRequestContext,
  legalEntityId: string,
  orderLineIds: readonly string[],
): Promise<
  (orderLineId: string) => {
    quantity: bigint;
    unit: string | null;
    count: number;
  }
> {
  const shippedOf = await shippedBy(
    client,
    binding,
    context,
    legalEntityId,
    'shipment_line_order_line',
    orderLineIds,
  );
  return (orderLineId) => {
    const { quantity, units, count } = shippedOf(orderLineId);
    if (units.size > 1)
      throw postingError(
        'FULFILLMENT_SHIPMENT_INVALID',
        'Order-line shipment ledger contains multiple base units',
      );
    return { quantity, unit: [...units][0] ?? null, count };
  };
}

async function lockShipment(
  client: PoolClient,
  binding: FulfillmentBinding,
  context: TrustedRequestContext,
  command: DerivedShipmentCommand,
): Promise<LockedShipment> {
  const qf = quoteFulfillmentIdentifier;
  const header = await fulfillmentRowForEntity(
    client,
    binding.shipment,
    context,
    command.legalEntityId,
    command.sourceId,
    false,
  );
  const candidateLines = await client.query<Record<string, unknown>>(
    `SELECT * FROM ${fulfillmentTable(binding.shipmentLine)}
      WHERE tenant_id=$1 AND environment_id=$2
        AND ${qf(binding.shipmentLine.legalEntity!.column)}=$3
        AND ${qf(fulfillmentRelation(binding, binding.shipmentLine, 'shipment_line_shipment'))}=$4
        AND archived_at IS NULL ORDER BY record_id`,
    [
      context.tenantId,
      context.environmentId,
      command.legalEntityId,
      command.sourceId,
    ],
  );
  const order = await fulfillmentRowForEntity(
    client,
    binding.order,
    context,
    command.legalEntityId,
    command.orderId,
    true,
  );
  assertReleasedSalesOrder(binding, order);
  await assertShipmentCustomer(client, binding, context, order);
  const orderLineIds = [
    ...new Set(command.lines.map((line) => line.orderLineId)),
  ].sort();
  const orderLineOf = await fulfillmentRowsForEntity(
    client,
    binding.orderLine,
    context,
    command.legalEntityId,
    orderLineIds,
    true,
  );
  const orderLines = new Map(orderLineIds.map((id) => [id, orderLineOf(id)]));
  const reservationIds = [
    ...new Set(command.lines.map((line) => line.reservationId)),
  ].sort();
  const reservationOf = await fulfillmentRowsForEntity(
    client,
    binding.reservation,
    context,
    command.legalEntityId,
    reservationIds,
    true,
  );
  const reservations = new Map(
    reservationIds.map((id) => [id, reservationOf(id)]),
  );
  // Projections, in the order of what they are of.
  const lockProjection = async (
    entity: StorageEntityTarget,
    of: 'reservation' | 'shipped',
    ids: readonly string[],
  ) => {
    const identities = ids.map((id) =>
      fulfillmentProjectionIdentity(context, command.legalEntityId, of, id),
    );
    await client.query(
      'SET LOCAL ROLE north_star_fulfillment_projection_writer',
    );
    const { rows } = await client.query<Record<string, unknown>>(
      `SELECT * FROM ${fulfillmentTable(entity)}
        WHERE tenant_id=$1 AND environment_id=$2
          AND ${qf(entity.legalEntity!.column)}=$3 AND record_id=ANY($4::uuid[])
        ORDER BY array_position($4::uuid[],record_id) FOR NO KEY UPDATE`,
      [
        context.tenantId,
        context.environmentId,
        command.legalEntityId,
        identities,
      ],
    );
    await client.query('SET LOCAL ROLE north_star_module_runtime');
    const byId = new Map(rows.map((row) => [String(row.record_id), row]));
    return new Map(
      ids.map((id, index) => [id, byId.get(identities[index]!) ?? null]),
    );
  };
  const priorReservationBalances = await lockProjection(
    binding.reservationBalance,
    'reservation',
    reservationIds,
  );
  const lockedHeader = await fulfillmentRowForEntity(
    client,
    binding.shipment,
    context,
    command.legalEntityId,
    command.sourceId,
    true,
  );
  const linesResult = await client.query<Record<string, unknown>>(
    `SELECT line.*, (SELECT relname FROM pg_class WHERE oid=line.tableoid) AS "__relation"
       FROM ${fulfillmentTable(binding.shipmentLine)} line
      WHERE tenant_id=$1 AND environment_id=$2
        AND ${qf(binding.shipmentLine.legalEntity!.column)}=$3
        AND ${qf(fulfillmentRelation(binding, binding.shipmentLine, 'shipment_line_shipment'))}=$4
        AND archived_at IS NULL ORDER BY record_id FOR NO KEY UPDATE OF line`,
    [
      context.tenantId,
      context.environmentId,
      command.legalEntityId,
      command.sourceId,
    ],
  );
  if (
    candidateLines.rows.length !== linesResult.rows.length ||
    linesResult.rows.length !== command.lines.length ||
    header.revision !== lockedHeader.revision
  )
    throw postingError(
      'INVENTORY_TRANSACTION_STATE_CONFLICT',
      'Shipment line set changed while posting locks were acquired',
    );
  const priorProgress = await lockProjection(
    binding.shipped,
    'shipped',
    orderLineIds,
  );
  return {
    header: lockedHeader,
    lines: linesResult.rows,
    order,
    orderLines,
    reservations,
    priorReservationBalances,
    priorProgress,
  };
}

async function assertShipmentBounds(
  client: PoolClient,
  binding: FulfillmentBinding,
  context: TrustedRequestContext,
  command: DerivedShipmentCommand,
  locked: LockedShipment,
): Promise<void> {
  const stateColumn = fulfillmentColumn(binding.shipment, 'shipment_state');
  if (
    locked.header.archived_at !== null ||
    Number(locked.header.revision) !== command.sourceRevision ||
    locked.header[stateColumn] !==
      fulfillmentOption(binding.shipment, 'shipment_state', 'draft')
  )
    throw postingError(
      'FULFILLMENT_SHIPMENT_INVALID',
      'Only a current draft shipment can be posted',
    );
  const expectedHeader = [
    ['number', command.shipmentNumber],
    [
      'kind',
      fulfillmentOption(binding.shipment, 'shipment_kind', command.kind),
    ],
    ['location_id', command.locationId],
    ['reason_code', command.reason.code],
    ['reason_narrative', command.reason.narrative],
  ] as const;
  for (const [name, value] of expectedHeader)
    if (
      locked.header[fulfillmentColumn(binding.shipment, `shipment_${name}`)] !==
      value
    )
      throw postingError(
        'INVENTORY_TRANSACTION_STATE_CONFLICT',
        `Shipment ${name} changed`,
      );
  const effectiveAt =
    locked.header[fulfillmentColumn(binding.shipment, 'shipment_effective_at')];
  if (
    (effectiveAt instanceof Date
      ? effectiveAt.toISOString()
      : new Date(String(effectiveAt)).toISOString()) !== command.effectiveAt ||
    locked.header[
      fulfillmentRelation(binding, binding.shipment, 'shipment_order')
    ] !== command.orderId ||
    locked.header[
      fulfillmentRelation(binding, binding.shipment, 'shipment_supersedes')
    ] !== command.supersedesShipmentId
  )
    throw postingError(
      'INVENTORY_TRANSACTION_STATE_CONFLICT',
      'Shipment attribution or effective instant changed',
    );

  const attemptedByReservation = new Map<string, bigint>();
  const attemptedByOrderLine = new Map<string, bigint>();
  const storedLines = new Map(locked.lines.map((row) => [row.record_id, row]));
  for (const line of command.lines) {
    const stored = storedLines.get(line.shipmentLineId);
    const orderLine = locked.orderLines.get(line.orderLineId);
    const reservation = locked.reservations.get(line.reservationId);
    if (!stored || !orderLine || !reservation)
      throw postingError(
        'FULFILLMENT_SHIPMENT_INVALID',
        'Shipment attribution is missing',
      );
    const storedQuantity = fulfillmentQuantity(
      String(stored[fulfillmentLineColumn(binding, 'quantity')]),
    );
    const requested = -fulfillmentQuantity(line.quantityDelta);
    if (
      storedQuantity <= 0n ||
      (command.kind === 'initial'
        ? requested !== storedQuantity
        : requested !== -storedQuantity) ||
      stored[
        fulfillmentRelation(
          binding,
          binding.shipmentLine,
          'shipment_line_order_line',
        )
      ] !== line.orderLineId ||
      stored[
        fulfillmentRelation(
          binding,
          binding.shipmentLine,
          'shipment_line_reservation',
        )
      ] !== line.reservationId ||
      orderLine[
        fulfillmentRelation(
          binding,
          binding.orderLine,
          'sales_order_line_order',
        )
      ] !== command.orderId ||
      reservation[
        fulfillmentRelation(
          binding,
          binding.reservation,
          'reservation_order_line',
        )
      ] !== line.orderLineId ||
      stored[fulfillmentLineColumn(binding, 'item_id')] !== line.itemId ||
      stored[fulfillmentLineColumn(binding, 'unit_id')] !== line.unitId ||
      stored[
        fulfillmentColumn(
          binding.shipmentLine,
          'shipment_line_reversal_of_movement_id',
        )
      ] !== line.reversalOfMovementId ||
      orderLine[
        fulfillmentColumn(binding.orderLine, 'sales_order_line_item_id')
      ] !== line.itemId ||
      orderLine[
        fulfillmentColumn(binding.orderLine, 'sales_order_line_unit_id')
      ] !== line.unitId ||
      reservation[
        fulfillmentColumn(binding.reservation, 'reservation_item_id')
      ] !== line.itemId ||
      reservation[
        fulfillmentColumn(binding.reservation, 'reservation_location_id')
      ] !== command.locationId ||
      reservation[
        fulfillmentColumn(binding.reservation, 'reservation_unit_id')
      ] !== line.unitId
    )
      throw postingError(
        'FULFILLMENT_SHIPMENT_INVALID',
        'Shipment must preserve selected reservation, order-line, item, location, unit, quantity and correction attribution',
      );
    if (
      storedNumber(
        stored,
        optionalFulfillmentLineColumn(binding, 'tracking_number'),
      ) !== (line.trackingNumber ?? null)
    )
      throw postingError(
        'INVENTORY_TRANSACTION_STATE_CONFLICT',
        'Shipment line lot or serial number changed',
      );
    // LOT-SERIAL-2: a hold that names a number is shipped by that number; a
    // hold that names none holds a quantity, and the line chooses the number.
    const held = canonicalNumber(
      reservation[
        optionalColumn(binding.reservation, 'reservation_tracking_number') ?? ''
      ],
    );
    if (held !== null && held !== trackingNumberOf(line))
      throw postingError(
        'INVENTORY_TRACKING_NUMBER_NOT_THE_SAME',
        `the hold names number ${held}, so the shipment line ships that number`,
        { heldAs: held },
      );
    if (command.kind === 'initial') {
      const state =
        reservation[
          fulfillmentColumn(binding.reservation, 'reservation_state')
        ];
      const live = ['active', 'partially_consumed'].map((value) =>
        fulfillmentOption(binding.reservation, 'reservation_state', value),
      );
      if (!live.includes(String(state)))
        throw postingError(
          'FULFILLMENT_RESERVATION_STATE_CONFLICT',
          'Initial shipment lines must select a live reservation',
        );
      attemptedByReservation.set(
        line.reservationId,
        (attemptedByReservation.get(line.reservationId) ?? 0n) + storedQuantity,
      );
      attemptedByOrderLine.set(
        line.orderLineId,
        (attemptedByOrderLine.get(line.orderLineId) ?? 0n) + storedQuantity,
      );
    }
  }
  if (command.kind === 'initial') {
    const remainingOf = await reservationsRemainingForPosting(
      client,
      binding,
      context,
      command.legalEntityId,
      [...locked.reservations.values()],
    );
    for (const [id, quantity] of attemptedByReservation) {
      const remaining = remainingOf(locked.reservations.get(id)!);
      if (quantity > remaining)
        throw postingError(
          'FULFILLMENT_RESERVATION_SHORTAGE',
          'Shipment exceeds the selected live reservation',
          {
            reservationId: id,
            remaining: fulfillmentDecimal(remaining),
            requested: fulfillmentDecimal(quantity),
          },
        );
    }
    const shippedOf = await shippedLedgers(
      client,
      binding,
      context,
      command.legalEntityId,
      [...attemptedByOrderLine.keys()],
    );
    for (const [id, quantity] of attemptedByOrderLine) {
      const line = locked.orderLines.get(id)!;
      const ordered = fulfillmentQuantity(
        String(
          line[
            fulfillmentColumn(
              binding.orderLine,
              'sales_order_line_ordered_quantity',
            )
          ],
        ),
      );
      const shipped = shippedOf(id);
      if (shipped.quantity + quantity > ordered)
        throw postingError(
          'FULFILLMENT_QUANTITY_OUT_OF_BOUNDS',
          'Shipment exceeds the order-line open-to-ship quantity',
          { orderLineId: id },
        );
    }
  }
}

async function assertShipmentCompensation(
  client: PoolClient,
  storage: PostingStorageBinding,
  binding: FulfillmentBinding,
  context: TrustedRequestContext,
  command: DerivedShipmentCommand,
  sameNumberBack: SameNumberBack,
): Promise<void> {
  if (command.kind === 'initial') return;
  const originalHeader = await fulfillmentRowForEntity(
    client,
    binding.shipment,
    context,
    command.legalEntityId,
    command.supersedesShipmentId!,
    false,
  );
  if (
    originalHeader[fulfillmentColumn(binding.shipment, 'shipment_state')] !==
      fulfillmentOption(binding.shipment, 'shipment_state', 'posted') ||
    originalHeader[
      fulfillmentRelation(binding, binding.shipment, 'shipment_order')
    ] !== command.orderId
  )
    throw postingError(
      'FULFILLMENT_SHIPMENT_INVALID',
      'Correction must name a posted shipment of the same order',
    );
  const movements = await client.query<Record<string, unknown>>(
    `SELECT * FROM ${fulfillmentTable(binding.movement)}
      WHERE tenant_id=$1 AND environment_id=$2
        AND ${quoteFulfillmentIdentifier(binding.movement.legalEntity!.column)}=$3
        AND ${quoteFulfillmentIdentifier(fulfillmentColumn(binding.movement, 'inventory_movement_source_type'))}='shipment'
        AND ${quoteFulfillmentIdentifier(fulfillmentColumn(binding.movement, 'inventory_movement_source_id'))}=$4
        AND archived_at IS NULL ORDER BY record_id`,
    [
      context.tenantId,
      context.environmentId,
      command.legalEntityId,
      command.supersedesShipmentId,
    ],
  );
  const used = new Set<string>();
  const remaining = new Map<string, bigint>();
  const reversalOf = quoteFulfillmentIdentifier(
    fulfillmentColumn(
      binding.movement,
      'inventory_movement_reversal_of_movement_id',
    ),
  );
  const quantityColumn = fulfillmentColumn(
    binding.movement,
    'inventory_movement_quantity_delta',
  );
  const compensated = new Map(
    (
      await client.query<{ id: string; quantity: string }>(
        `SELECT ${reversalOf} AS id, sum(${quoteFulfillmentIdentifier(quantityColumn)})::text AS quantity
           FROM ${fulfillmentTable(binding.movement)}
          WHERE tenant_id=$1 AND environment_id=$2
            AND ${quoteFulfillmentIdentifier(binding.movement.legalEntity!.column)}=$3
            AND ${reversalOf}=ANY($4::text[]) AND archived_at IS NULL
          GROUP BY 1`,
        [
          context.tenantId,
          context.environmentId,
          command.legalEntityId,
          movements.rows.map((movement) => String(movement.record_id)),
        ],
      )
    ).rows.map((row) => [row.id, row.quantity]),
  );
  for (const movement of movements.rows)
    remaining.set(
      String(movement.record_id),
      -fulfillmentQuantity(String(movement[quantityColumn])) -
        fulfillmentQuantity(compensated.get(String(movement.record_id)) ?? '0'),
    );
  const originals = new Map(
    movements.rows.map((row) => [String(row.record_id), row]),
  );
  const sourceLineOf = (movement: Record<string, unknown>) =>
    String(
      movement[
        fulfillmentColumn(binding.movement, 'inventory_movement_source_line')
      ],
    );
  const originalLineOf = await fulfillmentRowsForEntity(
    client,
    binding.shipmentLine,
    context,
    command.legalEntityId,
    movements.rows.map(sourceLineOf),
    false,
  );
  for (const line of command.lines) {
    if (used.has(line.reversalOfMovementId!))
      throw postingError(
        'FULFILLMENT_SHIPMENT_INVALID',
        'A correction can reference an original movement only once',
      );
    used.add(line.reversalOfMovementId!);
    const original = originals.get(line.reversalOfMovementId!);
    if (!original)
      throw postingError(
        'FULFILLMENT_SHIPMENT_INVALID',
        'Compensated movement is not part of the linked shipment',
      );
    const originalLine = originalLineOf(sourceLineOf(original));
    if (
      originalLine[
        fulfillmentRelation(
          binding,
          binding.shipmentLine,
          'shipment_line_order_line',
        )
      ] !== line.orderLineId ||
      originalLine[
        fulfillmentRelation(
          binding,
          binding.shipmentLine,
          'shipment_line_reservation',
        )
      ] !== line.reservationId ||
      original[
        fulfillmentColumn(binding.movement, 'inventory_movement_item_id')
      ] !== line.itemId ||
      original[
        fulfillmentColumn(binding.movement, 'inventory_movement_location_id')
      ] !== command.locationId ||
      original[
        fulfillmentColumn(binding.movement, 'inventory_movement_unit_id')
      ] !== line.unitId
    )
      throw postingError(
        'FULFILLMENT_SHIPMENT_INVALID',
        'Correction must preserve original order-line, reservation, item, location and unit attribution',
      );
    await sameNumberBack(line.itemId, original, line);
    const available = remaining.get(String(original.record_id))!;
    const attempted = fulfillmentQuantity(line.quantityDelta);
    if (
      attempted <= 0n ||
      attempted > available ||
      (command.kind === 'reversal' && attempted !== available)
    )
      throw postingError(
        'FULFILLMENT_SHIPMENT_INVALID',
        'Correction exceeds the uncompensated shipped quantity',
      );
  }
  if (
    command.kind === 'reversal' &&
    movements.rows.some(
      (row) =>
        remaining.get(String(row.record_id))! > 0n &&
        !used.has(String(row.record_id)),
    )
  )
    throw postingError(
      'FULFILLMENT_SHIPMENT_INVALID',
      'Reversal must include every uncompensated movement from the linked shipment',
    );
}

async function writeShipmentConsequences(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  posting: Extract<ParsedPosting, { postingRole: 'shipment' }>,
  locked: LockedShipment,
  actorId: string,
  recordedAt: string,
  coverage: ExecutedVerifierCoverage,
): Promise<number> {
  const fulfillment = binding.fulfillment!;
  const command = posting.command;
  const posted = fulfillmentOption(
    fulfillment.shipment,
    'shipment_state',
    'posted',
  );
  requireAllowedChange(binding.absent(fulfillment.shipment), [
    [
      quoteFulfillmentIdentifier(
        fulfillmentColumn(fulfillment.shipment, 'shipment_state'),
      ),
      posted,
    ],
  ]);
  const changed = await client.query<{ revision: number }>(
    `UPDATE ${fulfillmentTable(fulfillment.shipment)}
        SET ${quoteFulfillmentIdentifier(fulfillmentColumn(fulfillment.shipment, 'shipment_state'))}=$5,
            revision=revision+1
      WHERE tenant_id=$1 AND environment_id=$2
        AND ${quoteFulfillmentIdentifier(fulfillment.shipment.legalEntity!.column)}=$3
        AND record_id=$4 AND revision=$6 RETURNING revision`,
    [
      context.tenantId,
      context.environmentId,
      command.legalEntityId,
      command.sourceId,
      posted,
      command.sourceRevision,
    ],
  );
  if (changed.rows.length !== 1)
    throw postingError(
      'INVENTORY_TRANSACTION_STATE_CONFLICT',
      'Shipment changed while its posting consequences were written',
    );

  const orderLineIds = [...locked.orderLines.keys()];
  const shippedOf = await shippedLedgers(
    client,
    fulfillment,
    context,
    command.legalEntityId,
    orderLineIds,
  );
  const shippedQuantity = fulfillmentColumn(
    fulfillment.shipped,
    'sales_order_shipped_shipped_quantity',
  );
  const shippedUnit = fulfillmentColumn(
    fulfillment.shipped,
    'sales_order_shipped_unit_id',
  );
  await writeProjectionRows(
    client,
    context,
    command.legalEntityId,
    fulfillment.shipped,
    orderLineIds.map((orderLineId) => {
      const ledger = shippedOf(orderLineId);
      return {
        record_id: fulfillmentProjectionIdentity(
          context,
          command.legalEntityId,
          'shipped',
          orderLineId,
        ),
        [fulfillmentRelation(
          fulfillment,
          fulfillment.shipped,
          'sales_order_shipped_order_line',
        )]: orderLineId,
        [shippedQuantity]: fulfillmentDecimal(ledger.quantity),
        [shippedUnit]: ledger.unit,
      };
    }),
    [shippedQuantity, shippedUnit],
  );

  const stateColumn = fulfillmentColumn(
    fulfillment.reservation,
    'reservation_state',
  );
  const released = fulfillmentOption(
    fulfillment.reservation,
    'reservation_state',
    'released',
  );
  const live = [...locked.reservations.values()].filter(
    (reservation) => String(reservation[stateColumn]) !== released,
  );
  const remainingOf = await reservationsRemainingForPosting(
    client,
    fulfillment,
    context,
    command.legalEntityId,
    live,
  );
  const changes = live.map((reservation) => {
    const original = fulfillmentQuantity(
      String(
        reservation[
          fulfillmentColumn(fulfillment.reservation, 'reservation_quantity')
        ],
      ),
    );
    const remaining = remainingOf(reservation);
    if (remaining < 0n || remaining > original)
      throw postingError(
        'FULFILLMENT_RESERVATION_STATE_CONFLICT',
        'Shipment consequences would put a reservation outside zero and its original quantity',
        { reservationId: String(reservation.record_id) },
      );
    return {
      reservationId: String(reservation.record_id),
      revision: String(reservation.revision),
      state: fulfillmentOption(
        fulfillment.reservation,
        'reservation_state',
        remaining === 0n
          ? 'consumed'
          : remaining === original
            ? 'active'
            : 'partially_consumed',
      ),
      remaining: fulfillmentDecimal(remaining),
      unitId: String(
        reservation[
          fulfillmentColumn(fulfillment.reservation, 'reservation_unit_id')
        ],
      ),
    };
  });
  if (changes.length) {
    requireAllowedChange(
      binding.absent(fulfillment.reservation),
      changes.map(
        ({ state }) =>
          [quoteFulfillmentIdentifier(stateColumn), state] as const,
      ),
    );
    const updated = await client.query(
      `UPDATE ${fulfillmentTable(fulfillment.reservation)}
          SET ${quoteFulfillmentIdentifier(stateColumn)}=$5::jsonb->>record_id::text,
              revision=revision+1
        WHERE tenant_id=$1 AND environment_id=$2
          AND ${quoteFulfillmentIdentifier(fulfillment.reservation.legalEntity!.column)}=$3
          AND record_id=ANY($4::uuid[])
          AND revision=($6::jsonb->>record_id::text)::bigint`,
      [
        context.tenantId,
        context.environmentId,
        command.legalEntityId,
        changes.map(({ reservationId }) => reservationId),
        JSON.stringify(
          Object.fromEntries(
            changes.map(({ reservationId, state }) => [reservationId, state]),
          ),
        ),
        JSON.stringify(
          Object.fromEntries(
            changes.map(({ reservationId, revision }) => [
              reservationId,
              revision,
            ]),
          ),
        ),
      ],
    );
    if (updated.rowCount !== changes.length)
      throw postingError(
        'FULFILLMENT_RESERVATION_STATE_CONFLICT',
        'Reservation changed while shipment consequences were applied',
      );
    await writeReservationBalancesForPosting(
      client,
      fulfillment,
      context,
      command.legalEntityId,
      changes,
    );
  }
  await verifyShipmentPosting(
    client,
    binding,
    context,
    posting,
    locked,
    actorId,
    recordedAt,
    coverage,
  );
  return Number(changed.rows[0]!.revision);
}

async function writeReservationBalancesForPosting(
  client: PoolClient,
  binding: FulfillmentBinding,
  context: TrustedRequestContext,
  legalEntityId: string,
  balances: readonly {
    readonly reservationId: string;
    readonly remaining: string;
    readonly unitId: string;
  }[],
): Promise<void> {
  const entity = binding.reservationBalance;
  const remaining = fulfillmentColumn(
    entity,
    'reservation_balance_remaining_quantity',
  );
  const unit = fulfillmentColumn(entity, 'reservation_balance_unit_id');
  await writeProjectionRows(
    client,
    context,
    legalEntityId,
    entity,
    balances.map((balance) => ({
      record_id: fulfillmentProjectionIdentity(
        context,
        legalEntityId,
        'reservation',
        balance.reservationId,
      ),
      [fulfillmentRelation(binding, entity, 'reservation_balance_reservation')]:
        balance.reservationId,
      [remaining]: balance.remaining,
      [unit]: balance.unitId,
    })),
    [remaining, unit],
  );
}

/** Rows of a projection of shipments, created or brought up to `kept`, by the
 * one role that may write them. */
async function writeProjectionRows(
  client: PoolClient,
  context: TrustedRequestContext,
  legalEntityId: string,
  entity: StorageEntityTarget,
  rows: readonly Record<string, string | null>[],
  kept: readonly string[],
): Promise<void> {
  const company = entity.legalEntity!.column;
  await client.query('SET LOCAL ROLE north_star_fulfillment_projection_writer');
  const written = await writeRows(
    client,
    fulfillmentTable(entity),
    {
      tenant_id: context.tenantId,
      environment_id: context.environmentId,
      [company]: legalEntityId,
      revision: 1,
      archived_at: null,
    },
    rows,
    `ON CONFLICT (tenant_id,environment_id,${quoteFulfillmentIdentifier(company)},record_id)
     DO UPDATE SET revision=stored.revision+1,archived_at=NULL,${kept
       .map(quoteFulfillmentIdentifier)
       .map((column) => `${column}=EXCLUDED.${column}`)
       .join(',')}`,
  );
  if (written !== rows.length)
    throw postingError(
      'INVENTORY_POSTING_STORAGE_REJECTED',
      'the rows of a projection were not all written',
    );
  await client.query('SET LOCAL ROLE north_star_module_runtime');
}

/** The reservation and coverage rows a hold relief will write, before it writes. */
async function priorHoldRows(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  relief: LineStockHoldRelief,
): Promise<{
  readonly reservations: ReadonlyMap<string, Record<string, unknown>>;
  readonly balances: ReadonlyMap<string, number>;
}> {
  const fulfillment = binding.holds!;
  const ids = relief.rows.map((row) => row.holdId).filter(Boolean);
  const reservations = await client.query<Record<string, unknown>>(
    `SELECT * FROM ${fulfillmentTable(fulfillment.reservation)}
      WHERE tenant_id=$1 AND environment_id=$2
        AND ${quoteFulfillmentIdentifier(fulfillment.reservation.legalEntity!.column)}=$3
        AND record_id=ANY($4::uuid[])`,
    [context.tenantId, context.environmentId, relief.company, ids],
  );
  const balances = await client.query<{
    reservation: string;
    revision: string;
  }>(
    `SELECT ${quoteFulfillmentIdentifier(fulfillmentRelation(fulfillment, fulfillment.reservationBalance, 'reservation_balance_reservation'))}::text AS reservation,
            revision::text AS revision
       FROM ${fulfillmentTable(fulfillment.reservationBalance)}
      WHERE tenant_id=$1 AND environment_id=$2
        AND ${quoteFulfillmentIdentifier(fulfillment.reservationBalance.legalEntity!.column)}=$3
        AND record_id=ANY($4::uuid[])`,
    [
      context.tenantId,
      context.environmentId,
      relief.company,
      ids.map((id) =>
        fulfillmentProjectionIdentity(
          context,
          relief.company,
          'reservation',
          id,
        ),
      ),
    ],
  );
  return {
    reservations: new Map(
      reservations.rows.map((row) => [String(row.record_id), row]),
    ),
    balances: new Map(
      balances.rows.map((row) => [row.reservation, Number(row.revision)]),
    ),
  };
}

/**
 * CUSTOM-RESERVATION-SOURCE-1. Read back, column for column, every
 * reservation and coverage row a hold relief wrote: a relieved hold is its
 * pre-image moved to Released with its reason and one more revision; the
 * rest held again is a new Active row for the same record line and place.
 */
async function verifyLineStockHoldRelief(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  relief: LineStockHoldRelief,
  prior: Awaited<ReturnType<typeof priorHoldRows>>,
  written: readonly LineStockHoldReliefWrite[],
  coverage: ExecutedVerifierCoverage,
): Promise<void> {
  const fulfillment = binding.holds!;
  const c = lineStockHoldReadBackColumns(relief);
  const same = (actual: unknown, wanted: unknown) =>
    actual === null || actual === undefined
      ? wanted === null || wanted === undefined
      : actual instanceof Date
        ? wanted instanceof Date && actual.getTime() === wanted.getTime()
        : String(actual) === String(wanted);
  const quantity = (actual: unknown, wanted: string) =>
    actual !== null &&
    fulfillmentQuantity(String(actual)) === fulfillmentQuantity(wanted);
  const verify = async (
    entity: StorageEntityTarget,
    id: string,
    expected: Readonly<Record<string, unknown>>,
    quantities: Readonly<Record<string, string>>,
  ) => {
    const result = await client.query<Record<string, unknown>>(
      `SELECT row.*, (SELECT relname FROM pg_class WHERE oid=row.tableoid) AS "__relation"
         FROM ${fulfillmentTable(entity)} row
        WHERE tenant_id=$1 AND environment_id=$2
          AND ${quoteFulfillmentIdentifier(entity.legalEntity!.column)}=$3
          AND record_id=$4`,
      [context.tenantId, context.environmentId, relief.company, id],
    );
    if (result.rows.length !== 1)
      throw postingError(
        'INVENTORY_POSTING_STORAGE_REJECTED',
        'Hold relief read-back row is missing',
        { recordId: id },
      );
    const { __relation, ...actual } = result.rows[0]!;
    const bound = bindEntity(entity);
    assertPersistedRowVerified(
      `hold relief ${id}`,
      'INVENTORY_POSTING_STORAGE_REJECTED',
      bound,
      actual,
      { recordId: id },
      Object.keys(actual)
        .filter(
          (column) =>
            !bound.foldedColumns.some((folded) => folded.name === column),
        )
        .map((column) =>
          verified(
            column,
            Object.hasOwn(quantities, column)
              ? quantity(actual[column], quantities[column]!)
              : same(actual[column], expected[column] ?? null),
            'differs from the committed hold relief',
          ),
        ),
    );
    coverage.observed(verifyLineStockHoldRelief, __relation);
  };
  const base = (entity: StorageEntityTarget, id: string, revision: number) => ({
    tenant_id: context.tenantId,
    environment_id: context.environmentId,
    [entity.legalEntity!.column]: relief.company,
    record_id: id,
    revision,
    archived_at: null,
  });
  for (const row of written) {
    const before = prior.reservations.get(row.reservationId);
    if (before) {
      await verify(
        fulfillment.reservation,
        row.reservationId,
        {
          ...before,
          revision: Number(before.revision) + 1,
          [c.state]: row.state,
          [c.reason]: holdReliefEnds(relief),
        },
        {},
      );
    } else {
      const reliefRow = relief.rows.find((r) => r.line === row.heldForLine)!;
      await verify(
        fulfillment.reservation,
        row.reservationId,
        {
          ...base(fulfillment.reservation, row.reservationId, 1),
          [c.number]: row.number,
          [c.state]: row.state,
          [c.item]: row.item ?? reliefRow.item,
          [c.location]: row.location ?? reliefRow.location,
          [c.unit]: row.unit,
          [c.record]: row.heldForRecord,
          [c.line]: row.heldForLine,
          [c.reason]: row.reason ?? null,
        },
        { [c.quantity]: row.quantity },
      );
    }
    const balanceId = fulfillmentProjectionIdentity(
      context,
      relief.company,
      'reservation',
      row.reservationId,
    );
    await verify(
      fulfillment.reservationBalance,
      balanceId,
      {
        ...base(
          fulfillment.reservationBalance,
          balanceId,
          (prior.balances.get(row.reservationId) ?? 0) + 1,
        ),
        [fulfillmentRelation(
          fulfillment,
          fulfillment.reservationBalance,
          'reservation_balance_reservation',
        )]: row.reservationId,
        [fulfillmentColumn(
          fulfillment.reservationBalance,
          'reservation_balance_unit_id',
        )]: row.unit,
      },
      {
        [fulfillmentColumn(
          fulfillment.reservationBalance,
          'reservation_balance_remaining_quantity',
        )]: row.remaining,
      },
    );
  }
}

async function verifyShipmentPosting(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  posting: Extract<ParsedPosting, { postingRole: 'shipment' }>,
  locked: LockedShipment,
  actorId: string,
  recordedAt: string,
  coverage: ExecutedVerifierCoverage,
): Promise<void> {
  const command = posting.command;
  const fulfillment = binding.fulfillment!;
  const verify = async (
    entity: EntityBinding,
    wanted: readonly ExpectedRow[],
  ) => {
    const result = await client.query<Record<string, unknown>>(
      `SELECT row.*, (SELECT relname FROM pg_class WHERE oid=row.tableoid) AS "__relation"
         FROM ${table(binding, entity)} row
        WHERE tenant_id=$1 AND environment_id=$2
          AND ${quoted(entity.legalEntityColumn!)}=$3
          AND ${quoted(entity.recordIdColumn)}=ANY($4::uuid[])`,
      [
        context.tenantId,
        context.environmentId,
        command.legalEntityId,
        wanted.map(([id]) => id),
      ],
    );
    const stored = new Map(
      result.rows.map((row) => [String(row[entity.recordIdColumn]), row]),
    );
    for (const [id, authoredExpected] of wanted) {
      const expected = withEmptyTracking(binding, entity, authoredExpected);
      const row = stored.get(id);
      if (!row)
        throw postingError(
          'INVENTORY_POSTING_STORAGE_REJECTED',
          'Shipment posting read-back row is missing',
          { recordId: id },
        );
      const { __relation, ...actual } = row;
      const equals = (value: unknown, wanted: unknown): boolean =>
        value instanceof Date
          ? value.toISOString() ===
            (wanted instanceof Date ? wanted.toISOString() : wanted)
          : value === wanted;
      assertPersistedRowVerified(
        `shipment posting ${id}`,
        'INVENTORY_POSTING_STORAGE_REJECTED',
        entity,
        actual,
        { recordId: id },
        Object.entries(expected)
          .filter(
            ([column]) =>
              column !== '__relation' &&
              !entity.foldedColumns.some((folded) => folded.name === column),
          )
          .map(([column, value]) =>
            verified(
              column,
              equals(actual[column], value),
              'differs from committed shipment fact',
            ),
          ),
      );
      coverage.observed(verifyShipmentPosting, __relation);
    }
  };
  const base = (id: string) => ({
    tenant_id: context.tenantId,
    environment_id: context.environmentId,
    legal_entity_id: command.legalEntityId,
    record_id: id,
    revision: '1',
    archived_at: null,
  });
  const numeric = (value: string) => {
    const scaled = fulfillmentQuantity(value);
    const abs = scaled < 0n ? -scaled : scaled;
    return `${scaled < 0n ? '-' : ''}${abs / 10n ** 18n}.${(abs % 10n ** 18n).toString().padStart(18, '0')}`;
  };
  const header = fulfillment.shipment;
  await verify(bindEntity(header), [
    [
      command.sourceId,
      {
        ...locked.header,
        revision: String(command.sourceRevision + 1),
        [fulfillmentColumn(header, 'shipment_state')]: fulfillmentOption(
          header,
          'shipment_state',
          'posted',
        ),
      },
    ],
  ]);
  const transaction: Record<string, unknown> = base(command.transactionId);
  for (const [name, value] of [
    [
      'number',
      companionTransactionNumber(posting.family, command.transactionId),
    ],
    ['type', transactionType(posting.family, 'shipment')],
    ['state', binding.transactionPostedState],
    ['reason_code', command.reason.code],
    ['reason_narrative', command.reason.narrative],
    ['source_type', 'shipment'],
    ['source_id', command.sourceId],
    ['effective_at', command.effectiveAt],
    ['recorded_at', recordedAt],
    ['actor_id', actorId],
  ] as const)
    transaction[
      requiredField(binding.transaction, `inventory_transaction_${name}`).name
    ] = value;
  await verify(binding.transaction, [[command.transactionId, transaction]]);
  await verify(
    binding.transactionLine,
    command.lines.map((line): ExpectedRow => {
      const expected: Record<string, unknown> = {
        ...base(line.transactionLineId),
        [binding.transactionLineRelationToTransactionColumn]:
          command.transactionId,
      };
      for (const [name, value] of [
        ['line_number', line.sourceLine],
        ['item_id', line.itemId],
        [
          'from_location_id',
          line.quantityDelta.startsWith('-') ? command.locationId : null,
        ],
        [
          'to_location_id',
          line.quantityDelta.startsWith('-') ? null : command.locationId,
        ],
        ['quantity', numeric(line.quantityDelta)],
        ['unit_id', line.unitId],
        ...enteredNumberField(binding, line),
      ] as const)
        expected[companionLineField(binding, name)] = value;
      return [line.transactionLineId, expected];
    }),
  );
  const remainingOf = await reservationsRemainingForPosting(
    client,
    fulfillment,
    context,
    command.legalEntityId,
    [...locked.reservations.values()],
  );
  const reservations: ExpectedRow[] = [];
  const balances: ExpectedRow[] = [];
  for (const reservation of locked.reservations.values()) {
    const before = String(
      reservation[
        fulfillmentColumn(fulfillment.reservation, 'reservation_state')
      ],
    );
    if (
      before ===
      fulfillmentOption(
        fulfillment.reservation,
        'reservation_state',
        'released',
      )
    )
      continue;
    const original = fulfillmentQuantity(
      String(
        reservation[
          fulfillmentColumn(fulfillment.reservation, 'reservation_quantity')
        ],
      ),
    );
    const remaining = remainingOf(reservation);
    const expectedState = fulfillmentOption(
      fulfillment.reservation,
      'reservation_state',
      remaining === 0n
        ? 'consumed'
        : remaining === original
          ? 'active'
          : 'partially_consumed',
    );
    reservations.push([
      String(reservation.record_id),
      {
        ...reservation,
        revision: String(Number(reservation.revision) + 1),
        [fulfillmentColumn(fulfillment.reservation, 'reservation_state')]:
          expectedState,
      },
    ]);
    const balanceId = fulfillmentProjectionIdentity(
      context,
      command.legalEntityId,
      'reservation',
      String(reservation.record_id),
    );
    balances.push([
      balanceId,
      {
        ...base(balanceId),
        revision: String(
          Number(
            locked.priorReservationBalances.get(String(reservation.record_id))
              ?.revision ?? 0,
          ) + 1,
        ),
        [fulfillmentRelation(
          fulfillment,
          fulfillment.reservationBalance,
          'reservation_balance_reservation',
        )]: reservation.record_id,
        [fulfillmentColumn(
          fulfillment.reservationBalance,
          'reservation_balance_remaining_quantity',
        )]: numeric(fulfillmentDecimal(remaining)),
        [fulfillmentColumn(
          fulfillment.reservationBalance,
          'reservation_balance_unit_id',
        )]:
          reservation[
            fulfillmentColumn(fulfillment.reservation, 'reservation_unit_id')
          ],
      },
    ]);
  }
  await verify(bindEntity(fulfillment.reservation), reservations);
  await verify(bindEntity(fulfillment.reservationBalance), balances);
  const orderLineIds = [...locked.orderLines.keys()];
  const shippedOf = await shippedLedgers(
    client,
    fulfillment,
    context,
    command.legalEntityId,
    orderLineIds,
  );
  await verify(
    bindEntity(fulfillment.shipped),
    orderLineIds.map((orderLineId): ExpectedRow => {
      const ledger = shippedOf(orderLineId);
      const id = fulfillmentProjectionIdentity(
        context,
        command.legalEntityId,
        'shipped',
        orderLineId,
      );
      return [
        id,
        {
          ...base(id),
          revision: String(
            Number(locked.priorProgress.get(orderLineId)?.revision ?? 0) + 1,
          ),
          [fulfillmentRelation(
            fulfillment,
            fulfillment.shipped,
            'sales_order_shipped_order_line',
          )]: orderLineId,
          [fulfillmentColumn(
            fulfillment.shipped,
            'sales_order_shipped_shipped_quantity',
          )]: numeric(fulfillmentDecimal(ledger.quantity)),
          [fulfillmentColumn(
            fulfillment.shipped,
            'sales_order_shipped_unit_id',
          )]: ledger.unit,
        },
      ];
    }),
  );
}

async function verifyGoodsReceiptPosting(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  posting: ReceiptPosting,
  locked: LockedReceipt,
  actorId: string,
  recordedAt: string,
  coverage: ExecutedVerifierCoverage,
): Promise<void> {
  const command = posting.command;
  const receipt = binding.receipt!;
  const verify = async (
    entity: EntityBinding,
    wanted: readonly ExpectedRow[],
  ) => {
    const result = await client.query(
      `SELECT row.*, (SELECT relname FROM pg_class WHERE oid=row.tableoid) AS "__relation" FROM ${table(binding, entity)} row WHERE tenant_id=$1 AND environment_id=$2 AND ${quoted(entity.legalEntityColumn!)}=$3 AND ${quoted(entity.recordIdColumn)}=ANY($4::uuid[])`,
      [
        context.tenantId,
        context.environmentId,
        command.legalEntityId,
        wanted.map(([id]) => id),
      ],
    );
    const stored = new Map(
      result.rows.map((row) => [String(row[entity.recordIdColumn]), row]),
    );
    for (const [id, authoredExpected] of wanted) {
      const expected = withEmptyTracking(binding, entity, authoredExpected);
      const row = stored.get(id);
      if (!row)
        throw postingError(
          'RECEIPT_PROJECTION_DIVERGED',
          'Receipt posting read-back row is missing',
          { recordId: id },
        );
      const { __relation, ...actual } = row;
      const equals = (value: unknown, wanted: unknown): boolean =>
        value instanceof Date
          ? value.toISOString() ===
            (wanted instanceof Date ? wanted.toISOString() : wanted)
          : value === wanted;
      assertPersistedRowVerified(
        `receipt posting ${id}`,
        'RECEIPT_PROJECTION_DIVERGED',
        entity,
        actual,
        { recordId: id },
        Object.entries(expected)
          .filter(
            ([column]) =>
              column !== '__relation' &&
              !entity.foldedColumns.some((folded) => folded.name === column),
          )
          .map(([column, value]) =>
            verified(
              column,
              equals(actual[column], value),
              'differs from the posted fact',
            ),
          ),
      );
      coverage.observed(verifyGoodsReceiptPosting, __relation);
    }
  };
  const base = (id: string) => ({
    tenant_id: context.tenantId,
    environment_id: context.environmentId,
    legal_entity_id: command.legalEntityId,
    record_id: id,
    revision: '1',
    archived_at: null,
  });
  const numeric = (value: string) => {
    const scaled = receiptQuantity(value);
    const abs = scaled < 0n ? -scaled : scaled;
    return `${scaled < 0n ? '-' : ''}${abs / 10n ** 18n}.${(abs % 10n ** 18n).toString().padStart(18, '0')}`;
  };
  await verify(bindEntity(receipt.receipt), [
    [
      command.sourceId,
      {
        ...locked.header,
        revision: String(command.sourceRevision + 1),
        [receiptColumn(receipt.receipt, 'goods_receipt_state')]: receiptOption(
          receipt.receipt,
          'goods_receipt_state',
          'posted',
        ),
      },
    ],
  ]);
  await verifyQuantityCompanions(
    binding,
    posting,
    recordedAt,
    actorId,
    verify,
    base,
    numeric,
  );
  // Independently recompute from persisted movements after the writer ran.
  const ids = [...locked.orderLines.keys()];
  const ledgerOf = await receivedLedgers(
    client,
    receipt,
    context,
    command.legalEntityId,
    ids,
  );
  await verify(
    bindEntity(receipt.received),
    ids.map((id): ExpectedRow => {
      const ledger = ledgerOf(id);
      const rowId = receivedIdentity(context, command.legalEntityId, id);
      return [
        rowId,
        {
          ...base(rowId),
          revision: String(
            Number(locked.priorProgress.get(id)?.revision ?? 0) + 1,
          ),
          [receiptRelation(
            receipt,
            receipt.received,
            'purchase_order_received_order_line',
          )]: id,
          [receiptColumn(
            receipt.received,
            'purchase_order_received_received_quantity',
          )]: numeric(ledger.quantity),
          [receiptColumn(receipt.received, 'purchase_order_received_unit_id')]:
            ledger.unit,
        },
      ];
    }),
  );
}

/** A transfer's line names both locations; every other line names one side. */
function companionLineSides(
  command: DerivedPostingCommand,
  line: DerivedPostingCommand['lines'][number],
): { from: string | null; to: string | null; quantity: string } {
  if ('fromLocationId' in line)
    return {
      from: line.fromLocationId,
      to: line.toLocationId,
      quantity: line.quantity,
    };
  const quantity =
    'quantityDelta' in line ? line.quantityDelta : line.varianceQuantity;
  const location =
    'locationId' in line
      ? line.locationId
      : 'locationId' in command
        ? command.locationId
        : null;
  return quantity.startsWith('-')
    ? { from: location, to: null, quantity }
    : { from: null, to: location, quantity };
}

/** A row by its id, and what each of its columns must hold. */
type ExpectedRow = readonly [id: string, columns: Record<string, unknown>];

async function verifyQuantityCompanions(
  binding: PostingStorageBinding,
  posting:
    | Extract<
        ParsedPosting,
        {
          postingRole: 'issue' | 'return' | 'receive' | 'sendBack' | 'takeBack';
        }
      >
    | ReceiptPosting
    | MergePosting
    | UnitTransferPosting,
  recordedAt: string,
  actorId: string,
  verify: (
    entity: EntityBinding,
    rows: readonly ExpectedRow[],
  ) => Promise<void>,
  base: (id: string) => Record<string, unknown>,
  numeric: (value: string) => string,
) {
  const command = posting.command;
  const header: Record<string, unknown> = base(command.transactionId);
  for (const [name, value] of [
    [
      'number',
      companionTransactionNumber(posting.family, command.transactionId),
    ],
    ['type', transactionType(posting.family, posting.postingRole)],
    ['state', binding.transactionPostedState],
    ['reason_code', command.reason.code],
    ['reason_narrative', command.reason.narrative],
    ['source_type', command.sourceType],
    ['source_id', command.sourceId],
    ['effective_at', command.effectiveAt],
    ['recorded_at', recordedAt],
    ['actor_id', actorId],
  ] as const)
    header[
      requiredField(binding.transaction, `inventory_transaction_${name}`).name
    ] = value;
  await verify(binding.transaction, [
    [
      command.transactionId,
      binding.absent(binding.transaction).row<unknown>(header),
    ],
  ]);
  const absent = binding.absent(binding.transactionLine);
  const lines = command.lines.map((line): ExpectedRow => {
    const { from, to, quantity } = companionLineSides(command, line);
    const expected: Record<string, unknown> = {
      ...base(line.transactionLineId),
      [binding.transactionLineRelationToTransactionColumn]:
        command.transactionId,
    };
    for (const [name, value] of [
      ['line_number', line.sourceLine],
      ['item_id', line.itemId],
      ['from_location_id', from],
      ['to_location_id', to],
      ['quantity', numeric(quantity)],
      ['unit_id', line.unitId],
      ...enteredNumberField(binding, line),
    ] as const)
      expected[companionLineField(binding, name)] = value;
    return [line.transactionLineId, absent.row<unknown>(expected)];
  });
  await verify(binding.transactionLine, lines);
}

/** The column of one field of a companion line, by the field's own part of its
 * name. */
const companionLineField = (
  binding: PostingStorageBinding,
  local: string,
): string =>
  requiredField(binding.transactionLine, `inventory_transaction_line_${local}`)
    .name;

/**
 * LOT-SERIAL-2: the companion line of a derived document carries the number its
 * source line names, as typed; none where the release has no such column.
 */
function enteredNumberField(
  binding: PostingStorageBinding,
  line: object,
): readonly (readonly ['tracking_number', string | null])[] {
  return binding.tracking
    ? [
        [
          'tracking_number',
          'trackingNumber' in line && typeof line.trackingNumber === 'string'
            ? line.trackingNumber
            : null,
        ],
      ]
    : [];
}

/**
 * LOT-SERIAL-1. A row whose expectation names no tracking number must hold
 * none: compared, not ignored.
 */
function withEmptyTracking(
  binding: PostingStorageBinding,
  entity: EntityBinding,
  expected: Record<string, unknown>,
): Record<string, unknown> {
  const column = !binding.tracking
    ? null
    : entity.entityId === binding.movement.entityId
      ? binding.tracking.movementTrackingColumn
      : entity.entityId === binding.transactionLine.entityId
        ? binding.tracking.transactionLineTrackingColumn
        : null;
  return column === null || column in expected
    ? expected
    : { ...expected, [column]: null };
}

async function verifyDocumentCompanions(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  posting: DeclaredStockPosting | UnitTransferPosting | MergePosting,
  recordedAt: string,
  coverage: ExecutedVerifierCoverage,
) {
  const company = posting.command.legalEntityId;
  const verify = async (
    entity: EntityBinding,
    wanted: readonly ExpectedRow[],
  ) => {
    const { rows } = await client.query(
      `SELECT t.*,(SELECT relname FROM pg_class WHERE oid=t.tableoid) AS "__relation"
      FROM ${table(binding, entity)} t WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)
        AND record_id=ANY($4::uuid[])`,
      [
        context.tenantId,
        context.environmentId,
        company,
        wanted.map(([id]) => id),
      ],
    );
    const stored = new Map(rows.map((row) => [String(row.record_id), row]));
    for (const [id, authoredExpected] of wanted) {
      const expected = withEmptyTracking(binding, entity, authoredExpected);
      const row = stored.get(id);
      if (!row) return stale();
      const { __relation, ...actual } = row;
      assertPersistedRowVerified(
        'document stock companion',
        'INVENTORY_POSTING_STORAGE_REJECTED',
        entity,
        actual,
        { recordId: id },
        Object.entries(expected).map(([key, value]) =>
          verified(
            key,
            (actual[key] instanceof Date
              ? actual[key].toISOString()
              : actual[key]) === value,
            'differs from reviewed stock document',
          ),
        ),
      );
      coverage.observed(verifyDocumentCompanions, __relation);
    }
  };
  await verifyQuantityCompanions(
    binding,
    posting,
    recordedAt,
    context.principalId,
    verify,
    (id) => ({
      tenant_id: context.tenantId,
      environment_id: context.environmentId,
      legal_entity_id: company,
      record_id: id,
      revision: '1',
      archived_at: null,
    }),
    (value) => {
      const [whole, frac = ''] = value.split('.');
      return whole + '.' + frac.padEnd(18, '0');
    },
  );
}

/** LOT-SERIAL-2: a reviewed document line's number, checked as any other. */
function documentLineNumber(line: { readonly trackingNumber?: string }) {
  validateTrackingNumber(line);
  return line.trackingNumber === undefined
    ? {}
    : { trackingNumber: line.trackingNumber };
}
/** The movement carries the reviewed line's number, or neither names one. */
function movedNumberIs(
  movement: { readonly trackingNumber?: string },
  line: { readonly trackingNumber?: string },
): boolean {
  return (movement.trackingNumber ?? null) === trackingNumberOf(line);
}

function documentFacts(
  posting: DeclaredStockPosting,
  movements: readonly PostedInventoryMovementV1[],
) {
  const lines = new Map(posting.request.image.lines.map((l) => [l.id, l]));
  if (movements.length !== lines.size) return stale();
  return movements.map((m) => {
    const line = lines.get(m.sourceLine);
    if (
      !line ||
      m.itemId !== line.itemId ||
      m.locationId !== line.locationId ||
      m.unitId !== line.unitId ||
      !movedNumberIs(m, line) ||
      m.quantityDelta !==
        (posting.postingRole === 'issue' || posting.postingRole === 'sendBack'
          ? '-' + line.quantity
          : line.quantity) ||
      m.sourceType !== 'documentStock' ||
      m.sourceId !== posting.command.transactionId ||
      m.sourceRevision !== posting.request.expectedRevision ||
      m.effectiveAt !== posting.command.effectiveAt ||
      m.postingRole !== posting.postingRole ||
      m.reversalOfMovementId !== line.originalMovementId
    )
      return stale();
    lines.delete(m.sourceLine);
    return {
      ...(posting.request.image.costDigest
        ? { basis_digest: posting.request.image.costDigest }
        : {}),
      movement_id: m.movementId,
      reversal_of_movement_id: m.reversalOfMovementId ?? null,
      source_line_entity_id: posting.binding.line.entityId,
      source_line_id: line.id,
      cost_object_entity_id: posting.binding.cost.target.entityId,
      cost_object_record_id: line.costId,
      item_id: m.itemId,
      location_id: m.locationId,
      base_unit_id: m.unitId,
      quantity_delta: m.quantityDelta,
      effective_at: m.effectiveAt,
      recorded_at: m.recordedAt,
      business_day: m.businessPeriod,
    };
  });
}
async function verifyDocumentFacts(
  client: PoolClient,
  posting: DeclaredStockPosting,
  result: Pick<
    InventoryPostingResultV1,
    'movements' | 'transactionId' | 'trust'
  >,
) {
  const r = posting.request;
  await requireDocumentMatch(client, [
    result.trust.invocationId,
    result.transactionId,
    r.releaseId,
    r.fence,
    r.operationId,
    r.company,
    posting.binding.header.entityId,
    r.recordId,
    r.expectedRevision,
    r.image.digest,
    JSON.stringify(documentFacts(posting, result.movements)),
  ]);
}

/** The two movements of the reviewed transfer, and nothing else. */
function unitFacts(
  posting: UnitTransferPosting,
  movements: readonly PostedInventoryMovementV1[],
) {
  const { image, subject } = posting.unit;
  const { line } = image;
  const sides = new Map([
    ['1:out', { location: line.fromLocationId, delta: '-' + line.quantity }],
    ['1:in', { location: line.toLocationId, delta: line.quantity }],
  ]);
  if (movements.length !== sides.size) return stale();
  return movements.map((m) => {
    const side = sides.get(m.sourceLine);
    if (
      !side ||
      m.itemId !== line.itemId ||
      m.locationId !== side.location ||
      m.unitId !== line.unitId ||
      !movedNumberIs(m, line) ||
      m.quantityDelta !== side.delta ||
      m.sourceType !== 'documentStock' ||
      m.sourceId !== posting.command.transactionId ||
      m.sourceRevision !== image.revision ||
      m.effectiveAt !== (subject.effectiveAt ?? m.recordedAt) ||
      m.postingRole !== 'transfer' ||
      m.reversalOfMovementId !== undefined
    )
      return stale();
    sides.delete(m.sourceLine);
    return {
      movement_id: m.movementId,
      reversal_of_movement_id: null,
      source_line_entity_id: posting.custody.header.entityId,
      source_line_id: line.id,
      cost_object_entity_id: null,
      cost_object_record_id: null,
      item_id: m.itemId,
      location_id: m.locationId,
      base_unit_id: m.unitId,
      quantity_delta: m.quantityDelta,
      effective_at: m.effectiveAt,
      recorded_at: m.recordedAt,
      business_day: m.businessPeriod,
    };
  });
}

async function verifyUnitFacts(
  client: PoolClient,
  posting: UnitTransferPosting,
  result: Pick<
    InventoryPostingResultV1,
    'movements' | 'transactionId' | 'trust'
  >,
) {
  const { unit, custody } = posting;
  await requireDocumentMatch(client, [
    result.trust.invocationId,
    result.transactionId,
    unit.releaseId,
    unit.fence,
    custody.operationId,
    unit.subject.company,
    custody.header.entityId,
    unit.subject.unitId,
    unit.image.revision,
    unit.image.digest,
    JSON.stringify(unitFacts(posting, result.movements)),
  ]);
}

/** The kernel's movements as the cost book reads them. */
const costMovements = (ordered: readonly PlannedMovement[]): CostMovement[] =>
  ordered.map((m) => ({
    id: m.movementId,
    item: m.itemId,
    unit: m.unitId,
    quantity: m.quantityDelta,
    effectiveAt: m.effectiveAt,
    recordedAt: m.recordedAt,
    sourceType: m.sourceType,
    sourceId: m.sourceId,
    sourceLine: m.sourceLine,
    role: m.postingRole,
    reversal: m.reversalOfMovementId,
  }));

/** One movement for each reviewed line of a merge, and nothing else. */
function mergeFacts(
  posting: MergePosting,
  movements: readonly PostedInventoryMovementV1[],
) {
  const { merge, command } = posting;
  const lines = new Map(merge.lines.map((l) => [l.id, l]));
  if (movements.length !== lines.size) return stale();
  return movements.map((m) => {
    const line = lines.get(m.sourceLine);
    if (
      !line ||
      m.itemId !== line.itemId ||
      m.locationId !== line.locationId ||
      m.unitId !== line.unitId ||
      m.quantityDelta !== line.quantity ||
      m.sourceType !== 'documentStock' ||
      m.sourceId !== command.transactionId ||
      m.sourceRevision !== merge.revision ||
      m.effectiveAt !== command.effectiveAt ||
      m.postingRole !== 'adjustment' ||
      m.reversalOfMovementId !== undefined
    )
      return stale();
    lines.delete(m.sourceLine);
    return {
      basis_digest: merge.costDigest,
      movement_id: m.movementId,
      reversal_of_movement_id: null,
      source_line_entity_id: merge.entityId,
      source_line_id: line.id,
      cost_object_entity_id: null,
      cost_object_record_id: null,
      item_id: m.itemId,
      location_id: m.locationId,
      base_unit_id: m.unitId,
      quantity_delta: m.quantityDelta,
      effective_at: m.effectiveAt,
      recorded_at: m.recordedAt,
      business_day: m.businessPeriod,
    };
  });
}

async function verifyMergeFacts(
  client: PoolClient,
  posting: MergePosting,
  result: Pick<
    InventoryPostingResultV1,
    'movements' | 'transactionId' | 'trust'
  >,
) {
  const { merge } = posting;
  await requireDocumentMatch(client, [
    result.trust.invocationId,
    result.transactionId,
    merge.releaseId,
    merge.fence,
    merge.operationId,
    merge.company,
    merge.entityId,
    merge.duplicateId,
    merge.revision,
    merge.digest,
    JSON.stringify(mergeFacts(posting, result.movements)),
  ]);
}

async function requireDocumentMatch(
  client: PoolClient,
  values: readonly unknown[],
) {
  const {
    rows: [row],
  } = await client.query<{ ok: boolean }>(
    'SELECT platform.inventory_document_matches($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) AS ok',
    [...values],
  );
  if (!row?.ok)
    throw postingError(
      'INVENTORY_DOCUMENT_FACT_INCOMPLETE',
      'The posted movement facts are incomplete.',
    );
}

async function writeCompanionTransaction(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  actorEnvelope: TrustedActorEnvelope,
  family: ResolvedPostingFamily,
  posting:
    | Extract<
        ParsedPosting,
        {
          postingRole:
            | 'correction'
            | 'count'
            | 'shipment'
            | 'issue'
            | 'return'
            | 'receive'
            | 'sendBack'
            | 'takeBack';
        }
      >
    | ReceiptPosting
    | MergePosting
    | UnitTransferPosting,
  recordedAt: string,
): Promise<number> {
  const { command } = posting;
  // PUR-2a, corrected on review. The companion is a NEWLY CREATED entity row:
  // it has no earlier revision and undergoes no update inside this posting, so
  // it begins at the compiled optimistic-revision contract's `initialValue`,
  // exactly as the generic interpreter's `projectedRevision: 1` gives every
  // create. An earlier version wrote `sourceRevision + 1` so the two rows would
  // match, which overloaded the optimistic-revision field with lineage it does
  // not carry -- at source revision 9 it created a brand-new transaction at
  // revision 10. The source-to-companion join is the DERIVED IDENTITY, which is
  // recomputable from the source alone; it never needed revision equality.
  const revision = companionInitialRevision;
  const headerFields = [
    [
      'inventory_transaction_number',
      companionTransactionNumber(family, command.transactionId),
    ],
    [
      'inventory_transaction_type',
      transactionType(family, posting.postingRole),
    ],
    ['inventory_transaction_state', binding.transactionPostedState],
    ['inventory_transaction_reason_code', command.reason.code || null],
    ['inventory_transaction_reason_narrative', command.reason.narrative],
    ['inventory_transaction_source_type', command.sourceType],
    ['inventory_transaction_source_id', command.sourceId],
    ['inventory_transaction_effective_at', command.effectiveAt],
    ['inventory_transaction_recorded_at', recordedAt],
    [
      'inventory_transaction_actor_id',
      actorEnvelope.actor.executionPrincipal.principalId,
    ],
  ] as const;
  const headerFacts = Object.entries(
    binding
      .absent(binding.transaction)
      .row<string | null>(
        Object.fromEntries(
          headerFields.map(([local, value]) => [
            requiredField(binding.transaction, local).name,
            value,
          ]),
        ),
      ),
  );
  const headerColumns = [
    'tenant_id',
    'environment_id',
    binding.transaction.legalEntityColumn!,
    binding.transaction.recordIdColumn,
    binding.transaction.revisionColumn,
    ...headerFacts.map(([column]) => column),
  ];
  const headerValues = [
    context.tenantId,
    context.environmentId,
    command.legalEntityId,
    command.transactionId,
    revision,
    ...headerFacts.map(([, value]) => value),
  ];
  const header = await client.query(
    `INSERT INTO ${table(binding, binding.transaction)}
       (${headerColumns.map(quoted).join(', ')})
     VALUES (${headerValues.map((_, index) => `$${String(index + 1)}`).join(', ')})`,
    headerValues,
  );
  if (header.rowCount !== 1) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_REJECTED',
      `companion transaction ${command.transactionId} was not written`,
      { transactionId: command.transactionId },
    );
  }
  const companion = (entity: EntityBinding) => ({
    entityId: entity.entityId,
    physicalTableName: entity.tableName,
    legalEntity: true,
  });
  await recordCreations(
    client,
    companion(binding.transaction),
    command.legalEntityId,
    [command.transactionId],
  );
  const lineField = (local: string) => companionLineField(binding, local);
  const absent = binding.absent(binding.transactionLine);
  const written = await writeRows(
    client,
    table(binding, binding.transactionLine),
    {
      tenant_id: context.tenantId,
      environment_id: context.environmentId,
      [binding.transactionLine.legalEntityColumn!]: command.legalEntityId,
      // A companion LINE is a create too, so the kernel writes its initial
      // revision rather than leaving the column default to supply it. Round 2
      // found the header doing this and the line not.
      [binding.transactionLine.revisionColumn]: companionInitialRevision,
      [binding.transactionLineRelationToTransactionColumn]:
        command.transactionId,
    },
    command.lines.map((line) => {
      const { from, to, quantity } = companionLineSides(command, line);
      return absent.row<string | number | null>({
        [binding.transactionLine.recordIdColumn]: line.transactionLineId,
        [lineField('line_number')]: line.sourceLine,
        [lineField('item_id')]: line.itemId,
        [lineField('from_location_id')]: from,
        [lineField('to_location_id')]: to,
        [lineField('quantity')]: quantity,
        [lineField('unit_id')]: line.unitId,
        ...Object.fromEntries(
          enteredNumberField(binding, line).map(([local, value]) => [
            lineField(local),
            value,
          ]),
        ),
      });
    }),
  );
  if (written !== command.lines.length)
    throw postingError(
      'INVENTORY_POSTING_STORAGE_REJECTED',
      `the lines of companion transaction ${command.transactionId} were not all written`,
      { transactionId: command.transactionId },
    );
  await recordCreations(
    client,
    companion(binding.transactionLine),
    command.legalEntityId,
    command.lines.map((line) => line.transactionLineId),
  );
  return revision;
}

/**
 * PUR-2a. Write the derived companion line identity onto each source line.
 *
 * The guard is `IS NULL`, so this can only ever fill an unwritten companion
 * identity. It never overwrites one, and if a row's identity has already been
 * set by anything at all the update matches zero rows and the posting fails
 * rather than silently disagreeing with what is stored.
 */
async function writeCompanionLineIdentities(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  posting: Extract<ParsedPosting, { postingRole: 'correction' | 'count' }>,
): Promise<ReadonlyMap<string, number>> {
  const { command } = posting;
  const written = new Map<string, number>();
  const ids = command.lines.map((line) => line.stockCountLineId);
  // The source lines are READ first so the advance can be observed rather than
  // assumed. Their rows are already held `FOR NO KEY UPDATE` by the evidence
  // lock, so nothing can move them between this read and the update below.
  const revisions = (rows: readonly { id: string; revision: number }[]) =>
    new Map(rows.map((row) => [row.id, Number(row.revision)]));
  const prior = revisions(
    (
      await client.query<{ id: string; revision: number }>(
        `SELECT ${quoted(binding.stockCountLine.recordIdColumn)}::text AS id,
                ${quoted(binding.stockCountLine.revisionColumn)}::integer AS revision
           FROM ${table(binding, binding.stockCountLine)}
          WHERE tenant_id = $1 AND environment_id = $2
            AND ${quoted(binding.stockCountLine.legalEntityColumn!)} = $3
            AND ${quoted(binding.stockCountLine.recordIdColumn)} = ANY($4::uuid[])
            AND ${quoted(binding.stockCountLine.archiveColumn)} IS NULL`,
        [context.tenantId, context.environmentId, command.legalEntityId, ids],
      )
    ).rows,
  );
  for (const id of ids)
    if (!Number.isSafeInteger(prior.get(id)))
      throw postingError(
        'INVENTORY_COUNT_EVIDENCE_CONFLICT',
        `stock-count line ${id} has no readable revision`,
        { stockCountLineId: id },
      );
  // Writing the companion relation MUTATES these rows, so their optimistic
  // revision advances with it. Round 2 found the relation being written
  // while the revision stood still, which makes the mutation invisible to
  // any later operation holding a pre-posting expected revision.
  requireAllowedChange(
    binding.absent(binding.stockCountLine),
    command.lines.map(
      (line) =>
        [
          quoted(binding.stockCountLineRelationToTransactionLineColumn),
          line.transactionLineId,
        ] as const,
    ),
  );
  const updated = revisions(
    (
      await client.query<{ id: string; revision: number }>(
        `UPDATE ${table(binding, binding.stockCountLine)}
            SET ${quoted(binding.stockCountLineRelationToTransactionLineColumn)} =
                  ($5::jsonb ->> ${quoted(binding.stockCountLine.recordIdColumn)}::text)::uuid,
                ${quoted(binding.stockCountLine.revisionColumn)} = ${quoted(binding.stockCountLine.revisionColumn)} + 1
          WHERE tenant_id = $1 AND environment_id = $2
            AND ${quoted(binding.stockCountLine.legalEntityColumn!)} = $3
            AND ${quoted(binding.stockCountLine.recordIdColumn)} = ANY($4::uuid[])
            AND ${quoted(binding.counts.line.count)} = $6
            AND ${quoted(binding.stockCountLineRelationToTransactionLineColumn)} IS NULL
            AND ${quoted(binding.stockCountLine.archiveColumn)} IS NULL
          RETURNING ${quoted(binding.stockCountLine.recordIdColumn)}::text AS id,
                    ${quoted(binding.stockCountLine.revisionColumn)}::integer AS revision`,
        [
          context.tenantId,
          context.environmentId,
          command.legalEntityId,
          ids,
          JSON.stringify(
            Object.fromEntries(
              command.lines.map((line) => [
                line.stockCountLineId,
                line.transactionLineId,
              ]),
            ),
          ),
          command.stockCountId,
        ],
      )
    ).rows,
  );
  for (const id of ids) {
    if (updated.get(id) !== prior.get(id)! + 1)
      throw postingError(
        'INVENTORY_COUNT_EVIDENCE_CONFLICT',
        `stock-count line ${id} would not accept its derived companion identity`,
        { stockCountLineId: id },
      );
    written.set(id, updated.get(id)!);
  }
  return written;
}

/**
 * PUR-2a. Read the companion identities and revisions back OUT OF STORAGE and
 * compare them to what derivation says they must be.
 *
 * This is the observation `AGENTS.md` section 6 asks for: it reads the
 * persisted effect rather than trusting that the writes above reported
 * success. It recomputes the expected identity from the SOURCE record id read
 * back from the same row, so a source whose companion points somewhere else is
 * caught even if every write returned one row.
 */
async function assertCompanionIdentitiesPersisted(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  family: ResolvedPostingFamily,
  posting: Extract<ParsedPosting, { postingRole: 'correction' | 'count' }>,
  expectedActorId: string,
  expectedRecordedAt: string,
  sourceLineRevisions: ReadonlyMap<string, number>,
  evidence: StockCountEvidenceCapture,
  coverage: ExecutedVerifierCoverage,
): Promise<void> {
  const { command } = posting;
  const companion = family.companion;
  if (!companion) {
    throw postingError(
      'INVENTORY_POSTING_CAPABILITY_MISMATCH',
      `posting family ${family.familyId} derives no companion`,
    );
  }
  const session = await client.query<Record<string, unknown>>(
    `SELECT source.${quoted(binding.stockCount.recordIdColumn)}::text AS "sourceRecordId",
            source.tenant_id::text AS "sourceTenantId",
            source.environment_id::text AS "sourceEnvironmentId",
            source.${quoted(binding.stockCount.legalEntityColumn!)}::text AS "sourceLegalEntityId",
            source.${quoted(binding.stockCountRelationToTransactionColumn)}::text AS "companionId",
            source.${quoted(binding.stockCount.revisionColumn)}::integer AS "sourceRevision",
            source.${quoted(binding.counts.state)} AS "sourceState",
            source.${quoted(binding.stockCountActorColumn)} AS "sourceActorId",
            to_char(source.${quoted(binding.counts.recordedAt)} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "sourceRecordedAt",
            ${exactRowSql('source')} AS "sourcePersistedRow",
            to_jsonb(companion) AS "companionPersistedRow",
            companion.tenant_id::text AS "companionTenantId",
            companion.environment_id::text AS "companionEnvironmentId",
            companion.${quoted(binding.transaction.legalEntityColumn!)}::text AS "companionLegalEntityId",
            companion.${quoted(binding.transaction.recordIdColumn)}::text AS "companionRecordId",
            companion.${quoted(binding.transaction.archiveColumn)}::text AS "companionArchivedAt",
            companion.${quoted(binding.transaction.revisionColumn)}::integer AS "companionRevision",
            companion.${quoted(binding.transactionStateColumn)} AS "companionState",
            companion.${quoted(binding.transactionTypeColumn)} AS "companionType",
            companion.${quoted(requiredField(binding.transaction, 'inventory_transaction_number').name)} AS "companionNumber",
            companion.${quoted(requiredField(binding.transaction, 'inventory_transaction_source_type').name)} AS "companionSourceType",
            companion.${quoted(requiredField(binding.transaction, 'inventory_transaction_source_id').name)} AS "companionSourceId",
            companion.${quoted(requiredField(binding.transaction, 'inventory_transaction_reason_code').name)} AS "companionReasonCode",
            companion.${quoted(requiredField(binding.transaction, 'inventory_transaction_reason_narrative').name)} AS "companionReasonNarrative",
            companion.${quoted(requiredField(binding.transaction, 'inventory_transaction_actor_id').name)} AS "companionActorId",
            to_char(companion.${quoted(requiredField(binding.transaction, 'inventory_transaction_effective_at').name)} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "companionEffectiveAt",
            to_char(companion.${quoted(requiredField(binding.transaction, 'inventory_transaction_recorded_at').name)} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "companionRecordedAt",
            (SELECT relation.relname FROM pg_catalog.pg_class AS relation WHERE relation.oid = companion.tableoid) AS "observedCompanionRelation"
       FROM ${table(binding, binding.stockCount)} AS source
       JOIN ${table(binding, binding.transaction)} AS companion
         ON companion.tenant_id = source.tenant_id
        AND companion.environment_id = source.environment_id
        AND companion.${quoted(binding.transaction.legalEntityColumn!)} = source.${quoted(binding.stockCount.legalEntityColumn!)}
        AND companion.${quoted(binding.transaction.recordIdColumn)} = source.${quoted(binding.stockCountRelationToTransactionColumn)}
      WHERE source.tenant_id = $1 AND source.environment_id = $2
        AND source.${quoted(binding.stockCount.legalEntityColumn!)} = $3
        AND source.${quoted(binding.stockCount.recordIdColumn)} = $4
        AND source.${quoted(binding.stockCount.archiveColumn)} IS NULL
        AND companion.${quoted(binding.transaction.archiveColumn)} IS NULL`,
    [
      context.tenantId,
      context.environmentId,
      command.legalEntityId,
      command.stockCountId,
    ],
  );
  const row = session.rows[0];
  if (session.rows.length !== 1 || !row) {
    throw postingError(
      'INVENTORY_COUNT_EVIDENCE_CONFLICT',
      `stock count ${command.stockCountId} does not carry the derived companion transaction identity`,
      { stockCountId: command.stockCountId },
    );
  }
  // This verifier is registered for the COMPANION relations it projects; the
  // source it joins is `readBackStockCountEvidence`'s to cover.
  coverage.observed(
    assertCompanionIdentitiesPersisted,
    row.observedCompanionRelation,
  );
  const derivedCompanionId = deriveInventoryPostingCompanionId({
    capabilityId: family.capabilityId,
    companionFamilyId: companion.companionEntityId,
    familyId: family.familyId,
    sourceRecordId: String(row.sourceRecordId),
  });
  const sourceDetails = { stockCountId: command.stockCountId } as const;
  const derived = 'does not carry the derived companion transaction identity';
  const transitioned = 'does not carry the posting facts its transition wrote';
  // `transitionStockCountToPosted` writes FIVE columns on the source and
  // leaves the rest alone. Rounds 3 and 8 between them settled what proving
  // that means: each written column compared against the expectation the
  // kernel derived, each unwritten column compared against the bytes the
  // evidence lock froze before the write.
  assertPersistedRowVerified(
    `stock count ${command.stockCountId}`,
    'INVENTORY_COUNT_EVIDENCE_CONFLICT',
    binding.stockCount,
    row.sourcePersistedRow,
    sourceDetails,
    [
      verified(
        binding.stockCountRelationToTransactionColumn,
        String(row.companionId).toLowerCase() === derivedCompanionId,
        derived,
      ),
      verified(
        binding.stockCount.revisionColumn,
        Number(row.sourceRevision) === command.sourceRevision + 1,
        derived,
      ),
      verified(
        binding.counts.state,
        String(row.sourceState) === binding.counts.posted,
        transitioned,
      ),
      verified(
        binding.stockCountActorColumn,
        String(row.sourceActorId) === expectedActorId,
        transitioned,
      ),
      verified(
        binding.stockCountRecordedAtColumn,
        String(row.sourceRecordedAt) === expectedRecordedAt,
        transitioned,
      ),
      ...preservedColumns(
        evidence.priorSessionRow,
        persistedRowObject(row.sourcePersistedRow) ?? {},
        'was altered in a column its posting transition does not write',
        [
          'tenant_id',
          'environment_id',
          binding.stockCount.legalEntityColumn!,
          binding.stockCount.recordIdColumn,
          binding.stockCount.archiveColumn,
          binding.counts.kind,
          binding.counts.place,
          binding.counts.countedAt,
          binding.stockCountReasonCodeColumn,
          binding.stockCountReasonNarrativeColumn,
          binding.stockCountSupersedesColumn,
          requiredField(binding.stockCount, 'stock_count_number').name,
          // STOCK-COUNTS. A count's type and counting mode are evidence the
          // count carried before Post, and no posting writes them.
          ...declaredColumns(binding.stockCount, [
            'stock_count_count_type',
            'stock_count_counting_mode',
          ]),
        ],
      ),
    ],
  );
  const projection = `is not the projection of stock count ${command.stockCountId}`;
  // PARTS-1: a reason the count leaves empty holds the filler, where there is one.
  const reasonField = {
    code: 'inventory_transaction_reason_code',
    narrative: 'inventory_transaction_reason_narrative',
  } as const;
  const reasonColumn = (name: keyof typeof reasonField) =>
    requiredField(binding.transaction, reasonField[name]).name;
  const reasons = binding.absent(binding.transaction).row<string | null>({
    [reasonColumn('code')]: command.reason.code || null,
    [reasonColumn('narrative')]: command.reason.narrative,
  });
  // The companion header is a CREATE, so it has no prior bytes and every
  // column is a comparison against what the family binding and the source say
  // the projection must be. Identity, state and revision were once the only
  // things read back, so a writer that produced the RIGHT identities and the
  // WRONG business fields committed silently.
  assertPersistedRowVerified(
    `companion transaction ${command.transactionId}`,
    'INVENTORY_COUNT_EVIDENCE_CONFLICT',
    binding.transaction,
    row.companionPersistedRow,
    {
      stockCountId: command.stockCountId,
      transactionId: command.transactionId,
    },
    [
      verified(
        binding.transaction.recordIdColumn,
        String(row.companionRecordId).toLowerCase() === derivedCompanionId &&
          String(row.companionRecordId).toLowerCase() === command.transactionId,
        derived,
      ),
      verified(
        binding.transactionStateColumn,
        String(row.companionState) === binding.transactionPostedState,
        derived,
      ),
      verified(
        binding.transaction.revisionColumn,
        Number(row.companionRevision) === companionInitialRevision,
        'was not created at the revision the companion contract declares',
      ),
      verified(
        'tenant_id',
        String(row.companionTenantId).toLowerCase() === context.tenantId,
        projection,
      ),
      verified(
        'environment_id',
        String(row.companionEnvironmentId).toLowerCase() ===
          context.environmentId,
        projection,
      ),
      verified(
        binding.transaction.legalEntityColumn!,
        String(row.companionLegalEntityId).toLowerCase() ===
          command.legalEntityId,
        projection,
      ),
      verified(
        binding.transaction.archiveColumn,
        row.companionArchivedAt === null,
        projection,
      ),
      verified(
        requiredField(binding.transaction, 'inventory_transaction_number').name,
        String(row.companionNumber) ===
          companionTransactionNumber(family, command.transactionId),
        projection,
      ),
      verified(
        binding.transactionTypeColumn,
        String(row.companionType) ===
          transactionType(family, posting.postingRole),
        projection,
      ),
      verified(
        requiredField(binding.transaction, 'inventory_transaction_source_type')
          .name,
        String(row.companionSourceType) === command.sourceType,
        projection,
      ),
      verified(
        requiredField(binding.transaction, 'inventory_transaction_source_id')
          .name,
        String(row.companionSourceId).toLowerCase() === command.sourceId,
        projection,
      ),
      verified(
        reasonColumn('code'),
        row.companionReasonCode === reasons[reasonColumn('code')],
        projection,
      ),
      verified(
        reasonColumn('narrative'),
        row.companionReasonNarrative === reasons[reasonColumn('narrative')],
        projection,
      ),
      verified(
        requiredField(binding.transaction, 'inventory_transaction_actor_id')
          .name,
        String(row.companionActorId) === expectedActorId,
        projection,
      ),
      verified(
        requiredField(binding.transaction, 'inventory_transaction_effective_at')
          .name,
        String(row.companionEffectiveAt) === command.effectiveAt,
        projection,
      ),
      verified(
        requiredField(binding.transaction, 'inventory_transaction_recorded_at')
          .name,
        String(row.companionRecordedAt) === expectedRecordedAt,
        projection,
      ),
    ],
  );
  const lines = await client.query<Record<string, unknown>>(
    `SELECT source.${quoted(binding.stockCountLine.recordIdColumn)}::text AS "sourceRecordId",
            source.${quoted(binding.stockCountLineRelationToTransactionLineColumn)}::text AS "companionId",
            source.${quoted(binding.stockCountLine.revisionColumn)}::integer AS "sourceRevision",
            companion.tenant_id::text AS "companionTenantId",
            companion.environment_id::text AS "companionEnvironmentId",
            companion.${quoted(binding.transactionLine.legalEntityColumn!)}::text AS "companionLegalEntityId",
            companion.${quoted(binding.transactionLine.recordIdColumn)}::text AS "companionRecordId",
            companion.${quoted(binding.transactionLine.archiveColumn)}::text AS "companionArchivedAt",
            companion.${quoted(binding.transactionLineRelationToTransactionColumn)}::text AS "companionTransactionId",
            companion.${quoted(binding.transactionLineItemColumn)}::text AS "companionItemId",
            companion.${quoted(binding.transactionLineQuantityColumn)}::text AS "companionQuantity",
            companion.${quoted(binding.transactionLineUnitColumn)} AS "companionUnitId",
            companion.${quoted(binding.transactionLineLineNumberColumn)}::text AS "companionLineNumber",
            companion.${quoted(binding.transactionLineFromLocationColumn)}::text AS "companionFromLocationId",
            companion.${quoted(binding.transactionLineToLocationColumn)}::text AS "companionToLocationId",
            companion.${quoted(binding.transactionLine.revisionColumn)}::integer AS "companionRevision",
            (SELECT relation.relname FROM pg_catalog.pg_class AS relation WHERE relation.oid = companion.tableoid) AS "observedCompanionRelation",
            ${exactRowSql('source')} AS "sourcePersistedRow",
            to_jsonb(companion) AS "companionPersistedRow"
       FROM ${table(binding, binding.stockCountLine)} AS source
       JOIN ${table(binding, binding.transactionLine)} AS companion
         ON companion.tenant_id = source.tenant_id
        AND companion.environment_id = source.environment_id
        AND companion.${quoted(binding.transactionLine.legalEntityColumn!)} = source.${quoted(binding.stockCountLine.legalEntityColumn!)}
        AND companion.${quoted(binding.transactionLine.recordIdColumn)} = source.${quoted(binding.stockCountLineRelationToTransactionLineColumn)}
      WHERE source.tenant_id = $1 AND source.environment_id = $2
        AND source.${quoted(binding.stockCountLine.legalEntityColumn!)} = $3
        AND source.${quoted(binding.counts.line.count)} = $4
        AND source.${quoted(binding.stockCountLine.archiveColumn)} IS NULL
        AND companion.${quoted(binding.transactionLine.archiveColumn)} IS NULL`,
    [
      context.tenantId,
      context.environmentId,
      command.legalEntityId,
      command.stockCountId,
    ],
  );
  if (lines.rows.length !== command.lines.length) {
    throw postingError(
      'INVENTORY_COUNT_EVIDENCE_CONFLICT',
      `stock count ${command.stockCountId} lines do not all carry a derived companion line identity`,
      { stockCountId: command.stockCountId },
    );
  }
  const commandLines = new Map(
    command.lines.map((line) => [line.stockCountLineId, line]),
  );
  const lineAbsent = binding.absent(binding.transactionLine);
  const lineDerived = 'does not carry the derived companion line identity';
  const lineRevisions = 'does not carry the revisions its writes require';
  for (const line of lines.rows) {
    coverage.observed(
      assertCompanionIdentitiesPersisted,
      line.observedCompanionRelation,
    );
    const sourceRecordId = String(line.sourceRecordId).toLowerCase();
    const expected = commandLines.get(sourceRecordId);
    const priorLineRow = evidence.priorLineRows.get(sourceRecordId);
    if (expected === undefined || priorLineRow === undefined) {
      throw postingError(
        'INVENTORY_COUNT_EVIDENCE_CONFLICT',
        `stock-count line ${String(line.sourceRecordId)} does not carry the derived companion line identity`,
        { stockCountLineId: String(line.sourceRecordId) },
      );
    }
    const derivedLineId = deriveInventoryPostingCompanionId({
      capabilityId: family.capabilityId,
      companionFamilyId: companion.companionLineEntityId,
      familyId: family.familyId,
      sourceRecordId,
    });
    // `writeCompanionLineIdentities` writes TWO columns on the source line.
    // Everything else on it is evidence the count already carried, and is
    // proved against the bytes the lock froze.
    assertPersistedRowVerified(
      `stock-count line ${sourceRecordId}`,
      'INVENTORY_COUNT_EVIDENCE_CONFLICT',
      binding.stockCountLine,
      line.sourcePersistedRow,
      { stockCountLineId: sourceRecordId },
      [
        verified(
          binding.stockCountLineRelationToTransactionLineColumn,
          String(line.companionId).toLowerCase() === derivedLineId,
          lineDerived,
        ),
        verified(
          binding.stockCountLine.revisionColumn,
          Number(line.sourceRevision) ===
            sourceLineRevisions.get(sourceRecordId),
          lineRevisions,
        ),
        ...preservedColumns(
          priorLineRow,
          persistedRowObject(line.sourcePersistedRow) ?? {},
          'was altered in a column its posting transition does not write',
          [
            'tenant_id',
            'environment_id',
            binding.stockCountLine.legalEntityColumn!,
            binding.stockCountLine.recordIdColumn,
            binding.stockCountLine.archiveColumn,
            binding.counts.line.count,
            binding.counts.line.item,
            binding.stockCountLineLineNumberColumn,
            binding.stockCountLineExpectedColumn,
            binding.stockCountLineCountedColumn,
            binding.stockCountLineVarianceColumn,
            binding.stockCountLineUnitColumn,
            binding.stockCountLineReversalColumn,
            // STOCK-COUNTS. The physical count entered while counting; Review
            // copied it into counted, and no posting writes it.
            ...declaredColumns(binding.stockCountLine, [
              'stock_count_line_physical_quantity',
              'stock_count_line_tracking_number',
            ]),
          ],
        ),
      ],
    );
    const negative = expected.varianceQuantity.startsWith('-');
    const lineProjection = `is not the projection of stock-count line ${sourceRecordId}`;
    assertPersistedRowVerified(
      `companion line ${String(line.companionId)}`,
      'INVENTORY_COUNT_EVIDENCE_CONFLICT',
      binding.transactionLine,
      line.companionPersistedRow,
      { stockCountLineId: sourceRecordId },
      [
        verified(
          binding.transactionLine.recordIdColumn,
          String(line.companionRecordId).toLowerCase() === derivedLineId,
          lineDerived,
        ),
        verified(
          binding.transactionLineRelationToTransactionColumn,
          String(line.companionTransactionId).toLowerCase() ===
            command.transactionId,
          lineDerived,
        ),
        verified(
          binding.transactionLine.revisionColumn,
          Number(line.companionRevision) === companionInitialRevision,
          lineRevisions,
        ),
        verified(
          'tenant_id',
          String(line.companionTenantId).toLowerCase() === context.tenantId,
          lineProjection,
        ),
        verified(
          'environment_id',
          String(line.companionEnvironmentId).toLowerCase() ===
            context.environmentId,
          lineProjection,
        ),
        verified(
          binding.transactionLine.legalEntityColumn!,
          String(line.companionLegalEntityId).toLowerCase() ===
            command.legalEntityId,
          lineProjection,
        ),
        verified(
          binding.transactionLine.archiveColumn,
          line.companionArchivedAt === null,
          lineProjection,
        ),
        verified(
          binding.transactionLineItemColumn,
          String(line.companionItemId).toLowerCase() === expected.itemId,
          lineProjection,
        ),
        verified(
          binding.transactionLineQuantityColumn,
          normalizeDatabaseDecimal(String(line.companionQuantity)) ===
            expected.varianceQuantity,
          lineProjection,
        ),
        verified(
          binding.transactionLineUnitColumn,
          String(line.companionUnitId) === expected.unitId,
          lineProjection,
        ),
        // LOT-SERIAL-2: the number the count line names, as typed.
        ...(binding.tracking
          ? [
              verified(
                binding.tracking.transactionLineTrackingColumn,
                (line.companionPersistedRow as Record<string, unknown>)[
                  binding.tracking.transactionLineTrackingColumn
                ] ===
                  lineAbsent.row<string | null>({
                    [binding.tracking.transactionLineTrackingColumn]:
                      expected.trackingNumber ?? null,
                  })[binding.tracking.transactionLineTrackingColumn],
                lineProjection,
              ),
            ]
          : []),
        verified(
          binding.transactionLineLineNumberColumn,
          String(line.companionLineNumber) === expected.sourceLine,
          lineProjection,
        ),
        verified(
          binding.transactionLineFromLocationColumn,
          nullableUuid(line.companionFromLocationId) ===
            (negative ? command.locationId : null),
          lineProjection,
        ),
        verified(
          binding.transactionLineToLocationColumn,
          nullableUuid(line.companionToLocationId) ===
            (negative ? null : command.locationId),
          lineProjection,
        ),
      ],
    );
  }
  // The join above walks SOURCE lines, so it cannot see a companion line the
  // kernel wrote that no source line points at. Count the companion's own
  // children and require exact set equality, which the prompt disclosed as a
  // gap in the earlier read-back.
  const companionLineCount = await client.query<{ total: string }>(
    `SELECT count(*)::text AS total
       FROM ${table(binding, binding.transactionLine)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.transactionLine.legalEntityColumn!)} = $3
        AND ${quoted(binding.transactionLineRelationToTransactionColumn)} = $4
        AND ${quoted(binding.transactionLine.archiveColumn)} IS NULL`,
    [
      context.tenantId,
      context.environmentId,
      command.legalEntityId,
      command.transactionId,
    ],
  );
  if (Number(companionLineCount.rows[0]?.total) !== command.lines.length) {
    throw postingError(
      'INVENTORY_COUNT_EVIDENCE_CONFLICT',
      `companion transaction ${command.transactionId} carries a line set the stock count does not account for`,
      { transactionId: command.transactionId },
    );
  }
}

/**
 * PUR-2a, round 8. This takes the row lock AND the pre-write snapshot in one
 * statement. The authored transition writes two columns and leaves the rest
 * alone; proving the rest were left alone needs the bytes they carried before
 * the write, captured under the very lock that keeps them still.
 */
async function lockInventoryTransactionHeader(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  command: DerivedPostingCommand,
): Promise<Record<string, unknown>> {
  const header = await client.query<{ priorRow: unknown }>(
    `SELECT to_jsonb(header) AS "priorRow"
       FROM ${table(binding, binding.transaction)} AS header
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.transaction.legalEntityColumn!)} = $3
        AND ${quoted(binding.transaction.recordIdColumn)} = $4
        AND ${quoted(binding.transaction.archiveColumn)} IS NULL
      FOR NO KEY UPDATE`,
    [
      context.tenantId,
      context.environmentId,
      command.legalEntityId,
      command.transactionId,
    ],
  );
  const priorRow = persistedRowObject(header.rows[0]?.priorRow);
  if (header.rows.length !== 1 || !priorRow) {
    throw postingError(
      'INVENTORY_TRANSACTION_STATE_CONFLICT',
      `transaction ${command.transactionId} is missing or archived`,
      { transactionId: command.transactionId },
    );
  }
  return priorRow;
}

async function assertInventoryDraftHeader(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  posting: ParsedPosting,
): Promise<void> {
  const { command } = posting;
  const effectiveAtColumn = requiredField(
    binding.transaction,
    'inventory_transaction_effective_at',
  ).name;
  const reasonCodeColumn = requiredField(
    binding.transaction,
    'inventory_transaction_reason_code',
  ).name;
  const reasonNarrativeColumn = requiredField(
    binding.transaction,
    'inventory_transaction_reason_narrative',
  ).name;
  const sourceTypeColumn = requiredField(
    binding.transaction,
    'inventory_transaction_source_type',
  ).name;
  const sourceIdColumn = requiredField(
    binding.transaction,
    'inventory_transaction_source_id',
  ).name;
  const header = await client.query<{ present: boolean }>(
    `SELECT true AS present
       FROM ${table(binding, binding.transaction)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.transaction.legalEntityColumn!)} = $3
        AND ${quoted(binding.transaction.recordIdColumn)} = $4
        AND ${quoted(binding.transactionStateColumn)} = $5
        AND ${quoted(binding.transactionTypeColumn)} = $6
        AND ${quoted(binding.transaction.revisionColumn)} = $7
        AND ${quoted(effectiveAtColumn)} = $8::timestamptz
        AND ${quoted(reasonCodeColumn)} IS NOT DISTINCT FROM $9
        AND ${quoted(reasonNarrativeColumn)} IS NOT DISTINCT FROM $10
        AND ${quoted(sourceTypeColumn)} = $11
        AND ${quoted(sourceIdColumn)} = $12
        AND ${quoted(binding.transaction.archiveColumn)} IS NULL`,
    [
      context.tenantId,
      context.environmentId,
      command.legalEntityId,
      command.transactionId,
      binding.transactionDraftState,
      transactionType(posting.family, posting.postingRole),
      command.sourceRevision,
      command.effectiveAt,
      command.reason.code || null,
      command.reason.narrative,
      command.sourceType,
      command.sourceId,
    ],
  );
  if (!header.rows[0]?.present) {
    throw postingError(
      'INVENTORY_TRANSACTION_STATE_CONFLICT',
      `transaction ${command.transactionId} does not exactly match the active draft`,
      { transactionId: command.transactionId },
    );
  }
}

async function captureInventoryLineSetDigest(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  command: DerivedPostingCommand,
): Promise<string> {
  const result = await client.query<{ lineSetDigest: string }>(
    `SELECT ${inventoryLineSetDigestSql(binding, '$1', '$2', '$3', '$4')}
              AS "lineSetDigest"`,
    [
      context.tenantId,
      context.environmentId,
      command.legalEntityId,
      command.transactionId,
    ],
  );
  const digest = result.rows[0]?.lineSetDigest;
  if (!digest || !/^[0-9a-f]{32}$/u.test(digest)) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      'transaction line-set digest could not be captured',
      { transactionId: command.transactionId },
    );
  }
  return digest;
}

async function assertInventoryLineSet(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  posting: ParsedPosting,
): Promise<void> {
  const { command } = posting;
  const result = await client.query<Record<string, unknown>>(
    `SELECT ${quoted(binding.transactionLine.recordIdColumn)}::text AS "transactionLineId",
            ${quoted(binding.transactionLineItemColumn)}::text AS "itemId",
            ${quoted(binding.transactionLineFromLocationColumn)}::text AS "fromLocationId",
            ${quoted(binding.transactionLineToLocationColumn)}::text AS "toLocationId",
            ${quoted(binding.transactionLineQuantityColumn)}::text AS "quantity",
            ${quoted(binding.transactionLineLineNumberColumn)}::text AS "lineNumber",
            ${quoted(binding.transactionLineUnitColumn)} AS "unitId",
            ${binding.tracking ? quoted(binding.tracking.transactionLineTrackingColumn) : 'NULL::text'} AS "trackingNumber"
       FROM ${table(binding, binding.transactionLine)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.transactionLine.legalEntityColumn!)} = $3
        AND ${quoted(binding.transactionLineRelationToTransactionColumn)} = $4
        AND ${quoted(binding.transactionLine.archiveColumn)} IS NULL`,
    [
      context.tenantId,
      context.environmentId,
      command.legalEntityId,
      command.transactionId,
    ],
  );
  if (result.rows.length !== command.lines.length) {
    throw postingError(
      'INVENTORY_TRANSACTION_STATE_CONFLICT',
      `transaction ${command.transactionId} line set differs from the posting command`,
      { transactionId: command.transactionId },
    );
  }
  const byId = new Map(
    result.rows.map((row) => [
      String(row.transactionLineId).toLowerCase(),
      row,
    ]),
  );
  if (posting.postingRole === 'adjustment') {
    for (const line of posting.command.lines) {
      assertInventoryLineMatches(
        adjustmentLineMatches(byId.get(line.transactionLineId), line),
        command.transactionId,
        line.transactionLineId,
      );
    }
  } else if (posting.postingRole === 'transfer') {
    for (const line of posting.command.lines) {
      assertInventoryLineMatches(
        transferLineMatches(byId.get(line.transactionLineId), line),
        command.transactionId,
        line.transactionLineId,
      );
    }
  } else if (isStockCountPosting(posting)) {
    for (const line of posting.command.lines) {
      assertInventoryLineMatches(
        stockCountTransactionLineMatches(
          byId.get(line.transactionLineId),
          posting.command.locationId,
          line,
        ),
        command.transactionId,
        line.transactionLineId,
      );
    }
  }
}

function assertInventoryLineMatches(
  matches: boolean,
  transactionId: string,
  transactionLineId: string,
): void {
  if (matches) return;
  throw postingError(
    'INVENTORY_TRANSACTION_STATE_CONFLICT',
    `transaction line ${transactionLineId} differs from the posting command`,
    { transactionId, transactionLineId },
  );
}

function adjustmentLineMatches(
  row: Record<string, unknown> | undefined,
  line: InventoryAdjustmentLineV1,
): boolean {
  const negative = line.quantityDelta.startsWith('-');
  return (
    row !== undefined &&
    String(row.itemId).toLowerCase() === line.itemId &&
    normalizeDatabaseDecimal(String(row.quantity)) === line.quantityDelta &&
    String(row.unitId) === line.unitId &&
    String(row.lineNumber) === line.sourceLine &&
    sameTrackingNumber(row, line) &&
    nullableUuid(row.fromLocationId) === (negative ? line.locationId : null) &&
    nullableUuid(row.toLocationId) === (negative ? null : line.locationId)
  );
}

/**
 * LOT-SERIAL-1: a command's tracking number must be the one the reviewed
 * stock line holds; a caller cannot name a lot the document did not.
 */
function sameTrackingNumber(
  row: Record<string, unknown>,
  line: { readonly trackingNumber?: string },
): boolean {
  return (
    enteredTrackingNumber(row.trackingNumber) === (line.trackingNumber ?? null)
  );
}

/** A stored line's number as typed; empty or blank reads as none. */
function enteredTrackingNumber(value: unknown): string | null {
  return value === null || value === undefined || String(value).trim() === ''
    ? null
    : String(value);
}

function transferLineMatches(
  row: Record<string, unknown> | undefined,
  line: InventoryTransferLineV1,
): boolean {
  return (
    row !== undefined &&
    String(row.itemId).toLowerCase() === line.itemId &&
    normalizeDatabaseDecimal(String(row.quantity)) === line.quantity &&
    String(row.unitId) === line.unitId &&
    String(row.lineNumber) === line.sourceLine &&
    sameTrackingNumber(row, line) &&
    nullableUuid(row.fromLocationId) === line.fromLocationId &&
    nullableUuid(row.toLocationId) === line.toLocationId
  );
}

function stockCountTransactionLineMatches(
  row: Record<string, unknown> | undefined,
  locationId: string,
  line: InventoryStockCountLineV2,
): boolean {
  const negative = line.varianceQuantity.startsWith('-');
  return (
    row !== undefined &&
    String(row.itemId).toLowerCase() === line.itemId &&
    normalizeDatabaseDecimal(String(row.quantity)) === line.varianceQuantity &&
    String(row.unitId) === line.unitId &&
    String(row.lineNumber) === line.sourceLine &&
    nullableUuid(row.fromLocationId) === (negative ? locationId : null) &&
    nullableUuid(row.toLocationId) === (negative ? null : locationId)
  );
}

function nullableUuid(value: unknown): string | null {
  return value === null ? null : String(value).toLowerCase();
}

function isStockCountPosting(
  posting: ParsedPosting,
): posting is Extract<ParsedPosting, { postingRole: 'correction' | 'count' }> {
  return (
    posting.postingRole === 'count' || posting.postingRole === 'correction'
  );
}

function stockCountKindFromStorage(
  binding: PostingStorageBinding,
  value: string,
): InventoryStockCountKindV1 {
  if (value === binding.stockCountInitialKind) return 'initial';
  if (value === binding.stockCountCorrectionKind) return 'correction';
  if (value === binding.counts.takenBack) return 'reversal';
  throw postingError(
    'INVENTORY_COUNT_EVIDENCE_CONFLICT',
    `stock count returned unsupported kind ${value}`,
  );
}

function stockCountKindToStorage(
  binding: PostingStorageBinding,
  value: InventoryStockCountKindV1,
): string {
  switch (value) {
    case 'initial':
      return binding.stockCountInitialKind;
    case 'correction':
      return binding.stockCountCorrectionKind;
    case 'reversal':
      return binding.counts.takenBack;
  }
}

async function lockAndAssertStockCountEvidence(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  posting: Extract<ParsedPosting, { postingRole: 'correction' | 'count' }>,
): Promise<StockCountEvidenceCapture> {
  const { command } = posting;
  const session = await client.query<Record<string, unknown>>(
    `SELECT source.${quoted(binding.counts.state)} AS state,
            source.${quoted(binding.counts.kind)} AS kind,
            source.${quoted(binding.counts.place)}::text AS "locationId",
            to_char(source.${quoted(binding.counts.countedAt)} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "countedAt",
            source.${quoted(binding.stockCountReasonCodeColumn)} AS "reasonCode",
            source.${quoted(binding.stockCountReasonNarrativeColumn)} AS "reasonNarrative",
            source.${quoted(binding.stockCountSupersedesColumn)}::text AS "supersedesStockCountId",
            source.${quoted(binding.stockCountRelationToTransactionColumn)}::text AS "transactionId",
            source.${quoted(binding.stockCount.revisionColumn)}::integer AS revision,
            ${exactRowSql('source')} AS "priorRow"
       FROM ${table(binding, binding.stockCount)} AS source
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.stockCount.legalEntityColumn!)} = $3
        AND ${quoted(binding.stockCount.recordIdColumn)} = $4
        AND ${quoted(binding.stockCount.archiveColumn)} IS NULL
      FOR NO KEY UPDATE`,
    [
      context.tenantId,
      context.environmentId,
      command.legalEntityId,
      command.stockCountId,
    ],
  );
  const row = session.rows[0];
  const state = row?.state;
  // COUNT-BOOKS-1: its own request would have been answered from its receipt.
  if (command.countedAt !== undefined && state === binding.counts.posted)
    throw alreadyPosted();
  // PUR-2a. The companion identity is a POST-TIME OUTPUT, so a reviewed count
  // must not already name one: the kernel writes it at post time, so a reviewed
  // source carrying one was written by something else. (STOCK-COUNTS retired
  // both companion relations from every generic input and form, so no generic
  // writer reaches them; this fence is the backstop.) An
  // already-posted count is the replay case, and there the stored identity
  // must be exactly the derived one.
  const expectedCompanionId =
    state === binding.stockCountReviewedState ? null : command.transactionId;
  if (
    session.rows.length !== 1 ||
    (state !== binding.stockCountReviewedState &&
      state !== binding.counts.posted) ||
    stockCountKindFromStorage(binding, String(row!.kind)) !== command.kind ||
    String(row!.locationId).toLowerCase() !== command.locationId ||
    String(row!.countedAt) !== (command.countedAt ?? command.effectiveAt) ||
    String(row!.reasonCode ?? '') !== command.reason.code ||
    (row!.reasonNarrative === null ? null : String(row!.reasonNarrative)) !==
      command.reason.narrative ||
    nullableUuid(row!.supersedesStockCountId) !==
      command.supersedesStockCountId ||
    nullableUuid(row!.transactionId) !== expectedCompanionId ||
    Number(row!.revision) !==
      (state === binding.stockCountReviewedState
        ? command.sourceRevision
        : command.sourceRevision + 1)
  ) {
    // The companion half gets its own message. A reviewed count that already
    // names a companion is the shape every count had before companion
    // derivation, so this is the refusal a pre-existing row meets -- and
    // "does not match the reviewed evidence" would send an operator to compare
    // quantities that are fine.
    if (
      session.rows.length === 1 &&
      state === binding.stockCountReviewedState &&
      row!.transactionId !== null
    ) {
      throw postingError(
        'INVENTORY_COUNT_EVIDENCE_CONFLICT',
        `stock count ${command.stockCountId} already names a companion transaction; the posting kernel derives and writes it, so a reviewed count must not carry one`,
        { stockCountId: command.stockCountId },
      );
    }
    throw postingError(
      'INVENTORY_COUNT_EVIDENCE_CONFLICT',
      `stock count ${command.stockCountId} does not exactly match the reviewed evidence`,
      { stockCountId: command.stockCountId },
    );
  }

  const lines = await client.query<Record<string, unknown>>(
    `SELECT source.${quoted(binding.stockCountLine.recordIdColumn)}::text AS "stockCountLineId",
            source.${quoted(binding.counts.line.item)}::text AS "itemId",
            source.${quoted(binding.stockCountLineLineNumberColumn)}::text AS "sourceLine",
            source.${quoted(binding.stockCountLineExpectedColumn)}::text AS "expectedQuantity",
            source.${quoted(binding.stockCountLineCountedColumn)}::text AS "countedQuantity",
            source.${quoted(binding.stockCountLineVarianceColumn)}::text AS "varianceQuantity",
            source.${quoted(binding.stockCountLineUnitColumn)} AS "unitId",
            source.${quoted(binding.stockCountLineReversalColumn)}::text AS "reversalOfMovementId",
            source.${quoted(binding.stockCountLineRelationToTransactionLineColumn)}::text AS "transactionLineId",
            ${countLineNumberSql(binding, 'source')} AS "trackingNumber",
            ${exactRowSql('source')} AS "priorRow"
       FROM ${table(binding, binding.stockCountLine)} AS source
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.stockCountLine.legalEntityColumn!)} = $3
        AND ${quoted(binding.counts.line.count)} = $4
        AND ${quoted(binding.stockCountLine.archiveColumn)} IS NULL
      ORDER BY source.${quoted(binding.stockCountLine.recordIdColumn)}
      FOR NO KEY UPDATE`,
    [
      context.tenantId,
      context.environmentId,
      command.legalEntityId,
      command.stockCountId,
    ],
  );
  if (lines.rows.length !== command.lines.length) {
    throw postingError(
      'INVENTORY_COUNT_EVIDENCE_CONFLICT',
      `stock count ${command.stockCountId} line set differs from the posting command`,
      { stockCountId: command.stockCountId },
    );
  }
  const byId = new Map(
    lines.rows.map((line) => [
      String(line.stockCountLineId).toLowerCase(),
      line,
    ]),
  );
  for (const line of command.lines) {
    const persisted = byId.get(line.stockCountLineId);
    if (
      persisted === undefined ||
      String(persisted.itemId).toLowerCase() !== line.itemId ||
      String(persisted.sourceLine) !== line.sourceLine ||
      normalizeDatabaseDecimal(String(persisted.expectedQuantity)) !==
        line.expectedQuantity ||
      normalizeDatabaseDecimal(String(persisted.countedQuantity)) !==
        line.countedQuantity ||
      normalizeDatabaseDecimal(String(persisted.varianceQuantity)) !==
        line.varianceQuantity ||
      String(persisted.unitId) !== line.unitId ||
      !sameTrackingNumber(persisted, line) ||
      nullableUuid(persisted.reversalOfMovementId) !==
        line.reversalOfMovementId ||
      nullableUuid(persisted.transactionLineId) !==
        (expectedCompanionId === null ? null : line.transactionLineId)
    ) {
      throw postingError(
        'INVENTORY_COUNT_EVIDENCE_CONFLICT',
        `stock-count line ${line.stockCountLineId} differs from the posting command`,
        { stockCountLineId: line.stockCountLineId },
      );
    }
  }
  const digest = await client.query<{ digest: string }>(
    `SELECT ${stockCountEvidenceDigestSql(binding, '$1', '$2', '$3', '$4')} AS digest`,
    [
      context.tenantId,
      context.environmentId,
      command.legalEntityId,
      command.stockCountId,
    ],
  );
  if (!/^[0-9a-f]{32}$/u.test(digest.rows[0]?.digest ?? '')) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      'stock-count evidence digest could not be captured',
      { stockCountId: command.stockCountId },
    );
  }
  // PUR-2a, round 8. The pre-write snapshots leave with the digest, taken in
  // the same statements that took the row locks. Every column the posting does
  // not write is proved against these bytes rather than argued for from a
  // WHERE clause.
  const priorSessionRow = persistedRowObject(row!.priorRow);
  const priorLineRows = new Map<string, Record<string, unknown>>();
  for (const line of lines.rows) {
    const priorLineRow = persistedRowObject(line.priorRow);
    if (!priorLineRow) break;
    priorLineRows.set(
      String(line.stockCountLineId).toLowerCase(),
      priorLineRow,
    );
  }
  if (!priorSessionRow || priorLineRows.size !== command.lines.length) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      'stock-count evidence could not be snapshotted before the posting wrote to it',
      { stockCountId: command.stockCountId },
    );
  }
  return Object.freeze({
    digest: digest.rows[0]!.digest,
    priorLineRows,
    priorSessionRow,
  });
}

async function assertStockCountCompensationAvailable(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  posting: Extract<ParsedPosting, { postingRole: 'correction' | 'count' }>,
  sameNumberBack: SameNumberBack,
): Promise<void> {
  const { command } = posting;
  if (command.kind === 'initial') return;
  const prior = await client.query<Record<string, unknown>>(
    `SELECT ${quoted(binding.counts.state)} AS state,
            ${quoted(binding.counts.place)}::text AS "locationId"
       FROM ${table(binding, binding.stockCount)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.stockCount.legalEntityColumn!)} = $3
        AND ${quoted(binding.stockCount.recordIdColumn)} = $4
        AND ${quoted(binding.stockCount.archiveColumn)} IS NULL
      FOR NO KEY UPDATE`,
    [
      context.tenantId,
      context.environmentId,
      command.legalEntityId,
      command.supersedesStockCountId,
    ],
  );
  if (
    prior.rows.length !== 1 ||
    prior.rows[0]!.state !== binding.counts.posted ||
    String(prior.rows[0]!.locationId).toLowerCase() !== command.locationId
  ) {
    throw postingError(
      'INVENTORY_COUNT_COMPENSATION_CONFLICT',
      'a correction or reversal must supersede one posted count at the same location',
      { supersedesStockCountId: command.supersedesStockCountId! },
    );
  }
  const alreadyCompensated = await client.query<{ present: boolean }>(
    `SELECT true AS present
       FROM ${table(binding, binding.stockCount)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.stockCount.legalEntityColumn!)} = $3
        AND ${quoted(binding.stockCountSupersedesColumn)} = $4
        AND ${quoted(binding.stockCount.recordIdColumn)} <> $5
        AND ${quoted(binding.counts.state)} = $6
        AND ${quoted(binding.stockCount.archiveColumn)} IS NULL
      LIMIT 1
      FOR NO KEY UPDATE`,
    [
      context.tenantId,
      context.environmentId,
      command.legalEntityId,
      command.supersedesStockCountId,
      command.stockCountId,
      binding.counts.posted,
    ],
  );
  if (alreadyCompensated.rows[0]?.present) {
    throw postingError(
      'INVENTORY_COUNT_COMPENSATION_CONFLICT',
      `stock count ${command.supersedesStockCountId!} already has a posted compensation`,
      { supersedesStockCountId: command.supersedesStockCountId! },
    );
  }
  if (command.kind !== 'reversal') return;
  for (const line of command.lines) {
    const priorMovement = await client.query<Record<string, unknown>>(
      `SELECT ${quoted(binding.moves.item)}::text AS "itemId",
              ${quoted(binding.moves.place)}::text AS "locationId",
              ${quoted(binding.moves.quantity)}::text AS "quantityDelta",
              ${quoted(binding.moves.unit)} AS "unitId"
              ${binding.tracking ? `, movement.${quoted(binding.tracking.movementTrackingColumn)}, movement.${quoted(binding.moves.recordedAt)}` : ''}
         FROM ${table(binding, binding.movement)} AS movement
         JOIN ${table(binding, binding.stockCountLine)} AS count_line
           ON count_line.tenant_id = movement.tenant_id
          AND count_line.environment_id = movement.environment_id
          AND count_line.${quoted(binding.stockCountLine.legalEntityColumn!)} = movement.${quoted(binding.movement.legalEntityColumn!)}
          AND count_line.${quoted(binding.stockCountLineRelationToTransactionLineColumn)} = movement.${quoted(binding.movementRelationToLineColumn)}
        WHERE movement.tenant_id = $1 AND movement.environment_id = $2
          AND movement.${quoted(binding.movement.legalEntityColumn!)} = $3
          AND movement.${quoted(binding.movement.recordIdColumn)} = $4
          AND count_line.${quoted(binding.counts.line.count)} = $5
          AND count_line.${quoted(binding.stockCountLine.archiveColumn)} IS NULL`,
      [
        context.tenantId,
        context.environmentId,
        command.legalEntityId,
        line.reversalOfMovementId,
        command.supersedesStockCountId,
      ],
    );
    const priorLine = priorMovement.rows[0];
    if (
      priorMovement.rows.length !== 1 ||
      String(priorLine!.itemId).toLowerCase() !== line.itemId ||
      String(priorLine!.locationId).toLowerCase() !== command.locationId ||
      String(priorLine!.unitId) !== line.unitId ||
      databaseDecimalToScaled(String(priorLine!.quantityDelta)) !==
        -decimalToScaled(line.varianceQuantity, 'line.varianceQuantity')
    ) {
      throw postingError(
        'INVENTORY_COUNT_COMPENSATION_CONFLICT',
        `reversal line ${line.stockCountLineId} is not the exact inverse of its superseded movement`,
        { stockCountLineId: line.stockCountLineId },
      );
    }
    await sameNumberBack(line.itemId, priorLine!, line);
  }
}

type Kept = Pick<PostingStorageBinding, 'counts' | 'moves'>;
const kept = new WeakMap<StorageTargetPayloadV1, Kept>();
function keptBy(target: StorageTargetPayloadV1): Kept {
  const known = kept.get(target);
  if (known) return known;
  const { counts, moves } = resolvePostingStorage(target);
  kept.set(target, { counts, moves });
  return { counts, moves };
}

/** COUNT-ORDER-1: where this engine keeps the counts it posts, for whoever asks
 * which of them came later. */
export const postedCountsOf = (target: StorageTargetPayloadV1): PostedCounts =>
  keptBy(target).counts;

/** COUNT-ORDER-2: and its movements, for whoever asks what moved since. */
export const stockMovesOf = (target: StorageTargetPayloadV1): StockMoves =>
  keptBy(target).moves;

/**
 * COUNT-ORDER-1, COUNT-ORDER-2. A count whose stock was counted again later, by
 * a count that is posted and stands, books no difference: the later one has
 * seen it already. Outside the books the ledger check below cannot tell, because
 * it adds up only what is dated up to this count's own moment. Nor does a count
 * book what a person wrote off by hand after it was made: it may be another
 * piece, which nobody can know from here, so the line is to be counted again. A
 * sale since is no difference and holds only in the books, where the ledger
 * check below refuses it too. One refusal names all of these lines.
 */
async function assertNotOvertaken(
  client: PoolClient,
  kept: Kept,
  context: TrustedRequestContext,
  posting: Extract<ParsedPosting, { postingRole: 'correction' | 'count' }>,
): Promise<void> {
  const { command } = posting;
  const refused = await overtakenError(client, kept, context, {
    company: command.legalEntityId,
    locationId: command.locationId,
    countedAt: command.countedAt ?? command.effectiveAt,
    bookedAt: command.countedAt === undefined ? null : command.effectiveAt,
    takesBack:
      command.kind === 'reversal' ? command.supersedesStockCountId : null,
    lines: command.lines.map((line) => ({
      line: line.sourceLine,
      itemId: line.itemId,
      trackingNumber: trackingNumberOf(line),
      expected: line.expectedQuantity,
      difference: line.varianceQuantity,
    })),
  });
  if (refused) throw refused;
}

/**
 * STOCK-COUNTS. A count's expected quantity is what the ledger holds for the
 * line's item at the count's location in its legal entity, summed over every
 * live movement effective at or before the count's own instant. An initial
 * count and a correction must carry exactly that, so the variance they post
 * leaves on-hand at the counted quantity as of that instant; a stale expected
 * -- a movement posted for the item since the count was reviewed -- is refused
 * with INVENTORY_COUNT_EXPECTED_STALE, and the posting's transaction rolls
 * back: no movement, count transition or accepted receipt is committed (the
 * failed invocation itself may be recorded).
 *
 * Two consequences of "at or before the count's instant", both deliberate:
 * a movement effective at the same instant (a fixed test clock, two postings
 * inside one tick) is included in the sum; and a movement dated after the
 * count never makes it stale, because the count speaks only of its own
 * instant. The first is a statement about this inclusive sum only, not about
 * the kernel's full movement order: there, equal effective and recorded times
 * fall to the later keys of the same-instant tuple, which need not place that
 * movement before this posting's. Read under the stock-identity locks every
 * posting takes at BEGIN, so no other posting for these items at this
 * location can change the sum before this posting commits.
 *
 * A reversal is exempt. `assertStockCountCompensationAvailable` checks each
 * of its lines against the one movement that line names (same item, location
 * and unit, the exact negative quantity, a movement of the reversed count).
 * That is a per-line check, not a proof that the lines reverse every movement
 * of the reversed count exactly once; the route derives them from that
 * count's movements (`deriveReversalLines`).
 */
async function assertCountExpectedIsLedger(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  posting: Extract<ParsedPosting, { postingRole: 'correction' | 'count' }>,
): Promise<void> {
  const { command } = posting;
  if (command.kind === 'reversal') return;
  const column = (local: string) =>
    quoted(requiredField(binding.movement, local).name);
  const itemColumn = column('inventory_movement_item_id');
  const numberColumn = binding.tracking
    ? quoted(binding.tracking.movementTrackingColumn)
    : 'NULL::text';
  const posted = await client.query<{
    itemId: string;
    movedSince: boolean;
    postedQuantity: string;
    trackingNumber: string | null;
  }>(
    `SELECT ${itemColumn}::text AS "itemId", ${numberColumn} AS "trackingNumber",
            bool_or(${column('inventory_movement_recorded_at')} > $7::timestamptz) AS "movedSince",
            COALESCE(sum(${column('inventory_movement_quantity_delta')}), 0)::text AS "postedQuantity"
       FROM ${table(binding, binding.movement)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.movement.legalEntityColumn!)} = $3
        AND ${column('inventory_movement_location_id')} = $4
        AND ${itemColumn} = ANY($5::uuid[])
        AND ${column('inventory_movement_effective_at')} <= $6::timestamptz
        AND ${quoted(binding.movement.archiveColumn)} IS NULL
      GROUP BY ${itemColumn}, ${numberColumn}`,
    [
      context.tenantId,
      context.environmentId,
      command.legalEntityId,
      command.locationId,
      command.lines.map((line) => line.itemId),
      command.effectiveAt,
      command.countedAt ?? null,
    ],
  );
  // COUNT-BOOKS-1: one went and one came is a movement too: which of them the
  // counter saw is not known. Only this place counts; a sale elsewhere does not.
  const moved = new Set(
    posted.rows.flatMap((row) =>
      command.countedAt !== undefined && row.movedSince
        ? [
            countedStockKey({
              itemId: String(row.itemId),
              ...(row.trackingNumber === null
                ? {}
                : { trackingNumber: row.trackingNumber }),
            }),
          ]
        : [],
    ),
  );
  const ledger = new Map(
    posted.rows.map((row) => [
      countedStockKey({
        itemId: String(row.itemId),
        ...(row.trackingNumber === null
          ? {}
          : { trackingNumber: row.trackingNumber }),
      }),
      databaseDecimalToScaled(String(row.postedQuantity)),
    ]),
  );
  for (const line of command.lines) {
    const postedQuantity = ledger.get(countedStockKey(line)) ?? 0n;
    if (
      moved.has(countedStockKey(line)) ||
      postedQuantity !==
        decimalToScaled(line.expectedQuantity, 'line.expectedQuantity')
    ) {
      throw postingError(
        'INVENTORY_COUNT_EXPECTED_STALE',
        `stock-count line ${line.stockCountLineId} expects ${line.expectedQuantity}, but the ledger holds ${scaledToDecimal(postedQuantity)} for its item at the count's location as of ${command.effectiveAt}; review the count again`,
        {
          expectedQuantity: line.expectedQuantity,
          itemId: line.itemId,
          locationId: command.locationId,
          postedQuantity: scaledToDecimal(postedQuantity),
          stockCountLineId: line.stockCountLineId,
        },
      );
    }
  }
}

/** LOT-SERIAL-2: the count line's number, where the release declares one. */
function countLineNumberSql(
  binding: PostingStorageBinding,
  alias: string,
): string {
  const { number } = binding.counts.line;
  return number === null ? 'NULL::text' : `${alias}.${quoted(number)}`;
}

function stockCountEvidenceDigestSql(
  binding: PostingStorageBinding,
  tenantParameter: string,
  environmentParameter: string,
  legalEntityParameter: string,
  stockCountParameter: string,
): string {
  return `(SELECT md5(jsonb_build_object(
              'session', to_jsonb(count_session),
              'lines', COALESCE((
                SELECT jsonb_agg(to_jsonb(count_line)
                         ORDER BY count_line.${quoted(binding.stockCountLine.recordIdColumn)}::text)
                  FROM ${table(binding, binding.stockCountLine)} AS count_line
                 WHERE count_line.tenant_id = ${tenantParameter}
                   AND count_line.environment_id = ${environmentParameter}
                   AND count_line.${quoted(binding.stockCountLine.legalEntityColumn!)} = ${legalEntityParameter}
                   AND count_line.${quoted(binding.counts.line.count)} = ${stockCountParameter}
                   AND count_line.${quoted(binding.stockCountLine.archiveColumn)} IS NULL
              ), '[]'::jsonb)
            )::text)
       FROM ${table(binding, binding.stockCount)} AS count_session
      WHERE count_session.tenant_id = ${tenantParameter}
        AND count_session.environment_id = ${environmentParameter}
        AND count_session.${quoted(binding.stockCount.legalEntityColumn!)} = ${legalEntityParameter}
        AND count_session.${quoted(binding.stockCount.recordIdColumn)} = ${stockCountParameter}
        AND count_session.${quoted(binding.stockCount.archiveColumn)} IS NULL)`;
}

async function transitionStockCountToPosted(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  actorEnvelope: TrustedActorEnvelope,
  posting: Extract<ParsedPosting, { postingRole: 'correction' | 'count' }>,
  evidenceDigest: string,
  recordedAt: string,
): Promise<number> {
  const { command } = posting;
  // PUR-2a. The companion transaction identity is written HERE, in the same
  // compare-and-set that posts the source. The guard is `IS NULL`, so this
  // statement can only ever fill an unwritten companion identity, and the
  // evidence digest in the WHERE clause is computed from the pre-statement
  // snapshot -- it still measures the reviewed row, not the row this statement
  // is producing.
  requireAllowedChange(binding.absent(binding.stockCount), [
    [quoted(binding.counts.state), binding.counts.posted],
    [quoted(binding.stockCountRecordedAtColumn), recordedAt],
    [
      quoted(binding.stockCountActorColumn),
      actorEnvelope.actor.executionPrincipal.principalId,
    ],
    [
      quoted(binding.stockCountRelationToTransactionColumn),
      command.transactionId,
    ],
  ]);
  const result = await client.query<{ revision: number }>(
    `UPDATE ${table(binding, binding.stockCount)}
        SET ${quoted(binding.counts.state)} = $5,
            ${quoted(binding.stockCountRecordedAtColumn)} = $6::timestamptz,
            ${quoted(binding.stockCountActorColumn)} = $7,
            ${quoted(binding.stockCountRelationToTransactionColumn)} = $11::uuid,
            ${quoted(binding.stockCount.revisionColumn)} = ${quoted(binding.stockCount.revisionColumn)} + 1
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.stockCount.legalEntityColumn!)} = $3
        AND ${quoted(binding.stockCount.recordIdColumn)} = $4
        AND ${quoted(binding.counts.state)} = $8
        AND ${quoted(binding.counts.kind)} = $9
        AND ${quoted(binding.counts.place)} = $10
        AND ${quoted(binding.stockCountRelationToTransactionColumn)} IS NULL
        AND ${quoted(binding.stockCountSupersedesColumn)} IS NOT DISTINCT FROM $12::uuid
        AND ${quoted(binding.stockCount.revisionColumn)} = $13
        AND ${quoted(binding.stockCount.archiveColumn)} IS NULL
        AND ${stockCountEvidenceDigestSql(binding, '$1', '$2', '$3', '$4')} = $14
      RETURNING ${quoted(binding.stockCount.revisionColumn)}::integer AS revision`,
    [
      context.tenantId,
      context.environmentId,
      command.legalEntityId,
      command.stockCountId,
      binding.counts.posted,
      recordedAt,
      actorEnvelope.actor.executionPrincipal.principalId,
      binding.stockCountReviewedState,
      stockCountKindToStorage(binding, command.kind),
      command.locationId,
      command.transactionId,
      command.supersedesStockCountId,
      command.sourceRevision,
      evidenceDigest,
    ],
  );
  if (
    result.rowCount !== 1 ||
    result.rows[0]?.revision !== command.sourceRevision + 1
  ) {
    throw postingError(
      'INVENTORY_COUNT_EVIDENCE_CONFLICT',
      `stock count ${command.stockCountId} changed after evidence validation`,
      { stockCountId: command.stockCountId },
    );
  }
  return result.rows[0].revision;
}

async function readBackStockCountEvidence(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  posting: Extract<ParsedPosting, { postingRole: 'correction' | 'count' }>,
  movements: readonly PostedInventoryMovementV1[],
  coverage: ExecutedVerifierCoverage,
): Promise<PostedStockCountEvidenceV1> {
  const { command } = posting;
  const session = await client.query<Record<string, unknown>>(
    `SELECT ${quoted(binding.counts.kind)} AS kind,
            ${quoted(binding.counts.place)}::text AS "locationId",
            ${quoted(binding.stockCountSupersedesColumn)}::text AS "supersedesStockCountId",
            (SELECT relation.relname FROM pg_catalog.pg_class AS relation WHERE relation.oid = session.tableoid) AS "observedRelation"
       FROM ${table(binding, binding.stockCount)} AS session
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.stockCount.legalEntityColumn!)} = $3
        AND ${quoted(binding.stockCount.recordIdColumn)} = $4
        AND ${quoted(binding.counts.state)} = $5
        AND ${quoted(binding.stockCount.archiveColumn)} IS NULL`,
    [
      context.tenantId,
      context.environmentId,
      command.legalEntityId,
      command.stockCountId,
      binding.counts.posted,
    ],
  );
  if (session.rows.length !== 1) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_REJECTED',
      'stock-count session read-back did not return the posted session',
    );
  }
  coverage.observed(
    readBackStockCountEvidence,
    session.rows[0]!.observedRelation,
  );
  const lines = await client.query<Record<string, unknown>>(
    `SELECT ${quoted(binding.stockCountLine.recordIdColumn)}::text AS "stockCountLineId",
            ${quoted(binding.counts.line.item)}::text AS "itemId",
            ${quoted(binding.stockCountLineLineNumberColumn)}::text AS "sourceLine",
            ${quoted(binding.stockCountLineExpectedColumn)}::text AS "expectedQuantity",
            ${quoted(binding.stockCountLineCountedColumn)}::text AS "countedQuantity",
            ${quoted(binding.stockCountLineVarianceColumn)}::text AS "varianceQuantity",
            ${quoted(binding.stockCountLineUnitColumn)} AS "unitId",
            ${quoted(binding.stockCountLineReversalColumn)}::text AS "reversalOfMovementId",
            ${quoted(binding.stockCountLineRelationToTransactionLineColumn)}::text AS "transactionLineId",
            (SELECT relation.relname FROM pg_catalog.pg_class AS relation WHERE relation.oid = line.tableoid) AS "observedRelation"
       FROM ${table(binding, binding.stockCountLine)} AS line
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.stockCountLine.legalEntityColumn!)} = $3
        AND ${quoted(binding.counts.line.count)} = $4
        AND ${quoted(binding.stockCountLine.archiveColumn)} IS NULL
      ORDER BY ${quoted(binding.stockCountLineLineNumberColumn)}`,
    [
      context.tenantId,
      context.environmentId,
      command.legalEntityId,
      command.stockCountId,
    ],
  );
  if (lines.rows.length !== command.lines.length) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_REJECTED',
      'stock-count line read-back did not return the complete evidence set',
    );
  }
  for (const line of lines.rows) {
    coverage.observed(readBackStockCountEvidence, line.observedRelation);
  }
  const movementByLine = new Map(
    movements.map((movement) => [movement.transactionLineId, movement]),
  );
  const evidenceLines = lines.rows.map((line) => {
    const transactionLineId = String(line.transactionLineId).toLowerCase();
    const movement = movementByLine.get(transactionLineId);
    if (!movement) {
      throw postingError(
        'INVENTORY_POSTING_STORAGE_REJECTED',
        `stock-count line ${String(line.stockCountLineId)} has no posted movement`,
      );
    }
    return Object.freeze({
      countedQuantity: normalizeDatabaseDecimal(String(line.countedQuantity)),
      expectedQuantity: normalizeDatabaseDecimal(String(line.expectedQuantity)),
      itemId: String(line.itemId).toLowerCase(),
      movementId: movement.movementId,
      reversalOfMovementId: nullableUuid(line.reversalOfMovementId),
      sourceLine: String(line.sourceLine),
      stockCountLineId: String(line.stockCountLineId).toLowerCase(),
      transactionLineId,
      unitId: String(line.unitId),
      varianceQuantity: normalizeDatabaseDecimal(String(line.varianceQuantity)),
    });
  });
  const persistedSession = session.rows[0]!;
  return Object.freeze({
    kind: stockCountKindFromStorage(binding, String(persistedSession.kind)),
    lines: Object.freeze(evidenceLines),
    locationId: String(persistedSession.locationId).toLowerCase(),
    stockCountId: command.stockCountId,
    supersedesStockCountId: nullableUuid(
      persistedSession.supersedesStockCountId,
    ),
  });
}

/**
 * PUR-2a, added on review round 6. `transitionTransactionToPosted` writes TWO
 * facts to the AUTHORED transaction header -- state and revision -- and
 * observed neither independently: it checked the affected row count and the
 * revision its own `RETURNING` reported. A statement reporting on the mutation
 * it just performed is not an independent verifier, and `state` was not read at
 * all, so writing a wrong-but-valid state alongside a correct revision
 * increment survived.
 *
 * This is the authored twin of what rounds 2, 3 and 5 found on the
 * companion-origin path. The companion header is covered by
 * `assertCompanionIdentitiesPersisted`; adjustment and transfer had nothing.
 */
async function assertAuthoredTransactionPersisted(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  command: DerivedPostingCommand,
  expectedRevision: number,
  priorRow: Readonly<Record<string, unknown>>,
  coverage: ExecutedVerifierCoverage,
): Promise<void> {
  const persisted = await client.query<Record<string, unknown>>(
    `SELECT ${quoted(binding.transactionStateColumn)} AS state,
            ${quoted(binding.transaction.revisionColumn)}::integer AS revision,
            to_jsonb(header) AS "persistedRow",
            (SELECT relation.relname FROM pg_catalog.pg_class AS relation WHERE relation.oid = header.tableoid) AS "observedRelation"
       FROM ${table(binding, binding.transaction)} AS header
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.transaction.legalEntityColumn!)} = $3
        AND ${quoted(binding.transaction.recordIdColumn)} = $4
        AND ${quoted(binding.transaction.archiveColumn)} IS NULL`,
    [
      context.tenantId,
      context.environmentId,
      command.legalEntityId,
      command.transactionId,
    ],
  );
  const row = persisted.rows[0];
  if (persisted.rows.length !== 1 || !row) {
    throw postingError(
      'INVENTORY_TRANSACTION_STATE_CONFLICT',
      `transaction ${command.transactionId} did not persist the posted state its transition wrote`,
      { transactionId: command.transactionId },
    );
  }
  coverage.observed(assertAuthoredTransactionPersisted, row.observedRelation);
  const persistedRow = persistedRowObject(row.persistedRow);
  const wrote = 'did not persist the posted state its transition wrote';
  // The authored transition writes exactly two columns. Round 7 accounted for
  // the other nine by pointing at the compare-and-set WHERE clause; round 8
  // replaced that argument with a comparison, because a clause that pinned a
  // column BEFORE the write says nothing about the row after it. Each is now
  // proved identical to the snapshot the lock froze.
  assertPersistedRowVerified(
    `transaction ${command.transactionId}`,
    'INVENTORY_TRANSACTION_STATE_CONFLICT',
    binding.transaction,
    row.persistedRow,
    { transactionId: command.transactionId },
    [
      verified(
        binding.transactionStateColumn,
        String(row.state) === binding.transactionPostedState,
        wrote,
      ),
      verified(
        binding.transaction.revisionColumn,
        Number(row.revision) === expectedRevision,
        wrote,
      ),
      ...preservedColumns(
        priorRow,
        persistedRow ?? {},
        'was altered in a column its posting transition does not write',
        [
          'tenant_id',
          'environment_id',
          binding.transaction.legalEntityColumn!,
          binding.transaction.recordIdColumn,
          binding.transaction.archiveColumn,
          binding.transactionTypeColumn,
          ...(
            [
              'inventory_transaction_number',
              'inventory_transaction_reason_code',
              'inventory_transaction_reason_narrative',
              'inventory_transaction_source_type',
              'inventory_transaction_source_id',
              'inventory_transaction_effective_at',
              'inventory_transaction_recorded_at',
              'inventory_transaction_actor_id',
            ] as const
          ).map((local) => requiredField(binding.transaction, local).name),
        ],
      ),
    ],
  );
}

async function transitionTransactionToPosted(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  posting: ParsedPosting,
  lineSetDigest: string,
): Promise<number> {
  const { command } = posting;
  const effectiveAtColumn = requiredField(
    binding.transaction,
    'inventory_transaction_effective_at',
  ).name;
  const reasonCodeColumn = requiredField(
    binding.transaction,
    'inventory_transaction_reason_code',
  ).name;
  const reasonNarrativeColumn = requiredField(
    binding.transaction,
    'inventory_transaction_reason_narrative',
  ).name;
  const sourceTypeColumn = requiredField(
    binding.transaction,
    'inventory_transaction_source_type',
  ).name;
  const sourceIdColumn = requiredField(
    binding.transaction,
    'inventory_transaction_source_id',
  ).name;
  requireAllowedChange(binding.absent(binding.transaction), [
    [quoted(binding.transactionStateColumn), binding.transactionPostedState],
  ]);
  const result = await client.query(
    `UPDATE ${table(binding, binding.transaction)}
        SET ${quoted(binding.transactionStateColumn)} = $4,
            ${quoted(binding.transaction.revisionColumn)} = ${quoted(binding.transaction.revisionColumn)} + 1
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.transaction.legalEntityColumn!)} = $3
        AND ${quoted(binding.transaction.recordIdColumn)} = $5
        AND ${quoted(binding.transactionStateColumn)} = $6
        AND ${quoted(binding.transactionTypeColumn)} = $7
        AND ${quoted(effectiveAtColumn)} = $8::timestamptz
        AND ${quoted(reasonCodeColumn)} IS NOT DISTINCT FROM $9
        AND ${quoted(reasonNarrativeColumn)} IS NOT DISTINCT FROM $10
        AND ${quoted(sourceTypeColumn)} = $11
        AND ${quoted(sourceIdColumn)} = $12
        AND ${quoted(binding.transaction.revisionColumn)} = $13
        AND ${quoted(binding.transaction.archiveColumn)} IS NULL
        AND ${inventoryLineSetDigestSql(binding, '$1', '$2', '$3', '$5')} = $14
      RETURNING ${quoted(binding.transaction.revisionColumn)}::integer AS revision`,
    [
      context.tenantId,
      context.environmentId,
      command.legalEntityId,
      binding.transactionPostedState,
      command.transactionId,
      binding.transactionDraftState,
      transactionType(posting.family, posting.postingRole),
      command.effectiveAt,
      command.reason.code || null,
      command.reason.narrative,
      command.sourceType,
      command.sourceId,
      command.sourceRevision,
      lineSetDigest,
    ],
  );
  if (result.rowCount !== 1) {
    throw postingError(
      'INVENTORY_TRANSACTION_STATE_CONFLICT',
      `transaction ${command.transactionId} is not an active draft`,
      { transactionId: command.transactionId },
    );
  }
  const revision = Number((result.rows[0] as { revision?: unknown }).revision);
  if (
    !Number.isSafeInteger(revision) ||
    revision !== command.sourceRevision + 1
  ) {
    throw postingError(
      'INVENTORY_TRANSACTION_STATE_CONFLICT',
      `transaction ${command.transactionId} returned an invalid posted revision`,
      { transactionId: command.transactionId },
    );
  }
  return revision;
}

function inventoryLineSetDigestSql(
  binding: PostingStorageBinding,
  tenantParameter: string,
  environmentParameter: string,
  legalEntityParameter: string,
  transactionParameter: string,
): string {
  const alias = 'active_transaction_line';
  return `(SELECT md5(COALESCE(
              jsonb_agg(
                to_jsonb(${alias})
                ORDER BY ${alias}.${quoted(binding.transactionLine.recordIdColumn)}::text
              )::text,
              '[]'
            ))
       FROM ${table(binding, binding.transactionLine)} AS ${alias}
      WHERE ${alias}.tenant_id = ${tenantParameter}
        AND ${alias}.environment_id = ${environmentParameter}
        AND ${alias}.${quoted(binding.transactionLine.legalEntityColumn!)} = ${legalEntityParameter}
        AND ${alias}.${quoted(binding.transactionLineRelationToTransactionColumn)} = ${transactionParameter}
        AND ${alias}.${quoted(binding.transactionLine.archiveColumn)} IS NULL)`;
}

/**
 * PUR-2a, rebuilt on review round 5. This SELECTED the committed movements and
 * mapped them into the result without comparing anything but the row count, so
 * every value it returned -- and every value the receipt then recorded -- was
 * whatever storage happened to hold.
 *
 * The sharpest instance: `insertMovements` writes TWO companion relations, the
 * direct transaction and the transaction line, and this read only the line.
 * Nothing in the model ties them together -- the compiler lowers each declared
 * relation to its own foreign key over scope plus record id, and asserts
 * nothing about a movement's transaction being the parent of its line. So a
 * movement could name one posting's companion header and another's line, with
 * both foreign keys satisfied, every companion projection assertion passing,
 * and the mismatch invisible until an unrelated natural replay compared them.
 *
 * It is now a verifier: every field `insertMovements` writes is read back and
 * compared against what was planned, and the line's parent transaction is
 * joined and required to be the same transaction the movement names directly.
 */
/**
 * PUR-2a round 9's eighth writer, observed.
 *
 * Every movement insert fires the trigger the compiled target declares as
 * `factStorage.companion.reservationTriggerName`, which copies the movement's
 * columns into `factStorage.companion`. Nine review rounds of evidence never
 * named that table, and nothing in the kernel read it.
 *
 * WHY IT IS LOAD-BEARING, and this is the part that is easy to get wrong. The
 * movement table's own `effectIdentityUnique` contains `record_id`, minted
 * fresh on every posting, so it can NEVER collide between two postings -- it
 * is not a duplicate-effect guard, and it carries `record_id` because a
 * partitioned table's unique constraint must carry its partition key. The
 * companion's PRIMARY KEY omits `business_period` and `record_id`, so it is
 * the ONLY thing in the system that reserves a natural effect. The `23505`
 * raced-replay branch in `#post`, whose refusal reads "a natural effect
 * identity was claimed by a different posting", depends entirely on it.
 *
 * The foreign key runs companion -> movement `ON DELETE RESTRICT`, so a
 * movement with NO reservation row violates no constraint. A reservation that
 * silently failed to appear would leave the raced-replay refusal unreachable
 * and a second posting free to commit the same natural effect -- silent until
 * something reconciles it, which is why this refuses and rolls back.
 */
/**
 * The module relations THIS transaction has written, counted by PostgreSQL
 * rather than declared by the kernel.
 *
 * `pg_stat_xact_user_tables` carries per-relation tuple counters for work not
 * yet flushed to the cumulative statistics. **They do NOT reset at
 * transaction boundaries** -- measured: a session that inserts 1000 rows, then
 * opens a new transaction, still reports those 1000 before the new transaction
 * writes anything, and the posting service borrows pooled connections. So the
 * write set is a DELTA against a baseline taken inside this transaction, never
 * the raw counters.
 *
 * Cost, measured on 20 relations one of which carried 200k rows: 4.5ms per
 * snapshot, and it does not grow with table size because the counters live in
 * memory. The alternative -- scanning every relation for rows whose `xmin` is
 * this transaction -- agreed exactly on the answer and cost 11x more at that
 * trivial scale, growing with the data. That is why this is affordable per
 * posting and that one is not.
 */
async function moduleWriteCounters(
  client: PoolClient,
  binding: PostingStorageBinding,
): Promise<ReadonlyMap<string, bigint>> {
  const result = await client.query<{ relname: string; written: string }>(
    `SELECT relname, (n_tup_ins + n_tup_upd + n_tup_del)::text AS written
       FROM pg_catalog.pg_stat_xact_user_tables
      WHERE schemaname = $1
        AND (n_tup_ins + n_tup_upd + n_tup_del) > 0`,
    [binding.schemaName],
  );
  return new Map(
    result.rows.map((row) => [String(row.relname), BigInt(row.written)]),
  );
}

/**
 * OBSERVE the module-plane write set and require the derived inventory to
 * contain it.
 *
 * This is the backstop the derivation cannot be on its own. The compiled target
 * declares an entity's table, its partitions and its effect-reservation
 * companion, but it declares NOTHING about the movement -> balance projection
 * edge -- that edge is a materializer convention this service reconstructs
 * independently, which round 1 correctly called the same omission generator one
 * level up (`module-writer-edges-are-convention-not-declaration`).
 *
 * This does not ask the target what was written. It asks PostgreSQL, and
 * refuses before commit when the answer contains a relation no read-back is
 * registered for.
 *
 * WHAT IT COVERS, narrowed after round 2 and NOT to be restated more strongly:
 * tuple DML -- inserts, updates and deletes -- that has ALREADY EXECUTED on a
 * module user table at the moment of this snapshot. That is a backstop for
 * writers the derivation cannot see, and it is not a transaction-complete
 * write set.
 *
 * WHAT IT DOES NOT COVER, and the first one is a real hole in the older claim:
 *
 *  - A `CONSTRAINT TRIGGER ... DEFERRABLE INITIALLY DEFERRED` fires at COMMIT,
 *    AFTER this snapshot. Its writes are invisible here and there is no second
 *    observation. The movement's own writes keep the observation non-empty, so
 *    the empty guard does not catch it either. **No such trigger exists in this
 *    repository today** -- measured, and CORRECTED by
 *    `posting-kernel-admission` under `5g3-prog` A6, because the sentence that
 *    stood here was false: it said there is no `CREATE CONSTRAINT TRIGGER`
 *    anywhere, and `db/migrations/0005_release_activation_kernel.sql` creates
 *    FOUR. They are PLATFORM-plane, on release-activation tables this query
 *    filters out by schema, so no such trigger writes a MODULE relation and the
 *    vector below stays dormant -- but the reason is the plane, not their
 *    absence. The `DEFERRABLE INITIALLY DEFERRED` declarations in migration
 *    0006 are platform-plane FK and unique CONSTRAINTS, which check rather than
 *    write. So this is an unclosed vector rather than a live defect, and it is
 *    filed as
 *    `posting-write-observation-misses-deferred-triggers` with the control that
 *    would settle it.
 *  - Anything that is not tuple DML on a user table.
 *  - The platform plane, which this query filters out by schema.
 *
 * `SET CONSTRAINTS ALL IMMEDIATE` before the snapshot is the candidate repair
 * for the first bullet. It is NOT applied here because it cannot be verified
 * without a database and this path is Band A; shipping it unverified would be
 * worse than stating the limit.
 *
 * SCOPE, and it is the same boundary as everything else in this file: the view
 * is filtered to the MODULE schema. Platform-plane writes -- trust documents,
 * the semantic-operation receipt, the aggregate-generation advance -- are not
 * observed here and stay filed as
 * `posting-platform-plane-writes-not-row-complete`.
 */
async function assertObservedWriteSetIsDerived(
  client: PoolClient,
  binding: PostingStorageBinding,
  baseline: ReadonlyMap<string, bigint>,
): Promise<void> {
  const current = await moduleWriteCounters(client, binding);
  const written = [...current.entries()]
    .filter(([relation, count]) => count > (baseline.get(relation) ?? 0n))
    .map(([relation]) => relation);
  // AN OBSERVER THAT SEES NOTHING PASSES EVERYTHING, so the empty case is a
  // refusal rather than a silent success. Every posting inserts at least one
  // movement, so an empty write set means this check is not observing -- a
  // wrong schema filter, a view the role cannot read, or a baseline taken in
  // the wrong transaction would all look like unbroken green otherwise.
  if (written.length === 0) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_REJECTED',
      'the module write set observed for this posting is empty, so nothing was observed at all',
      { schema: binding.schemaName },
    );
  }
  const undeclared = written
    .filter((relation) => !binding.writerInventory.has(relation))
    .sort();
  if (undeclared.length > 0) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_REJECTED',
      `this posting wrote module relations the compiled writer inventory does not derive: ${undeclared.join(', ')}`,
      { observed: written.sort().join(', ') },
    );
  }
}

/**
 * posting-kernel-admission (5g3-prog R3). The executed verifiers, compared
 * EXACTLY with the observed write set, before commit.
 *
 * Both sides are observations. The write set is PostgreSQL's per-transaction
 * tuple counters, snapshotted fresh here as a delta against the baseline taken
 * at BEGIN -- the same instrument `assertObservedWriteSetIsDerived` uses, and
 * deliberately not its result, so that this check reads the counters after the
 * last verifier ran. The executed set is the token ledger, where each token was
 * minted by a verifier from the `tableoid` of a row it read.
 *
 * Four refusals, each its own vacuity vector:
 *
 *  - an empty write set: an observer that sees nothing passes everything;
 *  - a token whose verifier is not REGISTERED for that relation: coverage may
 *    only be claimed by the read-back construction proved for it;
 *  - a written relation with no executed verifier: the survivor the review
 *    named -- delete one verifier CALL and the registry is still satisfied;
 *  - an executed verifier for a relation this posting did not write: a token
 *    is a claim about this transaction's writes, and a wrong claim is refused
 *    rather than read as extra coverage.
 *
 * This function calls no verifier and no verifier calls it; it repairs
 * nothing (AGENTS.md section 6, repair-before-measure). The partitioned movement
 * parent never appears on either side -- measured: an insert routed through it
 * counts on the leaf partition only, and a row read through it carries the
 * partition's `tableoid` -- so the parent's registration is construction-time
 * only.
 */
async function assertExecutedVerifiersCoverWriteSet(
  client: PoolClient,
  binding: PostingStorageBinding,
  baseline: ReadonlyMap<string, bigint>,
  coverage: ExecutedVerifierCoverage,
): Promise<void> {
  const current = await moduleWriteCounters(client, binding);
  const written = new Set(
    [...current.entries()]
      .filter(([relation, count]) => count > (baseline.get(relation) ?? 0n))
      .map(([relation]) => relation),
  );
  if (written.size === 0) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_REJECTED',
      'the module write set observed before commit is empty, so verifier coverage was compared against nothing',
      { schema: binding.schemaName },
    );
  }
  const executed = coverage.tokens;
  for (const [relation, verifiers] of executed) {
    const registered = binding.writerVerifiers.get(relation);
    const unregistered = [...verifiers]
      .filter((verifier) => !registered?.has(verifier))
      .sort();
    if (unregistered.length > 0) {
      throw postingError(
        'INVENTORY_POSTING_STORAGE_REJECTED',
        `verifiers recorded coverage for a module relation they are not registered against: ${relation} by ${unregistered.join(', ')}`,
        { relation },
      );
    }
  }
  const unobserved = [...written]
    .filter((relation) => !executed.has(relation))
    .sort();
  if (unobserved.length > 0) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_REJECTED',
      `this posting wrote module relations no executed verifier observed: ${unobserved.join(', ')}`,
      { observed: [...written].sort().join(', ') },
    );
  }
  const unwritten = [...executed.keys()]
    .filter((relation) => !written.has(relation))
    .sort();
  if (unwritten.length > 0) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_REJECTED',
      `verifiers executed for module relations this posting did not write: ${unwritten.join(', ')}`,
      { observed: [...written].sort().join(', ') },
    );
  }
}

async function assertMovementEffectReservations(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  legalEntityId: string,
  movements: readonly PlannedMovement[],
  coverage: ExecutedVerifierCoverage,
): Promise<void> {
  const reservation = binding.movementEffectReservation;
  const ids = movements.map((movement) => movement.movementId);
  const result = await client.query<Record<string, unknown>>(
    `SELECT reservation.${quoted(reservation.movementIdColumn)}::text AS "movementId",
            reservation.${quoted(reservation.tenantColumn)}::text AS "tenantId",
            reservation.${quoted(reservation.environmentColumn)}::text AS "environmentId",
            reservation.${quoted(reservation.legalEntityColumn)}::text AS "legalEntityId",
            reservation.${quoted(reservation.businessPeriodColumn)}::text AS "businessPeriod",
            reservation.${quoted(reservation.effectTuple.sourceType)} AS "sourceType",
            reservation.${quoted(reservation.effectTuple.sourceId)} AS "sourceId",
            reservation.${quoted(reservation.effectTuple.sourceLine)} AS "sourceLine",
            reservation.${quoted(reservation.effectTuple.sourceRevision)}::integer AS "sourceRevision",
            reservation.${quoted(reservation.effectTuple.postingRole)} AS "postingRole",
            to_jsonb(reservation) AS "persistedRow",
            (SELECT relation.relname FROM pg_catalog.pg_class AS relation WHERE relation.oid = reservation.tableoid) AS "observedRelation"
       FROM ${quoted(binding.schemaName)}.${quoted(reservation.tableName)} AS reservation
      WHERE reservation.${quoted(reservation.tenantColumn)} = $1
        AND reservation.${quoted(reservation.environmentColumn)} = $2
        AND reservation.${quoted(reservation.legalEntityColumn)} = $3
        AND reservation.${quoted(reservation.movementIdColumn)} = ANY($4::uuid[])`,
    [context.tenantId, context.environmentId, legalEntityId, ids],
  );
  // Exact one-to-one. Zero rows means the reservation never happened and the
  // raced-replay refusal is unreachable; extra rows mean one movement reserved
  // more than one natural effect.
  if (result.rows.length !== movements.length) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_REJECTED',
      'the movement effect reservation did not reserve exactly one natural effect for each movement this posting appended',
      {
        movements: String(movements.length),
        reservations: String(result.rows.length),
      },
    );
  }
  const byId = new Map<string, Record<string, unknown>>();
  for (const row of result.rows) {
    coverage.observed(assertMovementEffectReservations, row.observedRelation);
    const movementId = String(row.movementId).toLowerCase();
    if (byId.has(movementId)) {
      throw postingError(
        'INVENTORY_POSTING_STORAGE_REJECTED',
        'one movement carries more than one effect reservation',
        { movementId },
      );
    }
    byId.set(movementId, row);
  }
  for (const movement of movements) {
    const row = byId.get(movement.movementId);
    if (!row) {
      throw postingError(
        'INVENTORY_POSTING_STORAGE_REJECTED',
        `movement ${movement.movementId} reserved no natural effect`,
        { movementId: movement.movementId },
      );
    }
    // The reservation is a trigger-written COPY of the movement, so every
    // column it carries is compared against what this posting planned. There
    // is nothing on it the posting does not determine, and therefore nothing
    // to preserve.
    const copied = 'does not copy the movement this posting appended';
    const effect = 'does not reserve the natural effect this posting claimed';
    assertPersistedRowVerified(
      `effect reservation for movement ${movement.movementId}`,
      'INVENTORY_POSTING_STORAGE_REJECTED',
      reservation,
      row.persistedRow,
      { movementId: movement.movementId },
      [
        verified(
          reservation.tenantColumn,
          String(row.tenantId).toLowerCase() === context.tenantId,
          copied,
        ),
        verified(
          reservation.environmentColumn,
          String(row.environmentId).toLowerCase() === context.environmentId,
          copied,
        ),
        verified(
          reservation.legalEntityColumn,
          String(row.legalEntityId).toLowerCase() === legalEntityId,
          copied,
        ),
        verified(
          reservation.businessPeriodColumn,
          String(row.businessPeriod) === movement.businessPeriod,
          copied,
        ),
        verified(
          reservation.movementIdColumn,
          String(row.movementId).toLowerCase() === movement.movementId,
          copied,
        ),
        // The five-column effect tuple. This is the reservation's whole
        // purpose: these columns plus the tenancy triple ARE the primary key
        // that refuses a second posting of the same natural effect.
        verified(
          reservation.effectTuple.sourceType,
          String(row.sourceType) === movement.sourceType,
          effect,
        ),
        verified(
          reservation.effectTuple.sourceId,
          String(row.sourceId).toLowerCase() === movement.sourceId,
          effect,
        ),
        verified(
          reservation.effectTuple.sourceLine,
          String(row.sourceLine) === movement.sourceLine,
          effect,
        ),
        verified(
          reservation.effectTuple.sourceRevision,
          Number(row.sourceRevision) === movement.sourceRevision,
          effect,
        ),
        verified(
          reservation.effectTuple.postingRole,
          String(row.postingRole) ===
            movementPostingRole(binding, movement.postingRole),
          effect,
        ),
      ],
    );
  }
}

async function readBackMovements(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  legalEntityId: string,
  movements: readonly PlannedMovement[],
  posting: ParsedPosting,
  expectedActorId: string,
  coverage: ExecutedVerifierCoverage,
): Promise<readonly PostedInventoryMovementV1[]> {
  const ids = movements.map((movement) => movement.movementId);
  const result = await client.query<Record<string, unknown>>(
    `SELECT movement.${quoted(binding.movement.recordIdColumn)} AS "movementId",
            movement.tenant_id::text AS "tenantId",
            movement.environment_id::text AS "environmentId",
            movement.${quoted(binding.movement.legalEntityColumn!)}::text AS "legalEntityId",
            movement.${quoted(binding.movementBusinessPeriodColumn)}::text AS "businessPeriod",
            movement.${quoted(requiredField(binding.movement, 'inventory_movement_item_id').name)}::text AS "itemId",
            movement.${quoted(requiredField(binding.movement, 'inventory_movement_location_id').name)}::text AS "locationId",
            movement.${quoted(requiredField(binding.movement, 'inventory_movement_quantity_delta').name)}::text AS "quantityDelta",
            movement.${quoted(requiredField(binding.movement, 'inventory_movement_unit_id').name)} AS "unitId",
            to_char(movement.${quoted(requiredField(binding.movement, 'inventory_movement_effective_at').name)} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "effectiveAt",
            to_char(movement.${quoted(requiredField(binding.movement, 'inventory_movement_recorded_at').name)} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "recordedAt",
            movement.${quoted(requiredField(binding.movement, 'inventory_movement_source_type').name)} AS "sourceType",
            movement.${quoted(requiredField(binding.movement, 'inventory_movement_source_id').name)} AS "sourceId",
            movement.${quoted(requiredField(binding.movement, 'inventory_movement_source_line').name)} AS "sourceLine",
            movement.${quoted(requiredField(binding.movement, 'inventory_movement_source_revision').name)}::integer AS "sourceRevision",
            movement.${quoted(requiredField(binding.movement, 'inventory_movement_posting_role').name)} AS "postingRole",
            movement.${quoted(requiredField(binding.movement, 'inventory_movement_reason_code').name)} AS "reasonCode",
            movement.${quoted(requiredField(binding.movement, 'inventory_movement_reason_narrative').name)} AS "reasonNarrative",
            movement.${quoted(requiredField(binding.movement, 'inventory_movement_actor_id').name)} AS "actorId",
            movement.${quoted(requiredField(binding.movement, 'inventory_movement_stock_dimension_set_version').name)} AS "stockVersion",
            ${binding.tracking ? `movement.${quoted(binding.tracking.movementTrackingColumn)}` : 'NULL::text'} AS "trackingNumber",
            movement.${quoted(binding.movementReversalOfMovementColumn)}::text AS "reversalOfMovementId",
            movement.${quoted(binding.movementRelationToLineColumn)}::text AS "transactionLineId",
            movement.${quoted(binding.movementRelationToTransactionColumn)}::text AS "transactionId",
            movement.${quoted(binding.movement.revisionColumn)}::integer AS "revision",
            movement.${quoted(binding.movement.archiveColumn)}::text AS "archivedAt",
            to_jsonb(movement) AS "persistedRow",
            companion_line.${quoted(binding.transactionLineRelationToTransactionColumn)}::text AS "lineParentTransactionId",
            (SELECT relation.relname FROM pg_catalog.pg_class AS relation WHERE relation.oid = movement.tableoid) AS "observedRelation"
       FROM ${table(binding, binding.movement)} AS movement
       JOIN ${table(binding, binding.transactionLine)} AS companion_line
         ON companion_line.tenant_id = movement.tenant_id
        AND companion_line.environment_id = movement.environment_id
        AND companion_line.${quoted(binding.transactionLine.legalEntityColumn!)} = movement.${quoted(binding.movement.legalEntityColumn!)}
        AND companion_line.${quoted(binding.transactionLine.recordIdColumn)} = movement.${quoted(binding.movementRelationToLineColumn)}
      WHERE movement.tenant_id = $1 AND movement.environment_id = $2
        AND movement.${quoted(binding.movement.legalEntityColumn!)} = $3
        AND movement.${quoted(binding.movement.recordIdColumn)} = ANY($4::uuid[])`,
    [context.tenantId, context.environmentId, legalEntityId, ids],
  );
  if (result.rows.length !== movements.length) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_REJECTED',
      'movement read-back did not return the complete committed set',
    );
  }
  // Coverage is minted from the PARTITION each row came back from, which is
  // the relation PostgreSQL counted the insert on.
  for (const row of result.rows) {
    coverage.observed(readBackMovements, row.observedRelation);
  }
  const { command } = posting;
  const byId = new Map(result.rows.map((row) => [String(row.movementId), row]));
  return Object.freeze(
    movements.map((movement) => {
      const row = byId.get(movement.movementId);
      if (!row) {
        throw postingError(
          'INVENTORY_POSTING_STORAGE_REJECTED',
          `movement ${movement.movementId} is absent from read-back`,
        );
      }
      // A movement is a CREATE, so every column it carries was written by this
      // posting and every proof below is a comparison against what was
      // planned. There is nothing to preserve.
      const pairing =
        'does not name the companion transaction and line it was written for';
      const planned = 'was not persisted as it was planned';
      assertPersistedRowVerified(
        `movement ${movement.movementId}`,
        'INVENTORY_POSTING_STORAGE_REJECTED',
        binding.movement,
        row.persistedRow,
        { movementId: movement.movementId },
        [
          // Both companion relations, and the fact that they agree. Nothing in
          // the storage model ties a movement's transaction to the parent of
          // its own transaction line, so this join is the only place the
          // pairing is asserted. A movement naming one posting's header and
          // another's line satisfies every foreign key.
          verified(
            binding.movementRelationToTransactionColumn,
            String(row.transactionId).toLowerCase() === command.transactionId &&
              String(row.lineParentTransactionId).toLowerCase() ===
                command.transactionId,
            pairing,
          ),
          verified(
            binding.movementRelationToLineColumn,
            String(row.transactionLineId).toLowerCase() ===
              movement.transactionLineId,
            pairing,
          ),
          verified(
            'tenant_id',
            String(row.tenantId).toLowerCase() === context.tenantId,
            planned,
          ),
          verified(
            'environment_id',
            String(row.environmentId).toLowerCase() === context.environmentId,
            planned,
          ),
          verified(
            binding.movement.legalEntityColumn!,
            String(row.legalEntityId).toLowerCase() === legalEntityId,
            planned,
          ),
          verified(
            binding.movement.recordIdColumn,
            String(row.movementId).toLowerCase() === movement.movementId,
            planned,
          ),
          verified(
            requiredField(binding.movement, 'inventory_movement_item_id').name,
            String(row.itemId).toLowerCase() === movement.itemId,
            planned,
          ),
          verified(
            requiredField(binding.movement, 'inventory_movement_location_id')
              .name,
            String(row.locationId).toLowerCase() === movement.locationId,
            planned,
          ),
          verified(
            requiredField(binding.movement, 'inventory_movement_quantity_delta')
              .name,
            normalizeDatabaseDecimal(String(row.quantityDelta)) ===
              movement.quantityDelta,
            planned,
          ),
          verified(
            requiredField(binding.movement, 'inventory_movement_unit_id').name,
            String(row.unitId) === movement.unitId,
            planned,
          ),
          verified(
            requiredField(binding.movement, 'inventory_movement_effective_at')
              .name,
            String(row.effectiveAt) === movement.effectiveAt,
            planned,
          ),
          verified(
            requiredField(binding.movement, 'inventory_movement_recorded_at')
              .name,
            String(row.recordedAt) === movement.recordedAt,
            planned,
          ),
          verified(
            binding.movementBusinessPeriodColumn,
            String(row.businessPeriod) === movement.businessPeriod,
            planned,
          ),
          verified(
            requiredField(binding.movement, 'inventory_movement_source_type')
              .name,
            String(row.sourceType) === movement.sourceType,
            planned,
          ),
          verified(
            requiredField(binding.movement, 'inventory_movement_source_id')
              .name,
            String(row.sourceId).toLowerCase() === movement.sourceId,
            planned,
          ),
          verified(
            requiredField(binding.movement, 'inventory_movement_source_line')
              .name,
            String(row.sourceLine) === movement.sourceLine,
            planned,
          ),
          verified(
            requiredField(
              binding.movement,
              'inventory_movement_source_revision',
            ).name,
            Number(row.sourceRevision) === movement.sourceRevision,
            planned,
          ),
          verified(
            requiredField(binding.movement, 'inventory_movement_posting_role')
              .name,
            String(row.postingRole) ===
              movementPostingRole(binding, movement.postingRole),
            planned,
          ),
          verified(
            requiredField(
              binding.movement,
              'inventory_movement_stock_dimension_set_version',
            ).name,
            String(row.stockVersion) ===
              (movement.stockDimensionSetVersion === 'v2'
                ? binding.tracking?.movementStockVersionV2
                : binding.movementStockVersionV1),
            planned,
          ),
          // LOT-SERIAL-1: the tracking member, exactly as planned (null on v1).
          ...(binding.tracking
            ? [
                verified(
                  binding.tracking.movementTrackingColumn,
                  (row.trackingNumber === null
                    ? null
                    : String(row.trackingNumber)) === movement.trackingNumber,
                  planned,
                ),
              ]
            : []),
          verified(
            requiredField(binding.movement, 'inventory_movement_actor_id').name,
            String(row.actorId) === expectedActorId,
            planned,
          ),
          verified(
            requiredField(binding.movement, 'inventory_movement_reason_code')
              .name,
            (row.reasonCode === null ? '' : String(row.reasonCode)) ===
              command.reason.code,
            planned,
          ),
          verified(
            requiredField(
              binding.movement,
              'inventory_movement_reason_narrative',
            ).name,
            (row.reasonNarrative === null
              ? null
              : String(row.reasonNarrative)) === command.reason.narrative,
            planned,
          ),
          verified(
            binding.movementReversalOfMovementColumn,
            nullableUuid(row.reversalOfMovementId) ===
              movement.reversalOfMovementId,
            planned,
          ),
          // A movement is a create and must be active. Round 7 found both
          // escaping every committed observation.
          verified(
            binding.movement.revisionColumn,
            Number(row.revision) === companionInitialRevision,
            planned,
          ),
          verified(
            binding.movement.archiveColumn,
            row.archivedAt === null,
            planned,
          ),
        ],
      );
      return Object.freeze({
        ...(movement.postingRole === 'return' ||
        movement.postingRole === 'sendBack' ||
        movement.postingRole === 'takeBack'
          ? { reversalOfMovementId: String(row.reversalOfMovementId) }
          : {}),
        businessPeriod: String(row.businessPeriod),
        effectiveAt: String(row.effectiveAt),
        itemId: String(row.itemId),
        locationId: String(row.locationId),
        movementId: String(row.movementId),
        postingRole: postingRoleFromStorage(binding, String(row.postingRole)),
        quantityDelta: normalizeDatabaseDecimal(String(row.quantityDelta)),
        recordedAt: String(row.recordedAt),
        sourceId: String(row.sourceId),
        sourceLine: String(row.sourceLine),
        sourceRevision: Number(row.sourceRevision),
        sourceType: String(row.sourceType),
        stockDimensionSetVersion: movement.stockDimensionSetVersion,
        ...(movement.trackingNumber === null
          ? {}
          : { trackingNumber: String(row.trackingNumber) }),
        transactionLineId: String(row.transactionLineId),
        unitId: String(row.unitId),
      });
    }),
  );
}

/**
 * PUR-2a, round 8. The seventh writer, and the one no read-back saw.
 *
 * Round 8 found that inserting a movement is not one write. An `AFTER INSERT`
 * trigger on the movement table upserts the browsable posted-stock balance in
 * the SAME transaction, and the only thing checking it was its own
 * `ROW_COUNT` -- a mutating statement reporting on itself, which this packet
 * had already rejected as evidence for the headers it writes directly. A
 * wrong-but-valid balance therefore committed on a successful posting and
 * stayed silent until reconciliation independently recomputed it.
 *
 * These two functions close that. The snapshot is taken under the stock
 * identity locks the posting has held since before any work, and the
 * verification recomputes the ledger from the movement rows themselves and
 * compares the balance the trigger produced against it.
 */
interface PostedStockBalanceSnapshot {
  readonly priorRow: Record<string, unknown>;
  readonly revision: number;
}

interface PostedStockBalanceCapture {
  readonly activeRows: number;
  readonly balances: ReadonlyMap<string, PostedStockBalanceSnapshot>;
}

interface AffectedStockIdentity {
  readonly itemId: string;
  readonly key: string;
  readonly locationId: string;
  readonly movements: number;
  readonly unitIds: ReadonlySet<string>;
}

function affectedStockIdentities(
  movements: readonly PlannedMovement[],
): readonly AffectedStockIdentity[] {
  const grouped = Map.groupBy(
    movements,
    (movement) => `${movement.itemId}\u001f${movement.locationId}`,
  );
  return [...grouped].map(([key, identityMovements]) =>
    Object.freeze({
      itemId: identityMovements[0]!.itemId,
      key,
      locationId: identityMovements[0]!.locationId,
      movements: identityMovements.length,
      unitIds: new Set(identityMovements.map((movement) => movement.unitId)),
    }),
  );
}

/**
 * An INDEPENDENT expression of the projection's documented row identity. It is
 * deliberately not imported from the materializer that installs the trigger:
 * one expression checking itself proves nothing, so this is a second one, and
 * a change to either side makes the posting refuse.
 */
function postedStockBalanceIdentitySql(
  tenantParameter: string,
  environmentParameter: string,
  legalEntityParameter: string,
  itemParameter: string,
  locationParameter: string,
): string {
  return `overlay(
            overlay(
              md5(jsonb_build_array(
                'northstar.posted-stock-balance-row/v1',
                ${tenantParameter}::uuid::text,
                ${environmentParameter}::uuid::text,
                ${legalEntityParameter}::uuid::text,
                ${itemParameter}::uuid::text,
                ${locationParameter}::uuid::text
              )::text)
              placing '4' from 13 for 1
            )
            placing '8' from 17 for 1
          )::uuid::text`;
}

async function capturePostedStockBalances(
  client: PoolClient,
  binding: PostingStorageBinding,
  projection: PostedStockProjectionBinding,
  context: TrustedRequestContext,
  legalEntityId: string,
  movements: readonly PlannedMovement[],
): Promise<PostedStockBalanceCapture> {
  const balances = new Map<string, PostedStockBalanceSnapshot>();
  const identities = affectedStockIdentities(movements);
  const read = await client.query<
    { priorRow: unknown; revision: number } & Stock
  >(
    `SELECT to_jsonb(balance) AS "priorRow",
            balance.${quoted(projection.entity.revisionColumn)}::integer AS revision,
            balance.${quoted(projection.itemColumn)}::text AS "itemId",
            balance.${quoted(projection.locationColumn)}::text AS "locationId"
       FROM ${table(binding, projection.entity)} AS balance
      WHERE balance.tenant_id = $1 AND balance.environment_id = $2
        AND balance.${quoted(projection.entity.legalEntityColumn!)} = $3
        AND ${ofStocks(`balance.${quoted(projection.itemColumn)}`, `balance.${quoted(projection.locationColumn)}`, 4)}
        AND balance.${quoted(projection.entity.archiveColumn)} IS NULL`,
    [
      context.tenantId,
      context.environmentId,
      legalEntityId,
      ...stockParameters(identities),
    ],
  );
  const priorOf = Map.groupBy(read.rows, stockKey);
  for (const identity of identities) {
    const prior = { rows: priorOf.get(stockKey(identity)) ?? [] };
    if (prior.rows.length > 1) {
      throw postingError(
        'INVENTORY_POSTING_STORAGE_REJECTED',
        `posted stock for item ${identity.itemId} at location ${identity.locationId} carries more than one active balance row`,
        { itemId: identity.itemId, locationId: identity.locationId },
      );
    }
    const priorRow = persistedRowObject(prior.rows[0]?.priorRow);
    if (priorRow) {
      balances.set(
        identity.key,
        Object.freeze({
          priorRow,
          revision: Number(prior.rows[0]!.revision),
        }),
      );
    }
  }
  // The whole-table count is what proves the trigger did not write a row for
  // an identity this posting never touched. Per-identity comparison cannot see
  // that: a row nothing looks up is a row nothing observes.
  const active = await client.query<{ total: string }>(
    `SELECT count(*)::text AS total
       FROM ${table(binding, projection.entity)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(projection.entity.legalEntityColumn!)} = $3
        AND ${quoted(projection.entity.archiveColumn)} IS NULL`,
    [context.tenantId, context.environmentId, legalEntityId],
  );
  return Object.freeze({
    activeRows: Number(active.rows[0]?.total),
    balances,
  });
}

/** The same question of each stock, typed as the movements store it. */
const askedStocks = (
  binding: PostingStorageBinding,
  stocks: readonly Stock[],
): string =>
  JSON.stringify(
    stocks.map(({ itemId, locationId }) => ({
      [requiredField(binding.movement, 'inventory_movement_item_id').name]:
        itemId,
      [requiredField(binding.movement, 'inventory_movement_location_id').name]:
        locationId,
    })),
  );

async function assertPostedStockBalancesReconcile(
  client: PoolClient,
  binding: PostingStorageBinding,
  projection: PostedStockProjectionBinding,
  context: TrustedRequestContext,
  legalEntityId: string,
  movements: readonly PlannedMovement[],
  capture: PostedStockBalanceCapture,
  coverage: ExecutedVerifierCoverage,
): Promise<void> {
  const identities = affectedStockIdentities(movements);
  // The ledger recomputation. This is the same arithmetic reconciliation
  // performs over the movement rows, run here so a divergence is a refusal
  // rather than a later report -- and it recomputes from the FACTS, not from
  // what this posting expected to add, so a balance that was already wrong
  // before this posting is caught too.
  const item = quoted(
    requiredField(binding.movement, 'inventory_movement_item_id').name,
  );
  const location = quoted(
    requiredField(binding.movement, 'inventory_movement_location_id').name,
  );
  const ledgerOf = byQuestion(
    (
      await client.query<{
        asked: string;
        total: string;
        unitId: string | null;
        units: number;
      }>(
        `SELECT asked.ordinality::text AS asked, ledger.*
           FROM ${askedRows(table(binding, binding.movement), 4)}
          CROSS JOIN LATERAL (
            SELECT coalesce(sum(movement.${quoted(requiredField(binding.movement, 'inventory_movement_quantity_delta').name)}), 0)::text AS total,
                   count(DISTINCT movement.${quoted(requiredField(binding.movement, 'inventory_movement_unit_id').name)})::integer AS units,
                   min(movement.${quoted(requiredField(binding.movement, 'inventory_movement_unit_id').name)}::text) AS "unitId"
              FROM ${table(binding, binding.movement)} AS movement
             WHERE movement.tenant_id = $1 AND movement.environment_id = $2
               AND movement.${quoted(binding.movement.legalEntityColumn!)} = $3
               AND movement.${item} = asked.${item}
               AND movement.${location} = asked.${location}
               AND movement.${quoted(binding.movement.archiveColumn)} IS NULL
            OFFSET 0) ledger`,
        [
          context.tenantId,
          context.environmentId,
          legalEntityId,
          askedStocks(binding, identities),
        ],
      )
    ).rows,
  );
  const read = await client.query<Record<string, unknown> & Stock>(
    `SELECT to_jsonb(balance) AS "persistedRow",
            balance.tenant_id::text AS "tenantId",
            balance.environment_id::text AS "environmentId",
            balance.${quoted(projection.entity.legalEntityColumn!)}::text AS "legalEntityId",
            balance.${quoted(projection.entity.recordIdColumn)}::text AS "recordId",
            balance.${quoted(projection.entity.revisionColumn)}::integer AS revision,
            balance.${quoted(projection.entity.archiveColumn)}::text AS "archivedAt",
            balance.${quoted(projection.itemColumn)}::text AS "itemId",
            balance.${quoted(projection.locationColumn)}::text AS "locationId",
            balance.${quoted(projection.quantityColumn)}::text AS quantity,
            balance.${quoted(projection.unitColumn)}::text AS "unitId",
            ${postedStockBalanceIdentitySql('$6', '$7', '$8', `balance.${quoted(projection.itemColumn)}`, `balance.${quoted(projection.locationColumn)}`)} AS "derivedRecordId",
            (SELECT relation.relname FROM pg_catalog.pg_class AS relation WHERE relation.oid = balance.tableoid) AS "observedRelation"
       FROM ${table(binding, projection.entity)} AS balance
      WHERE balance.tenant_id = $1 AND balance.environment_id = $2
        AND balance.${quoted(projection.entity.legalEntityColumn!)} = $3
        AND ${ofStocks(`balance.${quoted(projection.itemColumn)}`, `balance.${quoted(projection.locationColumn)}`, 4)}
        AND balance.${quoted(projection.entity.archiveColumn)} IS NULL`,
    // The identity derivation gets its OWN parameters, so that PostgreSQL is
    // never asked to infer two types for one. Its item and place are the row's:
    // the row is here because they are the ones that were asked for.
    [
      context.tenantId,
      context.environmentId,
      legalEntityId,
      ...stockParameters(identities),
      context.tenantId,
      context.environmentId,
      legalEntityId,
    ],
  );
  const persistedOf = Map.groupBy(read.rows, stockKey);
  for (const [question, identity] of identities.entries()) {
    const details = {
      itemId: identity.itemId,
      locationId: identity.locationId,
    } as const;
    const subject = `posted stock balance for item ${identity.itemId} at location ${identity.locationId}`;
    const [recomputed] = ledgerOf(question);
    if (
      !recomputed ||
      recomputed.units !== 1 ||
      identity.unitIds.size !== 1 ||
      !identity.unitIds.has(String(recomputed.unitId))
    ) {
      throw postingError(
        'INVENTORY_POSTING_STORAGE_REJECTED',
        `${subject} projects a movement ledger that does not hold one unit`,
        details,
      );
    }
    const persisted = { rows: persistedOf.get(stockKey(identity)) ?? [] };
    const row = persisted.rows[0];
    if (persisted.rows.length === 1 && row) {
      coverage.observed(
        assertPostedStockBalancesReconcile,
        row.observedRelation,
      );
    }
    if (persisted.rows.length !== 1 || !row) {
      throw postingError(
        'INVENTORY_POSTING_STORAGE_REJECTED',
        `${subject} did not persist exactly one active balance row for the movements this posting appended`,
        details,
      );
    }
    const prior = capture.balances.get(identity.key);
    const ledgerReason = 'does not equal the movement ledger it projects';
    const identityReason = 'does not carry the identity the projection derives';
    const proofs: PersistedColumnProof[] = [
      verified(
        projection.entity.recordIdColumn,
        String(row.recordId).toLowerCase() ===
          String(row.derivedRecordId).toLowerCase(),
        identityReason,
      ),
      verified(
        projection.quantityColumn,
        databaseDecimalToScaled(String(row.quantity)) ===
          databaseDecimalToScaled(String(recomputed.total)),
        ledgerReason,
      ),
      verified(
        projection.unitColumn,
        String(row.unitId) === String(recomputed.unitId),
        ledgerReason,
      ),
      // A create writes revision one and each later movement advances it by
      // one, so the row must have moved exactly as many revisions as this
      // posting appended movements against the identity.
      verified(
        projection.entity.revisionColumn,
        Number(row.revision) === (prior?.revision ?? 0) + identity.movements,
        'did not advance one revision for each movement this posting appended',
      ),
    ];
    const carried = [
      'tenant_id',
      'environment_id',
      projection.entity.legalEntityColumn!,
      projection.itemColumn,
      projection.locationColumn,
      projection.entity.archiveColumn,
    ];
    if (prior) {
      proofs.push(
        ...preservedColumns(
          prior.priorRow,
          persistedRowObject(row.persistedRow) ?? {},
          'was altered in a column the movement projection does not write',
          carried,
        ),
      );
    } else {
      const created = 'does not describe the identity its movements name';
      proofs.push(
        verified(
          'tenant_id',
          String(row.tenantId).toLowerCase() === context.tenantId,
          created,
        ),
        verified(
          'environment_id',
          String(row.environmentId).toLowerCase() === context.environmentId,
          created,
        ),
        verified(
          projection.entity.legalEntityColumn!,
          String(row.legalEntityId).toLowerCase() === legalEntityId,
          created,
        ),
        verified(
          projection.itemColumn,
          String(row.itemId).toLowerCase() === identity.itemId,
          created,
        ),
        verified(
          projection.locationColumn,
          String(row.locationId).toLowerCase() === identity.locationId,
          created,
        ),
        verified(
          projection.entity.archiveColumn,
          row.archivedAt === null,
          created,
        ),
      );
    }
    assertPersistedRowVerified(
      subject,
      'INVENTORY_POSTING_STORAGE_REJECTED',
      projection.entity,
      row.persistedRow,
      details,
      proofs,
    );
  }
  const expectedRows =
    capture.activeRows +
    identities.filter((identity) => !capture.balances.has(identity.key)).length;
  const active = await client.query<{ total: string }>(
    `SELECT count(*)::text AS total
       FROM ${table(binding, projection.entity)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(projection.entity.legalEntityColumn!)} = $3
        AND ${quoted(projection.entity.archiveColumn)} IS NULL`,
    [context.tenantId, context.environmentId, legalEntityId],
  );
  if (Number(active.rows[0]?.total) !== expectedRows) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_REJECTED',
      'the posted-stock projection gained or lost balance rows this posting does not account for',
      {
        expectedRows: String(expectedRows),
        persistedRows: String(active.rows[0]?.total),
      },
    );
  }
}

async function findNaturalReplay(
  client: PoolClient,
  binding: PostingStorageBinding,
  context: TrustedRequestContext,
  posting: ParsedPosting,
  movements: readonly PlannedMovement[],
): Promise<InventoryPostingResultV1 | null> {
  const { command } = posting;
  const found: Array<{ expected: PlannedMovement; movementId: string }> = [];
  // One read for the document: its movements share the source, and movements
  // have no index by it, so a read for each went through all of them each time.
  const effectOf = (
    sourceLine: string,
    sourceRevision: number,
    postingRole: string,
  ) => JSON.stringify([sourceLine, sourceRevision, postingRole]);
  const stored = await client.query<Record<string, unknown>>(
    `SELECT ${quoted(binding.movement.recordIdColumn)}::text AS "movementId",
            ${quoted(requiredField(binding.movement, 'inventory_movement_source_line').name)} AS "sourceLine",
            ${quoted(requiredField(binding.movement, 'inventory_movement_source_revision').name)}::text AS "sourceRevision",
            ${quoted(requiredField(binding.movement, 'inventory_movement_posting_role').name)} AS "postingRole",
            ${quoted(requiredField(binding.movement, 'inventory_movement_item_id').name)}::text AS "itemId",
            ${quoted(requiredField(binding.movement, 'inventory_movement_location_id').name)}::text AS "locationId",
            ${quoted(requiredField(binding.movement, 'inventory_movement_quantity_delta').name)}::text AS "quantityDelta",
            ${quoted(requiredField(binding.movement, 'inventory_movement_unit_id').name)} AS "unitId",
            to_char(${quoted(requiredField(binding.movement, 'inventory_movement_effective_at').name)} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "effectiveAt",
            ${quoted(requiredField(binding.movement, 'inventory_movement_reason_code').name)} AS "reasonCode",
            ${quoted(requiredField(binding.movement, 'inventory_movement_reason_narrative').name)} AS "reasonNarrative",
            ${quoted(binding.movementReversalOfMovementColumn)}::text AS "reversalOfMovementId",
            ${quoted(binding.movementRelationToTransactionColumn)}::text AS "transactionId",
            ${quoted(binding.movementRelationToLineColumn)}::text AS "transactionLineId",
            ${binding.tracking ? quoted(binding.tracking.movementTrackingColumn) : 'NULL::text'} AS "trackingNumber"
       FROM ${table(binding, binding.movement)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.movement.legalEntityColumn!)} = $3
        AND ${quoted(requiredField(binding.movement, 'inventory_movement_source_type').name)} = $4
        AND ${quoted(requiredField(binding.movement, 'inventory_movement_source_id').name)} = $5`,
    [
      context.tenantId,
      context.environmentId,
      command.legalEntityId,
      command.sourceType,
      command.sourceId,
    ],
  );
  const storedOf = new Map(
    stored.rows.map((row) => [
      effectOf(
        String(row.sourceLine),
        Number(row.sourceRevision),
        String(row.postingRole),
      ),
      row,
    ]),
  );
  for (const movement of movements) {
    const row = storedOf.get(
      effectOf(
        movement.sourceLine,
        movement.sourceRevision,
        movementPostingRole(binding, movement.postingRole),
      ),
    );
    if (!row) continue;
    if (
      String(row.itemId) !== movement.itemId ||
      String(row.locationId) !== movement.locationId ||
      normalizeDatabaseDecimal(String(row.quantityDelta)) !==
        movement.quantityDelta ||
      String(row.unitId) !== movement.unitId ||
      String(row.effectiveAt) !== movement.effectiveAt ||
      String(row.reasonCode) !== command.reason.code ||
      (row.reasonNarrative === null ? null : String(row.reasonNarrative)) !==
        command.reason.narrative ||
      nullableUuid(row.reversalOfMovementId) !==
        movement.reversalOfMovementId ||
      String(row.transactionId) !== command.transactionId ||
      String(row.transactionLineId) !== movement.transactionLineId ||
      // LOT-SERIAL-1 (review defect 3): a replay never answers for another lot.
      (row.trackingNumber === null ? null : String(row.trackingNumber)) !==
        movement.trackingNumber
    ) {
      throw postingError(
        'INVENTORY_POSTING_IDEMPOTENCY_CONFLICT',
        `natural effect ${movement.sourceLine} already names different business input`,
        { sourceLine: movement.sourceLine },
      );
    }
    found.push({ expected: movement, movementId: String(row.movementId) });
  }
  if (found.length === 0) return null;
  if (found.length !== movements.length) {
    throw postingError(
      'INVENTORY_POSTING_IDEMPOTENCY_CONFLICT',
      'only part of the natural effect set already exists',
    );
  }
  const deduplicationKey = effectDeduplicationKey(posting);
  // Managed movement reads run under the module role. Trust evidence is in the
  // platform plane and is read only after restoring the trusted runtime role.
  await resetModuleRole(client);
  const receipt = await client.query<RecordedReceiptRow>(
    `SELECT receipt.principal_id, receipt.input_digest, receipt.mutation_result,
            receipt.input_digest_version, receipt.invocation_id,
            receipt.correlation_id,
            receipt.change_document_id, receipt.domain_event_id,
            receipt.outbox_id, receipt.recorded_at
       FROM platform.trust_outbox AS outbox
       JOIN platform.semantic_operation_receipts AS receipt
         ON receipt.tenant_id = outbox.tenant_id
        AND receipt.environment_id = outbox.environment_id
        AND receipt.outbox_id = outbox.outbox_id
      WHERE outbox.tenant_id = $1 AND outbox.environment_id = $2
        AND outbox.deduplication_key = $3
      ORDER BY receipt.recorded_at
      LIMIT 1`,
    [context.tenantId, context.environmentId, deduplicationKey],
  );
  const row = receipt.rows[0];
  if (!row) {
    throw postingError(
      'INVENTORY_POSTING_IDEMPOTENCY_CONFLICT',
      'existing natural effects have no accepted posting receipt',
    );
  }
  if (row.principal_id.toLowerCase() !== context.principalId.toLowerCase()) {
    throw postingError(
      'INVENTORY_POSTING_IDEMPOTENCY_CONFLICT',
      'existing natural effects belong to another principal',
    );
  }
  if (isDocumentPosting(posting)) {
    const replay = await validateReceiptReplay(
      row,
      context,
      posting,
      command.idempotencyKey,
      client,
    );
    if (
      !found.every(({ movementId }) =>
        replay.movements.some((m) => m.movementId === movementId),
      )
    )
      return stale();
    await verifyDocumentFacts(client, posting, replay);
    return replay;
  }
  return recordedResultForReplay(row);
}

async function findReceipt(
  client: PoolClient,
  context: TrustedRequestContext,
  capabilityId: string,
  idempotencyKey: string,
): Promise<RecordedReceiptRow | null> {
  const result = await client.query<RecordedReceiptRow>(
    `SELECT principal_id, input_digest, input_digest_version, mutation_result,
            invocation_id, correlation_id, change_document_id,
            domain_event_id, outbox_id, recorded_at
       FROM platform.semantic_operation_receipts
      WHERE tenant_id = $1 AND environment_id = $2
        AND action_id = $3 AND idempotency_key = $4`,
    [context.tenantId, context.environmentId, capabilityId, idempotencyKey],
  );
  return result.rows[0] ?? null;
}

async function validateReceiptReplay(
  receipt: RecordedReceiptRow,
  context: TrustedRequestContext,
  posting: ParsedPosting,
  idempotencyKey: string,
  client: PoolClient,
): Promise<InventoryPostingResultV1> {
  // Transfer v2, count v4 and receipt v5 include authorization in their immutable
  // preimage. Reconstruct that historical evidence, not today's policy
  // revision. The gateway still authorizes every retry against current
  // grants before here. No business input is replaced, and no recorded
  // digest is rewritten.
  const digestPosting = digestCoversAuthorization(
    receipt.input_digest_version,
    posting,
  )
    ? await withRecordedAuthorization(
        client,
        context,
        posting,
        receipt.invocation_id,
      )
    : posting;
  const inputDigest = digestCommand(
    digestPosting,
    receipt.input_digest_version,
  );
  if (
    receipt.principal_id.toLowerCase() !== context.principalId.toLowerCase() ||
    receipt.input_digest !== inputDigest
  ) {
    throw postingError(
      'INVENTORY_POSTING_IDEMPOTENCY_CONFLICT',
      `idempotency key ${idempotencyKey} already names another posting`,
      { idempotencyKey },
    );
  }
  return recordedResultForReplay(receipt);
}

async function persistAdditionalReceipt(
  client: PoolClient,
  context: TrustedRequestContext,
  registration: InventoryPostingRegistrationV1,
  idempotencyKey: string,
  posting: ParsedPosting,
  inputDigest: VersionedInputDigest,
  replay: InventoryPostingResultV1,
): Promise<InventoryPostingResultV1> {
  const action = isDocumentPosting(posting)
    ? posting.request.operationId
    : isUnitTransfer(posting)
      ? posting.custody.operationId
      : isMerge(posting)
        ? posting.merge.operationId
        : registration.capabilityId;
  const existing = await findReceipt(client, context, action, idempotencyKey);
  if (existing)
    return validateReceiptReplay(
      existing,
      context,
      posting,
      idempotencyKey,
      client,
    );
  const result = Object.freeze({ ...replay, replayed: true });
  // This receipt records
  // the ORIGINAL posting's invocation (`result.trust.invocationId`), and its
  // replay digests the command with that invocation's authorization evidence
  // (`validateReceiptReplay`). So its digest is computed with the same
  // evidence and the caller's own business fields; with today's evidence a
  // duplicate of this key after a policy change could never match it.
  const storedDigest = digestCoversAuthorization(inputDigest.version, posting)
    ? Object.freeze({
        ...inputDigest,
        value: digestCommand(
          await withRecordedAuthorization(
            client,
            context,
            posting,
            result.trust.invocationId,
          ),
          inputDigest.version,
        ),
      })
    : inputDigest;
  await insertReceipt(
    client,
    context,
    registration,
    idempotencyKey,
    storedDigest,
    result,
    action,
  );
  return result;
}

/**
 * Whether a receipt digest of this version covers the caller's authorization
 * evidence: transfer v2, count v4 and receipt v5. A receipt of such a version is digested with the
 * evidence of the invocation it records, whether it is replayed
 * (`validateReceiptReplay`) or stored for another key
 * (`persistAdditionalReceipt`).
 */
function digestCoversAuthorization(
  version: number,
  posting: ParsedPosting,
): boolean {
  return (
    // STOCK-COUNTS, review round 1: version 4 is the caller's command less
    // its key and the derived identities (`callerStockCountInput`), so its
    // authorization is in the preimage, and the count route rebuilds a
    // retried Post with the policy version current at the retry. The
    // preimage is unchanged; only the evidence it is computed with is the
    // recorded invocation's.
    (version === companionDerivedInventoryPostingInputDigestVersion &&
      isStockCountPosting(posting)) ||
    (version === standardInventoryPostingInputDigestVersion &&
      posting.postingRole === 'transfer') ||
    (version === 5 && isReceiptPosting(posting))
  );
}

/**
 * The posting with its authorization evidence replaced by the evidence the
 * accepted invocation `invocationId` recorded. Only the authorization evidence
 * is replaced; the posting keeps its own family, role and command shape.
 */
async function withRecordedAuthorization(
  client: PoolClient,
  context: TrustedRequestContext,
  posting: ParsedPosting,
  invocationId: string,
): Promise<ParsedPosting> {
  const evidence = await client.query<{
    policy_version: string;
    policy_evaluator_version: string;
  }>(
    `SELECT policy_version, policy_evaluator_version
       FROM platform.trust_action_invocations
      WHERE tenant_id=$1 AND environment_id=$2 AND invocation_id=$3
        AND outcome='SUCCEEDED' AND policy_decision='ALLOW'`,
    [context.tenantId, context.environmentId, invocationId],
  );
  if (evidence.rows.length !== 1)
    throw postingError(
      'INVENTORY_POSTING_IDEMPOTENCY_CONFLICT',
      'recorded receipt authorization evidence is missing',
    );
  return {
    ...posting,
    command: {
      ...posting.command,
      authorization: {
        decision: 'ALLOW',
        evaluatorVersion: evidence.rows[0]!.policy_evaluator_version,
        policyVersion: evidence.rows[0]!.policy_version,
      },
    },
  } as ParsedPosting;
}

async function insertReceipt(
  client: PoolClient,
  context: TrustedRequestContext,
  registration: InventoryPostingRegistrationV1,
  idempotencyKey: string,
  inputDigest: VersionedInputDigest,
  result: InventoryPostingResultV1,
  action: string,
): Promise<void> {
  await client.query(
    `INSERT INTO platform.semantic_operation_receipts (
       tenant_id, environment_id, principal_id, release_id,
       release_content_hash, action_id, idempotency_key, input_digest,
       input_digest_version, mutation_result, invocation_id, correlation_id,
       change_document_id, domain_event_id, outbox_id, recorded_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15,$16)`,
    [
      context.tenantId,
      context.environmentId,
      context.principalId,
      registration.releaseId,
      registration.releaseContentHash,
      action,
      idempotencyKey,
      inputDigest.value,
      inputDigest.version,
      JSON.stringify({
        ...result,
        confirmedLineSetDigest: inputDigest.confirmedLineSetDigest,
      }),
      result.trust.invocationId,
      result.trust.correlationId,
      result.trust.changeDocumentId,
      result.trust.domainEventId,
      result.trust.outboxId,
      result.recordedAt,
    ],
  );
}

async function persistAcceptedEvidence(
  client: PoolClient,
  context: TrustedRequestContext,
  actor: ResolvedActorAttribution,
  posting: ParsedPosting,
  registration: InventoryPostingRegistrationV1,
  configuration: InventoryPostingConfiguration,
  result: Omit<InventoryPostingResultV1, 'trust'>,
  ids: EvidenceIds,
  transactionRevision: number,
  action: string,
): Promise<InventoryPostingTrustLinksV1> {
  const { command, postingRole } = posting;
  const namespace = capabilityNamespace(registration.capabilityId);
  // A return never announces itself as a receipt: a rule that runs when goods
  // are received must not run when they leave.
  const eventName =
    postingRole === 'supplierReturn' ? 'supplier_return' : postingRole;
  const eventType = `${namespace}:event.${eventName}_posted`;
  const eventVersion = `${namespace}-${eventName}-posted/v1`;
  const recordType = isDocumentPosting(posting)
    ? posting.binding.header.entityId
    : isUnitTransfer(posting)
      ? posting.custody.header.entityId
      : isMerge(posting)
        ? posting.merge.entityId
        : `${namespace}:record.${isReceiptPosting(posting) ? 'goods_receipt' : isStockCountPosting(posting) ? 'stock_count' : postingRole}`;
  const metadata = redactEvidenceMetadata({
    capabilityVersion: classified('INTERNAL', registration.capabilityVersion),
    configurationReleaseRoot: classified(
      'INTERNAL',
      configuration.contractReleaseRoot,
    ),
    configurationRevision: classified('INTERNAL', configuration.revision),
    lineCount: classified('INTERNAL', command.lines.length),
    negativeStockFlag: classified('INTERNAL', result.negativeStockFlag),
    requestKind: classified('INTERNAL', `inventory-${postingRole}-posting`),
    ...(isDocumentPosting(posting)
      ? {
          stateFieldId: classified(
            'INTERNAL',
            posting.binding.block.state.field,
          ),
        }
      : {}),
    ...(postingRole === 'shipment'
      ? {
          reservationConsequences: classified(
            'INTERNAL',
            command.lines.map((line) => ({
              orderLineId: line.orderLineId,
              quantityDelta: line.quantityDelta,
              reservationId: line.reservationId,
            })),
          ),
          shipmentKind: classified('INTERNAL', command.kind),
          supersedesShipmentId: classified(
            'INTERNAL',
            command.supersedesShipmentId,
          ),
        }
      : {}),
  });
  const policyInputs = redactEvidenceMetadata({
    legalEntityId: classified('INTERNAL', command.legalEntityId),
    postingRole: classified('INTERNAL', postingRole),
  });
  const changesInput: BusinessFieldChangeInput[] = [
    businessChange(
      'state',
      isDocumentPosting(posting)
        ? posting.binding.block.state.from
        : isUnitTransfer(posting) || isMerge(posting)
          ? 'reviewed'
          : isStockCountPosting(posting)
            ? 'reviewed'
            : 'draft',
      isDocumentPosting(posting) ? posting.binding.block.state.to : 'posted',
    ),
    businessChange('recordedAt', null, result.recordedAt),
    ...(isMerge(posting) && posting.merge.carry
      ? [businessChange(MERGED_CARRY, null, posting.merge.carry.transactionId)]
      : []),
    businessChange(
      'quantityDelta',
      null,
      result.movements.map((movement) => movement.quantityDelta),
    ),
    ...(result.stockCountEvidence
      ? [
          businessChange(
            'expectedQuantity',
            null,
            result.stockCountEvidence.lines.map(
              (line) => line.expectedQuantity,
            ),
          ),
          businessChange(
            'countedQuantity',
            null,
            result.stockCountEvidence.lines.map((line) => line.countedQuantity),
          ),
          businessChange(
            'varianceQuantity',
            null,
            result.stockCountEvidence.lines.map(
              (line) => line.varianceQuantity,
            ),
          ),
        ]
      : []),
    ...(postingRole === 'shipment'
      ? [
          businessChange(
            'reservationCoverageConsumed',
            null,
            command.lines.map((line) => ({
              orderLineId: line.orderLineId,
              quantityDelta: line.quantityDelta,
              reservationId: line.reservationId,
            })),
          ),
          businessChange('shipmentKind', null, command.kind),
          businessChange(
            'supersedesShipmentId',
            null,
            command.supersedesShipmentId,
          ),
        ]
      : []),
  ];
  const changes = redactBusinessChanges(changesInput);
  const eventPayload = redactEvidenceMetadata({
    effectiveAt: classified('INTERNAL', command.effectiveAt),
    legalEntityId: classified('INTERNAL', command.legalEntityId),
    movementIds: classified(
      'INTERNAL',
      result.movements.map((movement) => movement.movementId),
    ),
    negativeStockFlag: classified('INTERNAL', result.negativeStockFlag),
    recordedAt: classified('INTERNAL', result.recordedAt),
    stockCountEvidence: classified('INTERNAL', result.stockCountEvidence),
    ...(postingRole === 'shipment'
      ? {
          reservationConsequences: classified(
            'INTERNAL',
            command.lines.map((line) => ({
              orderLineId: line.orderLineId,
              quantityDelta: line.quantityDelta,
              reservationId: line.reservationId,
            })),
          ),
          shipmentKind: classified('INTERNAL', command.kind),
          supersedesShipmentId: classified(
            'INTERNAL',
            command.supersedesShipmentId,
          ),
        }
      : {}),
    transactionId: classified('INTERNAL', command.transactionId),
  });
  const actorColumns = resolvedActorColumns(actor);
  await client.query(
    `INSERT INTO platform.trust_action_invocations (
       tenant_id, environment_id, invocation_id, invocation_version,
       request_id, action_id, channel, outcome, correlation_id, causation_id,
       release_id, release_content_hash, execution_principal_kind,
       execution_principal_id, subject_principal_kind, subject_principal_id,
       initiating_human_id, approving_human_id, delegation_id,
       delegating_principal_kind, delegating_principal_id,
       delegated_to_principal_kind, delegated_to_principal_id,
       policy_evidence_version, policy_decision, policy_version,
       policy_evaluator_version, policy_inputs, metadata, failure_code,
       change_document_id, domain_event_id, outbox_id, recorded_at
     ) VALUES (
       $1,$2,$3,$4,$5,$6,$7,'SUCCEEDED',$8,NULL,$9,$10,$11,$12,$13,$14,
       $15,$16,$17,$18,$19,$20,$21,$22,'ALLOW',$23,$24,$25::jsonb,$26::jsonb,
       NULL,$27,$28,$29,$30
     )`,
    [
      context.tenantId,
      context.environmentId,
      ids.invocationId,
      ACTION_INVOCATION_VERSION,
      context.requestId,
      action,
      command.channel,
      ids.correlationId,
      registration.releaseId,
      registration.releaseContentHash,
      actorColumns.executionPrincipalKind,
      actorColumns.executionPrincipalId,
      actorColumns.subjectPrincipalKind,
      actorColumns.subjectPrincipalId,
      actorColumns.initiatingHumanId,
      actorColumns.approvingHumanId,
      actorColumns.delegationId,
      actorColumns.delegatingPrincipalKind,
      actorColumns.delegatingPrincipalId,
      actorColumns.delegatedToPrincipalKind,
      actorColumns.delegatedToPrincipalId,
      POLICY_DECISION_EVIDENCE_VERSION,
      command.authorization.policyVersion,
      command.authorization.evaluatorVersion,
      JSON.stringify(policyInputs),
      JSON.stringify(metadata),
      ids.changeDocumentId,
      ids.domainEventId,
      ids.outboxId,
      result.recordedAt,
    ],
  );
  await client.query(
    `INSERT INTO platform.trust_business_change_documents (
       tenant_id, environment_id, change_document_id, document_version,
       invocation_id, invocation_outcome, request_id, action_id,
       correlation_id, release_id, release_content_hash, record_type,
       record_id, revision, changes, execution_principal_kind,
       execution_principal_id, subject_principal_kind, subject_principal_id,
       initiating_human_id, approving_human_id, delegation_id,
       delegating_principal_kind, delegating_principal_id,
       delegated_to_principal_kind, delegated_to_principal_id,
       domain_event_id, outbox_id, recorded_at
     ) VALUES (
       $1,$2,$3,$4,$5,'SUCCEEDED',$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,
       $15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28
     )`,
    [
      context.tenantId,
      context.environmentId,
      ids.changeDocumentId,
      BUSINESS_CHANGE_DOCUMENT_VERSION,
      ids.invocationId,
      context.requestId,
      action,
      ids.correlationId,
      registration.releaseId,
      registration.releaseContentHash,
      recordType,
      isDocumentPosting(posting)
        ? posting.request.recordId
        : isUnitTransfer(posting)
          ? posting.unit.subject.unitId
          : isMerge(posting)
            ? posting.merge.duplicateId
            : isStockCountPosting(posting)
              ? posting.command.stockCountId
              : isReceiptPosting(posting) || postingRole === 'shipment'
                ? command.sourceId
                : command.transactionId,
      transactionRevision,
      JSON.stringify(changes),
      actorColumns.executionPrincipalKind,
      actorColumns.executionPrincipalId,
      actorColumns.subjectPrincipalKind,
      actorColumns.subjectPrincipalId,
      actorColumns.initiatingHumanId,
      actorColumns.approvingHumanId,
      actorColumns.delegationId,
      actorColumns.delegatingPrincipalKind,
      actorColumns.delegatingPrincipalId,
      actorColumns.delegatedToPrincipalKind,
      actorColumns.delegatedToPrincipalId,
      ids.domainEventId,
      ids.outboxId,
      result.recordedAt,
    ],
  );
  await client.query(
    `INSERT INTO platform.trust_domain_events (
       tenant_id, environment_id, domain_event_id, domain_event_version,
       invocation_id, invocation_outcome, change_document_id, request_id,
       action_id, correlation_id, release_id, release_content_hash,
       event_type, event_schema_version, payload, outbox_id, occurred_at
     ) VALUES ($1,$2,$3,$4,$5,'SUCCEEDED',$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15,$16)`,
    [
      context.tenantId,
      context.environmentId,
      ids.domainEventId,
      TRUST_DOMAIN_EVENT_VERSION,
      ids.invocationId,
      ids.changeDocumentId,
      context.requestId,
      action,
      ids.correlationId,
      registration.releaseId,
      registration.releaseContentHash,
      eventType,
      eventVersion,
      JSON.stringify(eventPayload),
      ids.outboxId,
      result.recordedAt,
    ],
  );
  await client.query(
    `INSERT INTO platform.trust_outbox (
       tenant_id, environment_id, outbox_id, outbox_version, invocation_id,
       invocation_outcome, change_document_id, domain_event_id, request_id,
       action_id, correlation_id, release_id, release_content_hash, event_type,
       event_schema_version, deduplication_key, recorded_at
     ) VALUES ($1,$2,$3,$4,$5,'SUCCEEDED',$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
    [
      context.tenantId,
      context.environmentId,
      ids.outboxId,
      TRUST_OUTBOX_VERSION,
      ids.invocationId,
      ids.changeDocumentId,
      ids.domainEventId,
      context.requestId,
      action,
      ids.correlationId,
      registration.releaseId,
      registration.releaseContentHash,
      eventType,
      eventVersion,
      effectDeduplicationKey(posting),
      result.recordedAt,
    ],
  );
  return Object.freeze({
    changeDocumentId: ids.changeDocumentId,
    correlationId: ids.correlationId,
    domainEventId: ids.domainEventId,
    invocationId: ids.invocationId,
    outboxId: ids.outboxId,
  });
}

function resolvedActorColumns(actor: ResolvedActorAttribution) {
  return {
    approvingHumanId: actor.approvingHumanId,
    delegatedToPrincipalId: actor.delegation?.delegatedTo.principalId ?? null,
    delegatedToPrincipalKind: actor.delegation?.delegatedTo.kind ?? null,
    delegatingPrincipalId:
      actor.delegation?.delegatingPrincipal.principalId ?? null,
    delegatingPrincipalKind: actor.delegation?.delegatingPrincipal.kind ?? null,
    delegationId: actor.delegation?.delegationId ?? null,
    executionPrincipalId: actor.executionPrincipal.principalId,
    executionPrincipalKind: actor.executionPrincipal.kind,
    initiatingHumanId: actor.initiatingHumanId,
    subjectPrincipalId: actor.subject?.principalId ?? null,
    subjectPrincipalKind: actor.subject?.kind ?? null,
  };
}

function mintEvidenceIds(mintUuid: () => string): EvidenceIds {
  const ids = {
    changeDocumentId: mintUuid(),
    correlationId: mintUuid(),
    domainEventId: mintUuid(),
    invocationId: mintUuid(),
    outboxId: mintUuid(),
  };
  for (const [name, value] of Object.entries(ids)) requiredUuid(value, name);
  if (new Set(Object.values(ids)).size !== Object.keys(ids).length) {
    throw inputError('minted trust fact IDs must be distinct');
  }
  return ids;
}

function businessChange(
  fieldId: string,
  oldValue: unknown,
  newValue: unknown,
): BusinessFieldChangeInput {
  return {
    classification: 'INTERNAL',
    fieldId,
    newState: { state: 'VALUE', value: newValue },
    oldState:
      oldValue === null
        ? { state: 'ABSENT' }
        : { state: 'VALUE', value: oldValue },
  };
}

function classified(classification: 'INTERNAL' | 'PUBLIC', value: unknown) {
  return { classification, value } as const;
}

function capabilityNamespace(capabilityId: string): string {
  return capabilityId.slice(0, capabilityId.indexOf(':'));
}

function effectDeduplicationKey(posting: ParsedPosting): string {
  const { command } = posting;
  const natural = naturalEffects(posting)
    .map((effect) => [
      command.legalEntityId,
      command.sourceType,
      command.sourceId,
      effect.sourceLine,
      command.sourceRevision,
      posting.postingRole,
    ])
    .toSorted((left, right) => {
      const a = left.join('\u001f');
      const b = right.join('\u001f');
      return a < b ? -1 : a > b ? 1 : 0;
    });
  return `inventory-posting-v1:${createHash('sha256')
    .update(canonicalize(natural))
    .digest('hex')}`;
}

function naturalEffects(
  posting: ParsedPosting,
): readonly { readonly sourceLine: string }[] {
  if (isDocumentPosting(posting))
    return posting.request.image.lines.map((l) => ({ sourceLine: l.id }));
  if (isMerge(posting))
    return posting.merge.lines.map((l) => ({ sourceLine: l.id }));
  if (posting.postingRole === 'shipment')
    return posting.command.lines.map((line) => ({
      sourceLine: line.shipmentLineId,
    }));
  if (isReceiptPosting(posting))
    return posting.command.lines.map((line) => ({
      sourceLine: line.receiptLineId,
    }));
  if (posting.postingRole === 'adjustment') {
    return posting.command.lines.map((line) => ({
      sourceLine: line.sourceLine,
    }));
  }
  if (posting.postingRole === 'count' || posting.postingRole === 'correction') {
    return posting.command.lines.map((line) => ({
      sourceLine: line.sourceLine,
    }));
  }
  return posting.command.lines.flatMap((line) => [
    { sourceLine: transferEffectSourceLine(line.sourceLine, 'out') },
    { sourceLine: transferEffectSourceLine(line.sourceLine, 'in') },
  ]);
}

function currentCommandDigest(posting: ParsedPosting): VersionedInputDigest {
  const version = isReviewedDocument(posting)
    ? 7
    : isReceiptPosting(posting) || posting.postingRole === 'shipment'
      ? isReceiptPosting(posting)
        ? 5
        : 6
      : isStockCountPosting(posting)
        ? companionDerivedInventoryPostingInputDigestVersion
        : standardInventoryPostingInputDigestVersion;
  return Object.freeze({
    value: digestCommand(posting, version),
    version,
  });
}

function digestCommand(posting: ParsedPosting, version: number): string {
  if (isDocumentPosting(posting)) {
    if (version !== 7) return unsupportedReceiptVersion(version);
    const r = posting.request;
    return createHash('sha256')
      .update(
        canonicalize({
          operationId: r.operationId,
          releaseId: r.releaseId,
          fence: r.fence,
          record: r.recordId,
          company: r.company,
          revision: r.expectedRevision,
          lineDigest: r.image.digest,
          ...(r.image.costDigest ? { costDigest: r.image.costDigest } : {}),
          channel: r.channel,
        }),
      )
      .digest('hex');
  }
  if (isUnitTransfer(posting)) {
    if (version !== 7) return unsupportedReceiptVersion(version);
    const u = posting.unit;
    return createHash('sha256')
      .update(
        canonicalize({
          operationId: posting.custody.operationId,
          releaseId: u.releaseId,
          fence: u.fence,
          bookingOperationId: u.booking.operationId,
          command: u.booking.command,
          lineDigest: u.image.digest,
          channel: u.channel,
        }),
      )
      .digest('hex');
  }
  if (isMerge(posting)) {
    if (version !== 7) return unsupportedReceiptVersion(version);
    const m = posting.merge;
    return createHash('sha256')
      .update(
        canonicalize({
          operationId: m.operationId,
          releaseId: m.releaseId,
          fence: m.fence,
          duplicate: m.duplicateId,
          company: m.company,
          revision: m.revision,
          lineDigest: m.digest,
          costDigest: m.costDigest,
          channel: m.channel,
        }),
      )
      .digest('hex');
  }
  if (version === 6 && posting.postingRole === 'shipment') {
    const { idempotencyKey, transactionId, lines, ...input } = posting.command;
    void idempotencyKey;
    void transactionId;
    return createHash('sha256')
      .update(
        canonicalize({
          ...input,
          lines: lines.map(({ transactionLineId, ...line }) => {
            void transactionLineId;
            return line;
          }),
        }),
      )
      .digest('hex');
  }
  if (version === 5 && isReceiptPosting(posting)) {
    const { idempotencyKey, transactionId, lines, ...input } = posting.command;
    void idempotencyKey;
    void transactionId;
    return createHash('sha256')
      .update(
        canonicalize({
          ...input,
          lines: lines.map(({ transactionLineId, ...line }) => {
            void transactionLineId;
            return line;
          }),
        }),
      )
      .digest('hex');
  }
  const { command } = posting;
  const { idempotencyKey, ...semanticInput } = command;
  void idempotencyKey;
  const digestInput =
    version === legacyInventoryPostingInputDigestVersion
      ? posting.postingRole === 'adjustment'
        ? semanticInput
        : unsupportedReceiptVersion(version)
      : version === standardInventoryPostingInputDigestVersion
        ? posting.postingRole === 'adjustment' ||
          posting.postingRole === 'transfer'
          ? { postingRole: posting.postingRole, ...semanticInput }
          : unsupportedReceiptVersion(version)
        : version === stockCountInventoryPostingInputDigestVersion
          ? isStockCountPosting(posting)
            ? unreconstructibleReceiptVersion(version)
            : unsupportedReceiptVersion(version)
          : version === companionDerivedInventoryPostingInputDigestVersion
            ? isStockCountPosting(posting)
              ? callerStockCountInput(posting.command)
              : unsupportedReceiptVersion(version)
            : unsupportedReceiptVersion(version);
  return createHash('sha256').update(canonicalize(digestInput)).digest('hex');
}

function recordedResultForReplay(
  receipt: RecordedReceiptRow,
): InventoryPostingResultV1 {
  const version = receipt.input_digest_version;
  if (
    version !== legacyInventoryPostingInputDigestVersion &&
    version !== standardInventoryPostingInputDigestVersion &&
    version !== stockCountInventoryPostingInputDigestVersion &&
    version !== companionDerivedInventoryPostingInputDigestVersion &&
    version !== 5 &&
    version !== 6 &&
    version !== 7
  ) {
    return unsupportedReceiptVersion(version);
  }
  const { confirmedLineSetDigest, ...recorded } = receipt.mutation_result;
  void confirmedLineSetDigest;
  const movements = recorded.movements.map((movement) =>
    Object.freeze({
      ...movement,
      postingRole:
        version === legacyInventoryPostingInputDigestVersion
          ? 'adjustment'
          : requiredRecordedPostingRole(movement.postingRole, version),
    }),
  );
  return Object.freeze({
    ...recorded,
    movements,
    replayed: true,
    // Every stock-count version decodes its stored evidence by its own version.
    // Version 3 is readable here precisely because a stored receipt must keep
    // decoding under the version it was written with; what version 3 may not do
    // is have a fresh digest computed for it -- see
    // `unreconstructibleReceiptVersion`. PUR-2b adds version 4 beside it and
    // removes nothing.
    stockCountEvidence: isStockCountReceiptVersion(version)
      ? requiredRecordedStockCountEvidence(
          receipt.mutation_result.stockCountEvidence,
        )
      : null,
  });
}

function requiredRecordedPostingRole(
  postingRole: InventoryPostingRoleV1 | undefined,
  version: number,
): InventoryPostingRoleV1 {
  if (
    version === 7 &&
    (postingRole === 'issue' ||
      postingRole === 'return' ||
      postingRole === 'receive' ||
      postingRole === 'sendBack' ||
      postingRole === 'takeBack' ||
      // UNIT-STOCK-1: a booked unit's transfer.
      postingRole === 'transfer')
  )
    return postingRole;
  if (
    version === 5 &&
    (postingRole === 'receipt' || postingRole === 'supplierReturn')
  )
    return postingRole;
  if (version === 6 && postingRole === 'shipment') return postingRole;
  if (
    version === standardInventoryPostingInputDigestVersion &&
    (postingRole === 'adjustment' || postingRole === 'transfer')
  ) {
    return postingRole;
  }
  if (
    isStockCountReceiptVersion(version) &&
    (postingRole === 'count' || postingRole === 'correction')
  ) {
    return postingRole;
  }
  throw postingError(
    'INVENTORY_POSTING_IDEMPOTENCY_CONFLICT',
    'persisted posting receipt has no valid posting role',
  );
}

function requiredRecordedStockCountEvidence(
  evidence: PostedStockCountEvidenceV1 | null | undefined,
): PostedStockCountEvidenceV1 {
  if (
    evidence &&
    Array.isArray(evidence.lines) &&
    evidence.lines.length > 0 &&
    ['initial', 'correction', 'reversal'].includes(evidence.kind)
  ) {
    return evidence;
  }
  throw postingError(
    'INVENTORY_POSTING_IDEMPOTENCY_CONFLICT',
    'persisted stock-count receipt has no readable count evidence',
  );
}

/**
 * PUR-2b. Version 4's digest input: the CALLER's stock-count command.
 *
 * The idempotency key is dropped because it is the KEY rather than the input.
 * The kernel-derived companion identities are dropped because they are OUTPUTS
 * -- `transactionId` and every `transactionLineId`. The return type is the
 * caller's own command type minus that key, so the exclusion is stated once,
 * here, in the type rather than in a comment.
 */
function callerStockCountInput(
  command: DerivedStockCountCommand,
): Omit<InventoryStockCountPostingCommandV2, 'idempotencyKey'> {
  const { idempotencyKey, transactionId, lines, ...callerInput } = command;
  void idempotencyKey;
  void transactionId;
  return {
    ...callerInput,
    lines: lines.map(({ transactionLineId, ...callerLine }) => {
      void transactionLineId;
      return callerLine;
    }),
  };
}

/** Receipt versions whose stored evidence is a stock count's. */
function isStockCountReceiptVersion(version: number): boolean {
  return (
    version === stockCountInventoryPostingInputDigestVersion ||
    version === companionDerivedInventoryPostingInputDigestVersion
  );
}

/**
 * PUR-2b. A stored version-3 stock-count receipt cannot have a FRESH digest
 * computed for it, and this is the refusal that says so.
 *
 * Version 3 covered `transactionId` and each `transactionLineId` as the CALLER
 * sent them. Since PUR-2a the kernel derives both and a caller cannot send
 * either -- `exactKeys` refuses the keys outright. Recomputing version 3 over a
 * current command therefore compares a derived value against a caller-chosen
 * one and cannot match. Left alone it reports `idempotency key X already names
 * another posting`, which asserts the caller reused a key for DIFFERENT input;
 * the input is the same and the kernel changed underneath it. That message
 * sends an operator to audit a caller that did nothing wrong.
 *
 * No migration can repair such a row either: the receipt stores `input_digest`
 * and `mutation_result` and never the input, so there is nothing to compute a
 * version-4 digest FROM. Refusing with the real reason is the honest answer,
 * and the row keeps decoding under version 3 everywhere else.
 *
 * ADR-0063 section 4 proves no such receipt can exist in released data: version
 * 3 is written only by `postStockCount`, and no released application route
 * reaches it. This refusal is about being correct, not about carrying data that
 * exists.
 */
function unreconstructibleReceiptVersion(version: number): never {
  throw postingError(
    'INVENTORY_POSTING_IDEMPOTENCY_CONFLICT',
    `persisted stock-count receipt uses input digest version ${String(version)}, whose caller-supplied companion identities cannot be reconstructed from a kernel-derived command`,
    { inputDigestVersion: String(version) },
  );
}

function unsupportedReceiptVersion(version: number): never {
  throw postingError(
    'INVENTORY_POSTING_IDEMPOTENCY_CONFLICT',
    `persisted posting receipt uses unsupported input digest version ${String(version)}`,
    { inputDigestVersion: String(version) },
  );
}

function assertActorContext(
  context: TrustedRequestContext,
  actorEnvelope: TrustedActorEnvelope,
): void {
  if (
    actorEnvelope.tenantId !== context.tenantId ||
    actorEnvelope.environmentId !== context.environmentId ||
    actorEnvelope.principalId !== context.principalId ||
    actorEnvelope.requestId !== context.requestId ||
    actorEnvelope.actor.executionPrincipal.principalId !== context.principalId
  ) {
    throw inputError('trusted actor envelope does not match request context');
  }
}

function dateOrdinal(value: string): number {
  const parsed = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(parsed))
    throw inputError(`invalid business period ${value}`);
  return Math.trunc(parsed / 86_400_000);
}

function decimalToScaled(value: string, name: string): bigint {
  if (!canonicalDecimalPattern.test(value)) {
    throw inputError(`${name} must be a canonical signed decimal`);
  }
  const negative = value.startsWith('-');
  const unsigned = negative ? value.slice(1) : value;
  const [whole, fraction = ''] = unsigned.split('.');
  if (whole!.length + fraction.length > 38 || fraction.length > 18) {
    throw inputError(`${name} exceeds numeric(38,18)`);
  }
  const scaled = BigInt(whole!) * 10n ** 18n + BigInt(fraction.padEnd(18, '0'));
  return negative ? -scaled : scaled;
}

function scaledToDecimal(value: bigint): string {
  const negative = value < 0n;
  const absoluteValue = negative ? -value : value;
  const whole = absoluteValue / 10n ** 18n;
  const fraction = String(absoluteValue % 10n ** 18n)
    .padStart(18, '0')
    .replace(/0+$/u, '');
  const normalized =
    fraction.length === 0 ? String(whole) : `${String(whole)}.${fraction}`;
  return negative ? `-${normalized}` : normalized;
}

function normalizeDecimal(value: string): string {
  return scaledToDecimal(decimalToScaled(value, 'decimal'));
}

function normalizeDatabaseDecimal(value: string): string {
  return scaledToDecimal(databaseDecimalToScaled(value));
}

function databaseDecimalToScaled(value: string): bigint {
  if (!/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]{1,18})?$/u.test(value)) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_REJECTED',
      'stored quantity is not numeric(38,18)',
    );
  }
  const negative = value.startsWith('-');
  const unsigned = negative ? value.slice(1) : value;
  const [whole, fraction = ''] = unsigned.split('.');
  const scaled = BigInt(whole!) * 10n ** 18n + BigInt(fraction.padEnd(18, '0'));
  return negative ? -scaled : scaled;
}

function absolute(value: bigint): bigint {
  return value < 0n ? -value : value;
}

function canonicalInstant(value: string, name: string): string {
  if (!instantPattern.test(value) || !Number.isFinite(Date.parse(value))) {
    throw inputError(`${name} must be a millisecond UTC instant`);
  }
  return value;
}

function requiredUuid(value: string, name: string): void {
  if (!uuidPattern.test(value)) throw inputError(`${name} must be a UUID`);
}

function requiredText(value: string, name: string, maximum: number): void {
  if (
    typeof value !== 'string' ||
    value.trim().length === 0 ||
    value.length > maximum
  ) {
    throw inputError(
      `${name} must be non-blank and at most ${String(maximum)} characters`,
    );
  }
}

function boundedText(value: string, name: string, maximum: number): void {
  if (typeof value !== 'string' || value.length > maximum) {
    throw inputError(`${name} must be at most ${String(maximum)} characters`);
  }
}

function exactKeys(value: unknown, expected: readonly string[]): void {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw inputError('posting input objects must use the closed shape');
  }
  const actual = Object.keys(value).toSorted();
  const wanted = [...expected].toSorted();
  if (
    actual.length !== wanted.length ||
    actual.some((key, index) => key !== wanted[index])
  ) {
    throw inputError(
      `posting input shape mismatch: expected ${wanted.join(',')}; received ${actual.join(',')}`,
    );
  }
}

function isChannel(value: unknown): value is InvocationChannel {
  return (
    value === 'AGENT' ||
    value === 'API' ||
    value === 'IMPORT' ||
    value === 'SYSTEM' ||
    value === 'UI' ||
    value === 'WORKFLOW'
  );
}

function safeIdentifier(value: string): string {
  if (!identifierPattern.test(value)) {
    throw postingError(
      'INVENTORY_POSTING_STORAGE_INVALID',
      `unsafe emitted PostgreSQL identifier ${value}`,
    );
  }
  return value;
}

function quoted(value: string): string {
  return `"${safeIdentifier(value)}"`;
}

function table(binding: PostingStorageBinding, entity: EntityBinding): string {
  return `${quoted(binding.schemaName)}.${quoted(entity.tableName)}`;
}

function postingError(
  code: InventoryPostingErrorCode,
  message: string,
  details: Readonly<Record<string, string>> = Object.freeze({}),
): InventoryPostingError {
  return new InventoryPostingError(
    code,
    message,
    Object.freeze({ ...details }),
  );
}

/** COUNT-BOOKS-1: somebody else's yes came first; said, never answered as if
 * this one had booked something. */
function alreadyPosted(): InventoryPostingError {
  const sentence =
    'This was already posted, by you or by somebody else. Nothing was posted a second time.';
  return postingError('INVENTORY_TRANSACTION_STATE_CONFLICT', sentence, {
    sentence,
  });
}

function inputError(message: string): InventoryPostingError {
  return postingError('INVENTORY_POSTING_INPUT_INVALID', message);
}

function postgresCode(error: unknown): string | undefined {
  const code = postgresErrorProperty(error, 'code');
  // A PostgreSQL SQLSTATE is exactly five characters from [0-9A-Z]. Any other
  // string `code` (Node ERR_*/ECONNREFUSED codes, foreign refusal tokens) is
  // not a storage rejection; admitting one here relabels the error
  // INVENTORY_POSTING_STORAGE_REJECTED and discards its true cause.
  return code !== undefined && /^[0-9A-Z]{5}$/u.test(code) ? code : undefined;
}

function postgresErrorProperty(
  error: unknown,
  property: 'code' | 'detail' | 'message',
): string | undefined {
  if (typeof error !== 'object' || error === null || !(property in error))
    return undefined;
  const value = (error as Readonly<Record<string, unknown>>)[property];
  return typeof value === 'string' ? value : undefined;
}

function baseUnitImmutableDetails(
  error: unknown,
): Readonly<Record<string, string>> | null {
  const detail = postgresErrorProperty(error, 'detail');
  if (!detail) return null;
  const match = baseUnitImmutableDetailPattern.exec(detail);
  if (!match) return null;
  return Object.freeze({
    bindingMovementId: match[2]!,
    bindingUnitId: match[3]!,
    itemId: match[1]!,
    requestedUnitId: match[4]!,
  });
}

/** INV-BOOKS-RECEIVE refusals: nothing commits, and the person reads why. */
const STOCK_BOOKS_REFUSALS: Readonly<Record<string, string>> = {
  // FREIGHT-COST-1: an arrival whose goods carry a later cost.
  'stockCost.receiptHasCost': stockCostSentence('stockCost.receiptHasCost')!,
  'stockCost.returnLeavesCost': stockCostSentence(
    'stockCost.returnLeavesCost',
  )!,
  'stockCost.voidLeavesCost': stockCostSentence('stockCost.voidLeavesCost')!,
  'billClaim.liveSettlement':
    'Void the bills linked to this receipt before reversing it.',
  'stockAccounting.beforeBooks':
    "Choose a time on or after the day this company's books start.",
  'stockAccounting.beforeFunding':
    'Choose a stock posting date on or after the release of the earlier stock journal.',
  'stockAccounting.receiptInUse':
    'Return outstanding shipments and release held postings for these items before reversing the receipt.',
  'stockAccounting.deliveredCost':
    'Goods that go straight to the customer leave at exactly what they came at, in the step that receives them. Read the arrival again and confirm it again.',
  // WORDS-PLAIN: the entry of an arrival, by the books' own word for it.
  'ledger.beforeBooksStart':
    "That day is before the day this company's books start, so its stock cannot move then. Nothing was changed. Choose the day the books start, or a later one.",
  INVENTORY_TENANT_CALENDAR_UNDECLARED: NO_CALENDAR,
  'stockAccounting.costHoldRefused':
    'Enter the actual unit cost and one known currency for every line before receiving into the books.',
  'stockAccounting.partialReversal':
    'Reverse the whole original receipt, every line at its full quantity.',
  'stockAccounting.returnBilled':
    'The supplier has already billed these goods. Only goods that are received and not yet billed can be sent back.',
  'stockAccounting.returnExceeds':
    'More is being sent back than this receipt line still holds.',
  'stockAccounting.returnHeld':
    'This receipt still waits for the books. Release it before sending its goods back.',
  'stockAccounting.returnClosed':
    'The books are closed for this day. Choose a day in an open period; nothing was changed.',
  'stockAccounting.returnValue': RETURN_VALUE_SENTENCE,
  'stockAccounting.voidValue': VOID_VALUE_SENTENCE,
  'stockAccounting.returnBeforeBooks':
    'This arrival was received before stock was kept in the books.',
  'stockAccounting.returnOrderLine':
    'A line names another order line than its goods arrived for. Reopen this document, choose the order line of the arrival, and mark it ready again.',
  'stockAccounting.returnReview':
    'Something about these goods changed since you looked, for example the supplier billed them. Review the document again.',
  'stockAccounting.takeBackUnbilled':
    'These goods went back before they were billed, so no credit is waiting for them. Record them as a new arrival.',
  'stockAccounting.takeBackExceeds':
    'More is being taken in again than still waits for a credit from the supplier.',
  'billClaim.goodsReturned':
    'Goods of this bill went back to the supplier. The bill stays, and the supplier’s credit note corrects it. It can be voided only when all of them are taken in again.',
  'supplierCredit.exceedsDue':
    'More is credited than went back and is not credited yet.',
  'stockAccounting.returnAccount':
    'The stock account or the received-not-billed account of this receipt is no longer active. Make it active before sending the goods back.',
  'stockAccounting.heldReversal':
    'Release the original receipt into the books before reversing it.',
  'stockAccounting.costOrder':
    'A later valued stock movement of this item is already in the books.',
  'stockAccounting.costChanged':
    'The receipt cost changed after it was confirmed. Review the receipt and confirm it again.',
  'stockAccounting.notHeld':
    'This receipt is not waiting for the books, or it was already released.',
  'stockAccounting.releaseBeforeReceipt':
    'Release the receipt on or after the day the goods were received.',
  'stockAccounting.negativePolicy':
    'A company that keeps stock in the books must refuse negative stock.',
  // COST-OBJECT-SOURCES-2 (review M1): the record a take names is checked
  // when its cost posts, which for a held take is its release. Nothing posts
  // without the record.
  'ledger.costObjectUnavailable':
    'The record this stock was taken for is archived, you may not read it, or its type no longer records costs, so its stock cost cannot be posted. Restore the record or ask for access to it, then try again; the cost is never posted without its record.',
};

const heldInList = (named: string): string | undefined => {
  const [, why, through, day] =
    /^stockAccounting\.heldInList: (\S+)(?: (\S+) (\S+))?$/u.exec(named) ?? [];
  return why === 'ledgerClosed'
    ? `The books are closed through ${through!}, so these goods cannot come in on ${day!}. Nothing was done. Ask your bookkeeper to open the period.`
    : why
      ? 'The account for stock, or the one for goods received and not billed, is not in use. Nothing was done. Ask your bookkeeper to make it active.'
      : undefined;
};

export function translateInventoryPostingError(error: unknown): unknown {
  if (error instanceof InventoryPostingError) return error;
  const code = postgresCode(error);
  const booked = bookedStockRefusal(error);
  if (booked) return booked;
  const expired = expiredLotRefusal(error);
  if (expired) return expired;
  if (
    code === 'P0001' &&
    postgresErrorProperty(error, 'message') === 'stockAccounting.incomplete'
  )
    return postingError(
      'INVENTORY_STOCK_ACCOUNTING_INCOMPLETE',
      'The movement has incomplete stock accounting evidence.',
    );
  if (
    code === 'P0001' &&
    postgresErrorProperty(error, 'message') === 'stockAccounting.valuedRefused'
  ) {
    return postingError(
      'INVENTORY_STOCK_ACCOUNTING_REFUSED',
      'This company has enrolled in stock accounting. Valued stock posting is unavailable.',
    );
  }
  const named = String(postgresErrorProperty(error, 'message'));
  const leaving = leavingUnpriced(error);
  if (leaving) return leaving;
  // INTERCO-STOCK-1: its caller knows both companies and says it in words.
  if (
    code === 'P0001' &&
    /^(?:companyMove|ownEquipment|fixedAsset)\./u.test(named)
  )
    return error;
  const booksRefusal =
    code === 'P0001'
      ? // BILL-FIRST-1: an arrival of a list whose entry could not stand.
        (heldInList(named) ??
        // FREIGHT-COST-1: names the bill and the day its cost counts from.
        (named.startsWith('stockCost.beforeCost: ')
          ? stockCostSentence(named)
          : // TAX-IN-COST-1: names how much one of two bills has left.
            named.startsWith('supplierCredit.returnTwoBills: ')
            ? supplierCreditRefusal(error)
            : /^billPrice\.before(?:Bill|Void): /u.test(named)
              ? billPriceSentence(named)
              : // MAKE-STOCK-1: the cost of finished goods, in the ledger's words.
                (stockFinishSentence(named) ??
                stockTransferSentence(named) ??
                stockDifferenceSentence(named) ??
                STOCK_BOOKS_REFUSALS[named] ??
                // CURRENCY-1: goods priced in another currency than the books.
                currencySentence(named))))
      : undefined;
  if (booksRefusal)
    return postingError(
      'INVENTORY_STOCK_ACCOUNTING_REFUSED',
      booksRefusal,
      // LABOUR-COST-1 (COST-OBJECT-SOURCES-2 review M1): the web page shows
      // this refusal in its own plain words; the reason names no record.
      postgresErrorProperty(error, 'message') === 'ledger.costObjectUnavailable'
        ? { reason: 'costRecordUnavailable' }
        : named === 'stockAccounting.costOrder'
          ? { reason: 'costOrder' }
          : openingItem(named)
            ? { reason: 'openingItem', itemId: openingItem(named)! }
            : // BOOKING-TIMES-1: a stated time the booking page answers itself.
              [
                  'stockAccounting.beforeBooks',
                  'ledger.beforeBooksStart',
                ].includes(named)
              ? { reason: 'beforeBooks' }
              : {},
    );
  if (
    code === 'P0001' &&
    postgresErrorProperty(error, 'message') === 'INVENTORY_BASE_UNIT_IMMUTABLE'
  ) {
    const details = baseUnitImmutableDetails(error);
    if (details) {
      return postingError(
        'INVENTORY_BASE_UNIT_IMMUTABLE',
        'item base unit cannot change after its first referenced movement',
        details,
      );
    }
  }
  if (code === '55P03') {
    return postingError(
      'INVENTORY_POSTING_LOCK_TIMEOUT',
      `a required posting lock was not acquired within ${String(inventoryPostingLockTimeoutMilliseconds)} ms`,
      {
        lockTimeoutMilliseconds: String(
          inventoryPostingLockTimeoutMilliseconds,
        ),
        sqlstate: code,
      },
    );
  }
  if (code) {
    return carryFault(
      error,
      postingError(
        'INVENTORY_POSTING_STORAGE_REJECTED',
        `PostgreSQL rejected inventory posting (${code})`,
        { sqlstate: code },
      ),
    );
  }
  return error;
}
