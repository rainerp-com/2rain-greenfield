import {
  ConsentLocaleSchema,
  ConsentRevisionSchema,
  ConsentTextSchema,
  ConsentTitleSchema,
} from './consent-schema.js';
import { AskedWhenSchema } from './asked-when-schema.js';
import { PAPER_FILL_TYPES, PaperFillSchema } from './paper-fill.js';
import { WorkflowStatesSchema } from './workflow-ring.js';
import { MOST_DAYS_BACK } from './engine-sources.js';
import { CustodyBinding } from './custody-schema.js';
import { LIST_FILE_DATES } from './list-file.js';
import { FileLayoutSchema } from './file-layout.js';
import { quantityEntrySchema } from './quantity-entry-schema.js';
import { UniqueScopeSchema } from './unique-scope.js';
import { PopupRevisionSchema } from './popup-actions.js';
import {
  compiledPresentationSchema,
  surfacePresentationRevisionSchema,
} from './surface-presentation-schema.js';
import { AddressBindingSchema, MapPlacementSchema } from './address.js';
import {
  DATE_TIME_ZONE_SOURCES,
  DateTimeFieldDeclarationSchema,
} from './date-time-field.js';
import { LogicalFieldDeclarationSchema } from './logical-field.js';
import {
  MAXIMUM_LIFECYCLE_STATES,
  MAXIMUM_LINE_RELATIONS,
} from './line-rows.js';
import { BillingPlansSchema } from './billing.js';
import { RecordTemplateBindingSchema } from './record-template.js';
import { SurfaceMapSchema } from './map-schema.js';
import { SurfaceTimelineSchema } from './resource-timeline-schema.js';
import { SurfaceCalendarSchema } from './calendar-view.js';
import { SurfaceBoardSchema } from './board.js';
import { BookingOperationBinding } from './booking-binding-schema.js';
import { StockAccountingBinding } from './stock-accounting.js';
import { OrderActionBinding } from './order-action.js';
import { LineStockBinding } from './line-stock.js';
import { StructureBinding } from './structure.js';
import {
  TIME_CLOCK_VALUE_FIELDS,
  TimeClockOperationBinding,
  TimeClockRulesSchema,
} from './time-clock.js';
import { VIEWER_VALUE_FIELDS, WorkLogOperationBinding } from './work-log.js';
import { StockCostBinding } from './stock-cost.js';
import { GatheredCostBinding } from './gathered-cost.js';
import { LINKED_STEP_LIMIT, LinkedStepDefinition } from './linked-step.js';
import { LineLimitSchema, MAX_LINE_LIMITS } from './approval-lines.js';
import {
  MAX_MOVE_CONDITIONS,
  MoveConditionDefinition,
} from './move-condition-schema.js';
import { OpenedRecordDefinition } from './opened-record-schema.js';
import { DocumentPostingBinding } from './document-posting-schema.js';
import { SurfaceLayoutSchema } from './layout.js';
import { z } from 'zod';
import { KeptRecordsDefinition } from './kept-records.js';
import {
  DOCUMENT_BLOB_MAX_BYTES,
  DOCUMENT_CONTENT_TYPES,
  DOCUMENTS_PAYLOAD_VERSION,
} from './documents.js';
import {
  DocumentTemplatePointerSchema,
  DocumentTemplateRevisionSchema,
  CustomerLinkDefinitionSchema,
  ContactTaskSchema,
} from './document-template-schema.js';
import { WORKFLOW_PAYLOAD_VERSION } from './workflows.js';
import { LogicBlocksSchema } from './logic-block.js';

import {
  CANONICALIZATION_PROFILE_VERSION,
  CONTENT_HASH_ALGORITHM,
  COMPANY_ACCESS_INDEX,
  CURRENCY_MINOR_UNITS_V0,
  DISCLOSURE_TIERS,
  PROMOTE_STORAGE_CLASS_CAPABILITY_ID,
  QUERY_PARAMETER_LIMIT_V3,
  SUPPORTED_LANGUAGE_VERSIONS,
  SUPPORTED_NORMALIZATION_PROFILE_VERSIONS,
  STATUS_ROLES,
  SURFACE_ARCHETYPES,
  type CanonicalLanguageVersion,
} from './constants.js';
import { calculatedDisplayFieldSchema } from './calculated-display-schema.js';
import {
  formulaValidationRuleSchema,
  validationPredicateSchema,
} from './formula-validation-schema.js';
import type { ValidationPredicate } from './formula-validation.js';
import { lineFillSchema } from './line-fill-schema.js';
import {
  lineTotalsSchemas,
  rankedSourceSchemas,
} from './line-totals-schema.js';
import { progressDeclarations } from './progress-schema.js';
import { openItemSchemas } from './open-item-schema.js';
import { documentEmailSchemas } from './document-email-schema.js';
import { askedShortSchemas } from './asked-short.js';
import { changeHistorySchemas } from './change-history.js';
import { amountMatchingSchemas } from './amount-matching.js';
import { rowRuleSchemas } from './row-rule.js';
import { farDatesSchemas } from './far-dates.js';
import { fileImportSchemas } from './file-import.js';
import { oddRuleSchemas } from './odd-rules.js';
import { otherNameSchemas } from './other-names.js';
import { partnerCodeSchemas } from './partner-codes.js';
import { recordTreeSchemas } from './record-tree.js';
import { readyBeforeSchemas } from './ready-before.js';
import { recordCodeSchemas } from './record-codes.js';
import { recordCopySchemas } from './record-copy-schema.js';
import { newBesideSchemas } from './new-beside.js';
import { companyBudgetSchemas } from './company-budget.js';
import { reportChartSchema } from './report-chart.js';
import {
  SOURCE_REPORT_VERSION,
  SourceReportChoicesSchema,
} from './source-report.js';
import { noBillYetSchemas } from './no-bill-yet.js';
import { monthlyBookSchemas } from './monthly-books.js';
import { partsAwaySchemas } from './parts-away-schema.js';
import { placedThingSchemas } from './placed-things-schema.js';
import { readySetSchemas } from './ready-set-schema.js';
import { ownCompanyBillSchemas } from './own-company-bills.js';
import { catalogPricingSchemas } from './catalog-pricing.js';
import { orderedCostSchemas } from './ordered-cost.js';
import { dueAgainSchemas } from './due-again-schema.js';
import { recordFollowerSchemas } from './record-follower-schema.js';
import {
  MAXIMUM_LINKED_FILTERS,
  MAXIMUM_LINKED_VALUES,
} from './linked-view-filter.js';
import { boundConditionSchema, conditionSchema } from './condition.js';
import { ApprovalInOrderSchema } from './approval-steps-schema.js';
import { MAXIMUM_VIEW_TOTALS } from './list-conditions.js';
import { firstPageSchemas } from './first-page.js';
import { ownPageSchemas } from './own-page.js';
import { outsideFormSchemas } from './outside-form-schema.js';
import { erasingSchemas } from './erasing-schema.js';
import { outsidePageSchemas } from './outside-page-schema.js';
import { outsideViewSchemas } from './outside-view-schema.js';
import { menuCountSchemas } from './menu-count.js';
import { ownMenuSchemas } from './own-menu.js';
import { CompanyLookSchema } from './company-look.js';
import { StandingWishesSchema } from './standing-wish.js';
import { stepDeadlineSchemas } from './step-deadline-schema.js';
import { placePlanSchemas } from './place-plan-schema.js';
import { documentTaxSchemas } from './document-tax-schema.js';
import { documentMatchSchemas } from './document-match-schema.js';
import { postingRuleSchemas } from './posting-rule-schema.js';
import { roleReadsSchema } from './role-reads-schema.js';
import { documentGenerationSchemas } from './document-generation-schema.js';
import { olderMayLack } from './older-may-lack.js';
import { ROLE_CHOICES } from './role-choices.js';
import { MOST_USED_DAYS } from './enough.js';
import { TIMES_A_YEAR } from './expected-need.js';
import { LEGAL_ENTITY_SCOPE_CONTRACT_V1 } from './legal-entity-scope-kernel.js';

const nodeVersion = z.enum(SUPPORTED_LANGUAGE_VERSIONS);
const legacyNodeVersion = z.enum(['v0-experimental', 'v1', 'v2']);
// Node-level version for the family v3 introduced. v4 reads every v3 node, so
// the node schema admits both; `CANON_VERSION_MIXED` in normalize.ts is what
// keeps a package's nodes on the package's own version, exactly as it already
// does for the `nodeVersion` enum above.
const v3PlusNodeVersion = z.enum(['v3', 'v4', 'v5', 'v6']);
const v3NodeVersion = z.literal('v3');
// The v4 family's own node spelling. v5 reads every v4 node -- it changes no
// node shape, only what normalization DERIVES -- so the family schema admits
// both and `CANON_VERSION_MIXED` keeps a package on its own version, exactly
// as `v3PlusNodeVersion` already does one line above.
const v4PlusNodeVersion = z.enum(['v4', 'v5', 'v6']);
const v4NodeVersion = z.literal('v4');
const v5NodeVersion = z.literal('v5');
const v6NodeVersion = z.literal('v6');
const boundedOrderKey = z.int().min(0).max(1_000_000);
const boundedCount = z.int().min(1).max(1_000_000);
const positiveVersion = z.int().min(1).max(1_000_000);
const currencyCodes = Object.keys(CURRENCY_MINOR_UNITS_V0) as [
  keyof typeof CURRENCY_MINOR_UNITS_V0,
  ...(keyof typeof CURRENCY_MINOR_UNITS_V0)[],
];
const CurrencyCodeSchema = z.enum(currencyCodes);

export const CanonicalIdSchema = z
  .string()
  .min(5)
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/,
  )
  .brand<'CanonicalId'>();

export const NamespaceSchema = z
  .string()
  .min(3)
  .max(100)
  .regex(/^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+$/)
  .brand<'CanonicalNamespace'>();

export const LabelSchema = z.string().min(1).max(240);
export const SemanticVersionSchema = z
  .string()
  .regex(/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/);
export const CanonicalIntegerStringSchema = z
  .string()
  .regex(/^(?:0|-[1-9]\d*|[1-9]\d*)$/);
export const CanonicalDecimalStringSchema = z
  .string()
  .regex(/^(?:0|-[1-9]\d*|[1-9]\d*)(?:\.\d*[1-9])?$/);
export const CanonicalSignedDecimalStringSchema = z
  .string()
  .regex(/^(?:0|-?(?:[1-9]\d*(?:\.\d*[1-9])?|0\.\d*[1-9]))$/);

const IsoDateValueSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(isValidIsoDate);
const IsoTimeValueSchema = z
  .string()
  .regex(/^\d{2}:\d{2}:\d{2}(?:\.\d{3})?$/)
  .refine(isValidIsoTime);
const IsoDateTimeValueSchema = z
  .string()
  .regex(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?(?:Z|[+-]\d{2}:\d{2})$/,
  )
  .refine(isValidIsoDateTime);

export const CanonicalReferenceSchema = z.strictObject({
  kind: z.enum([
    'moduleReference',
    'entityReference',
    'fieldReference',
    'stateMachineReference',
    'stateReference',
    'transitionReference',
    'surfaceReference',
    'queryReference',
    'operationReference',
    'permissionReference',
    'storageMappingReference',
    'capabilityReference',
    'opaqueSurfaceContentReference',
    'unitReference',
  ]),
  schemaVersion: nodeVersion,
  targetId: CanonicalIdSchema,
});

type PredicateExpressionShape<
  SchemaVersion extends CanonicalLanguageVersion,
  Operator extends string,
  Value,
> =
  | {
      kind: 'booleanPredicate';
      schemaVersion: SchemaVersion;
      value: boolean;
    }
  | {
      field: z.infer<typeof CanonicalReferenceSchema>;
      kind: 'fieldComparisonPredicate';
      operator: Operator;
      schemaVersion: SchemaVersion;
      value: Value;
    }
  | {
      kind: 'allPredicate' | 'anyPredicate';
      schemaVersion: SchemaVersion;
      terms: PredicateExpressionShape<SchemaVersion, Operator, Value>[];
    }
  | {
      kind: 'notPredicate';
      schemaVersion: SchemaVersion;
      term: PredicateExpressionShape<SchemaVersion, Operator, Value>;
    };

type LegacyPredicateOperator =
  'equals' | 'notEquals' | 'lessThan' | 'greaterThan';
type V3PredicateOperator =
  LegacyPredicateOperator | 'greaterThanOrEqual' | 'lessThanOrEqual';

export type PredicateExpression = PredicateExpressionShape<
  CanonicalLanguageVersion,
  LegacyPredicateOperator,
  CanonicalScalar
>;
export type PredicateExpressionV3 = PredicateExpressionShape<
  'v3' | 'v4' | 'v5' | 'v6',
  V3PredicateOperator,
  CanonicalScalar | QueryParameterReference
>;

export type VersionedPredicateExpression =
  PredicateExpression | PredicateExpressionV3;

export interface QueryParameterReference {
  readonly kind: 'queryParameterReference';
  readonly parameterId: z.infer<typeof CanonicalIdSchema>;
  readonly schemaVersion: 'v3' | 'v4' | 'v5' | 'v6';
}

export type CanonicalScalar =
  | {
      kind: 'textValue';
      schemaVersion: CanonicalLanguageVersion;
      value: string;
    }
  | {
      kind: 'booleanValue';
      schemaVersion: CanonicalLanguageVersion;
      value: boolean;
    }
  | {
      kind: 'integerValue' | 'exactDecimalValue';
      schemaVersion: CanonicalLanguageVersion;
      value: string;
    }
  | {
      currencyCode: string;
      kind: 'moneyValue';
      minorUnit: number;
      schemaVersion: CanonicalLanguageVersion;
      value: string;
    }
  | {
      kind: 'dateValue' | 'timeValue' | 'dateTimeValue';
      schemaVersion: CanonicalLanguageVersion;
      value: string;
    }
  | {
      baseUnit: z.infer<typeof CanonicalReferenceSchema>;
      kind: 'quantityValue';
      schemaVersion: CanonicalLanguageVersion;
      value: string;
    };

const legacyCanonicalScalarSchema: z.ZodType<CanonicalScalar> =
  z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('textValue'),
      schemaVersion: legacyNodeVersion,
      value: z.string().max(4_000),
    }),
    z.strictObject({
      kind: z.literal('booleanValue'),
      schemaVersion: legacyNodeVersion,
      value: z.boolean(),
    }),
    z.strictObject({
      kind: z.literal('integerValue'),
      schemaVersion: legacyNodeVersion,
      value: CanonicalIntegerStringSchema,
    }),
    z.strictObject({
      kind: z.literal('exactDecimalValue'),
      schemaVersion: legacyNodeVersion,
      value: CanonicalDecimalStringSchema,
    }),
    z
      .strictObject({
        currencyCode: CurrencyCodeSchema,
        kind: z.literal('moneyValue'),
        minorUnit: z.int().min(0).max(6),
        schemaVersion: legacyNodeVersion,
        value: CanonicalDecimalStringSchema,
      })
      .refine(
        (value) =>
          CURRENCY_MINOR_UNITS_V0[value.currencyCode] === value.minorUnit,
      ),
    z.strictObject({
      kind: z.literal('dateValue'),
      schemaVersion: legacyNodeVersion,
      value: IsoDateValueSchema,
    }),
    z.strictObject({
      kind: z.literal('timeValue'),
      schemaVersion: legacyNodeVersion,
      value: IsoTimeValueSchema,
    }),
    z.strictObject({
      kind: z.literal('dateTimeValue'),
      schemaVersion: legacyNodeVersion,
      value: IsoDateTimeValueSchema,
    }),
    z.strictObject({
      baseUnit: CanonicalReferenceSchema,
      kind: z.literal('quantityValue'),
      schemaVersion: legacyNodeVersion,
      value: CanonicalDecimalStringSchema,
    }),
  ]);

const v3CanonicalScalarSchema: z.ZodType<CanonicalScalar> =
  z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('textValue'),
      schemaVersion: v3PlusNodeVersion,
      value: z.string().max(4_000),
    }),
    z.strictObject({
      kind: z.literal('booleanValue'),
      schemaVersion: v3PlusNodeVersion,
      value: z.boolean(),
    }),
    z.strictObject({
      kind: z.literal('integerValue'),
      schemaVersion: v3PlusNodeVersion,
      value: CanonicalIntegerStringSchema,
    }),
    z.strictObject({
      kind: z.literal('exactDecimalValue'),
      schemaVersion: v3PlusNodeVersion,
      value: CanonicalSignedDecimalStringSchema,
    }),
    z
      .strictObject({
        currencyCode: CurrencyCodeSchema,
        kind: z.literal('moneyValue'),
        minorUnit: z.int().min(0).max(6),
        schemaVersion: v3PlusNodeVersion,
        value: CanonicalSignedDecimalStringSchema,
      })
      .refine(
        (value) =>
          CURRENCY_MINOR_UNITS_V0[value.currencyCode] === value.minorUnit,
      ),
    z.strictObject({
      kind: z.literal('dateValue'),
      schemaVersion: v3PlusNodeVersion,
      value: IsoDateValueSchema,
    }),
    z.strictObject({
      kind: z.literal('timeValue'),
      schemaVersion: v3PlusNodeVersion,
      value: IsoTimeValueSchema,
    }),
    z.strictObject({
      kind: z.literal('dateTimeValue'),
      schemaVersion: v3PlusNodeVersion,
      value: IsoDateTimeValueSchema,
    }),
    z.strictObject({
      baseUnit: CanonicalReferenceSchema,
      kind: z.literal('quantityValue'),
      schemaVersion: v3PlusNodeVersion,
      value: CanonicalSignedDecimalStringSchema,
    }),
  ]);

export const CanonicalScalarSchema = legacyCanonicalScalarSchema;
export const VersionedCanonicalScalarSchema: z.ZodType<CanonicalScalar> =
  z.union([legacyCanonicalScalarSchema, v3CanonicalScalarSchema]);

const QueryParameterReferenceSchema: z.ZodType<QueryParameterReference> =
  z.strictObject({
    kind: z.literal('queryParameterReference'),
    parameterId: CanonicalIdSchema,
    schemaVersion: v3PlusNodeVersion,
  });

function makePredicateExpressionSchema(
  versionSchema: z.ZodType,
  operatorSchema: z.ZodType,
  valueSchema: z.ZodType,
): z.ZodType<unknown> {
  const expression: z.ZodType<unknown> = z.lazy(() =>
    z.union([
      z.strictObject({
        kind: z.literal('booleanPredicate'),
        schemaVersion: versionSchema,
        value: z.boolean(),
      }),
      z.strictObject({
        field: CanonicalReferenceSchema,
        kind: z.literal('fieldComparisonPredicate'),
        operator: operatorSchema,
        schemaVersion: versionSchema,
        value: valueSchema,
      }),
      z.strictObject({
        kind: z.literal('allPredicate'),
        schemaVersion: versionSchema,
        terms: z.array(expression),
      }),
      z.strictObject({
        kind: z.literal('anyPredicate'),
        schemaVersion: versionSchema,
        terms: z.array(expression),
      }),
      z.strictObject({
        kind: z.literal('notPredicate'),
        schemaVersion: versionSchema,
        term: expression,
      }),
    ]),
  );
  return expression;
}

const legacyPredicateOperators = z.enum([
  'equals',
  'notEquals',
  'lessThan',
  'greaterThan',
]);
const v3PredicateOperators = z.enum([
  'equals',
  'notEquals',
  'lessThan',
  'greaterThan',
  'greaterThanOrEqual',
  'lessThanOrEqual',
]);

const legacyPredicateExpressionSchema = makePredicateExpressionSchema(
  legacyNodeVersion,
  legacyPredicateOperators,
  legacyCanonicalScalarSchema,
) as z.ZodType<PredicateExpression>;
const v3PredicateExpressionSchema = makePredicateExpressionSchema(
  v3PlusNodeVersion,
  v3PredicateOperators,
  z.union([v3CanonicalScalarSchema, QueryParameterReferenceSchema]),
) as z.ZodType<PredicateExpressionV3>;
const v3CompatibilityPredicateExpressionSchema = makePredicateExpressionSchema(
  v3PlusNodeVersion,
  legacyPredicateOperators,
  v3CanonicalScalarSchema,
) as z.ZodType<PredicateExpression>;

export const PredicateExpressionSchema: z.ZodType<PredicateExpression> =
  z.union([
    legacyPredicateExpressionSchema,
    v3CompatibilityPredicateExpressionSchema,
  ]);
export const VersionedPredicateExpressionSchema: z.ZodType<VersionedPredicateExpression> =
  z.union([legacyPredicateExpressionSchema, v3PredicateExpressionSchema]);

const textFieldType = z.strictObject({
  kind: z.literal('textFieldType'),
  maximumLength: z.int().min(1).max(4_000),
  schemaVersion: nodeVersion,
});
const booleanFieldType = z.strictObject({
  kind: z.literal('booleanFieldType'),
  schemaVersion: nodeVersion,
});
const integerFieldType = z.strictObject({
  kind: z.literal('integerFieldType'),
  representation: z.literal('canonicalString'),
  schemaVersion: nodeVersion,
});
const exactDecimalFieldType = z
  .strictObject({
    kind: z.literal('exactDecimalFieldType'),
    precision: z.int().min(1).max(38),
    representation: z.literal('canonicalString'),
    scale: z.int().min(0).max(18),
    schemaVersion: nodeVersion,
  })
  .refine((value) => value.scale <= value.precision);
const moneyFieldType = z
  .strictObject({
    currencyCode: CurrencyCodeSchema,
    kind: z.literal('moneyFieldType'),
    minorUnit: z.int().min(0).max(6),
    precision: z.int().min(1).max(38),
    representation: z.literal('canonicalString'),
    scale: z.int().min(0).max(18),
    schemaVersion: nodeVersion,
  })
  .refine(
    (value) =>
      value.scale <= value.precision &&
      value.minorUnit <= value.scale &&
      CURRENCY_MINOR_UNITS_V0[value.currencyCode] === value.minorUnit,
  );
const dateFieldType = z.strictObject({
  calendar: z.literal('iso8601'),
  kind: z.literal('dateFieldType'),
  schemaVersion: nodeVersion,
  timezoneSemantics: z.literal('calendarDate'),
});
const timeFieldType = z.strictObject({
  kind: z.literal('timeFieldType'),
  precision: z.enum(['second', 'millisecond']),
  schemaVersion: nodeVersion,
  timezoneSemantics: z.literal('localWallTime'),
});
const dateTimeFieldType = z.strictObject({
  kind: z.literal('dateTimeFieldType'),
  precision: z.enum(['second', 'millisecond']),
  schemaVersion: nodeVersion,
  timezoneSemantics: z.enum(['utcInstant', 'offsetDateTime']),
});
const quantityFieldType = z
  .strictObject({
    baseUnit: CanonicalReferenceSchema,
    kind: z.literal('quantityFieldType'),
    precision: z.int().min(1).max(38),
    representation: z.literal('canonicalString'),
    scale: z.int().min(0).max(18),
    schemaVersion: nodeVersion,
  })
  .refine((value) => value.scale <= value.precision);
const enumOption = z.strictObject({
  kind: z.literal('enumOption'),
  label: LabelSchema,
  optionId: CanonicalIdSchema,
  orderKey: boundedOrderKey,
  schemaVersion: nodeVersion,
});
const enumFieldType = z.strictObject({
  kind: z.literal('enumFieldType'),
  options: z.array(enumOption),
  schemaVersion: nodeVersion,
});

const ScalarFieldTypeSchema = z.discriminatedUnion('kind', [
  textFieldType,
  booleanFieldType,
  integerFieldType,
  exactDecimalFieldType,
  moneyFieldType,
  dateFieldType,
  timeFieldType,
  dateTimeFieldType,
  quantityFieldType,
  enumFieldType,
]);
export const FieldTypeSchema = z.discriminatedUnion('kind', [
  ...ScalarFieldTypeSchema.options,
  z.strictObject({
    kind: z.literal('addressFieldType'),
    schemaVersion: z.literal('v6'),
  }),
]);
// Legacy package parsers remain closed. The projection lowerer shares its
// internal field representation with v6, including the compound Address kind.
const legacyFieldType = FieldTypeSchema.refine(
  (t): boolean => t.kind !== 'addressFieldType',
  'Address requires v6.',
);
export type FieldType = z.infer<typeof FieldTypeSchema>;

