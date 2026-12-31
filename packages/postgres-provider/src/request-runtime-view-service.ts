import {
  PART_ROWS,
  withPartStates,
  withPartThings,
  type PartRowsRead,
} from './part-read-states.js';
import { unplacedIn } from '../../canonical-model/src/placed-things.js';
import { asWhole } from '../../compiler/src/unplaced.js';
import { declaresRoleReads } from '../../canonical-model/src/role-reads.js';
import { ROLE_READS_QUERY_READER } from '../../canonical-model/src/role-reads-schema.js';
import { FORMULA_FUNCTION_QUERY_READER } from '../../canonical-model/src/formula-functions.js';
import { formerValuesOf, readDesigns } from './former-starting-values.js';
import { neverAnswered } from '../../canonical-model/src/booking-kind.js';
import { enginesInUse } from '../../canonical-model/src/engines-in-use.js';
import {
  hasOpenItemAccounts,
  openItemCatalogMatches,
  OPEN_ITEM_DETAIL_QUERY_READER,
} from '../../canonical-model/src/open-item-detail.js';
import { timelineBindingsProblem } from './timeline-admission.js';
import { contactTask } from '../../canonical-model/src/document-template-schema.js';
import { documentPostingReleaseProblem } from '../../compiler/src/document-posting-admission.js';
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
import { declaresOrderActions } from '../../canonical-model/src/order-action.js';
import { postingReaderMatches } from '../../canonical-model/src/document-posting-engines.js';
import { calendarBindingsProblem } from './calendar-admission.js';
import { engineTransitionMoves } from '../../canonical-model/src/engine-transition-moves.js';
import {
  declaresStatedTotal,
  STATED_TOTAL_OPERATION_READER,
} from '../../canonical-model/src/stated-total.js';
import {
  declaresRecordImport,
  RECORD_IMPORT_OPERATION_READER,
  RECORD_IMPORT_QUERY_READER,
} from '../../canonical-model/src/record-import.js';
import {
  CUSTODY_OPERATION_READER,
  declaresCustody,
  custodyCatalogMatches,
} from '../../canonical-model/src/custody.js';
import {
  quantityCatalogProblem,
  QUANTITY_ENTRY_OPERATION_READER,
} from '../../canonical-model/src/quantity-entry.js';
import {
  hasLineFills,
  LINE_FILL_OPERATION_READER,
  lineFillCatalogMatches,
} from '../../canonical-model/src/line-fill.js';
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
  hasRecordInquiries,
  RECORD_INQUIRY_QUERY_READER,
} from '../../canonical-model/src/read-model-dependencies.js';
import {
  DOCUMENT_POSTING_OPERATION_READER,
  hasDocumentPosting,
} from '../../canonical-model/src/document-posting.js';
import {
  hasTransitionGuards,
  isTransitionGuard,
  TRANSITION_GUARD_OPERATION_READER,
} from '../../canonical-model/src/formula-validation-bindings.js';
import {
  DOCUMENT_TAX_OPERATION_READER,
  hasDocumentTaxes,
} from '../../canonical-model/src/document-tax.js';
import {
  lineTotalsReaderFloors,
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
import type { VersionedNormalizedApplicationPackage } from '../../canonical-model/src/schemas.js';
import type { FormulaValidationRule } from '../../canonical-model/src/formula-validation-schema.js';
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
  hasRecordTemplateBinding,
  RECORD_TEMPLATE_OPERATION_READER,
} from '@north-star/canonical-model';
import { recordTemplateDeclarationProblem } from './record-template-admission.js';
import {
  allowedTextsContractProblem,
  logicalFieldBindingsProblem,
} from './logical-field-admission.js';
import { mapBindingsProblem } from './map-admission.js';
import { popupBindingsProblem } from './popup-admission.js';
import { boardBindingsProblem } from './board-admission.js';
import {
  dateTimeBindingsProblem,
  declaredDateTimeFields,
} from './date-time-admission.js';
import {
  CONTENT_HASH_DOMAIN,
  ADDRESS_FIELD_READER,
  ADDRESS_MAP_READER,
  MAP_VIEW_READER,
  AddressProjectionSchema,
  CONNECTOR_FAMILY,
  CONNECTOR_PAYLOAD,
  BOOKING_OPERATION_READER,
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
} from '@north-star/canonical-model';
import { layoutBindingsProblem } from './layout-admission.js';
import { servingPointersSql } from './verified-release-generation.js';
import { createHash } from 'node:crypto';

import { canonicalize } from '@north-star/canonical-model';
import {
  CUSTOMER_LINK_DAYS_SURFACE_READER,
  CUSTOMER_LINK_READ_SURFACE_READER,
  CUSTOMER_LINK_SURFACE_READER,
  staysOpenForDays,
  staysReadableForDays,
  CUSTOMER_UPLOAD_SURFACE_READER,
  customerUploads,
  DOCUMENT_FILES_SURFACE_FLOOR,
  DOCUMENT_TEMPLATES_SURFACE_FLOOR,
  DOCUMENTS_PAYLOAD_VERSION,
  DOCUMENTS_PROJECTION_FAMILY,
  RETIRED_SIGNATURE_SURFACE_READER,
  SIGNATURE_SURFACE_READER,
} from '../../canonical-model/src/documents.js';
import {
  LINKED_PAPER_SURFACE_READER,
  printsLinkedRecords,
} from '../../canonical-model/src/linked-paper.js';
import {
  LINKED_NAME_SURFACE_READER,
  printsLinkedNames,
} from '../../canonical-model/src/linked-names.js';
import {
  AMOUNT_WORDS_SURFACE_READER,
  printsAmountInWords,
} from '../../canonical-model/src/amount-words.js';
import {
  PAPER_CODE_SURFACE_READER,
  printsCodes,
} from '../../canonical-model/src/label-paper.js';
import {
  isRowPaper,
  ROW_PAPER_SURFACE_READER,
} from '../../canonical-model/src/row-papers.js';
import {
  DocumentsProjectionSchema,
  WorkflowProjectionSchema,
} from '../../canonical-model/src/schemas.js';
import {
  WORKFLOW_PAYLOAD_VERSION,
  WORKFLOW_PROJECTION_FAMILY,
  WORKFLOW_SURFACE_FLOOR,
} from '../../canonical-model/src/workflows.js';
import {
  workflowGrantReaderFloor,
  workflowTriggerReaderFloor,
} from '../../canonical-model/src/workflow-trigger-events.js';
import {
  CHUNK_DESCRIPTOR_VERSION,
  CHUNKING_SCHEME_VERSION,
  HASH_DOMAINS,
  OUTPUT_PROTOCOL_VERSION,
  PROJECTION_MANIFEST_VERSION,
  RELEASE_MANIFEST_VERSION,
  SUPPORTED_SURFACE_MANIFEST_PAYLOAD_VERSIONS,
  workflowSdkBindingDigest,
} from '@north-star/compiler';
import {
  ReleaseInvalidationFenceState,
  shouldDiscardFenceTaggedCache,
  type InvalidationConsumerResult,
  type MintedUuid,
  type ReleaseActivationInvalidationEvent,
} from '@north-star/platform-runtime';
import { admitImmutableProjections } from '../../runtime/src/request-runtime-view.js';
import {
  assertTrustedRequestContext,
  type TrustedRequestContext,
} from '@north-star/runtime';
import {
  PIN_VALIDATION_RESULT_VERSION,
  PINNED_RUNTIME_CONTEXT_VERSION,
  REQUEST_RUNTIME_FORMULA_RULE_FAMILY,
  REQUEST_RUNTIME_PROJECTION_FAMILIES,
  parsePinnedRuntimeContextEnvelope,
  unsupportedRuntimeCapability,
  type ImmutableJsonValue,
  type LoadedRequestRuntimeDefinition,
  type PinnedRuntimeContextEnvelope,
  type PinValidationResult,
  type RequestRuntimeDefinitionLoader,
  type RequestRuntimeProjectionFamily,
  type RuntimeCapabilityRequirement,
  type RuntimeProjection,
} from '@north-star/runtime/request-runtime-view';
import type { Pool, PoolClient } from 'pg';
import {
  declaresOptionalReadModelDependency,
  OPTIONAL_DEPENDENCY_QUERY_READER,
} from '../../canonical-model/src/read-model-dependencies.js';
import {
  CALCULATED_DISPLAY_QUERY_READER,
  parseCalculatedDisplayProjection,
} from '../../canonical-model/src/calculated-display-projection.js';
import { parseFormulaValidationBindings } from '../../canonical-model/src/formula-validation-projection.js';
import {
  LITERAL_VALIDATION_OPERATION_READER,
  requiredFormulaValidationOperationReader,
} from '../../canonical-model/src/formula-validation-reader.js';

import {
  withTrustedRequestRead,
  outsideAnyRequest,
  withTrustedRequestTransaction,
} from './request-context.js';

export type RequestRuntimeViewLoadErrorCode =
  | 'ACTIVE_POINTER_MISSING'
  | 'ACTIVE_RELEASE_NOT_ADMITTED'
  | 'ACTIVE_RELEASE_NOT_VISIBLE'
  | 'INVALIDATION_AHEAD_OF_AUTHORITY'
  | 'INVALIDATION_CONTEXT_MISMATCH'
  | 'MALFORMED_RELEASE'
  | 'MALFORMED_REQUIRED_PROJECTION'
  | 'NULL_ACTIVE_RELEASE'
  | 'PIN_CONTEXT_MISMATCH'
  | 'POINTER_CHANGED_DURING_LOAD'
  | 'POINTER_IDENTITY_CHANGED'
  | 'REQUEST_CONTEXT_MISMATCH'
  | 'REQUIRED_PROJECTION_DUPLICATE'
  | 'REQUIRED_PROJECTION_MISSING'
  // The projection is intact and this runtime cannot honour what it declares --
  // either the family/capability pairing is wrong or the floor exceeds what is
  // supported. Deliberately NOT a `MALFORMED_*` code: calling it malformed would
  // send an operator hunting a corrupt artifact rather than an under-supported
  // reader. ADR-0046's rule that a defect refuses by its own name.
  //
  // The word "intact" is load-bearing and is now EARNED rather than asserted:
  // the gate that raises this runs after chunk links, artifact hashes, byte
  // length, media type, scope and the semantic digest have all been verified on
  // opaque bytes. Round 2 of `profile-v2-adoption` found it raised before any of
  // that, so a corrupt release reported an under-supported reader.
  | 'UNSUPPORTED_RUNTIME_CAPABILITY';

