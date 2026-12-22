export const INVENTORY_CONTRACT_SCHEMA_VERSION =
  'northstar.inventory-contract/v1' as const;
export const INVENTORY_CONTRACT_RELEASE_VERSION =
  'northstar.inventory-contract-release/v1' as const;
export const STOCK_DIMENSION_SET_ID =
  'northstar.stock-dimension-set/v1' as const;
/**
 * LOT-SERIAL-1 (ADR-0016 v2). The declared unspecified member of the tracking
 * number: what a v1 movement's tracking number resolves to, shown as
 * "Not tracked". It is never stored and never accepted as a real number.
 */
export const STOCK_TRACKING_UNSPECIFIED_MEMBER =
  'northstar.stock-tracking-number:unspecified' as const;
/** How an item is tracked: untracked items carry no field value. */
export const STOCK_TRACKING_MODES = Object.freeze(['batch', 'unit'] as const);
export type StockTrackingMode = (typeof STOCK_TRACKING_MODES)[number];
/** The longest tracking number, as typed and in its canonical form. */
export const STOCK_TRACKING_NUMBER_MAX_LENGTH = 80;

/**
 * LOT-SERIAL-1 (ADR-0016 v2, orchestrator ruling b). The ONE canonical form of
 * a tracking number, used for stock identity and uniqueness: Unicode NFKC,
 * zero-width, format and control characters removed, surrounding whitespace
 * trimmed, inner whitespace runs collapsed to one space, and compared without
 * case (upper case is the stored key). `S-001`, `s-001`, `S-0<U+200B>01` and
 * ` S-001 ` are one stock. The form as typed stays on the
 * document line for display only. An empty result is not a tracking number:
 * the caller refuses it. A character this Unicode version does not know is
 * refused the same way, never dropped: a later version could read it, and the
 * permanent key must not depend on which one wrote it.
 */
export function canonicalStockTrackingNumber(entered: string): string {
  if (/\p{Cn}/u.test(entered)) return '';
  return entered
    .normalize('NFKC')
    .replaceAll(
      /[\p{Cc}\p{Cf}\p{Co}\p{Variation_Selector}\u034F\u115F\u1160\u3164\uFFA0]/gu,
      '',
    )
    .replaceAll(/\s+/gu, ' ')
    .trim()
    .toUpperCase()
    .normalize('NFKC');
}

/**
 * LOT-SERIAL-1 (orchestrator ruling d). The company setting that opens the
 * one-way door. Until the owner turns it on for a company, no item can be set
 * to a tracking mode and no tracked movement posts there. The confirmation is
 * the exact sentence the owner confirms; the switch stores it with who and when.
 */
export const STOCK_TRACKING_SETTING = Object.freeze({
  label: 'Track lots and serial numbers',
  confirmation:
    'I understand: once the first movement with a lot or serial number posts, the tracking part of stock identity can never be removed from this database. This setting cannot be turned off.',
  screenText:
    "Turn this on to give items a lot (By batch) or serial (By unit) number on every stock movement. Only the owner can turn it on, and it stays on. A lot or serial can never go below zero, whatever the company's negative-stock setting says. An item that already has stock history stays Not tracked: only an item that has never moved can be given a lot or serial number.",
} as const);
export const INVENTORY_POSTING_DEPENDENCY_SET_ROOT =
  'ffd4e9f6103b5c6053c39b62fe64e69dd255cb0c86cfd349ae465ab25179b3d3' as const;
export const LEGAL_ENTITY_FAMILY_CONTRACT_VERSION =
  'northstar.legal-entity-family-contract/v1' as const;

export const INVENTORY_POSTING_ROLES = Object.freeze([
  'adjustment',
  'transfer',
  'count',
  'correction',
  'reBaseline',
] as const);

export type InventoryPostingRole = (typeof INVENTORY_POSTING_ROLES)[number];
export type LegalEntityFamilyClassification = 'entityOwned' | 'tenantShared';
export type LegalEntityRelationSemantics = 'sameEntity' | 'crossEntityAllowed';
export type NegativeStockMode = 'reject' | 'allowWithFlag' | 'allow';
export type ReasonRequirement = 'codeOnly' | 'codeAndNarrative';

export interface LegalEntityFamilyRuleV1 {
  readonly classification: LegalEntityFamilyClassification;
  readonly familyId: string;
}

export interface LegalEntityRelationRuleV1 {
  readonly semantics: LegalEntityRelationSemantics;
  readonly sourceFamilyId: string;
  readonly targetFamilyId: string;
}

export interface InventoryFactStorageRuleV1 {
  readonly familyId: string;
  readonly partitionBy: 'tenantBusinessPeriod';
  readonly mutability: 'appendOnly';
}

export interface InventoryProviderWrittenReadModelRuleV1 {
  readonly classification: 'providerWritten';
  readonly familyId: string;
  readonly maintainerId: string;
}