const normalizedPackageDefinition = z.strictObject({
  kind: z.literal('packageDefinition'),
  lifecycle: z.enum(['active', 'retired']),
  namespace: NamespaceSchema,
  packageId: CanonicalIdSchema,
  provenance: z.enum(['firstParty', 'tenantAuthored']),
  schemaVersion: nodeVersion,
  version: SemanticVersionSchema,
});
const authoredPackageDefinition = normalizedPackageDefinition.extend({
  lifecycle: z.enum(['active', 'retired']).optional(),
});

const compositionSeam = z.strictObject({
  kind: z.literal('compositionSeam'),
  schemaVersion: nodeVersion,
  status: z.literal('unsupported'),
});
/**
 * The closed icon vocabulary a navigation group (a module), a navigation
 * destination (a surface's workspace) and a launcher tile may name (LOOK-1;
 * the Ledger spec's icon set). The renderer draws each as inline SVG; a name
 * outside the set is refused, and an absent icon falls back to one chosen by
 * what the destination is. Optional key; absence preserves historical bytes.
 */
export const NAVIGATION_ICON_NAMES = [
  'home',
  'inbox',
  'truck',
  'invoice',
  'cart',
  'receipt',
  'tag',
  'box',
  'boxes',
  'transfer',
  'users',
  'building',
  'location',
  'settings',
  'chart',
  'clipboard',
  'lock',
  'calculator',
  'wrench',
  'alert',
] as const;
export type NavigationIcon = (typeof NAVIGATION_ICON_NAMES)[number];
// A refined name rather than an enum axis: the set is presentation the
// renderer draws in full, not a language behaviour with obligations to honour.
export const NavigationIconSchema = z
  .string()
  .refine(
    (name): name is NavigationIcon =>
      (NAVIGATION_ICON_NAMES as readonly string[]).includes(name),
    { message: 'icon is not in the closed icon set' },
  );
const normalizedModuleDefinition = z.strictObject({
  composition: compositionSeam,
  /** The navigation group's icon (LOOK-1). Optional key. */
  icon: NavigationIconSchema.optional(),
  kind: z.literal('moduleDefinition'),
  label: LabelSchema,
  lifecycle: z.enum(['active', 'retired']),
  moduleId: CanonicalIdSchema,
  orderKey: boundedOrderKey,
  ownerPackageId: CanonicalIdSchema,
  schemaVersion: nodeVersion,
});
const authoredModuleDefinition = normalizedModuleDefinition.extend({
  lifecycle: z.enum(['active', 'retired']).optional(),
});

const normalizedEntityDefinition = z.strictObject({
  entityId: CanonicalIdSchema,
  kind: z.literal('entityDefinition'),
  label: LabelSchema,
  lifecycle: z.enum(['active', 'retired']),
  module: CanonicalReferenceSchema,
  orderKey: boundedOrderKey,
  schemaVersion: nodeVersion,
  storage: CanonicalReferenceSchema,
});
const authoredEntityDefinition = normalizedEntityDefinition.extend({
  lifecycle: z.enum(['active', 'retired']).optional(),
});

const scopedBusinessKey = z
  .union([
    z.enum(['none', 'tenantEnvironmentCaseInsensitiveUnique']),
    z.strictObject({ scope: UniqueScopeSchema }),
  ])
  .optional();
const normalizedFieldDefinition = z.strictObject({
  businessKey: scopedBusinessKey.refine(
    (key): boolean => typeof key !== 'object',
    'Scoped uniqueness requires v6.',
  ),
  classification: z.enum(['public', 'internal', 'confidential', 'restricted']),
  collation: z.enum(['binary', 'unicodeCaseInsensitive']).optional(),
  defaultSemantics: z
    .enum(['none', 'nullable', 'declaredDefault', 'coalesceAtRead'])
    .optional(),
  defaultValue: CanonicalScalarSchema.optional(),
  entity: CanonicalReferenceSchema,
  fieldId: CanonicalIdSchema,
  fieldType: legacyFieldType,
  kind: z.literal('fieldDefinition'),
  label: LabelSchema,
  lifecycle: z.enum(['active', 'retired']),
  orderKey: boundedOrderKey,
  presence: z.enum(['optional', 'required']),
  reportable: z.boolean(),
  schemaVersion: nodeVersion,
  searchable: z.boolean(),
  storageEvolution: z
    .strictObject({
      kind: z.literal('backfillEvolution'),
      residualReadSemantics: z.enum([
        'declaredDefault',
        'coalesceAtRead',
        'requiresCompleteness',
      ]),
      schemaVersion: nodeVersion,
    })
    .optional(),
});
const authoredFieldDefinition = normalizedFieldDefinition.extend({
  lifecycle: z.enum(['active', 'retired']).optional(),
  presence: z.enum(['optional', 'required']).optional(),
  reportable: z.boolean().optional(),
  searchable: z.boolean().optional(),
});
const normalizedV3FieldDefinition = normalizedFieldDefinition.extend({
  defaultValue: v3CanonicalScalarSchema.optional(),
});
const authoredV3FieldDefinition = normalizedV3FieldDefinition.extend({
  lifecycle: z.enum(['active', 'retired']).optional(),
  presence: z.enum(['optional', 'required']).optional(),
  reportable: z.boolean().optional(),
  searchable: z.boolean().optional(),
});

const normalizedRelationDefinition = z.strictObject({
  archiveBehavior: z.enum(['restrict', 'retainReference']),
  // ADR-0041 section 1: cardinality is restricted to the value the storage
  // lowerer implements. `oneToOne` and `oneToMany` have no executing semantics,
  // so they are refused at authoring rather than accepted and discarded.
  cardinality: z.literal('manyToOne'),
  foreignKeyActions: z
    .strictObject({
      onDelete: z.literal('restrict'),
      onUpdate: z.literal('restrict'),
      schemaVersion: nodeVersion,
    })
    .optional(),
  joinEligibility: z.enum(['none', 'query']),
  kind: z.literal('relationDefinition'),
  lifecycle: z.enum(['active', 'retired']),
  orderKey: boundedOrderKey,
  ownership: z.enum(['reference', 'parentScopedChild']),
  relationId: CanonicalIdSchema,
  required: z.boolean(),
  schemaVersion: nodeVersion,
  sourceEntity: CanonicalReferenceSchema,
  targetEntity: CanonicalReferenceSchema,
});
const authoredRelationDefinition = normalizedRelationDefinition.extend({
  joinEligibility: z.enum(['none', 'query']).optional(),
  lifecycle: z.enum(['active', 'retired']).optional(),
  required: z.boolean().optional(),
});

const stateDefinition = z.strictObject({
  // BOOKED-STAGES-1: the owner says a record is not edited in this state.
  // Absent stays absent, so every existing state keeps its bytes.
  editing: z.literal('locked').optional(),
  kind: z.literal('stateDefinition'),
  label: LabelSchema,
  orderKey: boundedOrderKey,
  schemaVersion: nodeVersion,
  stateId: CanonicalIdSchema,
  terminal: z.boolean(),
});
const authoredStateDefinition = stateDefinition.extend({
  terminal: z.boolean().optional(),
});
/** MOVE-KIND-1: the declared meanings a lifecycle move can carry. */
export const TRANSITION_MEANINGS = ['cancels'] as const;
export type TransitionMeaning = (typeof TRANSITION_MEANINGS)[number];
// OWNER-APPROVER-1: the approver the owner names for an approval: one of the
// staff roles the definition declares (a role the owner made; one person is
// named by a role assigned to that person alone, since a release never carries
// a principal identity). It narrows the decider permission (a holder of the
// permission outside the named role cannot decide); it never grants it.
// Absent, every holder decides, as before.
export const ApprovalApproverSchema = z.strictObject({
  kind: z.literal('role'),
  roleKey: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/u),
});
export type ApprovalApprover = z.infer<typeof ApprovalApproverSchema>;
/**
 * APPROVE-BY-AMOUNT-1: who must approve from which amount, in this order. A
 * step is asked when the record's amount is above `above` (exactly that amount
 * is not). The approver is a staff role of the design, or the owner's seat.
 */
export const APPROVAL_LIMIT = /^(?:0|[1-9]\d{0,14})\.\d{2}$/u;
export const MAX_APPROVAL_STEPS = 3;
export const ApprovalStepSchema = z.strictObject({
  above: z.string().regex(APPROVAL_LIMIT),
  approver: z.discriminatedUnion('kind', [
    ApprovalApproverSchema,
    z.strictObject({ kind: z.literal('owner') }),
  ]),
});
/**
 * What the record adds up to: one of its own amounts or totals (`fieldId`), or,
 * without one, the total its order page shows. `currencyCode` is the currency
 * the limits are in, stated where a record names its own.
 */
export const ApprovalAmountSchema = z.strictObject({
  currencyCode: CurrencyCodeSchema.optional(),
  fieldId: CanonicalIdSchema.optional(),
});
/**
 * BILL-CONTROL-1: asked, whatever the amount, while a line of the record is over
 * a limit: who lets it through. A step of its own, before those by amount.
 */
export const ApprovalLinesSchema = z.strictObject({
  approver: ApprovalStepSchema.shape.approver,
  checks: z.array(LineLimitSchema).min(1).max(MAX_LINE_LIMITS),
  relationId: CanonicalIdSchema,
});
// X30-APPROVAL-BLOCK: an optional approval block on a move. Absent stays
// absent, so every existing transition keeps its bytes.
const moveApprovalDefinition = z.strictObject({
  amount: ApprovalAmountSchema.optional(),
  approver: ApprovalApproverSchema.optional(),
  argumentFields: z.array(CanonicalReferenceSchema).min(1).max(32).optional(),
  decider: CanonicalReferenceSchema,
  // APPROVAL-STEPS-1: steps by any condition, in the place of all of these.
  inOrder: ApprovalInOrderSchema.optional(),
  kind: z.literal('moveApproval'),
  lines: ApprovalLinesSchema.optional(),
  requesterMayDecide: z.boolean().optional(),
  schemaVersion: nodeVersion,
  steps: z.array(ApprovalStepSchema).min(1).max(MAX_APPROVAL_STEPS).optional(),
});
const transitionDefinition = z.strictObject({
  argumentFields: z.array(CanonicalReferenceSchema).min(1).max(32).optional(),
  approval: moveApprovalDefinition.optional(),
  // BOOKING-EDGES-1: what is looked at before the move, and whether it is
  // then refused or warned. Absent stays absent: every move keeps its bytes.
  conditions: z
    .array(MoveConditionDefinition)
    .min(1)
    .max(MAX_MOVE_CONDITIONS)
    .optional(),
  fromState: CanonicalReferenceSchema,
  kind: z.literal('transitionDefinition'),
  label: LabelSchema,
  // LINKED-STEP S1, STEPS-1: the confirmed move also does a short list of
  // steps on linked records. Absent stays absent, so every existing transition keeps its bytes.
  linkedSteps: z
    .array(LinkedStepDefinition.extend({ schemaVersion: nodeVersion }))
    .min(1)
    .max(LINKED_STEP_LIMIT)
    .optional(),
  // MOVE-KIND-1: what the move means, declared by the owner, never read from
  // its label. `cancels`: the record's work will not go ahead. Absent stays
  // absent, so every existing transition keeps its bytes; more kinds join
  // the enum later.
  meaning: z.enum(TRANSITION_MEANINGS).optional(),
  orderKey: boundedOrderKey,
  permission: CanonicalReferenceSchema,
  schemaVersion: nodeVersion,
  toState: CanonicalReferenceSchema,
  transitionId: CanonicalIdSchema,
});
const derivedStateField = z.strictObject({
  fieldId: CanonicalIdSchema,
  kind: z.literal('derivedStateField'),
  schemaVersion: nodeVersion,
  valueKind: z.literal('stateId'),
});
const normalizedStateMachineDefinition = z.strictObject({
  entity: CanonicalReferenceSchema,
  initialState: CanonicalReferenceSchema,
  kind: z.literal('stateMachineDefinition'),
  lifecycle: z.enum(['active', 'retired']),
  machineId: CanonicalIdSchema,
  schemaVersion: nodeVersion,
  stateField: derivedStateField,
  states: z.array(stateDefinition).min(1),
  transitions: z.array(transitionDefinition),
});
const authoredStateMachineDefinition = normalizedStateMachineDefinition.extend({
  lifecycle: z.enum(['active', 'retired']).optional(),
  stateField: derivedStateField.optional(),
  states: z.array(authoredStateDefinition),
});

const surfaceSlot = z.strictObject({
  content: CanonicalReferenceSchema,
  // Optional, and deliberately NOT defaulted during normalization: an absent
  // tier stays absent, so every existing normalized definition keeps its bytes
  // and every recorded release root holds. See DEFAULT_DISCLOSURE_TIER.
  disclosureTier: z.enum(DISCLOSURE_TIERS).optional(),
  kind: z.literal('surfaceSlot'),
  orderKey: boundedOrderKey,
  schemaVersion: nodeVersion,
  slot: z.string().min(1).max(80),
  slotId: CanonicalIdSchema,
});
const normalizedSurfaceDefinition = z.strictObject({
  archetype: z.enum(SURFACE_ARCHETYPES),
  dataSource: CanonicalReferenceSchema,
  kind: z.literal('surfaceDefinition'),
  label: LabelSchema,
  lifecycle: z.enum(['active', 'retired']),
  module: CanonicalReferenceSchema,
  renderer: z
    .strictObject({
      kind: z.literal('rendererForm'),
      rendererId: CanonicalIdSchema,
      schemaVersion: nodeVersion,
    })
    .optional(),
  schemaVersion: nodeVersion,
  slots: z.array(surfaceSlot),
  statusRoles: z.array(z.enum(STATUS_ROLES)),
  surfaceId: CanonicalIdSchema,
  surfaceRole: z.enum(['list', 'record', 'form']).optional(),
});
const authoredSurfaceDefinition = normalizedSurfaceDefinition.extend({
  lifecycle: z.enum(['active', 'retired']).optional(),
});

/** v6 composition: data and actions are authored, grammar remains platform-owned. */
const compositionReference = <T extends string>(kind: T) =>
  z.strictObject({
    kind: z.literal(kind),
    schemaVersion: v6NodeVersion,
    targetId: CanonicalIdSchema,
  });
const compositionValue = z.discriminatedUnion('source', [
  z.strictObject({
    source: z.literal('literal'),
    value: z.union([z.string(), z.number(), z.boolean(), z.null()]),
  }),
  z.strictObject({ source: z.literal('record'), field: z.string().min(1) }),
  z.strictObject({
    source: z.literal('selected'),
    field: z.string().min(1),
    datasetId: CanonicalIdSchema.optional(),
  }),
  z.strictObject({ source: z.literal('input'), inputId: CanonicalIdSchema }),
  z.strictObject({
    source: z.literal('step'),
    stepId: CanonicalIdSchema,
    field: z.string().min(1),
  }),
  z.strictObject({
    source: z.literal('generated'),
    value: z.enum(['uuid', 'instant', 'scope']),
  }),
  /**
   * BOOKING-SLOT-UI T3: a field of the record's live booking in one booking
   * slot, read from the owner's bookings read (live answer). `state` is null
   * when no booking is live and 'group' when the live booking belongs to an
   * exact set or kit. An unreadable bookings read makes every such value
   * unavailable, never null. Optional v6 source; absence keeps historical bytes.
   */
  z.strictObject({
    source: z.literal('booking'),
    slotId: CanonicalIdSchema,
    field: z.enum([
      'bookingId',
      'revision',
      'state',
      'resource',
      'start',
      'end',
      'holdUntil',
      // HIRE-CORRECT-1: what is recorded of its last use and can be corrected:
      // 'out', 'returned', or null; and what a correction of it names.
      'recorded',
      'recordedBookingId',
      'recordedRevision',
      'evidenceId',
      'evidenceRevision',
      // PAUSE-RENT-1: the pauses of the booking that is out or came back last.
      // The first five are about when it did not work, not about a stop.
      // `pauseState` is 'none', 'open' or 'returned'; null before a hand-over.
      'pauseState',
      'pausedBookingId',
      'pausedRevision',
      'lastPauseId',
      'lastPauseRevision',
      // 'none', 'planned', 'stopped' or 'returned'; null before a hand-over.
      'stopState',
      // RENT-STOPS-1: 'out', 'collected' or 'returned'; null before a
      // hand-over. Then what a correction names: the stop and the collection
      // that stand, also after the return, and the last of the two.
      'collectedState',
      'stopId',
      'stopRevision',
      'collectedId',
      'collectedRevision',
      'momentId',
      'momentRevision',
      // 'stands', or 'missing' once it is back without one; null while it is
      // out without one.
      'stopEntry',
      'collectedEntry',
    ]),
  }),
  /**
   * TIME-CLOCK T7: the viewer's own clock on this record, resolved on the
   * server for the viewer (never from a client). An unreadable clock makes
   * every such value unavailable, never null. Optional v6 source; absence
   * keeps historical bytes.
   */
  z.strictObject({
    source: z.literal('timeClock'),
    field: z.enum(TIME_CLOCK_VALUE_FIELDS),
  }),
  /**
   * WORK-LOG (amendment 14): the generic viewer value, the signed-in person's
   * own display name resolved on the server. Unavailable, never null. Optional
   * v6 source; absence keeps historical bytes.
   */
  z.strictObject({
    source: z.literal('viewer'),
    field: z.enum(VIEWER_VALUE_FIELDS),
  }),
]);
const compositionColumn = z.strictObject({
  columnId: CanonicalIdSchema,
  label: LabelSchema,
  orderKey: boundedOrderKey,
  field: z.string().min(1),
  /**
   * `money`: an exact decimal shown with grouped digits and at least two
   * decimals, never rounded. Optional v6 key; absence keeps historical bytes.
   */
  format: z.literal('money').optional(),
  presentation: z
    .strictObject({
      role: z.enum(['primary', 'secondary', 'quantity', 'detail']),
      priority: boundedOrderKey,
    })
    .optional(),
  reference: z
    .strictObject({
      query: compositionReference('queryReference'),
      labelField: compositionReference('fieldReference'),
    })
    .optional(),
});
const compositionCondition = z.strictObject({
  value: compositionValue,
  operator: z.enum(['equals', 'notEquals', 'positive']),
  compare: z.union([z.string(), z.number(), z.boolean(), z.null()]),
});
const compositionTaskColumn = z.strictObject({
  datasetId: CanonicalIdSchema,
  columnId: CanonicalIdSchema,
});
/**
 * How a Task presents one of its text inputs, reusing the draft editor's
 * vocabulary. `choice` offers a fixed set (optionally defaulting to a stored
 * record value that is itself offered); `derived` is read on the server from
 * the selected row's declared column and never from the submission; both are
 * presentation policy over the input, never a domain rule.
 */
// A choice may offer an enumeration's option ids, which are canonical ids of up
// to 180 characters; a shorter bound refused them under a longer namespace.
const compositionInputPresentation = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('multiline') }),
  z.strictObject({
    kind: z.literal('choice'),
    options: z
      .array(
        z.strictObject({
          value: z.string().min(1).max(180),
          label: LabelSchema,
        }),
      )
      .min(1)
      .max(20),
    defaultValue: z.string().min(1).max(180).optional(),
    defaultFrom: z
      .strictObject({ source: z.literal('record'), field: z.string().min(1) })
      .optional(),
  }),
  z.strictObject({ kind: z.literal('derived'), column: compositionTaskColumn }),
  // LOT-SERIAL-2: one row's lot or serial numbers (stock-numbers.ts). They add
  // up to the row's `quantity` input; typed without a `location`, chosen from
  // what is on hand there with one.
  z.strictObject({
    kind: z.literal('stockNumbers'),
    quantity: CanonicalIdSchema,
    item: compositionValue,
    location: compositionValue.optional(),
  }),
]);
/**
 * Which records a picker may offer: those an active record of another entity
 * points at through a declared relation, matching exact values -- for example
 * parties with an active customer role. Applied by the list query before
 * paging, and to every selection route.
 */