export class RequestRuntimeViewLoadError extends Error {
  override readonly name = 'RequestRuntimeViewLoadError';

  constructor(
    readonly code: RequestRuntimeViewLoadErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export interface RequestRuntimeViewServiceOptions {
  /** Deterministic synchronization seam for slow-fill tests and diagnostics. */
  readonly beforeCachePublication?: (
    definition: LoadedRequestRuntimeDefinition,
  ) => Promise<void>;
  /** PARTS-2: what the database says of the parts of one company. */
  readonly parts?: PartRowsRead;
}

export interface RequestRuntimeInvalidationResult {
  readonly authoritativePointerReread: boolean;
  readonly consumer: InvalidationConsumerResult;
}

interface PointerAuthority {
  physicalFence: number;
  environmentId: string;
  fence: number;
  pointerId: MintedUuid;
  releaseContentHash: string;
  releaseId: MintedUuid;
  tenantId: string;
}

interface SnapshotRow {
  desired_state: Uint8Array | null;
  artifact_canonical_bytes: Uint8Array | null;
  artifact_content_hash: string | null;
  artifact_domain_tag: string | null;
  artifact_kind:
    'projectionChunk' | 'projectionManifest' | 'releaseManifest' | null;
  artifact_media_type: string | null;
  chunk_id: string | null;
  chunk_projection_instance_id: string | null;
  environment_id: string;
  fence: string;
  manifest_projection_family_id: string | null;
  manifest_projection_instance_id: string | null;
  pointer_id: MintedUuid;
  pointer_release_id: MintedUuid | null;
  release_compiler_semantic_profile_version: string | null;
  release_compiler_version: string | null;
  release_content_hash: string | null;
  release_id: MintedUuid | null;
  release_output_protocol_version: string | null;
  semantic_admission_release_id: MintedUuid | null;
  tenant_id: string;
  transition_admission_release_id: MintedUuid | null;
}

interface PointerRow {
  physical_fence: string;
  environment_id: string;
  fence: string;
  pointer_id: MintedUuid;
  pointer_release_id: MintedUuid | null;
  release_content_hash: string | null;
  release_id: MintedUuid | null;
  semantic_admission_release_id: MintedUuid | null;
  tenant_id: string;
  transition_admission_release_id: MintedUuid | null;
}

interface ArtifactRecord {
  bytes: Uint8Array;
  contentHash: string;
  domainTag: string;
  kind: 'projectionChunk' | 'projectionManifest' | 'releaseManifest';
  mediaType: string;
}

interface ProjectionLinkRecord {
  familyId: string;
  instanceId: string;
  manifestHash: string;
}

interface ChunkLinkRecord {
  chunkHash: string;
  chunkId: string;
  instanceId: string;
}

interface CacheEntry {
  definition: LoadedRequestRuntimeDefinition;
  fence: number;
  pointerId: MintedUuid;
  releaseId: MintedUuid;
}

const artifactMediaType = 'application/vnd.northstar.canonical+json';
const sha256Pattern = /^[0-9a-f]{64}$/;
const maximumFillAttempts = 4;

const supportedProjectionSchemas = Object.freeze({
  [CONNECTOR_FAMILY]: Object.freeze({
    payloadKind: 'connectorPayload',
    payloadSchemaVersions: Object.freeze([CONNECTOR_PAYLOAD]),
  }),
  [WORKFLOW_PROJECTION_FAMILY]: Object.freeze({
    payloadKind: 'workflowPayload',
    payloadSchemaVersions: Object.freeze([WORKFLOW_PAYLOAD_VERSION]),
  }),
  [DOCUMENTS_PROJECTION_FAMILY]: Object.freeze({
    payloadKind: 'documentsPayload',
    payloadSchemaVersions: Object.freeze([DOCUMENTS_PAYLOAD_VERSION]),
  }),
  [REQUEST_RUNTIME_PROJECTION_FAMILIES.agent]: Object.freeze({
    payloadKind: 'agentDiscoveryPayload',
    payloadSchemaVersions: Object.freeze([
      'northstar.agent-discovery-payload/v0-provisional',
    ]),
  }),
  [REQUEST_RUNTIME_PROJECTION_FAMILIES.catalog]: Object.freeze({
    payloadKind: 'semanticModelPayload',
    payloadSchemaVersions: Object.freeze([
      'northstar.semantic-model-payload/v0-provisional',
    ]),
  }),
  [REQUEST_RUNTIME_FORMULA_RULE_FAMILY]: Object.freeze({
    payloadKind: 'formulaRulePayload',
    payloadSchemaVersions: Object.freeze(['northstar.formula-rule-payload/v1']),
  }),
  [REQUEST_RUNTIME_PROJECTION_FAMILIES.operation]: Object.freeze({
    payloadKind: 'operationCatalogPayload',
    payloadSchemaVersions: Object.freeze([
      'northstar.operation-catalog-payload/v0-provisional',
    ]),
  }),
  [REQUEST_RUNTIME_PROJECTION_FAMILIES.query]: Object.freeze({
    payloadKind: 'queryCatalogPayload',
    payloadSchemaVersions: Object.freeze([
      'northstar.query-catalog-payload/v0-provisional',
    ]),
  }),
  [REQUEST_RUNTIME_PROJECTION_FAMILIES.surface]: Object.freeze({
    payloadKind: 'surfaceManifestPayload',
    payloadSchemaVersions: SUPPORTED_SURFACE_MANIFEST_PAYLOAD_VERSIONS,
  }),
} satisfies Record<
  RequestRuntimeProjectionFamily,
  { payloadKind: string; payloadSchemaVersions: readonly string[] }
>);

const authoritativeSnapshotSql = `
  SELECT pointer.tenant_id,
         pointer.environment_id,
         pointer.pointer_id,
         pointer.physical_release_id AS pointer_release_id,
         pointer.fence,
         pointer.physical_fence,
         release.release_id,
         release.content_hash AS release_content_hash,
         release.compiler_version AS release_compiler_version,
         release.compiler_semantic_profile_version
           AS release_compiler_semantic_profile_version,
         release.output_protocol_version AS release_output_protocol_version,
         admission.release_id AS semantic_admission_release_id,
         intermediate.release_id AS transition_admission_release_id,
         CASE WHEN artifact.content_hash = release.content_hash THEN revision.desired_state END AS desired_state,
         artifact.artifact_kind,
         artifact.content_hash AS artifact_content_hash,
         artifact.domain_tag AS artifact_domain_tag,
         artifact.media_type AS artifact_media_type,
         artifact.canonical_bytes AS artifact_canonical_bytes,
         projection.projection_instance_id
           AS manifest_projection_instance_id,
         projection.projection_family_id AS manifest_projection_family_id,
         chunk.projection_instance_id AS chunk_projection_instance_id,
         chunk.chunk_id
    FROM ${servingPointersSql} AS pointer
    LEFT JOIN platform.tenant_releases AS release
      ON release.tenant_id = pointer.tenant_id
     AND release.environment_id = pointer.environment_id
     AND release.release_id = pointer.release_id
    LEFT JOIN platform.app_package_revisions AS revision
      ON revision.tenant_id = release.tenant_id
     AND revision.revision_id = release.app_package_revision_id
    LEFT JOIN platform.tenant_release_admissions AS admission
      ON admission.tenant_id = release.tenant_id
     AND admission.environment_id = release.environment_id
     AND admission.release_id = release.release_id
     AND admission.verification_evidence_id = release.verification_evidence_id
    LEFT JOIN platform.fresh_tenant_intermediate_release_admissions
         AS intermediate
      ON intermediate.tenant_id = release.tenant_id
     AND intermediate.environment_id = release.environment_id
     AND intermediate.release_id = release.release_id
     AND intermediate.release_evidence_id = release.verification_evidence_id
     AND NOT EXISTS (
       SELECT 1
         FROM platform.fresh_tenant_install_evidence AS completed_install
        WHERE completed_install.tenant_id = intermediate.tenant_id
          AND completed_install.environment_id = intermediate.environment_id
          AND completed_install.install_id = intermediate.install_id
     )
    LEFT JOIN LATERAL
      platform.read_tenant_release_artifacts(pointer.release_id) AS artifact
      ON pointer.release_id IS NOT NULL
    LEFT JOIN platform.tenant_release_projection_links AS projection
      ON projection.tenant_id = pointer.tenant_id
     AND projection.environment_id = pointer.environment_id
     AND projection.release_id = pointer.release_id
     AND projection.projection_manifest_hash = artifact.content_hash
    LEFT JOIN platform.tenant_release_chunk_links AS chunk
      ON chunk.tenant_id = pointer.tenant_id
     AND chunk.environment_id = pointer.environment_id
     AND chunk.release_id = pointer.release_id
     AND chunk.chunk_hash = artifact.content_hash
   WHERE pointer.tenant_id = $1
     AND pointer.environment_id = $2
   ORDER BY artifact.content_hash,
            projection.projection_instance_id,
            chunk.projection_instance_id,
            chunk.chunk_id
`;

const pointerAuthoritySql = `
  SELECT pointer.tenant_id,
         pointer.environment_id,
         pointer.pointer_id,
         pointer.physical_release_id AS pointer_release_id,
         pointer.fence,
         pointer.physical_fence,
         release.release_id,
         release.content_hash AS release_content_hash,
         admission.release_id AS semantic_admission_release_id
         ,intermediate.release_id AS transition_admission_release_id
    FROM ${servingPointersSql} AS pointer
    LEFT JOIN platform.tenant_releases AS release
      ON release.tenant_id = pointer.tenant_id
     AND release.environment_id = pointer.environment_id
     AND release.release_id = pointer.release_id
    LEFT JOIN platform.tenant_release_admissions AS admission
      ON admission.tenant_id = release.tenant_id
     AND admission.environment_id = release.environment_id
     AND admission.release_id = release.release_id
     AND admission.verification_evidence_id = release.verification_evidence_id
    LEFT JOIN platform.fresh_tenant_intermediate_release_admissions
         AS intermediate
      ON intermediate.tenant_id = release.tenant_id
     AND intermediate.environment_id = release.environment_id
     AND intermediate.release_id = release.release_id
     AND intermediate.release_evidence_id = release.verification_evidence_id
     AND NOT EXISTS (
       SELECT 1
         FROM platform.fresh_tenant_install_evidence AS completed_install
        WHERE completed_install.tenant_id = intermediate.tenant_id
          AND completed_install.environment_id = intermediate.environment_id
          AND completed_install.install_id = intermediate.install_id
     )
   WHERE pointer.tenant_id = $1
     AND pointer.environment_id = $2
`;

export class PostgresRequestRuntimeViewService implements RequestRuntimeDefinitionLoader {
  readonly #beforeCachePublication?: RequestRuntimeViewServiceOptions['beforeCachePublication'];
  readonly #cache = new Map<string, CacheEntry>();
  readonly #parts: PartRowsRead;
  /** Whose older designs are being read just now. */
  readonly #reading = new Set<string>();
  readonly #invalidationFences = new ReleaseInvalidationFenceState();

  constructor(
    private readonly pool: Pool,
    options: RequestRuntimeViewServiceOptions = {},
  ) {
    this.#beforeCachePublication = options.beforeCachePublication;
    this.#parts = options.parts ?? PART_ROWS;
  }

  async load(
    context: TrustedRequestContext,
  ): Promise<LoadedRequestRuntimeDefinition> {
    return withPartStates(
      this.#parts,
      this.pool,
      context,
      await this.#release(context),
    );
  }

  /** The release that is live now, the same for everybody. */
  async #release(
    context: TrustedRequestContext,
  ): Promise<LoadedRequestRuntimeDefinition> {
    assertTrustedRequestContext(context);
    // The warm path is one pointer read, and it joins a page's read snapshot;
    // a fill and its re-read stay transactions of their own.
    const authority = await this.#readPointerAuthority(context, true);
    const key = cacheKey(authority);
    const cached = this.#cache.get(key);
    const highestInvalidatedFence = this.#invalidationFences.highestFence(
      authority.pointerId,
    );
    if (
      cached &&
      cached.pointerId === authority.pointerId &&
      cached.releaseId === authority.releaseId &&
      cached.fence === authority.fence &&
      (highestInvalidatedFence === null ||
        !shouldDiscardFenceTaggedCache(
          { filledAtFence: cached.fence, pointerId: cached.pointerId },
          highestInvalidatedFence,
        ))
    ) {
      return cached.definition;
    }
    if (cached) this.#cache.delete(key);
    return this.#fillAndPublish(context);
  }

