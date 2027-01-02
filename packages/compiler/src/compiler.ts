import {
  compiledRoleReads,
  declaresRoleReads,
  roleReadsProblem,
} from '../../canonical-model/src/role-reads.js';
import { ROLE_READS_QUERY_READER } from '../../canonical-model/src/role-reads-schema.js';
import { declaresFunctions } from '../../canonical-model/src/derived-calculation.js';
import { FORMULA_FUNCTION_QUERY_READER } from '../../canonical-model/src/formula-functions.js';
import { keptRecordsProblem } from '../../canonical-model/src/kept-records.js';
import { companyRuleProblem } from '../../canonical-model/src/company-rule.js';
import {
  mergedSteps,
  type MergedDesign,
} from '../../canonical-model/src/merged-steps.js';
import { moveApprovalProblem } from './move-approvals.js';
import {
  CAPABILITY_MOVE_OPERATION_READER,
  declaresCapabilityMoves,
} from '../../canonical-model/src/capability-moves.js';
import {
  declaresMoveArguments,
  declaresTransitionArguments,
  DECLARED_MOVE_ARGUMENT_OPERATION_READER,
  STAGED_CHANGE_WRITER_OPERATION_READER,
  declaresStagedChangeWriter,
  MOVE_ARGUMENT_OPERATION_READER,
  declaresMoveApprovals,
  MOVE_APPROVAL_OPERATION_READER,
} from '../../canonical-model/src/move-approval.js';
import {
  documentPostingReleaseProblem,
  ledgerDimensionCatalogOf,
  storageRelationCarriesCompany,
} from './document-posting-admission.js';
import {
  declaresRecordImport,
  RECORD_IMPORT_OPERATION_READER,
  RECORD_IMPORT_QUERY_READER,
} from '../../canonical-model/src/record-import.js';
import {
  CUSTODY_OPERATION_READER,
  declaresCustody,
  custodyDeclarationProblem,
  custodyStorageMatches,
  custodyCatalogMatches,
} from '../../canonical-model/src/custody.js';
import {
  QUANTITY_ENTRY_OPERATION_READER,
  quantityEntries,
  invalidQuantityEntry,
} from '../../canonical-model/src/quantity-entry.js';
import {
  hasOpenItemAccounts,
  OPEN_ITEM_DETAIL_QUERY_READER,
} from '../../canonical-model/src/open-item-detail.js';
import {
  declaresStatedTotal,
  STATED_TOTAL_OPERATION_READER,
} from '../../canonical-model/src/stated-total.js';
import {
  hasLineFills,
  LINE_FILL_OPERATION_READER,
  lineFillOperations,
  LineFillRefusal,
} from '../../canonical-model/src/line-fill.js';
import {
  LINE_STOCK_APPROVAL,
  LINE_STOCK_APPROVAL_ALTERNATIVE,
  lineStockApprovalProblemOf,
  LINE_STOCK_CANCEL_KEEPS,
  LINE_STOCK_CANCEL_KEEPS_ALTERNATIVE,
  LINE_STOCK_SECOND_HOLD,
  LINE_STOCK_SECOND_HOLD_ALTERNATIVE,
  moveMeaningProblem,
} from '../../canonical-model/src/line-stock.js';
import {
  hasRecordInquiries,
  RECORD_INQUIRY_QUERY_READER,
} from '../../canonical-model/src/read-model-dependencies.js';
import {
  DATE_TIME_COMPONENTS,
  dateTimeComponentId,
  addressColumnId,
  addressComponents,
  COMPILE_WORK,
} from '@north-star/canonical-model';
import {
  hasTransitionGuards,
  TRANSITION_GUARD_OPERATION_READER,
} from '../../canonical-model/src/formula-validation-bindings.js';
import {
  DOCUMENT_TAX_OPERATION_READER,
  declaresDocumentTaxes,
} from '../../canonical-model/src/document-tax.js';
import { compileAddressBindings } from './address.js';
import { compileDateTimeFields } from './date-time.js';
import { compileLogicalFields } from './logical-fields.js';
import {
  BOOKING_USAGE_QUERY_READER,
  bookingAvailabilityReaderFloor,
  hasBookingAvailability,
  hasBookingWindow,
  BOOKING_WINDOW_QUERY_READER,
  hasBookingUsage,
  bookingReaderFloor,
  hasBookingExactSet,
  BOOKING_EXACT_SET_OPERATION_READER,
  BOOKING_CLASS_OPERATION_READER,
  hasBookingClasses,
  hasBookingResourceBlocks,
  hasBookingEligibility,
  bookingDeclarationProblem,
  bookingCatalogTerms,
  bookingUsageCatalogTerms,
  hasBookingOperations,
} from '@north-star/canonical-model';
import { CALCULATED_DISPLAY_QUERY_READER } from '../../canonical-model/src/calculated-display-projection.js';
import {
  declaresOptionalReadModelDependency,
  OPTIONAL_DEPENDENCY_QUERY_READER,
} from '../../canonical-model/src/read-model-dependencies.js';
import {
  CANONICALIZATION_PROFILE_VERSION,
  LANGUAGE_VERSION,
  ADOPTED_LANGUAGE_VERSION,
  NORMALIZATION_PROFILE_VERSION,
  SUPPORTED_LANGUAGE_VERSIONS,
  CanonicalModelError,
  CONTENT_HASH_DOMAIN,
  canonicalLanguageProfileFor,
  languageHasMaterializedStateFields,
  languageHasV3Features,
  canonicalize,
  canonicalizeNormalized,
  canonicalTextAndHash,
  parseNormalizedApplicationPackageJson,
  type CanonicalDiagnostic,
  type NormalizedApplicationPackage,
  type V3NormalizedApplicationPackage,
  type V4NormalizedApplicationPackage,
  type V5NormalizedApplicationPackage,
  type V6NormalizedApplicationPackage,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';

import {
  resolveLegalEntityFamily,
  validateModuleConformance,
  validateUnboundPermissionAcknowledgement,
} from './conformance.js';
import { compilerDiagnostic, finalizeDiagnostics } from './diagnostics.js';
import { billingBindingProblem } from './billing.js';
import { documentEmailProblem } from '../../canonical-model/src/document-email.js';
import {
  amountMatchingIn,
  declaresAmountMatching,
} from '../../canonical-model/src/amount-matching.js';
import {
  declaresRowRules,
  rowRulesIn,
} from '../../canonical-model/src/row-rule.js';
import { farDatesProblem } from '../../canonical-model/src/far-dates.js';
import { askedShortProblem } from '../../canonical-model/src/asked-short.js';
import { changeHistoryProblem } from '../../canonical-model/src/change-history.js';
import { fileImportStops } from '../../canonical-model/src/file-import.js';
import { oddRulesStop } from '../../canonical-model/src/odd-source.js';
import { otherNameProblem } from '../../canonical-model/src/other-names.js';
import { partnerCodeProblem } from '../../canonical-model/src/partner-codes.js';
import { recordTreeProblem } from '../../canonical-model/src/record-tree.js';
import { recordCodeProblem } from '../../canonical-model/src/record-codes.js';
import { recordCopyStops } from '../../canonical-model/src/record-copy.js';
import {
  declaresReadyBefore,
  readyBeforeProblem,
} from '../../canonical-model/src/ready-before.js';
import { engineCatalogue } from '../../canonical-model/src/engine-sources.js';
import { olderMayLackProblem } from '../../canonical-model/src/older-may-lack.js';
import { companyBudgetProblem } from '../../canonical-model/src/company-budget.js';
import { noBillYetProblem } from '../../canonical-model/src/no-bill-yet.js';
import {
  unplacedThings,
  untriedOf,
  withoutUnplacedPages,
} from '../../canonical-model/src/placed-things.js';
import { monthlyBooksProblem } from '../../canonical-model/src/monthly-books.js';
import { ownCompanyBillsProblem } from '../../canonical-model/src/own-company-bills.js';
import { catalogPricingProblem } from '../../canonical-model/src/catalog-pricing.js';
import { orderedCostProblem } from '../../canonical-model/src/ordered-cost.js';
import { dueAgainProblem } from '../../canonical-model/src/due-again.js';
import { recordFollowerProblem } from '../../canonical-model/src/record-follower.js';
import { pagesProblem } from '../../canonical-model/src/own-page.js';
import { outsideFormProblem } from '../../canonical-model/src/outside-form.js';
import { erasingProblem } from '../../canonical-model/src/erasing.js';
import { outsidePageProblem } from '../../canonical-model/src/outside-page.js';
import { outsideViewProblem } from '../../canonical-model/src/outside-view.js';
import { menuCountProblem } from '../../canonical-model/src/menu-count.js';
import { stepDeadlineProblem } from '../../canonical-model/src/step-deadline.js';
import { placePlanProblem } from '../../canonical-model/src/place-plan.js';
import { documentGenerationProblems } from '../../canonical-model/src/document-generation.js';
import {
  WorkflowGrantBindingError,
  WorkflowTriggerBindingError,
} from './workflows.js';
import {
  costQueryReads,
  statesItemCost,
} from './document-stock-dependencies.js';
import { compileDocuments, lockedStageRefusal } from './documents.js';
import { requiredFormulaValidationOperationReader } from '../../canonical-model/src/formula-validation-reader.js';
import {
  hasRecordTemplateBinding,
  RECORD_TEMPLATE_OPERATION_READER,
} from '../../canonical-model/src/record-template.js';
import { compileCalculatedDisplayFields } from './calculated-display-plan.js';
import {
  bindLineTotals,
  lineTotalsReaderFloors,
  readsRollups,
  declaresDatedResolution,
  DATED_RESOLUTION_OPERATION_READER,
  RESOLVED_VALUE_OPERATION_READER,
  DATE_MATHS_OPERATION_READER,
  FILTERED_AGGREGATE_OPERATION_READER,
  FILTERED_AGGREGATE_QUERY_READER,
  NESTED_AGGREGATE_QUERY_READER,
  BOOKED_TIME_QUERY_READER,
  LINE_TIME_TOTAL_QUERY_READER,
  MADE_TOTAL_QUERY_READER,
  TIME_TOTAL_QUERY_READER,
  DERIVED_CHAIN_OPERATION_READER,
  DERIVED_TOTAL_QUERY_READER,
  LINE_TOTALS_OPERATION_READER,
  ROLLUP_QUERY_READER,
} from '../../canonical-model/src/line-totals.js';
import { lineTotalsOf } from './projections.js';
import {
  partsAwayProblem,
  usedOf,
} from '../../canonical-model/src/parts-away.js';
import type { FieldValueContract } from '../../canonical-model/src/field-value.js';
import { withAbsentInputs, withoutUnplaced } from './unplaced.js';
import {
  bindOpenItems,
  declaresOpenItems,
  openItemPostingCatalogMatches,
  OPEN_ITEM_OPERATION_READER,
} from '../../canonical-model/src/open-item.js';
import {
  declaresProgress,
  PROGRESS_OPERATION_READER,
  bindProgress,
  progressCatalogMatches,
} from '../../canonical-model/src/progress.js';
import { bindDocumentMatches } from '../../canonical-model/src/document-match.js';
import {
  PROGRESS_QUERY_READER,
  declaresProgressReader,
  progressReaderCatalogMatches,
} from '../../canonical-model/src/progress-reader.js';
import {
  LINE_TRANSITION_OPERATION_READER,
  lineTransitionGuards,
} from '../../canonical-model/src/line-rows.js';
import {
  DOCUMENT_POSTING_OPERATION_READER,
  hasDocumentPosting,
} from '../../canonical-model/src/document-posting.js';
import {
  ledgerCostObjectCatalog,
  COST_OBJECT_QUERY_READER,
} from '../../canonical-model/src/ledger-cost-object.js';
import {
  hasLedgerDimensions,
  LEDGER_DIMENSION_QUERY_READER,
} from '../../canonical-model/src/ledger-dimension.js';
import {
  hasPostingRules,
  postingRuleCatalog,
  POSTING_RULE_QUERY_READER,
} from '../../canonical-model/src/posting-rule.js';
import { postingReaderMatches } from '../../canonical-model/src/document-posting-engines.js';
import { clockStagesProblem } from '../../canonical-model/src/clock-stages.js';
import { clockAsksProblem } from '../../canonical-model/src/clock-asks.js';
import { clockStartProblem } from '../../canonical-model/src/clock-starts.js';
import { timeClockDeclarationProblem } from '../../canonical-model/src/time-clock.js';
import { workLogDeclarationProblem } from '../../canonical-model/src/work-log.js';
import { stockCostDeclarationProblem } from '../../canonical-model/src/stock-cost.js';
import { gatheredCostDeclarationProblem } from '../../canonical-model/src/gathered-cost.js';
import { linkedStepProblem } from './linked-step-admission.js';
import { guardableMachineIds } from './workflows.js';
import { laterLinkProblem } from '../../canonical-model/src/link-later.js';
import { olderLinksProblem } from '../../canonical-model/src/older-links.js';
import { openedStagesProblem } from '../../canonical-model/src/opened-stages.js';
import { pairWaits } from '../../canonical-model/src/record-hold.js';
import { askedWhenProblem } from '../../canonical-model/src/asked-when.js';
import { givenTextProblem } from '../../canonical-model/src/given-text.js';
import { moveNumberingProblem } from '../../canonical-model/src/field-numbering.js';
import { moveConditionProblem } from '../../canonical-model/src/move-condition.js';
import { directlyWrittenEntityIds } from '../../canonical-model/src/filtered-aggregates.js';
import { openedRecordsProblem } from '../../canonical-model/src/opened-record.js';
import { exchangesAskProblem } from '../../canonical-model/src/exchange-asks.js';
import {
  compileLiteralFormulaRules,
  FORMULA_RULE_PAYLOAD_VERSION,
} from './formula-validation-plan.js';
import {
  canonicalBytes,
  equalBytes,
  hashBytes,
  hashCanonical,
  isSha256,
} from './hash.js';
import {
  legalEntityScopeCatalogEntry,
  appendWorkflowProjection,
  lowerBaseProjectionPayloads,
  queryParameterCatalogEntries,
  requiredProjectionFamily,
  verificationAssertionEntityId,
  type ProjectionPayloadPlan,
} from './projections.js';
import {
  isPredicateLoweringAdmitted,
  lowerQueryAggregate,
  lowerQueryPredicate,
} from './predicate-lowering.js';
import {
  buildStorageTransitionEnvelope,
  buildStorageTransitionEnvelopeFromLegacyTargets,
  AccountLinkDeclarationError,
  validatePhysicalMappingRecords,
  type StorageTargetPayloadV1,
} from './storage.js';
import {
  CHUNK_DESCRIPTOR_VERSION,
  CHUNKING_SCHEME_VERSION,
  COMPILER_ATTESTATION_VERSION,
  COMPILER_SEMANTIC_PROFILE_V2_VERSION,
  COMPILER_SEMANTIC_PROFILE_V4_VERSION,
  compilerSemanticProfileAtLeast,
  COMPILER_VERSION,
  SUPPORTED_COMPILER_SEMANTIC_PROFILE_VERSIONS,
  HASH_ALGORITHM,
  HASH_DOMAINS,
  INCREMENTAL_EQUIVALENCE_INVARIANT,
  OUTPUT_PROTOCOL_VERSION,
  POLICY_MODEL_VERSION,
  PROJECTION_FAMILY_IDS,
  PROJECTION_MANIFEST_VERSION,
  RELEASE_MANIFEST_VERSION,
  REQUIRED_BASE_PROJECTION_FAMILIES,
  REQUIRED_MODULE_PROJECTION_FAMILIES,
  STORAGE_TARGET_PAYLOAD_VERSION,
  STORAGE_TARGET_PAYLOAD_V2_VERSION,
  STORAGE_TARGET_PAYLOAD_V3_VERSION,
  STORAGE_TRANSITION_ENVELOPE_VERSION,
  UNTRUSTED_DEFINITION_SANDBOX_CAPS,
  type CapabilityFact,
  type CompilationNodeContract,
  type CompileFailure,
  type CompileResult,
  type CompilerAttestation,
  type CompilerDependency,
  type CompilerDiagnostic,
  type CompilerExecutionOptions,
  type UnboundPermissionAcknowledgementInput,
  type CompilerInput,
  type CompilerLimits,
  type CompilerSemanticProfile,
  type CompilerSemanticProfileVersion,
  type CompileSuccess,
  type ContentAddressedArtifact,
  type ExpectedActiveRelease,
  type ProjectionManifestEnvelope,
  type ProjectionReference,
  type ReleaseManifestEnvelope,
  type StorageTransitionEnvelope,
} from './protocol.js';

/**
 * The compiler-semantic profile the default profile selects. Keyed exactly as
 * `ADOPTED_LANGUAGE_VERSION` is: adoption is a separate event from the cut, so
 * a newly cut but unadopted profile version is READABLE (a recorded entry
 * compiled under it still reproduces) without becoming any caller's default.
 * Moving this constant moves every release root and retires the serving head
 * to history, which is why ADR-0047 §4 makes it a lineage-minting event.
 */
export const ADOPTED_COMPILER_SEMANTIC_PROFILE_VERSION: CompilerSemanticProfileVersion =
  COMPILER_SEMANTIC_PROFILE_V4_VERSION;

const compilerProfileBase = Object.freeze({
  canonicalizationProfileVersion: CANONICALIZATION_PROFILE_VERSION,
  chunkingSchemeVersion: CHUNKING_SCHEME_VERSION,
  compilerVersion: COMPILER_VERSION,
  hashAlgorithm: HASH_ALGORITHM,
  outputProtocolVersion: OUTPUT_PROTOCOL_VERSION,
  policyModelVersion: POLICY_MODEL_VERSION,
});

// The profile is a point in the (language x compiler-semantic) grid, not a
// point on the language axis alone. Both axes are append-only supported lists.
const supportedCompilerProfiles: readonly CompilerSemanticProfile[] =
  Object.freeze(
    SUPPORTED_LANGUAGE_VERSIONS.flatMap((languageVersion) =>
      SUPPORTED_COMPILER_SEMANTIC_PROFILE_VERSIONS.map(
        (compilerSemanticProfileVersion) =>
          Object.freeze({
            ...compilerProfileBase,
            compilerSemanticProfileVersion,
            languageVersion,
            normalizationProfileVersion:
              canonicalLanguageProfileFor(languageVersion)
                .normalizationProfileVersion,
          }),
      ),
    ),
  );

/**
 * The adoption selection rule, isolated so it can be exercised on a CONSTRUCTED
 * readable set rather than only on today's constants.
 *
 * The defect this exists to catch is "take the latest readable version". That
 * is indistinguishable from the correct rule whenever adoption happens to be
 * the newest cut -- which is true right now on both axes -- so asserting it
 * against live constants alone proves nothing. Given a readable set whose
 * adopted member is NOT its last, the two rules disagree and the wrong one is
 * observable.
 *
 * Fails closed: an adopted version outside the readable set is a programming
 * error, not a silently-substituted default.
 */
export function selectAdoptedProfileVersion<T extends string>(
  readable: readonly T[],
  adopted: T,
): T {
  const selected = readable.find((candidate) => candidate === adopted);
  if (selected === undefined) {
    throw new TypeError(
      `adopted version ${adopted} is not a member of the readable set`,
    );
  }
  return selected;
}

// Keyed to the ADOPTED version, not the latest readable one. A newly cut but
// unadopted version must not silently become every caller's default profile.
// Both axes go through the selector above; neither inlines the rule.
export const DEFAULT_COMPILER_PROFILE: CompilerSemanticProfile =
  supportedCompilerProfiles.find(
    (profile) =>
      profile.languageVersion ===
        selectAdoptedProfileVersion(
          SUPPORTED_LANGUAGE_VERSIONS,
          ADOPTED_LANGUAGE_VERSION,
        ) &&
      profile.compilerSemanticProfileVersion ===
        selectAdoptedProfileVersion(
          SUPPORTED_COMPILER_SEMANTIC_PROFILE_VERSIONS,
          ADOPTED_COMPILER_SEMANTIC_PROFILE_VERSION,
        ),
  )!;

export const MODULE_COMPILER_PROFILE: CompilerSemanticProfile =
  DEFAULT_COMPILER_PROFILE;

export const DEFAULT_COMPILER_LIMITS: CompilerLimits = Object.freeze({
  maximumChunksPerProjection: 4_096,
  maximumDiagnostics: 64,
  maximumOutputBytes: 16_777_216,
});

const projectionCompatibility = Object.freeze({
  additiveInstances: 'allowed' as const,
  minimumReaderProtocolVersion: OUTPUT_PROTOCOL_VERSION,
  retirement: 'requiresNewProtocolOrExplicitOptionality' as const,
  unknownRequiredFamily: 'reject' as const,
  versionChange: 'newFamilyOrPayloadVersion' as const,
});

interface EmittedProjection {
  artifacts: ContentAddressedArtifact[];
  nodeContract: CompilationNodeContract;
  payload: unknown;
  reference: ProjectionReference;
}

export interface HistoricalApplicationReproductionExpectation {
  readonly releaseRoot: string;
}

/**
 * Compiles a package WITHOUT asserting permission governance unless the caller
 * supplies an acknowledgement. This is the fixture and standalone entry point:
 * it mints nothing that is served, and a test compiling a synthetic package
 * owes no acknowledgement of a vacuum it does not ship.
 *
 * **A release build must not use this.** Use `compileApplicationRelease`, whose
 * acknowledgement is a REQUIRED parameter, so a release path cannot omit
 * governance by forgetting an argument -- omission is a type error rather than
 * a silent green build. `test/compiler/g2-module-conformance.test.ts` asserts
 * that no production source under `apps/` or `packages/` calls this function.
 */
export function compileApplication(
  input: CompilerInput,
  options: CompilerExecutionOptions = {},
): CompileResult {
  return compileApplicationInternal(
    input,
    options,
    'current',
    'callerSupplied',
  );
}

/**
 * The RELEASE entry point: current conformance with permission governance
 * REQUIRED rather than optional.
 *
 * `unboundPermissionAcknowledgement` is a required positional parameter, so a
 * caller cannot reach a governed compile without stating what it acknowledges.
 * Governance is also asserted unconditionally here -- a caller that casts
 * around the type and passes a nullish or malformed value is refused with
 * `COMPILER_PERMISSION_ACKNOWLEDGEMENT_INVALID` rather than ungoverned.
 *
 * This exists because round 2 of `policy-unbound-refusal` made the
 * acknowledgement an OPTIONAL execution option, and its review found the
 * defect that made round 1's: an absent admission input silently meant "not
 * governed", so any new release path could compile a permission-bearing
 * package green by forgetting one argument. Absence is no longer a choice a
 * release path can express.
 */
export function compileApplicationRelease(
  input: CompilerInput,
  unboundPermissionAcknowledgement: UnboundPermissionAcknowledgementInput,
  options: Omit<
    CompilerExecutionOptions,
    'unboundPermissionAcknowledgement'
  > = {},
): CompileResult {
  return compileApplicationInternal(
    { ...input },
    { ...options, unboundPermissionAcknowledgement },
    'current',
    'required',
  );
}

/**
 * Reproduces an already-recorded release without applying conformance policy
 * introduced after that release was authored. The expected content-addressed
 * root is mandatory: this entry point cannot mint a new head.
 */
export function reproduceHistoricalApplication(
  input: CompilerInput,
  expectation: HistoricalApplicationReproductionExpectation,
  options: CompilerExecutionOptions = {},
): CompileResult {
  const maximumDiagnostics = validDiagnosticLimit(input?.limits)
    ? input.limits.maximumDiagnostics
    : DEFAULT_COMPILER_LIMITS.maximumDiagnostics;
  if (!isSha256(expectation?.releaseRoot)) {
    return failure(
      [
        compilerDiagnostic(
          'COMPILER_HISTORICAL_REPRODUCTION_MISMATCH',
          'postLoweringValidation',
          '$.historicalReproduction.releaseRoot',
          null,
        ),
      ],
      maximumDiagnostics,
    );
  }
  const result = compileApplicationInternal(
    input,
    options,
    'historicalReproduction',
    'callerSupplied',
  );
  if (result.status === 'failed') return result;
  if (result.releaseRoot !== expectation.releaseRoot) {
    return failure(
      [
        compilerDiagnostic(
          'COMPILER_HISTORICAL_REPRODUCTION_MISMATCH',
          'postLoweringValidation',
          '$.historicalReproduction.releaseRoot',
          expectation.releaseRoot,
        ),
      ],
      maximumDiagnostics,
      result.stagedArtifacts,
    );
  }
  return result;
}

/** What is worked out of the declarations of a design before it is lowered. */
const boundOf = (revision: VersionedNormalizedApplicationPackage) => ({
  formula: compileLiteralFormulaRules(revision),
  displays: compileCalculatedDisplayFields(revision),
  documents: compileDocuments(revision),
  address: compileAddressBindings(revision),
  dateTime: compileDateTimeFields(revision),
  logical: compileLogicalFields(revision),
});
type Bound = ReturnType<typeof boundOf>;
const payloadOf = <P>(
  bound:
    { readonly payload: P } | { readonly message: string } | null | undefined,
): P | undefined => (bound && 'payload' in bound ? bound.payload : undefined);
/** The first of them that cannot be. */
const refusedOf = (bound: Bound) =>
  Object.values(bound).flatMap((one) =>
    one && 'message' in one
      ? [one as { readonly message: string; readonly subjectId?: string }]
      : [],
  )[0];

/** PARTS-1: a box as whoever writes a record is told of it. */
const fieldContractOf = (
  plans: readonly { readonly familyId: string; readonly payload: unknown }[],
  fieldId: string,
): FieldValueContract | undefined =>
  (
    plans.find(
      ({ familyId }) => familyId === PROJECTION_FAMILY_IDS.operationCatalog,
    )?.payload as {
      readonly operations: readonly {
        readonly inputContract?: {
          readonly fields: readonly (FieldValueContract & {
            readonly fieldId: string;
          })[];
        };
      }[];
    }
  ).operations
    .flatMap(({ inputContract }) => inputContract?.fields ?? [])
    .find((one) => one.fieldId === fieldId);

function compileApplicationInternal(
  input: CompilerInput,
  options: CompilerExecutionOptions,
  conformanceMode: 'current' | 'historicalReproduction',
  // `required` is the release contract: assert governance even when the
  // supplied acknowledgement is nullish, so casting around the required
  // parameter is refused instead of silently ungoverning the release.
  permissionGovernance: 'required' | 'callerSupplied',
): CompileResult {
  COMPILE_WORK.compiles += 1;
  const maximumDiagnostics = validDiagnosticLimit(input?.limits)
    ? input.limits.maximumDiagnostics
    : DEFAULT_COMPILER_LIMITS.maximumDiagnostics;
  if (!isSerializableData(input)) {
    return failure(
      [
        compilerDiagnostic(
          'COMPILER_INPUT_NOT_SERIALIZABLE',
          'decodeSchemaCheck',
          '$',
          null,
        ),
      ],
      maximumDiagnostics,
    );
  }

  const inputDiagnostics = [
    ...validateProfile(input.profile),
    ...validateLimits(input.limits),
    ...validateDependencies(input.dependencies),
    ...validateExpectedActive(input.expectedActiveRelease),
  ];
  if (inputDiagnostics.length > 0) {
    return failure(inputDiagnostics, maximumDiagnostics);
  }

  const decoded = decodeNormalizedPackage(input.normalizedDefinitionBytes);
  if ('diagnostics' in decoded) {
    return failure(decoded.diagnostics, maximumDiagnostics);
  }

  const { normalizedDefinitionDigest, packageRevision } = decoded;
  if (
    input.profile.languageVersion !== packageRevision.languageVersion ||
    input.profile.normalizationProfileVersion !==
      packageRevision.normalizationProfileVersion
  ) {
    return failure(
      [
        compilerDiagnostic(
          'COMPILER_PROFILE_UNSUPPORTED',
          'decodeSchemaCheck',
          '$.profile',
          packageRevision.package.packageId,
        ),
      ],
      maximumDiagnostics,
    );
  }
  const symbols = collectSymbols(packageRevision);
  if (symbols.diagnostics.length > 0) {
    return failure(symbols.diagnostics, maximumDiagnostics);
  }
  const resolutionDiagnostics = resolveReferences(packageRevision, symbols);
  if (resolutionDiagnostics.length > 0) {
    return failure(resolutionDiagnostics, maximumDiagnostics);
  }
  const typeDiagnostics = typeCheck(packageRevision);
  if (typeDiagnostics.length > 0) {
    return failure(typeDiagnostics, maximumDiagnostics);
  }

  if (conformanceMode === 'current') {
    const wholeModelDiagnostics = validateWholeModel(
      packageRevision,
      options,
      permissionGovernance,
    );
    if (wholeModelDiagnostics.length > 0) {
      return failure(wholeModelDiagnostics, maximumDiagnostics);
    }
  }

  const formula = compileLiteralFormulaRules(packageRevision);
  const address = compileAddressBindings(packageRevision);
  if (address && 'message' in address) {
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.connectorBindings',
            address.subjectId,
          ),
          rule: address.message,
        },
      ],
      maximumDiagnostics,
    );
  }
  const dateTime = compileDateTimeFields(packageRevision);
  if (dateTime && 'message' in dateTime) {
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            dateTime.path,
            dateTime.subjectId,
          ),
          rule: dateTime.message,
        },
      ],
      maximumDiagnostics,
    );
  }
  const logical = compileLogicalFields(packageRevision);
  if (logical && 'message' in logical) {
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            logical.path,
            logical.subjectId,
          ),
          rule: logical.message,
        },
      ],
      maximumDiagnostics,
    );
  }
  const billingProblem = billingBindingProblem(packageRevision);
  if (billingProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.billingPlans',
            null,
          ),
          rule: billingProblem,
        },
      ],
      maximumDiagnostics,
    );
  // TIME-CLOCK (§5.2): the rules a release carries and its time blocks.
  const timeClockProblem =
    timeClockDeclarationProblem(packageRevision) ??
    clockStagesProblem(packageRevision) ??
    clockStartProblem(packageRevision) ??
    clockAsksProblem(packageRevision);
  if (timeClockProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.timeClockRules',
            timeClockProblem.subject,
          ),
          rule: timeClockProblem.rule,
        },
      ],
      maximumDiagnostics,
    );
  // FREIGHT-COST-1: a cost comes only from a supplier bill that posts.
  // MADE-COST-1: nor go into what is made by a line that is none.
  const stockCostProblem =
    stockCostDeclarationProblem(packageRevision) ??
    gatheredCostDeclarationProblem(packageRevision);
  if (stockCostProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.operations',
            stockCostProblem.subject,
          ),
          rule: stockCostProblem.rule,
        },
      ],
      maximumDiagnostics,
    );
  // WORK-LOG: the blocks a release declares and their log reads.
  const workLogProblem = workLogDeclarationProblem(packageRevision);
  if (workLogProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.operations',
            workLogProblem.subject,
          ),
          rule: workLogProblem.rule,
        },
      ],
      maximumDiagnostics,
    );
  // X5-DOCGEN-3b: only a first-party module admits its own create as a
  // Raise target, and only on a company-owned record type (the target lands
  // in the source's company, I4); a tenant type carrying it is refused here.
  const admissionProblem =
    packageRevision.languageVersion === 'v6'
      ? packageRevision.operations.find((op) => {
          if (!('generationTarget' in op) || !op.generationTarget) return false;
          const entity = packageRevision.entities.find(
            (e) =>
              op.effect.kind === 'createRecordEffect' &&
              e.entityId === op.effect.entity.targetId,
          );
          const family =
            entity &&
            resolveLegalEntityFamily(packageRevision.package.packageId, entity);
          return (
            !entity ||
            /:entity\.custom_/u.test(entity.entityId) ||
            family?.status !== 'classified' ||
            family.classification !== 'entityOwned'
          );
        })
      : undefined;
  if (admissionProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.operations',
            admissionProblem.operationId,
          ),
          rule: "Only a built-in, company-owned record type's own create can be offered to a button.",
        },
      ],
      maximumDiagnostics,
    );
  // X5-DOCGEN: the same binder Customize apply calls (D11).
  const generationProblem = documentGenerationProblems(packageRevision)[0];
  if (generationProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.documentGenerations',
            generationProblem.operationId,
          ),
          rule: generationProblem.message,
        },
      ],
      maximumDiagnostics,
    );
  // BUDGET-CHARTS-1: the same check Customize apply calls.
  const budgetProblem = companyBudgetProblem(packageRevision);
  if (budgetProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.companyBudget',
            budgetProblem.entityId,
          ),
          rule: budgetProblem.message,
        },
      ],
      maximumDiagnostics,
    );
  const olderProblem = olderMayLackProblem(packageRevision);
  if (olderProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.fields.olderMayLack',
            olderProblem.id,
          ),
          rule: olderProblem.message,
        },
      ],
      maximumDiagnostics,
    );
  // HISTORY-1: the same check Customize apply calls.
  const historyProblem = changeHistoryProblem(packageRevision);
  if (historyProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.changeHistories',
            historyProblem.entityId,
          ),
          rule: historyProblem.message,
        },
      ],
      maximumDiagnostics,
    );
  // ASKED-SHORT-1: the same.
  const askedProblem = askedShortProblem(packageRevision);
  if (askedProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.askedShort',
            askedProblem.entityId,
          ),
          rule: askedProblem.message,
        },
      ],
      maximumDiagnostics,
    );
  // GOING-OUT-1: the same.
  const farProblem = farDatesProblem(packageRevision);
  if (farProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.farDates',
            farProblem.entityId,
          ),
          rule: farProblem.message,
        },
      ],
      maximumDiagnostics,
    );
  // EXPLAIN-1: a rule over the company's own records, or its "it is right", that
  // lost what it goes by; one over an engine is idle by itself instead.
  const oddProblem = oddRulesStop(packageRevision);
  if (oddProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.oddRules',
            oddProblem.id,
          ),
          rule: oddProblem.message,
        },
      ],
      maximumDiagnostics,
    );
  // IMPORT-FILE-1: the same check Customize apply calls.
  const fileProblem = fileImportStops(packageRevision);
  if (fileProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.fileImports',
            fileProblem.entityId,
          ),
          rule: fileProblem.message,
        },
      ],
      maximumDiagnostics,
    );
  // SCAN-1: the same check Customize apply calls.
  const codeProblem = recordCodeProblem(packageRevision);
  if (codeProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.recordCodes',
            codeProblem.entityId,
          ),
          rule: codeProblem.message,
        },
      ],
      maximumDiagnostics,
    );
  // COPY-RECORD-1: a copy stands on a type that is there.
  const copyProblem = recordCopyStops(packageRevision);
  if (copyProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.recordCopies',
            copyProblem.entityId,
          ),
          rule: copyProblem.message,
        },
      ],
      maximumDiagnostics,
    );
  // PARTNER-CODES-1: the same check Customize apply calls.
  const partnerProblem = partnerCodeProblem(packageRevision);
  if (partnerProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.partnerCodes',
            partnerProblem.entityId,
          ),
          rule: partnerProblem.message,
        },
      ],
      maximumDiagnostics,
    );
  // OTHER-NAMES-1: the same check Customize apply calls.
  const nameProblem = otherNameProblem(packageRevision);
  if (nameProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.otherNames',
            nameProblem.entityId,
          ),
          rule: nameProblem.message,
        },
      ],
      maximumDiagnostics,
    );
  // RECORD-TREE-1: the same check Customize apply calls.
  const treeProblem = recordTreeProblem(packageRevision);
  if (treeProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.recordTrees',
            treeProblem.treeId,
          ),
          rule: treeProblem.message,
        },
      ],
      maximumDiagnostics,
    );
  // CLOSE-LIST-1: a list that a press waits for is there and can be known whole.
  const readyProblem = readyBeforeProblem(
    declaresReadyBefore(packageRevision)
      ? withoutUnplacedPages(packageRevision)
      : packageRevision,
    () => engineCatalogue(packageRevision).sources,
    () => guardableMachineIds(packageRevision),
  );
  if (readyProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.readyBefore',
            readyProblem.operationId,
          ),
          rule: readyProblem.message,
        },
      ],
      maximumDiagnostics,
    );
  // PRICES-HOME-1: a catalog that lacks a part of its prices prices nothing.
  const pricing = catalogPricingProblem(packageRevision);
  if (pricing)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.catalogPricing',
            pricing,
          ),
          rule: 'The prices of the catalog name a list, link, field or type that is not in the application.',
        },
      ],
      maximumDiagnostics,
    );
  // BOOKS-MONTH-1: the same hosts Customize offers.
  const booksProblem = monthlyBooksProblem(packageRevision);
  if (booksProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.monthlyBooks',
            booksProblem.entityId,
          ),
          rule: booksProblem.message,
        },
      ],
      maximumDiagnostics,
    );
  // ACCRUE-1: the same check Customize apply calls.
  const noBillYetWrong = noBillYetProblem(packageRevision);
  if (noBillYetWrong)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.noBillYetRules',
            noBillYetWrong.subject,
          ),
          rule: noBillYetWrong.message,
        },
      ],
      maximumDiagnostics,
    );
  // INTERCO-BILL-1: the same check Customize apply calls.
  const ownBillsProblem = ownCompanyBillsProblem(packageRevision);
  if (ownBillsProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.ownCompanyBills',
            ownBillsProblem.entityId,
          ),
          rule: ownBillsProblem.message,
        },
      ],
      maximumDiagnostics,
    );
  // SMALL-GAPS-271: the same check Customize apply calls.
  const orderedProblem = orderedCostProblem(packageRevision);
  if (orderedProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.orderedCosts',
            orderedProblem.subject,
          ),
          rule: orderedProblem.message,
        },
      ],
      maximumDiagnostics,
    );
  // RECORD-FOLLOWS-1: the same check Customize apply calls.
  const followerProblem = recordFollowerProblem(packageRevision);
  if (followerProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.recordFollowers',
            'recordFollowers',
          ),
          rule: followerProblem,
        },
      ],
      maximumDiagnostics,
    );
  // SERVICE-DUE-1: the same check Customize apply calls.
  const dueProblem = dueAgainProblem(packageRevision);
  if (dueProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            `$.${dueProblem.block}`,
            dueProblem.subject,
          ),
          rule: dueProblem.message,
        },
      ],
      maximumDiagnostics,
    );
  // FIRST-PAGE-1: the same two checks Customize apply calls.
  const deadline = stepDeadlineProblem(packageRevision);
  const page = pagesProblem(packageRevision);
  if (deadline || page)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            deadline ? '$.stepDeadlines' : '$.firstPages',
            deadline?.subject ?? page!.subject,
          ),
          rule: deadline?.message ?? page!.rule,
        },
      ],
      maximumDiagnostics,
    );
  // OUTSIDE-1: the same check Customize apply calls.
  const outsideView = outsideViewProblem(packageRevision);
  const outsideForm = outsideView ? null : outsideFormProblem(packageRevision);
  const outside =
    outsideView ?? outsideForm ?? outsidePageProblem(packageRevision);
  if (outside)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            outsideView
              ? '$.outsideViews'
              : outsideForm
                ? '$.outsideForms'
                : '$.outsidePages',
            outside.subject,
          ),
          rule: outside.rule,
        },
      ],
      maximumDiagnostics,
    );
  // MENU-COUNT-1: the same check Customize apply calls.
  const menuCount = menuCountProblem(packageRevision);
  if (menuCount)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.menuCounts',
            menuCount.subject,
          ),
          rule: menuCount.rule,
        },
      ],
      maximumDiagnostics,
    );
  // ROUTES-3: the same check Customize apply calls.
  const placeProblem = placePlanProblem(packageRevision);
  if (placeProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.placePlans',
            placeProblem.subject,
          ),
          rule: placeProblem.message,
        },
      ],
      maximumDiagnostics,
    );
  // OUTSIDE-1, E: likewise. A later block that reads a field of a rule stops the
  // rule, and never the design (`erasingNoteOf`).
  const erasing = erasingProblem(packageRevision);
  if (erasing)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.erasings',
            erasing.subject,
          ),
          rule: erasing.rule,
        },
      ],
      maximumDiagnostics,
    );
  // SEND-MAIL-1: the same check Customize apply calls.
  const emailProblem = documentEmailProblem(packageRevision);
  if (emailProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.documentEmails',
            emailProblem.subject,
          ),
          rule: emailProblem.message,
        },
      ],
      maximumDiagnostics,
    );
  const documents = compileDocuments(packageRevision);
  if (documents && 'message' in documents) {
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.documentFields',
            documents.subjectId ?? null,
          ),
          rule: documents.message,
        },
      ],
      maximumDiagnostics,
    );
  }
  if (formula.status === 'refused') {
    const diagnostic = compilerDiagnostic(
      'COMPILER_TYPE_INVALID',
      'typeCheck',
      '$.formulaRules',
      formula.subjectId,
    );
    return failure(
      [{ ...diagnostic, rule: formula.message }],
      maximumDiagnostics,
    );
  }

  const displays = compileCalculatedDisplayFields(packageRevision);
  if (displays.status === 'refused') {
    const diagnostic = compilerDiagnostic(
      'COMPILER_TYPE_INVALID',
      'typeCheck',
      '$.calculatedDisplayFields',
      displays.subjectId,
    );
    return failure(
      [{ ...diagnostic, rule: displays.message }],
      maximumDiagnostics,
    );
  }

  // ADR-0094: derived stored decimals, rollups and create-only fields.
  const invalidQuantity = invalidQuantityEntry(packageRevision);
  if (invalidQuantity)
    return failure(
      [
        compilerDiagnostic(
          'COMPILER_TYPE_INVALID',
          'typeCheck',
          '$.quantityEntries',
          invalidQuantity,
        ),
      ],
      maximumDiagnostics,
    );
  try {
    lineFillOperations(packageRevision);
  } catch (error) {
    if (!(error instanceof LineFillRefusal)) throw error;
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.lineFills',
            '$.lineFills',
          ),
          rule: error.code,
        },
      ],
      maximumDiagnostics,
    );
  }
  const lineTotals = bindLineTotals(packageRevision);
  if (lineTotals.status === 'refused') {
    const diagnostic = compilerDiagnostic(
      'COMPILER_TYPE_INVALID',
      'typeCheck',
      lineTotals.path,
      lineTotals.subjectId,
    );
    return failure(
      [{ ...diagnostic, rule: lineTotals.message }],
      maximumDiagnostics,
    );
  }

  const progress = bindProgress(packageRevision);
  if (progress.status === 'refused') {
    const diagnostic = compilerDiagnostic(
      'COMPILER_TYPE_INVALID',
      'typeCheck',
      progress.path,
      progress.subjectId,
    );
    return failure(
      [{ ...diagnostic, rule: progress.message }],
      maximumDiagnostics,
    );
  }

  // P2P-1: a match rule is checked at compile; it binds nothing into a release.
  const documentMatches = bindDocumentMatches(packageRevision);
  if (documentMatches.status === 'refused') {
    const diagnostic = compilerDiagnostic(
      'COMPILER_TYPE_INVALID',
      'typeCheck',
      documentMatches.path,
      documentMatches.subjectId,
    );
    return failure(
      [{ ...diagnostic, rule: documentMatches.message }],
      maximumDiagnostics,
    );
  }

  // OPEN-ITEM-1: the open-item role and its application type.
  const custodyProblem = custodyDeclarationProblem(packageRevision);
  if (custodyProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.operations.custody',
            custodyProblem,
          ),
          rule: 'The custody operation must bind an authorized source, a complete quantity history and protected record types.',
        },
      ],
      maximumDiagnostics,
    );
  const openItems = bindOpenItems(packageRevision);
  if (openItems.status === 'refused') {
    const diagnostic = compilerDiagnostic(
      'COMPILER_TYPE_INVALID',
      'typeCheck',
      openItems.path,
      openItems.subjectId,
    );
    return failure(
      [{ ...diagnostic, rule: openItems.message }],
      maximumDiagnostics,
    );
  }

  const semanticProfileDigest = hashCanonical(
    HASH_DOMAINS.profile,
    input.profile,
  ).digest;
  const limitsDigest = hashCanonical(HASH_DOMAINS.limits, input.limits).digest;
  const orderedDependencies = [...input.dependencies].sort(compareDependencies);
  const dependencyClosureDigest = hashCanonical(
    HASH_DOMAINS.dependencyClosure,
    orderedDependencies,
  ).digest;
  const cacheInputDigest = hashCanonical(HASH_DOMAINS.cacheInput, {
    dependencyClosureDigest,
    expectedActiveRelease: input.expectedActiveRelease
      ? {
          normalizedDefinitionDigest:
            input.expectedActiveRelease.normalizedDefinitionDigest,
          releaseRoot: input.expectedActiveRelease.releaseRoot,
          storageTargetArtifactRoot:
            input.expectedActiveRelease.storageTargetArtifactRoot,
          storageTargetSemanticDigest:
            input.expectedActiveRelease.storageTargetSemanticDigest,
        }
      : null,
    limitsDigest,
    normalizedDefinitionDigest,
    semanticProfileDigest,
  }).digest;

  const previousStorageTarget = input.expectedActiveRelease
    ? parseStorageTarget(
        input.expectedActiveRelease.storageTargetCanonicalBytes,
      )
    : null;
  let basePlans: ReturnType<typeof decorateV3ProjectionPlans>;
  const lowered = (
    revision: typeof packageRevision,
    { formula, displays, documents, address, dateTime, logical }: Bound,
  ) =>
    decorateV3ProjectionPlans(
      lowerBaseProjectionPayloads(
        projectionDispatchRevision(revision),
        isStorageTargetV1(previousStorageTarget) ? previousStorageTarget : null,
        revision,
        input.profile.compilerSemanticProfileVersion,
        formula.status === 'compiled' ? formula.payload : null,
        displays.status === 'compiled' ? displays.fields : [],
        payloadOf(documents),
        payloadOf(address),
        payloadOf(dateTime),
        payloadOf(logical),
      ),
      revision,
    );
  try {
    basePlans = lowered(packageRevision, {
      formula,
      displays,
      documents,
      address,
      dateTime,
      logical,
    });
  } catch (error) {
    if (error instanceof AccountLinkDeclarationError)
      return failure(
        [
          {
            ...compilerDiagnostic(
              'COMPILER_TYPE_INVALID',
              'typeCheck',
              '$.entities.accountLinkTarget',
              error.subject,
            ),
            rule: error.rule,
          },
        ],
        maximumDiagnostics,
      );
    if (!(error instanceof CanonicalModelError)) throw error;
    return failure(
      error.diagnostics.map(mapCanonicalDiagnostic),
      maximumDiagnostics,
    );
  }
  try {
    appendWorkflowProjection(basePlans, packageRevision, options.workflowsKept);
  } catch (error) {
    if (error instanceof WorkflowTriggerBindingError)
      return failure(
        [
          {
            ...compilerDiagnostic(
              'COMPILER_TYPE_INVALID',
              'typeCheck',
              '$.workflows',
              error.subject,
            ),
            rule: error.rule,
          },
        ],
        maximumDiagnostics,
      );
    if (!(error instanceof WorkflowGrantBindingError)) throw error;
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.workflows',
            error.grantId,
          ),
          rule: 'Workflow grant does not resolve to a supported callable.',
        },
      ],
      maximumDiagnostics,
    );
  }
  // X30-APPROVAL-BLOCK (X5): an approval binds, and no uncovered writer
  // moves the approved lifecycle.
  // COMPANY-RULES-1: a rule stands only on an action it goes with. Asked before
  // the other checks, so that the owner reads the rule's own sentence.
  const ruleProblem = companyRuleProblem(packageRevision);
  if (ruleProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.logicBlocks.uses.proposes',
            ruleProblem.subject,
          ),
          rule: ruleProblem.rule,
        },
      ],
      maximumDiagnostics,
    );
  const approvalProblem = moveApprovalProblem(packageRevision);
  if (approvalProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.stateMachines.transitions.approval',
            approvalProblem.subject,
          ),
          rule: approvalProblem.rule,
        },
      ],
      maximumDiagnostics,
    );
  // MOVE-KIND-1 (owner ruling 2): a line table's own move cannot cancel yet.
  const meaningProblem = moveMeaningProblem(packageRevision);
  if (meaningProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.stateMachines.transitions.meaning',
            meaningProblem.subject,
          ),
          rule: meaningProblem.rule,
        },
      ],
      maximumDiagnostics,
    );
  // BOOKING-EDGES-1: a move's condition is one the state writer can decide.
  const conditionProblem =
    moveConditionProblem(
      packageRevision,
      guardableMachineIds(packageRevision),
      () => directlyWrittenEntityIds(packageRevision as never),
    ) ??
    givenTextProblem(packageRevision) ??
    askedWhenProblem(packageRevision);
  if (conditionProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.stateMachines.transitions.conditions',
            conditionProblem.subject,
          ),
          rule: conditionProblem.rule,
        },
      ],
      maximumDiagnostics,
    );
  // SMALL-GAPS-275: every way an action is made gives its number.
  const numberProblem = moveNumberingProblem(
    packageRevision,
    guardableMachineIds(packageRevision),
  );
  if (numberProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.fields.numbering',
            numberProblem.subject,
          ),
          rule: numberProblem.rule,
        },
      ],
      maximumDiagnostics,
    );
  // JOB-RIGHT-1: what a record type keeps is something the writer can decide.
  const keptProblem = keptRecordsProblem(
    packageRevision,
    guardableMachineIds(packageRevision),
  );
  if (keptProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.operations.effect.keeps',
            keptProblem.subject,
          ),
          rule: keptProblem.rule,
        },
      ],
      maximumDiagnostics,
    );
  // READ-SCOPE-1: nothing in the application shows what a role is kept from.
  // Every recorded design compiles here: what is asked only of a change that is
  // being saved is asked where it is applied (MARKUP-1, BATCH-275).
  const roleReadProblem = roleReadsProblem(packageRevision, 'recorded');
  if (roleReadProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.roleReads',
            roleReadProblem.subject,
          ),
          rule: roleReadProblem.rule,
        },
      ],
      maximumDiagnostics,
    );
  // GREEN-TAG-1: a step opens only a record that can be made whole.
  const openedProblem = openedRecordsProblem(packageRevision);
  if (openedProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.operations.opens',
            openedProblem.subject,
          ),
          rule: openedProblem.rule,
        },
      ],
      maximumDiagnostics,
    );
  // EXCHANGE-ASKS-1: an exchange asks and writes down only what can be done.
  const askProblem = exchangesAskProblem(packageRevision);
  if (askProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.operations.booking.asks',
            askProblem.subject,
          ),
          rule: askProblem.rule,
        },
      ],
      maximumDiagnostics,
    );
  // LINK-SET-LATER S3: nor is a link changed that something fixed rests on.
  const linkName = (id: string) =>
    packageRevision.entities.find(
      ({ entityId }) =>
        entityId ===
        packageRevision.relations.find((r) => r.relationId === id)?.targetEntity
          .targetId,
    )?.label ?? id;
  // CHANGE-JOIN-1: nor is an older record asked for a link nobody can choose.
  const fixedLink =
    laterLinkProblem(packageRevision, linkName) ??
    olderLinksProblem(packageRevision, linkName)?.message;
  if (fixedLink)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.operations.effect.later',
            packageRevision.package.packageId,
          ),
          rule: fixedLink,
        },
      ],
      maximumDiagnostics,
    );
  // GREEN-TAG-1 (review B1): what was settled is never edited afterwards.
  const openedStages = openedStagesProblem(packageRevision);
  if (openedStages)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.operations.precondition',
            openedStages.subject,
          ),
          rule: openedStages.rule,
        },
      ],
      maximumDiagnostics,
    );
  // BOOKING-EDGES-1: no record waits for one that waits for it. A design with
  // only the older guard rules may be live: Customize refuses a new one, and
  // the compiler does not stop that company's other changes.
  const mutualWait = pairWaits(packageRevision).find((one) => !one.older);
  if (mutualWait)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.stateMachines.transitions',
            mutualWait.subject,
          ),
          rule: mutualWait.rule,
        },
      ],
      maximumDiagnostics,
    );
  // BOOKED-STAGES-1: a stage that stops edits really stops them.
  const editedWhileLocked = lockedStageRefusal(packageRevision);
  if (editedWhileLocked)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.stateMachines.states.editing',
            editedWhileLocked.subjectId,
          ),
          rule: editedWhileLocked.message,
        },
      ],
      maximumDiagnostics,
    );
  // LINKED-STEP S1 (note §2): a step binds by its admission rules, each
  // refused by its own sentence.
  const stepProblem = linkedStepProblem(
    packageRevision,
    basePlans.find(
      (plan) => plan.familyId === PROJECTION_FAMILY_IDS.storageTarget,
    )?.payload as StorageTargetPayloadV1 | undefined,
    {
      progressOperationIds: new Set(
        progress.status === 'bound' ? progress.operations.keys() : [],
      ),
      revision: packageRevision,
    },
  );
  if (stepProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.stateMachines.transitions.linkedSteps',
            stepProblem.subject,
          ),
          rule: stepProblem.rule,
        },
      ],
      maximumDiagnostics,
    );
  if (conformanceMode === 'current') {
    const resolveStorageDiagnostics = validateResolveStorageConformance(
      packageRevision,
      basePlans,
    );
    const searchStorageDiagnostics = validateSearchStorageConformance(
      packageRevision,
      basePlans,
    );
    const storageConformanceDiagnostics = [
      ...resolveStorageDiagnostics,
      ...searchStorageDiagnostics,
      ...validateDisclosureTierEmission(
        packageRevision,
        input.profile.compilerSemanticProfileVersion,
      ),
    ];
    if (storageConformanceDiagnostics.length > 0) {
      return failure(storageConformanceDiagnostics, maximumDiagnostics);
    }
  }
  const emit = (plans: typeof basePlans) =>
    emitScheduledProjections(
      plans,
      normalizedDefinitionDigest,
      semanticProfileDigest,
      orderedDependencies.map((dependency) => dependency.contentDigest),
      cacheInputDigest,
      options.projectionSchedule ?? 'canonical',
    );
  const emittedBase = emit(basePlans);
  const storageProjection = emittedBase.find(
    (entry) => entry.reference.familyId === PROJECTION_FAMILY_IDS.storageTarget,
  );
  if (!storageProjection) {
    return failure(
      [
        compilerDiagnostic(
          'COMPILER_PROJECTION_INVARIANT_FAILED',
          'postLoweringValidation',
          '$.projections',
          packageRevision.package.packageId,
        ),
      ],
      maximumDiagnostics,
      flattenArtifacts(emittedBase),
    );
  }
  if (
    languageUsesModuleProjectionShape(packageRevision.languageVersion) &&
    isStorageTargetV1(storageProjection.payload)
  ) {
    const mappingDiagnostics = validatePhysicalMappingRecords(
      storageProjection.payload.physicalMapping.records,
    );
    if (mappingDiagnostics.length > 0) {
      return failure(
        mappingDiagnostics,
        maximumDiagnostics,
        flattenArtifacts(emittedBase),
      );
    }
  }

  const transition = input.expectedActiveRelease
    ? lowerStorageTransition(
        packageRevision,
        input.expectedActiveRelease,
        previousStorageTarget!,
        storageProjection,
        normalizedDefinitionDigest,
        semanticProfileDigest,
        orderedDependencies.map((dependency) => dependency.contentDigest),
        cacheInputDigest,
      )
    : null;
  if (transition && 'diagnostic' in transition) {
    return failure(
      [transition.diagnostic],
      maximumDiagnostics,
      flattenArtifacts(emittedBase),
    );
  }

  const whole = transition ? [...emittedBase, transition] : emittedBase;
  // PARTS-1: the design was checked whole, and its storage is whole. All the rest
  // is lowered from the design as the company uses it.
  const inUse = usedOf(packageRevision);
  const awayProblem = partsAwayProblem(
    packageRevision,
    (fieldId) => fieldContractOf(basePlans, fieldId),
    inUse,
  );
  if (awayProblem)
    return failure(
      [
        {
          ...compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.partsAway',
            awayProblem.subject,
          ),
          rule: awayProblem.rule,
        },
      ],
      maximumDiagnostics,
    );
  const used = inUse.design;
  if (used !== packageRevision) {
    const bound = boundOf(used);
    const refused = refusedOf(bound);
    if (refused)
      return failure(
        [
          {
            ...compilerDiagnostic(
              'COMPILER_TYPE_INVALID',
              'typeCheck',
              '$.partsAway',
              refused.subjectId ?? null,
            ),
            rule: refused.message,
          },
        ],
        maximumDiagnostics,
      );
    const plans = lowered(used, bound).map((plan) =>
      plan.familyId === PROJECTION_FAMILY_IDS.storageTarget
        ? basePlans.find(({ familyId }) => familyId === plan.familyId)!
        : plan.familyId === PROJECTION_FAMILY_IDS.operationCatalog
          ? withAbsentInputs(plan, packageRevision)
          : plan,
    );
    appendWorkflowProjection(plans, used, options.workflowsKept);
    basePlans = plans;
  }
  const completenessDiagnostics = verifyCompleteness(packageRevision, whole);
  if (completenessDiagnostics.length > 0) {
    return failure(
      completenessDiagnostics,
      maximumDiagnostics,
      sortArtifacts(flattenArtifacts(whole)),
    );
  }
  // BOOKS-PARTS-1: the design is checked whole. What it did not place of an
  // engine's parts is then retired in what is released, as the last thing.
  const unplaced = unplacedThings(used);
  const emitted =
    unplaced.size || used !== packageRevision
      ? [
          ...emit(
            withoutUnplaced(basePlans, unplaced, untriedOf(used, unplaced)),
          ),
          ...(transition ? [transition] : []),
        ]
      : whole;
  const stagedArtifacts = sortArtifacts(flattenArtifacts(emitted));

  const totalStagedBytes = stagedArtifacts.reduce(
    (sum, artifact) => sum + artifact.canonicalBytes.byteLength,
    0,
  );
  if (totalStagedBytes > input.limits.maximumOutputBytes) {
    return failure(
      [
        compilerDiagnostic(
          'COMPILER_OUTPUT_LIMIT_EXCEEDED',
          'emit',
          '$.artifacts',
          packageRevision.package.packageId,
        ),
      ],
      maximumDiagnostics,
      stagedArtifacts,
    );
  }

  const projections = emitted
    .map((entry) => entry.reference)
    .sort((left, right) => compare(left.instanceId, right.instanceId));
  const capabilityFacts = buildCapabilityFacts(packageRevision);
  const releaseManifest: ReleaseManifestEnvelope = {
    artifactClosure: stagedArtifacts
      .map((artifact) => artifact.contentHash)
      .sort(compare),
    cacheInputDigest,
    canonicalizationProfileVersion:
      input.profile.canonicalizationProfileVersion,
    capabilityFacts,
    // From the SELECTED profile, not the module constant: a historical
    // reproduction re-emits the profile version it was recorded under
    // (ADR-0047 §5), and only then does its recorded root reproduce.
    compilerSemanticProfileVersion:
      input.profile.compilerSemanticProfileVersion,
    compilerVersion: COMPILER_VERSION,
    completeSnapshot: true,
    dependencyClosureDigest,
    hashAlgorithm: HASH_ALGORITHM,
    kind: 'releaseManifest',
    languageVersion: languageHasV3Features(packageRevision.languageVersion)
      ? packageRevision.languageVersion
      : LANGUAGE_VERSION,
    limitsDigest,
    manifestVersion: RELEASE_MANIFEST_VERSION,
    normalizationProfileVersion: languageHasV3Features(
      packageRevision.languageVersion,
    )
      ? canonicalLanguageProfileFor(packageRevision.languageVersion)
          .normalizationProfileVersion
      : NORMALIZATION_PROFILE_VERSION,
    normalizedDefinitionDigest,
    outputProtocolVersion: OUTPUT_PROTOCOL_VERSION,
    policyDecisionDependency: 'liveCurrentDenyCapable',
    policyModelVersion: POLICY_MODEL_VERSION,
    projections,
    runtimeOverlayEvaluation: 'forbidden',
    semanticProfileDigest,
  };
  const releaseManifestBytes = canonicalBytes(releaseManifest);
  if (
    totalStagedBytes + releaseManifestBytes.byteLength >
    input.limits.maximumOutputBytes
  ) {
    return failure(
      [
        compilerDiagnostic(
          'COMPILER_OUTPUT_LIMIT_EXCEEDED',
          'emit',
          '$.artifacts',
          packageRevision.package.packageId,
        ),
      ],
      maximumDiagnostics,
      stagedArtifacts,
    );
  }
  const releaseRoot = hashBytes(
    HASH_DOMAINS.releaseManifest,
    releaseManifestBytes,
  );
  const releaseArtifact: ContentAddressedArtifact = {
    artifactKind: 'releaseManifest',
    canonicalBytes: releaseManifestBytes,
    contentHash: releaseRoot,
    domainTag: HASH_DOMAINS.releaseManifest,
    kind: 'contentAddressedArtifact',
    mediaType: 'application/vnd.northstar.canonical+json',
  };
  const allArtifacts = sortArtifacts([...stagedArtifacts, releaseArtifact]);
  const nodeContracts = emitted
    .map((entry) => entry.nodeContract)
    .sort((left, right) => compare(left.stableNodeId, right.stableNodeId));
  const attestation = compilerAttestationFromManifest(
    releaseManifest,
    releaseRoot,
  );

  return {
    attestation,
    bundle: {
      artifacts: allArtifacts,
      kind: 'compiledReleaseBundle',
      nodeContracts,
      outputProtocolVersion: OUTPUT_PROTOCOL_VERSION,
      releaseManifest,
      releaseManifestBytes,
    },
    diagnostics: [],
    releaseRoot,
    normalizedDefinitionBytes: input.normalizedDefinitionBytes,
    stagedArtifacts: allArtifacts,
    status: 'compiled',
  };
}

