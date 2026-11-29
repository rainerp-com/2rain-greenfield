/**
 * NUMBER-FREE-1 amendment 2(a): the operation and query reader-floor ladders
 * as they stood before the registry replaced them (base 1292f2e2), frozen
 * VERBATIM as test oracles. Each ladder's feature calls are replaced by the
 * flag of the same name; the nesting, order and bottom cases are unchanged.
 * `sitePredicates` is each site's own presence calls, also verbatim, so a
 * fixture can show that the registry predicates return the booleans the four
 * sites computed (amendment 2(c)). Never edit these to make a test pass: they
 * are the behaviour the registry must reproduce.
 */
import { bindLineTotals } from '../../packages/canonical-model/src/line-totals.js';
import {
  BOOKING_AVAILABILITY_QUERY_READER,
  BOOKING_FULFILMENT_READER,
  BOOKING_OPERATION_READER,
  BOOKING_USAGE_QUERY_READER,
  bookingReaderFloor,
  hasBookingAvailability,
  hasBookingOperations,
  hasBookingUsage,
} from '../../packages/canonical-model/src/booking.js';
import { CALCULATED_DISPLAY_QUERY_READER } from '../../packages/canonical-model/src/calculated-display-projection.js';
import { languageHasV3Features } from '../../packages/canonical-model/src/constants.js';
import {
  DOCUMENT_POSTING_OPERATION_READER,
  hasDocumentPosting,
} from '../../packages/canonical-model/src/document-posting.js';
import {
  declaresDocumentTaxes,
  DOCUMENT_TAX_OPERATION_READER,
  hasDocumentTaxes,
} from '../../packages/canonical-model/src/document-tax.js';
import { zeroComparesStoredMoney } from '../../packages/canonical-model/src/formula-validation-bindings.js';
import {
  CROSS_FIELD_VALIDATION_OPERATION_READER,
  LITERAL_VALIDATION_OPERATION_READER,
  requiredFormulaValidationOperationReader,
} from '../../packages/canonical-model/src/formula-validation-reader.js';
import {
  LINE_TRANSITION_OPERATION_READER,
  lineTransitionGuards,
} from '../../packages/canonical-model/src/line-rows.js';
import {
  DERIVED_CHAIN_OPERATION_READER,
  DERIVED_TOTAL_QUERY_READER,
  LINE_TOTALS_OPERATION_READER,
  lineTotalsReaderFloors,
  ROLLUP_QUERY_READER,
} from '../../packages/canonical-model/src/line-totals.js';
import { parseNormalizedApplicationPackageJson } from '../../packages/canonical-model/src/normalize.js';
import {
  declaresOpenItems,
  hasOpenItemPostings,
  OPEN_ITEM_OPERATION_READER,
  OPEN_ITEM_POSTING_READER,
} from '../../packages/canonical-model/src/open-item.js';
import {
  declaresOptionalReadModelDependency,
  OPTIONAL_DEPENDENCY_QUERY_READER,
} from '../../packages/canonical-model/src/read-model-dependencies.js';
import {
  hasRecordTemplateBinding,
  RECORD_TEMPLATE_OPERATION_READER,
} from '../../packages/canonical-model/src/record-template.js';
import type { VersionedNormalizedApplicationPackage } from '../../packages/canonical-model/src/schemas.js';
import { compileCalculatedDisplayFields } from '../../packages/compiler/src/calculated-display-plan.js';
import { compileLiteralFormulaRules } from '../../packages/compiler/src/formula-validation-plan.js';

/** The operation features the ladders read, by the site variable's name. */
export interface OperationFlags {
  readonly chained: boolean;
  readonly openItemPostings: boolean;
  readonly documentTaxes: boolean;
  readonly lineTransitions: boolean;
  readonly documentPosting: boolean;
  readonly openItems: boolean;
  readonly lineTotals: boolean;
  readonly templates: boolean;
  /** bookingReaderFloor: 0 (none), BOOKING_OPERATION_READER or BOOKING_FULFILMENT_READER. */
  readonly bookingFloor: number;
  /** requiredFormulaValidationOperationReader of the declared rules, 0 when none. */
  readonly formulaFloor: number;
  readonly roleNarrowings: boolean;
}

/** The query features the ladders read. */
export interface QueryFlags {
  readonly displays: boolean;
  readonly rollups: boolean;
  readonly derivedTotals: boolean;
  readonly readModels: boolean;
  readonly listSums: boolean;
  readonly usage: boolean;
  readonly availability: boolean;
  readonly optionalDependencies: boolean;
  readonly v3: boolean;
}