  async consumeInvalidation(
    context: TrustedRequestContext,
    event: ReleaseActivationInvalidationEvent,
    options: Readonly<{ doubt?: boolean }> = {},
  ): Promise<RequestRuntimeInvalidationResult> {
    assertTrustedRequestContext(context);
    if (
      context.tenantId !== event.tenantId ||
      context.environmentId !== event.environmentId
    ) {
      throw loadError(
        'INVALIDATION_CONTEXT_MISMATCH',
        'invalidation scope must match the issued trusted request context',
      );
    }
    const consumer = this.#invalidationFences.consume(event, options);
    const key = scopedPointerKey(
      event.tenantId,
      event.environmentId,
      event.pointerId,
    );
    const cached = this.#cache.get(key);
    if (
      cached &&
      shouldDiscardFenceTaggedCache(
        { filledAtFence: cached.fence, pointerId: cached.pointerId },
        consumer.highestFence,
      )
    ) {
      this.#cache.delete(key);
    }

    if (consumer.requestPointerReread) {
      const authority = await this.#readPointerAuthority(context);
      if (authority.pointerId !== event.pointerId) {
        throw loadError(
          'POINTER_IDENTITY_CHANGED',
          'authoritative pointer identity differs from invalidation identity',
        );
      }
      if (authority.physicalFence < consumer.highestFence) {
        throw loadError(
          'INVALIDATION_AHEAD_OF_AUTHORITY',
          'invalidation fence is ahead of the authoritative pointer',
        );
      }
      const rereadCached = this.#cache.get(key);
      if (
        rereadCached &&
        (rereadCached.fence !== authority.fence ||
          rereadCached.releaseId !== authority.releaseId)
      ) {
        this.#cache.delete(key);
      }
    }

    return Object.freeze({
      authoritativePointerReread: consumer.requestPointerReread,
      consumer,
    });
  }

  async validatePin(
    context: TrustedRequestContext,
    envelope: PinnedRuntimeContextEnvelope,
  ): Promise<PinValidationResult> {
    assertTrustedRequestContext(context);
    const pin = parsePinnedRuntimeContextEnvelope(JSON.stringify(envelope));
    if (
      pin.schemaVersion !== PINNED_RUNTIME_CONTEXT_VERSION ||
      pin.tenantId !== context.tenantId ||
      pin.environmentId !== context.environmentId ||
      pin.principalId !== context.principalId
    ) {
      throw loadError(
        'PIN_CONTEXT_MISMATCH',
        'pinned context identity must match the issued trusted context',
      );
    }
    const authority = await this.#readPointerAuthority(context);
    if (
      authority.pointerId === pin.pointerId &&
      authority.releaseId === pin.releaseId &&
      authority.releaseContentHash === pin.releaseContentHash &&
      authority.fence === pin.pointerFence
    ) {
      return Object.freeze({
        resultVersion: PIN_VALIDATION_RESULT_VERSION,
        status: 'CURRENT',
      });
    }
    return Object.freeze({
      reason: 'POINTER_GENERATION_CHANGED',
      resultVersion: PIN_VALIDATION_RESULT_VERSION,
      status: 'STALE_RELEASE_REPLAN',
    });
  }

  async #fillAndPublish(
    context: TrustedRequestContext,
  ): Promise<LoadedRequestRuntimeDefinition> {
    // GO-LIVE-WAIT-1: true once two reads of this fill saw different releases.
    let moved = false;
    let unread: readonly string[] = [];
    for (let attempt = 0; attempt < maximumFillAttempts; attempt += 1) {
      const definition = await withTrustedRequestTransaction(
        this.pool,
        context,
        async (client) =>
          withPartThings(
            this.#parts,
            client,
            await loadAuthoritativeSnapshot(client, context, (ids) => {
              unread = ids;
            }),
          ),
      );
      await this.#beforeCachePublication?.(definition);

      const authority = await this.#readPointerAuthority(context);
      if (!definitionMatchesAuthority(definition, authority)) {
        moved = true;
        continue;
      }
      const highestInvalidatedFence = this.#invalidationFences.highestFence(
        authority.pointerId,
      );
      if (
        highestInvalidatedFence !== null &&
        authority.physicalFence < highestInvalidatedFence
      ) {
        continue;
      }

      const key = cacheKey(authority);
      const existing = this.#cache.get(key);
      if (!existing || existing.fence <= definition.pointer.fence) {
        this.#cache.set(key, {
          definition,
          fence: definition.pointer.fence,
          pointerId: authority.pointerId,
          releaseId: authority.releaseId,
        });
      }
      if (unread.length) this.#readAside(context, key, unread);
      return definition;
    }
    // A pointer that stood still below an invalidation already heard of (a
    // database restored under a running process) is not a release going live.
    if (!moved)
      throw loadError(
        'INVALIDATION_AHEAD_OF_AUTHORITY',
        'invalidation fence is ahead of the authoritative pointer',
      );
    throw loadError(
      'POINTER_CHANGED_DURING_LOAD',
      'active release pointer did not stabilize during request entry',
    );
  }

  /**
   * COST-LATER-1: a company that changed its design hundreds of times. Nobody's
   * page waits for its old designs: they are read here, a few in each
   * transaction, and until then what they may have copied is withheld. The
   * definition is made again when they are read, or when that failed.
   */
  #readAside(
    context: TrustedRequestContext,
    key: string,
    unread: readonly string[],
  ): void {
    if (this.#reading.has(key)) return;
    this.#reading.add(key);
    const reads = async () => {
      for (let at = 0; at < unread.length; at += READ_ASIDE_AT_ONCE)
        await withTrustedRequestTransaction(this.pool, context, (client) =>
          readDesigns(
            client,
            context,
            unread.slice(at, at + READ_ASIDE_AT_ONCE),
          ),
        );
    };
    // Outside the request that began it, whose read snapshot ends before this.
    void outsideAnyRequest(reads)
      .catch((error: unknown) =>
        console.error(
          JSON.stringify({
            level: 'error',
            event: 'former_designs_unread',
            message: error instanceof Error ? error.message : String(error),
          }),
        ),
      )
      .finally(() => {
        this.#reading.delete(key);
        if (this.#cache.get(key)?.definition.formerUnread)
          this.#cache.delete(key);
      });
  }

  async #readPointerAuthority(
    context: TrustedRequestContext,
    joinReadSnapshot = false,
  ): Promise<PointerAuthority> {
    const read = async (client: PoolClient) => {
      const result = await client.query<PointerRow>(pointerAuthoritySql, [
        context.tenantId,
        context.environmentId,
      ]);
      return pointerAuthorityFromRows(context, result.rows);
    };
    return joinReadSnapshot
      ? withTrustedRequestRead(this.pool, context, read)
      : withTrustedRequestTransaction(this.pool, context, read);
  }
}

const READ_ASIDE_AT_ONCE = 5;

async function loadAuthoritativeSnapshot(
  client: PoolClient,
  context: TrustedRequestContext,
  toRead: (unread: readonly string[]) => void,
): Promise<LoadedRequestRuntimeDefinition> {
  // All mutable pointer and immutable release/artifact facts are read by this
  // one statement, so READ COMMITTED cannot split the fill across snapshots.
  const result = await client.query<SnapshotRow>(authoritativeSnapshotSql, [
    context.tenantId,
    context.environmentId,
  ]);
  const definition = definitionFromSnapshotRows(context, result.rows);
  admitImmutableProjections(definition.projections);
  const { starts, copies, unread, mayHold } = await formerValuesOf(
    client,
    context,
    definition,
  );
  toRead(unread);
  return starts.length || copies.length || mayHold.length
    ? Object.freeze({
        ...definition,
        ...(mayHold.length ? { formerUnread: mayHold } : {}),
        ...(starts.length ? { formerStarts: starts } : {}),
        ...(copies.length ? { formerCopies: copies } : {}),
      })
    : definition;
}