function validateResolveStorageConformance(
  packageRevision: VersionedNormalizedApplicationPackage,
  plans: readonly ProjectionPayloadPlan[],
): CompilerDiagnostic[] {
  const storagePlan = plans.find(
    (plan) => plan.familyId === PROJECTION_FAMILY_IDS.storageTarget,
  );
  if (!storagePlan || !isStorageTargetV1(storagePlan.payload)) return [];
  const storageByEntity = new Map(
    storagePlan.payload.entities.map((entity) => [entity.entityId, entity]),
  );
  type VersionedQuery =
    VersionedNormalizedApplicationPackage['queries'][number];
  const resolveByEntity = new Map<string, VersionedQuery[]>();
  for (const query of packageRevision.queries) {
    if (
      query.lifecycle !== 'active' ||
      query.tier !== 'q0' ||
      query.queryType !== 'resolve'
    ) {
      continue;
    }
    const sourceEntityId = query.sourceEntity.targetId;
    const queries = resolveByEntity.get(sourceEntityId) ?? [];
    resolveByEntity.set(sourceEntityId, [...queries, query]);
  }
  const diagnostics: CompilerDiagnostic[] = [];
  for (const entity of packageRevision.entities.filter(
    (candidate) => candidate.lifecycle === 'active',
  )) {
    const storageEntity = storageByEntity.get(entity.entityId);
    if (!storageEntity) continue;
    const textBackedColumns = storageEntity.columns.filter((column) =>
      /^(?:text|character varying|varchar)/u.test(column.postgresqlType),
    );
    const resolveQueries = resolveByEntity.get(entity.entityId) ?? [];
    if (textBackedColumns.length > 0 && resolveQueries.length === 0) {
      diagnostics.push(
        compilerDiagnostic(
          'COMPILER_RESOLVE_QUERY_REQUIRED',
          'postLoweringValidation',
          '$.entities.resolveQuery',
          entity.entityId,
        ),
      );
    }
    const columnsById = new Map(
      storageEntity.columns.map((column) => [column.canonicalFieldId, column]),
    );
    for (const query of resolveQueries) {
      for (const [index, matchKey] of (
        query.resolveMatchKeys ?? []
      ).entries()) {
        const column = columnsById.get(matchKey.field.targetId);
        if (
          column &&
          /^(?:text|character varying|varchar)/u.test(column.postgresqlType)
        ) {
          continue;
        }
        diagnostics.push(
          compilerDiagnostic(
            'COMPILER_RESOLVE_MATCH_KEY_STORAGE_UNSUPPORTED',
            'postLoweringValidation',
            '$.queries.resolveMatchKeys.field',
            matchKey.matchKeyId,
            index,
          ),
        );
      }
    }
  }
  return diagnostics;
}

