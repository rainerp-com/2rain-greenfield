/**
 * HOT-FILES-1: the one registry of reader rungs (rule 13), by family.
 *
 * Each rung is still declared once, where its feature lives, as
 * `export const NAME_READER = <integer>;` (the line BUILD-MODE-2's
 * scripts/renumber-rungs.mjs parses and renumbers at merge). This file only
 * says which family each rung belongs to, one sorted line per rung, and the
 * runtime's maximum supported version per family is the highest rung listed
 * here (request-runtime-view.ts). So taking a rung is the constant in the
 * feature's module plus one line here, and no packet edits a shared maximum,
 * ladder or list. Registering a rung is what makes the runtime admit it.
 *
 * test/unit/reader-rung-registry.test.ts refuses a numeric reader constant in
 * packages/canonical-model/src that is not listed here, a rung listed in two
 * families, two constants sharing a rung within a family, and a family here
 * that disagrees with the one scripts/renumber-rungs.mjs derives from the
 * name (so the merge-time renumber and the runtime never disagree).
 *
 * A rung number with no constant here either predates constants (recorded
 * where it was introduced) or was never taken.
 *
 * NUMBER-FREE-1 (slice 1, operation and query families): each operation and
 * query rung also carries its feature's presence predicate, read from the
 * declaration only (never from a floor), and `readerFloor` is the highest rung
 * whose feature is declared. The compiler emits it and the compiler, release
 * registration and the runtime view check against the same rules, so taking an
 * operation or query rung is the constant, its line in the table and its
 * predicate below; no ladder is edited.
 */
import { ADDRESS_FIELD_READER, ADDRESS_MAP_READER } from './address.js';
import {
  BILLING_ADVANCE_TIME_READER,
  BILLING_ALLOCATION_READER,
  BILLING_ARREARS_READER,
  BILLING_DRAFT_LINES_READER,
  BILLING_DRAFT_READER,
  BILLING_INTERVAL_READER,
  BILLING_METER_READINGS_READER,
  BILLING_PRICING_READER,
  BILLING_READER,
  BILLING_ROLE_SOURCE_READER,
  BILLING_RULES_READER,
  BILLING_TIMING_READER,
} from './billing.js';
import { BOARD_READER } from './board.js';
import {
  BOOKING_AVAILABILITY_QUERY_READER,
  BOOKING_FULFILMENT_READER,
  BOOKING_OPERATION_READER,
  BOOKING_USAGE_QUERY_READER,
  hasBookingAvailability,
  hasBookingFulfilment,
  hasBookingOperations,
  hasBookingUsage,
} from './booking.js';
import { CALCULATED_DISPLAY_QUERY_READER } from './calculated-display-projection.js';
import {
  COMPANY_ACCESS_INDEX_READER,
  languageHasV3Features,
  REPORT_SOURCE_READER,
} from './constants.js';
import {
  DATE_TIME_FIELD_READER,
  LINE_DATE_TIME_FIELD_READER,
} from './date-time-field.js';
import {
  REPORT_ANALYSIS_READER,
  REPORT_MEASURE_READER,
} from './declared-report-v2.js';
import { DECLARED_REPORT_READER } from './declared-report.js';
import {
  DOCUMENT_POSTING_OPERATION_READER,
  hasDocumentPosting,
} from './document-posting.js';
import {
  DOCUMENT_TAX_OPERATION_READER,
  hasDocumentTaxes,
} from './document-tax.js';
import {
  DOCUMENT_FILES_SURFACE_FLOOR,
  DOCUMENT_TEMPLATES_SURFACE_FLOOR,
} from './documents.js';
import {
  CROSS_FIELD_VALIDATION_OPERATION_READER,
  LITERAL_VALIDATION_OPERATION_READER,
  usesCrossFieldValidation,
} from './formula-validation-reader.js';
import type { FormulaValidationRule } from './formula-validation-schema.js';
import { LAYOUT_READER, REPLAYED_LAYOUT_READER } from './layout.js';
import {
  LINE_RELATION_READER,
  LINE_TRANSITION_OPERATION_READER,
  lineTransitionGuards,
  LONG_LIFECYCLE_READER,
} from './line-rows.js';
import {
  DERIVED_CHAIN_OPERATION_READER,
  DERIVED_TOTAL_QUERY_READER,
  LINE_TOTALS_OPERATION_READER,
  lineTotalsReaderFloors,
  ROLLUP_QUERY_READER,
} from './line-totals.js';
import {
  LINE_LOGICAL_FIELD_READER,
  LOGICAL_FIELD_READER,
} from './logical-field.js';
import { MAP_VIEW_READER } from './map-view.js';
import {
  declaresOpenItems,
  hasOpenItemPostings,
  OPEN_ITEM_OPERATION_READER,
  OPEN_ITEM_POSTING_READER,
} from './open-item.js';
import { POPUP_READER } from './popup-actions.js';
import {
  declaresOptionalReadModelDependency,
  OPTIONAL_DEPENDENCY_QUERY_READER,
} from './read-model-dependencies.js';
import {
  hasRecordTemplateBinding,
  RECORD_TEMPLATE_OPERATION_READER,
  RECORD_TEMPLATE_READER,
} from './record-template.js';
import { REVERSIBILITY_AGENT_READER } from './reversibility.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';
import { PRESENTATION_READER } from './surface-presentation-schema.js';
import { LINE_CREATE_VALUES_SURFACE_FLOOR } from './surface-workspace.js';
import { UNIQUE_SCOPE_SURFACE_READER } from './unique-scope.js';
import {
  ENGINE_FACT_TRIGGER_READER,
  RECORD_CREATED_TRIGGER_READER,
  RECORD_TRANSITIONED_TRIGGER_READER,
  WORKFLOW_SURFACE_FLOOR,
} from './workflows.js';

