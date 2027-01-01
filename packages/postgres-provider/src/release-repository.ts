import { designInUse } from '../../canonical-model/src/parts-away.js';
import {
  EXPLAIN_SURFACE_READER,
  saysWhatChanged,
} from '../../canonical-model/src/source-explain-schema.js';
import {
  BESIDE_SURFACE_READER,
  usesTwoSides,
} from '../../canonical-model/src/source-beside.js';
import {
  makesRowPapers,
  ROW_PAPER_SURFACE_READER,
} from '../../canonical-model/src/row-papers.js';
import {
  makesSourceChoice,
  SOURCE_CHOICE_SURFACE_READER,
  SOURCE_REPORT_SURFACE_READER,
} from '../../canonical-model/src/source-report-body.js';
import { SOURCE_REPORT_VERSION } from '../../canonical-model/src/source-report.js';
import { declaresRoleReads } from '../../canonical-model/src/role-reads.js';
import { ROLE_READS_QUERY_READER } from '../../canonical-model/src/role-reads-schema.js';
import { FORMULA_FUNCTION_QUERY_READER } from '../../canonical-model/src/formula-functions.js';
import {
  asWhole,
  hasUnplaced,
  LISTED_FAMILIES,
} from '../../compiler/src/unplaced.js';
import {
  unplacedIn,
  unplacedThings,
} from '../../canonical-model/src/placed-things.js';
import { quantityStorageProblem } from '../../compiler/src/quantity-storage.js';
import {
  quantityCatalogProblem,
  QUANTITY_ENTRY_OPERATION_READER,
} from '../../canonical-model/src/quantity-entry.js';
import {
  CUSTODY_OPERATION_READER,
  declaresCustody,
  custodyStorageMatches,
  custodyCatalogMatches,
} from '../../canonical-model/src/custody.js';
import {
  documentPostingReleaseProblem,
  storageRelationCarriesCompany,
} from '../../compiler/src/document-posting-admission.js';
import {
  hasTimelineDeclaration,
  timelineDeclarationProblem,
  timelineBindingsProblem,
} from './timeline-admission.js';
import {
  CAPABILITY_MOVE_OPERATION_READER,
  declaresCapabilityMoves,
} from '../../canonical-model/src/capability-moves.js';
import {
  compiledApprovalBindings,
  declaresMoveArguments,
  declaresTransitionArguments,
  DECLARED_MOVE_ARGUMENT_OPERATION_READER,
  STAGED_CHANGE_WRITER_OPERATION_READER,
  declaresStagedChangeWriter,
  MOVE_ARGUMENT_OPERATION_READER,
  declaresMoveApprovals,
  MOVE_APPROVAL_OPERATION_READER,
} from '../../canonical-model/src/move-approval.js';
import { companyRuleProblem } from '../../canonical-model/src/company-rule.js';
import { compiledLinkedSteps } from '../../canonical-model/src/linked-step.js';
import { mergedSteps } from '../../canonical-model/src/merged-steps.js';
import {
  OPEN_ITEM_ACCOUNT_SURFACE_READER,
  hasOpenItemAccounts,
  openItemCatalogMatches,
  OPEN_ITEM_DETAIL_QUERY_READER,
} from '../../canonical-model/src/open-item-detail.js';
import {
  calendarBindingsProblem,
  calendarDeclarationProblem,
  hasCalendarDeclaration,
} from './calendar-admission.js';
import {
  declaresRecordImport,
  recordImportCapabilities,
  RECORD_IMPORT_QUERY_READER,
  RECORD_IMPORT_OPERATION_READER,
  releaseRecordImports,
  scalarCreateProvisional,
  RECORD_IMPORT_SURFACE_READER,
} from '../../canonical-model/src/record-import.js';
import {
  declaresStatedTotal,
  STATED_TOTAL_OPERATION_READER,
} from '../../canonical-model/src/stated-total.js';
import {
  hasLineFills,
  LINE_FILL_OPERATION_READER,
  lineFillCatalogMatches,
} from '../../canonical-model/src/line-fill.js';
import {
  hasRecordInquiries,
  RECORD_INQUIRY_QUERY_READER,
} from '../../canonical-model/src/read-model-dependencies.js';
import type { VersionedNormalizedApplicationPackage } from '../../canonical-model/src/schemas.js';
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
  LINE_TIME_TOTAL_QUERY_READER,
  BOOKED_TIME_QUERY_READER,
  MADE_TOTAL_QUERY_READER,
  TIME_TOTAL_QUERY_READER,
  DERIVED_CHAIN_OPERATION_READER,
  DERIVED_TOTAL_QUERY_READER,
  LINE_TOTALS_OPERATION_READER,
  ROLLUP_QUERY_READER,
} from '../../canonical-model/src/line-totals.js';
import {
  DOCUMENT_TAX_OPERATION_READER,
  hasDocumentTaxes,
} from '../../canonical-model/src/document-tax.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import {
  declaresOpenItems,
  openItemPostingCatalogMatches,
  OPEN_ITEM_OPERATION_READER,
} from '../../canonical-model/src/open-item.js';
import {
  declaresProgress,
  PROGRESS_OPERATION_READER,
  progressCatalogMatches,
} from '../../canonical-model/src/progress.js';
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
  hasLedgerCostObjects,
  COST_OBJECT_QUERY_READER,
} from '../../canonical-model/src/ledger-cost-object.js';
import {
  hasLedgerDimensions,
  LEDGER_DIMENSION_QUERY_READER,
} from '../../canonical-model/src/ledger-dimension.js';
import {
  hasPostingRules,
  POSTING_RULE_QUERY_READER,
} from '../../canonical-model/src/posting-rule.js';
import { postingReaderMatches } from '../../canonical-model/src/document-posting-engines.js';
import { lowerDeclaredReports } from '../../compiler/src/declared-reports.js';
import { DECLARED_REPORT_READER } from '../../canonical-model/src/declared-report.js';
import {
  REPORT_ANALYSIS_READER,
  REPORT_LINK_GROUP_SURFACE_READER,
  REPORT_MEASURE_READER,
} from '../../canonical-model/src/declared-report-v2.js';
import { REPORT_PIVOT_SURFACE_READER } from '../../canonical-model/src/report-pivot.js';
import {
  declaresReportChart,
  REPORT_CHART_SURFACE_READER,
} from '../../canonical-model/src/report-chart.js';
import {
  readsPapers,
  REPORT_PAPERS_SURFACE_READER,
} from '../../canonical-model/src/report-papers.js';
import { PRESENTATION_READER } from '../../canonical-model/src/surface-presentation-schema.js';
import {
  LINE_LOGICAL_FIELD_READER,
  LOGICAL_FIELD_READER,
} from '../../canonical-model/src/logical-field.js';
import { logicalFieldReaderFloor } from '../../canonical-model/src/logical-field-bindings.js';
import {
  allowedTextsContractProblem,
  logicalFieldBindingsProblem,
} from './logical-field-admission.js';
import { presentationDeclarationProblem } from './presentation-admission.js';
import {
  hasMapDeclaration,
  mapDeclarationProblem,
  mapBindingsProblem,
} from './map-admission.js';
import {
  hasRecordTemplateBinding,
  RECORD_TEMPLATE_OPERATION_READER,
} from '@north-star/canonical-model';
import { recordTemplateDeclarationProblem } from './record-template-admission.js';
import {
  billingReleaseMismatch,
  RUNNING_CHARGE_SURFACE_READER,
} from '../../canonical-model/src/billing.js';
import {
  listNeedsRunningChargeReader,
  surfacesShowTotals,
} from '../../canonical-model/src/surface-list.js';
import { billingRoleBindings } from '../../canonical-model/src/billing-role-sources.js';
import {
  popupDeclarationProblem,
  popupBindingsProblem,
} from './popup-admission.js';
import {
  boardBindingsProblem,
  boardDeclarationProblem,
  hasBoardDeclaration,
} from './board-admission.js';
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
  bookingCatalogTerms,
  bookingUsageCatalogTerms,
  bookingDeclarationProblem,
  hasBookingOperations,
} from '@north-star/canonical-model';
import {
  layoutDeclarationProblem,
  layoutBindingsProblem,
  declaredLayouts,
} from './layout-admission.js';
import { createHash } from 'node:crypto';

import {
  CANONICALIZATION_PROFILE_VERSION,
  COMPANY_ACCESS_INDEX_READER,
  STAFF_ROLES_SURFACE_READER,
  VIEWER_FILTER_SURFACE_READER,
  LIST_FILTER_SURFACE_READER,
  SHOWN_TOTAL_SURFACE_READER,
  listNeedsListFilterReader,
  isViewerOperand,
  UNIQUE_SCOPE_SURFACE_READER,
  REPORT_SOURCE_READER,
  ACCOUNT_LINK_TARGET_MODEL_READER,
  CONTENT_HASH_ALGORITHM,
  CONTENT_HASH_DOMAIN,
  canonicalize,
  canonicalizeAndHash,
  parseNormalizedApplicationPackageJson,
} from '@north-star/canonical-model';
import {
  CHUNK_DESCRIPTOR_VERSION,
  CHUNKING_SCHEME_VERSION,
  COMPILER_ATTESTATION_VERSION,
  SUPPORTED_COMPILER_SEMANTIC_PROFILE_VERSIONS,
  COMPILER_VERSION,
  HASH_ALGORITHM,
  HASH_DOMAINS,
  INCREMENTAL_EQUIVALENCE_INVARIANT,
  OUTPUT_PROTOCOL_VERSION,
  POLICY_MODEL_VERSION,
  PROJECTION_FAMILY_IDS,
  PROJECTION_MANIFEST_VERSION,
  RELEASE_MANIFEST_VERSION,
  compileAccountLinkTarget,
  compileTimeClockRules,
  type CompileSuccess,
  type ContentAddressedArtifact,
  type ProjectionManifestEnvelope,
  type ProjectionReference,
  type ReleaseManifestEnvelope,
} from '@north-star/compiler';
import { bindCalculatedDisplayField } from '../../canonical-model/src/calculated-display-bindings.js';
import {
  declaresOptionalReadModelDependency,
  OPTIONAL_DEPENDENCY_QUERY_READER,
} from '../../canonical-model/src/read-model-dependencies.js';
import {
  CALCULATED_DISPLAY_QUERY_READER,
  parseCalculatedDisplayProjection,
  projectCalculatedDisplay,
} from '../../canonical-model/src/calculated-display-projection.js';
import {
  bindLiteralValidation,
  hasTransitionGuards,
  TRANSITION_GUARD_OPERATION_READER,
} from '../../canonical-model/src/formula-validation-bindings.js';
import { parseFormulaValidationBindings } from '../../canonical-model/src/formula-validation-projection.js';
import {
  LITERAL_VALIDATION_OPERATION_READER,
  requiredFormulaValidationOperationReader,
} from '../../canonical-model/src/formula-validation-reader.js';
import type {
  AppPackageRevision,
  ImmutableReleaseRepository,
  MintedUuid,
  PersistedReleaseArtifact,
  PersistedTenantRelease,
  RegisterTenantReleaseCommand,
  StoreAppPackageRevisionCommand,
  TenantRelease,
} from '@north-star/platform-runtime';
import type { TrustedRequestContext } from '@north-star/runtime';
import type { Pool, PoolClient } from 'pg';

import {
  readDurableVerificationEvidence,
  releaseVerificationBinding,
  verificationEvidenceIdForCandidate,
} from './release-verification-service.js';
import { withTrustedRequestTransaction } from './request-context.js';

const sha256Pattern = /^[0-9a-f]{64}$/;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const artifactMediaType = 'application/vnd.northstar.canonical+json' as const;
const forbiddenShareableIdentityKeys = new Set([
  'activationAttemptId',
  'approvalId',
  'coordinatorId',
  'createdBy',
  'environmentId',
  'principalId',
  'tenantId',
  'verificationEvidenceId',
]);