/**
 * ADR-0041 §2 at the projection seam: a declared shape is honoured or refused,
 * never quietly coerced.
 *
 * `disclosureTier` is emitted only under a profile version that carries it. A
 * package that DECLARES a tier and is compiled under an earlier profile
 * therefore produces a manifest with no tier at all -- the declaration is
 * neither honoured nor refused, and the author has no way to learn it was
 * dropped. That is the same defect `onDemand` already refuses by name, one layer
 * up: there the value has no meaning, here the profile has no slot to put it in.
 *
 * Scoped to `current` conformance by its caller, so historical reproduction is
 * untouched: a recorded entry is recompiled under the profile its own
 * attestation names (ADR-0047 §5), and this must never newly refuse one.
 */
function validateDisclosureTierEmission(
  packageRevision: VersionedNormalizedApplicationPackage,
  compilerSemanticProfileVersion: CompilerSemanticProfileVersion,
): CompilerDiagnostic[] {
  if (
    compilerSemanticProfileAtLeast(
      compilerSemanticProfileVersion,
      COMPILER_SEMANTIC_PROFILE_V2_VERSION,
    )
  ) {
    return [];
  }
  return packageRevision.surfaces.flatMap((surface) =>
    surface.slots
      .filter((slot) => slot.disclosureTier !== undefined)
      .map((slot) =>
        compilerDiagnostic(
          'COMPILER_DISCLOSURE_TIER_NOT_EMITTED',
          'postLoweringValidation',
          '$.surfaces.slots.disclosureTier',
          slot.slotId,
        ),
      ),
  );
}