function definitionFromSnapshotRows(
  context: TrustedRequestContext,
  rows: readonly SnapshotRow[],
): LoadedRequestRuntimeDefinition {
  const first = rows[0];
  if (!first) {
    throw loadError(
      'ACTIVE_POINTER_MISSING',
      'trusted tenant and environment have no active release pointer',
    );
  }
  assertSnapshotContext(context, first);
  if (first.pointer_release_id === null) {
    throw loadError(
      'NULL_ACTIVE_RELEASE',
      'active release pointer has no selected release',
    );
  }
  if (
    first.release_id === null ||
    first.release_content_hash === null ||
    first.release_compiler_version === null ||
    first.release_compiler_semantic_profile_version === null ||
    first.release_output_protocol_version === null
  ) {
    throw loadError(
      'ACTIVE_RELEASE_NOT_VISIBLE',
      'selected tenant release is missing or invisible in trusted context',
    );
  }
  if (
    first.transition_admission_release_id === first.release_id &&
    first.semantic_admission_release_id !== first.release_id
  ) {
    throw loadError(
      'ACTIVE_RELEASE_NOT_ADMITTED',
      'selected tenant release has no semantic verification admission',
    );
  }
  const fence = safeFence(first.fence);
  const artifacts = new Map<string, ArtifactRecord>();
  const projectionLinks: ProjectionLinkRecord[] = [];
  const chunkLinks: ChunkLinkRecord[] = [];

  for (const row of rows) {
    assertSnapshotContext(context, row);
    if (
      row.pointer_id !== first.pointer_id ||
      row.pointer_release_id !== first.pointer_release_id ||
      row.fence !== first.fence ||
      row.release_id !== first.release_id ||
      row.release_content_hash !== first.release_content_hash ||
      row.semantic_admission_release_id !==
        first.semantic_admission_release_id ||
      row.transition_admission_release_id !==
        first.transition_admission_release_id
    ) {
      throw malformedRelease('snapshot rows disagree about release identity');
    }
    if (
      row.artifact_kind === null ||
      row.artifact_content_hash === null ||
      row.artifact_domain_tag === null ||
      row.artifact_media_type === null ||
      row.artifact_canonical_bytes === null
    ) {
      throw malformedRelease('selected release artifact set is incomplete');
    }
    const artifact: ArtifactRecord = {
      bytes: new Uint8Array(row.artifact_canonical_bytes),
      contentHash: row.artifact_content_hash,
      domainTag: row.artifact_domain_tag,
      kind: row.artifact_kind,
      mediaType: row.artifact_media_type,
    };
    const existing = artifacts.get(artifact.contentHash);
    if (existing && !sameArtifact(existing, artifact)) {
      throw malformedRelease('duplicate artifact hash has conflicting data');
    }
    artifacts.set(artifact.contentHash, artifact);
    if (
      row.manifest_projection_instance_id !== null ||
      row.manifest_projection_family_id !== null
    ) {
      if (
        row.manifest_projection_instance_id === null ||
        row.manifest_projection_family_id === null
      ) {
        throw malformedProjection('projection link is incomplete');
      }
      addUniqueProjectionLink(projectionLinks, {
        familyId: row.manifest_projection_family_id,
        instanceId: row.manifest_projection_instance_id,
        manifestHash: artifact.contentHash,
      });
    }
    if (row.chunk_projection_instance_id !== null || row.chunk_id !== null) {
      if (row.chunk_projection_instance_id === null || row.chunk_id === null) {
        throw malformedProjection('projection chunk link is incomplete');
      }
      addUniqueChunkLink(chunkLinks, {
        chunkHash: artifact.contentHash,
        chunkId: row.chunk_id,
        instanceId: row.chunk_projection_instance_id,
      });
    }
  }

  const root = artifacts.get(first.release_content_hash);
  if (!root || root.kind !== 'releaseManifest') {
    throw malformedRelease('release root artifact is missing');
  }
  verifyArtifact(root, HASH_DOMAINS.releaseManifest, 'MALFORMED_RELEASE');
  const releaseManifest = decodeCanonicalObject(
    root.bytes,
    'MALFORMED_RELEASE',
  );
  validateReleaseManifest(first, releaseManifest);
  const references = requireArray(releaseManifest.projections, 'projections');
  const closure = new Set(
    requireArray(releaseManifest.artifactClosure, 'artifactClosure').map(
      (entry) => requireString(entry, 'artifactClosure entry'),
    ),
  );

  const projectionFor = <TFamily extends RequestRuntimeProjectionFamily>(
    familyId: TFamily,
  ): RuntimeProjection<TFamily> => {
    const referenceMatches = references.filter(
      (entry) => isRecord(entry) && entry.familyId === familyId,
    );
    const linkMatches = projectionLinks.filter(
      (entry) => entry.familyId === familyId,
    );
    if (referenceMatches.length === 0 || linkMatches.length === 0) {
      throw loadError(
        'REQUIRED_PROJECTION_MISSING',
        `required runtime projection is missing: ${familyId}`,
      );
    }
    if (referenceMatches.length !== 1 || linkMatches.length !== 1) {
      throw loadError(
        'REQUIRED_PROJECTION_DUPLICATE',
        `required runtime projection is duplicated: ${familyId}`,
      );
    }
    const reference = referenceMatches[0];
    const link = linkMatches[0];
    if (!isRecord(reference) || !link) {
      throw malformedProjection('projection reference is malformed');
    }
    const artifactRoot = requireSha256(reference.artifactRoot, 'artifactRoot');
    const instanceId = requireString(reference.instanceId, 'instanceId');
    if (
      link.instanceId !== instanceId ||
      link.manifestHash !== artifactRoot ||
      !closure.has(artifactRoot)
    ) {
      throw malformedProjection('projection reference and link disagree');
    }
    const manifestArtifact = artifacts.get(artifactRoot);
    if (!manifestArtifact || manifestArtifact.kind !== 'projectionManifest') {
      throw malformedProjection('projection manifest artifact is missing');
    }
    verifyArtifact(
      manifestArtifact,
      `${HASH_DOMAINS.projectionManifest}/${familyId}`,
      'MALFORMED_REQUIRED_PROJECTION',
    );
    const manifest = decodeCanonicalObject(
      manifestArtifact.bytes,
      'MALFORMED_REQUIRED_PROJECTION',
    );
    const payloadSchemaVersion = validateProjectionManifest(
      familyId,
      reference,
      manifest,
    );
    const requiredRuntimeCapability = runtimeCapabilityRequirement(
      manifest.requiredRuntimeCapability,
    );
    const descriptors = requireArray(manifest.chunks, 'chunks');
    if (descriptors.length !== 1) {
      throw malformedProjection(
        'supported single-chunk projection must have exactly one chunk',
      );
    }
    const descriptor = descriptors[0];
    if (!isRecord(descriptor)) {
      throw malformedProjection('projection chunk descriptor is malformed');
    }
    const chunkId = requireString(descriptor.chunkId, 'chunkId');
    const chunkHash = requireSha256(
      descriptor.contentHash,
      'chunk contentHash',
    );
    const byteLength = requireSafeInteger(descriptor.byteLength, 'byteLength');
    const matchingChunkLinks = chunkLinks.filter(
      (entry) =>
        entry.instanceId === instanceId &&
        entry.chunkId === chunkId &&
        entry.chunkHash === chunkHash,
    );
    if (matchingChunkLinks.length !== 1 || !closure.has(chunkHash)) {
      throw malformedProjection(
        'projection chunk link is missing or duplicated',
      );
    }
    const chunkArtifact = artifacts.get(chunkHash);
    if (!chunkArtifact || chunkArtifact.kind !== 'projectionChunk') {
      throw malformedProjection('projection chunk artifact is missing');
    }
    verifyArtifact(
      chunkArtifact,
      `${HASH_DOMAINS.projectionChunk}/${familyId}`,
      'MALFORMED_REQUIRED_PROJECTION',
    );
    if (
      byteLength !== chunkArtifact.bytes.byteLength ||
      descriptor.chunkDescriptorVersion !== CHUNK_DESCRIPTOR_VERSION ||
      descriptor.mediaType !== artifactMediaType ||
      canonicalize(descriptor.logicalScope) !==
        canonicalize(manifest.logicalScope)
    ) {
      throw malformedProjection('projection chunk descriptor does not match');
    }
    const semanticDigest = requireSha256(
      manifest.semanticDigest,
      'semanticDigest',
    );
    if (
      semanticDigest !==
      hashBytes(
        `${HASH_DOMAINS.projectionSemantic}/${familyId}`,
        chunkArtifact.bytes,
      )
    ) {
      throw malformedProjection('projection semantic digest does not match');
    }
    // THE CAPABILITY GATE, and its POSITION is load-bearing in BOTH directions.
    //
    // AFTER opaque integrity, BEFORE semantic decoding -- moved here on round-2
    // review. It previously sat immediately after the manifest validated, which
    // was early enough to satisfy "refuse before interpreting the payload" but
    // TOO early to justify its own diagnostic: the code says the release is
    // "well-formed and internally consistent", and at that point nothing had yet
    // established the chunk exists, is linked once, matches its declared bytes,
    // length, media type, scope or semantic digest. A projection that was BOTH
    // corrupt and unsupported reported an unsupported READER, sending an
    // operator toward a runtime upgrade when the real defect was corrupt
    // storage. That is the same misattribution ADR-0046 forbids, and the same
    // one this code's own comment was written to avoid.
    //
    // Everything above this line is verified on OPAQUE BYTES -- hashes, lengths,
    // links, digests -- and needs no understanding of what the payload means.
    // `decodeCanonicalJson` below is the first line that interprets it. So this
    // is the last point at which the refusal is still honest about being a
    // capability problem, and the first at which it can be.
    const unsupported = unsupportedRuntimeCapability(
      familyId,
      requiredRuntimeCapability,
    );
    if (unsupported !== null) {
      throw loadError('UNSUPPORTED_RUNTIME_CAPABILITY', unsupported);
    }
    const payload = decodeCanonicalJson(
      chunkArtifact.bytes,
      'MALFORMED_REQUIRED_PROJECTION',
    );
    const expected = supportedProjectionSchemas[familyId];
    if (
      !isRecord(payload) ||
      payload.kind !== expected.payloadKind ||
      payload.schemaVersion !== payloadSchemaVersion
    ) {
      throw malformedProjection(
        'projection payload version or kind is unsupported',
      );
    }
    return Object.freeze({
      artifactRoot,
      familyId,
      instanceId,
      payload: freezeJson(payload),
      payloadSchemaVersion,
      requiredRuntimeCapability,
      semanticDigest,
    });
  };

  const operation = projectionFor(
    REQUEST_RUNTIME_PROJECTION_FAMILIES.operation,
  );
  const query = projectionFor(REQUEST_RUNTIME_PROJECTION_FAMILIES.query);
  const agent = projectionFor(REQUEST_RUNTIME_PROJECTION_FAMILIES.agent);
  const surface = projectionFor(REQUEST_RUNTIME_PROJECTION_FAMILIES.surface);
  const consumers = [operation, query, surface];
  const declared = references.some(
    (p) => isRecord(p) && p.familyId === CONNECTOR_FAMILY,
  );
  let connector: ReturnType<
    typeof projectionFor<typeof CONNECTOR_FAMILY>
  > | null = null;
  const addressRefusal = addressProjectionRefusal({
    linked: projectionLinks.some((p) => p.familyId === CONNECTOR_FAMILY),
    declared,
    consumerPayloads: consumers.map((p) => p.payload),
    surfaceFloor: surface.requiredRuntimeCapability?.minimumVersion ?? 0,
    connector: () => (connector ??= projectionFor(CONNECTOR_FAMILY)).payload,
  });
  if (addressRefusal) throw malformedProjection(addressRefusal);
  if (declared) connector ??= projectionFor(CONNECTOR_FAMILY);
  const revision = rows.find(
    (row) => row.desired_state !== null,
  )?.desired_state;
  if (
    !revision ||
    hashBytes(CONTENT_HASH_DOMAIN, revision) !==
      releaseManifest.normalizedDefinitionDigest
  )
    throw malformedRelease('release definition disagrees with its manifest');
  let declarations;
  try {
    declarations = declaredDateTimeFields(revision);
  } catch {
    throw malformedProjection('invalid dateTime field declaration');
  }
  // BOOKS-PARTS-1: what the design did not place is retired here, and is compared
  // as the whole design declares it. The release says what that is, not the parts
  // of today: a part that is registered later stops nobody.
  const unplaced = unplacedIn(
    declarations.definition,
    consumers.map(({ payload }) => payload),
  );
  const asDeclared = ({
    familyId,
    payload,
  }: ReturnType<typeof projectionFor>) =>
    asWhole(
      familyId,
      payload as Readonly<Record<string, unknown>>,
      unplaced,
    ) as typeof payload;
  const whole = {
    operation: asDeclared(operation),
    query: asDeclared(query),
    surface: asDeclared(surface),
  };
  if (
    !lineFillCatalogMatches(
      declarations.definition as unknown as VersionedNormalizedApplicationPackage,
      whole.operation,
    )
  )
    throw malformedProjection('Line fill disagrees with its declaration.');
  if (!openItemCatalogMatches(declarations.definition, whole.query))
    throw malformedProjection(
      'Open-item detail disagrees with its released population.',
    );
  const templateProblem = recordTemplateDeclarationProblem(
    declarations.definition,
    whole.surface,
    surface.requiredRuntimeCapability?.minimumVersion ?? 0,
  );
  if (templateProblem) throw malformedProjection(templateProblem);
  const dateTimeProblem = dateTimeBindingsProblem(
    consumers.map((p) => p.payload),
    surface.requiredRuntimeCapability?.minimumVersion ?? 0,
    declarations.active,
  );
  if (dateTimeProblem) throw malformedProjection(dateTimeProblem);
  let logicalProblem: string | null;
  try {
    logicalProblem = logicalFieldBindingsProblem(
      whole.surface,
      surface.requiredRuntimeCapability?.minimumVersion ?? 0,
      revision,
    );
    // The write contracts carry exactly the declared allowed values.
    logicalProblem ??= allowedTextsContractProblem(whole.operation, revision);
  } catch {
    logicalProblem = 'invalid logical field declaration';
  }
  if (logicalProblem) throw malformedProjection(logicalProblem);
  const referencesDocuments = references.some(
    (entry) =>
      isRecord(entry) && entry.familyId === DOCUMENTS_PROJECTION_FAMILY,
  );
  const linksDocuments = projectionLinks.some(
    ({ familyId }) => familyId === DOCUMENTS_PROJECTION_FAMILY,
  );
  const appDeclaration =
    declarations.definition as unknown as VersionedNormalizedApplicationPackage;
  const declaredLinks =
    appDeclaration.languageVersion === 'v6'
      ? appDeclaration.customerLinks
      : undefined;
  const catalogs = [agent, operation, query, surface];
  const consumesDocuments = catalogs.some(
    ({ payload }) =>
      isRecord(payload) &&
      (Object.hasOwn(payload, 'customerLinks') ||
        Object.hasOwn(payload, 'documentBindings') ||
        Object.hasOwn(payload, 'documentTemplatePointers')),
  );
  if (
    (declaredLinks !== undefined && !consumesDocuments) ||
    referencesDocuments !== consumesDocuments ||
    linksDocuments !== consumesDocuments
  ) {
    throw malformedProjection(
      'documents projection and required catalog bindings disagree',
    );
  }
  const documents = consumesDocuments
    ? projectionFor(DOCUMENTS_PROJECTION_FAMILY)
    : null;
  if (documents) {
    const parsed = DocumentsProjectionSchema.safeParse(documents.payload);
    if (
      !parsed.success ||
      (declaredLinks
        ? canonicalize(parsed.data.customerLinks ?? null) !==
            canonicalize(declaredLinks) ||
          canonicalize(parsed.data.contactTasks ?? null) !==
            canonicalize(declaredLinks.map(contactTask))
        : parsed.data.customerLinks !== undefined ||
          parsed.data.contactTasks !== undefined) ||
      // X14 Sign: a slot or sign link needs the signature reader.
      ((parsed.data.fields.some((field) => field.type === 'signature') ||
        parsed.data.customerLinks?.some(
          ({ purpose }) => purpose.kind === 'sign',
        )) &&
        (surface.requiredRuntimeCapability?.minimumVersion ?? 0) <
          SIGNATURE_SURFACE_READER) ||
      // LINK-DAYS-1: a link that lasts for days needs its own reader.
      (parsed.data.customerLinks?.some(staysOpenForDays) &&
        (surface.requiredRuntimeCapability?.minimumVersion ?? 0) <
          CUSTOMER_LINK_DAYS_SURFACE_READER) ||
      // READ-LINK-90-1: and one that stays readable for days.
      (parsed.data.customerLinks?.some(staysReadableForDays) &&
        (surface.requiredRuntimeCapability?.minimumVersion ?? 0) <
          CUSTOMER_LINK_READ_SURFACE_READER) ||
      // PAPERS-LINKED-1: so do linked tables and worked-out figures.
      (parsed.data.templates?.revisions.some(printsLinkedRecords) &&
        (surface.requiredRuntimeCapability?.minimumVersion ?? 0) <
          LINKED_PAPER_SURFACE_READER) ||
      // PAPER-NAMES-1: and fields of linked records.
      (parsed.data.templates?.revisions.some(printsLinkedNames) &&
        (surface.requiredRuntimeCapability?.minimumVersion ?? 0) <
          LINKED_NAME_SURFACE_READER) ||
      // SCAN-1: and a code on a paper, or a label.
      (parsed.data.templates?.revisions.some(printsCodes) &&
        (surface.requiredRuntimeCapability?.minimumVersion ?? 0) <
          PAPER_CODE_SURFACE_READER) ||
      // PAY-FILE-1: and an amount in words.
      (parsed.data.templates?.revisions.some(printsAmountInWords) &&
        (surface.requiredRuntimeCapability?.minimumVersion ?? 0) <
          AMOUNT_WORDS_SURFACE_READER) ||
      // YEAR-SLIPS-1: and a layout for the rows of a report.
      (parsed.data.templates?.revisions.some(isRowPaper) &&
        (surface.requiredRuntimeCapability?.minimumVersion ?? 0) <
          ROW_PAPER_SURFACE_READER) ||
      // SIGN-SLOT-CUSTOMIZE S1: a retired slot needs the retired-slot reader.
      (parsed.data.fields.some(
        (field) => field.type === 'signature' && field.lifecycle === 'retired',
      ) &&
        (surface.requiredRuntimeCapability?.minimumVersion ?? 0) <
          RETIRED_SIGNATURE_SURFACE_READER) ||
      (surface.requiredRuntimeCapability?.minimumVersion ?? 0) <
        (customerUploads(parsed.data)
          ? CUSTOMER_UPLOAD_SURFACE_READER
          : parsed.data.customerLinks
            ? CUSTOMER_LINK_SURFACE_READER
            : parsed.data.templates
              ? DOCUMENT_TEMPLATES_SURFACE_FLOOR
              : DOCUMENT_FILES_SURFACE_FLOOR) ||
      !catalogs.every(
        ({ payload }) =>
          isRecord(payload) &&
          (parsed.data.customerLinks
            ? canonicalize(payload.contactTasks ?? null) ===
                canonicalize(parsed.data.contactTasks) &&
              canonicalize(payload.customerLinks ?? null) ===
                canonicalize(parsed.data.customerLinks)
            : !Object.hasOwn(payload, 'customerLinks') &&
              !Object.hasOwn(payload, 'contactTasks')) &&
          Object.hasOwn(payload, 'documentBindings') &&
          canonicalize(payload.documentBindings) ===
            canonicalize(parsed.data.bindings) &&
          (parsed.data.templates
            ? Object.hasOwn(payload, 'documentTemplatePointers') &&
              canonicalize(payload.documentTemplatePointers) ===
                canonicalize(parsed.data.templates.pointers)
            : !Object.hasOwn(payload, 'documentTemplatePointers')),
      )
    ) {
      throw malformedProjection(
        'documents projection has invalid catalog bindings or reader floor',
      );
    }
  }
  const referencesWorkflows = references.some(
    (entry) => isRecord(entry) && entry.familyId === WORKFLOW_PROJECTION_FAMILY,
  );
  if (
    referencesWorkflows !==
    projectionLinks.some(
      ({ familyId }) => familyId === WORKFLOW_PROJECTION_FAMILY,
    )
  ) {
    throw malformedProjection(
      'workflow projection and persisted links disagree',
    );
  }
  if (referencesWorkflows) {
    try {
      const workflow = WorkflowProjectionSchema.parse(
        projectionFor(WORKFLOW_PROJECTION_FAMILY).payload,
      );
      if (
        !workflowServingBindingsMatch(
          workflow,
          surface.requiredRuntimeCapability?.minimumVersion ?? 0,
          whole.operation,
          whole.query,
        )
      )
        throw new Error(
          'workflow projection has an inconsistent reader floor or SDK',
        );
    } catch {
      throw malformedProjection('workflow projection has invalid bindings');
    }
  }
  const declaresRuleProjection = references.some(
    (entry) =>
      isRecord(entry) && entry.familyId === REQUEST_RUNTIME_FORMULA_RULE_FAMILY,
  );
  const hasRuleProjectionLink = projectionLinks.some(
    ({ familyId }) => familyId === REQUEST_RUNTIME_FORMULA_RULE_FAMILY,
  );
  const operationFloor =
    operation.requiredRuntimeCapability?.minimumVersion ?? 0;
  const statedTotal = declaresStatedTotal(declarations.definition);
  const imports = declaresRecordImport(declarations.definition);
  if (
    quantityCatalogProblem(
      declarations.definition as unknown as VersionedNormalizedApplicationPackage,
      whole.operation,
      whole.query,
    )
  )
    throw malformedProjection('Measured entry pins disagree with the release');
  const measured = 'quantityEntries' in declarations.definition;
  const templates = hasRecordTemplateBinding(declarations.definition);
  const expectedBookingFloor = bookingReaderFloor(whole.operation);
  const booking = expectedBookingFloor > 0;
  // ADR-0094: the line-totals readers are the highest floors present.
  const lineTotals = lineTotalsReaderFloors(
    declarations.definition as unknown as VersionedNormalizedApplicationPackage,
  );
  if (!lineTotals)
    throw malformedProjection('line-total declarations do not bind');
  const progress = declaresProgress(declarations.definition);
  if (
    !progressReaderCatalogMatches(
      declarations.definition as unknown as VersionedNormalizedApplicationPackage,
      whole.query,
    ) ||
    !progressCatalogMatches(
      declarations.definition as unknown as VersionedNormalizedApplicationPackage,
      whole.operation,
    )
  )
    throw malformedProjection(
      'Progress operations disagree with their declarations.',
    );
  const openItems = declaresOpenItems(
    declarations.definition as unknown as VersionedNormalizedApplicationPackage,
  );
  // DOCUMENT-POSTING: the document-posting reader tops the ladder, then the
  // open-item reader (OPEN-ITEM-1).
  const custody = declaresCustody(declarations.definition);
  if (
    !custodyCatalogMatches(
      declarations.definition as unknown as VersionedNormalizedApplicationPackage,
      whole.operation,
    )
  )
    throw malformedProjection(
      'The custody operation disagrees with its declaration.',
    );
  const postingDefinition =
    declarations.definition as unknown as VersionedNormalizedApplicationPackage;
  if (
    documentPostingReleaseProblem(
      postingDefinition,
      whole.operation,
      whole.query,
    )
  )
    throw malformedProjection(
      'document-posting operations disagree with the released declarations',
    );
  const documentPosting = hasDocumentPosting(postingDefinition);
  // TAX-2: the document-tax reader tops it, then the line-transition reader
  // (LINE-ROWS-1).
  const documentTaxes = hasDocumentTaxes(declarations.definition);
  // X30: presence from the declaration; above the rule rungs.
  const moveApprovals = declaresMoveApprovals(declarations.definition);
  const capabilityMoves = declaresCapabilityMoves(declarations.definition);
  // Either declaration raises the catalog above the formula readers, even
  // when an otherwise plain release declares no validation rule at all.
  const approvalOrCapabilityMoves =
    moveApprovals ||
    capabilityMoves ||
    declaresTransitionArguments(declarations.definition) ||
    declaresStagedChangeWriter(declarations.definition);
  const lineTransitions =
    lineTransitionGuards(
      declarations.definition as unknown as VersionedNormalizedApplicationPackage,
    ).size > 0;
  if (
    !openItemPostingCatalogMatches(
      declarations.definition as unknown as VersionedNormalizedApplicationPackage,
      whole.operation,
      operationFloor,
    )
  )
    throw malformedProjection(
      'Open item posting disagrees with its declaration.',
    );
  const transitionGuards = hasTransitionGuards(declarations.definition);
  const concurrentFloor = hasBookingExactSet(declarations.definition)
    ? BOOKING_EXACT_SET_OPERATION_READER
    : declaresStagedChangeWriter(declarations.definition)
      ? STAGED_CHANGE_WRITER_OPERATION_READER
      : declaresTransitionArguments(declarations.definition)
        ? DECLARED_MOVE_ARGUMENT_OPERATION_READER
        : declaresMoveArguments(declarations.definition)
          ? MOVE_ARGUMENT_OPERATION_READER
          : capabilityMoves
            ? CAPABILITY_MOVE_OPERATION_READER
            : declaresMoveApprovals(declarations.definition)
              ? MOVE_APPROVAL_OPERATION_READER
              : declaresDatedResolution(declarations.definition)
                ? DATED_RESOLUTION_OPERATION_READER
                : statedTotal
                  ? STATED_TOTAL_OPERATION_READER
                  : progress
                    ? PROGRESS_OPERATION_READER
                    : lineTotals.resolved
                      ? RESOLVED_VALUE_OPERATION_READER
                      : measured
                        ? QUANTITY_ENTRY_OPERATION_READER
                        : custody
                          ? CUSTODY_OPERATION_READER
                          : imports
                            ? RECORD_IMPORT_OPERATION_READER
                            : hasBookingEligibility(whole.operation) ||
                                hasBookingResourceBlocks(whole.operation)
                              ? expectedBookingFloor
                              : hasLineFills(declarations.definition)
                                ? LINE_FILL_OPERATION_READER
                                : lineTotals.aggregateGates
                                  ? FILTERED_AGGREGATE_OPERATION_READER
                                  : lineTotals.dateMaths
                                    ? DATE_MATHS_OPERATION_READER
                                    : hasBookingClasses(whole.operation)
                                      ? BOOKING_CLASS_OPERATION_READER
                                      : transitionGuards
                                        ? TRANSITION_GUARD_OPERATION_READER
                                        : lineTotals.chained
                                          ? DERIVED_CHAIN_OPERATION_READER
                                          : 0;
  const postingMatch = postingReaderMatches(
    declarations.definition,
    concurrentFloor,
    operationFloor,
  );
  if (
    postingMatch !== undefined
      ? !postingMatch
      : documentTaxes
        ? operationFloor !== DOCUMENT_TAX_OPERATION_READER
        : lineTransitions
          ? operationFloor !== LINE_TRANSITION_OPERATION_READER
          : documentPosting
            ? operationFloor !== DOCUMENT_POSTING_OPERATION_READER
            : openItems
              ? operationFloor !== OPEN_ITEM_OPERATION_READER
              : lineTotals.operation
                ? operationFloor !== LINE_TOTALS_OPERATION_READER
                : templates
                  ? operationFloor !== RECORD_TEMPLATE_OPERATION_READER
                  : booking
                    ? operationFloor !== expectedBookingFloor
                    : operationFloor >= BOOKING_OPERATION_READER
  )
    throw malformedProjection(
      'booking operations and the mandatory reader floor disagree',
    );
  const orderActions = declaresOrderActions(declarations.definition);
  const consumesRules = operationConsumesRules({
    transitionGuards,
    lineTransitions,
    otherFeature:
      orderActions ||
      approvalOrCapabilityMoves ||
      statedTotal ||
      progress ||
      imports ||
      custody ||
      measured ||
      hasLineFills(declarations.definition) ||
      documentPosting ||
      openItems ||
      lineTotals.operation ||
      booking ||
      templates,
    operationFloor,
  });
  const queryFloor = query.requiredRuntimeCapability?.minimumVersion ?? 0;
  // The query floor is the HIGHEST catalog feature present: optional
  // read-model dependencies, then booking owner usage, both read from the
  // catalog itself. Above the display rung the floor no longer says whether
  // displays are declared, so the formula projection's own declaration does.
  const usage = hasBookingUsage(whole.query);
  const optionalDependencies = declaresOptionalReadModelDependency(
    isRecord(whole.query) ? whole.query.queries : undefined,
  );
  // The query floor is the highest catalog feature present.
  const catalogQueryFloor = Math.max(
    hasOpenItemAccounts(declarations.definition)
      ? OPEN_ITEM_DETAIL_QUERY_READER
      : 0,
    declaresProgressReader(declarations.definition) ? PROGRESS_QUERY_READER : 0,
    imports ? RECORD_IMPORT_QUERY_READER : 0,
    hasRecordInquiries(whole.query) ? RECORD_INQUIRY_QUERY_READER : 0,
    hasLedgerCostObjects(declarations.definition)
      ? COST_OBJECT_QUERY_READER
      : 0,
    hasLedgerDimensions(declarations.definition)
      ? LEDGER_DIMENSION_QUERY_READER
      : 0,
    hasPostingRules(declarations.definition) ? POSTING_RULE_QUERY_READER : 0,
    declaresRoleReads(declarations.definition) ? ROLE_READS_QUERY_READER : 0,
    lineTotals.filteredAggregates ? FILTERED_AGGREGATE_QUERY_READER : 0,
    lineTotals.nestedAggregates ? NESTED_AGGREGATE_QUERY_READER : 0,
    lineTotals.timeAggregates ? TIME_TOTAL_QUERY_READER : 0,
    lineTotals.madeAggregates ? MADE_TOTAL_QUERY_READER : 0,
    lineTotals.bookedTimes ? BOOKED_TIME_QUERY_READER : 0,
    lineTotals.lineTimeAggregates ? LINE_TIME_TOTAL_QUERY_READER : 0,
    lineTotals.derivedTotals ? DERIVED_TOTAL_QUERY_READER : 0,
    lineTotals.shownFunctions ? FORMULA_FUNCTION_QUERY_READER : 0,
    hasBookingWindow(whole.query) ? BOOKING_WINDOW_QUERY_READER : 0,
    hasBookingAvailability(whole.query)
      ? bookingAvailabilityReaderFloor(whole.operation)
      : 0,
  );
  const featureFloor =
    catalogQueryFloor ||
    (lineTotals.query
      ? ROLLUP_QUERY_READER
      : optionalDependencies
        ? OPTIONAL_DEPENDENCY_QUERY_READER
        : usage
          ? BOOKING_USAGE_QUERY_READER
          : 0);
  if (
    featureFloor
      ? queryFloor !== featureFloor
      : queryFloor >= BOOKING_USAGE_QUERY_READER
  )
    throw malformedProjection(
      'query catalog features and the mandatory query reader floor disagree',
    );
  const earlyFormula =
    queryFloor > CALCULATED_DISPLAY_QUERY_READER &&
    declaresRuleProjection &&
    hasRuleProjectionLink
      ? projectionFor(REQUEST_RUNTIME_FORMULA_RULE_FAMILY)
      : null;
  const consumesDisplays =
    queryFloor === CALCULATED_DISPLAY_QUERY_READER ||
    (isRecord(earlyFormula?.payload) &&
      Object.hasOwn(earlyFormula.payload, 'calculatedFields'));

  const consumesFormula =
    consumesRules ||
    consumesDisplays ||
    formulaDeclaredAboveRuleRungs({
      lineTransitions,
      documentPosting,
      openItems,
      otherFeature:
        orderActions ||
        approvalOrCapabilityMoves ||
        statedTotal ||
        progress ||
        imports ||
        custody ||
        measured ||
        hasLineFills(declarations.definition) ||
        templates ||
        booking ||
        usage ||
        lineTotals.operation ||
        lineTotals.query,
      declaresRuleProjection,
    });
  if (
    declaresRuleProjection !== consumesFormula ||
    hasRuleProjectionLink !== consumesFormula
  ) {
    throw malformedProjection(
      'formula/rule projection and the mandatory reader capabilities disagree',
    );
  }
  const formulaRule = consumesFormula
    ? (earlyFormula ?? projectionFor(REQUEST_RUNTIME_FORMULA_RULE_FAMILY))
    : null;
  if (formulaRule) {
    try {
      const rules = parseFormulaValidationBindings(formulaRule.payload).map(
        ({ rule }) => rule,
      );
      // FLOOR-EQUALITY-AUDIT: a guarded release serves a non-empty rule
      // projection that carries a guard binding, whatever other feature
      // (line transitions, booking, ...) is also declared; otherwise its
      // moves would commit unguarded.
      if (
        transitionGuardBindingMissing({
          definition: declarations.definition,
          rules,
          transitionGuards,
        })
      )
        throw new Error('transition guards have no guard binding');
      if (
        (!statedTotal &&
          !progress &&
          !imports &&
          !custody &&
          !measured &&
          !hasLineFills(declarations.definition) &&
          !lineTransitions &&
          !orderActions &&
          !approvalOrCapabilityMoves &&
          !documentPosting &&
          !openItems &&
          !templates &&
          !booking &&
          !lineTotals.operation &&
          Boolean(rules.length) !== consumesRules) ||
        // X3: a guarded release's floor is the transition-guard reader,
        // which claims every validation reader below it.
        (consumesRules &&
          !transitionGuards &&
          operationFloor !== requiredFormulaValidationOperationReader(rules))
      )
        throw new Error('operation floor does not match bound operands');
      if (
        consumesDisplays ||
        (usage &&
          isRecord(formulaRule.payload) &&
          Object.hasOwn(formulaRule.payload, 'calculatedFields'))
      )
        parseCalculatedDisplayProjection(formulaRule.payload);
      else if (
        isRecord(formulaRule.payload) &&
        Object.hasOwn(formulaRule.payload, 'calculatedFields')
      )
        throw new Error('query floor does not match calculated displays');
    } catch {
      throw malformedProjection('formula/rule projection has invalid bindings');
    }
  }
  const popupProblem = popupBindingsProblem(
    whole.surface,
    surface.requiredRuntimeCapability?.minimumVersion ?? 0,
    whole.operation,
    whole.query,
  );
  if (popupProblem) throw malformedProjection(popupProblem);
  const problem =
    mapBindingsProblem(
      whole.surface,
      surface.requiredRuntimeCapability?.minimumVersion ?? 0,
      whole.query,
      connector?.payload,
    ) ??
    timelineBindingsProblem(
      whole.surface,
      surface.requiredRuntimeCapability?.minimumVersion ?? 0,
      whole.query,
    ) ??
    calendarBindingsProblem(
      whole.surface,
      surface.requiredRuntimeCapability?.minimumVersion ?? 0,
      whole.query,
    ) ??
    boardBindingsProblem(
      whole.surface,
      surface.requiredRuntimeCapability?.minimumVersion ?? 0,
      whole.operation,
      whole.query,
    ) ??
    layoutBindingsProblem(
      whole.surface,
      surface.requiredRuntimeCapability?.minimumVersion ?? 0,
      whole.operation,
      whole.query,
    );
  if (problem) throw malformedProjection(problem);
  const engines = enginesInUse(declarations.definition);
  const refused = neverAnswered(declarations.definition);
  return Object.freeze({
    ...(engines && { engines }),
    ...(refused.length && { neverAnswered: Object.freeze(refused) }),
    environmentId: context.environmentId,
    pointer: Object.freeze({ fence, pointerId: first.pointer_id }),
    projections: Object.freeze({
      agent,
      catalog: projectionFor(REQUEST_RUNTIME_PROJECTION_FAMILIES.catalog),
      ...(formulaRule ? { formulaRule } : {}),
      ...(connector ? { connector } : {}),
      ...(documents ? { documents } : {}),
      operation,
      query,
      surface,
    }),
    release: Object.freeze({
      contentHash: first.release_content_hash,
      releaseId: first.release_id,
    }),
    tenantId: context.tenantId,
  });
}