export interface InventoryStorageReferenceRuleV1 {
  readonly fieldLocalId: string;
  readonly required: boolean;
  readonly semantics: LegalEntityRelationSemantics;
  readonly sourceFamilyId: string;
  readonly targetFamilyId: string;
}

export interface InventoryPeriodLockStorageRuleV1 {
  readonly advanceOperationLocalId: 'advance_period_lock';
  readonly familyId: 'inventory_period_lock';
  readonly reopenOperationLocalId: 'reopen_period';
  readonly scope: 'onePerLegalEntity';
}

/**
 * Physical fact semantics are pinned domain policy, not canonical syntax.
 * The compiler validates this closed declaration and lowers it generically;
 * module ids never choose storage behavior in the press.
 */
export const INVENTORY_FACT_STORAGE_V1 = Object.freeze([
  {
    familyId: 'inventory_movement',
    mutability: 'appendOnly',
    partitionBy: 'tenantBusinessPeriod',
  },
] as const satisfies readonly InventoryFactStorageRuleV1[]);

/**
 * Provider-written read models are pinned domain policy, never an authored
 * entity flag. Each rule names the implementation contract that must maintain
 * and rebuild the projection before conformance may omit authored CRUD.
 */
export const INVENTORY_PROVIDER_WRITTEN_READ_MODELS_V1 = Object.freeze([
  {
    classification: 'providerWritten',
    familyId: 'posted_stock_balance',
    maintainerId:
      'northstar.postgresql-module-provider:posted-stock-balance/v1',
  },
  {
    classification: 'providerWritten',
    familyId: 'purchase_order_received',
    maintainerId: 'northstar.postgresql-module-provider:received-quantity/v1',
  },
  {
    classification: 'providerWritten',
    familyId: 'sales_order_shipped',
    maintainerId: 'northstar.postgresql-module-provider:shipped-quantity/v1',
  },
  {
    classification: 'providerWritten',
    familyId: 'reservation_balance',
    maintainerId: 'northstar.postgresql-module-provider:reservation-balance/v1',
  },
] as const satisfies readonly InventoryProviderWrittenReadModelRuleV1[]);

export const INVENTORY_STORAGE_REFERENCES_V1 = Object.freeze([
  {
    fieldLocalId: 'inventory_transaction_line_item_id',
    required: true,
    semantics: 'crossEntityAllowed',
    sourceFamilyId: 'inventory_transaction_line',
    targetFamilyId: 'item',
  },
  {
    fieldLocalId: 'inventory_transaction_line_from_location_id',
    required: false,
    semantics: 'sameEntity',
    sourceFamilyId: 'inventory_transaction_line',
    targetFamilyId: 'location',
  },
  {
    fieldLocalId: 'inventory_transaction_line_to_location_id',
    required: false,
    semantics: 'sameEntity',
    sourceFamilyId: 'inventory_transaction_line',
    targetFamilyId: 'location',
  },
  {
    fieldLocalId: 'inventory_movement_item_id',
    required: true,
    semantics: 'crossEntityAllowed',
    sourceFamilyId: 'inventory_movement',
    targetFamilyId: 'item',
  },
  {
    fieldLocalId: 'inventory_movement_location_id',
    required: true,
    semantics: 'sameEntity',
    sourceFamilyId: 'inventory_movement',
    targetFamilyId: 'location',
  },
  {
    fieldLocalId: 'stock_count_location_id',
    required: true,
    semantics: 'sameEntity',
    sourceFamilyId: 'stock_count',
    targetFamilyId: 'location',
  },
  {
    fieldLocalId: 'stock_count_line_item_id',
    required: true,
    semantics: 'crossEntityAllowed',
    sourceFamilyId: 'stock_count_line',
    targetFamilyId: 'item',
  },
] as const satisfies readonly InventoryStorageReferenceRuleV1[]);

export const INVENTORY_PERIOD_LOCK_STORAGE_V1 = Object.freeze({
  advanceOperationLocalId: 'advance_period_lock',
  familyId: 'inventory_period_lock',
  reopenOperationLocalId: 'reopen_period',
  scope: 'onePerLegalEntity',
} as const satisfies InventoryPeriodLockStorageRuleV1);