function validateSearchStorageConformance(
  packageRevision: VersionedNormalizedApplicationPackage,
  plans: readonly ProjectionPayloadPlan[],
): CompilerDiagnostic[] {
  const storagePlan = plans.find(
    (plan) => plan.familyId === PROJECTION_FAMILY_IDS.storageTarget,
  );
  if (!storagePlan || !isStorageTargetV1(storagePlan.payload)) return [];
  const storageByEntity = new Map(
    storagePlan.payload.entities.map((entity) => [entity.entityId, entity]),
  );
  type VersionedQuery =
    VersionedNormalizedApplicationPackage['queries'][number];
  const searchByEntity = new Map<string, VersionedQuery[]>();
  for (const query of packageRevision.queries) {
    if (
      query.lifecycle !== 'active' ||
      query.tier !== 'q0' ||
      query.queryType !== 'search'
    ) {
      continue;
    }
    const sourceEntityId = query.sourceEntity.targetId;
    const queries = searchByEntity.get(sourceEntityId) ?? [];
    searchByEntity.set(sourceEntityId, [...queries, query]);
  }
  const diagnostics: CompilerDiagnostic[] = [];
  for (const entity of packageRevision.entities.filter(
    (candidate) => candidate.lifecycle === 'active',
  )) {
    const storageEntity = storageByEntity.get(entity.entityId);
    if (!storageEntity) continue;
    const capableColumns = storageEntity.columns.filter(
      (column) =>
        (column.fieldContract.fieldKind === 'textFieldType' ||
          column.fieldContract.fieldKind === 'enumFieldType') &&
        /^(?:text|character varying|varchar)/u.test(column.postgresqlType),
    );
    const capableColumnIds = new Set(
      capableColumns.map((column) => column.canonicalFieldId),
    );
    const searchQueries = searchByEntity.get(entity.entityId) ?? [];
    if (capableColumns.length > 0 && searchQueries.length === 0) {
      diagnostics.push(
        compilerDiagnostic(
          'COMPILER_SEARCH_QUERY_REQUIRED',
          'postLoweringValidation',
          '$.entities.searchQuery',
          entity.entityId,
        ),
      );
    }
    if (capableColumns.length === 0 && searchQueries.length > 0) {
      for (const [index, query] of searchQueries.entries()) {
        diagnostics.push(
          compilerDiagnostic(
            'COMPILER_SEARCH_QUERY_STORAGE_UNSUPPORTED',
            'postLoweringValidation',
            '$.queries.queryType',
            query.queryId,
            index,
          ),
        );
      }
      continue;
    }
    const columnsById = new Map(
      storageEntity.columns.map((column) => [column.canonicalFieldId, column]),
    );
    for (const [index, query] of searchQueries.entries()) {
      const hasUsableSelection =
        'selections' in query &&
        query.selections.some((selection) => {
          const fieldId = selection.field.targetId;
          return (
            capableColumnIds.has(fieldId) &&
            columnsById.get(fieldId)?.searchMapping === 'normalizedTextIndex'
          );
        });
      if (hasUsableSelection) continue;
      diagnostics.push(
        compilerDiagnostic(
          'COMPILER_SEARCH_SELECTION_STORAGE_UNUSABLE',
          'postLoweringValidation',
          '$.queries.selections',
          query.queryId,
          index,
        ),
      );
    }
  }
  return diagnostics;
}

export function expectedActiveReleaseFrom(
  compiled: CompileSuccess,
): ExpectedActiveRelease {
  const reference = compiled.bundle.releaseManifest.projections.find(
    (entry) => entry.familyId === PROJECTION_FAMILY_IDS.storageTarget,
  );
  if (!reference) throw new Error('compiled bundle has no storage target');
  const manifestArtifact = compiled.bundle.artifacts.find(
    (entry) =>
      entry.artifactKind === 'projectionManifest' &&
      entry.contentHash === reference.artifactRoot,
  );
  if (!manifestArtifact) {
    throw new Error(
      'compiled bundle has no storage target projection manifest',
    );
  }
  const manifest = JSON.parse(
    new TextDecoder().decode(manifestArtifact.canonicalBytes),
  ) as ProjectionManifestEnvelope;
  const chunkHash = manifest.chunks[0]?.contentHash;
  const chunk = compiled.bundle.artifacts.find(
    (entry) =>
      entry.artifactKind === 'projectionChunk' &&
      entry.contentHash === chunkHash,
  );
  if (!chunk) throw new Error('compiled bundle has no storage target chunk');
  return {
    ...(compiled.normalizedDefinitionBytes && {
      normalizedDefinitionBytes: compiled.normalizedDefinitionBytes,
    }),
    normalizedDefinitionDigest:
      compiled.bundle.releaseManifest.normalizedDefinitionDigest,
    releaseManifestBytes: compiled.bundle.releaseManifestBytes,
    releaseRoot: compiled.releaseRoot,
    storageTargetArtifactRoot: reference.artifactRoot,
    storageTargetCanonicalBytes: chunk.canonicalBytes,
    storageTargetProjectionManifestBytes: manifestArtifact.canonicalBytes,
    storageTargetSemanticDigest: reference.semanticDigest,
  };
}

function decodeNormalizedPackage(bytes: Uint8Array):
  | {
      normalizedDefinitionDigest: string;
      packageRevision: MergedDesign<VersionedNormalizedApplicationPackage>;
    }
  | { diagnostics: CompilerDiagnostic[] } {
  try {
    const packageRevision = parseNormalizedApplicationPackageJson(bytes);
    const canonical = canonicalTextAndHash(
      canonicalizeNormalized(packageRevision),
    );
    if (!equalBytes(bytes, canonical.bytes)) {
      return {
        diagnostics: [
          compilerDiagnostic(
            'COMPILER_INPUT_NOT_CANONICAL',
            'decodeSchemaCheck',
            '$',
            packageRevision.package.packageId,
          ),
        ],
      };
    }
    return {
      normalizedDefinitionDigest: canonical.contentHash,
      // COMPANY-RULES-1: joined once, first; every check and projection below
      // works on the actions' whole lists. The definition's bytes stay as stored.
      packageRevision: mergedSteps(packageRevision),
    };
  } catch (error) {
    if (error instanceof CanonicalModelError) {
      return {
        diagnostics: error.diagnostics.map(mapCanonicalDiagnostic),
      };
    }
    return {
      diagnostics: [
        compilerDiagnostic(
          'COMPILER_DEFINITION_INVALID',
          'decodeSchemaCheck',
          '$',
          null,
        ),
      ],
    };
  }
}

function mapCanonicalDiagnostic(
  diagnostic: CanonicalDiagnostic,
  index: number,
): CompilerDiagnostic {
  return {
    acceptedAlternative: diagnostic.acceptedAlternative,
    code: diagnostic.code,
    diagnosticVersion: 'northstar.compiler-diagnostic/v0-experimental',
    occurrenceIndex: index,
    path: diagnostic.path,
    phase: 'decodeSchemaCheck',
    rule: diagnostic.rule,
    severity: 'error',
    subjectId: diagnostic.objectId,
  };
}

interface CompilerSymbols {
  byId: Map<string, string>;
  diagnostics: CompilerDiagnostic[];
  references: Map<string, Set<string>>;
}