const pickerEligibility = z.strictObject({
  queryId: CanonicalIdSchema,
  relationId: CanonicalIdSchema,
  filters: z
    .array(
      z.strictObject({
        fieldId: CanonicalIdSchema,
        value: z.string().min(1).max(200),
      }),
    )
    .min(1)
    .max(4),
});
const compositionInput = z.strictObject({
  inputId: CanonicalIdSchema,
  label: LabelSchema,
  orderKey: boundedOrderKey,
  /**
   * `interval` (BOOKING-SLOT-UI T1): a start and end in the business calendar,
   * bound whole to one path as `{kind:'time', start, end, startOffsetSeconds?,
   * endOffsetSeconds?}`; a repeated local time asks which offset.
   */
  type: z.enum(['text', 'quantity', 'instant', 'reference', 'interval']),
  required: z.boolean(),
  query: compositionReference('queryReference').optional(),
  labelField: compositionReference('fieldReference').optional(),
  presentation: compositionInputPresentation.optional(),
  /** A reference input's eligibility, as a draft editor picker declares it. Optional v6 key. */
  eligibility: pickerEligibility.optional(),
  /**
   * A reference input over the record's own entity that never offers the
   * record itself -- the item a duplicate is merged into. Optional v6 key
   * (CATALOG-EXTRAS).
   */
  excludeRecord: z.literal(true).optional(),
  /**
   * A reference input's starting choice: the record's stored value of a field
   * its query selects, preselected only when that record is offered -- an
   * order's receiving location. Optional v6 key (ADR-0047 §7).
   */
  defaultFrom: z
    .discriminatedUnion('source', [
      z.strictObject({ source: z.literal('record'), field: z.string().min(1) }),
      z.strictObject({
        source: z.literal('selected'),
        field: z.string().min(1),
        query: compositionReference('queryReference').optional(),
        valueField: compositionReference('fieldReference').optional(),
      }),
    ])
    .optional(),
  /**
   * BOOKING-EDGES-1: an interval input's starting value: two date-and-time
   * fields of the record, read when the Task opens. The person may change it;
   * the review and the record's page then compare. Optional v6 key.
   */
  periodFrom: z
    .strictObject({ start: CanonicalIdSchema, end: CanonicalIdSchema })
    .optional(),
  /**
   * HIRE-CORRECT-1: an interval input that changes the dates of the live
   * booking of `slotId` and starts from them. `record` names the two dates of
   * the record that follow the booking, in the same transaction. Optional v6 key.
   */
  periodOf: z
    .strictObject({
      slotId: CanonicalIdSchema,
      record: z
        .strictObject({ start: CanonicalIdSchema, end: CanonicalIdSchema })
        .optional(),
    })
    .optional(),
  /**
   * Asked once for each row of the Task's declared `rows`, such as the
   * quantity received on each line of a truck: rows start empty, a row left
   * empty is skipped, and `fillFrom` lets one control fill every row from a
   * column of that row -- its open quantity. Optional v6 key (ADR-0047 §7).
   */
  perRow: z
    .strictObject({ fillFrom: compositionTaskColumn.optional() })
    .optional(),
});
const compositionStep = z.strictObject({
  stepId: CanonicalIdSchema,
  operation: compositionReference('operationReference'),
  bindings: z
    .array(
      z.strictObject({
        path: z.array(z.string().min(1)).min(1).max(3),
        value: compositionValue,
      }),
    )
    .min(1)
    .max(60),
  /**
   * Runs once for each row the Task includes, in the dataset's order, reading
   * that row as `selected` and its per-row inputs; one request key per run.
   * Optional v6 key (ADR-0047 §7).
   */
  each: z.literal(true).optional(),
});
const compositionTaskValue = z.discriminatedUnion('source', [
  z.strictObject({ source: z.literal('input'), inputId: CanonicalIdSchema }),
  compositionTaskColumn.extend({ source: z.literal('column') }),
]);
export const compositionStockImpact = z.strictObject({
  /** A document-wide posting may affect a child dataset without running per row. */
  datasetId: CanonicalIdSchema.optional(),
  query: compositionReference('queryReference'),
  fields: z.strictObject({
    item: CanonicalIdSchema,
    location: CanonicalIdSchema,
    onHand: CanonicalIdSchema,
    reserved: CanonicalIdSchema,
    available: CanonicalIdSchema,
  }),
  locationStatus: z.strictObject({
    query: compositionReference('queryReference'),
    field: CanonicalIdSchema,
    label: CanonicalIdSchema,
    usable: CanonicalIdSchema,
  }),
  item: compositionValue,
  location: compositionValue,
  quantity: compositionValue,
  onHand: z.enum(['increase', 'decrease', 'unchanged']),
  reserved: z.enum(['increase', 'decrease', 'unchanged']),
});
const compositionAction = z.strictObject({
  presentation: z
    .strictObject({
      placement: z.enum(['selection', 'row']),
      task: z
        .strictObject({
          summary: z.strictObject({
            identity: compositionTaskColumn,
            secondary: compositionTaskColumn.optional(),
            context: compositionTaskColumn.optional(),
            quantity: z
              .strictObject({
                value: compositionTaskColumn,
                unit: compositionTaskColumn,
                label: LabelSchema,
              })
              .optional(),
          }),
          confirmation: z.strictObject({
            title: LabelSchema,
            reviewLabel: LabelSchema,
            confirmLabel: LabelSchema,
            quantity: compositionTaskValue,
            unit: compositionTaskColumn,
            context: compositionTaskValue.optional(),
          }),
        })
        .optional(),
    })
    .optional(),
  actionId: CanonicalIdSchema,
  label: LabelSchema,
  description: LabelSchema,
  /** Server-computed advisory stock changes over declared current read models. Optional v6 key. */
  stockImpacts: z.array(compositionStockImpact).min(1).max(4).optional(),
  orderKey: boundedOrderKey,
  datasetId: CanonicalIdSchema.optional(),
  conditions: z.array(compositionCondition).max(12),
  inputs: z.array(compositionInput).max(12),
  // 12, widened from 5 (a Task the narrower bound admitted is still
  // admitted): a counter sale confirms, reserves, ships, invoices and takes
  // payment in one Task (SALES-EXTRAS; owner ruling 2026-10-05).
  steps: z.array(compositionStep).max(12),
  /**
   * The rows a multi-row Task works through: every loaded row of the dataset
   * whose conditions hold, each read as that row's `selected` values -- an
   * order's lines with something still to arrive, or a receipt's lines that
   * can still be reversed. `fillLabel` names the one control that fills every
   * row's per-row inputs from their declared columns. Optional v6 key.
   */
  rows: z
    .strictObject({
      datasetId: CanonicalIdSchema,
      conditions: z.array(compositionCondition).max(4),
      fillLabel: LabelSchema.optional(),
    })
    .optional(),
  navigate: z
    .strictObject({
      surface: compositionReference('surfaceReference'),
      query: compositionReference('queryReference'),
      record: compositionValue,
    })
    .optional(),
});
const compositionDataset = z.strictObject({
  presentation: z
    .strictObject({
      description: LabelSchema.optional(),
      selection: z.enum(['explicit', 'none']),
      selectedActions: z.literal('row').optional(),
      compact: z.literal('scrollTable').optional(),
      /**
       * Per-line progress (LOOK-1, owner ruling): the quantity column a row
       * is measured against and the column that says how much of it is done,
       * both quantity columns of this dataset -- an order line's ordered and
       * received. Rendered as a bar with "{done} of {total}". Optional v6 key
       * (ADR-0047 §7); absence preserves historical bytes.
       */
      progress: z
        .strictObject({
          total: CanonicalIdSchema,
          done: CanonicalIdSchema,
        })
        .optional(),
      /**
       * The record's right rail (LOOK-1 round 2, ruled): a dataset of linked
       * documents -- an order's receipts and bills -- shown beside the
       * record's sheet rather than under it. Never a dataset with line
       * progress. Optional v6 key; absence preserves historical bytes.
       */
      rail: z.literal(true).optional(),
    })
    .optional(),
  datasetId: CanonicalIdSchema,
  label: LabelSchema,
  orderKey: boundedOrderKey,
  query: compositionReference('queryReference'),
  sort: z
    .array(
      z.strictObject({
        fieldId: CanonicalIdSchema,
        direction: z.enum(['ascending', 'descending']),
      }),
    )
    .max(3)
    .optional(),
  parent: z
    .strictObject({
      relationId: CanonicalIdSchema,
      value: compositionValue,
      ownership: z.enum(['parentScopedChild', 'reference']),
    })
    .optional(),
  /**
   * The rows of the dataset's own entity that hold the record's id in one of
   * their text fields, where no declared relation reaches the record -- an
   * item's stock balances and movements hold the item as plain text. Applied
   * by the list query as an exact field filter before the count and the page,
   * and echoed back. A dataset declares this or `parent`, never both.
   * Optional v6 key (ADR-0047 §7).
   */
  fieldScope: z
    .strictObject({
      fieldId: CanonicalIdSchema,
      value: z.strictObject({
        source: z.literal('record'),
        field: z.literal('recordId'),
      }),
    })
    .optional(),
  columns: z.array(compositionColumn).min(1).max(30),
  /**
   * TOTALS-SHOWN-1: declared columns of the record that show its totals,
   * standing under these rows in this order. Optional v6 key (ADR-0047 §7).
   */
  totals: z.array(CanonicalIdSchema).min(1).max(8).optional(),
});
export const SurfaceCompositionSchema = z.strictObject({
  presentation: z
    .strictObject({
      header: z.strictObject({
        title: CanonicalIdSchema,
        subtitle: z.array(CanonicalIdSchema).max(4),
        facts: z.array(CanonicalIdSchema).max(8),
        status: CanonicalIdSchema.optional(),
      }),
      context: z
        .strictObject({ label: LabelSchema, description: LabelSchema })
        .optional(),
      recordActions: z.literal('progressive'),
      technicalDetails: z.literal('progressive'),
      task: z
        .strictObject({
          mode: z.literal('nativeDialog'),
          fallback: z.literal('page'),
        })
        .optional(),
      /**
       * A printable document of this record: the header, the named datasets
       * in full and an optional note column, printed or saved as PDF by the
       * browser (owner ruling G). Optional v6 key (ADR-0047 §7).
       */
      print: z
        .strictObject({
          label: LabelSchema,
          datasets: z.array(CanonicalIdSchema).min(1).max(4),
          note: CanonicalIdSchema.optional(),
          /**
           * Declared columns printed as labelled totals, such as subtotal, tax
           * and total; an invoice adds what is paid, credited and owed.
           */
          totals: z.array(CanonicalIdSchema).min(1).max(8).optional(),
          /**
           * The declared column holding the document's currency, read beside
           * its grand total ("Total CAD", LOOK-1 round 3). Optional v6 key;
           * absence preserves bytes.
           */
          currency: CanonicalIdSchema.optional(),
        })
        .optional(),
      /**
       * Labelled blocks of declared columns read as one set of lines, such as
       * a ship-to address: one card in the record's details, one block when
       * printed. Optional v6 key (ADR-0047 §7).
       */
      blocks: z
        .array(
          z.strictObject({
            label: LabelSchema,
            columns: z.array(CanonicalIdSchema).min(1).max(8),
          }),
        )
        .max(3)
        .optional(),
      /**
       * An exception banner: shown while any loaded row of the dataset states
       * a positive value in the column, listing those rows by their primary
       * cell and that value -- an order's lines short of stock. A presence
       * test over governed cells, never a derived total. Optional v6 key.
       */
      alerts: z
        .array(
          z.strictObject({
            label: LabelSchema,
            description: LabelSchema,
            datasetId: CanonicalIdSchema,
            columnId: CanonicalIdSchema,
          }),
        )
        .min(1)
        .max(3)
        .optional(),
      /**
       * The record's progress through its lifecycle: ordered steps, each
       * complete, current, needing attention, stopped or upcoming by
       * conditions over the record's own values, with a dataset's rows as its
       * connected documents; and the first next entry offered now, an action
       * of this composition or an operation the record page offers. Optional
       * v6 key (ADR-0047 §7).
       */
      progression: z
        .strictObject({
          title: LabelSchema,
          steps: z
            .array(
              z.strictObject({
                label: LabelSchema,
                current: z.array(compositionCondition).max(4),
                complete: z.array(compositionCondition).max(4),
                attention: z
                  .array(compositionCondition)
                  .min(1)
                  .max(4)
                  .optional(),
                stopped: z.array(compositionCondition).min(1).max(4).optional(),
                documents: CanonicalIdSchema.optional(),
              }),
            )
            .min(2)
            // LINE-ROWS-1: one step per lifecycle state, up to twelve; more
            // than eight raises the surface floor (LONG_LIFECYCLE_READER).
            .max(MAXIMUM_LIFECYCLE_STATES),
          next: z
            .array(
              z.union([
                z.strictObject({ action: CanonicalIdSchema }),
                z.strictObject({
                  operation: compositionReference('operationReference'),
                }),
              ]),
            )
            .max(6),
        })
        .optional(),
    })
    .optional(),
  kind: z.literal('surfaceComposition'),
  schemaVersion: v6NodeVersion,
  fields: z
    .array(
      compositionColumn.extend({
        /** Keep this record field discoverable before its first value is saved. */
        showWhenEmpty: z.literal(true).optional(),
      }),
    )
    .max(48),
  children: z.array(compositionDataset).max(12),
  actions: z.array(compositionAction).max(24),
});
export const CompiledPopupSchema = z.strictObject({
  revision: PopupRevisionSchema,
  task: SurfaceCompositionSchema.shape.actions.element.optional(),
});
export type SurfaceComposition = z.infer<typeof SurfaceCompositionSchema>;
/** Optional v6 workspace declarations; absence preserves historical bytes. */
export const SurfaceWorkspaceSchema = z.strictObject({
  membership: z.enum(['operational', 'setup', 'contextual']),
  ownerSurfaceId: CanonicalIdSchema.optional(),
  /**
   * The module whose navigation group lists this navigation List when that is
   * not the List's own module -- a List over Catalog's items that is an
   * Inventory destination. Compiled into the navigation tree only. Optional
   * v6 key (ADR-0047 §7).
   */
  navigationModuleId: CanonicalIdSchema.optional(),
  /** The destination's navigation icon (LOOK-1). Optional v6 key. */
  icon: NavigationIconSchema.optional(),
  entry: z
    .strictObject({
      companyQueryId: CanonicalIdSchema,
      authorizationQueryId: CanonicalIdSchema,
      companyNameFieldId: CanonicalIdSchema,
      companyStateFieldId: CanonicalIdSchema,
      activeStateId: CanonicalIdSchema,
      policy: z.literal('authorizedSingleOrPreference'),
    })
    .optional(),
});
export type SurfaceWorkspace = z.infer<typeof SurfaceWorkspaceSchema>;
/**
 * How the draft editor presents one declared field. Every variant is an EDITOR
 * policy, never a domain rule: the field keeps its own type and server-side
 * admission, so UI, API and agent writes stay subject to the same validation.
 * `choice` in particular offers a fixed set; it does not narrow what the domain
 * admits, and a stored value outside the set is preserved rather than replaced.
 */
const { sourceByHeader, tieredSource } = rankedSourceSchemas(CanonicalIdSchema);
const editorPresentation = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('multiline') }),
  z.strictObject({
    kind: z.literal('choice'),
    // As long as a canonical id: a choice over an enumeration offers option
    // ids. The workspace validator still holds each value to its field -- text
    // that fits it, or an option it declares.
    options: z
      .array(
        z.strictObject({
          value: z.string().min(1).max(180),
          label: LabelSchema,
        }),
      )
      .min(1)
      .max(20),
    defaultValue: z.string().min(1).max(180).optional(),
  }),
  z.strictObject({
    kind: z.literal('derived'),
    /** A sibling reference field in the same row whose record supplies the value. */
    referenceFieldId: CanonicalIdSchema,
    /**
     * A field selected by that reference's list query. Absent only for a
     * tiered source picking its table, which has no value of its own.
     */
    sourceFieldId: CanonicalIdSchema.optional(),
    /** The source instead chosen by a header value. Optional v6 key (ADR-0047 §7). */
    sourceByHeader: sourceByHeader.optional(),
    /** A ranked table read first (see `tieredSource`). Optional v6 key. */
    tiers: tieredSource.optional(),
  }),
]);
/**
 * An in-context create flow for a reference: an ordered set of existing
 * governed create operations. Collected fields route to the step whose entity
 * owns them; `fixed` values and `relations` bind the steps together. The record
 * created by `selectStep` becomes the selected value of the originating field.
 */
const editorCreate = z.strictObject({
  label: LabelSchema,
  explanation: z.string().min(1).max(500),
  fields: z
    .array(
      z.strictObject({
        fieldId: CanonicalIdSchema,
        label: LabelSchema,
        presentation: editorPresentation.optional(),
      }),
    )
    .min(1)
    .max(8),
  steps: z
    .array(
      z.strictObject({
        operationId: CanonicalIdSchema,
        fixed: z
          .array(
            z.strictObject({
              fieldId: CanonicalIdSchema,
              value: z.string().min(1).max(200),
            }),
          )
          .max(8)
          .optional(),
        relations: z
          .array(
            z.strictObject({
              relationId: CanonicalIdSchema,
              step: z.number().int().min(0).max(3),
            }),
          )
          .max(4)
          .optional(),
      }),
    )
    .min(1)
    .max(4),
  selectStep: z.number().int().min(0).max(3),
});
const editorField = z.strictObject({
  fieldId: CanonicalIdSchema,
  label: LabelSchema,
  presentation: editorPresentation.optional(),
  reference: z
    .strictObject({
      queryId: CanonicalIdSchema,
      /**
       * The exact read for one selected record, so the picker can label and
       * derive from a selection without scanning the list. Optional only so
       * older releases in the lineage still parse; the validator requires it
       * wherever search, detail, create or derivation is declared.
       */
      getQueryId: CanonicalIdSchema.optional(),
      labelFieldIds: z.array(CanonicalIdSchema).min(1).max(3),
      /** Secondary text shown under each result, such as SKU and base unit. */
      detailFieldIds: z.array(CanonicalIdSchema).min(1).max(3).optional(),
      /** Supplementary values from an existing List, under current authority. */
      details: z
        .strictObject({
          listSurfaceId: CanonicalIdSchema,
          values: z
            .array(
              z.strictObject({
                fieldId: CanonicalIdSchema,
                label: LabelSchema,
              }),
            )
            .min(1)
            .max(4),
        })
        .optional(),
      /** Which records may be chosen (see `pickerEligibility`). */
      eligibility: pickerEligibility.optional(),
      /**
       * Only records whose declared relation points at the record a sibling
       * reference selects -- for example the chosen customer's ship-to
       * addresses. Changing that sibling clears this selection unless a
       * default re-selects one. Optional v6 key (ADR-0047 §7).
       */
      within: z
        .strictObject({
          referenceFieldId: CanonicalIdSchema,
          relationId: CanonicalIdSchema,
        })
        .optional(),
      /**
       * The search also finds a record through its children -- an item by
       * one of its aliases: records with an active child, through the
       * child's parentScopedChild relation to them, holding the search text
       * in a text field the child's unscoped list query selects. Optional v6
       * key (CATALOG-EXTRAS).
       */
      searchChildren: z
        .array(
          z.strictObject({
            queryId: CanonicalIdSchema,
            relationId: CanonicalIdSchema,
            fieldId: CanonicalIdSchema,
          }),
        )
        .min(1)
        .max(2)
        .optional(),
      create: editorCreate.optional(),
    })
    .optional(),
  /**
   * An editable default read from the record a sibling reference selects.
   * Each change of that selection resets this field to the record's value, or
   * to the field's own declared default when the record has none; the user
   * may then change it. Optional v6 key (ADR-0047 §7).
   */
  defaultFrom: z
    .strictObject({
      referenceFieldId: CanonicalIdSchema,
      /** A field of the record the sibling selects. */
      sourceFieldId: CanonicalIdSchema.optional(),
      /** That record's field chosen by a header value, such as the order currency. */
      sourceByHeader: sourceByHeader.optional(),
      /**
       * Instead of the record, the header's current value of this field -- a
       * line's tax code from the order's, taken when its product is chosen.
       */
      headerFieldId: CanonicalIdSchema.optional(),
      /**
       * A ranked table read first, such as the customer's price lists (see
       * `tieredSource`); its value follows the header's and the row's values
       * it reads while it is not changed by hand. Optional v6 key.
       */
      tiers: tieredSource.optional(),
    })
    .optional(),
  /**
   * A never-saved document's starting value for a UTC date-time field: that
   * many civil days after the row is created, in the company's calendar.
   * UTC pricing controls use the start of that company day. Other UTC controls
   * keep the midnight-UTC carrier. A saved record keeps what it
   * stores. Optional v6 key (ADR-0047 §7).
   */
  defaultDaysFromToday: z.number().int().min(0).max(366).optional(),
  /**
   * A never-saved document's starting value for a UTC date-time field: the
   * instant the draft opens, to the second -- a stock document's effective
   * time, so stock received earlier that day is already on hand. The user may
   * change it; a saved record keeps what it stores. Optional v6 key
   * (ADR-0047 §7).
   */
  defaultNow: z.literal(true).optional(),
  /**
   * Shown behind the form's "More details" disclosure rather than among the
   * fields the job needs first (LOOK-1 round 2, ruled). Never on a required
   * field. Optional v6 key; absence preserves historical bytes.
   */
  disclosure: z.literal('more').optional(),
  /**
   * An instant entered as a calendar date and stored as that day's midnight
   * UTC -- an order date (LOOK-1 round 2; LOOP-1's date-only ruling). Only on
   * a date-time field. Optional v6 key.
   */
  dateOnly: z.literal(true).optional(),
});
const editorRelation = z.strictObject({
  fieldId: CanonicalIdSchema,
  label: LabelSchema,
  reference: editorField.shape.reference
    .unwrap()
    .pick({
      queryId: true,
      getQueryId: true,
      labelFieldIds: true,
      detailFieldIds: true,
    })
    .required({ getQueryId: true }),
});
export const SurfaceDocumentEditorSchema = z.strictObject({
  headerLabel: LabelSchema.optional(),
  linesLabel: LabelSchema.optional(),
  saveDescription: z.string().min(1).max(2000).optional(),
  kind: z.literal('draftDocumentEditor'),
  headerFormSurfaceId: CanonicalIdSchema,
  recordSurfaceId: CanonicalIdSchema,
  lineFormSurfaceId: CanonicalIdSchema,
  lineQueryId: CanonicalIdSchema,
  parentRelationId: CanonicalIdSchema,
  scope: z.literal('tenantShared').optional(),
  stateFieldId: CanonicalIdSchema.optional(),
  editableStateIds: z.array(CanonicalIdSchema).min(1).optional(),
  /** Create-only links, backed by the header operation's relation inputs. */
  headerRelations: z.array(editorRelation).min(1).max(12).optional(),
  /**
   * Create-only links of each line (LINE-ROWS-1), backed by the line create
   * operation's relation inputs: chosen when the line is added, shown on a
   * saved line without a picker. Optional v6 key, surface rung
   * LINE_RELATION_READER.
   */
  lineRelations: z
    .array(editorRelation)
    .min(1)
    .max(MAXIMUM_LINE_RELATIONS)
    .optional(),
  // 30, widened from 20 (a document the narrower bound admitted is still
  // admitted): a sales order's header carries its ship-to and its charges.
  headerFields: z.array(editorField).min(1).max(30),
  lineFields: z.array(editorField).min(1).max(15),
  lineNumberFieldId: CanonicalIdSchema,
  saveMode: z.literal('sequential'),
  /** One governed operation after every draft save step verifies. Optional v6 key. */
  saveThen: z
    .strictObject({
      operationId: CanonicalIdSchema,
      label: LabelSchema,
      arguments: z
        .array(
          z.strictObject({
            name: z
              .string()
              .regex(/^[a-z][A-Za-z0-9]*$/u)
              .max(80),
            fieldId: CanonicalIdSchema,
          }),
        )
        .max(8)
        .optional(),
    })
    .optional(),
  /**
   * Values a never-saved document's first create also writes, in header
   * fields the editor does not offer: a literal (a draft state, a source
   * type), the document's own record id (a stock document naming itself as
   * its posting source), the save's instant, or the saving principal. An
   * update never sends them. Optional v6 key (ADR-0047 §7).
   */
  createValues: z
    .array(
      z.strictObject({
        fieldId: CanonicalIdSchema,
        value: z.discriminatedUnion('source', [
          z.strictObject({
            source: z.literal('literal'),
            value: z.string().min(1).max(200),
          }),
          z.strictObject({
            source: z.literal('record'),
            field: z.literal('recordId'),
          }),
          z.strictObject({
            source: z.literal('generated'),
            value: z.literal('instant'),
          }),
          z.strictObject({
            source: z.literal('actor'),
            field: z.literal('principalId'),
          }),
        ]),
      }),
    )
    .min(1)
    .max(8)
    .optional(),
  /**
   * Literal values every new line's first create also writes, in line fields
   * the editor does not offer: figures the server sets later, such as a stock
   * count line's expected, counted and variance, which its review replaces.
   * An update never sends them. Optional v6 key (ADR-0047 §7).
   */
  lineCreateValues: z
    .array(
      z.strictObject({
        fieldId: CanonicalIdSchema,
        value: z.strictObject({
          source: z.literal('literal'),
          value: z.string().min(1).max(200),
        }),
      }),
    )
    .min(1)
    .max(8)
    .optional(),
});
export type SurfaceDocumentEditor = z.infer<typeof SurfaceDocumentEditorSchema>;
export type SurfaceEditorField = SurfaceDocumentEditor['headerFields'][number];
export type SurfaceEditorPresentation = NonNullable<
  SurfaceEditorField['presentation']
>;
export type SurfaceEditorReference = NonNullable<
  SurfaceEditorField['reference']
>;
export type SurfaceEditorCreate = NonNullable<SurfaceEditorReference['create']>;
export type SurfaceEditorTiers = z.infer<typeof tieredSource>;
/**
 * Optional v6 List presentation over the surface's own list query. Every
 * column, view, filter and sort names a field that query selects -- or a label
 * read through another declared list query -- so each one is an argument the
 * query gateway re-authorizes on every request, never a client computation.
 * Absence preserves historical bytes (ADR-0047 §7).
 */
const listColumn = z.strictObject({
  columnId: CanonicalIdSchema,
  label: LabelSchema,
  orderKey: boundedOrderKey,
  field: CanonicalIdSchema,
  /** The column names a declared relation instead of a stored field. */
  relation: z.literal(true).optional(),
  /** SMART-LIST-1: `field` is a figure an engine declares of the listed record
   * (`engine-sources.ts`); it is read by the engine, never by the query. */
  figure: z.literal(true).optional(),
  role: z.enum(['title', 'value', 'status']),
  priority: boundedOrderKey,
  sortable: z.boolean(),
  /**
   * `date`: a date or instant shown as its calendar date (UTC). `money`: an
   * exact decimal shown with grouped digits and at least two decimals, never
   * rounded (the CSV keeps the stored value).
   */
  format: z.enum(['date', 'money']).optional(),
  reference: z
    .strictObject({
      query: compositionReference('queryReference'),
      labelField: compositionReference('fieldReference'),
    })
    .optional(),
  statusRoles: z
    .array(
      z.strictObject({
        value: z.string().min(1).max(240),
        role: z.enum(['success', 'attention', 'blocked', 'inProgress']),
      }),
    )
    .max(12)
    .optional(),
  /**
   * A date cell marked "N days late" when its row meets the named view's
   * conditions -- that view keeps rows whose date is before today -- judged
   * from server-projected values and the request's own anchor. Optional v6
   * key (ADR-0047 §7).
   */
  overdue: z.strictObject({ view: CanonicalIdSchema }).optional(),
  /**
   * RUNNING-CHARGE: the cell is the running charge (before tax) that a bound
   * rate plan's quote query reads for the row's record. Its `field` is that
   * query's explanation result. Optional v6 key (ADR-0047 §7). SMART-LIST-1: the
   * older spelling of the figure `northstar.charge` (`charge-figure-source.ts`),
   * kept as companies stored it; a new column says `figure`.
   */
  charge: z
    .strictObject({ query: compositionReference('queryReference') })
    .optional(),
  /**
   * TOTALS-SHOWN-1: the cell is a total (or derived total) of the row's
   * record, read after paging through the record type's own `get`, so the
   * list and the record page show one figure under one policy. Its `field`
   * is that total. Optional v6 key (ADR-0047 §7).
   */
  total: z
    .strictObject({ query: compositionReference('queryReference') })
    .optional(),
});
const listFieldValue = z.strictObject({
  field: CanonicalIdSchema,
  value: z.string().min(1).max(240),
});
/**
 * The rows of a declared list query that hold the listed record's id in one of
 * their own text fields -- an item's stock balances, reservations and order
 * lines hold the item as plain text -- and, when summed, their quantity.
 */