function rungTable<Name extends string>(
  table: Record<Name, number>,
): Readonly<Record<Name, number>> {
  return Object.freeze(table);
}

/** surface-manifest reader rungs. */
export const SURFACE_READER_RUNGS = rungTable({
  ADDRESS_FIELD_READER,
  ADDRESS_MAP_READER,
  BILLING_ADVANCE_TIME_READER,
  BILLING_ALLOCATION_READER,
  BILLING_ARREARS_READER,
  BILLING_DRAFT_LINES_READER,
  BILLING_DRAFT_READER,
  BILLING_INTERVAL_READER,
  BILLING_METER_READINGS_READER,
  BILLING_PRICING_READER,
  BILLING_READER,
  BILLING_ROLE_SOURCE_READER,
  BILLING_RULES_READER,
  BILLING_TIMING_READER,
  BOARD_READER,
  COMPANY_ACCESS_INDEX_READER,
  DATE_TIME_FIELD_READER,
  DECLARED_REPORT_READER,
  DOCUMENT_FILES_SURFACE_FLOOR,
  DOCUMENT_TEMPLATES_SURFACE_FLOOR,
  ENGINE_FACT_TRIGGER_READER,
  LAYOUT_READER,
  LINE_CREATE_VALUES_SURFACE_FLOOR,
  LINE_DATE_TIME_FIELD_READER,
  LINE_LOGICAL_FIELD_READER,
  LINE_RELATION_READER,
  LOGICAL_FIELD_READER,
  LONG_LIFECYCLE_READER,
  MAP_VIEW_READER,
  POPUP_READER,
  PRESENTATION_READER,
  RECORD_CREATED_TRIGGER_READER,
  RECORD_TEMPLATE_READER,
  RECORD_TRANSITIONED_TRIGGER_READER,
  REPLAYED_LAYOUT_READER,
  REPORT_ANALYSIS_READER,
  REPORT_MEASURE_READER,
  REPORT_SOURCE_READER,
  UNIQUE_SCOPE_SURFACE_READER,
  WORKFLOW_SURFACE_FLOOR,
});

/** operation-catalog reader rungs. */
export const OPERATION_READER_RUNGS = rungTable({
  BOOKING_FULFILMENT_READER,
  BOOKING_OPERATION_READER,
  CROSS_FIELD_VALIDATION_OPERATION_READER,
  DERIVED_CHAIN_OPERATION_READER,
  DOCUMENT_POSTING_OPERATION_READER,
  DOCUMENT_TAX_OPERATION_READER,
  LINE_TOTALS_OPERATION_READER,
  LINE_TRANSITION_OPERATION_READER,
  LITERAL_VALIDATION_OPERATION_READER,
  OPEN_ITEM_OPERATION_READER,
  OPEN_ITEM_POSTING_READER,
  RECORD_TEMPLATE_OPERATION_READER,
});

/** query-catalog reader rungs. */
export const QUERY_READER_RUNGS = rungTable({
  BOOKING_AVAILABILITY_QUERY_READER,
  BOOKING_USAGE_QUERY_READER,
  CALCULATED_DISPLAY_QUERY_READER,
  DERIVED_TOTAL_QUERY_READER,
  OPTIONAL_DEPENDENCY_QUERY_READER,
  ROLLUP_QUERY_READER,
});