function collectSymbols(
  packageRevision: VersionedNormalizedApplicationPackage,
): CompilerSymbols {
  const byId = new Map<string, string>();
  const diagnostics: CompilerDiagnostic[] = [];
  const references = new Map<string, Set<string>>([
    ['capabilityReference', new Set<string>()],
    ['entityReference', new Set<string>()],
    ['fieldReference', new Set<string>()],
    ['moduleReference', new Set<string>()],
    ['opaqueSurfaceContentReference', new Set<string>()],
    ['operationReference', new Set<string>()],
    ['permissionReference', new Set<string>()],
    ['queryReference', new Set<string>()],
    ['queryParameterReference', new Set<string>()],
    ['stateMachineReference', new Set<string>()],
    ['stateReference', new Set<string>()],
    ['storageMappingReference', new Set<string>()],
    ['surfaceReference', new Set<string>()],
    ['transitionReference', new Set<string>()],
    ['unitReference', new Set<string>()],
  ]);
  const add = (id: string, kind: string, referenceKinds: string[]) => {
    const existing = byId.get(id);
    if (existing) {
      diagnostics.push(
        compilerDiagnostic(
          'COMPILER_SYMBOL_DUPLICATE',
          'collectSymbols',
          '$',
          id,
        ),
      );
      return;
    }
    byId.set(id, kind);
    for (const referenceKind of referenceKinds) {
      references.get(referenceKind)?.add(id);
    }
  };

  add(packageRevision.package.packageId, packageRevision.package.kind, []);
  for (const value of packageRevision.modules) {
    add(value.moduleId, value.kind, ['moduleReference']);
  }
  for (const value of packageRevision.entities) {
    add(value.entityId, value.kind, ['entityReference']);
  }
  for (const value of packageRevision.fields) {
    add(value.fieldId, value.kind, ['fieldReference']);
  }
  for (const value of packageRevision.relations) {
    add(value.relationId, value.kind, []);
  }
  const materializedStateFields = languageHasMaterializedStateFields(
    packageRevision.languageVersion,
  );
  for (const machine of packageRevision.stateMachines) {
    add(machine.machineId, machine.kind, ['stateMachineReference']);
    // From v5 the state field and the states are owned by the materialized
    // field and its enum options, already registered by the `fields` loop
    // above. They are still resolvable as `stateReference` targets -- a
    // transition names them -- but registering them again here would make the
    // machine a second owner, which is what `COMPILER_SYMBOL_DUPLICATE` caught.
    if (!materializedStateFields) {
      add(machine.stateField.fieldId, machine.stateField.kind, []);
    }
    for (const state of machine.states) {
      if (materializedStateFields) {
        references.get('stateReference')!.add(state.stateId);
      } else {
        add(state.stateId, state.kind, ['stateReference']);
      }
    }
    for (const transition of machine.transitions) {
      add(transition.transitionId, transition.kind, ['transitionReference']);
    }
  }
  for (const surface of packageRevision.surfaces) {
    add(surface.surfaceId, surface.kind, ['surfaceReference']);
    for (const slot of surface.slots) add(slot.slotId, slot.kind, []);
  }
  for (const query of packageRevision.queries) {
    add(query.queryId, query.kind, ['queryReference']);
    for (const matchKey of query.resolveMatchKeys ?? []) {
      add(matchKey.matchKeyId, matchKey.kind, []);
    }
    if (query.queryType === 'aggregate') {
      add(query.aggregate.selectionId, query.aggregate.kind, []);
      for (const parameter of query.parameters) {
        add(parameter.parameterId, parameter.kind, ['queryParameterReference']);
      }
    } else {
      for (const selection of query.selections) {
        add(selection.selectionId, selection.kind, []);
      }
    }
  }
  for (const value of packageRevision.operations) {
    add(value.operationId, value.kind, ['operationReference']);
  }
  for (const value of packageRevision.permissions) {
    add(value.permissionId, value.kind, ['permissionReference']);
  }
  for (const value of packageRevision.assertions) {
    add(value.assertionId, value.kind, []);
  }
  for (const value of packageRevision.storageMappings) {
    add(value.storageMappingId, value.kind, ['storageMappingReference']);
  }
  for (const value of packageRevision.capabilityRequirements) {
    add(value.capabilityId, value.kind, [
      'capabilityReference',
      'opaqueSurfaceContentReference',
      'unitReference',
    ]);
  }
  return { byId, diagnostics, references };
}

function resolveReferences(
  packageRevision: VersionedNormalizedApplicationPackage,
  symbols: CompilerSymbols,
): CompilerDiagnostic[] {
  const diagnostics: CompilerDiagnostic[] = [];
  const visit = (value: unknown, path: string) => {
    if (Array.isArray(value)) {
      value.forEach((entry, index) => visit(entry, `${path}[${index}]`));
      return;
    }
    if (!value || typeof value !== 'object') return;
    const object = value as Record<string, unknown>;
    if (
      typeof object.kind === 'string' &&
      typeof object.targetId === 'string' &&
      object.kind.endsWith('Reference')
    ) {
      const candidates = symbols.references.get(object.kind);
      if (!candidates?.has(object.targetId)) {
        diagnostics.push(
          compilerDiagnostic(
            'COMPILER_REFERENCE_UNRESOLVED',
            'resolve',
            path,
            object.targetId,
          ),
        );
      }
      return;
    }
    for (const [key, entry] of Object.entries(object)) {
      visit(entry, `${path}.${key}`);
    }
  };
  visit(packageRevision, '$');
  return diagnostics;
}

function typeCheck(
  packageRevision: VersionedNormalizedApplicationPackage,
): CompilerDiagnostic[] {
  const diagnostics: CompilerDiagnostic[] = [];
  const fieldById = new Map(
    packageRevision.fields.map((field) => [field.fieldId, field] as const),
  );
  const queryById = new Map(
    packageRevision.queries.map((query) => [query.queryId, query] as const),
  );
  for (const query of packageRevision.queries) {
    if (query.queryType !== 'aggregate') {
      for (const selection of query.selections) {
        if (
          fieldById.get(selection.field.targetId)?.entity.targetId !==
          query.sourceEntity.targetId
        ) {
          diagnostics.push(
            compilerDiagnostic(
              'COMPILER_TYPE_INVALID',
              'typeCheck',
              '$.queries.selections.field',
              selection.selectionId,
            ),
          );
        }
      }
    }
    for (const matchKey of query.resolveMatchKeys ?? []) {
      if (
        fieldById.get(matchKey.field.targetId)?.entity.targetId !==
        query.sourceEntity.targetId
      ) {
        diagnostics.push(
          compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.queries.resolveMatchKeys.field',
            matchKey.matchKeyId,
          ),
        );
      }
    }
    if (query.queryType === 'aggregate') {
      const aggregateField = fieldById.get(query.aggregate.field.targetId);
      if (
        aggregateField?.entity.targetId !== query.sourceEntity.targetId ||
        aggregateField.presence !== 'required' ||
        (aggregateField.fieldType.kind !== 'exactDecimalFieldType' &&
          aggregateField.fieldType.kind !== 'quantityFieldType')
      ) {
        diagnostics.push(
          compilerDiagnostic(
            'COMPILER_TYPE_INVALID',
            'typeCheck',
            '$.queries.aggregate.field',
            query.aggregate.selectionId,
          ),
        );
      }
    }
  }
  for (const surface of packageRevision.surfaces) {
    const query = queryById.get(surface.dataSource.targetId);
    if (query?.module.targetId !== surface.module.targetId) {
      diagnostics.push(
        compilerDiagnostic(
          'COMPILER_TYPE_INVALID',
          'typeCheck',
          '$.surfaces.dataSource',
          surface.surfaceId,
        ),
      );
    }
  }
  return diagnostics;
}

/** Only a declared, bounded process-isolated compile admits untrusted input. */
function admittedBySandbox(
  attestation: CompilerExecutionOptions['untrustedDefinitionSandbox'],
): boolean {
  return (
    typeof attestation === 'object' &&
    attestation !== null &&
    attestation.kind === 'processIsolatedCompile' &&
    Number.isSafeInteger(attestation.heapLimitBytes) &&
    attestation.heapLimitBytes > 0 &&
    attestation.heapLimitBytes <=
      UNTRUSTED_DEFINITION_SANDBOX_CAPS.maximumHeapLimitBytes &&
    Number.isSafeInteger(attestation.wallClockLimitMilliseconds) &&
    attestation.wallClockLimitMilliseconds > 0 &&
    attestation.wallClockLimitMilliseconds <=
      UNTRUSTED_DEFINITION_SANDBOX_CAPS.maximumWallClockLimitMilliseconds
  );
}

function validateWholeModel(
  packageRevision: VersionedNormalizedApplicationPackage,
  options: CompilerExecutionOptions,
  permissionGovernance: 'required' | 'callerSupplied',
): CompilerDiagnostic[] {
  const diagnostics: CompilerDiagnostic[] = [];
  // Before the version-gated module-conformance cells, on the versioned
  // revision itself: the acknowledged-unbound permission rule runs for every
  // language version the compiler accepts. `validateModuleConformance` returns
  // nothing below v2 and the dispatch revision projects only v3+ down to v2, so
  // a rule placed there never saw a v0 or v1 package -- the shell demo is v0.
  if (
    permissionGovernance === 'required' ||
    options.unboundPermissionAcknowledgement !== undefined
  ) {
    diagnostics.push(
      ...validateUnboundPermissionAcknowledgement(
        packageRevision,
        options.unboundPermissionAcknowledgement,
      ),
    );
  }
  if (
    packageRevision.package.provenance !== 'firstParty' &&
    !admittedBySandbox(options.untrustedDefinitionSandbox)
  ) {
    diagnostics.push(
      compilerDiagnostic(
        'COMPILER_UNTRUSTED_INPUT_GATE_REQUIRED',
        'wholeModelValidation',
        '$.package.provenance',
        packageRevision.package.packageId,
      ),
    );
  }
  packageRevision.capabilityRequirements.forEach((requirement, index) => {
    if (
      requirement.lifecycle === 'active' &&
      requirement.supportStatus !== 'supported'
    ) {
      diagnostics.push(
        compilerDiagnostic(
          'COMPILER_CAPABILITY_NOT_SUPPORTED',
          'wholeModelValidation',
          '$.capabilityRequirements.supportStatus',
          requirement.capabilityId,
          index,
        ),
      );
    }
  });
  diagnostics.push(
    ...validateVerificationAssertionInvocations(packageRevision),
  );
  diagnostics.push(
    ...validateModuleConformance(
      projectionDispatchRevision(packageRevision),
      packageRevision,
    ),
  );
  return diagnostics;
}

function validateVerificationAssertionInvocations(
  packageRevision: VersionedNormalizedApplicationPackage,
): CompilerDiagnostic[] {
  const diagnostics: CompilerDiagnostic[] = [];
  for (const assertion of packageRevision.assertions.filter(
    (entry) => entry.lifecycle === 'active',
  )) {
    const resolved =
      verificationAssertionEntityId(packageRevision, assertion) !== undefined;
    if (!resolved) {
      diagnostics.push(
        compilerDiagnostic(
          'COMPILER_VERIFICATION_ASSERTION_INVOCATION_UNRESOLVED',
          'wholeModelValidation',
          assertion.invocation.kind === 'queryInvocation'
            ? '$.assertions.invocation.query'
            : '$.assertions.invocation.operation',
          assertion.assertionId,
        ),
      );
    }
  }
  return diagnostics;
}

/**
 * Whether a package revision carries the MODULE projection shape: the reporting
 * family is required, its entity set must equal the active entity set, and
 * lowered physical mappings are validated.
 *
 * EXPORTED FOR OBSERVATION, on the precedent `selectAdoptedProfileVersion`
 * above already sets in this file. Everything this predicate gates is a
 * self-check over the compiler's OWN output — `validatePhysicalMappingRecords`
 * at the lowering seam, the required-family set, and the reporting-entity
 * invariant — and the compiler satisfies all three by construction. So no
 * authored package can distinguish the branches: `LANG-ADOPT-v5` removed v5
 * from this list and ran the FULL matrix, which stayed green at 589 assertions,
 * byte-identical to the unmutated run.
 *
 * That is what a disabled safety net looks like from outside: nothing. It
 * cannot be witnessed without also introducing the fault it catches, and the
 * faults here are unreachable from authored input — physical names are
 * fixed-length hashes, so neither a collision nor a >63-byte name is
 * constructible. The only honest witness is the membership itself, which is
 * why this is exported rather than left private.
 */
export function languageUsesModuleProjectionShape(
  languageVersion: VersionedNormalizedApplicationPackage['languageVersion'],
): boolean {
  const featureLevel =
    canonicalLanguageProfileFor(languageVersion).featureLevel;
  return (
    featureLevel === 'v2' ||
    featureLevel === 'v3' ||
    featureLevel === 'v4' ||
    featureLevel === 'v5' ||
    featureLevel === 'v6'
  );
}

/**
 * Existing projection families retain their v2 physical interpretation at v3.
 * Canonical node-version markers are projected back to v2 before those
 * families calculate physical fingerprints; v3-only metadata is added later
 * by decorateV3ProjectionPlans. This alias is never hashed as the normalized
 * definition.
 */
function isV3PlusRevision(
  packageRevision: VersionedNormalizedApplicationPackage,
): packageRevision is
  | V3NormalizedApplicationPackage
  | V4NormalizedApplicationPackage
  | V5NormalizedApplicationPackage
  | V6NormalizedApplicationPackage {
  return languageHasV3Features(packageRevision.languageVersion);
}

function projectionDispatchRevision(
  packageRevision: VersionedNormalizedApplicationPackage,
): NormalizedApplicationPackage {
  if (!isV3PlusRevision(packageRevision)) {
    return packageRevision;
  }
  const common = Object.fromEntries(
    Object.entries(packageRevision).filter(([key]) => key !== 'impactAnalyses'),
  ) as Omit<
    Extract<
      VersionedNormalizedApplicationPackage,
      { languageVersion: 'v3' | 'v4' | 'v5' | 'v6' }
    >,
    'impactAnalyses'
  >;
  return {
    ...common,
    fields: packageRevision.fields.map((field) => ({
      ...field,
      // v6 adds presentation only. Keep the v5 storage scalar encoding so a
      // language tag does not masquerade as a physical default/type change.
      ...(packageRevision.languageVersion === 'v6' && field.defaultValue
        ? {
            defaultValue: {
              ...field.defaultValue,
              schemaVersion: 'v5' as const,
            },
          }
        : {}),
      fieldType:
        field.fieldType.kind === 'enumFieldType'
          ? {
              ...field.fieldType,
              options: field.fieldType.options.map((option) => ({
                ...option,
                schemaVersion: LANGUAGE_VERSION,
              })),
              schemaVersion: LANGUAGE_VERSION,
            }
          : field.fieldType.kind === 'addressFieldType'
            ? field.fieldType
            : { ...field.fieldType, schemaVersion: LANGUAGE_VERSION },
    })),
    languageVersion: LANGUAGE_VERSION,
    operations: packageRevision.operations.map((operation) => ({
      ...operation,
      precondition: {
        kind: 'booleanPredicate' as const,
        schemaVersion: LANGUAGE_VERSION,
        value: true,
      },
    })),
    queries: packageRevision.queries
      .filter((query) => query.queryType !== 'aggregate')
      .map((query) => {
        // The v2 alias must be a v2 shape. v4 row members are dropped here and
        // re-attached by the version-aware decoration, exactly as the aggregate
        // branch already is; leaving them on would let a v2 physical family
        // read a member no v2 reader knows.
        const v2 = Object.fromEntries(
          Object.entries(query).filter(
            ([key]) =>
              key !== 'legalEntityScope' &&
              key !== 'parameters' &&
              (query.tier !== 'q2' || key !== 'readModel'),
          ),
        ) as typeof query;
        return {
          ...v2,
          // Decode the owner row with the v2 get. The released catalog adds
          // the Q2 tier and the protocol from the original declaration.
          tier: query.tier === 'q2' ? 'q0' : query.tier,
          filter: {
            kind: 'booleanPredicate' as const,
            schemaVersion: LANGUAGE_VERSION,
            value: true,
          },
        };
      }),
  };
}

function aggregateMeasureFieldType(
  query: Extract<
    VersionedNormalizedApplicationPackage['queries'][number],
    { queryType: 'aggregate' }
  >,
  packageRevision: VersionedNormalizedApplicationPackage,
): VersionedNormalizedApplicationPackage['fields'][number]['fieldType'] {
  const field = packageRevision.fields.find(
    (candidate) => candidate.fieldId === query.aggregate.field.targetId,
  );
  if (!field) {
    throw new TypeError(
      'aggregate measure field has no canonical field definition',
    );
  }
  return structuredClone(field.fieldType);
}