export const LEGAL_ENTITY_FAMILY_MAP_V1 = Object.freeze([
  { classification: 'tenantShared', familyId: 'legal_entity' },
  { classification: 'tenantShared', familyId: 'party' },
  { classification: 'tenantShared', familyId: 'party_role' },
  { classification: 'tenantShared', familyId: 'party_address' },
  { classification: 'tenantShared', familyId: 'item' },
  { classification: 'tenantShared', familyId: 'item_alias' },
  { classification: 'tenantShared', familyId: 'location' },
  { classification: 'tenantShared', familyId: 'tax_code' },
  { classification: 'tenantShared', familyId: 'price_list' },
  { classification: 'tenantShared', familyId: 'price_list_entry' },
  { classification: 'tenantShared', familyId: 'price_list_assignment' },
  { classification: 'entityOwned', familyId: 'inventory_movement' },
  { classification: 'entityOwned', familyId: 'inventory_transaction' },
  { classification: 'entityOwned', familyId: 'inventory_transaction_line' },
  { classification: 'entityOwned', familyId: 'inventory_period_lock' },
  { classification: 'entityOwned', familyId: 'posted_stock_balance' },
  { classification: 'entityOwned', familyId: 'purchase_order' },
  { classification: 'entityOwned', familyId: 'purchase_order_line' },
  { classification: 'entityOwned', familyId: 'goods_receipt' },
  { classification: 'entityOwned', familyId: 'goods_receipt_line' },
  { classification: 'entityOwned', familyId: 'purchase_order_received' },
  { classification: 'entityOwned', familyId: 'sales_order' },
  { classification: 'entityOwned', familyId: 'sales_order_line' },
  { classification: 'entityOwned', familyId: 'reservation' },
  { classification: 'entityOwned', familyId: 'reservation_balance' },
  { classification: 'entityOwned', familyId: 'shipment' },
  { classification: 'entityOwned', familyId: 'shipment_line' },
  { classification: 'entityOwned', familyId: 'sales_order_shipped' },
  { classification: 'entityOwned', familyId: 'customer_invoice' },
  { classification: 'entityOwned', familyId: 'customer_invoice_line' },
  { classification: 'entityOwned', familyId: 'customer_payment' },
  { classification: 'entityOwned', familyId: 'customer_credit' },
  { classification: 'entityOwned', familyId: 'vendor_bill' },
  { classification: 'entityOwned', familyId: 'vendor_bill_line' },
  { classification: 'entityOwned', familyId: 'vendor_payment' },
  { classification: 'entityOwned', familyId: 'vendor_credit' },
  { classification: 'entityOwned', familyId: 'stock_count' },
  { classification: 'entityOwned', familyId: 'stock_count_line' },
  // DOCUMENT-POSTING slice 1: Books' staged journal and its lines, owned by
  // one company (a compiler list naming first-party families, rule 20; the
  // declared company-ownership key for first-party entities is queued).
  { classification: 'entityOwned', familyId: 'bookkeeping_draft' },
  { classification: 'entityOwned', familyId: 'bookkeeping_draft_line' },
] as const satisfies readonly LegalEntityFamilyRuleV1[]);

export const LEGAL_ENTITY_RELATION_SEMANTICS_V1 = Object.freeze([
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'inventory_movement',
    targetFamilyId: 'location',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'inventory_movement',
    targetFamilyId: 'inventory_transaction',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'inventory_movement',
    targetFamilyId: 'inventory_transaction_line',
  },
  {
    semantics: 'crossEntityAllowed',
    sourceFamilyId: 'inventory_movement',
    targetFamilyId: 'item',
  },
  {
    semantics: 'crossEntityAllowed',
    sourceFamilyId: 'party_role',
    targetFamilyId: 'party',
  },
  {
    semantics: 'crossEntityAllowed',
    sourceFamilyId: 'party_address',
    targetFamilyId: 'party',
  },
  // A price list's prices and customers, tenant-wide as the list is.
  {
    semantics: 'crossEntityAllowed',
    sourceFamilyId: 'price_list_entry',
    targetFamilyId: 'price_list',
  },
  {
    semantics: 'crossEntityAllowed',
    sourceFamilyId: 'price_list_assignment',
    targetFamilyId: 'price_list',
  },
  {
    semantics: 'crossEntityAllowed',
    sourceFamilyId: 'item_alias',
    targetFamilyId: 'item',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'purchase_order_line',
    targetFamilyId: 'purchase_order',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'goods_receipt',
    targetFamilyId: 'purchase_order',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'goods_receipt',
    targetFamilyId: 'goods_receipt',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'goods_receipt_line',
    targetFamilyId: 'goods_receipt',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'goods_receipt_line',
    targetFamilyId: 'purchase_order_line',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'purchase_order_received',
    targetFamilyId: 'purchase_order_line',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'sales_order_line',
    targetFamilyId: 'sales_order',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'reservation',
    targetFamilyId: 'sales_order_line',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'reservation_balance',
    targetFamilyId: 'reservation',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'shipment',
    targetFamilyId: 'sales_order',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'shipment',
    targetFamilyId: 'shipment',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'shipment_line',
    targetFamilyId: 'shipment',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'shipment_line',
    targetFamilyId: 'sales_order_line',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'shipment_line',
    targetFamilyId: 'reservation',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'sales_order_shipped',
    targetFamilyId: 'sales_order_line',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'customer_invoice',
    targetFamilyId: 'sales_order',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'customer_invoice_line',
    targetFamilyId: 'customer_invoice',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'customer_invoice_line',
    targetFamilyId: 'sales_order_line',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'customer_payment',
    targetFamilyId: 'customer_invoice',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'customer_credit',
    targetFamilyId: 'customer_invoice',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'vendor_bill',
    targetFamilyId: 'purchase_order',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'vendor_bill_line',
    targetFamilyId: 'vendor_bill',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'vendor_bill_line',
    targetFamilyId: 'purchase_order_line',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'vendor_payment',
    targetFamilyId: 'vendor_bill',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'vendor_credit',
    targetFamilyId: 'vendor_bill',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'inventory_transaction_line',
    targetFamilyId: 'inventory_transaction',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'stock_count',
    targetFamilyId: 'inventory_transaction',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'stock_count',
    targetFamilyId: 'stock_count',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'stock_count_line',
    targetFamilyId: 'stock_count',
  },
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'stock_count_line',
    targetFamilyId: 'inventory_transaction_line',
  },
  // LOCATIONS: a location inside another, such as a bin in its warehouse;
  // both are shared by every company.
  {
    semantics: 'crossEntityAllowed',
    sourceFamilyId: 'location',
    targetFamilyId: 'location',
  },
  // DOCUMENT-POSTING slice 1: a staged journal line belongs to its journal's
  // company.
  {
    semantics: 'sameEntity',
    sourceFamilyId: 'bookkeeping_draft_line',
    targetFamilyId: 'bookkeeping_draft',
  },
] as const satisfies readonly LegalEntityRelationRuleV1[]);