const listFigureRows = z.strictObject({
  query: compositionReference('queryReference'),
  match: CanonicalIdSchema,
  quantity: CanonicalIdSchema.optional(),
});
/**
 * A figure sum's rows. `relation`: `match` names the rows' many-to-one link
 * to the listed entity instead of a text field -- a line of a record type
 * built in Customize holds its item through a link (BOM-5 item flow).
 * Optional v6 key; absence preserves bytes.
 */
const listFigureSumRows = listFigureRows.extend({
  relation: z.literal(true).optional(),
});
/**
 * Only rows whose parent -- through the rows' relation to it -- holds one of
 * these values in a field its own list query selects, such as order lines of
 * released orders. A parent may instead be the record whose id the rows hold
 * in one of their own text fields (`reference`), as a stock balance holds its
 * location: only stock at a usable location (LOCATIONS; optional v6 key).
 */
const listFigureWithin = z.union([
  z.strictObject({
    relation: CanonicalIdSchema,
    query: compositionReference('queryReference'),
    field: CanonicalIdSchema,
    values: z.array(z.string().min(1).max(240)).min(1).max(8),
  }),
  z.strictObject({
    reference: CanonicalIdSchema,
    query: compositionReference('queryReference'),
    field: CanonicalIdSchema,
    values: z.array(z.string().min(1).max(240)).min(1).max(8),
  }),
]);
/** Rows pointing at each figure row through a relation, and their quantity. */
const listFigureRelated = z.strictObject({
  query: compositionReference('queryReference'),
  relation: CanonicalIdSchema,
  quantity: CanonicalIdSchema,
});
/**
 * One part of an item's free stock: rows holding the item's id, added up as a
 * figure sum adds them -- their quantity, their related rows' quantity, or
 * what remains of each -- only where their parent holds one of `within`'s
 * values, as stock at a usable location.
 */
const listSupplySum = z.strictObject({
  rows: listFigureRows,
  within: listFigureWithin.optional(),
  related: listFigureRelated.optional(),
  sum: z.enum(['rows', 'related', 'remaining']),
});
/**
 * Per List row, what reservations still hold for its open lines and what
 * those lines are short of now (SUPPLY-WARNINGS, owner ruling R1), computed
 * by the list statement beside the progress it extends, before the count and
 * the page. A line's coverage is what the `coverage` rows pointing at it still
 * hold through their related rows -- a reservation of the line and what its
 * balance still holds. A line's uncovered quantity is its open quantity (its
 * progress quantity less its done rows') less its coverage, never below zero.
 * `item` is the lines' text field holding the id of what a line asks for; the
 * free stock of an item is its `free.plus` sums less its `free.minus` sums --
 * on hand at usable locations less what live reservations hold there. Per
 * item, the free stock (never below zero) is allocated to the row's uncovered
 * quantity in line order and what it cannot cover is short, so two lines of
 * one item share it; incoming supply is not counted. Outputs: `covered`, the
 * coverage of lines with something open, each at most what the line has
 * open; `short`, what the row is short in `shortIn` states, 0 in any other.
 * Shown, never sorted, searched or filtered but by a view's `supply`.
 * Optional v6 key (ADR-0047 §7).
 */
const listProgressSupply = z.strictObject({
  coverage: z.strictObject({
    query: compositionReference('queryReference'),
    relation: CanonicalIdSchema,
    related: listFigureRelated,
  }),
  item: CanonicalIdSchema,
  free: z.strictObject({
    plus: z.array(listSupplySum).min(1).max(4),
    minus: z.array(listSupplySum).max(4),
  }),
  shortIn: z
    .strictObject({
      field: CanonicalIdSchema,
      values: z.array(z.string().min(1).max(240)).min(1).max(8),
    })
    .optional(),
  outputs: z.strictObject({
    covered: CanonicalIdSchema,
    short: CanonicalIdSchema,
  }),
  /**
   * `omit`: supplementary, as progress may be. When current policy denies a
   * query the supply reads, the List is read without it -- its columns read
   * "—" -- and only a view that keeps covered or short rows is refused.
   */
  whenDenied: z.literal('omit').optional(),
});
/** A declared list query and the relation and quantity its rows add up. */
const listProgressSource = z.strictObject({
  query: compositionReference('queryReference'),
  relation: CanonicalIdSchema,
  quantity: CanonicalIdSchema,
});
/**
 * Per List row, what its active lines order and what their active done rows
 * record, summed by the list statement before the count and the page, and the
 * open remainder between them. `openIn` names the row states in which anything
 * is open; in any other state open reads 0. The outputs are the ids the row's
 * values carry them under: shown, never sorted, searched or filtered but by
 * a view's `open`. Optional v6 key (ADR-0047 §7).
 */
const listProgress = z.strictObject({
  lines: listProgressSource,
  done: listProgressSource,
  openIn: z
    .strictObject({
      field: CanonicalIdSchema,
      values: z.array(z.string().min(1).max(240)).min(1).max(8),
    })
    .optional(),
  outputs: z.strictObject({
    ordered: CanonicalIdSchema,
    done: CanonicalIdSchema,
    open: CanonicalIdSchema,
  }),
  /**
   * `omit`: the figures are supplementary. When current policy denies either
   * summed query, the List is read without them -- its progress columns read
   * "—" -- and only a view that keeps open rows is refused. Absent, a denial
   * refuses the whole List, as a List whose progress is its purpose must.
   * Optional v6 key (ADR-0047 §7).
   */
  whenDenied: z.literal('omit').optional(),
  supply: listProgressSupply.optional(),
});
/**
 * A link from a List row to its record page, at one of the page's dataset
 * sections. The first action (by order) whose condition holds is the row's,
 * judged from server-projected values as an overdue date is; the record page
 * re-checks everything it offers there. Optional v6 key (ADR-0047 §7).
 */
const listRowAction = z.strictObject({
  actionId: CanonicalIdSchema,
  label: LabelSchema,
  orderKey: boundedOrderKey,
  /**
   * Exact stored values the row must hold, something open when `open`, and
   * something covered or short by its progress's supply when `supply`
   * (optional v6 key, SUPPLY-WARNINGS).
   */
  when: z
    .strictObject({
      filters: z.array(listFieldValue).max(3).optional(),
      open: z.literal(true).optional(),
      supply: z.enum(['covered', 'short']).optional(),
    })
    .optional(),
  /** A dataset of the record page's composition, opened at its section. */
  section: CanonicalIdSchema.optional(),
});
/**
 * One per-row sum: `rows` adds the rows' quantity, `related` the related rows'
 * quantity, and `remaining` each row's quantity less its related rows',
 * never below zero per row -- what is still to arrive on a released order line.
 */
const listFigureSum = z.strictObject({
  figureId: CanonicalIdSchema,
  rows: listFigureSumRows,
  within: listFigureWithin.optional(),
  related: listFigureRelated.optional(),
  /**
   * With `remaining` and no `related`: each row's quantity less this number
   * of its own, never below zero per row -- what a line still has open when
   * it records what is done itself (BOM-5 item flow). Optional v6 key.
   */
  settled: CanonicalIdSchema.optional(),
  /** A line-stock draft operation identifies the issue and its full return. */
  settledStock: CanonicalIdSchema.optional(),
  sum: z.enum(['rows', 'related', 'remaining']),
});
/** A figure declared before, or an exact decimal the List's own query selects. */
const listFigureOperand = z.union([
  z.strictObject({ figure: CanonicalIdSchema }),
  z.strictObject({ field: CanonicalIdSchema }),
]);
/**
 * A signed total of figures and row fields; an unstated field leaves the total
 * unstated rather than zero. `floor: 'zero'` never reads below zero.
 */
const listFigureTotal = z.strictObject({
  figureId: CanonicalIdSchema,
  plus: z.array(listFigureOperand).min(1).max(6),
  minus: z.array(listFigureOperand).max(6),
  floor: z.literal('zero').optional(),
});
/**
 * A row field, a fixed decimal, or -- an optional v6 member (CATALOG-EXTRAS)
 * -- a number figure declared before the band, a figure is compared with.
 */
const listFigureThreshold = z.union([
  z.strictObject({ field: CanonicalIdSchema }),
  z.strictObject({ value: CanonicalSignedDecimalStringSchema }),
  z.strictObject({ figure: CanonicalIdSchema }),
]);
/**
 * Names a figure's range: the first case whose comparison holds, else the
 * otherwise value. A comparison with an unstated field never holds. Values
 * are what the statement compares and a view keeps; labels are what a person
 * reads, and never reach the statement.
 */
const listFigureBand = z.strictObject({
  figureId: CanonicalIdSchema,
  of: CanonicalIdSchema,
  cases: z
    .array(
      z.strictObject({
        value: CanonicalIdSchema,
        label: LabelSchema,
        below: listFigureThreshold.optional(),
        atMost: listFigureThreshold.optional(),
        /**
         * Instead of a comparison, the row's own value of an enumeration the
         * List selects is one of these -- an item that is not kept in stock.
         * Optional v6 key (CATALOG-EXTRAS).
         */
        when: z
          .strictObject({
            field: CanonicalIdSchema,
            values: z.array(z.string().min(1).max(240)).min(1).max(8),
          })
          .optional(),
      }),
    )
    .min(1)
    .max(4),
  otherwise: z.strictObject({ value: CanonicalIdSchema, label: LabelSchema }),
});
/**
 * The record id a parent of the most recent matching row holds -- by the
 * parent's own date, newest first, then its record id -- named through an
 * unscoped list query's label field, such as an item's last supplier.
 */
const listFigureLatest = z.strictObject({
  figureId: CanonicalIdSchema,
  rows: z.strictObject({
    query: compositionReference('queryReference'),
    match: CanonicalIdSchema,
  }),
  within: listFigureWithin,
  by: CanonicalIdSchema,
  value: CanonicalIdSchema,
  label: z.strictObject({
    query: compositionReference('queryReference'),
    field: CanonicalIdSchema,
  }),
});
/**
 * What a choice takes: an exact decimal the List selects, a number figure
 * declared before it, or a percentage of either by an exact decimal of the
 * List's own company -- the legal entity it is read in -- read through an
 * unscoped list query of the companies, never stored on the row.
 */
const listFigureChoiceValue = z.union([
  z.strictObject({ field: CanonicalIdSchema }),
  z.strictObject({ figure: CanonicalIdSchema }),
  z.strictObject({
    percent: z.strictObject({
      of: listFigureOperand,
      company: z.strictObject({
        query: compositionReference('queryReference'),
        field: CanonicalIdSchema,
      }),
    }),
  }),
]);
/**
 * Per row, the first case whose values hold the row's own value of an
 * enumeration the List selects, else `otherwise`; a case or otherwise without
 * a value leaves the figure unstated. An item's reorder point: its own, or
 * the company's percentage of its reorder-up-to level (CATALOG-EXTRAS).
 */
const listFigureChoice = z.strictObject({
  figureId: CanonicalIdSchema,
  by: CanonicalIdSchema,
  cases: z
    .array(
      z.strictObject({
        values: z.array(z.string().min(1).max(240)).min(1).max(8),
        value: listFigureChoiceValue.optional(),
      }),
    )
    .min(1)
    .max(4),
  otherwise: listFigureChoiceValue.optional(),
});
/**
 * Per List row, figures the list statement computes before the count and the
 * page -- sums over rows that hold the row's id, choices between row values,
 * totals of them, bands that name their ranges and the latest of a parent's
 * values -- so a view keeping one band counts, pages and exports exactly that
 * set. Shown, never sorted or searched. Optional v6 key (ADR-0047 §7);
 * `choices` is an optional v6 key of its own (CATALOG-EXTRAS).
 */
const listFigures = z.strictObject({
  // BOM-5: up to four item flows add a sum each, and Committed and On order
  // add a total each, beside the Buying worklist's own.
  sums: z.array(listFigureSum).min(1).max(12),
  choices: z.array(listFigureChoice).max(2).optional(),
  totals: z.array(listFigureTotal).max(8).optional(),
  bands: z.array(listFigureBand).max(2).optional(),
  latest: z.array(listFigureLatest).max(2).optional(),
});
/**
 * A child entity whose records also answer the List's search: a row matches
 * when one of its active children, through their parentScopedChild relation
 * to it, holds the search text in a text field their unscoped list query
 * selects -- an item found by an alias. Authorized and echoed per request.
 * Optional v6 key (CATALOG-EXTRAS).
 */
const listSearchChild = z.strictObject({
  query: compositionReference('queryReference'),
  relation: CanonicalIdSchema,
  field: CanonicalIdSchema,
});
const listSort = z
  .array(
    z.strictObject({
      columnId: CanonicalIdSchema,
      direction: z.enum(['ascending', 'descending']),
    }),
  )
  .max(3);
/**
 * BUY-FROM-LIST-1: draft orders made from the Buying worklist's rows
 * (`buying-orders.ts`). `figure` names the supply flow whose lines the orders
 * get; the rest are fields and links of that record type and its lines.
 * Optional v6 key; absence preserves bytes.
 */
const listOrdersInto = z.strictObject({
  figure: CanonicalIdSchema,
  supplier: CanonicalIdSchema,
  place: CanonicalIdSchema.optional(),
  name: CanonicalIdSchema,
  currency: CanonicalIdSchema.optional(),
  expected: CanonicalIdSchema.optional(),
  lineNumber: CanonicalIdSchema,
  description: CanonicalIdSchema.optional(),
  unit: CanonicalIdSchema.optional(),
  price: CanonicalIdSchema.optional(),
  amount: CanonicalIdSchema.optional(),
  /** BUY-ENOUGH-1 (`enough.ts`): where the smallest order, the pack size and
   * the spare amount stand, and over how many days use is counted. */
  enough: z
    .strictObject({
      sizes: z
        .array(
          z.strictObject({
            smallest: CanonicalIdSchema.optional(),
            pack: CanonicalIdSchema.optional(),
            item: CanonicalIdSchema.optional(),
            supplier: CanonicalIdSchema.optional(),
          }),
        )
        .min(1)
        .max(4)
        .optional(),
      spare: z
        .strictObject({
          field: CanonicalIdSchema,
          item: CanonicalIdSchema.optional(),
        })
        .optional(),
      usedDays: z.int().min(1).max(MOST_USED_DAYS).optional(),
      neededOn: CanonicalIdSchema.optional(),
    })
    .optional(),
});
/**
 * MADE-PLAN-1: the plan for made parts beside those orders (`made-plan.ts`).
 * `figure` names the demand flow of the lines of the records that make
 * something; the rest are fields and links of that record type and its lines.
 * Optional v6 key; absence preserves bytes.
 */
const listMadePlan = z.strictObject({
  figure: CanonicalIdSchema,
  makes: CanonicalIdSchema,
  quantity: CanonicalIdSchema,
  name: CanonicalIdSchema,
  due: CanonicalIdSchema.optional(),
  place: CanonicalIdSchema.optional(),
  partsList: CanonicalIdSchema.optional(),
  lineNumber: CanonicalIdSchema,
  description: CanonicalIdSchema.optional(),
  unit: CanonicalIdSchema.optional(),
  draft: CanonicalIdSchema.optional(),
  neededOn: CanonicalIdSchema.optional(),
});
/**
 * DEMAND-1: what is likely to come, on the list of the record type that holds
 * the expected numbers (`expected-design.ts`): its fields, where the past is
 * read and how far ahead they go. Optional v6 key; absence preserves bytes.
 */
const listExpected = z.strictObject({
  every: z.enum(['week', 'month']),
  ahead: z.int().min(1).max(TIMES_A_YEAR.week),
  thing: CanonicalIdSchema,
  day: CanonicalIdSchema,
  likely: CanonicalIdSchema,
  low: CanonicalIdSchema.optional(),
  high: CanonicalIdSchema.optional(),
  reason: CanonicalIdSchema.optional(),
  until: CanonicalIdSchema.optional(),
  madeBy: CanonicalIdSchema,
  name: CanonicalIdSchema.optional(),
  past: z.strictObject({
    thing: CanonicalIdSchema,
    amount: CanonicalIdSchema,
    day: CanonicalIdSchema,
    parent: CanonicalIdSchema.optional(),
    stage: z
      .strictObject({
        field: CanonicalIdSchema,
        not: z.array(CanonicalIdSchema).min(1).max(50),
      })
      .optional(),
  }),
  eats: z
    .array(
      z.strictObject({
        entity: CanonicalIdSchema,
        not: z.array(CanonicalIdSchema).min(1).max(50).optional(),
      }),
    )
    .max(4),
  everything: z.literal(true).optional(),
  plan: CanonicalIdSchema.optional(),
});
const conditionScalars = {
  canonicalId: CanonicalIdSchema,
  currencyCode: CurrencyCodeSchema,
  date: IsoDateValueSchema,
  decimal: CanonicalSignedDecimalStringSchema,
  integer: CanonicalIntegerStringSchema,
};
/** SMART-LIST-1: the one language of conditions, as a design writes it. */
export const ConditionSchema = conditionSchema(conditionScalars);
export const BoundConditionSchema = boundConditionSchema(conditionScalars);
export const SurfaceListSchema = z.strictObject({
  kind: z.literal('surfaceList'),
  schemaVersion: v6NodeVersion,
  pageSize: z.int().min(1).max(100),
  /**
   * SMART-LIST-1: the rows are those of an engine's source (`engine-sources.ts`)
   * and not the records of the surface's query, which only says in which
   * company the page is. Each column's `field` is then a column of the source.
   */
  source: z
    .strictObject({
      sourceId: CanonicalIdSchema,
      /** How many days back its rows go, where its engine has no end. */
      days: z.int().min(1).max(MOST_DAYS_BACK).optional(),
    })
    .optional(),
  columns: z.array(listColumn).min(1).max(16),
  defaultSort: listSort,
  views: z
    .array(
      z.strictObject({
        viewId: CanonicalIdSchema,
        label: LabelSchema,
        orderKey: boundedOrderKey,
        filters: z.array(listFieldValue).max(3),
        /** SMALL-GAPS-271: by the stage or a choice of a linked record. */
        linked: z
          .array(
            z.strictObject({
              relation: CanonicalIdSchema,
              field: CanonicalIdSchema,
              values: z
                .array(CanonicalIdSchema)
                .min(1)
                .max(MAXIMUM_LINKED_VALUES),
              except: z.literal(true).optional(),
            }),
          )
          .min(1)
          .max(MAXIMUM_LINKED_FILTERS)
          .optional(),
        /** SMART-LIST-1: by a condition (`condition.ts`). */
        conditions: BoundConditionSchema.optional(),
        /** SMART-LIST-1: columns added up under the rows of this view. */
        totals: z
          .array(CanonicalIdSchema)
          .min(1)
          .max(MAXIMUM_VIEW_TOTALS)
          .optional(),
        /** FIND-AND-NOTICE-1: the words told to the person a link of these
         * records names (`notice-source.ts`). */
        tells: z.string().min(1).max(160).optional(),
        /** BILL-CONTROL-1: the view is a file for another program (`list-file.ts`). */
        file: z
          .strictObject({
            dates: z.enum(LIST_FILE_DATES),
            /** PAY-FILE-1: how its rows are written, where not as a CSV
             * (`file-layout.ts`). */
            layout: FileLayoutSchema.optional(),
            /** And each record stands in one file at a time. */
            once: z.literal(true).optional(),
          })
          .optional(),
        /** A saved selection and default order over this List's columns. */
        layout: z
          .strictObject({
            columns: z.array(CanonicalIdSchema).min(1).max(16),
            sort: listSort,
          })
          .optional(),
        /** Only rows whose declared progress leaves something open. */
        open: z.literal(true).optional(),
        /**
         * Only rows whose date is before a symbolic anchor. The release stays
         * clock-free: the runtime turns the anchor into an instant when the
         * request is made -- `startOfTodayUtc` is midnight UTC of that day.
         */
        before: z
          .strictObject({
            field: CanonicalIdSchema,
            anchor: z.literal('startOfTodayUtc'),
          })
          .optional(),
        /**
         * Only rows whose band figure holds one of these values, judged by
         * the list statement before the count and the page. Optional v6 key
         * (ADR-0047 §7).
         */
        band: z
          .strictObject({
            figure: CanonicalIdSchema,
            values: z.array(CanonicalIdSchema).min(1).max(4),
          })
          .optional(),
        /**
         * Only rows whose declared supply leaves something covered by
         * reservations (`covered`) or something short (`short`), judged by
         * the list statement before the count and the page. Optional v6 key
         * (SUPPLY-WARNINGS, ADR-0047 §7).
         */
        supply: z.enum(['covered', 'short']).optional(),
      }),
    )
    .max(16),
  filters: z
    .array(
      z.strictObject({
        filterId: CanonicalIdSchema,
        label: LabelSchema,
        orderKey: boundedOrderKey,
        field: CanonicalIdSchema,
        options: z
          .array(
            z.strictObject({
              value: z.string().min(1).max(240),
              label: LabelSchema,
            }),
          )
          .min(1)
          .max(20),
      }),
    )
    .max(4),
  export: z.strictObject({ format: z.literal('csv') }).optional(),
  progress: listProgress.optional(),
  rowActions: z.array(listRowAction).min(1).max(3).optional(),
  figures: listFigures.optional(),
  ordersInto: listOrdersInto.optional(),
  madePlan: listMadePlan.optional(),
  expected: listExpected.optional(),
  /** DEMAND-1: the link that kept numbers of plans apart, after the numbers
   * were taken off: set up again, they are kept apart again. */
  expectedPlan: CanonicalIdSchema.optional(),
  /**
   * At compact width the List stays a table that scrolls sideways in its
   * panel, its first columns first, rather than one card per row -- for a
   * List of figures read across (LOOK-1 round 3). Optional v6 key; absence
   * preserves bytes and the card projection.
   */
  compact: z.literal('scrollTable').optional(),
  searchChildren: z.array(listSearchChild).min(1).max(2).optional(),
});
export type SurfaceList = z.infer<typeof SurfaceListSchema>;
export type SurfaceListProgress = NonNullable<SurfaceList['progress']>;
export type SurfaceListFigures = NonNullable<SurfaceList['figures']>;
export type SurfaceListSupply = NonNullable<SurfaceListProgress['supply']>;
export type SurfaceListRowAction = NonNullable<
  SurfaceList['rowActions']
>[number];
/**
 * A Record form's presentation of fields that hold another record's id, such
 * as an item's preferred location: each is chosen from the records of an
 * unscoped list query and shown by its label field, while the stored value
 * stays the record id the field's own type admits. Optional v6 key (ADR-0047
 * §7); a reader without it would ask for the id as free text.
 */