/**
 * Whether the operation catalog's floor is carried by rule operands alone: no
 * higher feature (a line transition, or any other feature) accounts for it.
 */
export function operationConsumesRules(features: {
  /** X3: a guarded release consumes its rules whatever else rides along. */
  readonly transitionGuards?: boolean;
  readonly lineTransitions: boolean;
  readonly otherFeature: boolean;
  readonly operationFloor: number;
}): boolean {
  // FLOOR-EQUALITY-AUDIT: the feature predicate, never the floor. Once a
  // higher rung (booking classes, date maths) rides along, the floor no longer
  // equals the guard reader, yet the guards still need their rule projection.
  if (features.transitionGuards) return true;
  return (
    !features.lineTransitions &&
    !features.otherFeature &&
    features.operationFloor >= LITERAL_VALIDATION_OPERATION_READER
  );
}

/**
 * Above the rule rungs (line transitions, document posting, open items, line
 * totals, templates, booking) the operation floor no longer says whether rules
 * are declared, so the formula projection's own declaration does: a release
 * with any of these features and a declared rule projection consumes it (an
 * open-item release with a validation rule: OPEN-ITEM-1 s3; a line lifecycle:
 * LINE-ROWS-1).
 */
export function formulaDeclaredAboveRuleRungs(features: {
  readonly lineTransitions: boolean;
  readonly documentPosting: boolean;
  readonly openItems: boolean;
  readonly otherFeature: boolean;
  readonly declaresRuleProjection: boolean;
}): boolean {
  return (
    (features.lineTransitions ||
      features.documentPosting ||
      features.openItems ||
      features.otherFeature) &&
    features.declaresRuleProjection
  );
}