export interface InventoryAuthoritativeDependencyV1 {
  readonly access: 'read' | 'append' | 'transition';
  readonly authority:
    | 'trustedContext'
    | 'operationInput'
    | 'catalog'
    | 'location'
    | 'party'
    | 'inventory'
    | 'trust';
  readonly dependencyId: string;
}

export interface InventoryContractDefinitionV1 {
  readonly authoritativeDependencies: {
    readonly accessPlan: readonly InventoryAuthoritativeDependencyV1[];
    readonly dependencySetRoot: typeof INVENTORY_POSTING_DEPENDENCY_SET_ROOT;
    readonly dependencies: readonly InventoryAuthoritativeDependencyV1[];
    readonly exhaustiveByConstruction: true;
    readonly undeclaredAccess: 'compileFailure';
    readonly version: 4;
  };
  readonly baseUnit: {
    readonly bindingFact: 'firstPostedMovement';
    readonly changeWhenBound: 'reject';
    readonly diagnostic: {
      readonly bindingMovementField: 'movementId';
      readonly code: 'INVENTORY_BASE_UNIT_IMMUTABLE';
    };
    readonly itemFieldId: 'northstar.catalog:field.item_base_unit';
    readonly operationContract: 'namedBaseUnitChange';
  };
  readonly capabilityId: 'northstar.inventory:capability.posting';
  readonly capabilityVersion: 2;
  readonly compiledArtifacts: readonly {
    readonly artifactId: string;
    readonly outputSemantic: 'fact' | 'quantity' | 'time' | 'text';
    readonly source: 'inventoryMovement';
  }[];
  readonly countEvidence: {
    readonly correctionBehavior: 'appendCompensatingCount';
    readonly hardDelete: 'forbidden';
    readonly lineEntityFamilyId: 'stock_count_line';
    readonly lineValues: readonly {
      readonly fieldId:
        'expectedQuantity' | 'countedQuantity' | 'varianceQuantity';
      readonly presence: 'required';
      readonly semantic:
        | 'expectedPhysicalQuantity'
        | 'countedPhysicalQuantity'
        | 'countedMinusExpectedVariance';
      readonly valueShape: {
        readonly precision: 38;
        readonly representation: 'canonicalDecimalStringV2';
        readonly scale: 18;
        readonly signed: true;
        readonly unitFieldId: 'unitId';
      };
    }[];
    readonly movementLink: 'stockCountLineToTransactionLineToInventoryMovement';
    readonly preservation: 'threeDistinctPersistedValues';
    readonly reversalBehavior: 'appendExactInverseMovement';
    readonly sessionEntityFamilyId: 'stock_count';
    readonly sessionTransition: 'reviewedToPostedWithMovement';
  };
  readonly legalEntity: {
    readonly families: typeof LEGAL_ENTITY_FAMILY_MAP_V1;
    readonly relations: typeof LEGAL_ENTITY_RELATION_SEMANTICS_V1;
    readonly undeclaredFamily: {
      readonly diagnosticCode: 'INVENTORY_LEGAL_ENTITY_FAMILY_UNDECLARED';
      readonly disposition: 'compileFailure';
    };
    readonly undeclaredRelation: {
      readonly diagnosticCode: 'INVENTORY_RELATION_ENTITY_SEMANTICS_UNDECLARED';
      readonly disposition: 'compileFailure';
    };
    readonly version: typeof LEGAL_ENTITY_FAMILY_CONTRACT_VERSION;
  };
  readonly readModels: {
    readonly authoredOperations: 'forbidden';
    readonly providerWritten: typeof INVENTORY_PROVIDER_WRITTEN_READ_MODELS_V1;
  };
  readonly configuration: {
    readonly dials: {
      readonly approvalThresholds: {
        readonly comparison: 'absoluteQuantityGreaterThan';
        readonly default: Readonly<Record<InventoryPostingRole, string | null>>;
        readonly exactBaseUnit: true;
        readonly kind: 'postingRoleExactQuantityMap';
        readonly precision: 38;
        readonly scale: 18;
      };
      readonly maximumBackdateDays: {
        readonly default: 0;
        readonly kind: 'integer';
        readonly maximum: 3650;
        readonly minimum: 0;
      };
      readonly negativeStock: {
        readonly default: 'reject';
        readonly evaluation: 'insidePostingTransactionAgainstSerializedState';
        readonly kind: 'enum';
        readonly values: readonly ['reject', 'allowWithFlag', 'allow'];
      };
      readonly reasonRequirements: {
        readonly default: Readonly<
          Record<InventoryPostingRole, ReasonRequirement>
        >;
        readonly kind: 'postingRoleReasonMap';
      };
    };
    readonly scope: 'legalEntity';
    readonly scopeRationale: string;
    readonly valuesAreReleaseRecorded: true;
    readonly version: 1;
  };
  readonly monetaryBoundary: {
    readonly countEvidenceMonetaryFields: 'forbidden';
    readonly movementAmountFields: 'forbidden';
    readonly movementDerivedMonetaryArtifacts: 'compileFailure';
    readonly receiptCostOwner: 'G4';
    readonly valuationCapability: 'registeredSourceCostReadModel';
  };
  readonly movement: {
    readonly fields: readonly {
      readonly fieldId: string;
      readonly immutable: true;
      readonly presence: 'required';
      readonly semantic:
        | 'identifier'
        | 'quantity'
        | 'unit'
        | 'instant'
        | 'sourceType'
        | 'sourceLine'
        | 'postingRole'
        | 'stockDimensionSetVersion';
      readonly valueShape?: Readonly<Record<string, unknown>>;
    }[];
    readonly kind: 'quantityOnlyMovement';
    readonly updatePath: 'none';
  };
  readonly sameInstantTieBreak: {
    readonly configurable: false;
    readonly ordering: readonly [
      'effectiveAt',
      'recordedAt',
      'sourceType',
      'sourceId',
      'sourceLine',
      'postingRole',
      'movementId',
    ];
    readonly rule: 'ascendingCanonicalValueOrder';
    readonly scope: 'global';
  };
  readonly schemaVersion: typeof INVENTORY_CONTRACT_SCHEMA_VERSION;
  readonly stockDimensionSet: {
    readonly dimensions: readonly ['legalEntityId', 'itemId', 'locationId'];
    readonly extension: {
      readonly addition: 'governedVersionedEvent';
      readonly reBaselineOperationId: 'northstar.inventory:operation.re_baseline';
      readonly removal: 'unsupported';
      readonly unspecifiedFromVersion: 2;
    };
    readonly setId: typeof STOCK_DIMENSION_SET_ID;
    readonly v1: {
      readonly allowedVersions: readonly ['v1'];
      readonly membersRequiredAtPosting: true;
      readonly unspecifiedMembers: 'structurallyUnreachable';
    };
    /**
     * LOT-SERIAL-1, ADR-0016 v2 (accepted 2026-12-22): one added member.
     * A v1 movement resolves the tracking number to the declared unspecified
     * member by its stamp; a v2 movement carries a real number.
     */
    readonly v2: {
      readonly addedMember: 'trackingNumber';
      readonly allowedVersions: readonly ['v1', 'v2'];
      readonly membersRequiredAtPosting: true;
      readonly unspecifiedMember: typeof STOCK_TRACKING_UNSPECIFIED_MEMBER;
      readonly unspecifiedMembers: 'resolvedFromVersionStamp';
    };
  };
  readonly temporal: {
    readonly businessCalendar: {
      readonly businessDayBoundary: 'tenantDeclaredRequired';
      readonly timeZone: 'tenantDeclaredIanaRequired';
      readonly utcDefault: 'forbidden';
    };
    readonly effectiveAt: {
      readonly source: 'operationInput';
    };
    readonly periodLock: {
      readonly advance: {
        readonly audited: true;
        readonly operationId: 'northstar.inventory:operation.advance_period_lock';
        readonly permissionId: 'northstar.inventory:permission.advance_period_lock';
      };
      readonly closedThroughScope: 'legalEntity';
      readonly enforcement: 'insidePostingTransaction';
      readonly reopen: {
        readonly audited: true;
        readonly operationId: 'northstar.inventory:operation.reopen_period';
        readonly permissionId: 'northstar.inventory:permission.reopen_period';
      };
    };
    readonly recordedAt: {
      readonly projectionRetention: 'required';
      readonly source: 'trustedRequestContext';
      readonly updatePath: 'none';
    };
  };
  readonly v2DecimalLimit: {
    readonly canonicalPattern: string;
    readonly fieldShapePermitted: true;
    readonly signedSubUnitExample: '-0.25';
    readonly signedSubUnitValues: 'inexpressibleUntilV3';
  };
}