export class ReleasePersistenceIntegrityError extends Error {
  override readonly name = 'ReleasePersistenceIntegrityError';

  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export class ReleasePersistenceIdentityError extends Error {
  override readonly name = 'ReleasePersistenceIdentityError';
}

interface RevisionRow {
  canonicalization_profile_version: string;
  content_hash: string;
  created_at: Date | string;
  created_by: string;
  desired_state: Uint8Array;
  hash_algorithm: 'sha256';
  language_version: string;
  normalization_profile_version: string;
  parent_revision_id: MintedUuid | null;
  provenance: string;
  revision_id: MintedUuid;
  schema_version: string;
  tenant_id: string;
}

interface ReleaseRow {
  app_package_revision_id: MintedUuid;
  compiler_attestation_digest: string;
  compiler_semantic_profile_version: string;
  compiler_version: string;
  content_hash: string;
  created_at: Date | string;
  created_by: string;
  environment_id: string;
  output_protocol_version: string;
  release_id: MintedUuid;
  tenant_id: string;
  verification_evidence_id: MintedUuid;
}

interface ArtifactRow {
  artifact_kind: PersistedReleaseArtifact['artifactKind'];
  canonical_bytes: Uint8Array;
  content_hash: string;
  domain_tag: string;
  media_type: typeof artifactMediaType;
}

interface ProjectionLink {
  familyId: string;
  instanceId: string;
  manifestHash: string;
}

interface ChunkLink {
  chunkHash: string;
  chunkId: string;
  projectionInstanceId: string;
}

interface VerifiedRelease {
  artifacts: readonly ContentAddressedArtifact[];
  chunks: readonly ChunkLink[];
  closureArtifacts: readonly ContentAddressedArtifact[];
  manifest: ReleaseManifestEnvelope;
  projections: readonly ProjectionLink[];
}

export type StageTenantReleaseCandidateCommand = Omit<
  RegisterTenantReleaseCommand<CompileSuccess>,
  'verificationEvidenceId'
>;

export interface StagedTenantReleaseCandidate {
  readonly releaseId: MintedUuid;
  readonly verificationEvidenceId: MintedUuid;
}

export class PostgresImmutableReleaseRepository implements ImmutableReleaseRepository<
  TrustedRequestContext,
  CompileSuccess
> {
  constructor(private readonly pool: Pool) {}

  async storeAppPackageRevision(
    context: TrustedRequestContext,
    command: StoreAppPackageRevisionCommand,
  ): Promise<AppPackageRevision> {
    assertRevisionIdentity(context, command);
    verifyRevisionCommand(command);
    return withTrustedRequestTransaction(this.pool, context, async (client) => {
      const result = await client.query<RevisionRow>(
        `INSERT INTO platform.app_package_revisions (
           tenant_id,
           revision_id,
           parent_revision_id,
           schema_version,
           language_version,
           normalization_profile_version,
           canonicalization_profile_version,
           hash_algorithm,
           content_hash,
           desired_state,
           provenance,
           created_by
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         RETURNING *`,
        [
          command.tenantId,
          command.revisionId,
          command.parentRevisionId,
          command.schemaVersion,
          command.languageVersion,
          command.normalizationProfileVersion,
          command.canonicalizationProfileVersion,
          command.hashAlgorithm,
          command.contentHash,
          Buffer.from(command.desiredState),
          command.provenance,
          command.createdBy,
        ],
      );
      return revisionFromRow(requiredRow(result.rows[0], 'stored revision'));
    });
  }

  async getAppPackageRevision(
    context: TrustedRequestContext,
    revisionId: MintedUuid,
  ): Promise<AppPackageRevision | null> {
    assertUuid(revisionId, 'revisionId');
    return withTrustedRequestTransaction(this.pool, context, async (client) => {
      const result = await client.query<RevisionRow>(
        `SELECT *
           FROM platform.app_package_revisions
          WHERE tenant_id = $1 AND revision_id = $2`,
        [context.tenantId, revisionId],
      );
      return result.rows[0] ? revisionFromRow(result.rows[0]) : null;
    });
  }

  async registerTenantRelease(
    context: TrustedRequestContext,
    command: RegisterTenantReleaseCommand<CompileSuccess>,
  ): Promise<PersistedTenantRelease> {
    assertReleaseIdentity(context, command);
    const revision = await this.getAppPackageRevision(
      context,
      command.appPackageRevisionId,
    );
    if (!revision) {
      throw integrity(
        'REVISION_NOT_FOUND',
        'tenant release registration requires a visible package revision',
      );
    }

    // All Freeze A/B verification completes before the transaction can insert
    // an admission event. A staged candidate root is not an admitted release.
    const verified = verifyCompiledRelease(command.compiledRelease, revision);
    const verificationBinding = releaseVerificationBinding(
      command.compiledRelease,
    );

    await withTrustedRequestTransaction(this.pool, context, async (client) => {
      await ensureStagedCandidate(client, command, verified);
      const evidence = await readDurableVerificationEvidence(
        client,
        context,
        command.verificationEvidenceId,
        verificationBinding,
      );
      if (!evidence) {
        throw integrity(
          'VERIFICATION_EVIDENCE_NOT_FOUND',
          'candidate admission requires durable exact-partition verification evidence',
        );
      }
      const admitted = await client.query<{ admitted: boolean }>(
        `SELECT true AS admitted
           FROM platform.tenant_release_admissions
          WHERE tenant_id = $1
            AND environment_id = $2
            AND release_id = $3`,
        [context.tenantId, context.environmentId, command.releaseId],
      );
      if (!admitted.rows[0]) {
        await client.query(
          `INSERT INTO platform.tenant_release_admissions (
             tenant_id, environment_id, release_id, verification_evidence_id,
             admitted_by
           ) VALUES ($1,$2,$3,$4,$5)`,
          [
            context.tenantId,
            context.environmentId,
            command.releaseId,
            command.verificationEvidenceId,
            context.principalId,
          ],
        );
      }
    });

    const stored = await this.getTenantRelease(context, command.releaseId);
    if (!stored) {
      throw integrity(
        'REGISTERED_RELEASE_NOT_VISIBLE',
        'registered tenant release did not read back in the trusted context',
      );
    }
    return stored;
  }

  async stageTenantReleaseCandidate(
    context: TrustedRequestContext,
    command: StageTenantReleaseCandidateCommand,
    /** The same version is stored already, in another environment. */
    storedBefore = false,
  ): Promise<StagedTenantReleaseCandidate> {
    assertStagedReleaseIdentity(context, command);
    const revision = await this.getAppPackageRevision(
      context,
      command.appPackageRevisionId,
    );
    if (!revision) {
      throw integrity(
        'REVISION_NOT_FOUND',
        'tenant release staging requires a visible package revision',
      );
    }
    // The one time it is asked by the parts of today (`unplacedIn`).
    const verified = verifyCompiledRelease(
      command.compiledRelease,
      revision,
      !storedBefore,
    );
    const verificationEvidenceId = verificationEvidenceIdForCandidate(
      context,
      command.releaseId,
      command.compiledRelease.releaseRoot,
    );
    const stagedCommand = { ...command, verificationEvidenceId };
    await withTrustedRequestTransaction(this.pool, context, (client) =>
      ensureStagedCandidate(client, stagedCommand, verified),
    );
    return Object.freeze({
      releaseId: command.releaseId,
      verificationEvidenceId,
    });
  }

  async getTenantRelease(
    context: TrustedRequestContext,
    releaseId: MintedUuid,
  ): Promise<PersistedTenantRelease | null> {
    assertUuid(releaseId, 'releaseId');
    return withTrustedRequestTransaction(this.pool, context, async (client) => {
      const releaseResult = await client.query<ReleaseRow>(
        `SELECT release.*
           FROM platform.tenant_releases AS release
           JOIN platform.tenant_release_admissions AS admission
             ON admission.tenant_id = release.tenant_id
            AND admission.environment_id = release.environment_id
            AND admission.release_id = release.release_id
            AND admission.verification_evidence_id =
                release.verification_evidence_id
          WHERE release.tenant_id = $1
            AND release.environment_id = $2
            AND release.release_id = $3`,
        [context.tenantId, context.environmentId, releaseId],
      );
      const row = releaseResult.rows[0];
      if (!row) return null;
      const artifactResult = await client.query<ArtifactRow>(
        `SELECT artifact_kind,
                content_hash,
                domain_tag,
                media_type,
                canonical_bytes
           FROM platform.read_tenant_release_artifacts($1)`,
        [releaseId],
      );
      return Object.freeze({
        artifacts: Object.freeze(
          artifactResult.rows.map((artifact) => artifactFromRow(artifact)),
        ),
        release: releaseFromRow(row),
      });
    });
  }
}

function assertStagedReleaseIdentity(
  context: TrustedRequestContext,
  command: StageTenantReleaseCandidateCommand,
): void {
  assertUuid(command.releaseId, 'releaseId');
  assertUuid(command.appPackageRevisionId, 'appPackageRevisionId');
  if (
    command.tenantId !== context.tenantId ||
    command.environmentId !== context.environmentId
  ) {
    throw new ReleasePersistenceIdentityError(
      'release tenant and environment must match trusted request context',
    );
  }
  if (command.createdBy !== context.principalId) {
    throw new ReleasePersistenceIdentityError(
      'release creator must match trusted principal context',
    );
  }
}

function assertRevisionIdentity(
  context: TrustedRequestContext,
  command: StoreAppPackageRevisionCommand,
): void {
  assertUuid(command.revisionId, 'revisionId');
  if (command.parentRevisionId) {
    assertUuid(command.parentRevisionId, 'parentRevisionId');
  }
  if (command.tenantId !== context.tenantId) {
    throw new ReleasePersistenceIdentityError(
      'revision tenant must match trusted request context',
    );
  }
  if (command.createdBy !== context.principalId) {
    throw new ReleasePersistenceIdentityError(
      'revision creator must match trusted principal context',
    );
  }
}

function assertReleaseIdentity(
  context: TrustedRequestContext,
  command: RegisterTenantReleaseCommand<CompileSuccess>,
): void {
  assertStagedReleaseIdentity(context, command);
  assertUuid(command.verificationEvidenceId, 'verificationEvidenceId');
}

function verifyRevisionCommand(command: StoreAppPackageRevisionCommand): void {
  if (
    command.canonicalizationProfileVersion !==
      CANONICALIZATION_PROFILE_VERSION ||
    command.hashAlgorithm !== CONTENT_HASH_ALGORITHM
  ) {
    throw integrity(
      'REVISION_ENVELOPE_MISMATCH',
      'revision envelope must consume the exact Freeze A profiles',
    );
  }
  if (command.provenance.trim().length === 0) {
    throw integrity(
      'REVISION_PROVENANCE_INVALID',
      'provenance must not be blank',
    );
  }
  try {
    const normalized = parseNormalizedApplicationPackageJson(
      command.desiredState,
    );
    if (
      command.schemaVersion !== normalized.schemaVersion ||
      command.languageVersion !== normalized.languageVersion ||
      command.normalizationProfileVersion !==
        normalized.normalizationProfileVersion
    ) {
      throw integrity(
        'REVISION_ENVELOPE_MISMATCH',
        'revision envelope profiles must match the normalized desired state',
      );
    }
    const canonical = canonicalizeAndHash(normalized);
    if (!equalBytes(canonical.bytes, command.desiredState)) {
      throw integrity(
        'REVISION_BYTES_NOT_NORMALIZED',
        'desired state must be the exact normalized Freeze A byte sequence',
      );
    }
    if (canonical.contentHash !== command.contentHash) {
      throw integrity(
        'REVISION_DIGEST_MISMATCH',
        'desired-state digest does not match its normalized bytes',
      );
    }
    if (
      hashBytes(CONTENT_HASH_DOMAIN, command.desiredState) !==
      command.contentHash
    ) {
      throw integrity(
        'REVISION_DIGEST_DOMAIN_MISMATCH',
        'desired-state digest must use the Freeze A domain separator',
      );
    }
    if (normalized.package.provenance !== command.provenance) {
      throw integrity(
        'REVISION_PROVENANCE_MISMATCH',
        'revision provenance must match the normalized desired state',
      );
    }
  } catch (error) {
    if (error instanceof ReleasePersistenceIntegrityError) throw error;
    throw integrity(
      'REVISION_BYTES_INVALID',
      'desired state is not a valid normalized Freeze A package',
    );
  }
}

/** PARTS-1: a release is made from the design as it is used and compared with
 * that; the very same revision where no part is away. */
function revisionInUse(stored: AppPackageRevision): AppPackageRevision {
  if (stored.languageVersion !== 'v6') return stored;
  const whole: unknown = JSON.parse(
    new TextDecoder().decode(stored.desiredState),
  );
  const used = designInUse(whole);
  return used === whole
    ? stored
    : {
        ...stored,
        desiredState: new TextEncoder().encode(canonicalize(used)),
      };
}

function verifyCompiledRelease(
  compiled: CompileSuccess,
  stored: AppPackageRevision,
  /** Whether it is stored for the first time. */
  first = false,
): VerifiedRelease {
  if (
    compiled.status !== 'compiled' ||
    !Array.isArray(compiled.diagnostics) ||
    compiled.diagnostics.length !== 0 ||
    compiled.releaseRoot.length === 0 ||
    !compiled.bundle ||
    compiled.bundle.kind !== 'compiledReleaseBundle' ||
    !compiled.attestation
  ) {
    throw integrity(
      'COMPILE_RESULT_NOT_SUCCESSFUL',
      'only a successful Freeze B compiler result can be registered',
    );
  }
  if (
    compiled.bundle.outputProtocolVersion !== OUTPUT_PROTOCOL_VERSION ||
    compiled.bundle.releaseManifest.outputProtocolVersion !==
      OUTPUT_PROTOCOL_VERSION
  ) {
    throw integrity(
      'OUTPUT_PROTOCOL_MISMATCH',
      'compiled release does not use the frozen output protocol',
    );
  }

  const artifacts = uniqueArtifacts(compiled.bundle.artifacts);
  assertArtifactListsEqual(artifacts, compiled.stagedArtifacts);
  for (const artifact of artifacts) verifyArtifactHash(artifact);

  const manifestArtifact = artifacts.find(
    (artifact) => artifact.contentHash === compiled.releaseRoot,
  );
  if (
    !manifestArtifact ||
    manifestArtifact.artifactKind !== 'releaseManifest' ||
    manifestArtifact.domainTag !== HASH_DOMAINS.releaseManifest
  ) {
    throw integrity(
      'RELEASE_MANIFEST_MISSING',
      'release root must resolve to one release-manifest artifact',
    );
  }
  if (
    !equalBytes(
      manifestArtifact.canonicalBytes,
      compiled.bundle.releaseManifestBytes,
    ) ||
    hashBytes(HASH_DOMAINS.releaseManifest, manifestArtifact.canonicalBytes) !==
      compiled.releaseRoot
  ) {
    throw integrity(
      'RELEASE_ROOT_MISMATCH',
      'release root and release-manifest bytes do not match',
    );
  }

  const manifest = decodeCanonicalObject(
    manifestArtifact.canonicalBytes,
    'RELEASE_MANIFEST_NOT_CANONICAL',
  ) as unknown as ReleaseManifestEnvelope;
  if (
    canonicalize(manifest) !== canonicalize(compiled.bundle.releaseManifest)
  ) {
    throw integrity(
      'RELEASE_MANIFEST_OBJECT_MISMATCH',
      'release-manifest bytes differ from the compiler result envelope',
    );
  }
  verifyReleaseManifestEnvelope(manifest, stored);
  verifyAttestation(compiled, manifest);
  const revision = revisionInUse(stored);
  const layoutInputs = new Map<string, Uint8Array>();
  const layoutDefinition: unknown =
    revision.languageVersion === 'v6'
      ? JSON.parse(new TextDecoder().decode(revision.desiredState))
      : null;
  const formulaBindings = verifyFormulaProjectionReference(
    manifest,
    revision,
    layoutDefinition,
  );
  const hasImports = declaresRecordImport(layoutDefinition);
  const needsLayout =
    hasImports ||
    hasMapDeclaration(layoutDefinition) ||
    (isRecord(layoutDefinition) &&
      Array.isArray(layoutDefinition.surfaces) &&
      layoutDefinition.surfaces.some(
        (s) =>
          isRecord(s) &&
          (Object.hasOwn(s, 'popupActions') ||
            Object.hasOwn(s, 'presentation')),
      )) ||
    hasTimelineDeclaration(layoutDefinition) ||
    hasCalendarDeclaration(layoutDefinition) ||
    hasBoardDeclaration(layoutDefinition) ||
    declaredLayouts(isRecord(layoutDefinition) ? layoutDefinition.surfaces : [])
      .length > 0;
  const surfaceReference = manifest.projections.find(
    (ref) => ref.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
  );
  const indexedType =
    isRecord(layoutDefinition) &&
    Array.isArray(layoutDefinition.entities) &&
    layoutDefinition.entities.find(
      (entity: unknown) => isRecord(entity) && entity.companyAccessIndex,
    );
  const surfaceFloor =
    surfaceReference?.requiredRuntimeCapability.minimumVersion ?? 0;
  const hasStaffRoles =
    isRecord(layoutDefinition) && Object.hasOwn(layoutDefinition, 'staffRoles');
  if (
    hasStaffRoles
      ? surfaceFloor < STAFF_ROLES_SURFACE_READER
      : surfaceFloor === STAFF_ROLES_SURFACE_READER
  )
    throw integrity(
      'STAFF_ROLES_READER_MISMATCH',
      'The staff role declaration and surface reader floor disagree.',
    );
  // X6 W5: a saved view that binds a viewer operand needs a reader that does.
  const hasViewerFilters =
    isRecord(layoutDefinition) &&
    Array.isArray(layoutDefinition.surfaces) &&
    layoutDefinition.surfaces.some(
      (surface: unknown) =>
        isRecord(surface) &&
        isRecord(surface.list) &&
        Array.isArray(surface.list.views) &&
        surface.list.views.some(
          (view: unknown) =>
            isRecord(view) &&
            Array.isArray(view.filters) &&
            view.filters.some(
              (filter: unknown) =>
                isRecord(filter) && isViewerOperand(filter.value),
            ),
        ),
    );
  if (
    hasViewerFilters
      ? surfaceFloor < VIEWER_FILTER_SURFACE_READER
      : surfaceFloor === VIEWER_FILTER_SURFACE_READER
  )
    throw integrity(
      'VIEWER_FILTER_READER_MISMATCH',
      'The viewer-bound view declaration and surface reader floor disagree.',
    );
  // LIST-FILTERS: a viewer-bound link or an undeclared pin needs the reader
  // that compares a link column and a pin the List declares no filter for.
  const hasListFilters =
    isRecord(layoutDefinition) &&
    Array.isArray(layoutDefinition.surfaces) &&
    layoutDefinition.surfaces.some(
      (surface: unknown) =>
        isRecord(surface) && listNeedsListFilterReader(surface.list),
    );
  if (
    hasListFilters
      ? surfaceFloor < LIST_FILTER_SURFACE_READER
      : surfaceFloor === LIST_FILTER_SURFACE_READER
  )
    throw integrity(
      'LIST_FILTER_READER_MISMATCH',
      'The list-filter declaration and surface reader floor disagree.',
    );
  // RUNNING-CHARGE: a running charge column needs the reader that reads it.
  const hasRunningCharge =
    isRecord(layoutDefinition) &&
    Array.isArray(layoutDefinition.surfaces) &&
    layoutDefinition.surfaces.some(
      (surface: unknown) =>
        isRecord(surface) && listNeedsRunningChargeReader(surface.list),
    );
  if (
    hasRunningCharge
      ? surfaceFloor < RUNNING_CHARGE_SURFACE_READER
      : surfaceFloor === RUNNING_CHARGE_SURFACE_READER
  )
    throw integrity(
      'RUNNING_CHARGE_READER_MISMATCH',
      'The running charge declaration and surface reader floor disagree.',
    );
  // TOTALS-SHOWN-1: a shown total needs the reader that reads it.
  const showsTotals =
    isRecord(layoutDefinition) &&
    Array.isArray(layoutDefinition.surfaces) &&
    surfacesShowTotals(layoutDefinition.surfaces);
  if (
    showsTotals
      ? surfaceFloor < SHOWN_TOTAL_SURFACE_READER
      : surfaceFloor === SHOWN_TOTAL_SURFACE_READER
  )
    throw integrity(
      'SHOWN_TOTAL_READER_MISMATCH',
      'The shown totals and the surface reader floor disagree.',
    );
  if (
    hasOpenItemAccounts(layoutDefinition)
      ? surfaceFloor < OPEN_ITEM_ACCOUNT_SURFACE_READER
      : surfaceFloor === OPEN_ITEM_ACCOUNT_SURFACE_READER
  )
    throw integrity(
      'OPEN_ITEM_ACCOUNT_READER_MISMATCH',
      'The account declaration and surface reader disagree.',
    );
  const hasAccountTarget =
    isRecord(layoutDefinition) &&
    Array.isArray(layoutDefinition.entities) &&
    layoutDefinition.entities.some(
      (entity: unknown) => isRecord(entity) && entity.accountLinkTarget,
    );
  // TIME-CLOCK (§5.2, A3): the rules ride the storage target payload.
  const hasTimeClockRules =
    isRecord(layoutDefinition) &&
    Object.hasOwn(layoutDefinition, 'timeClockRules');
  const modelFloor =
    manifest.projections.find(
      (ref) => ref.familyId === PROJECTION_FAMILY_IDS.semanticModel,
    )?.requiredRuntimeCapability.minimumVersion ?? 0;
  if (
    hasAccountTarget
      ? modelFloor < ACCOUNT_LINK_TARGET_MODEL_READER
      : modelFloor === ACCOUNT_LINK_TARGET_MODEL_READER
  )
    throw integrity(
      'ACCOUNT_LINK_TARGET_READER_MISMATCH',
      'The account link declaration requires a compatible reader.',
    );

  const hasScopedKey =
    isRecord(layoutDefinition) &&
    Array.isArray(layoutDefinition.fields) &&
    layoutDefinition.fields.some(
      (f: unknown) => isRecord(f) && isRecord(f.businessKey),
    );
  if (
    hasScopedKey
      ? surfaceFloor < UNIQUE_SCOPE_SURFACE_READER
      : surfaceFloor === UNIQUE_SCOPE_SURFACE_READER
  )
    throw integrity(
      'UNIQUE_SCOPE_READER_MISMATCH',
      'The scoped unique field declaration and surface reader floor disagree.',
    );
  if (
    (indexedType && surfaceFloor < COMPANY_ACCESS_INDEX_READER) ||
    (!indexedType && surfaceFloor === COMPANY_ACCESS_INDEX_READER)
  ) {
    throw integrity(
      'REPORT_INDEX_READER_MISMATCH',
      'The company access index declaration and surface reader floor disagree.',
    );
  }
  const hasReports =
    isRecord(layoutDefinition) &&
    Array.isArray(layoutDefinition.surfaces) &&
    layoutDefinition.surfaces.some(
      (s: unknown) => isRecord(s) && (s.report || s.measure),
    );
  if (
    hasReports
      ? surfaceFloor < DECLARED_REPORT_READER
      : surfaceFloor === DECLARED_REPORT_READER
  )
    throw integrity(
      'REPORT_READER_MISMATCH',
      'Declared reports and the surface reader floor disagree.',
    );
  // REPORTS-1 slice 2: v2 report bodies and named measures agree with their
  // own rungs both ways, like the slice-1 floors above.
  const declaredSurfaces: unknown[] =
    isRecord(layoutDefinition) && Array.isArray(layoutDefinition.surfaces)
      ? layoutDefinition.surfaces
      : [];
  const hasAnalysis = declaredSurfaces.some(
    (s) =>
      isRecord(s) &&
      isRecord(s.report) &&
      isRecord(s.report.body) &&
      s.report.body.version !== 'grouped-report/v1',
  );
  if (
    hasAnalysis
      ? surfaceFloor < REPORT_ANALYSIS_READER
      : surfaceFloor === REPORT_ANALYSIS_READER
  )
    throw integrity(
      'REPORT_ANALYSIS_READER_MISMATCH',
      'Analysed reports and the surface reader floor disagree.',
    );
  const hasLinkGroup = declaredSurfaces.some(
    (s) =>
      isRecord(s) &&
      isRecord(s.report) &&
      isRecord(s.report.body) &&
      s.report.body.version === 'grouped-report/v3',
  );
  if (
    hasLinkGroup
      ? surfaceFloor < REPORT_LINK_GROUP_SURFACE_READER
      : surfaceFloor === REPORT_LINK_GROUP_SURFACE_READER
  )
    throw integrity(
      'REPORT_ANALYSIS_READER_MISMATCH',
      'Link-grouped reports and the surface reader floor disagree.',
    );
  const hasPivot = declaredSurfaces.some(
    (s) =>
      isRecord(s) &&
      isRecord(s.report) &&
      isRecord(s.report.body) &&
      s.report.body.version === 'grouped-report/v4',
  );
  if (
    hasPivot
      ? surfaceFloor < REPORT_PIVOT_SURFACE_READER
      : surfaceFloor === REPORT_PIVOT_SURFACE_READER
  )
    throw integrity(
      'REPORT_ANALYSIS_READER_MISMATCH',
      'Pivot reports and the surface reader floor disagree.',
    );
  if (
    declaresReportChart(declaredSurfaces)
      ? surfaceFloor < REPORT_CHART_SURFACE_READER
      : surfaceFloor === REPORT_CHART_SURFACE_READER
  )
    throw integrity(
      'REPORT_ANALYSIS_READER_MISMATCH',
      'Reports with a chart and the surface reader floor disagree.',
    );
  const readsEngines = declaredSurfaces.some(
    (s) =>
      isRecord(s) &&
      isRecord(s.report) &&
      isRecord(s.report.body) &&
      s.report.body.version === SOURCE_REPORT_VERSION,
  );
  if (
    readsEngines
      ? surfaceFloor < SOURCE_REPORT_SURFACE_READER
      : surfaceFloor === SOURCE_REPORT_SURFACE_READER
  )
    throw integrity(
      'REPORT_ANALYSIS_READER_MISMATCH',
      'Reports over what an engine lists and the surface reader floor disagree.',
    );
  const twoSides = declaredSurfaces.some(
    (s) =>
      isRecord(s) &&
      isRecord(s.report) &&
      isRecord(s.report.body) &&
      s.report.body.version === SOURCE_REPORT_VERSION &&
      usesTwoSides(s.report.body.engine),
  );
  if (
    twoSides
      ? surfaceFloor < BESIDE_SURFACE_READER
      : surfaceFloor === BESIDE_SURFACE_READER
  )
    throw integrity(
      'REPORT_ANALYSIS_READER_MISMATCH',
      'Reports with two sides and the surface reader floor disagree.',
    );
  if (
    declaredSurfaces.some(
      (s) =>
        isRecord(s) && isRecord(s.report) && saysWhatChanged(s.report.body),
    )
      ? surfaceFloor < EXPLAIN_SURFACE_READER
      : surfaceFloor === EXPLAIN_SURFACE_READER
  )
    throw integrity(
      'REPORT_ANALYSIS_READER_MISMATCH',
      'Reports that say what changed and the surface reader floor disagree.',
    );
  if (
    declaredSurfaces.some(
      (s) =>
        isRecord(s) && isRecord(s.report) && makesSourceChoice(s.report.body),
    )
      ? surfaceFloor < SOURCE_CHOICE_SURFACE_READER
      : surfaceFloor === SOURCE_CHOICE_SURFACE_READER
  )
    throw integrity(
      'REPORT_ANALYSIS_READER_MISMATCH',
      'Reports that make a choice of their source and the surface reader floor disagree.',
    );
  if (
    declaredSurfaces.some(
      (s) => isRecord(s) && isRecord(s.report) && makesRowPapers(s.report.body),
    ) &&
    surfaceFloor < ROW_PAPER_SURFACE_READER
  )
    throw integrity(
      'REPORT_ANALYSIS_READER_MISMATCH',
      'Reports that make papers and the surface reader floor disagree.',
    );
  if (
    readsPapers(declaredSurfaces)
      ? surfaceFloor < REPORT_PAPERS_SURFACE_READER
      : surfaceFloor === REPORT_PAPERS_SURFACE_READER
  )
    throw integrity(
      'REPORT_ANALYSIS_READER_MISMATCH',
      'Reports over papers and the surface reader floor disagree.',
    );
  const hasMeasure = declaredSurfaces.some((s) => isRecord(s) && s.measure);
  if (
    hasMeasure
      ? surfaceFloor < REPORT_MEASURE_READER
      : surfaceFloor === REPORT_MEASURE_READER
  )
    throw integrity(
      'REPORT_MEASURE_READER_MISMATCH',
      'Named measures and the surface reader floor disagree.',
    );
  // UI-CUSTOM-1: declared presentation and its reader floor agree both ways.
  const hasPresentation =
    isRecord(layoutDefinition) &&
    Array.isArray(layoutDefinition.surfaces) &&
    layoutDefinition.surfaces.some(
      (s: unknown) => isRecord(s) && Object.hasOwn(s, 'presentation'),
    );
  if (
    hasPresentation
      ? surfaceFloor < PRESENTATION_READER
      : surfaceFloor === PRESENTATION_READER
  )
    throw integrity(
      'PRESENTATION_READER_MISMATCH',
      'Declared presentation and the surface reader floor disagree.',
    );
  // CUSTOMIZE-6: logical field declarations and their reader floor agree
  // both ways (a declaration is a key older readers strict-parse).
  const hasLogicalFields =
    isRecord(layoutDefinition) &&
    Object.hasOwn(layoutDefinition, 'logicalFields');
  // Slice 2: line tables and header-read currencies need the line rung, and
  // that rung without them is unexplained.
  const logicalFloor = hasLogicalFields
    ? (logicalFieldReaderFloor(
        layoutDefinition as Parameters<typeof logicalFieldReaderFloor>[0],
      ) ?? LOGICAL_FIELD_READER)
    : null;
  if (
    logicalFloor === null
      ? surfaceFloor === LOGICAL_FIELD_READER ||
        surfaceFloor === LINE_LOGICAL_FIELD_READER
      : surfaceFloor < logicalFloor ||
        (logicalFloor === LOGICAL_FIELD_READER &&
          surfaceFloor === LINE_LOGICAL_FIELD_READER)
  )
    throw integrity(
      'LOGICAL_FIELD_READER_MISMATCH',
      logicalFloor === LINE_LOGICAL_FIELD_READER
        ? 'Declared line logical fields and the surface reader floor disagree.'
        : 'Declared logical fields and the surface reader floor disagree.',
    );
  const reportInputs = new Map<string, unknown>();
  // DOCUMENT-POSTING: the operation catalog and storage plan, checked together
  // after every projection is read.
  const documentPostingPayloads = new Map<string, Record<string, unknown>>();
  const unplaced = first ? unplacedThings(layoutDefinition) : new Set<string>();
  const sourceTerms = (value: unknown, activeOnly: boolean) => {
    if (!isRecord(value) || !Array.isArray(value.entities)) return [];
    return value.entities.flatMap((e: unknown) =>
      isRecord(e) &&
      e.reportSource &&
      (!activeOnly || e.lifecycle !== 'retired')
        ? [{ entityId: e.entityId, reportSource: e.reportSource }]
        : [],
    );
  };
  const hasSource = sourceTerms(layoutDefinition, false).length > 0;
  if (
    (hasSource && surfaceFloor < REPORT_SOURCE_READER) ||
    (!hasSource && surfaceFloor === REPORT_SOURCE_READER)
  )
    throw integrity(
      'REPORT_SOURCE_READER_MISMATCH',
      'The report source and surface reader floor disagree.',
    );
  if (
    hasSource &&
    !manifest.projections.some(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.reporting,
    )
  )
    throw integrity(
      'REPORT_SOURCE_BINDING_MISMATCH',
      'A declared report source requires its reporting projection.',
    );
  const billingPlans = isRecord(layoutDefinition)
    ? layoutDefinition.billingPlans
    : undefined;
  if (billingPlans && !surfaceReference)
    throw integrity(
      'BILLING_PLAN_MISMATCH',
      'Billing plans require a pinned surface manifest.',
    );
  if (needsLayout && !surfaceReference)
    throw integrity(
      'LAYOUT_PROJECTION_CONTRACT_MISMATCH',
      'The declared layout has no surface manifest.',
    );

  const artifactByHash = new Map(
    artifacts.map((artifact) => [artifact.contentHash, artifact]),
  );
  const reachable = new Set<string>();
  const projections: ProjectionLink[] = [];
  const chunks: ChunkLink[] = [];
  const instanceIds = new Set<string>();

  for (const reference of manifest.projections) {
    if (instanceIds.has(reference.instanceId)) {
      throw integrity(
        'PROJECTION_INSTANCE_DUPLICATE',
        'release manifest contains a duplicate projection instance',
      );
    }
    instanceIds.add(reference.instanceId);
    const projectionArtifact = artifactByHash.get(reference.artifactRoot);
    if (!projectionArtifact) {
      throw integrity(
        'PROJECTION_MANIFEST_MISSING',
        'projection reference points to a missing artifact',
      );
    }
    if (
      projectionArtifact.artifactKind !== 'projectionManifest' ||
      projectionArtifact.domainTag !==
        `${HASH_DOMAINS.projectionManifest}/${reference.familyId}`
    ) {
      throw integrity(
        'PROJECTION_MANIFEST_DOMAIN_MISMATCH',
        'projection reference points to an artifact with the wrong kind or domain',
      );
    }
    const projectionManifest = decodeCanonicalObject(
      projectionArtifact.canonicalBytes,
      'PROJECTION_MANIFEST_NOT_CANONICAL',
    ) as unknown as ProjectionManifestEnvelope;
    if (!Array.isArray(projectionManifest.chunks)) {
      throw integrity(
        'PROJECTION_MANIFEST_LINK_MISMATCH',
        'projection reference metadata differs from its manifest',
      );
    }
    reachable.add(reference.artifactRoot);
    projections.push({
      familyId: reference.familyId,
      instanceId: reference.instanceId,
      manifestHash: reference.artifactRoot,
    });

    const chunkIds = new Set<string>();
    const projectionPayloadBytes: Uint8Array[] = [];
    for (const descriptor of projectionManifest.chunks) {
      if (chunkIds.has(descriptor.chunkId)) {
        throw integrity(
          'PROJECTION_CHUNK_ID_DUPLICATE',
          'projection manifest contains a duplicate chunk identity',
        );
      }
      chunkIds.add(descriptor.chunkId);
      const chunkArtifact = artifactByHash.get(descriptor.contentHash);
      if (!chunkArtifact) {
        throw integrity(
          'PROJECTION_CHUNK_MISSING',
          'projection manifest points to a missing chunk artifact',
        );
      }
      if (
        chunkArtifact.artifactKind !== 'projectionChunk' ||
        chunkArtifact.domainTag !==
          `${HASH_DOMAINS.projectionChunk}/${reference.familyId}` ||
        descriptor.chunkDescriptorVersion !== CHUNK_DESCRIPTOR_VERSION ||
        chunkArtifact.canonicalBytes.byteLength !== descriptor.byteLength ||
        descriptor.mediaType !== artifactMediaType ||
        canonicalize(descriptor.logicalScope) !==
          canonicalize(projectionManifest.logicalScope)
      ) {
        throw integrity(
          'PROJECTION_CHUNK_LINK_MISMATCH',
          'projection chunk metadata does not bind the referenced bytes',
        );
      }
      const payload = decodeCanonicalObject(
        chunkArtifact.canonicalBytes,
        'PROJECTION_CHUNK_NOT_CANONICAL',
      );
      if (
        reference.familyId === PROJECTION_FAMILY_IDS.storageTarget &&
        (hasAccountTarget || Object.hasOwn(payload, 'accountLinkTarget'))
      ) {
        const expected = compileAccountLinkTarget(
          parseNormalizedApplicationPackageJson(revision.desiredState),
        );
        if (
          projectionManifest.chunks.length !== 1 ||
          Object.hasOwn(payload, 'accountLinkTarget') !==
            (expected !== undefined) ||
          canonicalize(expected ?? null) !==
            canonicalize(payload.accountLinkTarget ?? null)
        )
          throw integrity(
            'ACCOUNT_LINK_TARGET_BINDING_MISMATCH',
            'The storage target must match the released account link declaration.',
          );
      }
      if (
        reference.familyId === PROJECTION_FAMILY_IDS.storageTarget &&
        (hasTimeClockRules || Object.hasOwn(payload, 'timeClockRules'))
      ) {
        const expected = compileTimeClockRules(
          parseNormalizedApplicationPackageJson(revision.desiredState),
        );
        if (
          projectionManifest.chunks.length !== 1 ||
          Object.hasOwn(payload, 'timeClockRules') !==
            (expected !== undefined) ||
          canonicalize(expected ?? null) !==
            canonicalize(payload.timeClockRules ?? null)
        )
          throw integrity(
            'TIME_CLOCK_RULES_BINDING_MISMATCH',
            'The storage target must carry exactly the released time rules.',
          );
      }
      projectionPayloadBytes.push(chunkArtifact.canonicalBytes);
      reachable.add(descriptor.contentHash);
      chunks.push({
        chunkHash: descriptor.contentHash,
        chunkId: descriptor.chunkId,
        projectionInstanceId: reference.instanceId,
      });
    }
    verifyProjectionReference(
      reference,
      projectionManifest,
      projectionPayloadBytes,
    );
    // BOOKS-PARTS-1: what the design did not place has to be retired in a release
    // that is stored for the first time, and nothing beside it: whoever reads it
    // later takes all that is retired there for not placed.
    if (first && LISTED_FAMILIES.has(reference.familyId))
      for (const bytes of projectionPayloadBytes) {
        const payload = decodeCanonicalObject(
          bytes,
          'PROJECTION_CHUNK_NOT_CANONICAL',
        );
        if (hasUnplaced(reference.familyId, payload, unplaced))
          throw integrity(
            'UNPLACED_THING_RELEASED',
            'the release has something of an engine’s part that its design did not place',
          );
        if (
          [...unplacedIn(layoutDefinition, [payload])].some(
            (id) => !unplaced.has(id),
          )
        )
          throw integrity(
            'PLACED_THING_RETIRED',
            'the release leaves out something that its design has and no part of an engine closes',
          );
      }
    if (
      reference.familyId === PROJECTION_FAMILY_IDS.operationCatalog ||
      reference.familyId === PROJECTION_FAMILY_IDS.queryCatalog ||
      reference.familyId === PROJECTION_FAMILY_IDS.storageTarget
    ) {
      // BOOKS-PARTS-1: compared as the whole design declares it.
      const payload = decodeCanonicalObject(
        projectionPayloadBytes[0]!,
        'PROJECTION_CHUNK_NOT_CANONICAL',
      );
      documentPostingPayloads.set(
        reference.familyId,
        asWhole(
          reference.familyId,
          payload,
          unplacedIn(layoutDefinition, [payload]),
        ),
      );
    }
    if (
      revision.languageVersion === 'v6' &&
      [
        PROJECTION_FAMILY_IDS.queryCatalog,
        PROJECTION_FAMILY_IDS.policyReferences,
        PROJECTION_FAMILY_IDS.reporting,
        PROJECTION_FAMILY_IDS.agentDiscovery,
        PROJECTION_FAMILY_IDS.verificationPlan,
        PROJECTION_FAMILY_IDS.surfaceManifest,
        PROJECTION_FAMILY_IDS.storageTarget,
      ].some((f) => f === reference.familyId)
    ) {
      const payload = decodeCanonicalObject(
        projectionPayloadBytes[0]!,
        'PROJECTION_CHUNK_NOT_CANONICAL',
      );
      if (
        reference.familyId === PROJECTION_FAMILY_IDS.queryCatalog &&
        !openItemCatalogMatches(layoutDefinition, payload)
      )
        throw integrity(
          'OPEN_ITEM_DETAIL_MISMATCH',
          'Open-item detail disagrees with its released population.',
        );
      if (hasReports) reportInputs.set(reference.familyId, payload);
      else if (
        Object.hasOwn(payload, 'groupedReports') ||
        (Array.isArray(payload.surfaces) &&
          payload.surfaces.some(
            (s: unknown) => isRecord(s) && (s.report || s.measure),
          ))
      )
        throw integrity(
          'REPORT_DECLARATION_MISMATCH',
          'A projection carries an undeclared report.',
        );
    }
    if (
      reference.familyId === PROJECTION_FAMILY_IDS.reporting &&
      revision.languageVersion === 'v6'
    ) {
      const reporting = decodeCanonicalObject(
        projectionPayloadBytes[0]!,
        'PROJECTION_CHUNK_NOT_CANONICAL',
      );
      if (
        canonicalize(sourceTerms(reporting, false)) !==
        canonicalize(sourceTerms(layoutDefinition, true))
      )
        throw integrity(
          'REPORT_SOURCE_BINDING_MISMATCH',
          'The reporting projection disagrees with the declared source.',
        );
    }
    if (
      (reference.familyId === PROJECTION_FAMILY_IDS.operationCatalog ||
        reference.familyId === PROJECTION_FAMILY_IDS.queryCatalog) &&
      revision.languageVersion === 'v6'
    ) {
      const readTerms =
        reference.familyId === PROJECTION_FAMILY_IDS.queryCatalog
          ? bookingUsageCatalogTerms
          : bookingCatalogTerms;
      const terms = readTerms(layoutDefinition);
      const catalog = decodeCanonicalObject(
        projectionPayloadBytes[0]!,
        'PROJECTION_CHUNK_NOT_CANONICAL',
      );
      if (
        (terms.length > 0 &&
          bookingDeclarationProblem(
            parseNormalizedApplicationPackageJson(revision.desiredState),
          )) ||
        canonicalize(terms) !== canonicalize(readTerms(catalog))
      ) {
        throw integrity(
          'BOOKING_PROJECTION_CONTRACT_MISMATCH',
          'booking operations disagree with the released declarations',
        );
      }
      if (
        Object.hasOwn(catalog, 'recordImportCapabilities') !== hasImports ||
        (!hasImports &&
          Array.isArray(catalog.operations) &&
          catalog.operations.some(
            (o) => isRecord(o) && Object.hasOwn(o, 'importProvisional'),
          ))
      )
        throw integrity(
          'IMPORT_DECLARATION_MISMATCH',
          'Import catalog membership disagrees with the declaration.',
        );
      const allowedProblem =
        reference.familyId === PROJECTION_FAMILY_IDS.operationCatalog
          ? allowedTextsContractProblem(catalog, revision.desiredState)
          : null;
      if (allowedProblem)
        throw integrity(
          'LOGICAL_FIELD_PROJECTION_CONTRACT_MISMATCH',
          allowedProblem,
        );
    }
    if (
      reference.familyId === PROJECTION_FAMILY_IDS.surfaceManifest &&
      revision.languageVersion === 'v6'
    ) {
      const payload = decodeCanonicalObject(
        projectionPayloadBytes[0]!,
        'PROJECTION_CHUNK_NOT_CANONICAL',
      );
      const imports =
        Array.isArray(payload.surfaces) &&
        payload.surfaces.some(
          (s: unknown) => isRecord(s) && Object.hasOwn(s, 'recordImport'),
        );
      if (
        imports !== hasImports ||
        (imports && surfaceFloor < RECORD_IMPORT_SURFACE_READER)
      )
        throw integrity(
          'IMPORT_DECLARATION_MISMATCH',
          'The import Task and its release declaration disagree.',
        );
      const logicalProblem = logicalFieldBindingsProblem(
        payload,
        reference.requiredRuntimeCapability.minimumVersion,
        revision.desiredState,
      );
      if (logicalProblem)
        throw integrity(
          'LOGICAL_FIELD_PROJECTION_CONTRACT_MISMATCH',
          logicalProblem,
        );
      const presentationProblem = presentationDeclarationProblem(
        layoutDefinition,
        payload,
      );
      if (presentationProblem)
        throw integrity(
          'PRESENTATION_PROJECTION_CONTRACT_MISMATCH',
          presentationProblem,
        );
      const popupProblem = popupDeclarationProblem(
        layoutDefinition,
        payload,
        reference.requiredRuntimeCapability.minimumVersion,
      );
      if (popupProblem)
        throw integrity('POPUP_PROJECTION_CONTRACT_MISMATCH', popupProblem);
      if (
        billingReleaseMismatch(
          billingPlans,
          payload,
          reference.requiredRuntimeCapability.minimumVersion,
          billingPlans
            ? billingRoleBindings(
                parseNormalizedApplicationPackageJson(revision.desiredState),
              )
            : [],
        )
      )
        throw integrity(
          'BILLING_PLAN_MISMATCH',
          'The billing plan or reader floor disagrees with the release.',
        );
      const problem =
        recordTemplateDeclarationProblem(
          layoutDefinition,
          payload,
          reference.requiredRuntimeCapability.minimumVersion,
        ) ??
        mapDeclarationProblem(layoutDefinition, payload) ??
        timelineDeclarationProblem(layoutDefinition, payload) ??
        calendarDeclarationProblem(
          layoutDefinition,
          payload,
          reference.requiredRuntimeCapability.minimumVersion,
        ) ??
        boardDeclarationProblem(
          layoutDefinition,
          payload,
          reference.requiredRuntimeCapability.minimumVersion,
        ) ??
        layoutDeclarationProblem(
          layoutDefinition,
          payload,
          reference.requiredRuntimeCapability.minimumVersion,
        );
      if (problem)
        throw integrity('LAYOUT_PROJECTION_CONTRACT_MISMATCH', problem);
    }
    if (
      needsLayout &&
      [
        PROJECTION_FAMILY_IDS.connector,
        PROJECTION_FAMILY_IDS.surfaceManifest,
        PROJECTION_FAMILY_IDS.queryCatalog,
        PROJECTION_FAMILY_IDS.operationCatalog,
      ].some((id) => id === reference.familyId) &&
      projectionPayloadBytes.length === 1
    ) {
      layoutInputs.set(reference.familyId, projectionPayloadBytes[0]!);
    }
    if (reference.familyId === PROJECTION_FAMILY_IDS.formulaRule) {
      try {
        const [payload] = projectionPayloadBytes;
        if (projectionPayloadBytes.length !== 1 || !payload) {
          throw new Error('invalid formula projection chunk count');
        }
        const decoded = decodeCanonicalObject(
          payload,
          'PROJECTION_CHUNK_NOT_CANONICAL',
        );
        const actual = {
          rules: parseFormulaValidationBindings(decoded),
          displays: Object.hasOwn(decoded, 'calculatedFields')
            ? parseCalculatedDisplayProjection(decoded)
            : [],
        };
        if (canonicalize(actual) === canonicalize(formulaBindings)) continue;
      } catch {
        // Both malformed chunks and mismatched declarations fail admission.
      }
      throw integrity(
        'FORMULA_PROJECTION_CONTRACT_MISMATCH',
        'the formula/rule projection disagrees with the declared validation rules or calculated displays',
      );
    }
  }

  const catalog = documentPostingPayloads.get(
    PROJECTION_FAMILY_IDS.operationCatalog,
  );
  const postingRevision =
    layoutDefinition ??
    JSON.parse(new TextDecoder().decode(revision.desiredState));
  if (
    documentPostingReleaseProblem(
      postingRevision as VersionedNormalizedApplicationPackage,
      catalog,
      documentPostingPayloads.get(PROJECTION_FAMILY_IDS.queryCatalog),
      documentPostingPayloads.get(PROJECTION_FAMILY_IDS.storageTarget) ?? null,
    )
  )
    throw integrity(
      'DOCUMENT_POSTING_PROJECTION_CONTRACT_MISMATCH',
      'document-posting operations disagree with the released declarations',
    );
  if (revision.languageVersion === 'v6') {
    if (
      !custodyStorageMatches(
        layoutDefinition,
        documentPostingPayloads.get(PROJECTION_FAMILY_IDS.storageTarget),
      ) ||
      !custodyCatalogMatches(
        layoutDefinition as VersionedNormalizedApplicationPackage,
        catalog,
      )
    )
      throw integrity(
        'FORMULA_PROJECTION_CONTRACT_MISMATCH',
        'The custody operation disagrees with its declaration.',
      );
    if (
      quantityCatalogProblem(
        layoutDefinition as VersionedNormalizedApplicationPackage,
        catalog,
        documentPostingPayloads.get(PROJECTION_FAMILY_IDS.queryCatalog),
      ) ||
      quantityStorageProblem(
        layoutDefinition as VersionedNormalizedApplicationPackage,
        documentPostingPayloads.get(
          PROJECTION_FAMILY_IDS.storageTarget,
        ) as unknown as StorageTargetPayloadV1,
      )
    )
      throw integrity(
        'UNIT_ENTRY_CONTRACT_MISMATCH',
        'Measured entry pins disagree with the release',
      );
    if (
      !progressReaderCatalogMatches(
        layoutDefinition as VersionedNormalizedApplicationPackage,
        documentPostingPayloads.get(PROJECTION_FAMILY_IDS.queryCatalog),
      ) ||
      !progressCatalogMatches(
        layoutDefinition as VersionedNormalizedApplicationPackage,
        catalog,
        (id) =>
          storageRelationCarriesCompany(
            documentPostingPayloads.get(PROJECTION_FAMILY_IDS.storageTarget),
            id,
          ),
      )
    )
      throw integrity(
        'PROGRESS_PROJECTION_CONTRACT_MISMATCH',
        'Progress operations disagree with their declarations or storage.',
      );
    if (
      !lineFillCatalogMatches(
        layoutDefinition as VersionedNormalizedApplicationPackage,
        catalog,
      )
    )
      throw integrity(
        'LINE_FILL_DECLARATION_MISMATCH',
        'Line fill disagrees with its declaration.',
      );
    if (
      !openItemPostingCatalogMatches(
        layoutDefinition as VersionedNormalizedApplicationPackage,
        catalog,
        manifest.projections.find(
          (p) => p.familyId === PROJECTION_FAMILY_IDS.operationCatalog,
        )?.requiredRuntimeCapability.minimumVersion,
      )
    )
      throw integrity(
        'DOCUMENT_POSTING_PROJECTION_CONTRACT_MISMATCH',
        'Open item posting disagrees with its declaration.',
      );
    // LINE-ROWS-1: every line transition's compiled header guard is the one
    // the stored definition derives, both ways, so forged catalog bytes can
    // neither widen the header states nor point at another state field.
    const byOperation = ([left]: unknown[], [right]: unknown[]) =>
      String(left) < String(right) ? -1 : 1;
    const derivedGuards = [
      ...lineTransitionGuards(
        parseNormalizedApplicationPackageJson(revision.desiredState),
      ),
    ].sort(byOperation);
    const catalogGuards = (
      Array.isArray(catalog?.operations)
        ? (catalog.operations as unknown[])
        : []
    )
      .flatMap((operation) =>
        isRecord(operation) && Object.hasOwn(operation, 'parentStates')
          ? [[operation.operationId, operation.parentStates]]
          : [],
      )
      .sort(byOperation);
    if (canonicalize(derivedGuards) !== canonicalize(catalogGuards))
      throw integrity(
        'LINE_TRANSITION_PROJECTION_CONTRACT_MISMATCH',
        'line transition header guards disagree with the released declarations',
      );
    // X30-APPROVAL-BLOCK (X5): every compiled move and change approval is the
    // one the stored definition derives, both ways, so catalog bytes can
    // neither drop an approval nor name another decider or header state.
    const approvals = compiledApprovalBindings(
      parseNormalizedApplicationPackageJson(revision.desiredState),
    );
    const derivedApprovals = [
      ...[...approvals.argumentsByOperation]
        .filter(([id]) => !approvals.moves.has(id))
        .map(([id, args]) => [id, 'arguments', args.fieldIds]),
      ...[...approvals.moves].map(([id, value]) => [id, 'move', value]),
      ...[...approvals.changes].map(([id, value]) => [id, 'change', value]),
    ].sort(byOperation);
    const catalogApprovals = (
      Array.isArray(catalog?.operations)
        ? (catalog.operations as unknown[])
        : []
    )
      .flatMap((operation) =>
        !isRecord(operation)
          ? []
          : [
              ...(isRecord(operation.effect) &&
              Object.hasOwn(operation.effect, 'approval')
                ? [[operation.operationId, 'move', operation.effect.approval]]
                : []),
              ...(isRecord(operation.effect) &&
              Object.hasOwn(operation.effect, 'argumentFieldIds')
                ? [
                    [
                      operation.operationId,
                      'arguments',
                      operation.effect.argumentFieldIds,
                    ],
                  ]
                : []),
              ...(Object.hasOwn(operation, 'changeApproval')
                ? [[operation.operationId, 'change', operation.changeApproval]]
                : []),
            ],
      )
      .sort(byOperation);
    if (
      approvals.problem ||
      canonicalize(derivedApprovals) !== canonicalize(catalogApprovals)
    )
      throw integrity(
        'MOVE_APPROVAL_PROJECTION_CONTRACT_MISMATCH',
        'move or change approvals disagree with the released declarations',
      );
    const listed = mergedSteps(
      parseNormalizedApplicationPackageJson(revision.desiredState),
    );
    // COMPANY-RULES-1: the closed list of what a rule may ask for, and where a
    // rule may stand, is asked again of what is stored, whoever compiled it.
    const ruleProblem = companyRuleProblem(listed);
    if (ruleProblem)
      throw integrity('COMPANY_RULE_NOT_ADMITTED', ruleProblem.rule);
    // LINKED-STEP S1: every compiled step is the one the stored definition
    // derives, both ways, so catalog bytes can neither drop nor widen a step.
    const steps = compiledLinkedSteps(listed);
    const catalogSteps = (
      Array.isArray(catalog?.operations)
        ? (catalog.operations as unknown[])
        : []
    )
      .flatMap((operation) =>
        isRecord(operation) &&
        isRecord(operation.effect) &&
        Object.hasOwn(operation.effect, 'linkedSteps')
          ? [[operation.operationId, operation.effect.linkedSteps]]
          : [],
      )
      .sort(byOperation);
    if (
      steps.problem ||
      canonicalize([...steps.moves].sort(byOperation)) !==
        canonicalize(catalogSteps)
    )
      throw integrity(
        'LINKED_STEP_PROJECTION_CONTRACT_MISMATCH',
        'linked steps disagree with the released declarations',
      );
    // X12 fix round 2: every create/update's pinned `derivedFields` and every
    // get's pinned `derivedTotals` (evaluation order and absence defaults
    // included) are exactly what the binder derives from the stored
    // definition, both ways: hash-consistent catalog bytes can neither
    // substitute an operand, default an absent total, nor reorder a chain.
    const derivedMismatch = derivedPinsMismatch(
      parseNormalizedApplicationPackageJson(revision.desiredState),
      catalog,
      documentPostingPayloads.get(PROJECTION_FAMILY_IDS.queryCatalog),
    );
    if (derivedMismatch)
      throw integrity(
        'DERIVED_VALUE_PROJECTION_CONTRACT_MISMATCH',
        `derived values or derived totals disagree with the released declarations (${derivedMismatch})`,
      );
  }
  if (hasReports) {
    const def = parseNormalizedApplicationPackageJson(revision.desiredState);
    if (def.languageVersion !== 'v6')
      throw integrity(
        'REPORT_DECLARATION_MISMATCH',
        'Unexpected report language.',
      );
    const payload = (family: string) =>
      reportInputs.get(family) as Record<string, unknown> | undefined;
    const target = payload(PROJECTION_FAMILY_IDS.storageTarget);
    if (!target)
      throw integrity(
        'REPORT_DECLARATION_MISMATCH',
        'Missing report storage target.',
      );
    const registrations = lowerDeclaredReports(
      def,
      target as unknown as StorageTargetPayloadV1,
    );
    const refs = registrations.map((r) => ({
      reportId: r.revision.reportId,
      revisionId: r.revision.revisionId,
      queryId: r.queryId,
      surfaceId: r.surfaceId,
    }));
    for (const family of [
      PROJECTION_FAMILY_IDS.queryCatalog,
      PROJECTION_FAMILY_IDS.policyReferences,
      PROJECTION_FAMILY_IDS.reporting,
      PROJECTION_FAMILY_IDS.agentDiscovery,
      PROJECTION_FAMILY_IDS.verificationPlan,
    ]) {
      const catalog = payload(family);
      const expected = registrations.length
        ? family === PROJECTION_FAMILY_IDS.queryCatalog
          ? registrations
          : refs
        : null;
      if (
        !catalog ||
        canonicalize(catalog.groupedReports ?? null) !== canonicalize(expected)
      )
        throw integrity(
          'REPORT_DECLARATION_MISMATCH',
          'Report registration disagrees with ' + family,
        );
    }
    const surfaceTerms = (surfaces: unknown) =>
      Array.isArray(surfaces)
        ? surfaces.flatMap((s: unknown): Record<string, unknown>[] =>
            isRecord(s) && s.report
              ? [{ surfaceId: s.surfaceId, report: s.report }]
              : isRecord(s) && s.measure
                ? [{ surfaceId: s.surfaceId, measure: s.measure }]
                : [],
          )
        : [];
    if (
      canonicalize(surfaceTerms(def.surfaces)) !==
      canonicalize(
        surfaceTerms(payload(PROJECTION_FAMILY_IDS.surfaceManifest)?.surfaces),
      )
    )
      throw integrity(
        'REPORT_DECLARATION_MISMATCH',
        'The grouped List disagrees with the declared report.',
      );
  }
  if (needsLayout) {
    const payload = (family: string) => {
      const bytes = layoutInputs.get(family);
      return bytes
        ? decodeCanonicalObject(bytes, 'PROJECTION_CHUNK_NOT_CANONICAL')
        : null;
    };
    if (hasImports) {
      const operations = payload(
        PROJECTION_FAMILY_IDS.operationCatalog,
      )?.operations;
      const surfaces = payload(PROJECTION_FAMILY_IDS.surfaceManifest)?.surfaces;
      if (!Array.isArray(operations) || !Array.isArray(surfaces))
        throw integrity(
          'IMPORT_DECLARATION_MISMATCH',
          'Missing catalogs for the import Task.',
        );
      const expected = releaseRecordImports(
        parseNormalizedApplicationPackageJson(revision.desiredState),
        operations,
      );
      for (const [family, id] of [
        ['operation', PROJECTION_FAMILY_IDS.operationCatalog],
        ['query', PROJECTION_FAMILY_IDS.queryCatalog],
      ] as const) {
        if (
          canonicalize(payload(id)?.recordImportCapabilities ?? null) !==
          canonicalize(recordImportCapabilities(expected.keys(), family))
        )
          throw integrity(
            'IMPORT_DECLARATION_MISMATCH',
            'Registered import capabilities disagree with the declared Task.',
          );
      }
      const writers = new Set([...expected.values()].map((d) => d.operationId));
      for (const o of operations) {
        if (
          writers.has(o.operationId)
            ? canonicalize(o.importProvisional ?? null) !==
              canonicalize(
                scalarCreateProvisional(o.inputContract?.assignedFields),
              )
            : Object.hasOwn(o, 'importProvisional')
        )
          throw integrity(
            'IMPORT_DECLARATION_MISMATCH',
            'Provisional result paths disagree with the released Create.',
          );
      }
      const actual = surfaces
        .filter((s) => isRecord(s) && Object.hasOwn(s, 'recordImport'))
        .map((s) => [s.surfaceId, s.recordImport]);
      if (canonicalize(actual) !== canonicalize([...expected]))
        throw integrity(
          'IMPORT_DECLARATION_MISMATCH',
          'The import Task differs from its released Create contract.',
        );
    }
    const popupProblem = popupBindingsProblem(
      payload(PROJECTION_FAMILY_IDS.surfaceManifest),
      surfaceReference!.requiredRuntimeCapability.minimumVersion,
      payload(PROJECTION_FAMILY_IDS.operationCatalog),
      payload(PROJECTION_FAMILY_IDS.queryCatalog),
    );
    if (popupProblem)
      throw integrity('POPUP_PROJECTION_CONTRACT_MISMATCH', popupProblem);
    const problem =
      mapBindingsProblem(
        payload(PROJECTION_FAMILY_IDS.surfaceManifest),
        surfaceReference!.requiredRuntimeCapability.minimumVersion,
        payload(PROJECTION_FAMILY_IDS.queryCatalog),
        payload(PROJECTION_FAMILY_IDS.connector),
      ) ??
      timelineBindingsProblem(
        payload(PROJECTION_FAMILY_IDS.surfaceManifest),
        surfaceReference!.requiredRuntimeCapability.minimumVersion,
        payload(PROJECTION_FAMILY_IDS.queryCatalog),
      ) ??
      calendarBindingsProblem(
        payload(PROJECTION_FAMILY_IDS.surfaceManifest),
        surfaceReference!.requiredRuntimeCapability.minimumVersion,
        payload(PROJECTION_FAMILY_IDS.queryCatalog),
      ) ??
      boardBindingsProblem(
        payload(PROJECTION_FAMILY_IDS.surfaceManifest),
        surfaceReference!.requiredRuntimeCapability.minimumVersion,
        payload(PROJECTION_FAMILY_IDS.operationCatalog),
        payload(PROJECTION_FAMILY_IDS.queryCatalog),
      ) ??
      layoutBindingsProblem(
        payload(PROJECTION_FAMILY_IDS.surfaceManifest),
        surfaceReference!.requiredRuntimeCapability.minimumVersion,
        payload(PROJECTION_FAMILY_IDS.operationCatalog),
        payload(PROJECTION_FAMILY_IDS.queryCatalog),
      );
    if (problem)
      throw integrity('LAYOUT_PROJECTION_CONTRACT_MISMATCH', problem);
  }
  const closureArtifacts = artifacts.filter(
    (artifact) => artifact.artifactKind !== 'releaseManifest',
  );
  const actualClosure = closureArtifacts
    .map((artifact) => artifact.contentHash)
    .toSorted();
  const declaredClosure = [...manifest.artifactClosure].toSorted();
  const reachableClosure = [...reachable].toSorted();
  if (
    new Set(manifest.artifactClosure).size !==
      manifest.artifactClosure.length ||
    !equalStrings(actualClosure, declaredClosure) ||
    !equalStrings(actualClosure, reachableClosure)
  ) {
    throw integrity(
      'ARTIFACT_CLOSURE_MISMATCH',
      'release artifact closure is missing, extra, duplicated, or unreachable',
    );
  }

  return {
    artifacts,
    chunks,
    closureArtifacts,
    manifest,
    projections,
  };
}

function verifyFormulaProjectionReference(
  manifest: ReleaseManifestEnvelope,
  revision: AppPackageRevision,
  normalized: unknown,
) {
  const definition =
    isRecord(normalized) &&
    (Object.hasOwn(normalized, 'formulaRules') ||
      Object.hasOwn(normalized, 'calculatedDisplayFields'))
      ? parseNormalizedApplicationPackageJson(revision.desiredState)
      : null;
  const declaring = definition?.languageVersion === 'v6' ? definition : null;
  const rules = declaring?.formulaRules ?? [];
  const displays = declaring?.calculatedDisplayFields ?? [];
  const references = manifest.projections.filter(
    ({ familyId }) => familyId === PROJECTION_FAMILY_IDS.formulaRule,
  );
  const floorOf = (id: string) =>
    manifest.projections.find(({ familyId }) => familyId === id)
      ?.requiredRuntimeCapability.minimumVersion ?? 0;
  const imports = declaresRecordImport(normalized);
  const operationFloor = floorOf(PROJECTION_FAMILY_IDS.operationCatalog);
  const queryFloor = floorOf(PROJECTION_FAMILY_IDS.queryCatalog);
  const reference = references[0];
  // ADR-0094: the line-totals readers are the highest floors present.
  const lineTotals =
    isRecord(normalized) &&
    [
      'resolvedValues',
      'derivedDecimals',
      'rollups',
      'derivedTotals',
      'createOnlyFields',
      'formulaRules',
    ].some((key) => Object.hasOwn(normalized, key))
      ? lineTotalsFloors(
          parseNormalizedApplicationPackageJson(revision.desiredState),
        )
      : {
          resolved: false,
          operation: false,
          query: false,
          chained: false,
          derivedTotals: false,
          shownFunctions: false,
          dateMaths: false,
          filteredAggregates: false,
          nestedAggregates: false,
          timeAggregates: false,
          madeAggregates: false,
          bookedTimes: false,
          lineTimeAggregates: false,
          aggregateGates: false,
        };
  const catalogQueryFloor = Math.max(
    hasOpenItemAccounts(normalized) ? OPEN_ITEM_DETAIL_QUERY_READER : 0,
    declaresProgressReader(normalized) ? PROGRESS_QUERY_READER : 0,
    imports ? RECORD_IMPORT_QUERY_READER : 0,
    hasRecordInquiries(normalized) ? RECORD_INQUIRY_QUERY_READER : 0,
    hasLedgerCostObjects(normalized) ? COST_OBJECT_QUERY_READER : 0,
    hasLedgerDimensions(normalized) ? LEDGER_DIMENSION_QUERY_READER : 0,
    hasPostingRules(normalized) ? POSTING_RULE_QUERY_READER : 0,
    declaresRoleReads(normalized) ? ROLE_READS_QUERY_READER : 0,
    lineTotals.filteredAggregates ? FILTERED_AGGREGATE_QUERY_READER : 0,
    lineTotals.nestedAggregates ? NESTED_AGGREGATE_QUERY_READER : 0,
    lineTotals.timeAggregates ? TIME_TOTAL_QUERY_READER : 0,
    lineTotals.madeAggregates ? MADE_TOTAL_QUERY_READER : 0,
    lineTotals.bookedTimes ? BOOKED_TIME_QUERY_READER : 0,
    lineTotals.lineTimeAggregates ? LINE_TIME_TOTAL_QUERY_READER : 0,
    lineTotals.derivedTotals ? DERIVED_TOTAL_QUERY_READER : 0,
    lineTotals.shownFunctions ? FORMULA_FUNCTION_QUERY_READER : 0,
    hasBookingWindow(normalized) ? BOOKING_WINDOW_QUERY_READER : 0,
    hasBookingAvailability(normalized)
      ? bookingAvailabilityReaderFloor(normalized)
      : 0,
  );
  // OPEN-ITEM-1: the open-item reader is the operation floor below the
  // document-posting reader.
  const openItems =
    isRecord(normalized) &&
    ['openItems', 'openItemApplications'].some((key) =>
      Object.hasOwn(normalized, key),
    ) &&
    declaresOpenItems(
      parseNormalizedApplicationPackageJson(revision.desiredState),
    );
  const concurrentFloor = hasBookingExactSet(normalized)
    ? BOOKING_EXACT_SET_OPERATION_READER
    : declaresStagedChangeWriter(normalized)
      ? STAGED_CHANGE_WRITER_OPERATION_READER
      : declaresTransitionArguments(normalized)
        ? DECLARED_MOVE_ARGUMENT_OPERATION_READER
        : declaresMoveArguments(normalized)
          ? MOVE_ARGUMENT_OPERATION_READER
          : declaresCapabilityMoves(normalized)
            ? CAPABILITY_MOVE_OPERATION_READER
            : declaresMoveApprovals(normalized)
              ? MOVE_APPROVAL_OPERATION_READER
              : declaresDatedResolution(normalized)
                ? DATED_RESOLUTION_OPERATION_READER
                : declaresStatedTotal(normalized)
                  ? STATED_TOTAL_OPERATION_READER
                  : declaresProgress(normalized)
                    ? PROGRESS_OPERATION_READER
                    : lineTotals.resolved
                      ? RESOLVED_VALUE_OPERATION_READER
                      : isRecord(normalized) && normalized.quantityEntries
                        ? QUANTITY_ENTRY_OPERATION_READER
                        : declaresCustody(normalized)
                          ? CUSTODY_OPERATION_READER
                          : imports
                            ? RECORD_IMPORT_OPERATION_READER
                            : hasBookingEligibility(normalized) ||
                                hasBookingResourceBlocks(normalized)
                              ? bookingReaderFloor(normalized)
                              : hasLineFills(normalized)
                                ? LINE_FILL_OPERATION_READER
                                : lineTotals.aggregateGates
                                  ? FILTERED_AGGREGATE_OPERATION_READER
                                  : lineTotals.dateMaths
                                    ? DATE_MATHS_OPERATION_READER
                                    : hasBookingClasses(normalized)
                                      ? BOOKING_CLASS_OPERATION_READER
                                      : hasTransitionGuards(normalized)
                                        ? TRANSITION_GUARD_OPERATION_READER
                                        : lineTotals.chained
                                          ? DERIVED_CHAIN_OPERATION_READER
                                          : 0;
  const postingMatch = postingReaderMatches(
    normalized,
    concurrentFloor,
    operationFloor,
  );
  if (
    references.length !== Number(Boolean(declaring)) ||
    (postingMatch !== undefined
      ? !postingMatch
      : hasDocumentTaxes(normalized)
        ? operationFloor !== DOCUMENT_TAX_OPERATION_READER
        : lineTransitionGuards(
              parseNormalizedApplicationPackageJson(revision.desiredState),
            ).size > 0
          ? operationFloor !== LINE_TRANSITION_OPERATION_READER
          : hasDocumentPosting(normalized)
            ? operationFloor !== DOCUMENT_POSTING_OPERATION_READER
            : openItems
              ? operationFloor !== OPEN_ITEM_OPERATION_READER
              : lineTotals.operation
                ? operationFloor !== LINE_TOTALS_OPERATION_READER
                : hasRecordTemplateBinding(normalized)
                  ? operationFloor !== RECORD_TEMPLATE_OPERATION_READER
                  : hasBookingOperations(normalized)
                    ? operationFloor !== bookingReaderFloor(normalized)
                    : rules.length
                      ? operationFloor !==
                        requiredFormulaValidationOperationReader(rules)
                      : operationFloor >=
                        LITERAL_VALIDATION_OPERATION_READER) ||
    // The query floor is the highest catalog feature present.
    (catalogQueryFloor
      ? queryFloor !== catalogQueryFloor
      : lineTotals.query
        ? queryFloor !== ROLLUP_QUERY_READER
        : declaresOptionalReadModelDependency(
              isRecord(normalized) ? normalized.queries : undefined,
            )
          ? queryFloor !== OPTIONAL_DEPENDENCY_QUERY_READER
          : hasBookingUsage(normalized)
            ? queryFloor !== BOOKING_USAGE_QUERY_READER
            : displays.length
              ? queryFloor !== CALCULATED_DISPLAY_QUERY_READER
              : queryFloor >= CALCULATED_DISPLAY_QUERY_READER) ||
    (declaring &&
      (reference?.instanceId !==
        `${declaring.package.namespace}:projection.formula-rule` ||
        reference.payloadSchemaVersion !==
          'northstar.formula-rule-payload/v1' ||
        reference.requiredRuntimeCapability.capabilityId !==
          'northstar.runtime:capability.formula-rule' ||
        reference.requiredRuntimeCapability.minimumVersion !== 1))
  ) {
    throw integrity(
      'FORMULA_PROJECTION_CONTRACT_MISMATCH',
      'the formula/rule declaration and mandatory reader floors disagree',
    );
  }
  if (!declaring) return { rules: [], displays: [] };
  return {
    rules: rules.map((rule) => {
      const binding = bindLiteralValidation(rule, declaring);
      if (binding.status === 'refused')
        throw integrity(
          'FORMULA_PROJECTION_CONTRACT_MISMATCH',
          binding.message,
        );
      return binding.binding;
    }),
    displays: displays.map((display) => {
      const binding = bindCalculatedDisplayField(display, declaring);
      if (binding.status === 'refused')
        throw integrity(
          'FORMULA_PROJECTION_CONTRACT_MISMATCH',
          binding.message,
        );
      return projectCalculatedDisplay(binding.binding);
    }),
  };
}

function verifyReleaseManifestEnvelope(
  manifest: ReleaseManifestEnvelope,
  revision: AppPackageRevision,
): void {
  if (
    manifest.kind !== 'releaseManifest' ||
    manifest.completeSnapshot !== true ||
    manifest.runtimeOverlayEvaluation !== 'forbidden' ||
    manifest.policyDecisionDependency !== 'liveCurrentDenyCapable' ||
    manifest.manifestVersion !== RELEASE_MANIFEST_VERSION ||
    manifest.policyModelVersion !== POLICY_MODEL_VERSION ||
    manifest.compilerVersion !== COMPILER_VERSION ||
    // Any READABLE profile version, not today's adopted one: a persisted
    // release recorded under an earlier profile stays verifiable (ADR-0047 §2).
    !SUPPORTED_COMPILER_SEMANTIC_PROFILE_VERSIONS.includes(
      manifest.compilerSemanticProfileVersion,
    ) ||
    manifest.outputProtocolVersion !== OUTPUT_PROTOCOL_VERSION ||
    manifest.hashAlgorithm !== HASH_ALGORITHM ||
    manifest.languageVersion !== revision.languageVersion ||
    manifest.normalizationProfileVersion !==
      revision.normalizationProfileVersion ||
    manifest.canonicalizationProfileVersion !==
      revision.canonicalizationProfileVersion ||
    manifest.normalizedDefinitionDigest !== revision.contentHash ||
    !hasValidCapabilityFacts(manifest.capabilityFacts) ||
    typeof manifest.semanticProfileDigest !== 'string' ||
    !sha256Pattern.test(manifest.semanticProfileDigest) ||
    !Array.isArray(manifest.projections) ||
    !Array.isArray(manifest.artifactClosure)
  ) {
    throw integrity(
      'RELEASE_MANIFEST_ENVELOPE_MISMATCH',
      'release manifest does not bind the immutable revision and Freeze B profiles',
    );
  }
}

/**
 * A SHAPE check on the declared facts, deliberately not a version check.
 *
 * posting-kernel-admission (5g3-prog R1) measured why the floor stays here:
 * `createComposedApplicationRuntime` STAGES every lineage entry through
 * `verifyCompiledRelease` on every boot, and eleven of the shipped lineage's
 * entries declare the posting capability at the version the provider
 * implemented when they were compiled. History must stay storable, and this
 * generic repository knows capability IDs only, never which provider version
 * is registered (see `capability-operation-executor-factory.ts`). The exact
 * comparison -- a release's declared fact against the version the provider
 * implements -- is made by the provider, in
 * `assertRegisteredCapabilityVersionIsDeclared`
 * (`inventory-posting-service.ts`), on entry to `#post` and ahead of the
 * stored-receipt lookup so that no path returns without it. It binds the
 * REGISTERED release's persisted manifest; `assertActiveRelease` separately
 * binds the active pointer and the exact storage artifact on every path that
 * can commit a module effect. Corrected on review: this comment previously
 * attributed the version check to `assertActiveRelease` and called it
 * active-release validation on every posting, which was true of neither.
 */
function hasValidCapabilityFacts(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.every(
      (fact) =>
        isRecord(fact) &&
        typeof fact.capabilityId === 'string' &&
        fact.capabilityId.length > 0 &&
        Number.isSafeInteger(fact.capabilityVersion) &&
        Number(fact.capabilityVersion) >= 1 &&
        Array.isArray(fact.declaredEffects) &&
        fact.declaredEffects.every(
          (effect) => typeof effect === 'string' && effect.length > 0,
        ) &&
        Array.isArray(fact.requiredProjectionFamilies) &&
        fact.requiredProjectionFamilies.every(
          (familyId) => typeof familyId === 'string' && familyId.length > 0,
        ) &&
        fact.supportStatus === 'supported',
    )
  );
}