/** agent-discovery reader rungs. */
export const AGENT_READER_RUNGS = rungTable({
  REVERSIBILITY_AGENT_READER,
});

function highest(rungs: Readonly<Record<string, number>>): number {
  return Math.max(...Object.values(rungs));
}

/** The highest surface-manifest rung this runtime reads. */
export const SURFACE_READER_MAXIMUM: number = highest(SURFACE_READER_RUNGS);
/** The highest operation-catalog rung this runtime reads. */
export const OPERATION_READER_MAXIMUM: number = highest(OPERATION_READER_RUNGS);
/** The highest query-catalog rung this runtime reads. */
export const QUERY_READER_MAXIMUM: number = highest(QUERY_READER_RUNGS);
/** The highest agent-discovery rung this runtime reads. */
export const AGENT_READER_MAXIMUM: number = highest(AGENT_READER_RUNGS);

/**
 * NUMBER-FREE-1: whether a definition declares a reader rung's feature. It
 * reads the declaration only, never a floor (bug class 2). The release
 * registration and runtime view pass the stored normalized definition as
 * parsed JSON, so a predicate reads keys structurally and never needs the
 * schema's defaults.
 */
export type ReaderFeaturePresence = (
  definition: VersionedNormalizedApplicationPackage,
) => boolean;

/** One reader rung and its feature's presence. */
export interface ReaderFloorRule {
  readonly name: string;
  readonly rung: number;
  readonly present: ReaderFeaturePresence;
  /**
   * The compiled catalog whose payload carries the same key, read by the same
   * predicate; a stored release whose catalog disagrees with its declaration
   * is refused (`readerFeaturesCatalogMatches`).
   */
  readonly catalog?: ReaderFloorFamily;
}

/** A registered operation or query rung's name. */
export type ReaderRungName =
  keyof typeof OPERATION_READER_RUNGS | keyof typeof QUERY_READER_RUNGS;

/** The two families whose floors derive from the registry (slice 1). */
export type ReaderFloorFamily = 'operation' | 'query';

/** Every catalog's base rung: no feature declared. */
export const READER_FLOOR_BASE = 1;

function floorRules<Name extends string>(
  rungs: Readonly<Record<Name, number>>,
  presence: Readonly<Record<Name, ReaderFeaturePresence>>,
  catalog: Readonly<Partial<Record<Name, ReaderFloorFamily>>>,
): readonly ReaderFloorRule[] {
  return Object.freeze(
    (Object.keys(rungs) as Name[]).sort().map((name) =>
      Object.freeze({
        name,
        rung: rungs[name],
        present: presence[name],
        ...(catalog[name] ? { catalog: catalog[name] } : {}),
      }),
    ),
  );
}

const lineTotalsOf = (definition: VersionedNormalizedApplicationPackage) =>
  lineTotalsReaderFloors(definition);

/** v6 validation rules (the schema requires at least one when the key is present). */
function formulaRulesOf(
  definition: VersionedNormalizedApplicationPackage,
): readonly FormulaValidationRule[] {
  const rules =
    definition.languageVersion === 'v6'
      ? (definition as { formulaRules?: unknown }).formulaRules
      : undefined;
  return Array.isArray(rules) ? (rules as FormulaValidationRule[]) : [];
}

function declaresCalculatedDisplays(
  definition: VersionedNormalizedApplicationPackage,
): boolean {
  const displays =
    definition.languageVersion === 'v6'
      ? (definition as { calculatedDisplayFields?: unknown })
          .calculatedDisplayFields
      : undefined;
  return Array.isArray(displays) && displays.length > 0;
}

/**
 * A v3+ query declaring `key` (a read model or list sums). The compiler
 * lowers these bottom rungs only for v3+ languages (decorateV3ProjectionPlans).
 */
function v3QueriesDeclare(
  definition: VersionedNormalizedApplicationPackage,
  key: 'readModel' | 'listSumFields',
): boolean {
  return (
    languageHasV3Features(definition.languageVersion) &&
    definition.queries.some(
      (query) =>
        key in query && Boolean((query as Record<string, unknown>)[key]),
    )
  );
}