/** projections.ts (lowerBaseProjectionPayloads), verbatim. */
export function frozenEmittedOperationFloor(f: OperationFlags): number {
  const hasBookingOperations = f.bookingFloor > 0;
  const formulaRules = f.formulaFloor > 0;
  return f.chained
    ? DERIVED_CHAIN_OPERATION_READER
    : f.openItemPostings
      ? OPEN_ITEM_POSTING_READER
      : f.documentTaxes
        ? DOCUMENT_TAX_OPERATION_READER
        : f.lineTransitions
          ? LINE_TRANSITION_OPERATION_READER
          : f.documentPosting
            ? DOCUMENT_POSTING_OPERATION_READER
            : f.openItems
              ? OPEN_ITEM_OPERATION_READER
              : f.lineTotals
                ? LINE_TOTALS_OPERATION_READER
                : f.templates
                  ? RECORD_TEMPLATE_OPERATION_READER
                  : hasBookingOperations
                    ? f.bookingFloor
                    : formulaRules
                      ? f.formulaFloor
                      : f.roleNarrowings
                        ? 2
                        : 1;
}

/**
 * projections.ts (stage 1) then compiler.ts decorateV3ProjectionPlans
 * (stage 2), verbatim: the emitted query floor.
 */
export function frozenEmittedQueryFloor(f: QueryFlags): number {
  const stage1 =
    f.displays || f.rollups
      ? Math.max(
          f.displays ? CALCULATED_DISPLAY_QUERY_READER : 0,
          f.rollups ? ROLLUP_QUERY_READER : 0,
          f.derivedTotals ? DERIVED_TOTAL_QUERY_READER : 0,
        )
      : 1;
  if (!f.v3) return stage1;
  return f.readModels || f.listSums || f.rollups
    ? Math.max(
        stage1,
        f.listSums ? 3 : 2,
        f.usage ? BOOKING_USAGE_QUERY_READER : 0,
        f.availability ? BOOKING_AVAILABILITY_QUERY_READER : 0,
        f.optionalDependencies ? OPTIONAL_DEPENDENCY_QUERY_READER : 0,
        f.rollups ? ROLLUP_QUERY_READER : 0,
        f.derivedTotals ? DERIVED_TOTAL_QUERY_READER : 0,
      )
    : stage1;
}

/** compiler.ts verifyCompleteness, verbatim: true when the floors refuse. */
export function frozenCompilerRefuses(
  f: OperationFlags & QueryFlags,
  operationFloor: number,
  queryFloor: number,
): boolean {
  const hasBookingOperations = f.bookingFloor > 0;
  const declaredRules = f.formulaFloor > 0;
  const declaredDisplays = f.displays;
  return Boolean(
    (f.chained
      ? operationFloor !== DERIVED_CHAIN_OPERATION_READER
      : f.openItemPostings
        ? operationFloor !== OPEN_ITEM_POSTING_READER
        : f.documentTaxes
          ? operationFloor !== DOCUMENT_TAX_OPERATION_READER
          : f.lineTransitions
            ? operationFloor !== LINE_TRANSITION_OPERATION_READER
            : f.documentPosting
              ? operationFloor !== DOCUMENT_POSTING_OPERATION_READER
              : f.openItems
                ? operationFloor !== OPEN_ITEM_OPERATION_READER
                : f.lineTotals
                  ? operationFloor !== LINE_TOTALS_OPERATION_READER
                  : f.templates
                    ? operationFloor !== RECORD_TEMPLATE_OPERATION_READER
                    : hasBookingOperations
                      ? operationFloor !== f.bookingFloor
                      : declaredRules && operationFloor !== f.formulaFloor) ||
    (f.derivedTotals
      ? queryFloor !== DERIVED_TOTAL_QUERY_READER
      : f.availability
        ? queryFloor !== BOOKING_AVAILABILITY_QUERY_READER
        : f.rollups
          ? queryFloor !== ROLLUP_QUERY_READER
          : f.usage || f.optionalDependencies
            ? queryFloor !==
              (f.optionalDependencies
                ? OPTIONAL_DEPENDENCY_QUERY_READER
                : BOOKING_USAGE_QUERY_READER)
            : declaredDisplays &&
              queryFloor !== CALCULATED_DISPLAY_QUERY_READER),
  );
}