function decorateV3ProjectionPlans(
  plans: ProjectionPayloadPlan[],
  packageRevision: VersionedNormalizedApplicationPackage,
): ProjectionPayloadPlan[] {
  if (!languageHasV3Features(packageRevision.languageVersion)) return plans;
  const dispatchRevision = projectionDispatchRevision(packageRevision);
  const storagePlan = plans.find(
    (plan) => plan.familyId === PROJECTION_FAMILY_IDS.storageTarget,
  );
  if (!storagePlan || !isStorageTargetV1(storagePlan.payload)) {
    throw new TypeError('v3 projection decoration requires a storage target');
  }
  const storage = storagePlan.payload;
  return plans.map((plan) => {
    if (plan.familyId === PROJECTION_FAMILY_IDS.queryCatalog) {
      const costObjects = ledgerCostObjectCatalog(packageRevision);
      const dimensions = ledgerDimensionCatalogOf(packageRevision);
      // POSTING-RULES-1: the rules the posting kernel reads (migration 0210).
      const postingRules = postingRuleCatalog(packageRevision);
      // READ-SCOPE-1: which role is kept from what (read by the gateway).
      const roleReads = compiledRoleReads(packageRevision);
      // COST-HOME-1: the owner's arrivals that say what goods cost.
      const ownCosts = costQueryReads(packageRevision);
      const hasListSums = packageRevision.queries.some(
        (query) => 'listSumFields' in query && query.listSumFields,
      );
      const hasReadModels = packageRevision.queries.some(
        (query) => 'readModel' in query && query.readModel,
      );
      const hasOptionalDependencies = declaresOptionalReadModelDependency(
        packageRevision.queries,
      );
      const payload = plan.payload as {
        kind: string;
        queries: Array<Record<string, unknown>>;
        schemaVersion: string;
      };
      // ADR-0094: each active get of a totalled record carries its on-read
      // totals; emitted only when declared.
      const {
        rollups,
        derivedTotals,
        filteredAggregates,
        nestedAggregates,
        timeAggregates,
        madeAggregates,
        bookedTimes,
        lineTimeAggregates,
      } = lineTotalsOf(packageRevision);
      const rollupsOf = (query: (typeof packageRevision.queries)[number]) => {
        const declared = readsRollups(query)
          ? rollups.get(query.sourceEntity.targetId)
          : undefined;
        // X12: a get's derived totals ride beside its totals, in order.
        // FORMULAS-1: or alone, where they are about the day somebody looks.
        const totals = readsRollups(query)
          ? derivedTotals.get(query.sourceEntity.targetId)
          : undefined;
        return {
          ...(declared?.length ? { rollups: declared } : {}),
          ...(totals?.length ? { derivedTotals: totals } : {}),
        };
      };
      return {
        ...plan,
        ...(costObjects ||
        dimensions ||
        postingRules ||
        roleReads ||
        hasReadModels ||
        hasListSums ||
        rollups.size > 0 ||
        derivedTotals.size > 0
          ? {
              requiredRuntimeCapability: {
                capabilityId: 'northstar.runtime:capability.query-catalog',
                minimumVersion: Math.max(
                  plan.requiredRuntimeCapability.minimumVersion,
                  hasListSums ? 3 : 2,
                  declaresProgressReader(packageRevision)
                    ? PROGRESS_QUERY_READER
                    : 0,
                  hasRecordInquiries(packageRevision)
                    ? RECORD_INQUIRY_QUERY_READER
                    : 0,
                  costObjects ? COST_OBJECT_QUERY_READER : 0,
                  dimensions ? LEDGER_DIMENSION_QUERY_READER : 0,
                  postingRules ? POSTING_RULE_QUERY_READER : 0,
                  roleReads ? ROLE_READS_QUERY_READER : 0,
                  hasBookingUsage(packageRevision)
                    ? BOOKING_USAGE_QUERY_READER
                    : 0,
                  hasBookingWindow(packageRevision)
                    ? BOOKING_WINDOW_QUERY_READER
                    : 0,
                  hasBookingAvailability(packageRevision)
                    ? bookingAvailabilityReaderFloor(packageRevision)
                    : 0,
                  hasOptionalDependencies
                    ? OPTIONAL_DEPENDENCY_QUERY_READER
                    : 0,
                  rollups.size > 0 ? ROLLUP_QUERY_READER : 0,
                  derivedTotals.size > 0 ? DERIVED_TOTAL_QUERY_READER : 0,
                  declaresFunctions(packageRevision, 'derivedTotals')
                    ? FORMULA_FUNCTION_QUERY_READER
                    : 0,
                  filteredAggregates ? FILTERED_AGGREGATE_QUERY_READER : 0,
                  nestedAggregates ? NESTED_AGGREGATE_QUERY_READER : 0,
                  timeAggregates ? TIME_TOTAL_QUERY_READER : 0,
                  madeAggregates ? MADE_TOTAL_QUERY_READER : 0,
                  bookedTimes ? BOOKED_TIME_QUERY_READER : 0,
                  lineTimeAggregates ? LINE_TIME_TOTAL_QUERY_READER : 0,
                ),
              },
            }
          : {}),
        payload: {
          ...payload,
          ...(costObjects && { ledgerCostObjects: costObjects }),
          ...(dimensions && { ledgerDimensions: dimensions }),
          // BANK-MATCH-1: read by the database at each match.
          ...(declaresAmountMatching(packageRevision) && {
            amountMatching: amountMatchingIn(packageRevision),
          }),
          // BANK-RULES-1: read where a person or a run books a row.
          ...(declaresRowRules(packageRevision) && {
            rowRules: rowRulesIn(packageRevision),
          }),
          ...(postingRules && { postingRules }),
          ...(roleReads && { roleReads }),
          queries: packageRevision.queries
            .map((query) =>
              query.queryType === 'aggregate'
                ? {
                    ...lowerQueryAggregate(query, packageRevision, storage),
                    aggregate: {
                      fieldId: query.aggregate.field.targetId,
                      measureFieldType: aggregateMeasureFieldType(
                        query,
                        packageRevision,
                      ),
                      operator: query.aggregate.operator,
                      resultType: query.aggregate.resultType,
                      selectionId: query.aggregate.selectionId,
                    },
                    ...('readModel' in query && query.readModel
                      ? { readModel: query.readModel }
                      : {}),
                    filter: query.filter,
                    ...legalEntityScopeCatalogEntry(query),
                    lifecycle: query.lifecycle,
                    maximumResultCount: query.maximumResultCount,
                    parameters: queryParameterCatalogEntries(query),
                    permissionId: query.permission.targetId,
                    queryId: query.queryId,
                    queryType: query.queryType,
                    resultContract: {
                      kind: 'semanticAggregateResult',
                      outcome: 'exact',
                      schemaVersion: 'northstar.semantic-aggregate-result/v1',
                    },
                    sourceEntityId: query.sourceEntity.targetId,
                    tier: query.tier,
                  }
                : {
                    ...('readModel' in query && query.readModel
                      ? {
                          readModel:
                            ownCosts.size > 0 && statesItemCost(query)
                              ? {
                                  ...query.readModel,
                                  queries: {
                                    ...query.readModel.queries,
                                    ...Object.fromEntries(ownCosts),
                                  },
                                }
                              : query.readModel,
                        }
                      : {}),
                    filter: query.filter,
                    ...(query.tier === 'q1' &&
                    isPredicateLoweringAdmitted(query.filter)
                      ? {
                          filterPlan: lowerQueryPredicate(
                            query.filter,
                            query.sourceEntity.targetId,
                            dispatchRevision,
                            storage,
                          ),
                        }
                      : {}),
                    infrastructure: {
                      archive: 'nullableArchivedAt',
                      optimisticRevision: 'requiredOnMutation',
                      recordIdentity: 'canonicalUuid',
                    },
                    ...legalEntityScopeCatalogEntry(query),
                    lifecycle: query.lifecycle,
                    maximumResultCount: query.maximumResultCount,
                    ...('exportMaximumResultCount' in query &&
                    query.exportMaximumResultCount !== undefined
                      ? {
                          exportMaximumResultCount:
                            query.exportMaximumResultCount,
                        }
                      : {}),
                    ...('listSumFields' in query && query.listSumFields
                      ? { listSumFields: query.listSumFields }
                      : {}),
                    ...('parameters' in query
                      ? { parameters: queryParameterCatalogEntries(query) }
                      : {}),
                    permissionId: query.permission.targetId,
                    queryId: query.queryId,
                    queryType: query.queryType,
                    ...rollupsOf(query),
                    resolveMatchKeys: (query.resolveMatchKeys ?? []).map(
                      (matchKey) => ({
                        authority: matchKey.authority,
                        fieldId: matchKey.field.targetId,
                        matchKeyId: matchKey.matchKeyId,
                        orderKey: matchKey.orderKey,
                      }),
                    ),
                    selections: query.selections.map((selection) => ({
                      fieldId: selection.field.targetId,
                      orderKey: selection.orderKey,
                      selectionId: selection.selectionId,
                    })),
                    sourceEntityId: query.sourceEntity.targetId,
                    tier: query.tier,
                  },
            )
            .sort((left, right) =>
              compare(String(left.queryId), String(right.queryId)),
            ),
        },
      };
    }
    if (plan.familyId === PROJECTION_FAMILY_IDS.operationCatalog) {
      const payload = plan.payload as {
        kind: string;
        operations: Array<Record<string, unknown>>;
        schemaVersion: string;
      };
      const preconditions = new Map<string, unknown>(
        packageRevision.operations.map((operation) => [
          String(operation.operationId),
          operation.precondition,
        ]),
      );
      return {
        ...plan,
        payload: {
          ...payload,
          operations: [
            ...payload.operations.map((operation) => ({
              ...operation,
              precondition: preconditions.get(String(operation.operationId))!,
            })),
            ...lineFillOperations(packageRevision),
          ],
        },
      };
    }
    if (plan.familyId === PROJECTION_FAMILY_IDS.semanticModel) {
      const payload = plan.payload as {
        constructs: Array<{
          constructKind: string;
          semanticFingerprint: string;
          subjectId: string;
        }>;
        kind: string;
        schemaVersion: string;
      };
      const replacements = new Map<string, unknown>([
        ...packageRevision.queries.map(
          (query) => [query.queryId, query] as const,
        ),
        ...packageRevision.operations.map(
          (operation) => [operation.operationId, operation] as const,
        ),
      ]);
      const existingIds = new Set(
        payload.constructs.map((construct) => construct.subjectId),
      );
      const constructs = payload.constructs.map((construct) => {
        const source = replacements.get(construct.subjectId);
        return source === undefined
          ? construct
          : {
              ...construct,
              semanticFingerprint: hashCanonical(
                HASH_DOMAINS.semanticConstruct,
                source,
              ).digest,
            };
      });
      for (const [subjectId, source] of replacements) {
        if (existingIds.has(subjectId)) continue;
        constructs.push({
          constructKind: String(
            (source as { kind?: unknown }).kind ?? 'unknown',
          ),
          semanticFingerprint: hashCanonical(
            HASH_DOMAINS.semanticConstruct,
            source,
          ).digest,
          subjectId,
        });
      }
      constructs.sort((left, right) =>
        compare(left.subjectId, right.subjectId),
      );
      return { ...plan, payload: { ...payload, constructs } };
    }
    return plan;
  });
}

function validateProfile(
  profile: CompilerSemanticProfile,
): CompilerDiagnostic[] {
  return supportedCompilerProfiles.some((candidate) =>
    equalObjects(profile, candidate),
  )
    ? []
    : [
        compilerDiagnostic(
          'COMPILER_PROFILE_UNSUPPORTED',
          'decodeSchemaCheck',
          '$.profile',
          null,
        ),
      ];
}

function validateLimits(limits: CompilerLimits): CompilerDiagnostic[] {
  const valid =
    Number.isSafeInteger(limits.maximumChunksPerProjection) &&
    limits.maximumChunksPerProjection >= 1 &&
    Number.isSafeInteger(limits.maximumDiagnostics) &&
    limits.maximumDiagnostics >= 1 &&
    Number.isSafeInteger(limits.maximumOutputBytes) &&
    limits.maximumOutputBytes >= 1;
  return valid
    ? []
    : [
        compilerDiagnostic(
          'COMPILER_PROFILE_UNSUPPORTED',
          'decodeSchemaCheck',
          '$.limits',
          null,
        ),
      ];
}

function validateDependencies(
  dependencies: CompilerDependency[],
): CompilerDiagnostic[] {
  const diagnostics: CompilerDiagnostic[] = [];
  const seen = new Set<string>();
  dependencies.forEach((dependency, index) => {
    const identity = `${dependency.dependencyId}\u0000${dependency.version}`;
    if (
      seen.has(identity) ||
      !isSha256(dependency.contentDigest) ||
      !dependency.dependencyId ||
      !dependency.version ||
      !dependency.requiredRuntimeCapability.capabilityId ||
      !Number.isSafeInteger(
        dependency.requiredRuntimeCapability.minimumVersion,
      ) ||
      dependency.requiredRuntimeCapability.minimumVersion < 1
    ) {
      diagnostics.push(
        compilerDiagnostic(
          'COMPILER_DEPENDENCY_INVALID',
          'resolve',
          `$.dependencies[${index}]`,
          dependency.dependencyId || null,
          index,
        ),
      );
    }
    seen.add(identity);
  });
  return diagnostics;
}

function validateExpectedActive(
  expected: ExpectedActiveRelease | null,
): CompilerDiagnostic[] {
  if (!expected) return [];
  try {
    const validHashes =
      isSha256(expected.normalizedDefinitionDigest) &&
      isSha256(expected.releaseRoot) &&
      isSha256(expected.storageTargetArtifactRoot) &&
      isSha256(expected.storageTargetSemanticDigest);
    const releaseManifest = parseCanonicalJson<ReleaseManifestEnvelope>(
      expected.releaseManifestBytes,
    );
    const projectionManifest = parseCanonicalJson<ProjectionManifestEnvelope>(
      expected.storageTargetProjectionManifestBytes,
    );
    const storageReferences = releaseManifest.projections.filter(
      (entry) => entry.familyId === PROJECTION_FAMILY_IDS.storageTarget,
    );
    const storageReference = storageReferences[0];
    const chunk = projectionManifest.chunks[0];
    const valid =
      validHashes &&
      (!expected.normalizedDefinitionBytes ||
        hashBytes(CONTENT_HASH_DOMAIN, expected.normalizedDefinitionBytes) ===
          expected.normalizedDefinitionDigest) &&
      releaseManifest.kind === 'releaseManifest' &&
      releaseManifest.manifestVersion === RELEASE_MANIFEST_VERSION &&
      releaseManifest.outputProtocolVersion === OUTPUT_PROTOCOL_VERSION &&
      releaseManifest.normalizedDefinitionDigest ===
        expected.normalizedDefinitionDigest &&
      hashBytes(HASH_DOMAINS.releaseManifest, expected.releaseManifestBytes) ===
        expected.releaseRoot &&
      storageReferences.length === 1 &&
      storageReference?.artifactRoot === expected.storageTargetArtifactRoot &&
      equalObjects(storageReference, {
        artifactRoot: expected.storageTargetArtifactRoot,
        chunkingSchemeVersion: projectionManifest.chunkingSchemeVersion,
        compatibility: projectionManifest.compatibility,
        familyId: projectionManifest.familyId,
        instanceId: projectionManifest.instanceId,
        logicalScope: projectionManifest.logicalScope,
        manifestVersion: projectionManifest.manifestVersion,
        outputProtocolVersion: projectionManifest.outputProtocolVersion,
        payloadSchemaVersion: projectionManifest.payloadSchemaVersion,
        requiredRuntimeCapability: projectionManifest.requiredRuntimeCapability,
        semanticDigest: expected.storageTargetSemanticDigest,
      }) &&
      projectionManifest.kind === 'projectionManifest' &&
      projectionManifest.familyId === PROJECTION_FAMILY_IDS.storageTarget &&
      projectionManifest.manifestVersion === PROJECTION_MANIFEST_VERSION &&
      projectionManifest.outputProtocolVersion === OUTPUT_PROTOCOL_VERSION &&
      equalObjects(projectionManifest.compatibility, projectionCompatibility) &&
      projectionManifest.semanticDigest ===
        expected.storageTargetSemanticDigest &&
      projectionManifest.chunks.length === 1 &&
      chunk?.chunkDescriptorVersion === CHUNK_DESCRIPTOR_VERSION &&
      chunk?.byteLength === expected.storageTargetCanonicalBytes.byteLength &&
      equalObjects(chunk.logicalScope, projectionManifest.logicalScope) &&
      chunk.mediaType === 'application/vnd.northstar.canonical+json' &&
      chunk.contentHash ===
        hashBytes(
          projectionChunkDomain(PROJECTION_FAMILY_IDS.storageTarget),
          expected.storageTargetCanonicalBytes,
        ) &&
      releaseManifest.artifactClosure.includes(
        expected.storageTargetArtifactRoot,
      ) &&
      releaseManifest.artifactClosure.includes(chunk.contentHash) &&
      hashBytes(
        projectionSemanticDomain(PROJECTION_FAMILY_IDS.storageTarget),
        expected.storageTargetCanonicalBytes,
      ) === expected.storageTargetSemanticDigest &&
      hashBytes(
        projectionManifestDomain(PROJECTION_FAMILY_IDS.storageTarget),
        expected.storageTargetProjectionManifestBytes,
      ) === expected.storageTargetArtifactRoot;
    if (valid) return [];
  } catch {
    // Invalid stored bytes use stable compiler-owned diagnostic copy below.
  }
  return [
    compilerDiagnostic(
      'COMPILER_TRANSITION_BASE_INVALID',
      'resolve',
      '$.expectedActiveRelease',
      null,
    ),
  ];
}

function emitScheduledProjections(
  plans: ProjectionPayloadPlan[],
  normalizedDefinitionDigest: string,
  semanticProfileDigest: string,
  orderedDependencyDigests: string[],
  cacheInputIdentity: string,
  schedule: 'canonical' | 'interleaved' | 'reverse',
): EmittedProjection[] {
  const ordered = schedulePlans(plans, schedule);
  return ordered.map((plan) =>
    emitProjection(
      plan,
      normalizedDefinitionDigest,
      semanticProfileDigest,
      orderedDependencyDigests,
      cacheInputIdentity,
    ),
  );
}

function emitProjection(
  plan: ProjectionPayloadPlan,
  normalizedDefinitionDigest: string,
  semanticProfileDigest: string,
  orderedDependencyDigests: string[],
  cacheInputIdentity: string,
): EmittedProjection {
  const payloadBytes = canonicalBytes(plan.payload);
  const semanticDigest = hashBytes(
    projectionSemanticDomain(plan.familyId),
    payloadBytes,
  );
  const chunkHash = hashBytes(
    projectionChunkDomain(plan.familyId),
    payloadBytes,
  );
  const chunkArtifact: ContentAddressedArtifact = {
    artifactKind: 'projectionChunk',
    canonicalBytes: payloadBytes,
    contentHash: chunkHash,
    domainTag: projectionChunkDomain(plan.familyId),
    kind: 'contentAddressedArtifact',
    mediaType: 'application/vnd.northstar.canonical+json',
  };
  const projectionManifest: ProjectionManifestEnvelope = {
    chunkingSchemeVersion: CHUNKING_SCHEME_VERSION,
    chunks: [
      {
        byteLength: payloadBytes.byteLength,
        chunkDescriptorVersion: CHUNK_DESCRIPTOR_VERSION,
        chunkId: `${plan.instanceId}.chunk.root`,
        contentHash: chunkHash,
        logicalScope: plan.logicalScope,
        mediaType: 'application/vnd.northstar.canonical+json',
      },
    ],
    compatibility: projectionCompatibility,
    familyId: plan.familyId,
    instanceId: plan.instanceId,
    kind: 'projectionManifest',
    logicalScope: plan.logicalScope,
    manifestVersion: PROJECTION_MANIFEST_VERSION,
    outputProtocolVersion: OUTPUT_PROTOCOL_VERSION,
    payloadSchemaVersion: plan.payloadSchemaVersion,
    requiredRuntimeCapability: plan.requiredRuntimeCapability,
    semanticDigest,
  };
  const manifestBytes = canonicalBytes(projectionManifest);
  const artifactRoot = hashBytes(
    projectionManifestDomain(plan.familyId),
    manifestBytes,
  );
  const manifestArtifact: ContentAddressedArtifact = {
    artifactKind: 'projectionManifest',
    canonicalBytes: manifestBytes,
    contentHash: artifactRoot,
    domainTag: projectionManifestDomain(plan.familyId),
    kind: 'contentAddressedArtifact',
    mediaType: 'application/vnd.northstar.canonical+json',
  };
  return {
    artifacts: [chunkArtifact, manifestArtifact],
    nodeContract: {
      cacheInputIdentity,
      invalidationRule: 'recomputeWhenCacheInputIdentityChanges',
      normalizedInputDigest: normalizedDefinitionDigest,
      orderedDependencyDigests,
      outputFingerprint: hashCanonical(HASH_DOMAINS.nodeOutput, {
        artifactRoot,
        semanticDigest,
      }).digest,
      semanticProfileIdentity: semanticProfileDigest,
      stableNodeId: `${plan.instanceId}.node`,
    },
    payload: plan.payload,
    reference: {
      artifactRoot,
      chunkingSchemeVersion: CHUNKING_SCHEME_VERSION,
      compatibility: projectionCompatibility,
      familyId: plan.familyId,
      instanceId: plan.instanceId,
      logicalScope: plan.logicalScope,
      manifestVersion: PROJECTION_MANIFEST_VERSION,
      outputProtocolVersion: OUTPUT_PROTOCOL_VERSION,
      payloadSchemaVersion: plan.payloadSchemaVersion,
      requiredRuntimeCapability: plan.requiredRuntimeCapability,
      semanticDigest,
    },
  };
}