/** operation-catalog features, one per registered rung. */
export const OPERATION_READER_FLOOR_RULES = floorRules(
  OPERATION_READER_RUNGS,
  {
    BOOKING_FULFILMENT_READER: hasBookingFulfilment,
    BOOKING_OPERATION_READER: hasBookingOperations,
    CROSS_FIELD_VALIDATION_OPERATION_READER: (definition) =>
      usesCrossFieldValidation(formulaRulesOf(definition)),
    DERIVED_CHAIN_OPERATION_READER: (definition) =>
      lineTotalsOf(definition)?.chained ?? false,
    DOCUMENT_POSTING_OPERATION_READER: hasDocumentPosting,
    DOCUMENT_TAX_OPERATION_READER: hasDocumentTaxes,
    LINE_TOTALS_OPERATION_READER: (definition) =>
      lineTotalsOf(definition)?.operation ?? false,
    LINE_TRANSITION_OPERATION_READER: (definition) =>
      lineTransitionGuards(definition).size > 0,
    LITERAL_VALIDATION_OPERATION_READER: (definition) =>
      formulaRulesOf(definition).length > 0,
    OPEN_ITEM_OPERATION_READER: declaresOpenItems,
    OPEN_ITEM_POSTING_READER: hasOpenItemPostings,
    RECORD_TEMPLATE_OPERATION_READER: hasRecordTemplateBinding,
  },
  {
    BOOKING_FULFILMENT_READER: 'operation',
    BOOKING_OPERATION_READER: 'operation',
    DOCUMENT_POSTING_OPERATION_READER: 'operation',
  },
);

/** query-catalog features, one per registered rung. */
export const QUERY_READER_FLOOR_RULES = floorRules(
  QUERY_READER_RUNGS,
  {
    BOOKING_AVAILABILITY_QUERY_READER: hasBookingAvailability,
    BOOKING_USAGE_QUERY_READER: hasBookingUsage,
    CALCULATED_DISPLAY_QUERY_READER: declaresCalculatedDisplays,
    DERIVED_TOTAL_QUERY_READER: (definition) =>
      lineTotalsOf(definition)?.derivedTotals ?? false,
    OPTIONAL_DEPENDENCY_QUERY_READER: (definition) =>
      declaresOptionalReadModelDependency(definition.queries),
    ROLLUP_QUERY_READER: (definition) =>
      lineTotalsOf(definition)?.query ?? false,
  },
  {
    BOOKING_AVAILABILITY_QUERY_READER: 'query',
    BOOKING_USAGE_QUERY_READER: 'query',
    OPTIONAL_DEPENDENCY_QUERY_READER: 'query',
  },
);

/**
 * The unnamed rungs below every registered one, which predate rung constants:
 * operation 2 (role narrowings), query 2 (read models) and 3 (list sums). The
 * compiler emits them; no checker refuses on them yet (the exact bottom case is
 * owed, NUMBER-FREE-1 amendment 4). They are not `_READER` constants, so the
 * merge-time renumber never moves them.
 */
export const READER_FLOOR_BOTTOM_RULES: Readonly<
  Record<ReaderFloorFamily, readonly ReaderFloorRule[]>
> = Object.freeze({
  operation: Object.freeze([
    Object.freeze({
      name: 'operation role narrowings',
      rung: 2,
      present: (definition: VersionedNormalizedApplicationPackage) =>
        'operationRoleNarrowings' in definition &&
        Boolean(definition.operationRoleNarrowings),
    }),
  ]),
  query: Object.freeze([
    Object.freeze({
      name: 'query read models',
      rung: 2,
      present: (definition: VersionedNormalizedApplicationPackage) =>
        v3QueriesDeclare(definition, 'readModel'),
    }),
    Object.freeze({
      name: 'query list sums',
      rung: 3,
      present: (definition: VersionedNormalizedApplicationPackage) =>
        v3QueriesDeclare(definition, 'listSumFields'),
    }),
  ]),
});

/** Each family's registered feature rules. */
export const READER_FLOOR_RULES: Readonly<
  Record<ReaderFloorFamily, readonly ReaderFloorRule[]>
> = Object.freeze({
  operation: OPERATION_READER_FLOOR_RULES,
  query: QUERY_READER_FLOOR_RULES,
});

/**
 * Operation rungs the formula-rule projection carries, so the runtime view
 * checks them against that projection's bound rules rather than here; and
 * the query rung it carries (calculated displays).
 */
export const FORMULA_PROJECTION_RUNGS: ReadonlySet<string> =
  new Set<ReaderRungName>([
    'CROSS_FIELD_VALIDATION_OPERATION_READER',
    'LITERAL_VALIDATION_OPERATION_READER',
    'CALCULATED_DISPLAY_QUERY_READER',
  ]);