function verifyAttestation(
  compiled: CompileSuccess,
  manifest: ReleaseManifestEnvelope,
): void {
  const { attestationDigest, ...attestationBody } = compiled.attestation;
  if (
    compiled.attestation.kind !== 'compilerAttestation' ||
    compiled.attestation.attestationVersion !== COMPILER_ATTESTATION_VERSION ||
    compiled.attestation.compileMode !== 'coldFull' ||
    compiled.attestation.incrementalEquivalenceInvariant !==
      INCREMENTAL_EQUIVALENCE_INVARIANT ||
    compiled.attestation.compilerVersion !== COMPILER_VERSION ||
    compiled.attestation.compilerVersion !== manifest.compilerVersion ||
    !SUPPORTED_COMPILER_SEMANTIC_PROFILE_VERSIONS.includes(
      compiled.attestation.compilerSemanticProfileVersion,
    ) ||
    // The attestation and the manifest must still agree with EACH OTHER; only
    // the comparison against a single current constant is relaxed.
    compiled.attestation.compilerSemanticProfileVersion !==
      manifest.compilerSemanticProfileVersion ||
    compiled.attestation.inputDefinitionDigest !==
      manifest.normalizedDefinitionDigest ||
    compiled.attestation.releaseRoot !== compiled.releaseRoot ||
    compiled.attestation.cacheInputDigest !== manifest.cacheInputDigest ||
    compiled.attestation.dependencyClosureDigest !==
      manifest.dependencyClosureDigest ||
    compiled.attestation.limitsDigest !== manifest.limitsDigest ||
    hashBytes(
      HASH_DOMAINS.compilerAttestation,
      new TextEncoder().encode(canonicalize(attestationBody)),
    ) !== attestationDigest
  ) {
    throw integrity(
      'COMPILER_ATTESTATION_MISMATCH',
      'compiler attestation does not bind the registered release and revision',
    );
  }
}