/**
 * FLOOR-EQUALITY-AUDIT: whether a guarded release's served rule projection
 * lacks a guard binding (empty, or no rule bound to a lifecycle move). Decided
 * on the feature alone, never on the floor or on other declared features.
 */
export function transitionGuardBindingMissing(input: {
  readonly definition: unknown;
  readonly rules: readonly Pick<FormulaValidationRule, 'boundOperationIds'>[];
  readonly transitionGuards: boolean;
}): boolean {
  if (!input.transitionGuards) return false;
  const operations = (input.definition as { operations?: unknown } | null)
    ?.operations;
  if (!Array.isArray(operations) || input.rules.length === 0) return true;
  return !input.rules.some((rule) =>
    isTransitionGuard(rule, {
      operations: operations as Parameters<
        typeof isTransitionGuard
      >[1]['operations'],
    }),
  );
}

function validateReleaseManifest(
  row: SnapshotRow,
  manifest: Record<string, unknown>,
): void {
  if (
    manifest.kind !== 'releaseManifest' ||
    manifest.manifestVersion !== RELEASE_MANIFEST_VERSION ||
    manifest.outputProtocolVersion !== OUTPUT_PROTOCOL_VERSION ||
    manifest.outputProtocolVersion !== row.release_output_protocol_version ||
    manifest.compilerVersion !== row.release_compiler_version ||
    manifest.compilerSemanticProfileVersion !==
      row.release_compiler_semantic_profile_version ||
    manifest.completeSnapshot !== true ||
    manifest.policyDecisionDependency !== 'liveCurrentDenyCapable' ||
    manifest.runtimeOverlayEvaluation !== 'forbidden' ||
    !Array.isArray(manifest.projections) ||
    !Array.isArray(manifest.artifactClosure)
  ) {
    throw malformedRelease('release manifest contract is malformed');
  }
}