/** release-repository.ts verifyFormulaProjectionReference, verbatim. */
export function frozenRegistrationRefuses(
  f: OperationFlags & QueryFlags,
  operationFloor: number,
  queryFloor: number,
): boolean {
  const hasBookingOperations = f.bookingFloor > 0;
  const rules = f.formulaFloor > 0;
  return (
    (f.chained
      ? operationFloor !== DERIVED_CHAIN_OPERATION_READER
      : f.openItemPostings
        ? operationFloor !== OPEN_ITEM_POSTING_READER
        : f.documentTaxes
          ? operationFloor !== DOCUMENT_TAX_OPERATION_READER
          : f.lineTransitions
            ? operationFloor !== LINE_TRANSITION_OPERATION_READER
            : f.documentPosting
              ? operationFloor !== DOCUMENT_POSTING_OPERATION_READER
              : f.openItems
                ? operationFloor !== OPEN_ITEM_OPERATION_READER
                : f.lineTotals
                  ? operationFloor !== LINE_TOTALS_OPERATION_READER
                  : f.templates
                    ? operationFloor !== RECORD_TEMPLATE_OPERATION_READER
                    : hasBookingOperations
                      ? operationFloor !== f.bookingFloor
                      : rules
                        ? operationFloor !== f.formulaFloor
                        : operationFloor >=
                          LITERAL_VALIDATION_OPERATION_READER) ||
    (f.derivedTotals
      ? queryFloor !== DERIVED_TOTAL_QUERY_READER
      : f.availability
        ? queryFloor !== BOOKING_AVAILABILITY_QUERY_READER
        : f.rollups
          ? queryFloor !== ROLLUP_QUERY_READER
          : f.optionalDependencies
            ? queryFloor !== OPTIONAL_DEPENDENCY_QUERY_READER
            : f.usage
              ? queryFloor !== BOOKING_USAGE_QUERY_READER
              : f.displays
                ? queryFloor !== CALCULATED_DISPLAY_QUERY_READER
                : queryFloor >= CALCULATED_DISPLAY_QUERY_READER)
  );
}

/**
 * request-runtime-view-service.ts, verbatim: the two floor refusals and the
 * three feature lists the formula/rule check reads.
 */