function verifyProjectionReference(
  reference: ProjectionReference,
  manifest: ProjectionManifestEnvelope,
  projectionPayloadBytes: readonly Uint8Array[],
): void {
  const sharedKeys = [
    'chunkingSchemeVersion',
    'compatibility',
    'familyId',
    'instanceId',
    'logicalScope',
    'manifestVersion',
    'outputProtocolVersion',
    'payloadSchemaVersion',
    'requiredRuntimeCapability',
  ] as const;
  const payloadBytes =
    projectionPayloadBytes.length === 1 ? projectionPayloadBytes[0] : undefined;
  const semanticDigest = payloadBytes
    ? hashBytes(
        `${HASH_DOMAINS.projectionSemantic}/${reference.familyId}`,
        payloadBytes,
      )
    : null;
  if (
    manifest.kind !== 'projectionManifest' ||
    reference.chunkingSchemeVersion !== CHUNKING_SCHEME_VERSION ||
    manifest.chunkingSchemeVersion !== CHUNKING_SCHEME_VERSION ||
    reference.manifestVersion !== PROJECTION_MANIFEST_VERSION ||
    manifest.manifestVersion !== PROJECTION_MANIFEST_VERSION ||
    reference.outputProtocolVersion !== OUTPUT_PROTOCOL_VERSION ||
    manifest.outputProtocolVersion !== OUTPUT_PROTOCOL_VERSION ||
    !hasSupportedProjectionCompatibility(reference.compatibility) ||
    !hasSupportedProjectionCompatibility(manifest.compatibility) ||
    !Array.isArray(manifest.chunks) ||
    manifest.chunks.length !== 1 ||
    reference.semanticDigest !== semanticDigest ||
    manifest.semanticDigest !== semanticDigest ||
    sharedKeys.some(
      (key) => canonicalize(reference[key]) !== canonicalize(manifest[key]),
    )
  ) {
    throw integrity(
      'PROJECTION_MANIFEST_LINK_MISMATCH',
      'projection reference metadata differs from its manifest',
    );
  }
}