export const SurfaceFormSchema = z.strictObject({
  kind: z.literal('surfaceForm'),
  schemaVersion: v6NodeVersion,
  fields: z
    .array(editorField.pick({ fieldId: true, label: true, disclosure: true }))
    .min(1)
    .max(64)
    .optional(),
  references: z
    .array(
      z.strictObject({
        field: CanonicalIdSchema,
        query: compositionReference('queryReference'),
        labelField: compositionReference('fieldReference'),
      }),
    )
    .min(1)
    .max(8)
    .optional(),
  /**
   * Fields the form leaves out because a declared Task of the record's page
   * sets them, such as a location's inventory status with its reason: the
   * form neither shows nor sends them, so neither a create nor an update from
   * it states one. Optional v6 key (LOCATIONS, ADR-0047 §7).
   */
  omit: z.array(CanonicalIdSchema).min(1).max(8).optional(),
});
export type SurfaceForm = z.infer<typeof SurfaceFormSchema>;
/**
 * A launcher on a Task surface: large tiles, each opening a declared List at
 * one of its views and showing that view's count, and a scan box that opens
 * the record a scanned or typed code names -- the first target, in declared
 * order, whose resolve query matches the code exactly as an identifier. The
 * launcher reads only through declared queries under current policy, posts
 * nothing, and every destination re-authorizes itself: the warehouse view
 * floor staff open first. Optional v6 key (ADR-0047 §7).
 */
export const SurfaceLauncherSchema = z.strictObject({
  kind: z.literal('surfaceLauncher'),
  schemaVersion: v6NodeVersion,
  tiles: z
    .array(
      z.strictObject({
        tileId: CanonicalIdSchema,
        label: LabelSchema,
        description: LabelSchema,
        orderKey: boundedOrderKey,
        /** A List surface with a declared List. */
        surface: CanonicalIdSchema,
        /** One of that List's declared views, opened and counted. */
        view: CanonicalIdSchema.optional(),
        /** The work queue's icon in the sidebar (LOOK-1). Optional v6 key. */
        icon: NavigationIconSchema.optional(),
        /** Up to five rows of this same List query, linked to its record page. Optional v6 key. */
        preview: z
          .strictObject({ recordSurface: CanonicalIdSchema })
          .optional(),
      }),
    )
    .min(1)
    .max(6),
  metrics: z
    .array(
      z.strictObject({
        metricId: CanonicalIdSchema,
        label: LabelSchema,
        surface: CanonicalIdSchema,
        view: CanonicalIdSchema.optional(),
        sumField: CanonicalIdSchema.optional(),
      }),
    )
    .min(1)
    .max(8)
    .optional(),
  scan: z
    .strictObject({
      label: LabelSchema,
      actionLabel: LabelSchema,
      targets: z
        .array(
          z.strictObject({
            /** A resolve query with an identifier match key. */
            query: CanonicalIdSchema,
            /** The record page that opens the resolved record. */
            surface: CanonicalIdSchema,
          }),
        )
        .min(1)
        .max(8),
    })
    .optional(),
});
export type SurfaceLauncher = z.infer<typeof SurfaceLauncherSchema>;
/**
 * CUSTOMIZE-6 slice 2: the declared to-one relations from an amount's record
 * to the record that holds its currency field. This is REPORTS-1 slice 2's
 * link-path encoding (`ReportViaSchema`: one or two relation IDs, absent for
 * the record itself), kept identical so a line-grain report resolves the code
 * through the parent link it already requires.
 */
export const CurrencyViaSchema = z.array(CanonicalIdSchema).min(1).max(2);
export const ReportCurrencyBindingSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('fixed'),
    currencyCode: CurrencyCodeSchema,
  }),
  z.strictObject({
    kind: z.literal('stored'),
    fieldId: CanonicalIdSchema,
    /** Absent: the currency field is on the amount's own record. */
    via: CurrencyViaSchema.optional(),
    // Sales accepts EUR as well as the two currencies of the frozen scalar
    // profile. This list belongs to the source declaration on this release.
    codes: z
      .array(z.enum(['CAD', 'USD', 'EUR']))
      .min(1)
      .max(3)
      .refine((codes) => new Set(codes).size === codes.length),
  }),
]);
export type ReportCurrencyBinding = z.infer<typeof ReportCurrencyBindingSchema>;
const reportField = z.strictObject({
  fieldId: CanonicalIdSchema,
  type: z.enum([
    'text',
    'choice',
    'boolean',
    'integer',
    'decimal',
    'date',
    'instant',
    'quantity',
  ]),
  precision: z.int().min(1).max(38).optional(),
  scale: z.int().min(0).max(18).optional(),
  maximumLength: z.int().min(1).max(4000).optional(),
  unitId: CanonicalIdSchema.optional(),
  currency: ReportCurrencyBindingSchema.optional(),
  basis: z.enum(['civilDate', 'instant']).optional(),
  collation: z.enum(['binary', 'unicodeCaseInsensitive']).optional(),
  presence: z.enum(['required', 'optional']),
  classification: z.enum(['internal', 'public']),
});
export const ReportFilterSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('equals'), fieldId: CanonicalIdSchema }),
  z.strictObject({ kind: z.literal('membership'), fieldId: CanonicalIdSchema }),
  z.strictObject({ kind: z.literal('dateRange'), fieldId: CanonicalIdSchema }),
]);
const reportOperator = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('count') }),
  z.strictObject({ kind: z.literal('sum'), fieldId: CanonicalIdSchema }),
]);
const reportOutputs = z
  .array(
    z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('table') }),
      z.strictObject({ kind: z.literal('csv') }),
      // BUDGET-CHARTS-1: drawn from the groups the table shows.
      reportChartSchema(CanonicalIdSchema),
    ]),
  )
  .min(1)
  .max(3);
// Slice 1 choices. A v1 body keeps exactly this shape and its bytes.
const ReportChoicesV1Schema = z.strictObject({
  dimensions: z
    .array(
      z.discriminatedUnion('kind', [
        z.strictObject({
          kind: z.literal('direct'),
          fieldId: CanonicalIdSchema,
        }),
      ]),
    )
    .min(1)
    .max(4),
  filters: z.array(ReportFilterSchema).max(16),
  measures: z
    .array(
      z.discriminatedUnion('kind', [
        z.strictObject({
          kind: z.literal('inline'),
          measureId: CanonicalIdSchema,
          label: LabelSchema,
          operator: reportOperator,
        }),
      ]),
    )
    .min(1)
    .max(8),
  outputs: reportOutputs,
});
export const ReportBodyV1Schema = ReportChoicesV1Schema.extend({
  version: z.literal('grouped-report/v1'),
  source: z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('generatedCollection'),
      grain: z.literal('record'),
      listSurfaceId: CanonicalIdSchema,
      queryId: CanonicalIdSchema,
      entityId: CanonicalIdSchema,
      readPermissionId: CanonicalIdSchema,
      scope: z.enum(['company', 'tenant']),
    }),
  ]),
  operands: z.array(reportField).max(64),
});

// REPORTS-1 slice 2 (ADR-0089 R5): every new variant rides a bumped body
// version. A path names declared to-one relations from the grain record, at
// most two (ADR-0089, "How a run is bounded").
export const ReportViaSchema = z.array(CanonicalIdSchema).min(1).max(2);
const fieldPath = {
  fieldId: CanonicalIdSchema,
  via: ReportViaSchema.optional(),
};
const ageDay = z.int().min(-36_600).max(36_600).nullable();
export const ReportAgeBandSchema = z.strictObject({
  bandId: z.string().regex(/^[a-z][a-z0-9_]{0,31}$/u),
  label: LabelSchema,
  // Inclusive civil-day edges; null is open-ended. Order, gaps and overlap
  // are validated when a report is resolved.
  from: ageDay,
  through: ageDay,
});
const reportDimensionV2 = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('direct'), ...fieldPath }),
  z.strictObject({
    kind: z.literal('calendar'),
    ...fieldPath,
    unit: z.enum(['day', 'week', 'month']),
  }),
  z.strictObject({
    kind: z.literal('age'),
    ...fieldPath,
    bands: z.array(ReportAgeBandSchema).min(2).max(12),
    absentLabel: LabelSchema,
  }),
]);
// Two steps only behind "raised from" (REPORT-OPENS-1); checked when resolved.
const reportLinkDimension = z.strictObject({
  kind: z.literal('link'),
  fieldId: CanonicalIdSchema,
  via: ReportViaSchema,
});
export const ReportDimensionSchema = z.discriminatedUnion('kind', [
  ...reportDimensionV2.options,
  reportLinkDimension,
]);
export const ReportFilterV2Schema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('equals'), ...fieldPath }),
  z.strictObject({ kind: z.literal('membership'), ...fieldPath }),
  z.strictObject({ kind: z.literal('dateRange'), fieldId: CanonicalIdSchema }),
]);
export const ReportOperatorSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('count') }),
  z.strictObject({ kind: z.literal('sum'), ...fieldPath }),
  z.strictObject({ kind: z.literal('min'), ...fieldPath }),
  z.strictObject({ kind: z.literal('max'), ...fieldPath }),
  z.strictObject({ kind: z.literal('average'), ...fieldPath }),
  z.strictObject({ kind: z.literal('distinctCount'), ...fieldPath }),
  // Distinct canonical identities of the record a to-one path reaches, such
  // as invoices at line grain.
  z.strictObject({ kind: z.literal('distinctTargets'), via: ReportViaSchema }),
]);
const reportMeasureV2 = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('inline'),
    measureId: CanonicalIdSchema,
    label: LabelSchema,
    operator: ReportOperatorSchema,
  }),
  // An approved named measure, bound by stable ID and contract revision.
  z.strictObject({
    kind: z.literal('approved'),
    measureId: CanonicalIdSchema,
    contractDigest: z.string().regex(/^[a-f0-9]{64}$/u),
  }),
]);
// RB-1 (REPORT-BUILDER §2.1): one finite dimension laid out as columns.
// Which fields qualify (a choice, a yes/no, age bands, or calendar months
// inside the report's date range) is checked when choices are resolved.
export const ReportColumnAxisSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('direct'), ...fieldPath }),
  z.strictObject({
    kind: z.literal('calendar'),
    fieldId: CanonicalIdSchema,
    unit: z.literal('month'),
  }),
  z.strictObject({
    kind: z.literal('age'),
    ...fieldPath,
    bands: z.array(ReportAgeBandSchema).min(2).max(12),
    absentLabel: LabelSchema,
  }),
]);
/** Author choices. A slice-1 shape resolves to its byte-identical v1 body. */
export const ReportChoicesSchema = z.strictObject({
  grain: z.enum(['record', 'line']).optional(),
  dimensions: z.array(ReportDimensionSchema).min(1).max(4),
  filters: z.array(ReportFilterV2Schema).max(16),
  measures: z.array(reportMeasureV2).min(1).max(8),
  outputs: reportOutputs,
  columns: ReportColumnAxisSchema.optional(),
  subtotals: z.literal('firstDimension').optional(),
  // REPORT-OPENS-1: money of papers leaves void ones out unless this is said.
  voidPapers: z.literal('counted').optional(),
});
export const ReportLinkSchema = z.strictObject({
  via: ReportViaSchema,
  entityId: CanonicalIdSchema,
  listSurfaceId: CanonicalIdSchema,
  queryId: CanonicalIdSchema,
  readPermissionId: CanonicalIdSchema,
  scope: z.enum(['company', 'tenant']),
  // A line's declared parent must be admitted for the line to count.
  required: z.boolean(),
  // REPORT-OPENS-1: no stored link, but what billing wrote the paper from.
  raised: z.literal(true).optional(),
  // And what that record had out: the booked thing of one slot of its type.
  booked: z.strictObject({ permissionId: CanonicalIdSchema }).optional(),
});
export const ReportBodyV2Schema = z.strictObject({
  version: z.literal('grouped-report/v2'),
  source: z.strictObject({
    kind: z.literal('generatedCollection'),
    grain: z.enum(['record', 'line']),
    listSurfaceId: CanonicalIdSchema,
    queryId: CanonicalIdSchema,
    entityId: CanonicalIdSchema,
    readPermissionId: CanonicalIdSchema,
    scope: z.enum(['company', 'tenant']),
    parentRelationId: CanonicalIdSchema.optional(),
  }),
  // A named measure's body has no dimensions; a report has one to four.
  dimensions: z.array(reportDimensionV2).max(4),
  filters: z.array(ReportFilterV2Schema).max(16),
  measures: z.array(reportMeasureV2).min(1).max(8),
  outputs: reportOutputs,
  links: z.array(ReportLinkSchema).max(4),
  operands: z
    .array(reportField.extend({ via: ReportViaSchema.optional() }))
    .max(64),
  // REPORT-OPENS-1: papers in this state are left out. Absent: all count.
  voidPapers: z
    .strictObject({
      fieldId: CanonicalIdSchema,
      stateId: CanonicalIdSchema,
      via: ReportViaSchema.optional(),
    })
    .optional(),
});
export const ReportBodyV3Schema = ReportBodyV2Schema.extend({
  version: z.literal('grouped-report/v3'),
  dimensions: z.array(ReportDimensionSchema).min(1).max(4),
});
// RB-1: a pivot column axis and first-dimension subtotals. Row dimensions
// plus the column axis are at most four group keys.
export const ReportBodyV4Schema = ReportBodyV3Schema.extend({
  version: z.literal('grouped-report/v4'),
  columns: ReportColumnAxisSchema.optional(),
  subtotals: z.literal('firstDimension').optional(),
});
/** BOOKS-REPORT-1: a report over what an engine lists. It stands beside a list,
 * which gives it its page, its company and the right to open it; its rows are
 * the engine's, under the engine's own right. The keys of a report over
 * records stay, empty: whoever reads those finds nothing of a record here. */
export const ReportBodyV5Schema = z.strictObject({
  version: z.literal(SOURCE_REPORT_VERSION),
  source: ReportBodyV2Schema.shape.source,
  engine: SourceReportChoicesSchema,
  dimensions: z.tuple([]),
  filters: z.tuple([]),
  measures: z.tuple([]),
  outputs: reportOutputs,
  links: z.tuple([]),
  operands: z.tuple([]),
});
export const ReportBodySchema = z.discriminatedUnion('version', [
  ReportBodyV1Schema,
  ReportBodyV2Schema,
  ReportBodyV3Schema,
  ReportBodyV4Schema,
  ReportBodyV5Schema,
]);
export const ReportRevisionSchema = z.strictObject({
  reportId: CanonicalIdSchema,
  revisionId: z.uuid(),
  predecessorDigest: z
    .string()
    .regex(/^[a-f0-9]{64}$/u)
    .nullable(),
  contractDigest: z.string().regex(/^[a-f0-9]{64}$/u),
  body: ReportBodySchema,
});
/** A reusable named measure: trialled on authorized data, then approved. */
export const MeasureRevisionSchema = z.strictObject({
  measureId: CanonicalIdSchema,
  revisionId: z.uuid(),
  predecessorDigest: z
    .string()
    .regex(/^[a-f0-9]{64}$/u)
    .nullable(),
  contractDigest: z.string().regex(/^[a-f0-9]{64}$/u),
  status: z.enum(['trial', 'approved']),
  body: ReportBodyV2Schema,
});
export type MeasureRevision = z.infer<typeof MeasureRevisionSchema>;
export type ReportBodyV1 = z.infer<typeof ReportBodyV1Schema>;
export type ReportBodyV2 = z.infer<typeof ReportBodyV2Schema>;
export type ReportBodyV3 = z.infer<typeof ReportBodyV3Schema>;
export type ReportBodyV4 = z.infer<typeof ReportBodyV4Schema>;
export type ReportBodyV5 = z.infer<typeof ReportBodyV5Schema>;
export type ReportColumnAxis = z.infer<typeof ReportColumnAxisSchema>;
export type LinkedReportBody = ReportBodyV2 | ReportBodyV3 | ReportBodyV4;
export type ReportDimension = z.infer<typeof ReportDimensionSchema>;
export type ReportOperator = z.infer<typeof ReportOperatorSchema>;
export type ReportLink = z.infer<typeof ReportLinkSchema>;
export type ReportAgeBand = z.infer<typeof ReportAgeBandSchema>;
export type ReportBody = z.infer<typeof ReportBodySchema>;
export type ReportChoices = z.infer<typeof ReportChoicesSchema>;
export type ReportRevision = z.infer<typeof ReportRevisionSchema>;

/** UI-CUSTOM-1: a surface's declared tones and sizing, on the ADR-0076 kernel. */
export const SurfacePresentationRevisionSchema =
  surfacePresentationRevisionSchema(
    validationPredicateSchema({
      canonicalId: CanonicalIdSchema,
      currencyCode: CurrencyCodeSchema,
      date: IsoDateValueSchema,
      decimal: CanonicalSignedDecimalStringSchema,
      integer: CanonicalIntegerStringSchema,
    }),
  );
export const CompiledPresentationSchema = compiledPresentationSchema(
  SurfacePresentationRevisionSchema,
);
export type CompiledPresentation = z.infer<typeof CompiledPresentationSchema>;

export const OpenItemAccountSchema = z.strictObject({
  version: z.literal('open-item-account/v1'),
  direction: z.literal('receivable'),
  counterpartyEntityId: CanonicalIdSchema,
  titleFieldId: CanonicalIdSchema,
  partyQueryId: CanonicalIdSchema,
  sourceQueryIds: z.array(CanonicalIdSchema).min(1).max(64),
});

export const RECORD_IMPORT_COMPONENT =
  'northstar.shell:component.record_import';
export const RecordImportDeclarationSchema = z.strictObject({
  component: z.literal(RECORD_IMPORT_COMPONENT),
  mode: z.literal('create'),
  entityId: CanonicalIdSchema,
  operationId: CanonicalIdSchema,
  fields: z
    .array(
      z.strictObject({
        fieldId: CanonicalIdSchema,
        signed: z.literal(true).optional(),
      }),
    )
    .min(1)
    .max(64),
});
export const ReleasedRecordImportSchema = RecordImportDeclarationSchema.extend({
  label: LabelSchema,
  ownership: z.enum(['entityOwned', 'tenantShared']),
  fields: z
    .array(
      RecordImportDeclarationSchema.shape.fields.element.extend({
        label: LabelSchema,
        type: ScalarFieldTypeSchema,
        dateTime: z
          .enum(['companyBusinessCalendar', 'perRecordIana'])
          .optional(),
      }),
    )
    .min(1)
    .max(64),
});
export type ReleasedRecordImport = z.infer<typeof ReleasedRecordImportSchema>;

const normalizedV6SurfaceDefinition = normalizedSurfaceDefinition.extend({
  presentation: SurfacePresentationRevisionSchema.optional(),
  openItemAccount: OpenItemAccountSchema.optional(),
  report: ReportRevisionSchema.optional(),
  measure: MeasureRevisionSchema.optional(),
  popupActions: z.array(PopupRevisionSchema).min(1).optional(),
  board: SurfaceBoardSchema.optional(),
  calendar: SurfaceCalendarSchema.optional(),
  calendarResourceRows: SurfaceTimelineSchema.optional(),
  recordTemplateBinding: RecordTemplateBindingSchema.optional(),
  map: SurfaceMapSchema.optional(),
  layouts: z.array(SurfaceLayoutSchema).min(1).max(2).optional(),
  composition: SurfaceCompositionSchema.optional(),
  workspace: SurfaceWorkspaceSchema.optional(),
  documentEditor: SurfaceDocumentEditorSchema.optional(),
  list: SurfaceListSchema.optional(),
  form: SurfaceFormSchema.optional(),
  launcher: SurfaceLauncherSchema.optional(),
  recordImport: RecordImportDeclarationSchema.optional(),
});
const authoredV6SurfaceDefinition = normalizedV6SurfaceDefinition.extend({
  lifecycle: z.enum(['active', 'retired']).optional(),
});

const querySelection = z.strictObject({
  field: CanonicalReferenceSchema,
  kind: z.literal('querySelection'),
  orderKey: boundedOrderKey,
  schemaVersion: nodeVersion,
  selectionId: CanonicalIdSchema,
});
const resolveMatchKey = z.strictObject({
  authority: z.enum(['identifier', 'advisory']),
  field: CanonicalReferenceSchema,
  kind: z.literal('resolveMatchKey'),
  matchKeyId: CanonicalIdSchema,
  orderKey: boundedOrderKey,
  schemaVersion: nodeVersion,
});
const normalizedRowQueryDefinition = z.strictObject({
  filter: legacyPredicateExpressionSchema,
  kind: z.literal('queryDefinition'),
  lifecycle: z.enum(['active', 'retired']),
  maximumResultCount: boundedCount,
  module: CanonicalReferenceSchema,
  permission: CanonicalReferenceSchema,
  queryId: CanonicalIdSchema,
  queryType: z.enum(['get', 'list', 'search', 'resolve']),
  resolveMatchKeys: z.array(resolveMatchKey).optional(),
  schemaVersion: nodeVersion,
  selections: z.array(querySelection).min(1),
  sourceEntity: CanonicalReferenceSchema,
  tier: z.enum(['q0', 'q1']),
});
const authoredRowQueryDefinition = normalizedRowQueryDefinition.extend({
  filter: legacyPredicateExpressionSchema.optional(),
  lifecycle: z.enum(['active', 'retired']).optional(),
  resolveMatchKeys: z.array(resolveMatchKey).optional(),
});
const normalizedV3RowQueryDefinition = normalizedRowQueryDefinition.extend({
  filter: v3PredicateExpressionSchema,
  schemaVersion: v3PlusNodeVersion,
});
const authoredV3RowQueryDefinition = normalizedV3RowQueryDefinition.extend({
  filter: v3PredicateExpressionSchema.optional(),
  lifecycle: z.enum(['active', 'retired']).optional(),
  resolveMatchKeys: z.array(resolveMatchKey).optional(),
});

const authoredQueryParameterDefinition = z.strictObject({
  kind: z.literal('queryParameterDefinition'),
  orderKey: boundedOrderKey,
  parameterId: CanonicalIdSchema,
  schemaVersion: v3PlusNodeVersion,
});
const normalizedQueryParameterDefinition =
  authoredQueryParameterDefinition.extend({
    parameterType: ScalarFieldTypeSchema,
  });
const authoredQueryAggregateSelection = z.strictObject({
  field: CanonicalReferenceSchema,
  kind: z.literal('queryAggregateSelection'),
  operator: z.literal('sum'),
  schemaVersion: v3PlusNodeVersion,
  selectionId: CanonicalIdSchema,
});
const normalizedQueryAggregateSelection =
  authoredQueryAggregateSelection.extend({
    resultType: z.discriminatedUnion('kind', [
      z.strictObject({
        kind: z.literal('exactDecimalAggregateResultType'),
        precision: z.literal(38),
        scale: z.int().min(0).max(18),
        schemaVersion: v3PlusNodeVersion,
      }),
      z.strictObject({
        baseUnit: CanonicalReferenceSchema,
        kind: z.literal('quantityAggregateResultType'),
        precision: z.literal(38),
        scale: z.int().min(0).max(18),
        schemaVersion: v3PlusNodeVersion,
      }),
    ]),
  });
const normalizedAggregateQueryDefinition = z.strictObject({
  aggregate: normalizedQueryAggregateSelection,
  filter: v3PredicateExpressionSchema,
  kind: z.literal('queryDefinition'),
  lifecycle: z.enum(['active', 'retired']),
  maximumResultCount: z.literal(1),
  module: CanonicalReferenceSchema,
  parameters: z
    .array(normalizedQueryParameterDefinition)
    .max(QUERY_PARAMETER_LIMIT_V3),
  permission: CanonicalReferenceSchema,
  queryId: CanonicalIdSchema,
  queryType: z.literal('aggregate'),
  resolveMatchKeys: z.never().optional(),
  schemaVersion: v3PlusNodeVersion,
  sourceEntity: CanonicalReferenceSchema,
  tier: z.literal('q1'),
});
const authoredAggregateQueryDefinition = z.strictObject({
  aggregate: authoredQueryAggregateSelection,
  filter: v3PredicateExpressionSchema.optional(),
  kind: z.literal('queryDefinition'),
  lifecycle: z.enum(['active', 'retired']).optional(),
  maximumResultCount: z.literal(1),
  module: CanonicalReferenceSchema,
  parameters: z
    .array(authoredQueryParameterDefinition)
    .max(QUERY_PARAMETER_LIMIT_V3),
  permission: CanonicalReferenceSchema,
  queryId: CanonicalIdSchema,
  queryType: z.literal('aggregate'),
  schemaVersion: v3PlusNodeVersion,
  sourceEntity: CanonicalReferenceSchema,
  tier: z.literal('q1'),
});