export interface InventoryPostingConfigurationInputV1 {
  readonly approvalThresholds?: Readonly<
    Record<InventoryPostingRole, string | null>
  >;
  readonly maximumBackdateDays?: number;
  readonly negativeStock?: NegativeStockMode;
  readonly reasonRequirements?: Readonly<
    Record<InventoryPostingRole, ReasonRequirement>
  >;
}

const dependency = (
  dependencyId: string,
  access: InventoryAuthoritativeDependencyV1['access'],
  authority: InventoryAuthoritativeDependencyV1['authority'],
): InventoryAuthoritativeDependencyV1 => ({ access, authority, dependencyId });

const AUTHORITATIVE_DEPENDENCIES = Object.freeze([
  dependency('northstar.context:tenant_id', 'read', 'trustedContext'),
  dependency('northstar.context:environment_id', 'read', 'trustedContext'),
  dependency('northstar.context:actor_id', 'read', 'trustedContext'),
  dependency('northstar.context:recorded_at', 'read', 'trustedContext'),
  dependency('northstar.context:release_id', 'read', 'trustedContext'),
  dependency(
    'northstar.inventory-input:stock_identity',
    'read',
    'operationInput',
  ),
  dependency(
    'northstar.inventory-input:stock_dimension_set_version',
    'read',
    'operationInput',
  ),
  dependency(
    'northstar.inventory-input:quantity_delta',
    'read',
    'operationInput',
  ),
  dependency('northstar.inventory-input:unit_id', 'read', 'operationInput'),
  dependency(
    'northstar.inventory-input:effective_at',
    'read',
    'operationInput',
  ),
  dependency(
    'northstar.inventory-input:source_identity',
    'read',
    'operationInput',
  ),
  dependency(
    'northstar.inventory-input:posting_role',
    'read',
    'operationInput',
  ),
  dependency('northstar.inventory-input:reason', 'read', 'operationInput'),
  dependency('northstar.inventory-input:approval', 'read', 'operationInput'),
  dependency('northstar.catalog:item.base_unit', 'read', 'catalog'),
  dependency('northstar.catalog:item.lifecycle', 'read', 'catalog'),
  dependency('northstar.location:location.lifecycle', 'read', 'location'),
  dependency('northstar.party:legal_entity.lifecycle', 'read', 'party'),
  dependency(
    'northstar.inventory:period_lock.closed_through',
    'read',
    'inventory',
  ),
  dependency('northstar.inventory:posting_configuration', 'read', 'inventory'),
  dependency(
    'northstar.inventory:movement.quantity_delta',
    'read',
    'inventory',
  ),
  dependency('northstar.inventory:transaction_line', 'read', 'inventory'),
  dependency('northstar.inventory:stock_count', 'read', 'inventory'),
  dependency('northstar.inventory:stock_count_line', 'read', 'inventory'),
  dependency(
    'northstar.inventory:transaction.state',
    'transition',
    'inventory',
  ),
  dependency(
    'northstar.inventory:stock_count.state',
    'transition',
    'inventory',
  ),
  dependency('northstar.inventory:movement', 'append', 'inventory'),
  dependency('northstar.trust:semantic_operation_receipt', 'read', 'trust'),
  dependency('northstar.trust:outbox_event', 'read', 'trust'),
  dependency('northstar.trust:operation_invocation', 'append', 'trust'),
  dependency('northstar.trust:business_change_document', 'append', 'trust'),
  dependency('northstar.trust:domain_event', 'append', 'trust'),
  dependency('northstar.trust:audit_event', 'append', 'trust'),
  dependency('northstar.trust:outbox_event', 'append', 'trust'),
  dependency('northstar.trust:semantic_operation_receipt', 'append', 'trust'),
]);