function hasSupportedProjectionCompatibility(
  compatibility: ProjectionReference['compatibility'],
): boolean {
  return (
    compatibility.additiveInstances === 'allowed' &&
    compatibility.minimumReaderProtocolVersion === OUTPUT_PROTOCOL_VERSION &&
    compatibility.retirement === 'requiresNewProtocolOrExplicitOptionality' &&
    compatibility.unknownRequiredFamily === 'reject' &&
    compatibility.versionChange === 'newFamilyOrPayloadVersion'
  );
}

function uniqueArtifacts(
  artifacts: readonly ContentAddressedArtifact[],
): readonly ContentAddressedArtifact[] {
  if (!Array.isArray(artifacts) || artifacts.length === 0) {
    throw integrity(
      'ARTIFACT_SET_EMPTY',
      'compiled artifact set must not be empty',
    );
  }
  const hashes = new Set<string>();
  for (const artifact of artifacts) {
    if (hashes.has(artifact.contentHash)) {
      throw integrity(
        'ARTIFACT_HASH_DUPLICATE',
        'compiled artifact set contains a duplicate content hash',
      );
    }
    hashes.add(artifact.contentHash);
  }
  return artifacts;
}

function assertArtifactListsEqual(
  bundleArtifacts: readonly ContentAddressedArtifact[],
  stagedArtifacts: readonly ContentAddressedArtifact[],
): void {
  if (!Array.isArray(stagedArtifacts)) {
    throw integrity(
      'STAGED_ARTIFACT_SET_MISMATCH',
      'compiler staged artifact set is missing',
    );
  }
  const summarize = (artifacts: readonly ContentAddressedArtifact[]) =>
    artifacts.map((artifact) => ({
      artifactKind: artifact.artifactKind,
      bytes: [...artifact.canonicalBytes],
      contentHash: artifact.contentHash,
      domainTag: artifact.domainTag,
      mediaType: artifact.mediaType,
    }));
  if (
    canonicalize(summarize(bundleArtifacts)) !==
    canonicalize(summarize(stagedArtifacts))
  ) {
    throw integrity(
      'STAGED_ARTIFACT_SET_MISMATCH',
      'compiler bundle and staged artifact sets differ',
    );
  }
}