function lowerStorageTransition(
  packageRevision: VersionedNormalizedApplicationPackage,
  expected: ExpectedActiveRelease,
  previous: StorageTargetPayload,
  candidateStorage: EmittedProjection,
  normalizedDefinitionDigest: string,
  semanticProfileDigest: string,
  orderedDependencyDigests: string[],
  cacheInputIdentity: string,
): EmittedProjection | { diagnostic: CompilerDiagnostic } {
  const candidate = candidateStorage.payload as StorageTargetPayload;
  if (isStorageTargetV1(candidateStorage.payload)) {
    if (!isStorageTargetV1(previous)) {
      return {
        diagnostic: compilerDiagnostic(
          'COMPILER_STORAGE_TRANSITION_UNSUPPORTED',
          'postLoweringValidation',
          '$.schemaVersion',
          packageRevision.package.packageId,
        ),
      };
    }
    const lowered = buildStorageTransitionEnvelope(
      projectionDispatchRevision(packageRevision),
      previous,
      candidateStorage.payload,
      {
        fromNormalizedDefinitionDigest: expected.normalizedDefinitionDigest,
        fromReleaseRoot: expected.releaseRoot,
        fromStorageTargetArtifactRoot: expected.storageTargetArtifactRoot,
        fromStorageTargetSemanticDigest: expected.storageTargetSemanticDigest,
        toNormalizedDefinitionDigest: normalizedDefinitionDigest,
        toStorageTargetArtifactRoot: candidateStorage.reference.artifactRoot,
        toStorageTargetSemanticDigest:
          candidateStorage.reference.semanticDigest,
      },
      expected.normalizedDefinitionBytes,
    );
    if ('diagnostic' in lowered) return lowered;
    return emitStorageTransitionProjection(
      packageRevision,
      expected,
      candidateStorage,
      lowered,
      normalizedDefinitionDigest,
      semanticProfileDigest,
      orderedDependencyDigests,
      cacheInputIdentity,
    );
  }
  if (isStorageTargetV1(previous)) {
    return {
      diagnostic: compilerDiagnostic(
        'COMPILER_STORAGE_TRANSITION_UNSUPPORTED',
        'postLoweringValidation',
        '$.schemaVersion',
        packageRevision.package.packageId,
      ),
    };
  }
  const legacyPrevious = previous as LegacyStorageTargetPayload;
  const legacyCandidate = candidate as LegacyStorageTargetPayload;
  const previousFields = collectStorageFields(legacyPrevious);
  const candidateFields = collectStorageFields(legacyCandidate);
  const additions: Array<{
    entityId: string;
    fieldId: string;
  }> = [];

  if (
    !equalObjects(
      storageEntitySkeletons(legacyPrevious),
      storageEntitySkeletons(legacyCandidate),
    )
  ) {
    return {
      diagnostic: compilerDiagnostic(
        'COMPILER_STORAGE_TRANSITION_UNSUPPORTED',
        'postLoweringValidation',
        '$.entities',
        packageRevision.package.packageId,
      ),
    };
  }

  for (const [fieldId, field] of candidateFields) {
    const previousField = previousFields.get(fieldId);
    if (!previousField) {
      if (field.presence !== 'optional') {
        return {
          diagnostic: compilerDiagnostic(
            'COMPILER_STORAGE_TRANSITION_UNSUPPORTED',
            'postLoweringValidation',
            '$.fields.presence',
            fieldId,
          ),
        };
      }
      additions.push({
        entityId: field.entityId,
        fieldId,
      });
    } else if (previousField.fingerprint !== field.fingerprint) {
      return {
        diagnostic: compilerDiagnostic(
          'COMPILER_STORAGE_TRANSITION_UNSUPPORTED',
          'postLoweringValidation',
          '$.fields',
          fieldId,
        ),
      };
    }
  }
  for (const fieldId of previousFields.keys()) {
    if (!candidateFields.has(fieldId)) {
      return {
        diagnostic: compilerDiagnostic(
          'COMPILER_STORAGE_TRANSITION_UNSUPPORTED',
          'postLoweringValidation',
          '$.fields',
          fieldId,
        ),
      };
    }
  }
  additions.sort((left, right) => compare(left.fieldId, right.fieldId));
  const envelope = buildStorageTransitionEnvelopeFromLegacyTargets(additions, {
    fromNormalizedDefinitionDigest: expected.normalizedDefinitionDigest,
    fromReleaseRoot: expected.releaseRoot,
    fromStorageTargetArtifactRoot: expected.storageTargetArtifactRoot,
    fromStorageTargetSemanticDigest: expected.storageTargetSemanticDigest,
    toNormalizedDefinitionDigest: normalizedDefinitionDigest,
    toStorageTargetArtifactRoot: candidateStorage.reference.artifactRoot,
    toStorageTargetSemanticDigest: candidateStorage.reference.semanticDigest,
  });
  return emitStorageTransitionProjection(
    packageRevision,
    expected,
    candidateStorage,
    envelope,
    normalizedDefinitionDigest,
    semanticProfileDigest,
    orderedDependencyDigests,
    cacheInputIdentity,
  );
}

function emitStorageTransitionProjection(
  packageRevision: VersionedNormalizedApplicationPackage,
  expected: ExpectedActiveRelease,
  candidateStorage: EmittedProjection,
  payload: StorageTransitionEnvelope,
  normalizedDefinitionDigest: string,
  semanticProfileDigest: string,
  orderedDependencyDigests: string[],
  cacheInputIdentity: string,
): EmittedProjection {
  const namespace = packageRevision.package.namespace;
  const plan: ProjectionPayloadPlan = {
    familyId: PROJECTION_FAMILY_IDS.storageTransition,
    instanceId: `${namespace}:projection.storage-transition.${expected.storageTargetArtifactRoot.slice(0, 12)}.${candidateStorage.reference.artifactRoot.slice(0, 12)}`,
    logicalScope: {
      kind: 'storageTransitionScope',
      scopeId: `${expected.storageTargetArtifactRoot}:${candidateStorage.reference.artifactRoot}`,
    },
    payload,
    payloadSchemaVersion: STORAGE_TRANSITION_ENVELOPE_VERSION,
    requiredRuntimeCapability: {
      capabilityId: 'northstar.runtime:capability.storage-transition',
      minimumVersion: 1,
    },
  };
  return emitProjection(
    plan,
    normalizedDefinitionDigest,
    semanticProfileDigest,
    orderedDependencyDigests,
    cacheInputIdentity,
  );
}

function verifyCompleteness(
  packageRevision: VersionedNormalizedApplicationPackage,
  emitted: EmittedProjection[],
): CompilerDiagnostic[] {
  const diagnostics: CompilerDiagnostic[] = [];
  const families = new Set(emitted.map((entry) => entry.reference.familyId));
  const requiredFamilies = languageUsesModuleProjectionShape(
    packageRevision.languageVersion,
  )
    ? REQUIRED_MODULE_PROJECTION_FAMILIES
    : REQUIRED_BASE_PROJECTION_FAMILIES;
  for (const familyId of requiredFamilies) {
    if (!families.has(familyId)) {
      diagnostics.push(
        compilerDiagnostic(
          'COMPILER_PROJECTION_REQUIRED_MISSING',
          'verifyCompleteness',
          '$.projections',
          familyId,
        ),
      );
    }
  }
  for (const requirement of packageRevision.capabilityRequirements.filter(
    (entry) =>
      entry.lifecycle === 'active' && entry.supportStatus === 'supported',
  )) {
    for (const required of requirement.requiredProjections) {
      const familyId = requiredProjectionFamily(required);
      if (!familyId || !families.has(familyId)) {
        diagnostics.push(
          compilerDiagnostic(
            'COMPILER_PROJECTION_REQUIRED_MISSING',
            'verifyCompleteness',
            '$.capabilityRequirements.requiredProjections',
            requirement.capabilityId,
          ),
        );
      }
    }
  }

  const ruleProjection = emitted.filter(
    ({ reference }) => reference.familyId === PROJECTION_FAMILY_IDS.formulaRule,
  );
  const declaredRules =
    packageRevision.languageVersion === 'v6'
      ? packageRevision.formulaRules
      : undefined;
  const declaredDisplays =
    packageRevision.languageVersion === 'v6'
      ? packageRevision.calculatedDisplayFields
      : undefined;
  const ruleReference = ruleProjection[0]?.reference;
  const floorFor = (familyId: string) =>
    emitted.find(({ reference }) => reference.familyId === familyId)?.reference
      .requiredRuntimeCapability.minimumVersion ?? 0;
  const imports = declaresRecordImport(packageRevision);
  const operationFloor = floorFor(PROJECTION_FAMILY_IDS.operationCatalog);
  const catalogQueryFloor = Math.max(
    hasOpenItemAccounts(packageRevision) ? OPEN_ITEM_DETAIL_QUERY_READER : 0,
    declaresProgressReader(packageRevision) ? PROGRESS_QUERY_READER : 0,
    imports ? RECORD_IMPORT_QUERY_READER : 0,
    hasRecordInquiries(packageRevision) ? RECORD_INQUIRY_QUERY_READER : 0,
    ledgerCostObjectCatalog(packageRevision) ? COST_OBJECT_QUERY_READER : 0,
    hasLedgerDimensions(packageRevision) ? LEDGER_DIMENSION_QUERY_READER : 0,
    hasPostingRules(packageRevision) ? POSTING_RULE_QUERY_READER : 0,
    declaresRoleReads(packageRevision) ? ROLE_READS_QUERY_READER : 0,
    lineTotalsOf(packageRevision).filteredAggregates
      ? FILTERED_AGGREGATE_QUERY_READER
      : 0,
    lineTotalsOf(packageRevision).nestedAggregates
      ? NESTED_AGGREGATE_QUERY_READER
      : 0,
    lineTotalsOf(packageRevision).timeAggregates ? TIME_TOTAL_QUERY_READER : 0,
    lineTotalsOf(packageRevision).madeAggregates ? MADE_TOTAL_QUERY_READER : 0,
    lineTotalsOf(packageRevision).bookedTimes ? BOOKED_TIME_QUERY_READER : 0,
    lineTotalsOf(packageRevision).lineTimeAggregates
      ? LINE_TIME_TOTAL_QUERY_READER
      : 0,
    lineTotalsOf(packageRevision).derivedTotals.size > 0
      ? DERIVED_TOTAL_QUERY_READER
      : 0,
    declaresFunctions(packageRevision, 'derivedTotals')
      ? FORMULA_FUNCTION_QUERY_READER
      : 0,
    hasBookingWindow(packageRevision) ? BOOKING_WINDOW_QUERY_READER : 0,
    hasBookingAvailability(packageRevision)
      ? bookingAvailabilityReaderFloor(packageRevision)
      : 0,
  );
  const queryFloor = floorFor(PROJECTION_FAMILY_IDS.queryCatalog);
  const lineFloors = lineTotalsReaderFloors(packageRevision);
  const concurrentFloor = hasBookingExactSet(packageRevision)
    ? BOOKING_EXACT_SET_OPERATION_READER
    : declaresStagedChangeWriter(packageRevision)
      ? STAGED_CHANGE_WRITER_OPERATION_READER
      : declaresTransitionArguments(packageRevision)
        ? DECLARED_MOVE_ARGUMENT_OPERATION_READER
        : declaresMoveArguments(packageRevision)
          ? MOVE_ARGUMENT_OPERATION_READER
          : declaresCapabilityMoves(packageRevision)
            ? CAPABILITY_MOVE_OPERATION_READER
            : declaresMoveApprovals(packageRevision)
              ? MOVE_APPROVAL_OPERATION_READER
              : declaresDatedResolution(packageRevision)
                ? DATED_RESOLUTION_OPERATION_READER
                : declaresStatedTotal(packageRevision)
                  ? STATED_TOTAL_OPERATION_READER
                  : declaresProgress(packageRevision)
                    ? PROGRESS_OPERATION_READER
                    : lineFloors?.resolved
                      ? RESOLVED_VALUE_OPERATION_READER
                      : quantityEntries(packageRevision).length
                        ? QUANTITY_ENTRY_OPERATION_READER
                        : declaresCustody(packageRevision)
                          ? CUSTODY_OPERATION_READER
                          : imports
                            ? RECORD_IMPORT_OPERATION_READER
                            : hasBookingEligibility(packageRevision) ||
                                hasBookingResourceBlocks(packageRevision)
                              ? bookingReaderFloor(packageRevision)
                              : hasLineFills(packageRevision)
                                ? LINE_FILL_OPERATION_READER
                                : lineFloors?.aggregateGates
                                  ? FILTERED_AGGREGATE_OPERATION_READER
                                  : lineFloors?.dateMaths
                                    ? DATE_MATHS_OPERATION_READER
                                    : hasBookingClasses(packageRevision)
                                      ? BOOKING_CLASS_OPERATION_READER
                                      : hasTransitionGuards(packageRevision)
                                        ? TRANSITION_GUARD_OPERATION_READER
                                        : lineFloors?.chained
                                          ? DERIVED_CHAIN_OPERATION_READER
                                          : 0;
  const postingMatch = postingReaderMatches(
    packageRevision,
    concurrentFloor,
    operationFloor,
  );
  if (
    ruleProjection.length !==
      Number(Boolean(declaredRules || declaredDisplays)) ||
    (postingMatch !== undefined
      ? !postingMatch
      : declaresDocumentTaxes(packageRevision)
        ? operationFloor !== DOCUMENT_TAX_OPERATION_READER
        : lineTransitionGuards(packageRevision).size > 0
          ? operationFloor !== LINE_TRANSITION_OPERATION_READER
          : hasDocumentPosting(packageRevision)
            ? operationFloor !== DOCUMENT_POSTING_OPERATION_READER
            : declaresOpenItems(packageRevision)
              ? operationFloor !== OPEN_ITEM_OPERATION_READER
              : lineTotalsRaiseOperationFloor(packageRevision)
                ? operationFloor !== LINE_TOTALS_OPERATION_READER
                : hasRecordTemplateBinding(packageRevision)
                  ? operationFloor !== RECORD_TEMPLATE_OPERATION_READER
                  : hasBookingOperations(packageRevision)
                    ? operationFloor !== bookingReaderFloor(packageRevision)
                    : declaredRules &&
                      operationFloor !==
                        requiredFormulaValidationOperationReader(
                          declaredRules,
                        )) ||
    // The query floor is the highest catalog feature present, so a lower
    // feature's floor is exact only when no higher feature rides the catalog.
    (catalogQueryFloor
      ? queryFloor !== catalogQueryFloor
      : lineTotalsOf(packageRevision).rollups.size > 0 ||
          lineTotalsOf(packageRevision).derivedTotals.size > 0
        ? queryFloor !== ROLLUP_QUERY_READER
        : hasBookingUsage(packageRevision) ||
            declaresOptionalReadModelDependency(packageRevision.queries)
          ? queryFloor !==
            (declaresOptionalReadModelDependency(packageRevision.queries)
              ? OPTIONAL_DEPENDENCY_QUERY_READER
              : BOOKING_USAGE_QUERY_READER)
          : declaredDisplays &&
            queryFloor !== CALCULATED_DISPLAY_QUERY_READER) ||
    ((declaredRules || declaredDisplays) &&
      (ruleReference?.instanceId !==
        `${packageRevision.package.namespace}:projection.formula-rule` ||
        ruleReference.payloadSchemaVersion !== FORMULA_RULE_PAYLOAD_VERSION ||
        ruleReference.requiredRuntimeCapability.capabilityId !==
          'northstar.runtime:capability.formula-rule' ||
        ruleReference.requiredRuntimeCapability.minimumVersion !== 1))
  ) {
    diagnostics.push(
      compilerDiagnostic(
        'COMPILER_PROJECTION_INVARIANT_FAILED',
        'verifyCompleteness',
        '$.projections.formulaRule',
        packageRevision.package.packageId,
      ),
    );
  }
  const byFamily = new Map(
    emitted.map((entry) => [entry.reference.familyId, entry.payload] as const),
  );
  const emittedStorage = byFamily.get(
    PROJECTION_FAMILY_IDS.storageTarget,
  ) as StorageTargetPayload;
  const bookingProblem =
    bookingDeclarationProblem(packageRevision) ??
    packageRevision.operations.find((op) => {
      if (op.lifecycle !== 'active' || !('booking' in op) || !op.booking)
        return false;
      const condition = op.booking.resourceEligibility;
      if (condition) {
        if (!isStorageTargetV1(emittedStorage)) return true;
        const stored = (id: string) =>
          emittedStorage.entities.some((entity) =>
            entity.columns.some(
              (c) =>
                c.canonicalFieldId === id &&
                ['enumFieldType', 'textFieldType'].includes(
                  c.fieldContract.fieldKind,
                ),
            ),
          );
        if (
          ![...condition.workFields, condition.fieldId].every(stored) ||
          (condition.source === 'related' &&
            !emittedStorage.relations.some(
              (rel) => rel.relationId === condition.relationId,
            ))
        )
          return true;
      }
      if (!op.booking.resourceBlocks) return false;
      const { resourceEntity, resourceBlocks } = op.booking;
      return (
        !isStorageTargetV1(emittedStorage) ||
        !emittedStorage.entities.some(
          (entity) =>
            entity.entityId === resourceEntity &&
            entity.columns.some(
              (column) =>
                column.canonicalFieldId === resourceBlocks.fieldId &&
                column.fieldContract.fieldKind === 'enumFieldType',
            ),
        )
      );
    })?.operationId;
  if (
    bookingProblem ||
    canonicalize(bookingUsageCatalogTerms(packageRevision)) !==
      canonicalize(
        bookingUsageCatalogTerms(
          byFamily.get(PROJECTION_FAMILY_IDS.queryCatalog),
        ),
      ) ||
    canonicalize(bookingCatalogTerms(packageRevision)) !==
      canonicalize(
        bookingCatalogTerms(
          byFamily.get(PROJECTION_FAMILY_IDS.operationCatalog),
        ),
      )
  ) {
    diagnostics.push(
      compilerDiagnostic(
        'COMPILER_PROJECTION_INVARIANT_FAILED',
        'verifyCompleteness',
        '$.operations.booking',
        bookingProblem ?? packageRevision.package.packageId,
      ),
    );
  }
  // DOCUMENT-POSTING: every block checked against its registered engine, and
  // carried into the operation catalog byte-equal.
  if (
    !progressReaderCatalogMatches(
      packageRevision,
      byFamily.get(PROJECTION_FAMILY_IDS.queryCatalog),
    ) ||
    !progressCatalogMatches(
      packageRevision,
      byFamily.get(PROJECTION_FAMILY_IDS.operationCatalog),
      (id) =>
        isStorageTargetV1(emittedStorage) &&
        storageRelationCarriesCompany(emittedStorage, id),
    )
  ) {
    diagnostics.push(
      compilerDiagnostic(
        'COMPILER_PROJECTION_INVARIANT_FAILED',
        'verifyCompleteness',
        '$.progressLinks',
        packageRevision.package.packageId,
      ),
    );
  }
  const documentPostingProblem = documentPostingReleaseProblem(
    packageRevision,
    byFamily.get(PROJECTION_FAMILY_IDS.operationCatalog),
    byFamily.get(PROJECTION_FAMILY_IDS.queryCatalog),
    emittedStorage,
  );
  if (
    !custodyStorageMatches(packageRevision, emittedStorage) ||
    !custodyCatalogMatches(
      packageRevision,
      byFamily.get(PROJECTION_FAMILY_IDS.operationCatalog),
    )
  ) {
    diagnostics.push(
      compilerDiagnostic(
        'COMPILER_TYPE_INVALID',
        'verifyCompleteness',
        '$.operations.custody',
        packageRevision.package.packageId,
      ),
    );
  }
  if (
    !openItemPostingCatalogMatches(
      packageRevision,
      byFamily.get(PROJECTION_FAMILY_IDS.operationCatalog),
      operationFloor,
    ) ||
    documentPostingProblem
  ) {
    diagnostics.push({
      ...compilerDiagnostic(
        'COMPILER_DOCUMENT_POSTING_INVALID',
        'verifyCompleteness',
        '$.operations.documentPosting',
        documentPostingProblem?.operationId ??
          packageRevision.package.packageId,
      ),
      rule: documentPostingProblem?.reason ?? 'catalog',
      ...(documentPostingProblem?.reason === LINE_STOCK_SECOND_HOLD && {
        acceptedAlternative: LINE_STOCK_SECOND_HOLD_ALTERNATIVE,
      }),
      ...(documentPostingProblem?.reason === LINE_STOCK_CANCEL_KEEPS && {
        acceptedAlternative: LINE_STOCK_CANCEL_KEEPS_ALTERNATIVE,
      }),
      ...(documentPostingProblem?.reason === LINE_STOCK_APPROVAL && {
        // PAIRS-FIX-1: in words, with the names, for whoever typed it.
        acceptedAlternative:
          lineStockApprovalProblemOf(
            packageRevision,
            documentPostingProblem.operationId,
          ) ?? LINE_STOCK_APPROVAL_ALTERNATIVE,
      }),
    });
  }
  const storageFieldIds = isStorageTargetV1(emittedStorage)
    ? emittedStorage.entities.flatMap((entity) =>
        entity.columns.map((field) => field.canonicalFieldId),
      )
    : [...collectStorageFields(emittedStorage).keys()];
  const dateTimeFieldIds = new Set(
    (packageRevision.languageVersion === 'v6'
      ? (packageRevision.dateTimeFields ?? [])
      : []
    ).map((declaration) => declaration.fieldId),
  );
  const expectedFields = new Set(
    packageRevision.fields.flatMap((field) =>
      field.fieldType.kind === 'addressFieldType'
        ? addressComponents.map((component) =>
            addressColumnId(field.fieldId, component),
          )
        : dateTimeFieldIds.has(field.fieldId)
          ? [
              field.fieldId,
              ...DATE_TIME_COMPONENTS.map((component) =>
                dateTimeComponentId(field.fieldId, component),
              ),
            ]
          : [field.fieldId],
    ),
  );
  if (!setsEqual(new Set(storageFieldIds), expectedFields)) {
    diagnostics.push(
      compilerDiagnostic(
        'COMPILER_PROJECTION_INVARIANT_FAILED',
        'verifyCompleteness',
        '$.projections.storageTarget.fields',
        packageRevision.package.packageId,
      ),
    );
  }
  // From v5 the state field is an ordinary field and the parallel construct is
  // retired, so nothing is emitted into it and nothing is expected from it.
  const expectedStateFields = languageHasMaterializedStateFields(
    packageRevision.languageVersion,
  )
    ? new Set<string>()
    : new Set(
        packageRevision.stateMachines.map(
          (machine) => machine.stateField.fieldId,
        ),
      );
  const emittedStateFields = new Set(
    isStorageTargetV1(emittedStorage)
      ? emittedStorage.entities.flatMap((entity) =>
          entity.derivedStateFields.map((field) => field.fieldId),
        )
      : emittedStorage.entities.flatMap((entity) =>
          entity.derivedStateFields.map((field) => field.fieldId),
        ),
  );
  if (!setsEqual(emittedStateFields, expectedStateFields)) {
    diagnostics.push(
      compilerDiagnostic(
        'COMPILER_PROJECTION_INVARIANT_FAILED',
        'verifyCompleteness',
        '$.projections.storageTarget.derivedStateFields',
        packageRevision.package.packageId,
      ),
    );
  }
  const storageById = new Map(
    packageRevision.storageMappings.map((mapping) => [
      mapping.storageMappingId,
      mapping,
    ]),
  );
  for (const entity of emittedStorage.entities) {
    const source = packageRevision.entities.find(
      (candidate) => candidate.entityId === entity.entityId,
    );
    const selected = source ? storageById.get(source.storage.targetId) : null;
    if (
      !source ||
      !selected ||
      entity.storageMappingId !== selected.storageMappingId ||
      entity.storageClass !== selected.storageClass
    ) {
      diagnostics.push(
        compilerDiagnostic(
          'COMPILER_PROJECTION_INVARIANT_FAILED',
          'verifyCompleteness',
          '$.projections.storageTarget.storageMapping',
          entity.entityId,
        ),
      );
    }
  }
  if (languageUsesModuleProjectionShape(packageRevision.languageVersion)) {
    const reporting = byFamily.get(PROJECTION_FAMILY_IDS.reporting) as {
      entities?: Array<{ entityId: string }>;
    };
    const expectedEntityIds = new Set(
      packageRevision.entities
        .filter((entity) => entity.lifecycle === 'active')
        .map((entity) => entity.entityId),
    );
    const reportingEntityIds = new Set(
      (reporting.entities ?? []).map((entity) => entity.entityId),
    );
    if (!setsEqual(reportingEntityIds, expectedEntityIds)) {
      diagnostics.push(
        compilerDiagnostic(
          'COMPILER_PROJECTION_INVARIANT_FAILED',
          'verifyCompleteness',
          '$.projections.reporting.entities',
          packageRevision.package.packageId,
        ),
      );
    }
  }
  const surface = byFamily.get(PROJECTION_FAMILY_IDS.surfaceManifest) as {
    surfaces: Array<{ fieldIds: string[]; surfaceId: string }>;
  };
  const queryById = new Map(
    packageRevision.queries.map((query) => [query.queryId, query] as const),
  );
  for (const compiledSurface of surface.surfaces) {
    const source = packageRevision.surfaces.find(
      (entry) => entry.surfaceId === compiledSurface.surfaceId,
    );
    const query = source
      ? queryById.get(source.dataSource.targetId)
      : undefined;
    const expected =
      query !== undefined && query.queryType !== 'aggregate'
        ? query.selections.map((entry) => entry.field.targetId)
        : [];
    if (!arraysEqual(compiledSurface.fieldIds, expected)) {
      diagnostics.push(
        compilerDiagnostic(
          'COMPILER_PROJECTION_INVARIANT_FAILED',
          'verifyCompleteness',
          '$.projections.surfaceManifest.fieldIds',
          compiledSurface.surfaceId,
        ),
      );
    }
  }
  for (const entry of emitted) {
    if (containsForbiddenShareableIdentity(entry.payload)) {
      diagnostics.push(
        compilerDiagnostic(
          'COMPILER_PROJECTION_INVARIANT_FAILED',
          'verifyCompleteness',
          '$.projections',
          entry.reference.instanceId,
        ),
      );
    }
  }
  return diagnostics;
}