function validateProjectionManifest(
  familyId: RequestRuntimeProjectionFamily,
  reference: Record<string, unknown>,
  manifest: Record<string, unknown>,
): string {
  const expected = supportedProjectionSchemas[familyId];
  const payloadSchemaVersion = manifest.payloadSchemaVersion;
  if (
    typeof payloadSchemaVersion !== 'string' ||
    !expected.payloadSchemaVersions.some(
      (supported) => supported === payloadSchemaVersion,
    ) ||
    manifest.kind !== 'projectionManifest' ||
    manifest.familyId !== familyId ||
    manifest.instanceId !== reference.instanceId ||
    manifest.manifestVersion !== PROJECTION_MANIFEST_VERSION ||
    manifest.outputProtocolVersion !== OUTPUT_PROTOCOL_VERSION ||
    manifest.chunkingSchemeVersion !== CHUNKING_SCHEME_VERSION ||
    canonicalize(reference) !==
      canonicalize({
        artifactRoot: reference.artifactRoot,
        chunkingSchemeVersion: manifest.chunkingSchemeVersion,
        compatibility: manifest.compatibility,
        familyId: manifest.familyId,
        instanceId: manifest.instanceId,
        logicalScope: manifest.logicalScope,
        manifestVersion: manifest.manifestVersion,
        outputProtocolVersion: manifest.outputProtocolVersion,
        payloadSchemaVersion: manifest.payloadSchemaVersion,
        requiredRuntimeCapability: manifest.requiredRuntimeCapability,
        semanticDigest: manifest.semanticDigest,
      }) ||
    !Array.isArray(manifest.chunks)
  ) {
    throw malformedProjection('projection manifest contract is malformed');
  }
  return payloadSchemaVersion;
}