function verifyArtifactHash(artifact: ContentAddressedArtifact): void {
  if (
    artifact.kind !== 'contentAddressedArtifact' ||
    !sha256Pattern.test(artifact.contentHash) ||
    artifact.mediaType !== artifactMediaType ||
    artifact.canonicalBytes.byteLength === 0 ||
    hashBytes(artifact.domainTag, artifact.canonicalBytes) !==
      artifact.contentHash
  ) {
    throw integrity(
      'ARTIFACT_CONTENT_HASH_MISMATCH',
      'artifact bytes and domain-separated content hash do not match',
    );
  }
}

function decodeCanonicalObject(
  bytes: Uint8Array,
  code: string,
): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!isRecord(parsed)) throw new Error('not an object');
    const canonicalBytes = new TextEncoder().encode(canonicalize(parsed));
    if (!equalBytes(bytes, canonicalBytes)) throw new Error('not canonical');
    assertNoShareableIdentity(parsed);
    return parsed;
  } catch (error) {
    if (error instanceof ReleasePersistenceIntegrityError) throw error;
    throw integrity(code, 'artifact bytes are not canonical policy-free JSON');
  }
}

function assertNoShareableIdentity(value: unknown): void {
  if (Array.isArray(value)) {
    for (const entry of value) assertNoShareableIdentity(entry);
    return;
  }
  if (!isRecord(value)) return;
  for (const [key, entry] of Object.entries(value)) {
    if (forbiddenShareableIdentityKeys.has(key)) {
      throw integrity(
        'SHAREABLE_ARTIFACT_CONTAINS_IDENTITY',
        `shareable artifact contains forbidden identity key ${key}`,
      );
    }
    assertNoShareableIdentity(entry);
  }
}