function buildCapabilityFacts(
  packageRevision: VersionedNormalizedApplicationPackage,
): CapabilityFact[] {
  return packageRevision.capabilityRequirements
    .filter(
      (requirement) =>
        requirement.lifecycle === 'active' &&
        requirement.supportStatus === 'supported',
    )
    .map((requirement) => ({
      capabilityId: requirement.capabilityId,
      capabilityVersion: requirement.capabilityVersion,
      declaredEffects: [...requirement.declaredEffects].sort(compare),
      requiredProjectionFamilies: requirement.requiredProjections
        .map(requiredProjectionFamily)
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
        .sort(compare),
      supportStatus: 'supported' as const,
    }))
    .sort((left, right) => compare(left.capabilityId, right.capabilityId));
}

/** The compiler attestation can be recovered from an immutable manifest.
 * A persistence reader checks the resulting digest against the registered one. */
export function compilerAttestationFromManifest(
  manifest: ReleaseManifestEnvelope,
  releaseRoot: string,
): CompilerAttestation {
  const value = {
    attestationVersion: COMPILER_ATTESTATION_VERSION,
    cacheInputDigest: manifest.cacheInputDigest,
    dependencyClosureDigest: manifest.dependencyClosureDigest,
    inputDefinitionDigest: manifest.normalizedDefinitionDigest,
    limitsDigest: manifest.limitsDigest,
    releaseRoot,
    compileMode: 'coldFull' as const,
    compilerSemanticProfileVersion: manifest.compilerSemanticProfileVersion,
    compilerVersion: manifest.compilerVersion,
    incrementalEquivalenceInvariant: INCREMENTAL_EQUIVALENCE_INVARIANT,
    kind: 'compilerAttestation' as const,
  };
  return {
    ...value,
    attestationDigest: hashCanonical(HASH_DOMAINS.compilerAttestation, value)
      .digest,
  };
}

function failure(
  diagnostics: CompilerDiagnostic[],
  maximumDiagnostics: number,
  stagedArtifacts: ContentAddressedArtifact[] = [],
): CompileFailure {
  return {
    attestation: null,
    bundle: null,
    diagnostics: finalizeDiagnostics(diagnostics, maximumDiagnostics),
    releaseRoot: null,
    stagedArtifacts: sortArtifacts(stagedArtifacts),
    status: 'failed',
  };
}

function schedulePlans(
  plans: ProjectionPayloadPlan[],
  schedule: 'canonical' | 'interleaved' | 'reverse',
): ProjectionPayloadPlan[] {
  const canonical = [...plans].sort((left, right) =>
    compare(left.instanceId, right.instanceId),
  );
  if (schedule === 'reverse') return canonical.reverse();
  if (schedule === 'interleaved') {
    return canonical
      .filter((_, index) => index % 2 === 0)
      .concat(canonical.filter((_, index) => index % 2 === 1));
  }
  return canonical;
}

function flattenArtifacts(
  projections: EmittedProjection[],
): ContentAddressedArtifact[] {
  return projections.flatMap((entry) => entry.artifacts);
}

function sortArtifacts(
  artifacts: ContentAddressedArtifact[],
): ContentAddressedArtifact[] {
  return [...artifacts].sort(
    (left, right) =>
      compare(left.artifactKind, right.artifactKind) ||
      compare(left.contentHash, right.contentHash),
  );
}

function projectionSemanticDomain(familyId: string): string {
  return `${HASH_DOMAINS.projectionSemantic}/${familyId}`;
}

function projectionChunkDomain(familyId: string): string {
  return `${HASH_DOMAINS.projectionChunk}/${familyId}`;
}

function projectionManifestDomain(familyId: string): string {
  return `${HASH_DOMAINS.projectionManifest}/${familyId}`;
}

interface LegacyStorageTargetPayload {
  entities: Array<{
    derivedStateFields: Array<{
      fieldId: string;
      lifecycle: string;
      stateMachineId: string;
      valueKind: 'stateId';
    }>;
    entityId: string;
    fields: Array<{
      classification: string;
      fieldId: string;
      fieldType: unknown;
      lifecycle: string;
      presence: string;
    }>;
    lifecycle: string;
    storageClass: string | null;
    storageMappingId: string;
  }>;
  kind: 'storageTargetPayload';
  schemaVersion: string;
}

type StorageTargetPayload = LegacyStorageTargetPayload | StorageTargetPayloadV1;

function parseStorageTarget(bytes: Uint8Array): StorageTargetPayload {
  return JSON.parse(new TextDecoder().decode(bytes)) as StorageTargetPayload;
}

function isStorageTargetV1(value: unknown): value is StorageTargetPayloadV1 {
  const schemaVersion = (value as { schemaVersion?: unknown } | null)
    ?.schemaVersion;
  return (
    typeof value === 'object' &&
    value !== null &&
    (schemaVersion === STORAGE_TARGET_PAYLOAD_VERSION ||
      schemaVersion === STORAGE_TARGET_PAYLOAD_V2_VERSION ||
      schemaVersion === STORAGE_TARGET_PAYLOAD_V3_VERSION)
  );
}

function collectStorageFields(
  payload: LegacyStorageTargetPayload,
): Map<string, { entityId: string; fingerprint: string; presence: string }> {
  const fields = new Map<
    string,
    { entityId: string; fingerprint: string; presence: string }
  >();
  for (const entity of payload.entities) {
    for (const field of entity.fields) {
      fields.set(field.fieldId, {
        entityId: entity.entityId,
        fingerprint: hashCanonical(
          `${HASH_DOMAINS.projectionSemantic}/${PROJECTION_FAMILY_IDS.storageTarget}/field`,
          { entityId: entity.entityId, field },
        ).digest,
        presence: field.presence,
      });
    }
  }
  return fields;
}

function storageEntitySkeletons(payload: LegacyStorageTargetPayload): unknown {
  return {
    entities: payload.entities.map((entity) => ({
      derivedStateFields: entity.derivedStateFields,
      entityId: entity.entityId,
      lifecycle: entity.lifecycle,
      storageClass: entity.storageClass,
      storageMappingId: entity.storageMappingId,
    })),
    kind: payload.kind,
    schemaVersion: payload.schemaVersion,
  };
}

function parseCanonicalJson<T>(bytes: Uint8Array): T {
  const parsed = JSON.parse(new TextDecoder().decode(bytes)) as T;
  if (!equalBytes(bytes, canonicalBytes(parsed))) {
    throw new Error('stored artifact bytes are not canonical');
  }
  return parsed;
}

function containsForbiddenShareableIdentity(value: unknown): boolean {
  if (Array.isArray(value))
    return value.some(containsForbiddenShareableIdentity);
  if (!value || typeof value !== 'object') return false;
  for (const [key, entry] of Object.entries(value)) {
    if (
      /^(tenantId|coordinatorId|principalId|environmentId|approvalId)$/i.test(
        key,
      )
    ) {
      return true;
    }
    if (containsForbiddenShareableIdentity(entry)) return true;
  }
  return false;
}

function validDiagnosticLimit(limits: CompilerLimits | undefined): boolean {
  return Boolean(
    limits &&
    Number.isSafeInteger(limits.maximumDiagnostics) &&
    limits.maximumDiagnostics >= 1,
  );
}

function isSerializableData(value: unknown, seen = new Set<object>()): boolean {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return true;
  }
  if (typeof value === 'number') return Number.isSafeInteger(value);
  if (value instanceof Uint8Array) return true;
  if (Array.isArray(value)) {
    if (seen.has(value)) return false;
    seen.add(value);
    return value.every((entry) => isSerializableData(entry, seen));
  }
  if (typeof value !== 'object') return false;
  const object = value as Record<string, unknown>;
  const prototype = Object.getPrototypeOf(object);
  if (prototype !== Object.prototype && prototype !== null) return false;
  if (seen.has(object)) return false;
  seen.add(object);
  return Object.values(object).every((entry) =>
    isSerializableData(entry, seen),
  );
}

function compareDependencies(
  left: CompilerDependency,
  right: CompilerDependency,
): number {
  return (
    compare(left.dependencyId, right.dependencyId) ||
    compare(left.version, right.version) ||
    compare(left.contentDigest, right.contentDigest)
  );
}

function equalObjects(left: unknown, right: unknown): boolean {
  try {
    return equalBytes(canonicalBytes(left), canonicalBytes(right));
  } catch {
    return false;
  }
}

function arraysEqual(left: string[], right: string[]): boolean {
  return (
    left.length === right.length &&
    left.every((entry, index) => entry === right[index])
  );
}

function setsEqual(left: Set<string>, right: Set<string>): boolean {
  return (
    left.size === right.size && [...left].every((entry) => right.has(entry))
  );
}

function compare(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/** ADR-0094: any declaration an older operation reader would skip or refuse. */
function lineTotalsRaiseOperationFloor(
  revision: VersionedNormalizedApplicationPackage,
): boolean {
  return lineTotalsReaderFloors(revision)?.operation ?? false;
}