const normalizedV3QueryDefinition = z.union([
  normalizedV3RowQueryDefinition,
  normalizedAggregateQueryDefinition,
]);
const authoredV3QueryDefinition = z.union([
  authoredV3RowQueryDefinition,
  authoredAggregateQueryDefinition,
]);

/**
 * v4: the legal-entity query operand.
 *
 * Tenant and environment are ambient trust identity. *Which* legal entities a
 * read consolidates is a business value that changes the answer — scope {A}
 * returns 5 where scope {A,B} returns 12 — so it is a query operand and it is
 * spelled in the query shape. The operand is an ordinary declared query
 * parameter, which is what lets an API caller supply it through the existing
 * two-argument gateway envelope without a new transport.
 *
 * The member is deliberately absent from every v3 shape above: a `strictObject`
 * rejects it there, which is how [ADR-0021]'s rule that adding a spelling to a
 * released version retroactively widens it is enforced rather than promised.
 */
const queryLegalEntityScope = z.strictObject({
  cardinality: z.enum(LEGAL_ENTITY_SCOPE_CONTRACT_V1.admittedCardinalities),
  kind: z.literal('queryLegalEntityScope'),
  operand: z.strictObject({
    kind: z.literal('queryParameterReference'),
    parameterId: CanonicalIdSchema,
    schemaVersion: v4PlusNodeVersion,
  }),
  schemaVersion: v4PlusNodeVersion,
});

/**
 * A scope operand carries legal-entity identity, not a business field value,
 * so it has no `FieldTypeSchema` spelling. Normalization derives this type for
 * exactly the parameter a `queryLegalEntityScope` names.
 */
const legalEntityReferenceParameterType = z.strictObject({
  kind: z.literal('legalEntityReferenceParameterType'),
  schemaVersion: v4PlusNodeVersion,
});
const normalizedV4QueryParameterDefinition =
  authoredQueryParameterDefinition.extend({
    parameterType: z.union([
      ScalarFieldTypeSchema,
      legalEntityReferenceParameterType,
    ]),
  });

// v4 admits parameters on row queries so a Q0 read of an entity-owned family
// can carry the same operand an aggregate does. Without it the four Q0 reads
// over an entity-owned family stay unaskable and release verification has no
// declared contract to probe.
const normalizedV4RowQueryDefinition = normalizedV3RowQueryDefinition.extend({
  legalEntityScope: queryLegalEntityScope.optional(),
  parameters: z
    .array(normalizedV4QueryParameterDefinition)
    .max(QUERY_PARAMETER_LIMIT_V3),
  schemaVersion: v4PlusNodeVersion,
});
const authoredV4RowQueryDefinition = normalizedV4RowQueryDefinition.extend({
  filter: v3PredicateExpressionSchema.optional(),
  lifecycle: z.enum(['active', 'retired']).optional(),
  parameters: z
    .array(authoredQueryParameterDefinition)
    .max(QUERY_PARAMETER_LIMIT_V3)
    .optional(),
  resolveMatchKeys: z.array(resolveMatchKey).optional(),
});
const normalizedV4AggregateQueryDefinition =
  normalizedAggregateQueryDefinition.extend({
    legalEntityScope: queryLegalEntityScope.optional(),
    parameters: z
      .array(normalizedV4QueryParameterDefinition)
      .max(QUERY_PARAMETER_LIMIT_V3),
    schemaVersion: v4PlusNodeVersion,
  });
const authoredV4AggregateQueryDefinition =
  authoredAggregateQueryDefinition.extend({
    legalEntityScope: queryLegalEntityScope.optional(),
    schemaVersion: v4PlusNodeVersion,
  });

const normalizedV4QueryDefinition = z.union([
  normalizedV4RowQueryDefinition,
  normalizedV4AggregateQueryDefinition,
]);
const authoredV4QueryDefinition = z.union([
  authoredV4RowQueryDefinition,
  authoredV4AggregateQueryDefinition,
]);

const operationEffect = z.discriminatedUnion('kind', [
  z.strictObject({
    entity: CanonicalReferenceSchema,
    kind: z.literal('createRecordEffect'),
    schemaVersion: nodeVersion,
  }),
  z.strictObject({
    entity: CanonicalReferenceSchema,
    kind: z.literal('updateRecordEffect'),
    schemaVersion: nodeVersion,
  }),
  z.strictObject({
    entity: CanonicalReferenceSchema,
    kind: z.literal('archiveRecordEffect'),
    // JOB-RIGHT-1: what must outlast a change of another record.
    keeps: KeptRecordsDefinition.optional(),
    schemaVersion: nodeVersion,
  }),
  // LINK-SET-LATER S1 (ADR-0052 §4, amended 2026-12-06): set, change or clear
  // ONE optional link on a record that already exists. Its input is exactly
  // recordId, expectedRevision and target; it is always humanRequired.
  z.strictObject({
    entity: CanonicalReferenceSchema,
    kind: z.literal('setRelationEffect'),
    // LINK-SET-LATER S3: the owner lets it change on a saved record. What
    // rests on it is asked first, and a required link may go to another record.
    later: z.literal(true).optional(),
    relationId: CanonicalIdSchema,
    schemaVersion: nodeVersion,
  }),
  z.strictObject({
    entity: CanonicalReferenceSchema,
    kind: z.literal('restoreRecordEffect'),
    schemaVersion: nodeVersion,
  }),
  z.strictObject({
    entity: CanonicalReferenceSchema,
    kind: z.literal('deleteRecordEffect'),
    schemaVersion: nodeVersion,
  }),
  z.strictObject({
    entity: CanonicalReferenceSchema,
    kind: z.literal('purgeRecordEffect'),
    schemaVersion: nodeVersion,
  }),
  z.strictObject({
    entity: CanonicalReferenceSchema,
    kind: z.literal('destroyRecordEffect'),
    schemaVersion: nodeVersion,
  }),
  z.strictObject({
    kind: z.literal('transitionStateEffect'),
    schemaVersion: nodeVersion,
    transition: CanonicalReferenceSchema,
  }),
  z.strictObject({
    capability: CanonicalReferenceSchema,
    // X30 (X15, X18): the transitions this capability operation performs and
    // the gated fields it writes, with their bound. Absent stays absent, so
    // every existing capability operation keeps its bytes.
    gatedWrites: z
      .array(
        z.strictObject({
          bound: z.enum(['lowerToFact', 'approvedValue']),
          field: CanonicalReferenceSchema,
          kind: z.literal('gatedWrite'),
          schemaVersion: nodeVersion,
        }),
      )
      .min(1)
      .max(32)
      .optional(),
    kind: z.literal('registeredCapabilityEffect'),
    schemaVersion: nodeVersion,
    transitions: z.array(CanonicalReferenceSchema).min(1).max(32).optional(),
  }),
]);
const normalizedOperationDefinition = z.strictObject({
  confirmation: z.enum(['none', 'humanRequired']),
  effect: operationEffect,
  kind: z.literal('operationDefinition'),
  lifecycle: z.enum(['active', 'retired']),
  module: CanonicalReferenceSchema,
  operationId: CanonicalIdSchema,
  permission: CanonicalReferenceSchema,
  precondition: legacyPredicateExpressionSchema,
  readBack: CanonicalReferenceSchema,
  schemaVersion: nodeVersion,
  tier: z.enum(['o0', 'o1']),
});
const authoredOperationDefinition = normalizedOperationDefinition.extend({
  lifecycle: z.enum(['active', 'retired']).optional(),
  precondition: legacyPredicateExpressionSchema.optional(),
});
const normalizedV3OperationDefinition = normalizedOperationDefinition.extend({
  precondition: v3PredicateExpressionSchema,
  schemaVersion: v3PlusNodeVersion,
});
const authoredV3OperationDefinition = normalizedV3OperationDefinition.extend({
  lifecycle: z.enum(['active', 'retired']).optional(),
  precondition: v3PredicateExpressionSchema.optional(),
});

const normalizedPermissionDefinition = z.strictObject({
  action: z.enum([
    'create',
    'read',
    'update',
    'archive',
    'restore',
    'transition',
  ]),
  kind: z.literal('permissionDefinition'),
  label: LabelSchema,
  lifecycle: z.enum(['active', 'retired']),
  permissionId: CanonicalIdSchema,
  resource: CanonicalReferenceSchema,
  schemaVersion: nodeVersion,
  /**
   * LABOUR-COST-1: given by name only. Never part of a role's "all"; the
   * owner seat and a role naming it hold it (permission-by-name.ts).
   */
  byNameOnly: z.literal(true).optional(),
});
const authoredPermissionDefinition = normalizedPermissionDefinition.extend({
  lifecycle: z.enum(['active', 'retired']).optional(),
});

const assertionInvocation = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('queryInvocation'),
    query: CanonicalReferenceSchema,
    schemaVersion: nodeVersion,
  }),
  z.strictObject({
    kind: z.literal('operationInvocation'),
    operation: CanonicalReferenceSchema,
    schemaVersion: nodeVersion,
  }),
]);
const normalizedAssertionDefinition = z.strictObject({
  assertionId: CanonicalIdSchema,
  evidenceKinds: z.array(
    z.enum([
      'structure',
      'provider',
      'userInterface',
      'agent',
      'migration',
      'recovery',
    ]),
  ),
  expectedOutcome: z.enum(['succeeds', 'fails']),
  expectedDiagnosticCode: z
    .string()
    .regex(/^[A-Z][A-Z0-9_]*$/)
    .nullable(),
  invocation: assertionInvocation,
  kind: z.literal('assertionDefinition'),
  lifecycle: z.enum(['active', 'retired']),
  schemaVersion: nodeVersion,
});
const authoredAssertionDefinition = normalizedAssertionDefinition.extend({
  lifecycle: z.enum(['active', 'retired']).optional(),
});

const normalizedStorageMappingDefinition = z.strictObject({
  entity: CanonicalReferenceSchema,
  kind: z.literal('storageMappingDefinition'),
  lifecycle: z.enum(['active', 'retired']),
  promotion: z
    .strictObject({
      capabilityId: z.literal(PROMOTE_STORAGE_CLASS_CAPABILITY_ID),
      invariantVersion: z.literal(
        'northstar.storage-class-promotion-invariant/v1',
      ),
      kind: z.literal('storageClassPromotionReserve'),
      schemaVersion: nodeVersion,
    })
    .optional(),
  schemaVersion: nodeVersion,
  storageClass: z
    .enum(['dedicatedTable', 'generatedTyped'])
    .nullable()
    .optional(),
  storageMappingId: CanonicalIdSchema,
});
const authoredStorageMappingDefinition =
  normalizedStorageMappingDefinition.extend({
    lifecycle: z.enum(['active', 'retired']).optional(),
  });

const normalizedCapabilityRequirement = z.strictObject({
  capabilityId: CanonicalIdSchema,
  capabilityVersion: positiveVersion,
  declaredEffects: z
    .array(z.enum(['read', 'recordMutation', 'appendFact', 'externalEffect']))
    .min(1),
  kind: z.literal('capabilityRequirement'),
  lifecycle: z.enum(['active', 'retired']),
  requiredProjections: z
    .array(
      z.enum([
        'storage',
        'policy',
        'query',
        'operation',
        'surface',
        'agent',
        'reporting',
        'verification',
      ]),
    )
    .min(1),
  schemaVersion: nodeVersion,
  supportStatus: z.enum(['supported', 'preview', 'planned', 'unsupported']),
});
const authoredCapabilityRequirement = normalizedCapabilityRequirement.extend({
  lifecycle: z.enum(['active', 'retired']).optional(),
});

const legacyNormalizedShape = {
  assertions: z.array(normalizedAssertionDefinition),
  canonicalizationProfileVersion: z.literal(CANONICALIZATION_PROFILE_VERSION),
  capabilityRequirements: z.array(normalizedCapabilityRequirement),
  entities: z.array(normalizedEntityDefinition),
  fields: z.array(normalizedFieldDefinition),
  hashAlgorithm: z.literal(CONTENT_HASH_ALGORITHM),
  kind: z.literal('applicationPackageRevision'),
  languageVersion: legacyNodeVersion,
  modules: z.array(normalizedModuleDefinition),
  normalizationProfileVersion: z.enum(SUPPORTED_NORMALIZATION_PROFILE_VERSIONS),
  operations: z.array(normalizedOperationDefinition),
  package: normalizedPackageDefinition,
  permissions: z.array(normalizedPermissionDefinition),
  queries: z.array(normalizedRowQueryDefinition),
  relations: z.array(normalizedRelationDefinition),
  schemaVersion: nodeVersion,
  stateMachines: z.array(normalizedStateMachineDefinition),
  storageMappings: z.array(normalizedStorageMappingDefinition),
  surfaces: z.array(normalizedSurfaceDefinition),
} as const;

const v3NormalizedShape = {
  ...legacyNormalizedShape,
  fields: z.array(normalizedV3FieldDefinition),
  // The collection is the v3 closed-set reservation. Row 4d owns its element
  // spelling, so 4b deliberately admits no impact-analysis content.
  impactAnalyses: z.tuple([]),
  languageVersion: v3NodeVersion,
  operations: z.array(normalizedV3OperationDefinition),
  queries: z.array(normalizedV3QueryDefinition),
} as const;

// v4 adds no family collection. It changes exactly one family's element shape,
// so a v4 package that declares no legal-entity scope is byte-identical to the
// same package at v3 apart from its version strings.
const v4NormalizedShape = {
  ...v3NormalizedShape,
  languageVersion: v4NodeVersion,
  queries: z.array(normalizedV4QueryDefinition),
} as const;

const LegacyNormalizedApplicationPackageSchema = z.strictObject(
  legacyNormalizedShape,
);
// v5 adds no family collection and changes no element shape. It changes what
// normalization DERIVES: each state machine's state field is materialized as
// an ordinary enumeration field on its entity (ADR-0050). The authored surface
// is untouched, which is why the cut moves no recorded release root -- only a
// package that declares a state machine normalizes differently, and no
// first-party module declares one.
const v5NormalizedShape = {
  ...v4NormalizedShape,
  languageVersion: v5NodeVersion,
} as const;

/**
 * A query a read model reads through. Absent `required` means the read model
 * cannot answer without it, so every existing declaration stays mandatory.
 * `required: false` declares that the provider still answers, with the
 * dependent results left empty, when the reader may not run that query.
 * `true` is never spelled, so a mandatory dependency keeps exactly one
 * encoding. Optional v6 key (ADR-0047 §7).
 */
export const QueryReadModelDependencySchema = compositionReference(
  'queryReference',
).extend({ required: z.literal(false).optional() });
export const QueryReadModelSchema = z.strictObject({
  capability: compositionReference('capabilityReference'),
  binding: CanonicalIdSchema,
  queries: z.record(z.string().min(1), QueryReadModelDependencySchema),
  resultFields: z.record(z.string().min(1), CanonicalIdSchema),
});
export type QueryReadModel = z.infer<typeof QueryReadModelSchema>;
/**
 * A document number the server assigns when the record is created: the next
 * value of one named sequence per tenant and environment, `PREFIX-000001`.
 * The field leaves every operation's writable inputs, so a typed number is
 * refused and an assigned one never changes; its unique business key keeps
 * an archived record's number reserved. Optional v6 key (ADR-0047 §7).
 */
export const FieldNumberingSchema = z.strictObject({
  kind: z.literal('documentSequence'),
  sequenceId: CanonicalIdSchema,
  prefix: z.string().regex(/^[A-Z][A-Z0-9]{0,7}$/u),
  minimumDigits: z.int().min(1).max(12),
  start: z.int().min(1).max(1_000_000_000),
  /**
   * OPEN-ITEM-1: assign the number when a declared open-item issue moves the
   * record across this transition, not on create. Absent, a create assigns it
   * as before. The field is then optional, carries no business key, and
   * leaves every input.
   */
  assignOn: z.strictObject({ transitionId: CanonicalIdSchema }).optional(),
  /**
   * The series one number counts in: every record of the tenant, or each
   * company apart. Absent, the first-party create-time sequence, counted over
   * the tenant. An issue-assigned number is counted per company. NUMBER-OWN-1:
   * a create-time number that names its scope is an owner's own.
   */
  scope: z.enum(['tenant', 'legalEntity']).optional(),
  /**
   * SMALL-GAPS-275: the actions that give the number, each time one of them is
   * made; a create gives none. Any other action leaves the number as it is.
   */
  onMoves: z.array(CanonicalIdSchema).min(1).max(8).optional(),
  /**
   * NUMBER-OWN-1: records without a number may get one by a press on their
   * list, in the order they were made. Absent, they stay without. Only a
   * create-time number that names its scope declares it.
   */
  earlier: z.literal('inOrder').optional(),
  /**
   * NUMBER-OWN-1: how many values stood in the field in another form when the
   * change was drafted, for whoever approves it. Nothing else reads it.
   */
  notCounted: z.int().min(1).optional(),
});
export type FieldNumbering = z.infer<typeof FieldNumberingSchema>;
/**
 * The words a command renders with (for example "Confirm" for an operation
 * whose stable id ends in `_release`). Presentation only: the id, permission,
 * precondition and effect are unchanged. Optional v6 key (ADR-0047 §7); absent,
 * the renderer derives a label from the id as before.
 */
const operationLabel = LabelSchema.optional();
// X30-APPROVAL-BLOCK (X6): an update operation whose change, while the
// header's lifecycle is in one of `whileIn`, is applied only by a decision on
// the staged operation. Absent stays absent, so no existing byte moves.
const changeApprovalDefinition = z.strictObject({
  approver: ApprovalApproverSchema.optional(),
  decider: CanonicalReferenceSchema,
  kind: z.literal('changeApproval'),
  requesterMayDecide: z.boolean().optional(),
  schemaVersion: nodeVersion,
  whileIn: z.array(CanonicalReferenceSchema).min(1).max(32),
});
// X5-DOCGEN-3b: a first-party module admits its own create as a Raise target
// by declaring, on that create, the header and line fields a button may fill
// (an allow-list) and the fields the server stamps with the press instant.
// Read by the document-generation binder only; never projected.
// BUILTIN-LINKS-2 (review S1): a line table's quantity, the item it counts
// and the unit it is counted in: a stored unit field of the line, or the
// item's own (base) unit read from the item. A button never copies the
// number without its unit (document-generation.ts `lineQuantityProblem`).
const lineQuantity = z.strictObject({
  fieldId: CanonicalIdSchema,
  itemFieldId: CanonicalIdSchema,
  unit: z.union([
    z.strictObject({ fieldId: CanonicalIdSchema }),
    z.strictObject({ itemBaseUnitFieldId: CanonicalIdSchema }),
  ]),
});
const generationTarget = z.strictObject({
  fields: z.array(CanonicalIdSchema).min(1).max(32),
  lines: z
    .strictObject({
      relation: CanonicalIdSchema,
      fields: z.array(CanonicalIdSchema).min(1).max(32),
      quantity: lineQuantity.optional(),
    })
    .optional(),
  stamp: z.array(CanonicalIdSchema).min(1).max(4).optional(),
});
// BUILTIN-LINKS-2 (review S1): a first-party module admits its record type
// as the SOURCE of a Raise by declaring, on its own get, what a button must
// know to read its lines: the line table and its quantity. Read by the
// document-generation binder only; never projected.
const generationSource = z.strictObject({
  lines: z
    .strictObject({ relation: CanonicalIdSchema, quantity: lineQuantity })
    .optional(),
});
// One posting binding per operation. The strict authored and normalized schemas
// must reject a second writer binding, including on retained document posts.
const normalizedV6OperationDefinition = normalizedV3OperationDefinition.extend({
  label: operationLabel,
  booking: BookingOperationBinding.optional(),
  changeApproval: changeApprovalDefinition.optional(),
  stagedChangeWriter: compositionReference('operationReference').optional(),
  custody: CustodyBinding.optional(),
  // DOCUMENT-POSTING: the general document-posting binding (slice 1).
  stockBinding: StockAccountingBinding.optional(),
  documentPosting: DocumentPostingBinding.optional(),
  // PARTS-FROM-STOCK: the "Lines take stock" binding on a Take draft.
  lineStock: LineStockBinding.optional(),
  orderAction: OrderActionBinding.optional(),
  // BOM-3a: "Lines can contain another list" on the lines' create.
  structure: StructureBinding.optional(),
  // TIME-CLOCK: a Clock in or Clock out of one time block.
  timeClock: TimeClockOperationBinding.optional(),
  // WORK-LOG: the Add log entry of one work-log block.
  workLog: WorkLogOperationBinding.optional(),
  // FREIGHT-COST-1: add a bill's cost to stock, or undo it.
  stockCost: StockCostBinding.optional(),
  // MADE-COST-1: what a record cost goes to its waiting account, or back.
  gatheredCost: GatheredCostBinding.optional(),
  // GREEN-TAG-1: the record this confirmed step also opens.
  opens: OpenedRecordDefinition.optional(),
  generationTarget: generationTarget.optional(),
});
const authoredV6OperationDefinition = authoredV3OperationDefinition.extend({
  label: operationLabel,
  booking: BookingOperationBinding.optional(),
  changeApproval: changeApprovalDefinition.optional(),
  stagedChangeWriter: compositionReference('operationReference').optional(),
  custody: CustodyBinding.optional(),
  stockBinding: StockAccountingBinding.optional(),
  documentPosting: DocumentPostingBinding.optional(),
  // PARTS-FROM-STOCK: the "Lines take stock" binding on a Take draft.
  lineStock: LineStockBinding.optional(),
  orderAction: OrderActionBinding.optional(),
  // BOM-3a: "Lines can contain another list" on the lines' create.
  structure: StructureBinding.optional(),
  // TIME-CLOCK: a Clock in or Clock out of one time block.
  timeClock: TimeClockOperationBinding.optional(),
  // WORK-LOG: the Add log entry of one work-log block.
  workLog: WorkLogOperationBinding.optional(),
  // FREIGHT-COST-1: add a bill's cost to stock, or undo it.
  stockCost: StockCostBinding.optional(),
  // MADE-COST-1: what a record cost goes to its waiting account, or back.
  gatheredCost: GatheredCostBinding.optional(),
  // GREEN-TAG-1: the record this confirmed step also opens.
  opens: OpenedRecordDefinition.optional(),
  generationTarget: generationTarget.optional(),
});
// A whole settings record, or one policy field, can require the person's yes.
const assistantConfirmation = {
  requiresAssistantConfirmation: z.literal(true).optional(),
};
// PRICE-LIST-ANY-1: it tells the value of this other field of its record type:
// whoever may not see that one does not see this one either (`role-reads.ts`).
const sameAmount = { tellsFieldId: CanonicalIdSchema.optional() };
const normalizedV6FieldDefinition = normalizedV3FieldDefinition.extend({
  ...olderMayLack,
  fieldType: FieldTypeSchema,
  ...assistantConfirmation,
  ...sameAmount,
  businessKey: scopedBusinessKey,
  numbering: FieldNumberingSchema.optional(),
});
const authoredV6FieldDefinition = authoredV3FieldDefinition.extend({
  ...olderMayLack,
  fieldType: FieldTypeSchema,
  ...assistantConfirmation,
  ...sameAmount,
  businessKey: scopedBusinessKey,
  numbering: FieldNumberingSchema.optional(),
});
const companyOwnership = z.enum(['entityOwned', 'tenantShared']).optional();
const reportSource = z
  .strictObject({
    version: z.literal('report-source/v1'),
    amounts: z
      .array(
        z.strictObject({
          fieldId: CanonicalIdSchema,
          currency: ReportCurrencyBindingSchema,
        }),
      )
      .min(1)
      .optional(),
    dates: z
      .array(
        z.strictObject({
          fieldId: CanonicalIdSchema,
          basis: z.enum(['civilDate', 'instant']),
        }),
      )
      .min(1)
      .optional(),
  })
  .refine(
    (source) => source.amounts !== undefined || source.dates !== undefined,
  );