async function stageArtifacts(
  client: PoolClient,
  artifacts: readonly ContentAddressedArtifact[],
): Promise<void> {
  for (const artifact of artifacts) {
    await client.query(
      'SELECT platform.stage_release_artifact($1, $2, $3, $4, $5)',
      [
        artifact.contentHash,
        artifact.artifactKind,
        artifact.domainTag,
        artifact.mediaType,
        Buffer.from(artifact.canonicalBytes),
      ],
    );
  }
}

async function ensureStagedCandidate(
  client: PoolClient,
  command: RegisterTenantReleaseCommand<CompileSuccess>,
  verified: VerifiedRelease,
): Promise<void> {
  const existing = await client.query<ReleaseRow>(
    `SELECT *
       FROM platform.tenant_releases
      WHERE tenant_id = $1
        AND environment_id = $2
        AND release_id = $3`,
    [command.tenantId, command.environmentId, command.releaseId],
  );
  const row = existing.rows[0];
  if (row) {
    if (
      row.app_package_revision_id !== command.appPackageRevisionId ||
      row.content_hash !== command.compiledRelease.releaseRoot ||
      row.compiler_attestation_digest !==
        command.compiledRelease.attestation.attestationDigest ||
      row.verification_evidence_id !== command.verificationEvidenceId ||
      row.created_by !== command.createdBy
    ) {
      throw integrity(
        'STAGED_CANDIDATE_IDENTITY_MISMATCH',
        'staged candidate identity differs from the exact registration command',
      );
    }
    return;
  }
  await stageArtifacts(client, verified.artifacts);
  await insertReleaseRoot(client, command, verified);
  await insertArtifactLinks(client, command, verified.closureArtifacts);
  await insertProjectionLinks(client, command, verified.projections);
  await insertChunkLinks(client, command, verified.chunks);
}