const DEFAULT_REASON_REQUIREMENTS = Object.freeze({
  adjustment: 'codeAndNarrative',
  correction: 'codeAndNarrative',
  count: 'codeAndNarrative',
  reBaseline: 'codeAndNarrative',
  transfer: 'codeOnly',
} as const satisfies Record<InventoryPostingRole, ReasonRequirement>);

const DEFAULT_APPROVAL_THRESHOLDS = Object.freeze({
  adjustment: null,
  correction: null,
  count: null,
  reBaseline: null,
  transfer: null,
} as const satisfies Record<InventoryPostingRole, string | null>);

const movementField = (
  fieldId: string,
  semantic: InventoryContractDefinitionV1['movement']['fields'][number]['semantic'],
  valueShape?: Readonly<Record<string, unknown>>,
): InventoryContractDefinitionV1['movement']['fields'][number] => ({
  fieldId,
  immutable: true,
  presence: 'required',
  semantic,
  ...(valueShape ? { valueShape } : {}),
});

/**
 * Freeze J's non-key declarations. This is protocol data only: it contains no
 * storage schema, posting handler, balance implementation, or family map.
 */
export const INVENTORY_CONTRACT_V1 = Object.freeze({
  authoritativeDependencies: {
    accessPlan: AUTHORITATIVE_DEPENDENCIES.map((entry) => ({ ...entry })),
    dependencySetRoot: INVENTORY_POSTING_DEPENDENCY_SET_ROOT,
    dependencies: AUTHORITATIVE_DEPENDENCIES.map((entry) => ({ ...entry })),
    exhaustiveByConstruction: true,
    undeclaredAccess: 'compileFailure',
    version: 4,
  },
  baseUnit: {
    bindingFact: 'firstPostedMovement',
    changeWhenBound: 'reject',
    diagnostic: {
      bindingMovementField: 'movementId',
      code: 'INVENTORY_BASE_UNIT_IMMUTABLE',
    },
    itemFieldId: 'northstar.catalog:field.item_base_unit',
    operationContract: 'namedBaseUnitChange',
  },
  capabilityId: 'northstar.inventory:capability.posting',
  // posting-kernel-admission. THE ONE AUTHORITY for the posting capability
  // version. The module definition reads it into the capability requirement
  // that becomes a release's capability fact, and the PostgreSQL provider
  // imports it as the version it implements; nothing else spells the number.
  // 2 because PUR-2a changed the PUBLIC stock-count command's key set
  // (ADR-0063, decision 3): a caller written against 1 is refused by
  // `exactKeys`, which is what a major version means. There is no minor axis,
  // so a declared fact is satisfied by exactly this version and no other.
  capabilityVersion: 2,
  compiledArtifacts: [
    {
      artifactId: 'northstar.inventory:artifact.movement_read_back',
      outputSemantic: 'fact',
      source: 'inventoryMovement',
    },
    {
      artifactId: 'northstar.inventory:artifact.movement_quantity',
      outputSemantic: 'quantity',
      source: 'inventoryMovement',
    },
  ],
  countEvidence: {
    correctionBehavior: 'appendCompensatingCount',
    hardDelete: 'forbidden',
    lineEntityFamilyId: 'stock_count_line',
    lineValues: [
      {
        fieldId: 'expectedQuantity',
        presence: 'required',
        semantic: 'expectedPhysicalQuantity',
        valueShape: {
          precision: 38,
          representation: 'canonicalDecimalStringV2',
          scale: 18,
          signed: true,
          unitFieldId: 'unitId',
        },
      },
      {
        fieldId: 'countedQuantity',
        presence: 'required',
        semantic: 'countedPhysicalQuantity',
        valueShape: {
          precision: 38,
          representation: 'canonicalDecimalStringV2',
          scale: 18,
          signed: true,
          unitFieldId: 'unitId',
        },
      },
      {
        fieldId: 'varianceQuantity',
        presence: 'required',
        semantic: 'countedMinusExpectedVariance',
        valueShape: {
          precision: 38,
          representation: 'canonicalDecimalStringV2',
          scale: 18,
          signed: true,
          unitFieldId: 'unitId',
        },
      },
    ],
    movementLink: 'stockCountLineToTransactionLineToInventoryMovement',
    preservation: 'threeDistinctPersistedValues',
    reversalBehavior: 'appendExactInverseMovement',
    sessionEntityFamilyId: 'stock_count',
    sessionTransition: 'reviewedToPostedWithMovement',
  },
  legalEntity: {
    families: LEGAL_ENTITY_FAMILY_MAP_V1,
    relations: LEGAL_ENTITY_RELATION_SEMANTICS_V1,
    undeclaredFamily: {
      diagnosticCode: 'INVENTORY_LEGAL_ENTITY_FAMILY_UNDECLARED',
      disposition: 'compileFailure',
    },
    undeclaredRelation: {
      diagnosticCode: 'INVENTORY_RELATION_ENTITY_SEMANTICS_UNDECLARED',
      disposition: 'compileFailure',
    },
    version: LEGAL_ENTITY_FAMILY_CONTRACT_VERSION,
  },
  readModels: {
    authoredOperations: 'forbidden',
    providerWritten: INVENTORY_PROVIDER_WRITTEN_READ_MODELS_V1,
  },
  configuration: {
    dials: {
      approvalThresholds: {
        comparison: 'absoluteQuantityGreaterThan',
        default: DEFAULT_APPROVAL_THRESHOLDS,
        exactBaseUnit: true,
        kind: 'postingRoleExactQuantityMap',
        precision: 38,
        scale: 18,
      },
      maximumBackdateDays: {
        default: 0,
        kind: 'integer',
        maximum: 3650,
        minimum: 0,
      },
      negativeStock: {
        default: 'reject',
        evaluation: 'insidePostingTransactionAgainstSerializedState',
        kind: 'enum',
        values: ['reject', 'allowWithFlag', 'allow'],
      },
      reasonRequirements: {
        default: DEFAULT_REASON_REQUIREMENTS,
        kind: 'postingRoleReasonMap',
      },
    },
    scope: 'legalEntity',
    scopeRationale:
      'Stock authority, period close, approval accountability, and the serialized negative-stock decision are already legal-entity scoped; using the same scope avoids one entity silently imposing its operating posture on another while preserving a trivial single-entity default.',
    valuesAreReleaseRecorded: true,
    version: 1,
  },
  monetaryBoundary: {
    countEvidenceMonetaryFields: 'forbidden',
    movementAmountFields: 'forbidden',
    movementDerivedMonetaryArtifacts: 'compileFailure',
    receiptCostOwner: 'G4',
    valuationCapability: 'registeredSourceCostReadModel',
  },
  movement: {
    fields: [
      movementField('movementId', 'identifier'),
      movementField('stockDimensionSetVersion', 'stockDimensionSetVersion', {
        allowedValues: ['v1', 'v2'],
      }),
      movementField('quantityDelta', 'quantity', {
        precision: 38,
        representation: 'canonicalDecimalStringV2',
        scale: 18,
        signed: true,
        unitFieldId: 'unitId',
      }),
      movementField('unitId', 'unit'),
      movementField('effectiveAt', 'instant'),
      movementField('recordedAt', 'instant'),
      movementField('sourceType', 'sourceType'),
      movementField('sourceId', 'identifier'),
      movementField('sourceLine', 'sourceLine'),
      movementField('postingRole', 'postingRole'),
    ],
    kind: 'quantityOnlyMovement',
    updatePath: 'none',
  },
  sameInstantTieBreak: {
    configurable: false,
    ordering: [
      'effectiveAt',
      'recordedAt',
      'sourceType',
      'sourceId',
      'sourceLine',
      'postingRole',
      'movementId',
    ],
    rule: 'ascendingCanonicalValueOrder',
    scope: 'global',
  },
  schemaVersion: INVENTORY_CONTRACT_SCHEMA_VERSION,
  stockDimensionSet: {
    dimensions: ['legalEntityId', 'itemId', 'locationId'],
    extension: {
      addition: 'governedVersionedEvent',
      reBaselineOperationId: 'northstar.inventory:operation.re_baseline',
      removal: 'unsupported',
      unspecifiedFromVersion: 2,
    },
    setId: STOCK_DIMENSION_SET_ID,
    v1: {
      allowedVersions: ['v1'],
      membersRequiredAtPosting: true,
      unspecifiedMembers: 'structurallyUnreachable',
    },
    v2: {
      addedMember: 'trackingNumber',
      allowedVersions: ['v1', 'v2'],
      membersRequiredAtPosting: true,
      unspecifiedMember: STOCK_TRACKING_UNSPECIFIED_MEMBER,
      unspecifiedMembers: 'resolvedFromVersionStamp',
    },
  },
  temporal: {
    businessCalendar: {
      businessDayBoundary: 'tenantDeclaredRequired',
      timeZone: 'tenantDeclaredIanaRequired',
      utcDefault: 'forbidden',
    },
    effectiveAt: {
      source: 'operationInput',
    },
    periodLock: {
      advance: {
        audited: true,
        operationId: 'northstar.inventory:operation.advance_period_lock',
        permissionId: 'northstar.inventory:permission.advance_period_lock',
      },
      closedThroughScope: 'legalEntity',
      enforcement: 'insidePostingTransaction',
      reopen: {
        audited: true,
        operationId: 'northstar.inventory:operation.reopen_period',
        permissionId: 'northstar.inventory:permission.reopen_period',
      },
    },
    recordedAt: {
      projectionRetention: 'required',
      source: 'trustedRequestContext',
      updatePath: 'none',
    },
  },
  v2DecimalLimit: {
    canonicalPattern: '^(?:0|-[1-9]\\d*|[1-9]\\d*)(?:\\.\\d*[1-9])?$',
    fieldShapePermitted: true,
    signedSubUnitExample: '-0.25',
    signedSubUnitValues: 'inexpressibleUntilV3',
  },
} as const satisfies InventoryContractDefinitionV1);