export type ReportSource = z.infer<typeof reportSource>;
const entityAccess = {
  accountLinkTarget: z
    .strictObject({
      eligibility: z
        .strictObject({
          relationId: CanonicalIdSchema,
          filters: z
            .array(
              z.strictObject({
                fieldId: CanonicalIdSchema,
                value: CanonicalIdSchema,
              }),
            )
            .min(1)
            .max(16),
        })
        .optional(),
    })
    .optional(),
  reportSource: reportSource.optional(),
  ...assistantConfirmation,
  companyOwnership,
  companyAccessIndex: z.literal(COMPANY_ACCESS_INDEX).optional(),
};
function validCompanyAccess(entity: {
  companyOwnership?: string | undefined;
  companyAccessIndex?: string | undefined;
}) {
  return (
    !entity.companyAccessIndex || entity.companyOwnership === 'entityOwned'
  );
}
const normalizedV6EntityDefinition = normalizedEntityDefinition
  .extend(entityAccess)
  .refine(
    validCompanyAccess,
    'A company access index requires company ownership.',
  );
const authoredV6EntityDefinition = authoredEntityDefinition
  .extend(entityAccess)
  .refine(
    validCompanyAccess,
    'A company access index requires company ownership.',
  );
// A list query may declare the most rows one export statement returns. It is a
// query property, not a screen one, because the agent path reads the query.
const exportMaximumResultCount = z.int().min(1).max(10_000).optional();
const listSumFields = z.array(CanonicalIdSchema).min(1).max(8).optional();
const normalizedV6QueryDefinition = z.union([
  normalizedV4RowQueryDefinition.extend({
    tier: z.enum(['q0', 'q1', 'q2']),
    readModel: QueryReadModelSchema.optional(),
    exportMaximumResultCount,
    listSumFields,
    generationSource: generationSource.optional(),
  }),
  normalizedV4AggregateQueryDefinition,
]);
const authoredV6QueryDefinition = z.union([
  authoredV4RowQueryDefinition.extend({
    tier: z.enum(['q0', 'q1', 'q2']),
    readModel: QueryReadModelSchema.optional(),
    exportMaximumResultCount,
    listSumFields,
    generationSource: generationSource.optional(),
  }),
  authoredV4AggregateQueryDefinition,
]);

export function isNarrowableOperationId(operationId: string): boolean {
  return !/:operation\.(?:customize|customization)[._-](?:approve|activate|rollback)(?:$|[._-])/u.test(
    operationId,
  );
}

export const OperationRoleKeySchema = z
  .string()
  .min(1)
  .max(128)
  .refine((key) => key.trim().length > 0, 'Choose a nonblank role key');

export const OperationRoleNarrowingSchema = z.strictObject({
  operationId: CanonicalIdSchema.refine(isNarrowableOperationId, {
    message: 'Customize approval, activation and rollback cannot be restricted',
  }),
  roleKey: OperationRoleKeySchema,
  /** LINES-FOLLOW-1: on the action that edits lines: the role keeps it, for
   * the lines it made itself (`own-lines.ts`). */
  own: z.literal(true).optional(),
});
export type OperationRoleNarrowing = z.infer<
  typeof OperationRoleNarrowingSchema
>;

const operationRoleNarrowings = z
  .array(OperationRoleNarrowingSchema)
  .min(1)
  .max(128)
  .optional();

export const FormulaValidationRuleDefinitionSchema =
  formulaValidationRuleSchema(
    {
      canonicalId: CanonicalIdSchema,
      currencyCode: CurrencyCodeSchema,
      date: IsoDateValueSchema,
      decimal: CanonicalSignedDecimalStringSchema,
      integer: CanonicalIntegerStringSchema,
    },
    AskedWhenSchema,
  );
/** The same language without a formula (`validationPredicateSchema`). */
export const ValidationPredicateDefinitionSchema = validationPredicateSchema({
  canonicalId: CanonicalIdSchema,
  currencyCode: CurrencyCodeSchema,
  date: IsoDateValueSchema,
  decimal: CanonicalSignedDecimalStringSchema,
  integer: CanonicalIntegerStringSchema,
});

export const CalculatedDisplayFieldDefinitionSchema =
  calculatedDisplayFieldSchema(
    CanonicalIdSchema,
    LabelSchema,
    CanonicalSignedDecimalStringSchema,
    CurrencyCodeSchema,
  );

const calculatedDisplayFields = z
  .array(CalculatedDisplayFieldDefinitionSchema)
  .min(1)
  .max(128)
  .optional();

// ADR-0094: derived stored decimals, line rollups and create-only fields.
const lineTotals = lineTotalsSchemas(
  CanonicalIdSchema,
  LabelSchema,
  CanonicalSignedDecimalStringSchema,
  // G13: an aggregate's filter is the validation language over the child.
  ValidationPredicateDefinitionSchema,
);

// OPEN-ITEM-1: the open-item role and its application type.
const costObjects = z
  .array(z.strictObject({ entityId: CanonicalIdSchema }))
  .min(1)
  .max(64)
  .optional();
// ME-3a: tenant-declared ledger dimension kinds beside X21's cost objects.
// At most four kinds per release, the cost-object kind included.
const ledgerDimensions = z
  .array(
    z.strictObject({
      dimensionId: z
        .string()
        .regex(/^[a-z][A-Za-z0-9]{0,63}$/u)
        .refine((id) => id !== 'costObject'),
      entityId: CanonicalIdSchema,
      /** SHOP-RESULT-1A: what the company calls this kind, in its own words. */
      label: LabelSchema.optional(),
      /** SHOP-RESULT-2: the links that give it to goods sold, used, counted
       * or scrapped, sorted: of a stock document's lines, of the document, of
       * the record the goods are for, and of the place they lie at. */
      goodsLinks: z.array(CanonicalIdSchema).min(1).max(32).optional(),
      /** ONE-SHOP-ROLE-1: the link by which one of them names its person, who
       * reads its result alone where a role allows it. */
      personLink: CanonicalIdSchema.optional(),
    }),
  )
  .min(1)
  .max(3)
  // Two kinds never share one dimension ID (the writer keys a kind on both).
  .refine(
    (kinds) => new Set(kinds.map((k) => k.dimensionId)).size === kinds.length,
    { message: 'ledgerDimensions: one kind per dimension ID' },
  )
  .optional();
const openItems = openItemSchemas(CanonicalIdSchema);
// TAX-2: document tax on a type with an issuing role.
const documentTaxes = documentTaxSchemas(CanonicalIdSchema);
// P2P-1: how an issued document's lines match its order and delivery lines.
const documentMatches = documentMatchSchemas(CanonicalIdSchema);
// X5-DOCGEN: one record raises another (declared generations).
const documentGenerations = documentGenerationSchemas(CanonicalIdSchema);
const dueAgain = dueAgainSchemas(CanonicalIdSchema);
const recordFollowers = recordFollowerSchemas(CanonicalIdSchema);
// SMALL-GAPS-271: what is ordered for a record beside its posted cost.
const orderedCosts = orderedCostSchemas(CanonicalIdSchema);
const firstPages = {
  ...firstPageSchemas(CanonicalIdSchema),
  // PAGES-1: pages of the company's own beside them.
  ...ownPageSchemas(CanonicalIdSchema),
};
// OUTSIDE-1: what somebody outside the company may be shown of a record type.
const outsideViews = {
  ...outsideViewSchemas(CanonicalIdSchema),
  ...outsidePageSchemas(CanonicalIdSchema),
  ...outsideFormSchemas(CanonicalIdSchema),
  // and, beside it, how long what they gave is kept.
  ...erasingSchemas(CanonicalIdSchema),
};
const menuCounts = {
  ...menuCountSchemas(CanonicalIdSchema),
  // ARRANGE-MENU-1: and where its entries stand.
  ...ownMenuSchemas(CanonicalIdSchema, NavigationIconSchema),
};
const stepDeadlines = {
  ...stepDeadlineSchemas(CanonicalIdSchema),
  // ROUTES-3: work that is at a place, and what may stand on what.
  ...placePlanSchemas(CanonicalIdSchema),
};
// HISTORY-1: the record types whose page lists its changes.
const changeHistory = {
  ...changeHistorySchemas(CanonicalIdSchema),
  // ASKED-SHORT-1: of which types what was not to be had is kept.
  ...askedShortSchemas(CanonicalIdSchema),
  ...farDatesSchemas(CanonicalIdSchema),
  ...amountMatchingSchemas,
  ...rowRuleSchemas,
};
// IMPORT-FILE-1: the record types whose list takes a file of records.
const fileImport = fileImportSchemas(CanonicalIdSchema);
// SCAN-1: the record types whose records can have codes.
const recordCodes = recordCodeSchemas(CanonicalIdSchema);
// EXPLAIN-1: what a company calls worth a look.
const oddRules = oddRuleSchemas(CanonicalIdSchema);
// COPY-RECORD-1: what a record takes along into a new one.
const recordCopies = recordCopySchemas(CanonicalIdSchema);
// PARTNER-CODES-1: the record types whose rows are the codes of a partner.
const partnerCodes = partnerCodeSchemas(CanonicalIdSchema);
// OTHER-NAMES-1: the record types whose rows are other names, or words.
const otherNames = otherNameSchemas(CanonicalIdSchema);
// RECORD-TREE-1: the links by which records stand in a tree.
const recordTrees = recordTreeSchemas(CanonicalIdSchema);
// NEW-BESIDE-1: the record types people may add from a form that links to them.
const newBeside = newBesideSchemas(CanonicalIdSchema);
const readyBefore = readyBeforeSchemas(CanonicalIdSchema);
// BUDGET-CHARTS-1: the owner-built type a company calls its budget.
const companyBudget = companyBudgetSchemas(CanonicalIdSchema);
// BOOKS-MONTH-1: which parts of the monthly books a company added.
const monthlyBooks = {
  ...monthlyBookSchemas(CanonicalIdSchema),
  // ACCRUE-1: what comes every month, so that it is missed when it does not.
  ...noBillYetSchemas(CanonicalIdSchema),
};
// BOOKS-PARTS-1: the pages and statements of engines' parts that are placed.
const placedThings = placedThingSchemas(CanonicalIdSchema);
// PARTS-1: the boxes and answers a company put away with a part.
const partsAway = partsAwaySchemas(CanonicalIdSchema);
const readySets = readySetSchemas(CanonicalIdSchema);
// INTERCO-BILL-1: which bill type an invoice becomes in our other companies.
const ownCompanyBills = ownCompanyBillSchemas(CanonicalIdSchema);
// PRICES-HOME-1: how the catalog prices a line, where no document says it.
const catalogPricing = catalogPricingSchemas(CanonicalIdSchema);
// SEND-MAIL-1: which documents can be sent by email.
const documentEmails = documentEmailSchemas(CanonicalIdSchema);
// POSTING-RULES-1: universal posting rules for owner-built documents.
const postingRules = postingRuleSchemas(CanonicalIdSchema);

const formulaRules = z
  .array(FormulaValidationRuleDefinitionSchema)
  .min(1)
  .max(128)
  .optional();

export const DocumentContentTypeV1Schema = z.enum(DOCUMENT_CONTENT_TYPES);

export const DocumentFilesFieldDefinitionSchema = z.strictObject({
  schemaVersion: z.literal('v6'),
  type: z.literal('files'),
  entityId: CanonicalIdSchema,
  fieldId: CanonicalIdSchema,
  label: z.string().trim().min(1).max(80),
  maxCount: z.number().int().min(1).max(20),
  required: z.boolean(),
  allowedCategoryIds: z.array(CanonicalIdSchema).max(20),
});

// X14 slice 4a-1 signature slot: inline consent, a generated template as the
// exact bytes, one contact signer and no completion effect. The compiler
// refuses more than one signer ("not yet", 4b).
const signatureLabel = z.string().trim().min(1).max(80);
export {
  ConsentLocaleSchema,
  ConsentRevisionSchema,
  ConsentTextSchema,
  ConsentTitleSchema,
};
// SIGN-SLOT-CUSTOMIZE S1: the one spelling of a retired document field. Only
// the signature arm carries it in this vertical; absent means active, so the
// bytes of existing releases do not change.
export const DocumentFieldLifecycleSchema = z.literal('retired');
export const DocumentSignatureFieldDefinitionSchema = z.strictObject({
  schemaVersion: z.literal('v6'),
  type: z.literal('signature'),
  entityId: CanonicalIdSchema,
  fieldId: CanonicalIdSchema,
  label: signatureLabel,
  lifecycle: DocumentFieldLifecycleSchema.optional(),
  source: z.strictObject({
    kind: z.literal('template'),
    templateId: CanonicalIdSchema,
  }),
  consent: z.strictObject({
    consentId: CanonicalIdSchema,
    revision: ConsentRevisionSchema,
    locale: ConsentLocaleSchema,
    title: ConsentTitleSchema,
    text: ConsentTextSchema,
  }),
  order: z.enum(['sequential', 'any']),
  signers: z
    .array(
      z.strictObject({
        position: z.number().int().min(1).max(4),
        roleId: CanonicalIdSchema,
        label: signatureLabel,
        party: z.strictObject({
          kind: z.literal('contact'),
          relationId: CanonicalIdSchema,
        }),
        capacityLabel: signatureLabel,
      }),
    )
    .min(1)
    .max(4),
  completion: z.strictObject({ kind: z.literal('none') }),
});

export const DocumentFieldDefinitionSchema = z.discriminatedUnion('type', [
  DocumentFilesFieldDefinitionSchema,
  DocumentSignatureFieldDefinitionSchema,
]);
export type DocumentFilesFieldDefinition = z.infer<
  typeof DocumentFilesFieldDefinitionSchema
>;
export type DocumentSignatureFieldDefinition = z.infer<
  typeof DocumentSignatureFieldDefinitionSchema
>;

export const DocumentCategoryDefinitionSchema = z.strictObject({
  schemaVersion: z.literal('v6'),
  categoryId: CanonicalIdSchema,
  entityId: CanonicalIdSchema,
  fieldId: CanonicalIdSchema,
  label: z.string().trim().min(1).max(80),
  contentTypes: z.array(DocumentContentTypeV1Schema).min(1).max(7),
  maxBytes: z.number().int().min(1).max(DOCUMENT_BLOB_MAX_BYTES),
  maxCount: z.number().int().min(1).max(20),
  required: z.boolean(),
  retentionClass: CanonicalIdSchema,
  // X14 slice 2: a customer category admits uploads through a named contact's
  // Submit files request. Staff disclosure of its versions is not implied.
  visibility: z.enum(['internal', 'customer']),
  documentExpiryDate: IsoDateValueSchema.nullable(),
});

const documentFields = z
  .array(DocumentFieldDefinitionSchema)
  .min(1)
  .max(128)
  .optional();
const documentCategories = z
  .array(DocumentCategoryDefinitionSchema)
  .min(1)
  .max(128)
  .optional();

const customerLinks = z
  .array(CustomerLinkDefinitionSchema)
  .min(1)
  .max(128)
  .optional();
const documentTemplateRevisions = z
  .array(DocumentTemplateRevisionSchema)
  .min(1)
  .max(128)
  .optional();
const documentTemplatePointers = z
  .array(DocumentTemplatePointerSchema)
  .min(1)
  .max(128)
  .optional();

export const DocumentsProjectionSchema = z
  .strictObject({
    kind: z.literal('documentsPayload'),
    contactTasks: z.array(ContactTaskSchema).min(1).max(128).optional(),
    customerLinks,
    schemaVersion: z.literal(DOCUMENTS_PAYLOAD_VERSION),
    fields: z.array(DocumentFieldDefinitionSchema).max(128),
    templates: z
      .strictObject({
        revisions: z.array(DocumentTemplateRevisionSchema).min(1).max(128),
        pointers: z.array(DocumentTemplatePointerSchema).min(1).max(128),
      })
      .optional(),
    categories: z.array(DocumentCategoryDefinitionSchema).max(128),
    // BOOKED-STAGES-1: a document to sign that is made only in the stages the
    // waiting action leaves, because the owner locked them. Absent otherwise.
    signingStages: z
      .array(
        z.strictObject({
          templateId: CanonicalIdSchema,
          stateFieldId: CanonicalIdSchema,
          states: z
            .array(
              z.strictObject({
                stateId: CanonicalIdSchema,
                label: LabelSchema,
              }),
            )
            .min(1),
        }),
      )
      .min(1)
      .max(128)
      .optional(),
    bindings: z
      .array(
        z.strictObject({
          entityId: CanonicalIdSchema,
          queryId: CanonicalIdSchema,
          attachPermissionId: CanonicalIdSchema,
          attachOperationId: CanonicalIdSchema,
          generateOperationId: CanonicalIdSchema.optional(),
          surfaceIds: z.array(CanonicalIdSchema).min(1),
        }),
      )
      .max(128),
  })
  .refine(
    (value) =>
      value.templates || (value.fields.length > 0 && value.bindings.length > 0),
  );

const workflowDigest = z.string().regex(/^[a-f0-9]{64}$/u);
const workflowGrantIds = z
  .array(CanonicalIdSchema)
  .max(32)
  .refine(
    (ids) => new Set(ids).size === ids.length,
    'Workflow grants must be unique',
  );
/**
 * ADR-0073 A1. The receipt trigger stays the bare string, byte for byte. Each
 * general member is a strict, add-only object keyed by `kind` and pinned to its
 * own `triggerVersion`; it persists only the author's choice by stable ID. (A
 * node's `schemaVersion` is the package language version, CANON_VERSION_MIXED,
 * so the member's own version cannot reuse that key.)
 */
export const RecordCreatedTriggerSchema = z.strictObject({
  kind: z.literal('recordCreated'),
  triggerVersion: z.literal('v1'),
  recordTypeId: CanonicalIdSchema,
});
/**
 * ADR-0073 A1 lifecycle member (WORKFLOW-3 s1): a record of the type entering
 * `toStateId`, optionally only from `fromStateId`. Admission (compiler
 * workflows.ts) requires a declared machine every transition of which a
 * generic transition operation performs, so its governed writer names each
 * move; a machine any other writer moves is refused by name.
 */
export const RecordTransitionedTriggerSchema = z.strictObject({
  kind: z.literal('recordTransitioned'),
  triggerVersion: z.literal('v1'),
  recordTypeId: CanonicalIdSchema,
  toStateId: CanonicalIdSchema,
  fromStateId: CanonicalIdSchema.optional(),
});
/**
 * ADR-0073 A1 engine-fact member (WORKFLOW-3 s1b): a fact an engine declares
 * (engine-facts.ts) changing to `toValueId` on a subject owned by a record of
 * `recordTypeId`, optionally only from `fromValueId`. Admission (compiler
 * workflows.ts) requires an active engine binding of the release to declare
 * the fact on that owner type, and refuses a value any timer move enters.
 */
export const EngineFactChangedTriggerSchema = z.strictObject({
  kind: z.literal('engineFactChanged'),
  triggerVersion: z.literal('v1'),
  factId: CanonicalIdSchema,
  recordTypeId: CanonicalIdSchema,
  toValueId: CanonicalIdSchema,
  fromValueId: CanonicalIdSchema.optional(),
});
/**
 * ADR-0073 A1 schedule member (X4-DATE-TRIGGERS): the instant a record's date
 * or date-time field, moved by `offset`, arrives. `fieldContract` pins the
 * logical type and zone source the author saw; admission (compiler
 * workflows.ts) requires the field's current contract to equal it. `at` is
 * exactly amount 0, so "on the date" has one spelling. Whole civil days are
 * 0-366; hours and minutes (date-time fields only) are 0-8,784. Working days
 * and interval fields are named gaps.
 */
export const ScheduledOnFieldTriggerSchema = z
  .strictObject({
    kind: z.literal('scheduledOnField'),
    triggerVersion: z.literal('v1'),
    recordTypeId: CanonicalIdSchema,
    fieldId: CanonicalIdSchema,
    fieldContract: z.strictObject({
      logicalType: z.enum(['date', 'dateTime']),
      zoneSource: z.enum(DATE_TIME_ZONE_SOURCES),
    }),
    offset: z.strictObject({
      direction: z.enum(['before', 'at', 'after']),
      amount: z.int().min(0).max(8784),
      unit: z.enum(['civilDays', 'hours', 'minutes']),
    }),
  })
  .refine(
    ({ offset }) => (offset.direction === 'at') === (offset.amount === 0),
    'a schedule offset is "at" exactly when its amount is 0',
  )
  .refine(
    ({ offset }) => offset.unit !== 'civilDays' || offset.amount <= 366,
    'a civil-day offset is at most 366 days',
  )
  .refine(
    ({ fieldContract, offset }) =>
      fieldContract.logicalType === 'dateTime' || offset.unit === 'civilDays',
    'a date field moves by whole civil days only',
  )
  .refine(
    ({ fieldContract }) =>
      fieldContract.logicalType === 'dateTime' ||
      fieldContract.zoneSource === 'companyBusinessCalendar',
    "a date field's day is the owning company's business day",
  );
/**
 * ADR-0073 A1 condition member (X4-CONDITION-TRIGGERS): a workflow starts
 * when `condition`, a v6 validation predicate over the record's own stored
 * fields (field vs literal or field vs field), turns from not-true to true in
 * a committed write. `once` starts at most one run per record; with
 * `eachTimeTurnsTrue` each later committed not-true -> true step starts one
 * more. Admission (compiler workflows.ts) types the predicate with the
 * validation compiler and refuses relation paths, the business date and any
 * operand whose truth can change without a row revision.
 */
const [conditionRequiredSchema, conditionComparisonSchema] = (
  ValidationPredicateDefinitionSchema as unknown as {
    readonly options: readonly [
      z.ZodObject<z.ZodRawShape>,
      z.ZodObject<z.ZodRawShape>,
      ...z.ZodType[],
    ];
  }
).options;
/** A condition nests at most this deep (v1; the drafter's tool states it). */
export const CONDITION_PREDICATE_DEPTH = 3;
/**
 * The validation language's own `required` and `comparison` nodes, composed
 * with `not`, `all` and `any` at most CONDITION_PREDICATE_DEPTH deep, so the
 * member's schema (and the drafting tool generated from it) stays small.
 */
function conditionPredicateSchema(
  depth: number,
): z.ZodType<ValidationPredicate> {
  if (depth === CONDITION_PREDICATE_DEPTH)
    return z.discriminatedUnion('kind', [
      conditionRequiredSchema,
      conditionComparisonSchema,
    ]) as unknown as z.ZodType<ValidationPredicate>;
  const child = conditionPredicateSchema(depth + 1);
  const schemaVersion = z.literal('v6');
  const terms = z.array(child).min(1).max(8);
  return z.discriminatedUnion('kind', [
    conditionRequiredSchema,
    conditionComparisonSchema,
    z.strictObject({ kind: z.literal('not'), schemaVersion, term: child }),
    z.strictObject({ kind: z.literal('all'), schemaVersion, terms }),
    z.strictObject({ kind: z.literal('any'), schemaVersion, terms }),
  ]) as unknown as z.ZodType<ValidationPredicate>;
}
/** The condition member's predicate (one instance: generators may name it). */
export const ConditionPredicateSchema = conditionPredicateSchema(1);
export const ConditionOnRecordTriggerSchema = z.strictObject({
  kind: z.literal('conditionOnRecord'),
  triggerVersion: z.literal('v1'),
  recordTypeId: CanonicalIdSchema,
  condition: ConditionPredicateSchema,
  rearm: z.enum(['once', 'eachTimeTurnsTrue']),
});
/**
 * START-1: a clock of the company starts it. WHEN is no part of the release: it
 * is a row of the shared schedule store that names this workflow, which a person
 * makes, changes, pauses and ends without a new version (ADR-0073). The member
 * only says that a clock may. With `each` it starts one run for every record
 * that a saved view of the type finds at that moment: `once` for a record ever,
 * or each time the clock finds it.
 */
export const ClockTriggerSchema = z.strictObject({
  kind: z.literal('clock'),
  triggerVersion: z.literal('v1'),
  each: z
    .strictObject({
      recordTypeId: CanonicalIdSchema,
      viewId: CanonicalIdSchema,
      again: z.enum(['once', 'eachTime']),
    })
    .optional(),
});
const mailWords = z
  .array(z.string().trim().min(1).max(200))
  .min(1)
  .max(20)
  .optional();