async function insertReleaseRoot(
  client: PoolClient,
  command: RegisterTenantReleaseCommand<CompileSuccess>,
  verified: VerifiedRelease,
): Promise<void> {
  await client.query(
    `INSERT INTO platform.tenant_releases (
       tenant_id,
       environment_id,
       release_id,
       app_package_revision_id,
       compiler_version,
       compiler_semantic_profile_version,
       output_protocol_version,
       content_hash,
       compiler_attestation_digest,
       verification_evidence_id,
       created_by
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      command.tenantId,
      command.environmentId,
      command.releaseId,
      command.appPackageRevisionId,
      verified.manifest.compilerVersion,
      verified.manifest.compilerSemanticProfileVersion,
      verified.manifest.outputProtocolVersion,
      command.compiledRelease.releaseRoot,
      command.compiledRelease.attestation.attestationDigest,
      command.verificationEvidenceId,
      command.createdBy,
    ],
  );
}

async function insertArtifactLinks(
  client: PoolClient,
  command: RegisterTenantReleaseCommand<CompileSuccess>,
  artifacts: readonly ContentAddressedArtifact[],
): Promise<void> {
  for (const artifact of artifacts) {
    await client.query(
      `INSERT INTO platform.tenant_release_artifact_links (
         tenant_id,
         environment_id,
         release_id,
         content_hash,
         artifact_kind
       ) VALUES ($1, $2, $3, $4, $5)`,
      [
        command.tenantId,
        command.environmentId,
        command.releaseId,
        artifact.contentHash,
        artifact.artifactKind,
      ],
    );
  }
}

async function insertProjectionLinks(
  client: PoolClient,
  command: RegisterTenantReleaseCommand<CompileSuccess>,
  projections: readonly ProjectionLink[],
): Promise<void> {
  for (const projection of projections) {
    await client.query(
      `INSERT INTO platform.tenant_release_projection_links (
         tenant_id,
         environment_id,
         release_id,
         projection_instance_id,
         projection_family_id,
         projection_manifest_hash
       ) VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        command.tenantId,
        command.environmentId,
        command.releaseId,
        projection.instanceId,
        projection.familyId,
        projection.manifestHash,
      ],
    );
  }
}

async function insertChunkLinks(
  client: PoolClient,
  command: RegisterTenantReleaseCommand<CompileSuccess>,
  chunks: readonly ChunkLink[],
): Promise<void> {
  for (const chunk of chunks) {
    await client.query(
      `INSERT INTO platform.tenant_release_chunk_links (
         tenant_id,
         environment_id,
         release_id,
         projection_instance_id,
         chunk_id,
         chunk_hash
       ) VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        command.tenantId,
        command.environmentId,
        command.releaseId,
        chunk.projectionInstanceId,
        chunk.chunkId,
        chunk.chunkHash,
      ],
    );
  }
}

function revisionFromRow(row: RevisionRow): AppPackageRevision {
  return Object.freeze({
    canonicalizationProfileVersion: row.canonicalization_profile_version,
    contentHash: row.content_hash,
    createdAt: timestampText(row.created_at),
    createdBy: row.created_by,
    desiredState: new Uint8Array(row.desired_state),
    hashAlgorithm: row.hash_algorithm,
    languageVersion: row.language_version,
    normalizationProfileVersion: row.normalization_profile_version,
    parentRevisionId: row.parent_revision_id,
    provenance: row.provenance,
    revisionId: row.revision_id,
    schemaVersion: row.schema_version,
    tenantId: row.tenant_id,
  });
}

function releaseFromRow(row: ReleaseRow): TenantRelease {
  return Object.freeze({
    appPackageRevisionId: row.app_package_revision_id,
    compilerAttestationDigest: row.compiler_attestation_digest,
    compilerSemanticProfileVersion: row.compiler_semantic_profile_version,
    compilerVersion: row.compiler_version,
    contentHash: row.content_hash,
    createdAt: timestampText(row.created_at),
    createdBy: row.created_by,
    environmentId: row.environment_id,
    outputProtocolVersion: row.output_protocol_version,
    releaseId: row.release_id,
    tenantId: row.tenant_id,
    verificationEvidenceId: row.verification_evidence_id,
  });
}

function artifactFromRow(row: ArtifactRow): PersistedReleaseArtifact {
  return Object.freeze({
    artifactKind: row.artifact_kind,
    canonicalBytes: new Uint8Array(row.canonical_bytes),
    contentHash: row.content_hash,
    domainTag: row.domain_tag,
    mediaType: row.media_type,
  });
}

function hashBytes(domainTag: string, bytes: Uint8Array): string {
  return createHash(HASH_ALGORITHM)
    .update(domainTag, 'utf8')
    .update(Uint8Array.of(0))
    .update(bytes)
    .digest('hex');
}

function assertUuid(value: string, name: string): void {
  if (!uuidPattern.test(value)) {
    throw new ReleasePersistenceIdentityError(`${name} must be a minted UUID`);
  }
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  return (
    left.byteLength === right.byteLength &&
    left.every((value, index) => value === right[index])
  );
}

function equalStrings(
  left: readonly string[],
  right: readonly string[],
): boolean {
  return (
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requiredRow<T>(value: T | undefined, label: string): T {
  if (!value)
    throw integrity('DATABASE_ROW_MISSING', `${label} was not returned`);
  return value;
}

function timestampText(value: Date | string): string {
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}

function integrity(
  code: string,
  message: string,
): ReleasePersistenceIntegrityError {
  return new ReleasePersistenceIntegrityError(code, message);
}

/** Which floors a revision's ADR-0094 declarations raise. */
function lineTotalsFloors(
  definition: ReturnType<typeof parseNormalizedApplicationPackageJson>,
): {
  readonly resolved: boolean;
  readonly operation: boolean;
  readonly query: boolean;
  readonly chained: boolean;
  readonly derivedTotals: boolean;
  readonly shownFunctions: boolean;
  readonly dateMaths: boolean;
  readonly filteredAggregates: boolean;
  readonly nestedAggregates: boolean;
  readonly timeAggregates: boolean;
  readonly madeAggregates: boolean;
  readonly bookedTimes: boolean;
  readonly lineTimeAggregates: boolean;
  readonly aggregateGates: boolean;
} {
  const floors = lineTotalsReaderFloors(definition);
  if (!floors)
    throw integrity(
      'FORMULA_PROJECTION_CONTRACT_MISMATCH',
      'release declares line totals that do not bind',
    );
  return floors;
}

/**
 * X12 fix round 2: the first operation or query whose pinned derived values
 * or derived totals differ from the binder's output for its entity, by ID;
 * `null` when every pin matches (absent on both sides included).
 */
export function derivedPinsMismatch(
  definition: VersionedNormalizedApplicationPackage,
  operationCatalog: Record<string, unknown> | undefined,
  queryCatalog: Record<string, unknown> | undefined,
): string | null {
  const bound = bindLineTotals(definition);
  const binding = bound.status === 'bound' ? bound.binding : null;
  const pinned = (catalog: Record<string, unknown> | undefined, key: string) =>
    new Map(
      (Array.isArray(catalog?.[key]) ? (catalog[key] as unknown[]) : [])
        .filter(isRecord)
        .map((entry) => [String(entry.operationId ?? entry.queryId), entry]),
    );
  const operations = pinned(operationCatalog, 'operations');
  const queries = pinned(queryCatalog, 'queries');
  const differs = (expected: unknown, actual: unknown) =>
    canonicalize(
      (expected as unknown[] | undefined)?.length ? expected : null,
    ) !== canonicalize(actual === undefined ? null : actual);
  const moveArguments =
    compiledApprovalBindings(definition).argumentsByOperation;
  const declaredOperations = new Set<string>();
  for (const operation of definition.operations) {
    declaredOperations.add(operation.operationId);
    const effect = operation.effect as {
      readonly kind: string;
      readonly entity?: { readonly targetId: string };
    };
    const writes =
      effect.entity !== undefined &&
      (effect.kind === 'createRecordEffect' ||
        effect.kind === 'updateRecordEffect');
    const args = moveArguments.get(operation.operationId);
    const writeEntity = writes ? effect.entity!.targetId : args?.entityId;
    const expected = writeEntity
      ? binding?.derived.get(writeEntity)
      : undefined;
    const contract = operations.get(operation.operationId)?.inputContract;
    const actual = isRecord(contract) ? contract.derivedFields : undefined;
    if (
      differs(
        writes ? binding?.resolved.get(effect.entity!.targetId) : undefined,
        isRecord(contract) ? contract.resolvedValues : undefined,
      )
    )
      return operation.operationId;
    if (differs(expected, actual)) return operation.operationId;
    // G16-LINKED-READS-S2: the lines a header write re-derives are exactly
    // the binder's, so catalog bytes cannot drop a dependent and leave the
    // lines stale.
    const dependentEntity =
      effect.kind === 'updateRecordEffect' && effect.entity
        ? effect.entity.targetId
        : args?.entityId;
    if (
      differs(
        dependentEntity
          ? binding?.headerDependents?.get(dependentEntity)
          : undefined,
        isRecord(contract) ? contract.headerDependents : undefined,
      )
    )
      return operation.operationId;
  }
  for (const [operationId, operation] of operations)
    if (
      !declaredOperations.has(operationId) &&
      isRecord(operation.inputContract) &&
      (Object.hasOwn(operation.inputContract, 'derivedFields') ||
        Object.hasOwn(operation.inputContract, 'headerDependents') ||
        Object.hasOwn(operation.inputContract, 'resolvedValues'))
    )
      return operationId;
  const declaredQueries = new Set<string>();
  for (const query of definition.queries) {
    declaredQueries.add(query.queryId);
    const entityId = query.sourceEntity.targetId;
    const expected =
      readsRollups(query) && binding
        ? binding.derivedTotals.get(entityId)
        : undefined;
    if (differs(expected, queries.get(query.queryId)?.derivedTotals))
      return query.queryId;
  }
  for (const [queryId, query] of queries)
    if (!declaredQueries.has(queryId) && Object.hasOwn(query, 'derivedTotals'))
      return queryId;
  return null;
}