/** Which rules hold: a definition's predicates, or (in tests) any choice. */
export type ReaderRuleHolds = (rule: ReaderFloorRule) => boolean;

/** The rules a definition declares. */
export const declaredIn =
  (definition: VersionedNormalizedApplicationPackage): ReaderRuleHolds =>
  (rule) =>
    rule.present(definition);

/** The registered features of `family` that `definition` declares. */
export function declaredReaderFeatures(
  family: ReaderFloorFamily,
  definition: VersionedNormalizedApplicationPackage,
  options: { readonly without?: ReadonlySet<string> } = {},
): readonly ReaderFloorRule[] {
  return READER_FLOOR_RULES[family].filter(
    (rule) => !options.without?.has(rule.name) && rule.present(definition),
  );
}

/** The highest registered rung of `family` whose rule holds, or 0. */
export function featureFloorOf(
  family: ReaderFloorFamily,
  holds: ReaderRuleHolds,
  options: { readonly without?: ReadonlySet<string> } = {},
): number {
  return Math.max(
    0,
    ...READER_FLOOR_RULES[family]
      .filter((rule) => !options.without?.has(rule.name) && holds(rule))
      .map(({ rung }) => rung),
  );
}

/**
 * The highest registered rung of `family` whose feature `definition`
 * declares, or 0 when none is: the floor every checker holds a stored catalog
 * to exactly.
 */
export function declaredFeatureFloor(
  family: ReaderFloorFamily,
  definition: VersionedNormalizedApplicationPackage,
  options: { readonly without?: ReadonlySet<string> } = {},
): number {
  return featureFloorOf(family, declaredIn(definition), options);
}

/** The emitted floor when exactly the rules that `holds` names hold. */
export function readerFloorOf(
  family: ReaderFloorFamily,
  holds: ReaderRuleHolds,
): number {
  return Math.max(
    READER_FLOOR_BASE,
    featureFloorOf(family, holds),
    ...READER_FLOOR_BOTTOM_RULES[family]
      .filter((rule) => holds(rule))
      .map(({ rung }) => rung),
  );
}

/**
 * The catalog floor the compiler emits: the highest rung whose feature is
 * declared, the unnamed bottom rungs included, never below the base.
 */
export function readerFloor(
  family: ReaderFloorFamily,
  definition: VersionedNormalizedApplicationPackage,
): number {
  return readerFloorOf(family, declaredIn(definition));
}

/**
 * The lowest registered rung of `family` (optionally without some rules): a
 * stored floor at or above it while none of those features is declared is
 * refused, since no feature accounts for it.
 */
export function lowestReaderRung(
  family: ReaderFloorFamily,
  options: { readonly without?: ReadonlySet<string> } = {},
): number {
  return Math.min(
    ...READER_FLOOR_RULES[family]
      .filter((rule) => !options.without?.has(rule.name))
      .map(({ rung }) => rung),
  );
}

/**
 * Whether each compiled catalog carries exactly the features its declaration
 * declares, for every rule whose predicate also reads that catalog's payload.
 */
export function readerFeaturesCatalogMatches(
  definition: VersionedNormalizedApplicationPackage,
  catalogs: Readonly<Record<ReaderFloorFamily, unknown>>,
): boolean {
  return (['operation', 'query'] as const).every((family) =>
    READER_FLOOR_RULES[family].every(
      (rule) =>
        rule.catalog === undefined ||
        rule.present(definition) ===
          rule.present(
            catalogs[rule.catalog] as VersionedNormalizedApplicationPackage,
          ),
    ),
  );
}

/**
 * Whether a checker refuses a stored `floor`: with any registered feature of
 * `family` holding (apart from `without`), the floor must be exactly the
 * highest such rung. With none, `bottom: 'unchecked'` (the compiler's own
 * invariant) accepts any floor and `bottom: 'belowLowestRung'` (release
 * registration, the runtime view) refuses a floor at or above the lowest rung
 * it covers; the exact bottom case is owed (NUMBER-FREE-1 amendment 4).
 */
export function readerFloorRefused(
  family: ReaderFloorFamily,
  holds: ReaderRuleHolds,
  floor: number,
  options: {
    readonly without?: ReadonlySet<string>;
    readonly bottom: 'unchecked' | 'belowLowestRung';
  },
): boolean {
  const expected = featureFloorOf(family, holds, options);
  if (expected) return floor !== expected;
  return (
    options.bottom === 'belowLowestRung' &&
    floor >= lowestReaderRung(family, options)
  );
}