/**
 * MAIL-2: an email that comes to a mailbox of the company starts it, once. AT
 * WHICH mailbox is no part of the release: it is a row of the shared schedule
 * store, as a clock is. The conditions are, and each has to hold; `takes` names
 * what starts it although nobody vouches for the email, and is read by whoever
 * approves it.
 */
export const MAIL_TAKES = [
  'failedCheck',
  'notChecked',
  'automatic',
  'own',
] as const;
export const MailTriggerSchema = z.strictObject({
  kind: z.literal('mail'),
  triggerVersion: z.literal('v1'),
  where: z
    .strictObject({
      /** Whole addresses, or everything after an @: `@example.com`. */
      sender: z
        .array(
          z
            .string()
            .max(200)
            .regex(/^(?:[^@\s<>,;]+)?@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/u),
        )
        .min(1)
        .max(20)
        .optional(),
      /** One of these stands in it; letter case does not count. */
      subject: mailWords,
      text: mailWords,
      files: z.enum(['with', 'without']).optional(),
    })
    .optional(),
  takes: z.array(z.enum(MAIL_TAKES)).max(4).optional(),
});
export type MailTrigger = z.infer<typeof MailTriggerSchema>;
/**
 * BILL-IN-1: a person puts a file on this files field of a record of the type,
 * by its form, its page or the camera of a phone. A file that a workflow, a
 * customer's page or the program itself puts there starts nothing.
 */
export const FileTriggerSchema = z.strictObject({
  kind: z.literal('file'),
  triggerVersion: z.literal('v1'),
  recordTypeId: CanonicalIdSchema,
  fieldId: CanonicalIdSchema,
});
export const WORKFLOW_TRIGGER_MEMBERS = Object.freeze({
  goodsReceiptPosted: z.literal('goodsReceiptPosted'),
  recordCreated: RecordCreatedTriggerSchema,
  recordTransitioned: RecordTransitionedTriggerSchema,
  engineFactChanged: EngineFactChangedTriggerSchema,
  scheduledOnField: ScheduledOnFieldTriggerSchema,
  conditionOnRecord: ConditionOnRecordTriggerSchema,
  clock: ClockTriggerSchema,
  mail: MailTriggerSchema,
  file: FileTriggerSchema,
});
export const WorkflowTriggerSchema = z.union([
  WORKFLOW_TRIGGER_MEMBERS.goodsReceiptPosted,
  WORKFLOW_TRIGGER_MEMBERS.recordCreated,
  WORKFLOW_TRIGGER_MEMBERS.recordTransitioned,
  WORKFLOW_TRIGGER_MEMBERS.engineFactChanged,
  WORKFLOW_TRIGGER_MEMBERS.scheduledOnField,
  WORKFLOW_TRIGGER_MEMBERS.conditionOnRecord,
  WORKFLOW_TRIGGER_MEMBERS.clock,
  WORKFLOW_TRIGGER_MEMBERS.mail,
  WORKFLOW_TRIGGER_MEMBERS.file,
]);
export type WorkflowTrigger = z.infer<typeof WorkflowTriggerSchema>;
export type WorkflowTriggerMember = keyof typeof WORKFLOW_TRIGGER_MEMBERS;
export function workflowTriggerMember(
  trigger: WorkflowTrigger,
): WorkflowTriggerMember {
  return typeof trigger === 'string' ? trigger : trigger.kind;
}
/** The record type whose records start it; none: a posted receipt, an email, or
 * a clock that looks for no record. */
export const workflowTriggerRecordType = (
  trigger: WorkflowTrigger,
): string | undefined =>
  typeof trigger === 'string'
    ? undefined
    : trigger.kind === 'clock'
      ? trigger.each?.recordTypeId
      : trigger.kind === 'mail'
        ? undefined
        : trigger.recordTypeId;
export const WorkflowDefinitionSchema = z.strictObject({
  schemaVersion: z.literal('v6'),
  workflowId: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/u),
  trigger: WorkflowTriggerSchema,
  bodyDigest: workflowDigest,
  grants: z.strictObject({
    operations: workflowGrantIds,
    queries: workflowGrantIds,
    /**
     * CODE-FLOW-1: the acts the body may PROPOSE to a person; it never runs
     * one. Present, also empty: the body may wait with branches as well.
     * Absent: the workflow is what it was, to the byte.
     */
    proposes: workflowGrantIds.optional(),
    /**
     * CODE-FLOW-1: sources and figures of engines (`engine-sources.ts`) the
     * body may read, as `queries` are. Absent: none.
     */
    reads: workflowGrantIds.min(1).optional(),
    /**
     * BILL-IN-1: the record types a paper may be read into, each with what may
     * be filled and what it may cost. Absent: the body reads no paper.
     */
    papers: z
      .array(PaperFillSchema)
      .min(1)
      .max(PAPER_FILL_TYPES)
      .refine(
        (fills) =>
          new Set(fills.map(({ recordTypeId }) => recordTypeId)).size ===
          fills.length,
        'Each record type once',
      )
      .optional(),
    /** RING-1: what it fills in and waits for (`workflow-ring.ts`). Absent: that
     * stands in its own code alone. */
    states: WorkflowStatesSchema.optional(),
  }),
  /**
   * STANDING-YES-1: what its author would like it to do by itself, for an owner to
   * read beside the form where they sign that, or do not. No grant: it is no part of
   * what runs, and never of what was signed.
   */
  wishes: StandingWishesSchema.optional(),
});
export type WorkflowDefinition = z.infer<typeof WorkflowDefinitionSchema>;
/** CODE-FLOW-1: instead of a definition in a change: this one is taken off. */
export const WorkflowTakenOffSchema = z.strictObject({
  workflowId: WorkflowDefinitionSchema.shape.workflowId,
  takenOff: z.literal(true),
});
export type WorkflowTakenOff = z.infer<typeof WorkflowTakenOffSchema>;

const workflows = z
  .array(WorkflowDefinitionSchema)
  .min(1)
  .max(32)
  .refine(
    (entries) =>
      new Set(entries.map(({ workflowId }) => workflowId)).size ===
      entries.length,
    'Workflow IDs must be unique',
  )
  .optional();

export const WorkflowProjectionSchema = z
  .strictObject({
    kind: z.literal('workflowPayload'),
    schemaVersion: z.literal(WORKFLOW_PAYLOAD_VERSION),
    workflows: z
      .array(WorkflowDefinitionSchema.extend({ sdkDigest: workflowDigest }))
      .max(32),
    /** CODE-FLOW-1: those of the design that rest in this release. */
    resting: z
      .array(WorkflowDefinitionSchema.shape.workflowId)
      .min(1)
      .max(32)
      .optional(),
  })
  .refine(({ workflows, resting }) => workflows.length > 0 || resting, {
    message: 'A workflow projection names at least one workflow',
  });

/** ROLE-CHOICES-1: sorted, each once, so one selection has one spelling. */
export const RoleChoicesSchema = z
  .array(z.enum(ROLE_CHOICES))
  .min(1)
  .max(ROLE_CHOICES.length)
  .refine((ticks) => ticks.every((tick, i) => !i || ticks[i - 1]! < tick), {
    message: 'Ticks are sorted, each once',
  })
  .refine(
    (ticks) => !ticks.includes('addFiles') || ticks.includes('openFiles'),
    { message: 'Who may add files may open them' },
  )
  .refine(
    (ticks) => !ticks.includes('sendPapers') || ticks.includes('makePapers'),
    { message: 'Who may send papers may open them' },
  )
  // DOOR-1: a role for an app has nothing that is for a person.
  .refine((ticks) => !ticks.includes('appShared') || ticks.includes('app'), {
    message: 'Only a role for an app reads what all companies share as one',
  })
  .refine((ticks) => !ticks.includes('appAlone') || ticks.includes('app'), {
    message: 'Only a role for an app says what it does by itself',
  })
  .refine(
    (ticks) =>
      !ticks.includes('app') ||
      ticks.every((tick) => ['app', 'appAlone', 'appShared'].includes(tick)),
    { message: 'A role for an app has no tick that is for a person' },
  );

const staffRoles = z
  .array(
    z.strictObject({
      roleKey: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/u),
      label: LabelSchema,
      applicationPermissions: z.union([
        z.literal('all'),
        z
          .array(CanonicalIdSchema)
          .max(2048)
          .refine((ids) => new Set(ids).size === ids.length),
      ]),
      manageStaff: z.boolean(),
      // SHARED-NAMES-1: absent means unchanged, so existing roles keep their
      // bytes and their version (shared-names.ts).
      sharedNames: z.literal(true).optional(),
      // ROLE-CHOICES-1: the same, for what the company ticks (role-choices.ts).
      choices: RoleChoicesSchema.optional(),
    }),
  )
  .min(1)
  .max(32)
  .refine(
    (roles) => new Set(roles.map((role) => role.roleKey)).size === roles.length,
    {
      message: 'Staff role keys must be unique',
    },
  )
  .refine(
    (roles) =>
      roles.every(
        (role) =>
          role.sharedNames === undefined ||
          role.applicationPermissions !== 'all',
      ),
    { message: 'Only a role made of selected permissions sees shared names' },
  )
  .refine(
    (roles) =>
      roles.every(
        ({ choices, sharedNames }) =>
          !choices?.includes('app') || sharedNames === undefined,
      ),
    { message: 'A role for an app has nothing that is for a person' },
  )
  .refine(
    (roles) =>
      roles.every(
        (role) =>
          role.choices === undefined || role.applicationPermissions !== 'all',
      ),
    { message: 'Only a role made of selected permissions has ticks' },
  )
  .optional();

const roleReads = roleReadsSchema(CanonicalIdSchema);

const v6NormalizedShape = {
  ...v5NormalizedShape,
  entities: z.array(normalizedV6EntityDefinition),
  relations: z.array(
    normalizedRelationDefinition.extend({
      recipientScope: z.enum(['tenantShared', 'entityOwned']).optional(),
      ...olderMayLack,
    }),
  ),
  fields: z.array(normalizedV6FieldDefinition),
  operations: z.array(normalizedV6OperationDefinition),
  connectorBindings: z.array(AddressBindingSchema).min(1).max(128).optional(),
  mapPlacements: z.array(MapPlacementSchema).min(1).max(128).optional(),
  dateTimeFields: z
    .array(DateTimeFieldDeclarationSchema)
    .min(1)
    .max(128)
    .optional(),
  logicalFields: z
    .array(LogicalFieldDeclarationSchema)
    .min(1)
    .max(512)
    .optional(),
  billingPlans: BillingPlansSchema.optional(),
  // TIME-CLOCK (§5.2): the business's tenant-wide time rules.
  timeClockRules: TimeClockRulesSchema.optional(),
  documentFields,
  documentCategories,
  documentTemplateRevisions,
  documentTemplatePointers,
  customerLinks,
  workflows,
  // SANDBOXED-LOGIC-1: owner-authored pure calculations (logic-block.ts).
  logicBlocks: LogicBlocksSchema,
  formulaRules,
  calculatedDisplayFields,
  lineFills: z
    .array(lineFillSchema(CanonicalIdSchema))
    .min(1)
    .max(128)
    .optional(),
  ...lineTotals,
  quantityEntries: z
    .array(quantityEntrySchema(CanonicalIdSchema))
    .min(1)
    .max(128)
    .optional(),
  ...openItems,
  ...progressDeclarations,
  costObjects,
  ledgerDimensions,
  ...documentTaxes,
  ...documentMatches,
  ...documentGenerations,
  ...dueAgain,
  ...recordFollowers,
  ...orderedCosts,
  ...firstPages,
  ...outsideViews,
  ...menuCounts,
  /** SCREENS-UPGRADE-1: how the application looks, from closed lists. */
  companyLook: CompanyLookSchema.optional(),
  ...stepDeadlines,
  ...changeHistory,
  ...fileImport,
  ...recordCodes,
  ...oddRules,
  ...recordCopies,
  ...partnerCodes,
  ...otherNames,
  ...recordTrees,
  ...newBeside,
  ...readyBefore,
  ...companyBudget,
  ...monthlyBooks,
  ...placedThings,
  ...partsAway,
  ...readySets,
  ...ownCompanyBills,
  ...catalogPricing,
  ...documentEmails,
  ...postingRules,
  operationRoleNarrowings,
  staffRoles,
  roleReads,
  queries: z.array(normalizedV6QueryDefinition),
  languageVersion: v6NodeVersion,
  surfaces: z.array(normalizedV6SurfaceDefinition),
} as const;
const V6NormalizedApplicationPackageSchema = z.strictObject(v6NormalizedShape);

const V3NormalizedApplicationPackageSchema = z.strictObject(v3NormalizedShape);
const V4NormalizedApplicationPackageSchema = z.strictObject(v4NormalizedShape);
const V5NormalizedApplicationPackageSchema = z.strictObject(v5NormalizedShape);

/**
 * Marker carried on the purity issue so a canonical diagnostic can name it.
 * Node schemas for the v3 family admit v3 and v4 (v4 reads every v3 node), so
 * "one package uses one language version" cannot be expressed structurally.
 * It is enforced HERE, on the exported schemas, rather than at each function
 * parser — every entry point that skipped such a guard was a hole, and adding
 * a guard per entry point makes the next entry point the next hole.
 */
export const MIXED_NODE_VERSION_ISSUE = 'canonical:mixed-node-version';

function collectMixedNodeVersions(
  value: unknown,
  languageVersion: string,
  path: (string | number)[],
  found: { path: (string | number)[] }[],
): void {
  // `path` is one stack pushed and popped around each child; a finding takes
  // a copy of it.
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      path.push(index);
      collectMixedNodeVersions(value[index], languageVersion, path, found);
      path.pop();
    }
    return;
  }
  if (typeof value !== 'object' || value === null) return;
  const record = value as Record<string, unknown>;
  if (
    typeof record.schemaVersion === 'string' &&
    record.schemaVersion !== languageVersion
  ) {
    found.push({ path: [...path, 'schemaVersion'] });
  }
  // Own keys in the order `Object.entries` gives them, without a pair each.
  const keys = Object.keys(record);
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index]!;
    if (key === 'schemaVersion') continue;
    path.push(key);
    collectMixedNodeVersions(record[key], languageVersion, path, found);
    path.pop();
  }
}

function withNodeVersionPurity<T extends z.ZodTypeAny>(schema: T): T {
  return schema.superRefine((value: unknown, context: z.RefinementCtx) => {
    if (typeof value !== 'object' || value === null) return;
    const languageVersion = (value as { languageVersion?: unknown })
      .languageVersion;
    if (typeof languageVersion !== 'string') return;
    const found: { path: (string | number)[] }[] = [];
    collectMixedNodeVersions(value, languageVersion, [], found);
    for (const entry of found) {
      context.addIssue({
        code: 'custom',
        message: MIXED_NODE_VERSION_ISSUE,
        path: entry.path,
      });
    }
  }) as unknown as T;
}

export const VersionedNormalizedApplicationPackageSchema =
  withNodeVersionPurity(
    z.discriminatedUnion('languageVersion', [
      LegacyNormalizedApplicationPackageSchema,
      V3NormalizedApplicationPackageSchema,
      V4NormalizedApplicationPackageSchema,
      V5NormalizedApplicationPackageSchema,
      V6NormalizedApplicationPackageSchema,
    ]),
  );
export const NormalizedApplicationPackageSchema =
  LegacyNormalizedApplicationPackageSchema;

const legacyAuthoredShape = {
  assertions: z.array(authoredAssertionDefinition),
  canonicalizationProfileVersion: z
    .literal(CANONICALIZATION_PROFILE_VERSION)
    .optional(),
  capabilityRequirements: z.array(authoredCapabilityRequirement),
  entities: z.array(authoredEntityDefinition),
  fields: z.array(authoredFieldDefinition),
  hashAlgorithm: z.literal(CONTENT_HASH_ALGORITHM).optional(),
  kind: z.literal('applicationPackageRevision'),
  languageVersion: legacyNodeVersion,
  modules: z.array(authoredModuleDefinition),
  normalizationProfileVersion: z
    .enum(SUPPORTED_NORMALIZATION_PROFILE_VERSIONS)
    .optional(),
  operations: z.array(authoredOperationDefinition),
  package: authoredPackageDefinition,
  permissions: z.array(authoredPermissionDefinition),
  queries: z.array(authoredRowQueryDefinition),
  relations: z.array(authoredRelationDefinition),
  schemaVersion: nodeVersion,
  stateMachines: z.array(authoredStateMachineDefinition),
  storageMappings: z.array(authoredStorageMappingDefinition),
  surfaces: z.array(authoredSurfaceDefinition),
} as const;

const v3AuthoredShape = {
  ...legacyAuthoredShape,
  fields: z.array(authoredV3FieldDefinition),
  impactAnalyses: z.tuple([]),
  languageVersion: v3NodeVersion,
  operations: z.array(authoredV3OperationDefinition),
  queries: z.array(authoredV3QueryDefinition),
} as const;

const v4AuthoredShape = {
  ...v3AuthoredShape,
  languageVersion: v4NodeVersion,
  queries: z.array(authoredV4QueryDefinition),
} as const;

const v5AuthoredShape = {
  ...v4AuthoredShape,
  languageVersion: v5NodeVersion,
} as const;

const v6AuthoredShape = {
  ...v5AuthoredShape,
  entities: z.array(authoredV6EntityDefinition),
  relations: z.array(
    authoredRelationDefinition.extend({
      recipientScope: z.enum(['tenantShared', 'entityOwned']).optional(),
      ...olderMayLack,
    }),
  ),
  fields: z.array(authoredV6FieldDefinition),
  operations: z.array(authoredV6OperationDefinition),
  connectorBindings: z.array(AddressBindingSchema).min(1).max(128).optional(),
  mapPlacements: z.array(MapPlacementSchema).min(1).max(128).optional(),
  dateTimeFields: z
    .array(DateTimeFieldDeclarationSchema)
    .min(1)
    .max(128)
    .optional(),
  logicalFields: z
    .array(LogicalFieldDeclarationSchema)
    .min(1)
    .max(512)
    .optional(),
  billingPlans: BillingPlansSchema.optional(),
  // TIME-CLOCK (§5.2): the business's tenant-wide time rules.
  timeClockRules: TimeClockRulesSchema.optional(),
  documentFields,
  documentCategories,
  documentTemplateRevisions,
  documentTemplatePointers,
  customerLinks,
  workflows,
  // SANDBOXED-LOGIC-1: owner-authored pure calculations (logic-block.ts).
  logicBlocks: LogicBlocksSchema,
  formulaRules,
  calculatedDisplayFields,
  lineFills: z
    .array(lineFillSchema(CanonicalIdSchema))
    .min(1)
    .max(128)
    .optional(),
  ...lineTotals,
  quantityEntries: z
    .array(quantityEntrySchema(CanonicalIdSchema))
    .min(1)
    .max(128)
    .optional(),
  ...openItems,
  ...progressDeclarations,
  costObjects,
  ledgerDimensions,
  ...documentTaxes,
  ...documentMatches,
  ...documentGenerations,
  ...dueAgain,
  ...recordFollowers,
  ...orderedCosts,
  ...firstPages,
  ...outsideViews,
  ...menuCounts,
  /** SCREENS-UPGRADE-1: how the application looks, from closed lists. */
  companyLook: CompanyLookSchema.optional(),
  ...stepDeadlines,
  ...changeHistory,
  ...fileImport,
  ...recordCodes,
  ...oddRules,
  ...recordCopies,
  ...partnerCodes,
  ...otherNames,
  ...recordTrees,
  ...newBeside,
  ...readyBefore,
  ...companyBudget,
  ...monthlyBooks,
  ...placedThings,
  ...partsAway,
  ...readySets,
  ...ownCompanyBills,
  ...catalogPricing,
  ...documentEmails,
  ...postingRules,
  operationRoleNarrowings,
  staffRoles,
  roleReads,
  queries: z.array(authoredV6QueryDefinition),
  languageVersion: v6NodeVersion,
  surfaces: z.array(authoredV6SurfaceDefinition),
} as const;
const V6AuthoredApplicationPackageSchema = z.strictObject(v6AuthoredShape);

const LegacyAuthoredApplicationPackageSchema =
  z.strictObject(legacyAuthoredShape);
const V3AuthoredApplicationPackageSchema = z.strictObject(v3AuthoredShape);
const V4AuthoredApplicationPackageSchema = z.strictObject(v4AuthoredShape);
const V5AuthoredApplicationPackageSchema = z.strictObject(v5AuthoredShape);

export const VersionedAuthoredApplicationPackageSchema = withNodeVersionPurity(
  z.discriminatedUnion('languageVersion', [
    LegacyAuthoredApplicationPackageSchema,
    V3AuthoredApplicationPackageSchema,
    V4AuthoredApplicationPackageSchema,
    V5AuthoredApplicationPackageSchema,
    V6AuthoredApplicationPackageSchema,
  ]),
);
export const AuthoredApplicationPackageSchema =
  LegacyAuthoredApplicationPackageSchema;

/** Current adopted package shape. Runtime and provider consumers stay on v2. */
export type AuthoredApplicationPackage = z.infer<
  typeof LegacyAuthoredApplicationPackageSchema
>;
export type NormalizedApplicationPackage = z.infer<
  typeof LegacyNormalizedApplicationPackageSchema
>;
export type V3AuthoredApplicationPackage = z.infer<
  typeof V3AuthoredApplicationPackageSchema
>;
export type V3NormalizedApplicationPackage = z.infer<
  typeof V3NormalizedApplicationPackageSchema
>;
export type V4AuthoredApplicationPackage = z.infer<
  typeof V4AuthoredApplicationPackageSchema
>;
export type V4NormalizedApplicationPackage = z.infer<
  typeof V4NormalizedApplicationPackageSchema
>;
export type V5AuthoredApplicationPackage = z.infer<
  typeof V5AuthoredApplicationPackageSchema
>;
export type V5NormalizedApplicationPackage = z.infer<
  typeof V5NormalizedApplicationPackageSchema
>;
export type V6AuthoredApplicationPackage = z.infer<
  typeof V6AuthoredApplicationPackageSchema
>;
export type V6NormalizedApplicationPackage = z.infer<
  typeof V6NormalizedApplicationPackageSchema
>;
export type QueryLegalEntityScope = z.infer<typeof queryLegalEntityScope>;
export type VersionedAuthoredApplicationPackage =
  | AuthoredApplicationPackage
  | V3AuthoredApplicationPackage
  | V4AuthoredApplicationPackage
  | V5AuthoredApplicationPackage
  | V6AuthoredApplicationPackage;
export type VersionedNormalizedApplicationPackage =
  | NormalizedApplicationPackage
  | V3NormalizedApplicationPackage
  | V4NormalizedApplicationPackage
  | V5NormalizedApplicationPackage
  | V6NormalizedApplicationPackage;
export type CanonicalId = z.infer<typeof CanonicalIdSchema>;

function isValidIsoDate(value: string): boolean {
  const [yearText, monthText, dayText] = value.split('-');
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  if (!Number.isInteger(year) || month < 1 || month > 12 || day < 1)
    return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= days[month - 1]!;
}

function isValidIsoTime(value: string): boolean {
  const match = /^(\d{2}):(\d{2}):(\d{2})(?:\.\d{3})?$/.exec(value);
  if (!match) return false;
  return (
    Number(match[1]) < 24 && Number(match[2]) < 60 && Number(match[3]) < 60
  );
}

function isValidIsoDateTime(value: string): boolean {
  const match =
    /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2}(?:\.\d{3})?)(Z|[+-](\d{2}):(\d{2}))$/.exec(
      value,
    );
  if (!match || !isValidIsoDate(match[1]!) || !isValidIsoTime(match[2]!)) {
    return false;
  }
  if (match[3] === 'Z') return true;
  if (match[3] === '-00:00') return false;
  const offsetHour = Number(match[4]);
  const offsetMinute = Number(match[5]);
  return (
    offsetMinute < 60 &&
    (offsetHour < 14 || (offsetHour === 14 && offsetMinute === 0))
  );
}