export function frozenRuntimeView(
  f: OperationFlags & QueryFlags,
  operationFloor: number,
  queryFloor: number,
) {
  const booking = f.bookingFloor > 0;
  const expectedBookingFloor = f.bookingFloor;
  const operationRefused = f.chained
    ? operationFloor !== DERIVED_CHAIN_OPERATION_READER
    : f.openItemPostings
      ? operationFloor !== OPEN_ITEM_POSTING_READER
      : f.documentTaxes
        ? operationFloor !== DOCUMENT_TAX_OPERATION_READER
        : f.lineTransitions
          ? operationFloor !== LINE_TRANSITION_OPERATION_READER
          : f.documentPosting
            ? operationFloor !== DOCUMENT_POSTING_OPERATION_READER
            : f.openItems
              ? operationFloor !== OPEN_ITEM_OPERATION_READER
              : f.lineTotals
                ? operationFloor !== LINE_TOTALS_OPERATION_READER
                : f.templates
                  ? operationFloor !== RECORD_TEMPLATE_OPERATION_READER
                  : booking
                    ? operationFloor !== expectedBookingFloor
                    : operationFloor >= BOOKING_OPERATION_READER;
  const featureFloor = f.derivedTotals
    ? DERIVED_TOTAL_QUERY_READER
    : f.availability
      ? BOOKING_AVAILABILITY_QUERY_READER
      : f.rollups
        ? ROLLUP_QUERY_READER
        : f.optionalDependencies
          ? OPTIONAL_DEPENDENCY_QUERY_READER
          : f.usage
            ? BOOKING_USAGE_QUERY_READER
            : 0;
  const queryRefused = featureFloor
    ? queryFloor !== featureFloor
    : queryFloor >= BOOKING_USAGE_QUERY_READER;
  return {
    operationRefused,
    queryRefused,
    /** operationConsumesRules' otherFeature. */
    consumesRulesOther:
      f.documentPosting ||
      f.openItems ||
      f.lineTotals ||
      booking ||
      f.templates,
    /** formulaDeclaredAboveRuleRungs' features, any. */
    aboveRuleRungs:
      f.lineTransitions ||
      f.documentPosting ||
      f.openItems ||
      f.templates ||
      booking ||
      f.usage ||
      f.lineTotals ||
      f.rollups,
    /** The bound-rules check's "no operation feature". */
    noOperationFeature:
      !f.lineTransitions &&
      !f.documentPosting &&
      !f.openItems &&
      !f.templates &&
      !booking &&
      !f.lineTotals,
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** projections.ts `lineTotalsOf`, verbatim. */
function lineTotalsOf(revision: VersionedNormalizedApplicationPackage) {
  const bound = bindLineTotals(revision);
  return bound.status === 'bound'
    ? bound.binding
    : {
        derived: new Map(),
        totalled: new Map(),
        rollups: new Map(),
        createOnly: new Map(),
        derivedTotals: new Map(),
        chained: false,
        declared: false,
      };
}

/** The release a site read: its parsed definition and stored catalogs. */
export interface SiteRelease {
  /** The compiler's parsed revision. */
  readonly definition: VersionedNormalizedApplicationPackage;
  /** The stored normalized definition bytes (registration and the view). */
  readonly desiredState: Uint8Array;
  readonly operationCatalog: unknown;
  readonly queryCatalog: unknown;
}

/**
 * Each site's presence calls on one release, verbatim (the compiler's
 * emitter, its invariant and decorateV3ProjectionPlans; release
 * registration; the runtime view).
 */
export function sitePredicates(
  release: SiteRelease,
): Record<
  'projections' | 'compiler' | 'registration' | 'view',
  OperationFlags & QueryFlags
> {
  const def = release.definition;
  const normalized = JSON.parse(
    new TextDecoder().decode(release.desiredState),
  ) as unknown;
  const parse = () =>
    parseNormalizedApplicationPackageJson(release.desiredState);
  const lineTotals = lineTotalsOf(def);
  const formula = compileLiteralFormulaRules(def);
  const displays = compileCalculatedDisplayFields(def);
  const v3 = languageHasV3Features(def.languageVersion);
  const hasListSums = def.queries.some(
    (query) => 'listSumFields' in query && Boolean(query.listSumFields),
  );
  const hasReadModels = def.queries.some(
    (query) => 'readModel' in query && Boolean(query.readModel),
  );
  const roleNarrowings = Boolean(
    'operationRoleNarrowings' in def && def.operationRoleNarrowings,
  );
  const projections = {
    chained: lineTotals.chained,
    openItemPostings: hasOpenItemPostings(def),
    documentTaxes: declaresDocumentTaxes(def),
    lineTransitions: lineTransitionGuards(def).size > 0,
    documentPosting: hasDocumentPosting(def),
    openItems: declaresOpenItems(def),
    lineTotals: Boolean(
      lineTotals.derived.size ||
      lineTotals.createOnly.size ||
      lineTotals.totalled.size ||
      zeroComparesStoredMoney(def),
    ),
    templates: hasRecordTemplateBinding(def),
    bookingFloor: hasBookingOperations(def) ? bookingReaderFloor(def) : 0,
    formulaFloor:
      formula.status === 'compiled'
        ? requiredFormulaValidationOperationReader(
            formula.payload.bindings.map(({ rule }) => rule),
          )
        : 0,
    roleNarrowings,
    displays: displays.status === 'compiled' && displays.fields.length > 0,
    rollups: lineTotals.rollups.size > 0,
    derivedTotals: lineTotals.derivedTotals.size > 0,
    readModels: hasReadModels,
    listSums: hasListSums,
    usage: hasBookingUsage(def),
    availability: hasBookingAvailability(def),
    optionalDependencies: declaresOptionalReadModelDependency(def.queries),
    v3,
  };
  const declaredRules =
    def.languageVersion === 'v6' ? def.formulaRules : undefined;
  const declaredDisplays =
    def.languageVersion === 'v6' ? def.calculatedDisplayFields : undefined;
  const readerFloors = lineTotalsReaderFloors(def);
  const compiler = {
    ...projections,
    chained: Boolean(readerFloors?.chained),
    lineTotals: readerFloors?.operation ?? false,
    formulaFloor: declaredRules
      ? requiredFormulaValidationOperationReader(declaredRules)
      : 0,
    displays: Boolean(declaredDisplays),
    derivedTotals: lineTotalsOf(def).derivedTotals.size > 0,
    rollups: lineTotalsOf(def).rollups.size > 0,
  };
  // release-repository.ts: raw JSON, parsed where the site parsed.
  const declaring = (() => {
    const definition =
      isRecord(normalized) &&
      (Object.hasOwn(normalized, 'formulaRules') ||
        Object.hasOwn(normalized, 'calculatedDisplayFields'))
        ? parse()
        : null;
    return definition?.languageVersion === 'v6' ? definition : null;
  })();
  const rules = declaring?.formulaRules ?? [];
  const repoLineTotals =
    isRecord(normalized) &&
    [
      'derivedDecimals',
      'rollups',
      'derivedTotals',
      'createOnlyFields',
      'formulaRules',
    ].some((key) => Object.hasOwn(normalized, key))
      ? lineTotalsReaderFloors(parse())!
      : {
          operation: false,
          query: false,
          chained: false,
          derivedTotals: false,
        };
  const registration = {
    ...projections,
    chained: repoLineTotals.chained,
    openItemPostings: hasOpenItemPostings(normalized),
    documentTaxes: hasDocumentTaxes(normalized),
    lineTransitions: lineTransitionGuards(parse()).size > 0,
    documentPosting: hasDocumentPosting(normalized),
    openItems:
      isRecord(normalized) &&
      ['openItems', 'openItemApplications'].some((key) =>
        Object.hasOwn(normalized, key),
      ) &&
      declaresOpenItems(parse()),
    lineTotals: repoLineTotals.operation,
    templates: hasRecordTemplateBinding(normalized),
    bookingFloor: hasBookingOperations(normalized)
      ? bookingReaderFloor(normalized)
      : 0,
    formulaFloor: rules.length
      ? requiredFormulaValidationOperationReader(rules)
      : 0,
    displays: Boolean((declaring?.calculatedDisplayFields ?? []).length),
    rollups: repoLineTotals.query,
    derivedTotals: repoLineTotals.derivedTotals,
    usage: hasBookingUsage(normalized),
    availability: hasBookingAvailability(normalized),
    optionalDependencies: declaresOptionalReadModelDependency(
      isRecord(normalized) ? normalized.queries : undefined,
    ),
  };
  // request-runtime-view-service.ts: the stored JSON as the definition, and
  // booking, document posting and three query features from the catalogs.
  const raw = normalized as VersionedNormalizedApplicationPackage;
  const viewLineTotals = lineTotalsReaderFloors(raw)!;
  const operationPayload = release.operationCatalog;
  const queryPayload = release.queryCatalog;
  const view = {
    ...projections,
    chained: viewLineTotals.chained,
    openItemPostings: hasOpenItemPostings(raw),
    documentTaxes: hasDocumentTaxes(raw),
    lineTransitions: lineTransitionGuards(raw).size > 0,
    documentPosting: hasDocumentPosting(operationPayload),
    openItems: declaresOpenItems(raw),
    lineTotals: viewLineTotals.operation,
    templates: hasRecordTemplateBinding(raw),
    bookingFloor: bookingReaderFloor(operationPayload),
    rollups: viewLineTotals.query,
    derivedTotals: viewLineTotals.derivedTotals,
    usage: hasBookingUsage(queryPayload),
    availability: hasBookingAvailability(queryPayload),
    optionalDependencies: declaresOptionalReadModelDependency(
      isRecord(queryPayload) ? queryPayload.queries : undefined,
    ),
  };
  return { projections, compiler, registration, view };
}

/** Rule name -> the site flag it replaces (amendment 3). */
export const RULE_FLAG: Readonly<
  Record<string, (f: OperationFlags & QueryFlags) => boolean>
> = Object.freeze({
  BOOKING_FULFILMENT_READER: (f) =>
    f.bookingFloor === BOOKING_FULFILMENT_READER,
  BOOKING_OPERATION_READER: (f) => f.bookingFloor > 0,
  CROSS_FIELD_VALIDATION_OPERATION_READER: (f) =>
    f.formulaFloor === CROSS_FIELD_VALIDATION_OPERATION_READER,
  DERIVED_CHAIN_OPERATION_READER: (f) => f.chained,
  DOCUMENT_POSTING_OPERATION_READER: (f) => f.documentPosting,
  DOCUMENT_TAX_OPERATION_READER: (f) => f.documentTaxes,
  LINE_TOTALS_OPERATION_READER: (f) => f.lineTotals,
  LINE_TRANSITION_OPERATION_READER: (f) => f.lineTransitions,
  LITERAL_VALIDATION_OPERATION_READER: (f) => f.formulaFloor > 0,
  OPEN_ITEM_OPERATION_READER: (f) => f.openItems,
  OPEN_ITEM_POSTING_READER: (f) => f.openItemPostings,
  RECORD_TEMPLATE_OPERATION_READER: (f) => f.templates,
  BOOKING_AVAILABILITY_QUERY_READER: (f) => f.availability,
  BOOKING_USAGE_QUERY_READER: (f) => f.usage,
  CALCULATED_DISPLAY_QUERY_READER: (f) => f.displays,
  DERIVED_TOTAL_QUERY_READER: (f) => f.derivedTotals,
  OPTIONAL_DEPENDENCY_QUERY_READER: (f) => f.optionalDependencies,
  ROLLUP_QUERY_READER: (f) => f.rollups,
  'operation role narrowings': (f) => f.roleNarrowings,
  'query read models': (f) => f.v3 && f.readModels,
  'query list sums': (f) => f.v3 && f.listSums,
});