function pointerAuthorityFromRows(
  context: TrustedRequestContext,
  rows: readonly PointerRow[],
): PointerAuthority {
  const row = rows[0];
  if (!row) {
    throw loadError(
      'ACTIVE_POINTER_MISSING',
      'trusted tenant and environment have no active release pointer',
    );
  }
  if (
    row.tenant_id !== context.tenantId ||
    row.environment_id !== context.environmentId
  ) {
    throw loadError(
      'REQUEST_CONTEXT_MISMATCH',
      'authoritative pointer scope differs from trusted request context',
    );
  }
  if (row.pointer_release_id === null) {
    throw loadError(
      'NULL_ACTIVE_RELEASE',
      'active release pointer has no selected release',
    );
  }
  if (row.release_id === null || row.release_content_hash === null) {
    throw loadError(
      'ACTIVE_RELEASE_NOT_VISIBLE',
      'selected tenant release is missing or invisible in trusted context',
    );
  }
  if (
    row.transition_admission_release_id === row.release_id &&
    row.semantic_admission_release_id !== row.release_id
  ) {
    throw loadError(
      'ACTIVE_RELEASE_NOT_ADMITTED',
      'selected tenant release has no semantic verification admission',
    );
  }
  if (!sha256Pattern.test(row.release_content_hash)) {
    throw malformedRelease(
      'release content hash must be a lowercase SHA-256 digest',
    );
  }
  return {
    environmentId: row.environment_id,
    physicalFence: safeFence(row.physical_fence),
    fence: safeFence(row.fence),
    pointerId: row.pointer_id,
    releaseContentHash: row.release_content_hash,
    releaseId: row.release_id,
    tenantId: row.tenant_id,
  };
}

function assertSnapshotContext(
  context: TrustedRequestContext,
  row: SnapshotRow,
): void {
  if (
    row.tenant_id !== context.tenantId ||
    row.environment_id !== context.environmentId
  ) {
    throw loadError(
      'REQUEST_CONTEXT_MISMATCH',
      'authoritative snapshot scope differs from trusted request context',
    );
  }
}

function definitionMatchesAuthority(
  definition: LoadedRequestRuntimeDefinition,
  authority: PointerAuthority,
): boolean {
  return (
    definition.tenantId === authority.tenantId &&
    definition.environmentId === authority.environmentId &&
    definition.pointer.pointerId === authority.pointerId &&
    definition.pointer.fence === authority.fence &&
    definition.release.releaseId === authority.releaseId &&
    definition.release.contentHash === authority.releaseContentHash
  );
}

function cacheKey(authority: PointerAuthority): string {
  return scopedPointerKey(
    authority.tenantId,
    authority.environmentId,
    authority.pointerId,
  );
}

function scopedPointerKey(
  tenantId: string,
  environmentId: string,
  pointerId: string,
): string {
  return `${tenantId}\0${environmentId}\0${pointerId}`;
}

function addUniqueProjectionLink(
  links: ProjectionLinkRecord[],
  candidate: ProjectionLinkRecord,
): void {
  if (
    !links.some(
      (entry) =>
        entry.familyId === candidate.familyId &&
        entry.instanceId === candidate.instanceId &&
        entry.manifestHash === candidate.manifestHash,
    )
  ) {
    links.push(candidate);
  }
}

function addUniqueChunkLink(
  links: ChunkLinkRecord[],
  candidate: ChunkLinkRecord,
): void {
  if (
    !links.some(
      (entry) =>
        entry.instanceId === candidate.instanceId &&
        entry.chunkId === candidate.chunkId &&
        entry.chunkHash === candidate.chunkHash,
    )
  ) {
    links.push(candidate);
  }
}

function verifyArtifact(
  artifact: ArtifactRecord,
  expectedDomain: string,
  code: 'MALFORMED_RELEASE' | 'MALFORMED_REQUIRED_PROJECTION',
): void {
  if (
    artifact.domainTag !== expectedDomain ||
    artifact.mediaType !== artifactMediaType ||
    !sha256Pattern.test(artifact.contentHash) ||
    artifact.bytes.byteLength === 0 ||
    hashBytes(artifact.domainTag, artifact.bytes) !== artifact.contentHash
  ) {
    throw loadError(code, 'artifact bytes, domain, or digest are invalid');
  }
}

function sameArtifact(left: ArtifactRecord, right: ArtifactRecord): boolean {
  return (
    left.contentHash === right.contentHash &&
    left.domainTag === right.domainTag &&
    left.kind === right.kind &&
    left.mediaType === right.mediaType &&
    Buffer.from(left.bytes).equals(Buffer.from(right.bytes))
  );
}

function decodeCanonicalObject(
  bytes: Uint8Array,
  code: 'MALFORMED_RELEASE' | 'MALFORMED_REQUIRED_PROJECTION',
): Record<string, unknown> {
  const value = decodeCanonicalJson(bytes, code);
  if (!isRecord(value)) {
    throw loadError(code, 'canonical artifact must decode to an object');
  }
  return value;
}

function decodeCanonicalJson(
  bytes: Uint8Array,
  code: 'MALFORMED_RELEASE' | 'MALFORMED_REQUIRED_PROJECTION',
): unknown {
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (
      !Buffer.from(bytes).equals(
        Buffer.from(new TextEncoder().encode(canonicalize(value))),
      )
    ) {
      throw new Error('artifact JSON is not canonical');
    }
    return value;
  } catch (error) {
    if (error instanceof RequestRuntimeViewLoadError) throw error;
    throw loadError(code, 'artifact is not canonical JSON');
  }
}

function freezeJson(value: unknown): ImmutableJsonValue {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (Array.isArray(value)) {
    return Object.freeze(value.map((entry) => freezeJson(entry)));
  }
  if (isRecord(value)) {
    const result: Record<string, ImmutableJsonValue> = {};
    for (const [key, entry] of Object.entries(value)) {
      result[key] = freezeJson(entry);
    }
    return Object.freeze(result);
  }
  throw malformedProjection('projection payload contains a non-JSON value');
}

function hashBytes(domainTag: string, bytes: Uint8Array): string {
  return createHash('sha256')
    .update(domainTag, 'utf8')
    .update(Uint8Array.of(0))
    .update(bytes)
    .digest('hex');
}

function safeFence(value: string): number {
  const fence = Number(value);
  if (!Number.isSafeInteger(fence) || fence < 0) {
    throw malformedRelease('pointer fence is not a nonnegative safe integer');
  }
  return fence;
}

/**
 * Decodes the capability requirement off an untrusted manifest.
 *
 * A MALFORMED requirement is malformed-projection, not unsupported-capability:
 * the two refusals answer different questions, and collapsing them would let a
 * corrupt artifact report itself as a version gap. `unsupportedRuntimeCapability`
 * is then asked only about a well-formed requirement.
 */
function runtimeCapabilityRequirement(
  value: unknown,
): RuntimeCapabilityRequirement {
  if (!isRecord(value)) {
    throw malformedProjection('requiredRuntimeCapability must be an object');
  }
  return Object.freeze({
    capabilityId: requireString(value.capabilityId, 'capabilityId'),
    minimumVersion: requireSafeInteger(value.minimumVersion, 'minimumVersion'),
  });
}

function requireSafeInteger(value: unknown, name: string): number {
  if (!Number.isSafeInteger(value) || Number(value) < 0) {
    throw malformedProjection(`${name} must be a nonnegative safe integer`);
  }
  return Number(value);
}

function requireString(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw malformedProjection(`${name} must not be blank`);
  }
  return value;
}

function requireSha256(value: unknown, name: string): string {
  const text = requireString(value, name);
  if (!sha256Pattern.test(text)) {
    throw malformedProjection(`${name} must be a lowercase SHA-256 digest`);
  }
  return text;
}

function requireArray(value: unknown, name: string): unknown[] {
  if (!Array.isArray(value)) {
    throw malformedProjection(`${name} must be an array`);
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function malformedRelease(message: string): RequestRuntimeViewLoadError {
  return loadError('MALFORMED_RELEASE', message);
}

/** A request may load these workflow bindings only when the surface reader
 * covers all subscribed writers and the granted catalog is the one verified. */
export function workflowServingBindingsMatch(
  workflow: ReturnType<typeof WorkflowProjectionSchema.parse>,
  floor: number,
  operations: unknown,
  queries: unknown,
): boolean {
  return (
    floor >= WORKFLOW_SURFACE_FLOOR &&
    floor >=
      workflowTriggerReaderFloor(
        workflow.workflows.map(({ trigger }) => trigger),
        engineTransitionMoves(operations),
      ) &&
    floor >= workflowGrantReaderFloor(workflow.workflows) &&
    workflow.workflows.every(
      ({ grants, sdkDigest }) =>
        workflowSdkBindingDigest(grants, operations, queries) === sdkDigest,
    )
  );
}

/**
 * The loader's Address agreement (ADR-0080): the connector declaration, its
 * link and the bound consumers agree; the surface floor covers an Address and
 * any map placement; every consumer pins the connector's exact bindings.
 * Null when the release may serve. Each check stands on its own line.
 */
export function addressProjectionRefusal(release: {
  readonly linked: boolean;
  readonly declared: boolean;
  readonly consumerPayloads: readonly unknown[];
  readonly surfaceFloor: number;
  readonly connector: () => unknown;
}): string | null {
  const disagree = 'Address declarations and consumers disagree.';
  const invalid = 'Address bindings or surface floor are invalid.';
  const floor = release.surfaceFloor;
  const bound = release.consumerPayloads.some(
    (payload) => isRecord(payload) && Object.hasOwn(payload, 'addressBindings'),
  );
  if (release.linked !== release.declared) return disagree;
  if (release.declared !== bound) return disagree;
  if (!bound && [ADDRESS_FIELD_READER, ADDRESS_MAP_READER].includes(floor))
    return disagree;
  if (!release.declared) return null;
  const parsed = AddressProjectionSchema.safeParse(release.connector());
  if (!parsed.success) return invalid;
  const required = parsed.data.viewports?.length
    ? MAP_VIEW_READER
    : parsed.data.placements.length
      ? ADDRESS_MAP_READER
      : ADDRESS_FIELD_READER;
  if (floor < required) return invalid;
  const pinned = canonicalize(parsed.data.bindings);
  if (
    !release.consumerPayloads.every(
      (payload) =>
        isRecord(payload) &&
        Object.hasOwn(payload, 'addressBindings') &&
        canonicalize(payload.addressBindings) === pinned,
    )
  )
    return invalid;
  return null;
}

function malformedProjection(message: string): RequestRuntimeViewLoadError {
  return loadError('MALFORMED_REQUIRED_PROJECTION', message);
}

function loadError(
  code: RequestRuntimeViewLoadErrorCode,
  message: string,
): RequestRuntimeViewLoadError {
  return new RequestRuntimeViewLoadError(code, message);
}
