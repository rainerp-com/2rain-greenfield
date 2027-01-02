import { engineSourceIndex } from './engine-sources.js';
import { erasingPartKey } from './erasing-schema.js';
import { linesEditedBy } from './own-lines.js';
import {
  bindOpenItemDetail,
  openItemDetailQueryId,
  openItemAgingQueryId,
} from './open-item-detail.js';
import { reportBindingProblem } from './declared-report.js';
import { normalizeBillingPlan } from './billing-normalization.js';
import { dateTimeConsumerRefusal } from './date-time-field.js';
import { currencyHolderEntity } from './logical-field-bindings.js';
import {
  validateSurfaceCompositions,
  normalizeSurfaceComposition,
} from './surface-composition.js';
import { validateSurfaceLists } from './surface-list.js';
import { validateSurfaceLaunchers } from './surface-launcher.js';
import { validateUniqueScopes } from './unique-scope.js';
import { validateFieldNumbering } from './field-numbering.js';
import { validateSurfaceWorkspaces } from './surface-workspace.js';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { serialize } from 'node:v8';

import { ZodError } from 'zod';

import {
  canonicalize,
  COMPILE_REFERENCE_PATH,
  COMPILE_WORK,
  copyPlainData,
} from './canonicalize.js';
import {
  CANONICALIZATION_PROFILE_VERSION,
  CONTENT_HASH_ALGORITHM,
  IMMUTABLE_DEFAULTS_V0,
  CURRENCY_MINOR_UNITS_V0,
  LATEST_LANGUAGE_VERSION,
  LEGACY_LANGUAGE_VERSION,
  LANGUAGE_VERSION,
  STRUCTURAL_LIMITS_V0,
  SURFACE_SLOTS,
  canonicalLanguageProfileFor,
  languageHasLegalEntityQueryScope,
  languageHasMaterializedStateFields,
  languageHasV3Features,
  type CanonicalLanguageVersion,
  type CanonicalNormalizationProfileVersion,
} from './constants.js';
import {
  CanonicalModelError,
  compareCodeUnits,
  diagnostic,
  type CanonicalDiagnostic,
} from './diagnostics.js';
import { bindCalculatedDisplayField } from './calculated-display-bindings.js';
import { bindLiteralValidation } from './formula-validation-bindings.js';
import {
  MIXED_NODE_VERSION_ISSUE,
  VersionedAuthoredApplicationPackageSchema,
  VersionedNormalizedApplicationPackageSchema,
  type AuthoredApplicationPackage,
  type CanonicalScalar,
  type NormalizedApplicationPackage,
  type QueryParameterReference,
  type V3AuthoredApplicationPackage,
  type V3NormalizedApplicationPackage,
  type V4AuthoredApplicationPackage,
  type V5AuthoredApplicationPackage,
  type V6AuthoredApplicationPackage,
  type V6NormalizedApplicationPackage,
  type V4NormalizedApplicationPackage,
  type VersionedAuthoredApplicationPackage,
  type VersionedNormalizedApplicationPackage,
  type VersionedPredicateExpression,
} from './schemas.js';
import { parseStrictJson } from './strict-json.js';
import { inspectPredicateForExecution } from './predicate-kernel.js';

type CanonicalReference = {
  kind: string;
  schemaVersion: CanonicalLanguageVersion;
  targetId: string;
};

type FieldType =
  VersionedAuthoredApplicationPackage['fields'][number]['fieldType'];
type AggregateNormalizedQuery = Extract<
  VersionedNormalizedApplicationPackage['queries'][number],
  { queryType: 'aggregate' }
>;
/**
 * Narrows the package union, which a predicate on `languageVersion` alone
 * cannot do. v4 carries every v3 family, so both versions answer yes.
 */
function authoredHasV3Families(
  authored: VersionedAuthoredApplicationPackage,
): authored is
  | V3AuthoredApplicationPackage
  | V4AuthoredApplicationPackage
  | V5AuthoredApplicationPackage
  | V6AuthoredApplicationPackage {
  return languageHasV3Features(authored.languageVersion);
}

/**
 * DERIVED from the package's own version, never written by hand. This node is
 * minted by normalization rather than authored, so a literal here is a node
 * version the package did not choose -- and `CANON_VERSION_MIXED` refuses any
 * node whose version disagrees with the envelope. Pinning it to a literal
 * therefore makes every package at a LATER version unnormalizable the moment
 * it carries a legal-entity scope, silently and only for that shape.
 */
type LegalEntityReferenceParameterType = {
  kind: 'legalEntityReferenceParameterType';
  schemaVersion: CanonicalLanguageVersion;
};
type QueryParameterType = FieldType | LegalEntityReferenceParameterType;
type QueryContract = {
  parameterTypes: Map<string, QueryParameterType>;
  resultType?: AggregateNormalizedQuery['aggregate']['resultType'];
};

export function parseAuthoredApplicationPackageJson(
  input: string | Uint8Array,
): VersionedAuthoredApplicationPackage {
  const parsed = parseAuthoredJsonInput(input);
  return parseAuthoredValue(parsed.value);
}

export function parseVersionedAuthoredApplicationPackageJson(
  input: string | Uint8Array,
): VersionedAuthoredApplicationPackage {
  const parsed = parseAuthoredJsonInput(input);
  return parseAuthoredValue(parsed.value);
}

function parseAuthoredJsonInput(input: string | Uint8Array): {
  byteLength: number;
  value: unknown;
} {
  const parsed = parseStrictJson(input);
  if (parsed.byteLength > STRUCTURAL_LIMITS_V0.maximumAuthoredBytes) {
    throw new CanonicalModelError([
      diagnostic(
        'CANON_LIMIT_PACKAGE_BYTES',
        '$',
        `authored package bytes must not exceed ${STRUCTURAL_LIMITS_V0.maximumAuthoredBytes}`,
        'split non-language evidence from the package or reduce authored content',
      ),
    ]);
  }
  return parsed;
}

/**
 * The normalized-package parse runs every check below on each distinct input
 * and is pure in its bytes, so one Customize step (which parses the same
 * candidate in the compiler, in the diff rendering and in admission) pays for
 * it once. Entries are keyed by a SHA-256 of the exact input and confirmed by
 * a full byte comparison against a private copy, so a hit is only ever the
 * same bytes. Refusals are never cached: they re-run and re-throw.
 */
const NORMALIZED_PARSE_CACHE_ENTRIES = 8;
const normalizedParseCache = new Map<
  string,
  {
    readonly input: string | Uint8Array;
    readonly value: VersionedNormalizedApplicationPackage;
  }
>();

export function parseNormalizedApplicationPackageJson(
  input: string | Uint8Array,
): VersionedNormalizedApplicationPackage {
  const key = parseCacheKey(input);
  const hit = normalizedParseCache.get(key);
  if (hit && sameInput(hit.input, input)) {
    normalizedParseCache.delete(key);
    normalizedParseCache.set(key, hit);
    return hit.value;
  }
  const value = parseNormalizedApplicationPackageJsonUncached(input);
  normalizedParseCache.delete(key);
  normalizedParseCache.set(key, {
    input: typeof input === 'string' ? input : input.slice(),
    value,
  });
  while (normalizedParseCache.size > NORMALIZED_PARSE_CACHE_ENTRIES) {
    normalizedParseCache.delete(normalizedParseCache.keys().next().value!);
  }
  return value;
}

function parseCacheKey(input: string | Uint8Array): string {
  return `${typeof input === 'string' ? 's' : 'b'}:${createHash('sha256')
    .update(input)
    .digest('hex')}`;
}

function sameInput(
  cached: string | Uint8Array,
  input: string | Uint8Array,
): boolean {
  if (typeof cached === 'string' || typeof input === 'string')
    return cached === input;
  return (
    cached.byteLength === input.byteLength &&
    Buffer.compare(cached, input) === 0
  );
}

function parseNormalizedApplicationPackageJsonUncached(
  input: string | Uint8Array,
): VersionedNormalizedApplicationPackage {
  COMPILE_WORK.normalizedParses += 1;
  const parsed = parseStrictJson(input);
  if (parsed.byteLength > STRUCTURAL_LIMITS_V0.maximumNormalizedBytes) {
    throw new CanonicalModelError([
      diagnostic(
        'CANON_LIMIT_NORMALIZED_BYTES',
        '$',
        `normalized package bytes must not exceed ${STRUCTURAL_LIMITS_V0.maximumNormalizedBytes}`,
        'split the package or reduce canonical definitions',
      ),
    ]);
  }
  let normalized: VersionedNormalizedApplicationPackage;
  try {
    normalized = VersionedNormalizedApplicationPackageSchema.parse(
      parsed.value,
    );
  } catch (error) {
    if (error instanceof ZodError) throw schemaError(error, parsed.value);
    throw error;
  }
  enforceFamilyBounds(normalized);
  validateSemantics(normalized);
  if (normalized.languageVersion === 'v6')
    validateCalculatedDisplayFields(normalized);
  validateSurfaceCompositions(normalized);
  validateSurfaceWorkspaces(normalized);
  validateSurfaceLists(normalized);
  validateSurfaceLaunchers(normalized);
  validateUniqueScopes(normalized);
  validateFieldNumbering(normalized);
  enforceValueBounds(normalized);
  const frozen = deepFreeze(normalized);
  const text = canonicalize(frozen);
  validateNormalizedDerivation(frozen, text);
  canonicalTexts.set(frozen, text);
  return frozen;
}

/**
 * The canonical text of every normalized package this module returns, by
 * identity. Those packages are deep-frozen, so the text cannot go stale; it
 * is the exact `canonicalize` output, kept so the Customize step and the
 * compiler (which re-canonicalize the package they were just handed) do not
 * walk the whole package again.
 */
const canonicalTexts = new WeakMap<object, string>();

/** CUSTOMIZE-OPEN-1: built here, so deep-frozen and never changed again. */
export function isParsedPackage(value: object): boolean {
  return !COMPILE_REFERENCE_PATH && canonicalTexts.has(value);
}

/** `canonicalize(normalized)`, without re-walking a package built here. */
export function canonicalizeNormalized(
  normalized: VersionedNormalizedApplicationPackage,
): string {
  if (COMPILE_REFERENCE_PATH) return canonicalize(normalized);
  return canonicalTexts.get(normalized) ?? canonicalize(normalized);
}

export function normalizeApplicationPackage(
  input: V6AuthoredApplicationPackage,
): V6NormalizedApplicationPackage;
export function normalizeApplicationPackage(
  input: V3AuthoredApplicationPackage,
): V3NormalizedApplicationPackage;
export function normalizeApplicationPackage(
  input: unknown,
): NormalizedApplicationPackage;
export function normalizeApplicationPackage(
  input: unknown,
): VersionedNormalizedApplicationPackage {
  return normalizeToCanonical(input).normalized;
}

interface NormalizedWithText {
  readonly normalized: VersionedNormalizedApplicationPackage;
  readonly text: string;
}

/**
 * Normalization is pure in the schema-parsed authored package. A Customize
 * replay normalizes the same intermediate package once per later step (a
 * resource-row calendar or a document generation checks the whole model when
 * it applies), so results are remembered by the structured-clone bytes of
 * that parsed package: the exact values and key order. A hit is confirmed by
 * a full byte comparison against a private copy, as the parse cache does, and
 * returns the same deep-frozen package. Refusals are never cached.
 */
const NORMALIZE_CACHE_ENTRIES = 8;
const normalizeCache = new Map<
  string,
  { readonly key: Uint8Array; readonly value: NormalizedWithText }
>();

function normalizeToCanonical(input: unknown): NormalizedWithText {
  const authored = parseAuthoredValue(input);
  if (COMPILE_REFERENCE_PATH) return normalizeParsed(authored);
  const key = serialize(authored);
  const digest = createHash('sha256').update(key).digest('hex');
  const hit = normalizeCache.get(digest);
  if (hit && Buffer.compare(hit.key, key) === 0) {
    normalizeCache.delete(digest);
    normalizeCache.set(digest, hit);
    return hit.value;
  }
  const value = normalizeParsed(authored);
  normalizeCache.delete(digest);
  normalizeCache.set(digest, { key, value });
  while (normalizeCache.size > NORMALIZE_CACHE_ENTRIES)
    normalizeCache.delete(normalizeCache.keys().next().value!);
  return value;
}

function normalizeParsed(
  authored: VersionedAuthoredApplicationPackage,
  /**
   * COMPILE-PERF-3: the caller has proved the canonical text of `authored`
   * is within the authored byte limit (and printable), so the walk that
   * measures it is skipped. Only the derivation check passes this.
   */
  authoredWithinLimit = false,
): NormalizedWithText {
  COMPILE_WORK.normalizations += 1;
  // Byte lengths only: the UTF-8 length of the canonical text, without
  // materializing its bytes (canonical strings are well-formed).
  if (
    !authoredWithinLimit &&
    Buffer.byteLength(canonicalize(authored), 'utf8') >
      STRUCTURAL_LIMITS_V0.maximumAuthoredBytes
  ) {
    throw new CanonicalModelError([
      diagnostic(
        'CANON_LIMIT_PACKAGE_BYTES',
        '$',
        `authored package bytes must not exceed ${STRUCTURAL_LIMITS_V0.maximumAuthoredBytes}`,
        'split non-language evidence from the package or reduce authored content',
        authored.package.packageId,
      ),
    ]);
  }
  enforceFamilyBounds(authored);
  validateAuthoredDerivedStateFields(authored);
  // ADR-0087: an unadmitted consumer of a logical dateTime field refuses by
  // logical type before any scalar-level rule sees its backing instant.
  if (authored.languageVersion === 'v6' && authored.dateTimeFields) {
    const declared = new Set(authored.dateTimeFields.map((d) => d.fieldId));
    const active = new Set(
      authored.fields
        .filter(
          (field) =>
            declared.has(field.fieldId) &&
            (field.lifecycle ?? 'active') === 'active',
        )
        .map((field) => field.fieldId),
    );
    const refusal = dateTimeConsumerRefusal(
      authored as unknown as Record<string, unknown>,
      active,
    );
    if (refusal)
      throw new CanonicalModelError([
        diagnostic(
          'CANON_DATE_TIME_CONSUMER_UNSUPPORTED',
          refusal.path,
          refusal.message,
          'display, sort, enter or require the dateTime field; other uses are capability gaps',
          refusal.subjectId,
        ),
      ]);
  }
  const fieldTypes = new Map(
    authored.fields.map((field) => [field.fieldId, field.fieldType] as const),
  );
  const queryContracts = deriveQueryContracts(authored);
  const roleNarrowings =
    authored.languageVersion === 'v6'
      ? authored.operationRoleNarrowings
      : undefined;

  const normalizedCandidate = {
    ...(authored.languageVersion === 'v6' &&
      authored.staffRoles && {
        staffRoles: authored.staffRoles
          .map((role) => ({
            ...role,
            applicationPermissions:
              role.applicationPermissions === 'all'
                ? ('all' as const)
                : sortedStrings(role.applicationPermissions),
          }))
          .sort((a, b) => compareCodeUnits(a.roleKey, b.roleKey)),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.roleReads && {
        roleReads: authored.roleReads
          .map((entry) => ({
            ...entry,
            ...(entry.hiddenFieldIds && {
              hiddenFieldIds: sortedStrings(entry.hiddenFieldIds),
            }),
            ...(entry.shownFieldIds && {
              shownFieldIds: sortedStrings(entry.shownFieldIds),
            }),
          }))
          .sort((a, b) =>
            compareCodeUnits(
              `${a.roleKey} ${a.entityId}`,
              `${b.roleKey} ${b.entityId}`,
            ),
          ),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.lineFills && {
        lineFills: authored.lineFills
          .map((fill) => ({
            ...fill,
            allowedStates: sortedStrings(fill.allowedStates),
          }))
          .sort((a, b) => compareCodeUnits(a.id, b.id)),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.connectorBindings && {
        connectorBindings: [...authored.connectorBindings].sort((a, b) =>
          compareCodeUnits(a.fieldId, b.fieldId),
        ),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.dateTimeFields && {
        dateTimeFields: [...authored.dateTimeFields].sort((a, b) =>
          compareCodeUnits(a.fieldId, b.fieldId),
        ),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.logicalFields && {
        logicalFields: [...authored.logicalFields].sort((a, b) =>
          compareCodeUnits(a.fieldId, b.fieldId),
        ),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.mapPlacements && {
        mapPlacements: [...authored.mapPlacements].sort((a, b) =>
          compareCodeUnits(a.placementId, b.placementId),
        ),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.billingPlans && {
        billingPlans: authored.billingPlans
          .map(normalizeBillingPlan)
          .map((p) => ({
            ...p,
            components: [...p.components].sort((a, b) =>
              compareCodeUnits(a.id, b.id),
            ),
            slots: [...p.slots].sort((a, b) => compareCodeUnits(a.id, b.id)),
          }))
          .sort(
            (a, b) =>
              compareCodeUnits(a.id, b.id) ||
              compareCodeUnits(a.version, b.version),
          ),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.timeClockRules && {
        timeClockRules: authored.timeClockRules,
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.workflows && {
        workflows: authored.workflows
          .map((workflow) => ({
            ...workflow,
            ...(workflow.wishes && {
              wishes: workflow.wishes
                .map((one) => ({
                  ...one,
                  ...(one.fills && { fills: sortedStrings(one.fills) }),
                }))
                .sort((left, right) => compareCodeUnits(left.act, right.act)),
            }),
            grants: {
              operations: sortedStrings(workflow.grants.operations),
              queries: sortedStrings(workflow.grants.queries),
              ...(workflow.grants.proposes && {
                proposes: sortedStrings(workflow.grants.proposes),
              }),
              ...(workflow.grants.reads && {
                reads: sortedStrings(workflow.grants.reads),
              }),
              // RING-1: sorted already; its schema admits no other order.
              ...(workflow.grants.states && { states: workflow.grants.states }),
              ...(workflow.grants.papers && {
                papers: workflow.grants.papers
                  .map((one) => ({ ...one, fills: sortedStrings(one.fills) }))
                  .sort((left, right) =>
                    compareCodeUnits(left.recordTypeId, right.recordTypeId),
                  ),
              }),
            },
          }))
          .sort((left, right) =>
            compareCodeUnits(left.workflowId, right.workflowId),
          ),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.logicBlocks && {
        logicBlocks: [...authored.logicBlocks].sort((left, right) =>
          compareCodeUnits(left.logicBlockId, right.logicBlockId),
        ),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.documentFields && {
        documentFields: authored.documentFields
          .map((field) =>
            field.type === 'files'
              ? {
                  ...field,
                  allowedCategoryIds: sortedStrings(field.allowedCategoryIds),
                }
              : field,
          )
          .sort((left, right) => compareCodeUnits(left.fieldId, right.fieldId)),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.documentCategories && {
        documentCategories: authored.documentCategories
          .map((category) => ({
            ...category,
            contentTypes: sortedStrings(category.contentTypes),
          }))
          .sort((left, right) =>
            compareCodeUnits(left.categoryId, right.categoryId),
          ),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.documentTemplateRevisions && {
        documentTemplateRevisions: [...authored.documentTemplateRevisions].sort(
          (left, right) => compareCodeUnits(left.revisionId, right.revisionId),
        ),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.customerLinks && {
        customerLinks: authored.customerLinks
          .map((link) => ({
            ...link,
            purpose:
              'disclosedFieldIds' in link.purpose
                ? {
                    ...link.purpose,
                    disclosedFieldIds: sortedStrings(
                      link.purpose.disclosedFieldIds,
                    ),
                  }
                : link.purpose,
          }))
          .sort((a, b) => compareCodeUnits(a.definitionId, b.definitionId)),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.documentTemplatePointers && {
        documentTemplatePointers: [...authored.documentTemplatePointers].sort(
          (left, right) => compareCodeUnits(left.templateId, right.templateId),
        ),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.formulaRules && {
        formulaRules: authored.formulaRules
          .map((rule) => ({
            ...rule,
            boundOperationIds: sortedStrings(rule.boundOperationIds),
            fieldAnchors: sortedStrings(rule.fieldAnchors),
          }))
          .sort((left, right) => compareCodeUnits(left.ruleId, right.ruleId)),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.calculatedDisplayFields && {
        calculatedDisplayFields: authored.calculatedDisplayFields
          .map((field) => ({
            ...field,
            displaySinks: [...field.displaySinks].sort((left, right) =>
              compareCodeUnits(left.surfaceId, right.surfaceId),
            ),
          }))
          .sort((left, right) => compareCodeUnits(left.fieldId, right.fieldId)),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.quantityEntries && {
        quantityEntries: [...authored.quantityEntries].sort((a, b) =>
          compareCodeUnits(a.fieldId, b.fieldId),
        ),
      }),
    // ADR-0094: emitted only when declared, so omission keeps every byte.
    ...(authored.languageVersion === 'v6' &&
      authored.resolvedValues && {
        resolvedValues: [...authored.resolvedValues].sort((a, b) =>
          compareCodeUnits(a.fieldId, b.fieldId),
        ),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.derivedDecimals && {
        derivedDecimals: [...authored.derivedDecimals].sort((left, right) =>
          compareCodeUnits(left.fieldId, right.fieldId),
        ),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.rollups && {
        rollups: [...authored.rollups].sort((left, right) =>
          compareCodeUnits(left.fieldId, right.fieldId),
        ),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.derivedTotals && {
        derivedTotals: [...authored.derivedTotals].sort((left, right) =>
          compareCodeUnits(left.fieldId, right.fieldId),
        ),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.createOnlyFields && {
        createOnlyFields: [...authored.createOnlyFields].sort((left, right) =>
          compareCodeUnits(left.fieldId, right.fieldId),
        ),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.progressMeasures && {
        progressMeasures: [...authored.progressMeasures].sort((a, b) =>
          compareCodeUnits(a.id, b.id),
        ),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.progressLinks && {
        progressLinks: [...authored.progressLinks].sort((a, b) =>
          compareCodeUnits(a.id, b.id),
        ),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.costObjects && {
        costObjects: [...authored.costObjects].sort((a, b) =>
          compareCodeUnits(a.entityId, b.entityId),
        ),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.ledgerDimensions && {
        ledgerDimensions: [...authored.ledgerDimensions].sort((a, b) =>
          compareCodeUnits(a.dimensionId, b.dimensionId),
        ),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.cardCollections && {
        cardCollections: [...authored.cardCollections].sort((a, b) =>
          compareCodeUnits(a.receiptEntityId, b.receiptEntityId),
        ),
      }),
    // OPEN-ITEM-1: emitted only when declared, so omission keeps every byte.
    ...(authored.languageVersion === 'v6' &&
      authored.openItems && {
        openItems: [...authored.openItems].sort((left, right) =>
          compareCodeUnits(left.entityId, right.entityId),
        ),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.openItemPostings && {
        openItemPostings: authored.openItemPostings
          .map((rule) => ({
            ...rule,
            counterRole: {
              ...rule.counterRole,
              allowedRoleIds: [...rule.counterRole.allowedRoleIds].sort(
                compareCodeUnits,
              ),
            },
          }))
          .sort((a, b) => compareCodeUnits(a.id, b.id)),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.openItemApplications && {
        openItemApplications: [...authored.openItemApplications].sort(
          (left, right) => compareCodeUnits(left.entityId, right.entityId),
        ),
      }),
    // TAX-2: emitted only when declared, so omission keeps every byte.
    ...(authored.languageVersion === 'v6' &&
      authored.documentTaxes && {
        documentTaxes: [...authored.documentTaxes].sort((left, right) =>
          compareCodeUnits(left.entityId, right.entityId),
        ),
      }),
    // P2P-1: emitted only when declared, so omission keeps every byte.
    ...(authored.languageVersion === 'v6' &&
      authored.documentMatches && {
        documentMatches: [...authored.documentMatches].sort((left, right) =>
          compareCodeUnits(left.matchId, right.matchId),
        ),
      }),
    // X5-DOCGEN: emitted only when declared, so omission keeps every byte.
    ...(authored.languageVersion === 'v6' &&
      authored.documentGenerations && {
        documentGenerations: [...authored.documentGenerations].sort(
          (left, right) =>
            compareCodeUnits(left.operationId, right.operationId),
        ),
      }),
    // SERVICE-DUE-1: emitted only when declared, so omission keeps every byte.
    ...(authored.languageVersion === 'v6' &&
      authored.meterReadings && {
        meterReadings: [...authored.meterReadings].sort((left, right) =>
          compareCodeUnits(left.id, right.id),
        ),
      }),
    ...(authored.languageVersion === 'v6' &&
      authored.dueRules && {
        dueRules: authored.dueRules
          .map((rule) => ({
            ...rule,
            done: {
              ...rule.done,
              stateIds: sortedStrings(rule.done.stateIds),
            },
          }))
          .sort((left, right) => compareCodeUnits(left.id, right.id)),
      }),
    // BUDGET-CHARTS-1: emitted only when declared; omission keeps every byte.
    ...(authored.languageVersion === 'v6' &&
      authored.companyBudget && { companyBudget: authored.companyBudget }),
    // PRICES-HOME-1: emitted only when declared, so omission keeps every byte.
    ...(authored.languageVersion === 'v6' &&
      authored.catalogPricing && { catalogPricing: authored.catalogPricing }),
    // BOOKS-MONTH-1: emitted only when declared, so omission keeps every byte.
    ...(authored.languageVersion === 'v6' &&
      authored.monthlyBooks && {
        monthlyBooks: [...authored.monthlyBooks].sort((left, right) =>
          compareCodeUnits(
            `${left.part} ${left.entityId}`,
            `${right.part} ${right.entityId}`,
          ),
        ),
      }),
    // ACCRUE-1: emitted only when declared, so omission keeps every byte.
    ...(authored.languageVersion === 'v6' &&
      authored.noBillYetRules && {
        noBillYetRules: [...authored.noBillYetRules].sort((left, right) =>
          compareCodeUnits(left.id, right.id),
        ),
      }),
    // BOOKS-PARTS-1: emitted only when declared, so omission keeps every byte.
    ...(authored.languageVersion === 'v6' &&
      authored.placedThings && {
        placedThings: [...authored.placedThings].sort(compareCodeUnits),
      }),
    // PARTS-1: emitted only when something is away, so that a design that never
    // had a part away and one that has it back are the same bytes.
    ...(authored.languageVersion === 'v6' &&
      authored.partsAway?.length && {
        partsAway: [...authored.partsAway]
          .sort((left, right) => compareCodeUnits(left.partId, right.partId))
          .map((part) => ({
            ...part,
            boxes: [...part.boxes].sort((left, right) =>
              compareCodeUnits(
                'fieldId' in left ? left.fieldId : left.relationId,
                'fieldId' in right ? right.fieldId : right.relationId,
              ),
            ),
            choices: [...part.choices].sort((left, right) =>
              compareCodeUnits(left.optionId, right.optionId),
            ),
          })),
      }),
    // BOOKS-START-1: emitted only when declared, so omission keeps every byte.
    // Questions, rows and steps stand in the company's own order.
    ...(authored.languageVersion === 'v6' &&
      authored.readySets && {
        readySets: [...authored.readySets].sort((left, right) =>
          compareCodeUnits(left.setId, right.setId),
        ),
      }),
    // INTERCO-BILL-1: emitted only when declared, so omission keeps every byte.
    ...(authored.languageVersion === 'v6' &&
      authored.ownCompanyBills && {
        ownCompanyBills: authored.ownCompanyBills
          .map((one) => ({
            ...one,
            copies: [...one.copies].sort((left, right) =>
              compareCodeUnits(left.to, right.to),
            ),
          }))
          .sort((left, right) =>
            compareCodeUnits(left.invoiceEntityId, right.invoiceEntityId),
          ),
      }),
    // SMALL-GAPS-271: emitted only when declared, so omission keeps every byte.
    ...(authored.languageVersion === 'v6' &&
      authored.orderedCosts && {
        orderedCosts: authored.orderedCosts
          .map((cost) => ({
            ...cost,
            stateIds: sortedStrings(cost.stateIds),
            ...(cost.quantity && {
              quantity: {
                ...cost.quantity,
                billed: [...cost.quantity.billed].sort((left, right) =>
                  compareCodeUnits(left.fieldId, right.fieldId),
                ),
              },
            }),
          }))
          .sort((left, right) =>
            compareCodeUnits(left.relationId, right.relationId),
          ),
      }),
    // FIRST-PAGE-1: emitted only when declared; the order of the parts is the
    // company's own and stays.
    ...(authored.languageVersion === 'v6' &&
      authored.firstPages && {
        firstPages: [...authored.firstPages].sort((left, right) =>
          compareCodeUnits(left.roleKey, right.roleKey),
        ),
      }),
    // PAGES-1: likewise; the parts keep the company's order.
    ...(authored.languageVersion === 'v6' &&
      authored.ownPages && {
        ownPages: [...authored.ownPages].sort((left, right) =>
          compareCodeUnits(left.pageId, right.pageId),
        ),
      }),
    // OUTSIDE-1: emitted only when declared; the fields keep the order they are
    // shown in, the stages have none.
    ...(authored.languageVersion === 'v6' &&
      authored.outsideViews && {
        outsideViews: authored.outsideViews
          .map((view) => ({
            ...view,
            ...(view.stateIds && { stateIds: sortedStrings(view.stateIds) }),
            ...(view.narrowBy && { narrowBy: sortedStrings(view.narrowBy) }),
          }))
          .sort((left, right) => compareCodeUnits(left.viewId, right.viewId)),
      }),
    // The parts of a page keep their order.
    ...(authored.languageVersion === 'v6' &&
      authored.outsidePages && {
        outsidePages: [...authored.outsidePages].sort((left, right) =>
          compareCodeUnits(left.pageId, right.pageId),
        ),
      }),
    // OUTSIDE-1-C6: the fields of a form keep their order too.
    ...(authored.languageVersion === 'v6' &&
      authored.outsideForms && {
        outsideForms: [...authored.outsideForms].sort((left, right) =>
          compareCodeUnits(left.formId, right.formId),
        ),
      }),
    // ARRANGE-MENU-1: emitted only when declared, in the company's order.
    ...(authored.languageVersion === 'v6' &&
      authored.ownMenu && { ownMenu: authored.ownMenu }),
    // MENU-COUNT-1: emitted only when declared.
    ...(authored.languageVersion === 'v6' &&
      authored.menuCounts && {
        menuCounts: [...authored.menuCounts].sort((left, right) =>
          compareCodeUnits(left.entry, right.entry),
        ),
      }),
    // OUTSIDE-1, E: likewise; what goes and the stages have no order.
    ...(authored.languageVersion === 'v6' &&
      authored.erasings && {
        erasings: authored.erasings
          .map((rule) => ({
            ...rule,
            parts: [...rule.parts].sort((left, right) =>
              compareCodeUnits(erasingPartKey(left), erasingPartKey(right)),
            ),
            ...(rule.stages?.kind === 'named' && {
              stages: {
                kind: 'named' as const,
                stateIds: sortedStrings(rule.stages.stateIds),
              },
            }),
          }))
          .sort((left, right) =>
            compareCodeUnits(left.erasingId, right.erasingId),
          ),
      }),
    // SCREENS-UPGRADE-1: emitted only when declared.
    ...(authored.languageVersion === 'v6' &&
      authored.companyLook && { companyLook: { ...authored.companyLook } }),
    ...(authored.languageVersion === 'v6' &&
      authored.stepDeadlines && {
        stepDeadlines: [...authored.stepDeadlines].sort(
          (left, right) =>
            compareCodeUnits(left.entityId, right.entityId) ||
            compareCodeUnits(left.stateId, right.stateId),
        ),
      }),
    // ROUTES-3: emitted only when declared; the limits keep the company's order.
    ...(authored.languageVersion === 'v6' &&
      authored.placePlans && {
        placePlans: [...authored.placePlans].sort((left, right) =>
          compareCodeUnits(left.entityId, right.entityId),
        ),
      }),
    // HISTORY-1: emitted only when declared, so omission keeps every byte.
    ...(authored.languageVersion === 'v6' &&
      authored.changeHistories && {
        changeHistories: [...authored.changeHistories].sort((left, right) =>
          compareCodeUnits(left.entityId, right.entityId),
        ),
      }),
    // GOING-OUT-1: the same.
    ...(authored.languageVersion === 'v6' &&
      authored.farDates && {
        farDates: [...authored.farDates].sort((left, right) =>
          compareCodeUnits(left.entityId, right.entityId),
        ),
      }),
    // BANK-MATCH-1: the same.
    ...(authored.languageVersion === 'v6' &&
      authored.amountMatching && {
        amountMatching: [...authored.amountMatching].sort((left, right) =>
          compareCodeUnits(left.account ?? '', right.account ?? ''),
        ),
      }),
    // BANK-RULES-1: the same.
    ...(authored.languageVersion === 'v6' &&
      authored.rowRules && {
        rowRules: [...authored.rowRules].sort((left, right) =>
          compareCodeUnits(left.ruleId, right.ruleId),
        ),
      }),
    // ASKED-SHORT-1: the same.
    ...(authored.languageVersion === 'v6' &&
      authored.askedShort && {
        askedShort: [...authored.askedShort].sort((left, right) =>
          compareCodeUnits(left.entityId, right.entityId),
        ),
      }),
    // BILL-FIRST-1: the same.
    ...(authored.languageVersion === 'v6' &&
      authored.stockBack && {
        stockBack: [...authored.stockBack].sort((left, right) =>
          compareCodeUnits(left.entityId, right.entityId),
        ),
      }),
    // IMPORT-FILE-1: emitted only when declared.
    ...(authored.languageVersion === 'v6' &&
      authored.fileImports && {
        fileImports: [...authored.fileImports].sort(
          (left, right) =>
            compareCodeUnits(left.entityId, right.entityId) ||
            compareCodeUnits(left.id ?? '', right.id ?? ''),
        ),
      }),
    // SCAN-1: emitted only when declared.
    ...(authored.languageVersion === 'v6' &&
      authored.recordCodes && {
        recordCodes: [...authored.recordCodes].sort((left, right) =>
          compareCodeUnits(left.entityId, right.entityId),
        ),
      }),
    // EXPLAIN-1: emitted only when declared.
    ...(authored.languageVersion === 'v6' &&
      authored.oddRules && {
        oddRules: [...authored.oddRules].sort((left, right) =>
          compareCodeUnits(left.id, right.id),
        ),
      }),
    // COPY-RECORD-1: emitted only when declared; what goes along is a set.
    ...(authored.languageVersion === 'v6' &&
      authored.recordCopies && {
        recordCopies: authored.recordCopies
          .map((copy) => ({ ...copy, along: sortedStrings(copy.along) }))
          .sort((left, right) => compareCodeUnits(left.id, right.id)),
      }),
    // PARTNER-CODES-1: emitted only when declared.
    ...(authored.languageVersion === 'v6' &&
      authored.partnerCodes && {
        partnerCodes: [...authored.partnerCodes].sort((left, right) =>
          compareCodeUnits(left.entityId, right.entityId),
        ),
      }),
    // OTHER-NAMES-1: emitted only when declared.
    ...(authored.languageVersion === 'v6' &&
      authored.otherNames && {
        otherNames: [...authored.otherNames].sort((left, right) =>
          compareCodeUnits(left.entityId, right.entityId),
        ),
      }),
    // RECORD-TREE-1: emitted only when declared.
    ...(authored.languageVersion === 'v6' &&
      authored.recordTrees && {
        recordTrees: authored.recordTrees
          .map((tree) => ({ ...tree, links: sortedStrings(tree.links) }))
          .sort((left, right) => compareCodeUnits(left.treeId, right.treeId)),
      }),
    // NEW-BESIDE-1: emitted only when declared.
    ...(authored.languageVersion === 'v6' &&
      authored.newBeside && {
        newBeside: authored.newBeside
          .map((one) => ({
            ...one,
            asks: sortedStrings(one.asks),
            ...(one.at && { at: sortedStrings(one.at) }),
          }))
          .sort((left, right) =>
            compareCodeUnits(left.entityId, right.entityId),
          ),
      }),
    // CLOSE-LIST-1: emitted only when declared; the lists of a press keep the
    // order they were put in, which is the one a person reads them in.
    ...(authored.languageVersion === 'v6' &&
      authored.readyBefore && {
        readyBefore: [...authored.readyBefore].sort((left, right) =>
          compareCodeUnits(left.operationId, right.operationId),
        ),
      }),
    // RECORD-FOLLOWS-1: emitted only when declared.
    ...(authored.languageVersion === 'v6' &&
      authored.recordFollowers && {
        recordFollowers: authored.recordFollowers
          .map((follower) => ({
            ...follower,
            ...(follower.stateIds && {
              stateIds: sortedStrings(follower.stateIds),
            }),
            ...(follower.above && {
              above: {
                ...follower.above,
                stateIds: sortedStrings(follower.above.stateIds),
              },
            }),
          }))
          .sort((left, right) =>
            compareCodeUnits(left.operationId, right.operationId),
          ),
      }),
    // SEND-MAIL-1: emitted only when declared, so omission keeps every byte.
    ...(authored.languageVersion === 'v6' &&
      authored.documentEmails && {
        documentEmails: authored.documentEmails
          .map((email) => ({
            ...email,
            ...(email.final && {
              final: {
                ...email.final,
                stateIds: sortedStrings(email.final.stateIds),
              },
            }),
          }))
          .sort((left, right) =>
            compareCodeUnits(left.entityId, right.entityId),
          ),
      }),
    // POSTING-RULES-1: emitted only when declared, so omission keeps every byte.
    ...(authored.languageVersion === 'v6' &&
      authored.postingRules && {
        postingRules: [...authored.postingRules].sort((left, right) =>
          compareCodeUnits(left.ruleId, right.ruleId),
        ),
      }),
    ...(roleNarrowings && {
      operationRoleNarrowings: [...roleNarrowings].sort((left, right) => {
        const a = `${left.operationId}/${left.roleKey}`;
        const b = `${right.operationId}/${right.roleKey}`;
        return a < b ? -1 : a > b ? 1 : 0;
      }),
    }),
    assertions: authored.assertions.map((entry) => ({
      ...entry,
      evidenceKinds: sortedStrings(entry.evidenceKinds),
      lifecycle: entry.lifecycle ?? IMMUTABLE_DEFAULTS_V0.lifecycle,
    })),
    canonicalizationProfileVersion: CANONICALIZATION_PROFILE_VERSION,
    capabilityRequirements: authored.capabilityRequirements.map((entry) => ({
      ...entry,
      declaredEffects: sortedStrings(entry.declaredEffects),
      lifecycle: entry.lifecycle ?? IMMUTABLE_DEFAULTS_V0.lifecycle,
      requiredProjections: sortedStrings(entry.requiredProjections),
    })),
    ...(authoredHasV3Families(authored)
      ? {
          impactAnalyses: authored.impactAnalyses,
        }
      : {}),
    entities: authored.entities.map((entry) => ({
      ...entry,
      lifecycle: entry.lifecycle ?? IMMUTABLE_DEFAULTS_V0.lifecycle,
    })),
    fields: authored.fields.map((entry) => ({
      ...entry,
      fieldType:
        entry.fieldType.kind === 'enumFieldType'
          ? {
              ...entry.fieldType,
              options: sortByOrderAndId(entry.fieldType.options, 'optionId'),
            }
          : entry.fieldType,
      lifecycle: entry.lifecycle ?? IMMUTABLE_DEFAULTS_V0.lifecycle,
      presence: entry.presence ?? IMMUTABLE_DEFAULTS_V0.presence,
      reportable: entry.reportable ?? IMMUTABLE_DEFAULTS_V0.reportable,
      searchable: entry.searchable ?? IMMUTABLE_DEFAULTS_V0.searchable,
    })),
    hashAlgorithm: CONTENT_HASH_ALGORITHM,
    kind: authored.kind,
    languageVersion: authored.languageVersion,
    modules: authored.modules.map((entry) => ({
      ...entry,
      lifecycle: entry.lifecycle ?? IMMUTABLE_DEFAULTS_V0.lifecycle,
    })),
    normalizationProfileVersion: normalizationProfileFor(
      authored.languageVersion,
    ),
    operations: authored.operations.map((entry) =>
      languageHasV3Features(authored.languageVersion)
        ? {
            ...entry,
            lifecycle: entry.lifecycle ?? IMMUTABLE_DEFAULTS_V0.lifecycle,
            precondition: normalizePredicate(
              (entry as V3AuthoredApplicationPackage['operations'][number])
                .precondition ?? defaultPredicate(authored.languageVersion),
              1,
              fieldTypes,
            ),
          }
        : {
            ...entry,
            lifecycle: entry.lifecycle ?? IMMUTABLE_DEFAULTS_V0.lifecycle,
            precondition: normalizePredicate(
              (entry as AuthoredApplicationPackage['operations'][number])
                .precondition ?? defaultPredicate(authored.languageVersion),
              1,
              fieldTypes,
            ),
          },
    ),
    package: {
      ...authored.package,
      lifecycle: authored.package.lifecycle ?? IMMUTABLE_DEFAULTS_V0.lifecycle,
    },
    permissions: authored.permissions.map((entry) => ({
      ...entry,
      lifecycle: entry.lifecycle ?? IMMUTABLE_DEFAULTS_V0.lifecycle,
    })),
    queries: authored.queries.map((entry) => {
      if (entry.queryType === 'aggregate') {
        const contract = queryContracts.get(entry.queryId)!;
        return {
          ...entry,
          aggregate: {
            ...entry.aggregate,
            resultType: contract.resultType,
          },
          filter: normalizePredicate(
            entry.filter ?? defaultPredicate(authored.languageVersion),
            1,
            fieldTypes,
          ),
          lifecycle: entry.lifecycle ?? IMMUTABLE_DEFAULTS_V0.lifecycle,
          parameters: sortByOrderAndId(
            entry.parameters.map((parameter) => ({
              ...parameter,
              parameterType: contract.parameterTypes.get(
                parameter.parameterId,
              )!,
            })),
            'parameterId',
          ),
        };
      }
      if (languageHasV3Features(authored.languageVersion)) {
        const v3Entry = entry as Extract<
          V3AuthoredApplicationPackage['queries'][number],
          { queryType: 'get' | 'list' | 'resolve' | 'search' }
        >;
        const rowContract = queryContracts.get(v3Entry.queryId);
        return {
          ...v3Entry,
          filter: normalizePredicate(
            v3Entry.filter ?? defaultPredicate(authored.languageVersion),
            1,
            fieldTypes,
          ),
          lifecycle: v3Entry.lifecycle ?? IMMUTABLE_DEFAULTS_V0.lifecycle,
          // v4 row queries always carry the collection, empty when the query
          // declares no operand, so the normalized shape is closed rather than
          // conditionally present.
          ...(languageHasLegalEntityQueryScope(authored.languageVersion)
            ? {
                parameters: sortByOrderAndId(
                  authoredRowParameters(v3Entry).map((parameter) => ({
                    ...parameter,
                    parameterType: rowContract!.parameterTypes.get(
                      parameter.parameterId,
                    )!,
                  })),
                  'parameterId',
                ),
              }
            : {}),
          resolveMatchKeys: sortByOrderAndId(
            v3Entry.resolveMatchKeys ?? [],
            'matchKeyId',
          ),
          selections: sortByOrderAndId(v3Entry.selections, 'selectionId'),
        };
      }
      return {
        ...entry,
        filter: normalizePredicate(
          entry.filter ?? defaultPredicate(authored.languageVersion),
          1,
          fieldTypes,
        ),
        lifecycle: entry.lifecycle ?? IMMUTABLE_DEFAULTS_V0.lifecycle,
        ...(entry.resolveMatchKeys !== undefined ||
        languageHasV2Features(authored.languageVersion)
          ? {
              resolveMatchKeys: sortByOrderAndId(
                entry.resolveMatchKeys ?? [],
                'matchKeyId',
              ),
            }
          : {}),
        selections: sortByOrderAndId(entry.selections, 'selectionId'),
      };
    }),
    relations: authored.relations.map((entry) => ({
      ...entry,
      joinEligibility:
        entry.joinEligibility ?? IMMUTABLE_DEFAULTS_V0.relationJoinEligibility,
      lifecycle: entry.lifecycle ?? IMMUTABLE_DEFAULTS_V0.lifecycle,
      required: entry.required ?? IMMUTABLE_DEFAULTS_V0.relationRequired,
    })),
    schemaVersion: authored.schemaVersion,
    stateMachines: authored.stateMachines.map((entry) => ({
      ...entry,
      lifecycle: entry.lifecycle ?? IMMUTABLE_DEFAULTS_V0.lifecycle,
      stateField: derivedStateField(entry.machineId, authored.languageVersion),
      states: sortByOrderAndId(
        entry.states.map((state) => ({
          ...state,
          terminal: state.terminal ?? IMMUTABLE_DEFAULTS_V0.terminal,
        })),
        'stateId',
      ),
      transitions: sortByOrderAndId(entry.transitions, 'transitionId'),
    })),
    storageMappings: authored.storageMappings.map((entry) => ({
      ...entry,
      lifecycle: entry.lifecycle ?? IMMUTABLE_DEFAULTS_V0.lifecycle,
      ...(authored.languageVersion !== LEGACY_LANGUAGE_VERSION
        ? { storageClass: entry.storageClass ?? null }
        : {}),
    })),
    surfaces: authored.surfaces.map((entry) => ({
      ...entry,
      ...('composition' in entry && entry.composition
        ? { composition: normalizeSurfaceComposition(entry.composition) }
        : {}),
      lifecycle: entry.lifecycle ?? IMMUTABLE_DEFAULTS_V0.lifecycle,
      slots: sortByOrderAndId(entry.slots, 'slotId'),
      statusRoles: sortedStrings(entry.statusRoles),
    })),
  };

  /**
   * A state machine MATERIALIZES its state field as an ordinary enumeration
   * field on its entity, whose options are the machine's states
   * ([ADR-0050](../../../docs/decisions/ADR-0050-the-record-transition-carrier.md)).
   * A document therefore has exactly ONE state, addressable by a predicate,
   * selectable by a query, and written only by a transition.
   *
   * **The placement is forced, not chosen.** Three compiler guards refuse every
   * alternative, each for its own reason: deriving it in a projection fails
   * `COMPILER_PROJECTION_INVARIANT_FAILED`, because every projection must agree
   * with the normalized model; emitting it alongside the retired
   * `derivedStateField` fails `COMPILER_PHYSICAL_NAME_REUSE_INCOMPATIBLE`; and
   * leaving the machine a second owner of the identity fails
   * `COMPILER_SYMBOL_DUPLICATE`.
   *
   * **Gated at v5, and that gate is what keeps the cut free.** Materializing
   * changes normalized bytes, which ADR-0047 §7 names as the boundary that owes
   * a language cut. Below v5 the machine keeps its parallel `derivedStateField`
   * and normalizes byte-for-byte as before, so every recorded release root
   * still reproduces.
   *
   * The `alreadyMaterialized` guard is load-bearing rather than defensive:
   * normalization is applied to already-normalized packages on the canonical
   * round-trip, and without it the second pass mints a duplicate identity.
   */
  const materializedStateFields = languageHasMaterializedStateFields(
    authored.languageVersion,
  )
    ? materializeStateFields(normalizedCandidate)
    : [];

  const sortedCandidate = {
    ...normalizedCandidate,
    assertions: sortById(normalizedCandidate.assertions, 'assertionId'),
    capabilityRequirements: sortById(
      normalizedCandidate.capabilityRequirements,
      'capabilityId',
    ),
    ...(languageHasV3Features(authored.languageVersion)
      ? {
          impactAnalyses: normalizedCandidate.impactAnalyses,
        }
      : {}),
    entities: sortByOwnerOrderAndId(
      normalizedCandidate.entities,
      (entry) => entry.module.targetId,
      'entityId',
    ),
    fields: sortByOwnerOrderAndId(
      [...normalizedCandidate.fields, ...materializedStateFields],
      (entry) => entry.entity.targetId,
      'fieldId',
    ),
    modules: sortByOrderAndId(normalizedCandidate.modules, 'moduleId'),
    operations: sortById(normalizedCandidate.operations, 'operationId'),
    permissions: sortById(normalizedCandidate.permissions, 'permissionId'),
    queries: sortById(normalizedCandidate.queries, 'queryId'),
    relations: sortByOwnerOrderAndId(
      normalizedCandidate.relations,
      (entry) => entry.sourceEntity.targetId,
      'relationId',
    ),
    stateMachines: sortById(normalizedCandidate.stateMachines, 'machineId'),
    storageMappings: sortById(
      normalizedCandidate.storageMappings,
      'storageMappingId',
    ),
    surfaces: sortById(normalizedCandidate.surfaces, 'surfaceId'),
  };

  let normalized: VersionedNormalizedApplicationPackage;
  try {
    normalized =
      VersionedNormalizedApplicationPackageSchema.parse(sortedCandidate);
  } catch (error) {
    if (error instanceof ZodError) throw schemaError(error, sortedCandidate);
    throw error;
  }
  validateSemantics(normalized);
  if (normalized.languageVersion === 'v6' && normalized.formulaRules) {
    const seenRuleIds = new Set<string>();
    for (const [index, rule] of normalized.formulaRules.entries()) {
      const bound = bindLiteralValidation(rule, normalized);
      if (seenRuleIds.has(rule.ruleId) || bound.status === 'refused') {
        throw new CanonicalModelError([
          diagnostic(
            'CANON_VALIDATION_BINDING_UNSUPPORTED',
            `$.formulaRules[${index}]`,
            bound.status === 'refused'
              ? bound.message
              : 'A validation rule ID must be unique.',
            'Bind the rule to supported fields and operations with a distinct rule ID.',
            rule.ruleId,
          ),
        ]);
      }
      seenRuleIds.add(rule.ruleId);
    }
  }
  if (
    normalized.languageVersion === 'v6' &&
    normalized.operationRoleNarrowings
  ) {
    const active = new Set(
      normalized.operations
        .filter((operation) => operation.lifecycle === 'active')
        .map((operation) => operation.operationId),
    );
    const seen = new Set<string>();
    for (const {
      operationId,
      roleKey,
      own,
    } of normalized.operationRoleNarrowings) {
      const key = `${operationId}/${roleKey}`;
      if (own && linesEditedBy(normalized, operationId) === null)
        throw new CanonicalModelError([
          diagnostic(
            'CANON_SCHEMA_INVALID',
            '$.operationRoleNarrowings',
            'a role is held to its own lines on the action that edits them',
            'name the action that edits the lines of a table',
            operationId,
          ),
        ]);
      if (!active.has(operationId) || seen.has(key)) {
        throw new CanonicalModelError([
          diagnostic(
            'CANON_SCHEMA_INVALID',
            '$.operationRoleNarrowings',
            'an operation restriction names an active operation once per role',
            'use one restriction for each active operation and role',
            operationId,
          ),
        ]);
      }
      seen.add(key);
    }
  }
  if (normalized.languageVersion === 'v6')
    validateCalculatedDisplayFields(normalized);
  validateSurfaceCompositions(normalized);
  validateSurfaceWorkspaces(normalized);
  validateSurfaceLists(normalized);
  validateSurfaceLaunchers(normalized);
  validateUniqueScopes(normalized);
  validateFieldNumbering(normalized);
  enforceValueBounds(normalized);
  const text = canonicalize(normalized);
  if (
    Buffer.byteLength(text, 'utf8') >
    STRUCTURAL_LIMITS_V0.maximumNormalizedBytes
  ) {
    throw new CanonicalModelError([
      diagnostic(
        'CANON_LIMIT_NORMALIZED_BYTES',
        '$',
        `normalized package bytes must not exceed ${STRUCTURAL_LIMITS_V0.maximumNormalizedBytes}`,
        'split the package or reduce canonical definitions',
        normalized.package.packageId,
      ),
    ]);
  }
  const frozen = deepFreeze(normalized);
  canonicalTexts.set(frozen, text);
  return { normalized: frozen, text };
}

export function canonicalAuthoredProjection(
  normalized: V3NormalizedApplicationPackage,
): V3AuthoredApplicationPackage;
export function canonicalAuthoredProjection(
  normalized: V4NormalizedApplicationPackage,
): V4AuthoredApplicationPackage;
export function canonicalAuthoredProjection(
  normalized: NormalizedApplicationPackage,
): AuthoredApplicationPackage;
// Callers holding an unnarrowed package need an overload of their own, or they
// are forced into a dead `languageVersion === 'v3' ? x : x` ternary that breaks
// the moment a version is appended. Two call sites had exactly that.
export function canonicalAuthoredProjection(
  normalized: VersionedNormalizedApplicationPackage,
): VersionedAuthoredApplicationPackage;
export function canonicalAuthoredProjection(
  normalized: VersionedNormalizedApplicationPackage,
): VersionedAuthoredApplicationPackage {
  VersionedNormalizedApplicationPackageSchema.parse(normalized);
  return parseAuthoredValue(authoredProjectionOf(normalized));
}

/**
 * The authored projection before its schema parse, for a package that has
 * already passed the normalized schema.
 */
function authoredProjectionOf(
  normalized: VersionedNormalizedApplicationPackage,
): Record<string, unknown> {
  const projected = (COMPILE_REFERENCE_PATH
    ? structuredClone(normalized)
    : copyPlainData(normalized)) as unknown as Record<string, unknown>;
  delete projected.canonicalizationProfileVersion;
  delete projected.hashAlgorithm;
  delete projected.normalizationProfileVersion;
  visitObjects(projected, (object) => {
    if (object.lifecycle === IMMUTABLE_DEFAULTS_V0.lifecycle) {
      delete object.lifecycle;
    }
    if (object.kind === 'fieldDefinition') {
      if (object.presence === IMMUTABLE_DEFAULTS_V0.presence)
        delete object.presence;
      if (object.reportable === false) delete object.reportable;
      if (object.searchable === false) delete object.searchable;
    }
    if (object.kind === 'relationDefinition') {
      if (object.joinEligibility === 'none') delete object.joinEligibility;
      if (object.required === false) delete object.required;
    }
    if (object.kind === 'stateDefinition' && object.terminal === false) {
      delete object.terminal;
    }
    if (object.kind === 'stateMachineDefinition') {
      delete object.stateField;
    }
    if (
      object.kind === 'queryDefinition' &&
      inspectPredicateForExecution(object.filter).outcome === 'accepted'
    ) {
      delete object.filter;
    }
    if (object.kind === 'queryParameterDefinition') {
      delete object.parameterType;
    }
    if (object.kind === 'queryAggregateSelection') {
      delete object.resultType;
    }
    if (
      object.kind === 'operationDefinition' &&
      inspectPredicateForExecution(object.precondition).outcome === 'accepted'
    ) {
      delete object.precondition;
    }
  });
  return projected;
}

function validateCalculatedDisplayFields(
  definition: V6NormalizedApplicationPackage,
) {
  const seen = new Set<string>(definition.fields.map(({ fieldId }) => fieldId));
  const countBySurface = new Map<string, number>();
  for (const [index, field] of (
    definition.calculatedDisplayFields ?? []
  ).entries()) {
    const bound = bindCalculatedDisplayField(field, definition);
    if (seen.has(field.fieldId) || bound.status === 'refused') {
      throw new CanonicalModelError([
        diagnostic(
          'CANON_CALCULATED_DISPLAY_BINDING_UNSUPPORTED',
          `$.calculatedDisplayFields[${index}]`,
          bound.status === 'refused'
            ? bound.message
            : 'A calculated field ID must be unique.',
          'Choose readable source fields and compatible decimal types.',
          field.fieldId,
        ),
      ]);
    }
    seen.add(field.fieldId);
    for (const { kind, surfaceId } of field.displaySinks) {
      const count = (countBySurface.get(surfaceId) ?? 0) + 1;
      countBySurface.set(surfaceId, count);
      const target = definition.surfaces.find(
        (surface) => surface.surfaceId === surfaceId,
      );
      const columns =
        kind === 'record' ? target?.composition?.fields : target?.list?.columns;
      if (
        !columns ||
        columns.length + count > (kind === 'record' ? 48 : 16) ||
        columns.some(({ orderKey }) => orderKey + count > 1_000_000)
      )
        throw new CanonicalModelError([
          diagnostic(
            'CANON_CALCULATED_DISPLAY_BINDING_UNSUPPORTED',
            `$.calculatedDisplayFields[${index}].displaySinks`,
            'The selected page or list has no space for another calculated field.',
            'Choose a sink with a free column position.',
            surfaceId,
          ),
        ]);
    }
  }
}

/**
 * `normalized` has just passed the normalized schema and `text` is its
 * canonical form. The projection is parsed by the authored schema once (the
 * old path parsed it in `canonicalAuthoredProjection` and again on entry to
 * `normalizeApplicationPackage`; the schemas have no transforms, so parsing a
 * parsed value changes nothing), and the renormalized text is the one
 * normalization already built. A projection is new each time, so it skips the
 * normalize cache.
 */
function validateNormalizedDerivation(
  normalized: VersionedNormalizedApplicationPackage,
  text: string,
): void {
  COMPILE_WORK.derivationChecks += 1;
  if (COMPILE_REFERENCE_PATH) {
    const renormalized = normalizeApplicationPackage(
      canonicalAuthoredProjection(normalized),
    );
    if (canonicalize(renormalized) === canonicalize(normalized)) return;
  } else if (
    normalizeParsed(
      parseAuthoredValue(authoredProjectionOf(normalized)),
      // COMPILE-PERF-3: the projection is `normalized` with keys deleted,
      // and the authored schema only drops keys (no default, transform or
      // coercion), so its canonical text is `text` with key-value pairs
      // removed: printable, and never longer. Within the limit when `text`
      // is; the limits are compared, not assumed.
      Buffer.byteLength(text, 'utf8') <=
        STRUCTURAL_LIMITS_V0.maximumAuthoredBytes,
    ).text === text
  )
    return;
  throw new CanonicalModelError([
    diagnostic(
      'CANON_NORMALIZED_DERIVED_MISMATCH',
      '$',
      'normalized authority must equal the deterministic normalization of its canonical authored projection',
      'derive normalized metadata through normalizeApplicationPackage',
      normalized.package.packageId,
    ),
  ]);
}

function parseAuthoredValue(
  input: unknown,
): VersionedAuthoredApplicationPackage {
  try {
    // Purity is enforced by the exported schema itself, so every consumer of
    // it -- these parsers and any direct caller -- gets the same rule.
    return VersionedAuthoredApplicationPackageSchema.parse(input);
  } catch (error) {
    if (error instanceof ZodError) throw schemaError(error, input);
    throw error;
  }
}

function schemaError(error: ZodError, input: unknown): CanonicalModelError {
  const diagnostics = error.issues.map((issue) => {
    const path = `$${issue.path
      .map((part) =>
        typeof part === 'number' ? `[${part}]` : `.${String(part)}`,
      )
      .join('')}`;
    const pathParts = issue.path.map(String);
    const finalPart = pathParts.at(-1) ?? '';
    const code =
      issue.message === MIXED_NODE_VERSION_ISSUE
        ? 'CANON_VERSION_MIXED'
        : pathParts.includes('relations') && finalPart === 'cardinality'
          ? 'CANON_RELATION_CARDINALITY_UNSUPPORTED'
          : finalPart === 'kind'
            ? 'CANON_KIND_UNSUPPORTED'
            : finalPart === 'schemaVersion' || finalPart.endsWith('Version')
              ? 'CANON_VERSION_UNSUPPORTED'
              : finalPart === 'archetype'
                ? 'CANON_SURFACE_ARCHETYPE_UNSUPPORTED'
                : finalPart === 'slot'
                  ? 'CANON_SURFACE_SLOT_UNSUPPORTED'
                  : pathParts.includes('statusRoles')
                    ? 'CANON_SURFACE_STATUS_ROLE_UNSUPPORTED'
                    : 'CANON_SCHEMA_INVALID';
    return diagnostic(
      code,
      path,
      `value must satisfy a closed supported schema through ${LATEST_LANGUAGE_VERSION}`,
      acceptedAlternativeFor(code),
      findObjectId(input, issue.path),
    );
  });
  return new CanonicalModelError(diagnostics);
}

function deriveQueryContracts(
  authored: VersionedAuthoredApplicationPackage,
): Map<string, QueryContract> {
  const contracts = new Map<string, QueryContract>();
  if (!languageHasV3Features(authored.languageVersion)) return contracts;
  const diagnostics: CanonicalDiagnostic[] = [];
  const fields = new Map(
    authored.fields.map((field) => [field.fieldId, field] as const),
  );
  for (const query of authored.queries) {
    if (query.queryType !== 'aggregate') {
      const rowContract = deriveRowQueryContract(
        authored,
        query,
        fields,
        diagnostics,
      );
      if (rowContract) contracts.set(query.queryId, rowContract);
      continue;
    }
    const source = fields.get(query.aggregate.field.targetId);
    if (!source) {
      diagnostics.push(
        diagnostic(
          'CANON_REFERENCE_UNRESOLVED',
          '$.queries.aggregate.field',
          'aggregate source fields resolve inside the complete package',
          'reference a declared field',
          query.queryId,
        ),
      );
      continue;
    }
    if (source.entity.targetId !== query.sourceEntity.targetId) {
      diagnostics.push(
        diagnostic(
          'CANON_QUERY_AGGREGATE_FIELD_LOCALITY',
          '$.queries.aggregate.field',
          'aggregate selections belong to the query source entity',
          'reference a field owned by the source entity',
          query.queryId,
        ),
      );
    }
    if (source.presence !== 'required') {
      diagnostics.push(
        diagnostic(
          'CANON_QUERY_AGGREGATE_OPTIONAL_UNSUPPORTED',
          '$.queries.aggregate.field',
          'query aggregate profile v1 rejects optional source fields',
          'make the exact-numeric source field required',
          query.queryId,
        ),
      );
    }
    if (
      source.fieldType.kind !== 'exactDecimalFieldType' &&
      source.fieldType.kind !== 'quantityFieldType'
    ) {
      diagnostics.push(
        diagnostic(
          'CANON_QUERY_AGGREGATE_TYPE_UNSUPPORTED',
          '$.queries.aggregate.field',
          'query aggregate profile v1 admits required exact-decimal and quantity sources only',
          'use a required exactDecimalFieldType or quantityFieldType source',
          query.queryId,
        ),
      );
      continue;
    }

    const parameterTypes = deriveQueryParameterTypes(
      authored,
      query,
      query.parameters,
      fields,
      diagnostics,
    );
    if (
      parameterTypes.size !== query.parameters.length ||
      diagnostics.some((entry) => entry.objectId === query.queryId)
    ) {
      continue;
    }
    const resultType: QueryContract['resultType'] =
      source.fieldType.kind === 'quantityFieldType'
        ? {
            baseUnit: source.fieldType.baseUnit,
            kind: 'quantityAggregateResultType',
            precision: 38,
            scale: source.fieldType.scale,
            schemaVersion: authored.languageVersion,
          }
        : {
            kind: 'exactDecimalAggregateResultType',
            precision: 38,
            scale: source.fieldType.scale,
            schemaVersion: authored.languageVersion,
          };
    contracts.set(query.queryId, { parameterTypes, resultType });
  }
  if (diagnostics.length > 0) throw new CanonicalModelError(diagnostics);
  return contracts;
}

type AuthoredQuery = VersionedAuthoredApplicationPackage['queries'][number];

function authoredRowParameters(
  query: AuthoredQuery,
): readonly AuthoredParameterDefinition[] {
  return 'parameters' in query && Array.isArray(query.parameters)
    ? (query.parameters as AuthoredParameterDefinition[])
    : [];
}
type AuthoredParameterDefinition = Extract<
  AuthoredQuery,
  { queryType: 'aggregate' }
>['parameters'][number];

/**
 * v4 row queries carry parameters so they can carry a legal-entity operand.
 * Earlier versions have no `parameters` collection, so they contribute nothing.
 */
function deriveRowQueryContract(
  authored: VersionedAuthoredApplicationPackage,
  query: AuthoredQuery,
  fields: ReadonlyMap<
    string,
    VersionedAuthoredApplicationPackage['fields'][number]
  >,
  diagnostics: CanonicalDiagnostic[],
): QueryContract | null {
  if (!languageHasLegalEntityQueryScope(authored.languageVersion)) return null;
  const declared = authoredRowParameters(query);
  if (declared.length === 0 && !('legalEntityScope' in query)) return null;
  const parameterTypes = deriveQueryParameterTypes(
    authored,
    query,
    declared,
    fields,
    diagnostics,
  );
  return { parameterTypes };
}

/**
 * One derivation for every query branch. A parameter's type comes from exactly
 * one binding position — the field it is compared against, or the legal-entity
 * scope operand that names it. A parameter bound in both positions is refused
 * rather than given a winner, because a silent winner is a second authority on
 * what the caller's argument means.
 */
function deriveQueryParameterTypes(
  authored: VersionedAuthoredApplicationPackage,
  query: AuthoredQuery,
  declared: readonly AuthoredParameterDefinition[],
  fields: ReadonlyMap<
    string,
    VersionedAuthoredApplicationPackage['fields'][number]
  >,
  diagnostics: CanonicalDiagnostic[],
): Map<string, QueryParameterType> {
  const parameters = new Map(
    declared.map((parameter) => [parameter.parameterId, parameter] as const),
  );
  const parameterTypes = new Map<string, QueryParameterType>();
  const scope =
    languageHasLegalEntityQueryScope(authored.languageVersion) &&
    'legalEntityScope' in query
      ? query.legalEntityScope
      : undefined;
  if (scope) {
    if (!parameters.has(scope.operand.parameterId)) {
      diagnostics.push(
        diagnostic(
          'CANON_QUERY_PARAMETER_UNRESOLVED',
          '$.queries.legalEntityScope.operand.parameterId',
          'query parameter references resolve within their own query',
          'declare the referenced queryParameterDefinition',
          query.queryId,
        ),
      );
    } else {
      parameterTypes.set(scope.operand.parameterId, {
        kind: 'legalEntityReferenceParameterType',
        schemaVersion: authored.languageVersion,
      });
    }
  }
  visitQueryParameterReferences(
    query.filter ?? defaultPredicate(authored.languageVersion),
    (reference, comparison) => {
      const parameter = parameters.get(reference.parameterId);
      if (!parameter) {
        diagnostics.push(
          diagnostic(
            'CANON_QUERY_PARAMETER_UNRESOLVED',
            '$.queries.filter.value.parameterId',
            'query parameter references resolve within their own query',
            'declare the referenced queryParameterDefinition',
            query.queryId,
          ),
        );
        return;
      }
      if (scope && reference.parameterId === scope.operand.parameterId) {
        diagnostics.push(
          diagnostic(
            'CANON_QUERY_LEGAL_ENTITY_SCOPE_PARAMETER_CONFLICT',
            '$.queries.filter.value.parameterId',
            'the legal-entity scope operand is not also an ordinary filter operand',
            'declare a separate queryParameterDefinition for the filter comparison',
            query.queryId,
          ),
        );
        return;
      }
      const comparedField = fields.get(comparison.field.targetId);
      if (!comparedField) return;
      const prior = parameterTypes.get(reference.parameterId);
      if (
        prior !== undefined &&
        canonicalize(prior) !== canonicalize(comparedField.fieldType)
      ) {
        diagnostics.push(
          diagnostic(
            'CANON_QUERY_PARAMETER_TYPE_MISMATCH',
            '$.queries.filter.value',
            'one query parameter has one scalar type across every use',
            'use distinct parameters for incompatible field types',
            query.queryId,
          ),
        );
        return;
      }
      parameterTypes.set(reference.parameterId, comparedField.fieldType);
    },
  );
  for (const parameter of declared) {
    if (!parameterTypes.has(parameter.parameterId)) {
      diagnostics.push(
        diagnostic(
          'CANON_QUERY_PARAMETER_UNUSED',
          '$.queries.parameters',
          'every declared query parameter has exactly one binding position',
          'remove the parameter, reference it from the filter, or name it as the legal-entity scope operand',
          query.queryId,
        ),
      );
    }
  }
  return parameterTypes;
}

function validateSemantics(
  packageRevision: VersionedNormalizedApplicationPackage,
): void {
  const diagnostics: CanonicalDiagnostic[] = [];
  const namespace = packageRevision.package.namespace;
  visitObjects(packageRevision, (object) => {
    if (
      typeof object.schemaVersion === 'string' &&
      object.schemaVersion !== packageRevision.languageVersion
    ) {
      diagnostics.push(
        diagnostic(
          'CANON_VERSION_MIXED',
          '$',
          'one package uses one language version for its envelope and every nested canonical node',
          `use ${packageRevision.languageVersion} for every schemaVersion`,
          findObjectId(object, []),
        ),
      );
    }
  });
  if (
    packageRevision.normalizationProfileVersion !==
    normalizationProfileFor(packageRevision.languageVersion)
  ) {
    diagnostics.push(
      diagnostic(
        'CANON_VERSION_PROFILE_MISMATCH',
        '$.normalizationProfileVersion',
        'the normalization profile is selected by the package language version',
        `use ${normalizationProfileFor(packageRevision.languageVersion)}`,
        packageRevision.package.packageId,
      ),
    );
  }
  if (
    packageRevision.languageVersion === LEGACY_LANGUAGE_VERSION &&
    packageRevision.queries.some((query) => query.queryType === 'search')
  ) {
    diagnostics.push(
      diagnostic(
        'CANON_QUERY_TYPE_VERSION_UNSUPPORTED',
        '$.queries.queryType',
        'search is introduced by canonical language v1 and does not widen v0-experimental',
        `upgrade the complete package to ${LANGUAGE_VERSION}`,
        packageRevision.queries.find((query) => query.queryType === 'search')
          ?.queryId ?? packageRevision.package.packageId,
      ),
    );
  }
  for (const query of packageRevision.queries) {
    if (
      query.queryType !== 'resolve' &&
      (query.resolveMatchKeys?.length ?? 0) > 0
    ) {
      diagnostics.push(
        diagnostic(
          'CANON_RESOLVE_MATCH_KEYS_QUERY_TYPE_MISMATCH',
          '$.queries.resolveMatchKeys',
          'resolve match authority belongs only to resolve queries',
          'remove resolveMatchKeys or change the queryType to resolve',
          query.queryId,
        ),
      );
    }
    if (
      !languageHasV2Features(packageRevision.languageVersion) &&
      (query.resolveMatchKeys?.length ?? 0) > 0
    ) {
      diagnostics.push(
        diagnostic(
          'CANON_RESOLVE_MATCH_AUTHORITY_VERSION_UNSUPPORTED',
          '$.queries.resolveMatchKeys',
          'explicit resolve match authority is introduced by canonical language v2 and does not widen prior language versions',
          `upgrade the complete package to ${LANGUAGE_VERSION}`,
          query.queryId,
        ),
      );
    }
  }
  if (packageRevision.languageVersion === LEGACY_LANGUAGE_VERSION) {
    const v1OnlyObjectIds = [
      ...packageRevision.fields
        .filter(
          (field) =>
            field.businessKey !== undefined ||
            field.collation !== undefined ||
            field.defaultSemantics !== undefined ||
            field.defaultValue !== undefined ||
            field.storageEvolution !== undefined,
        )
        .map((field) => field.fieldId),
      ...packageRevision.relations
        .filter((relation) => relation.foreignKeyActions !== undefined)
        .map((relation) => relation.relationId),
      ...packageRevision.operations
        .filter((operation) =>
          [
            'deleteRecordEffect',
            'destroyRecordEffect',
            'purgeRecordEffect',
          ].includes(operation.effect.kind),
        )
        .map((operation) => operation.operationId),
      ...packageRevision.surfaces
        .filter(
          (surface) =>
            surface.renderer !== undefined ||
            surface.surfaceRole !== undefined ||
            surface.slots.some((slot) => slot.disclosureTier !== undefined),
        )
        .map((surface) => surface.surfaceId),
      ...packageRevision.storageMappings
        .filter(
          (mapping) =>
            mapping.storageClass === null ||
            mapping.storageClass === undefined ||
            mapping.promotion !== undefined,
        )
        .map((mapping) => mapping.storageMappingId),
    ].sort(compareCodeUnits);
    for (const objectId of v1OnlyObjectIds) {
      diagnostics.push(
        diagnostic(
          'CANON_CONSTRUCT_VERSION_UNSUPPORTED',
          '$',
          'v1 storage, surface-role, renderer-reserve, and destructive-operation representations do not widen v0-experimental',
          `upgrade the complete package to ${LANGUAGE_VERSION}`,
          objectId,
        ),
      );
    }
  }
  const allIds = collectIds(packageRevision);
  const idOwners = new Map<string, string>();
  for (const [family, ids] of Object.entries(allIds)) {
    for (const id of ids) {
      const prior = idOwners.get(id);
      if (prior) {
        diagnostics.push(
          diagnostic(
            'CANON_ID_DUPLICATE',
            '$',
            `canonical identity is unique across the package; already used by ${prior}`,
            'mint a new namespaced canonical ID',
            id,
          ),
        );
      } else {
        idOwners.set(id, family);
      }
      // Capability requirements name provider-owned contracts. ADR-0026's
      // posting identity is intentionally independent of the consuming package
      // namespace; treating it as an owned ID would force an alias and defeat
      // exact registration. Every actual package-owned construct stays local.
      if (
        family !== 'capabilityRequirements' &&
        namespaceOf(id) !== namespace
      ) {
        diagnostics.push(
          diagnostic(
            'CANON_ID_NAMESPACE_MISMATCH',
            '$',
            `owned IDs must be born in package namespace ${namespace}`,
            `use an ID beginning with ${namespace}:`,
            id,
          ),
        );
      }
    }
  }
  if (namespaceOf(packageRevision.package.packageId) !== namespace) {
    diagnostics.push(
      diagnostic(
        'CANON_ID_NAMESPACE_MISMATCH',
        '$.package.packageId',
        'package identity and namespace must agree',
        `use an ID beginning with ${namespace}:`,
        packageRevision.package.packageId,
      ),
    );
  }

  const index = referenceIndex(packageRevision);
  validateOwnedReferences(packageRevision, index, namespace, diagnostics);
  validateReferenceLocality(packageRevision, diagnostics);
  if (packageRevision.languageVersion === 'v6')
    validateReportSources(packageRevision, diagnostics);
  // Read when the first report asks, and once for all of them.
  const sources = engineSourceIndex(packageRevision);
  if (packageRevision.languageVersion === 'v6')
    for (const surface of packageRevision.surfaces) {
      if (surface.openItemAccount && surface.lifecycle === 'active') {
        try {
          if (
            surface.archetype !== 'list' ||
            surface.measure ||
            surface.report ||
            surface.dataSource?.targetId !==
              surface.openItemAccount.partyQueryId
          )
            throw new Error(
              'An account List reads its counterparty collection.',
            );
          if (
            packageRevision.queries.some(
              (q) =>
                q.queryId === openItemDetailQueryId(surface.surfaceId) ||
                q.queryId === openItemAgingQueryId(surface.surfaceId),
            )
          )
            throw new Error('An account query ID is already registered.');
          bindOpenItemDetail(packageRevision, surface.openItemAccount);
        } catch (error) {
          diagnostics.push(
            diagnostic(
              'CANON_REPORT_BINDING_INVALID',
              '$.surfaces.openItemAccount',
              error instanceof Error
                ? error.message
                : 'Open-item detail unavailable.',
              'Select all released receivable sources for this counterparty.',
              surface.surfaceId,
            ),
          );
        }
      }
      if (!surface.report || surface.lifecycle === 'retired') continue;
      const { body, reportId } = surface.report;
      const problem =
        surface.archetype !== 'list' ||
        surface.dataSource?.targetId !== body.source.queryId ||
        surface.surfaceId !==
          reportId.replace(':report.custom_', ':surface.custom_report_')
          ? reportId
          : reportBindingProblem(packageRevision, body, sources);
      if (problem)
        diagnostics.push(
          diagnostic(
            'CANON_REPORT_BINDING_INVALID',
            '$.surfaces.report',
            'The report source or selected operand changed.',
            'Revise the report against an available source.',
            problem,
          ),
        );
    }
  validateSurfaceVocabulary(packageRevision, diagnostics);
  validateSetCollections(packageRevision, diagnostics);
  validateOrderKeys(packageRevision, diagnostics);
  if (diagnostics.length > 0) throw new CanonicalModelError(diagnostics);
}

function validateReportSources(
  revision: V6NormalizedApplicationPackage,
  diagnostics: CanonicalDiagnostic[],
): void {
  const fields = new Map(revision.fields.map((f) => [f.fieldId, f]));
  for (const entity of revision.entities) {
    const source = entity.reportSource;
    if (!source || entity.lifecycle === 'retired') continue;
    const seen = new Set<string>();
    const local = (id: typeof entity.entityId) => {
      const f = fields.get(id);
      return f?.entity.targetId === entity.entityId &&
        f.lifecycle === 'active' &&
        f.reportable
        ? f
        : undefined;
    };
    const invalid = (id: string, reason: string) =>
      diagnostics.push(
        diagnostic(
          'CANON_REPORT_SOURCE_INVALID',
          '$.entities.reportSource',
          reason,
          'Bind each source operand once to a reportable stored field of the same type.',
          id,
        ),
      );
    for (const { fieldId, currency } of source.amounts ?? []) {
      // CUSTOMIZE-6 (rule 10): a retired amount field stays bound but is
      // not validated; reports offer only live fields.
      const retired = fields.get(fieldId);
      if (
        retired?.entity.targetId === entity.entityId &&
        retired.lifecycle === 'retired' &&
        !seen.has(fieldId)
      ) {
        seen.add(fieldId);
        continue;
      }
      const amount = local(fieldId)?.fieldType;
      if (seen.has(fieldId) || amount?.kind !== 'exactDecimalFieldType') {
        invalid(
          fieldId,
          'An amount requires a unique exact decimal on this record type.',
        );
      } else if (currency.kind === 'fixed') {
        if (amount.scale !== CURRENCY_MINOR_UNITS_V0[currency.currencyCode])
          invalid(
            fieldId,
            'A fixed currency amount needs its currency minor-unit scale.',
          );
      } else {
        // CUSTOMIZE-6 slice 2: the currency field sits on the amount's own
        // record, or on its header when the path is the line's parent link.
        const holder = currencyHolderEntity(
          revision,
          entity.entityId,
          currency.via,
        );
        const holderField = fields.get(currency.fieldId);
        if (holder === null) {
          invalid(
            currency.fieldId,
            "A stored currency path must be the line's own parent link.",
          );
        } else if (
          currency.via &&
          !(revision.logicalFields ?? []).some(
            (d) => d.fieldId === fieldId && d.logicalType === 'money',
          )
        ) {
          // A path is the line rung's: only a declared money field carries
          // one, so the reader floor always sees it.
          invalid(
            fieldId,
            'A currency read through a path belongs to a declared money field.',
          );
        } else if (
          holderField?.entity.targetId === holder &&
          holderField.lifecycle === 'retired'
        ) {
          // CUSTOMIZE-6 (rule 10): a retired currency field of the holding
          // record type stays bound; any other retired field is refused.
        } else {
          const code =
            holderField?.entity.targetId === holder &&
            holderField.lifecycle === 'active' &&
            holderField.reportable
              ? holderField.fieldType
              : undefined;
          if (code?.kind !== 'textFieldType' || code.maximumLength !== 3)
            invalid(
              currency.fieldId,
              'A stored currency needs a three-character currency field on the amount record or its header.',
            );
        }
      }
      seen.add(fieldId);
    }
    for (const { fieldId } of source.dates ?? []) {
      if (
        seen.has(fieldId) ||
        local(fieldId)?.fieldType.kind !== 'dateTimeFieldType'
      )
        invalid(
          fieldId,
          'A temporal basis requires a unique stored date-time field.',
        );
      seen.add(fieldId);
    }
  }
}

function validateOwnedReferences(
  packageRevision: VersionedNormalizedApplicationPackage,
  index: Map<string, Set<string>>,
  namespace: string,
  diagnostics: CanonicalDiagnostic[],
): void {
  const check = (
    reference: CanonicalReference,
    expectedKind: string,
    path: string,
    objectId: string,
  ): void => {
    if (reference.kind !== expectedKind) {
      diagnostics.push(
        diagnostic(
          'CANON_REFERENCE_KIND_MISMATCH',
          path,
          `reference kind must be ${expectedKind}`,
          `use {kind:"${expectedKind}",schemaVersion:"${LANGUAGE_VERSION}",targetId:"..."}`,
          objectId,
        ),
      );
      return;
    }
    if (
      expectedKind !== 'capabilityReference' &&
      namespaceOf(reference.targetId) !== namespace
    ) {
      diagnostics.push(
        diagnostic(
          'CANON_REFERENCE_CROSS_PACKAGE_UNSUPPORTED',
          path,
          'v0-experimental parses namespaced cross-package references but composition is unsupported',
          'reference an object in this package or wait for the tracked composition packet',
          objectId,
        ),
      );
      return;
    }
    if (!index.get(expectedKind)?.has(reference.targetId)) {
      diagnostics.push(
        diagnostic(
          'CANON_REFERENCE_UNRESOLVED',
          path,
          'every reference must resolve inside the complete desired-state snapshot',
          'add the referenced definition or use an existing canonical ID',
          objectId,
        ),
      );
    }
  };

  for (const module of packageRevision.modules) {
    if (module.ownerPackageId !== packageRevision.package.packageId) {
      diagnostics.push(
        diagnostic(
          'CANON_OWNERSHIP_MISMATCH',
          '$.modules.ownerPackageId',
          'modules are owned by the package envelope',
          `use ${packageRevision.package.packageId}`,
          module.moduleId,
        ),
      );
    }
  }
  for (const entity of packageRevision.entities) {
    check(
      entity.module,
      'moduleReference',
      '$.entities.module',
      entity.entityId,
    );
    check(
      entity.storage,
      'storageMappingReference',
      '$.entities.storage',
      entity.entityId,
    );
  }
  for (const field of packageRevision.fields) {
    check(field.entity, 'entityReference', '$.fields.entity', field.fieldId);
    if (field.fieldType.kind === 'quantityFieldType') {
      check(
        field.fieldType.baseUnit,
        'unitReference',
        '$.fields.fieldType.baseUnit',
        field.fieldId,
      );
    }
    if (field.defaultValue?.kind === 'quantityValue') {
      check(
        field.defaultValue.baseUnit,
        'unitReference',
        '$.fields.defaultValue.baseUnit',
        field.fieldId,
      );
    }
  }
  for (const relation of packageRevision.relations) {
    check(
      relation.sourceEntity,
      'entityReference',
      '$.relations.sourceEntity',
      relation.relationId,
    );
    check(
      relation.targetEntity,
      'entityReference',
      '$.relations.targetEntity',
      relation.relationId,
    );
  }
  for (const machine of packageRevision.stateMachines) {
    check(
      machine.entity,
      'entityReference',
      '$.stateMachines.entity',
      machine.machineId,
    );
    check(
      machine.initialState,
      'stateReference',
      '$.stateMachines.initialState',
      machine.machineId,
    );
    for (const transition of machine.transitions) {
      check(
        transition.fromState,
        'stateReference',
        '$.stateMachines.transitions.fromState',
        transition.transitionId,
      );
      check(
        transition.toState,
        'stateReference',
        '$.stateMachines.transitions.toState',
        transition.transitionId,
      );
      check(
        transition.permission,
        'permissionReference',
        '$.stateMachines.transitions.permission',
        transition.transitionId,
      );
      for (const field of transition.argumentFields ?? [])
        check(
          field,
          'fieldReference',
          '$.stateMachines.transitions.argumentFields',
          transition.transitionId,
        );
      for (const field of transition.approval?.argumentFields ?? [])
        check(
          field,
          'fieldReference',
          '$.stateMachines.transitions.approval.argumentFields',
          transition.transitionId,
        );
      if (transition.approval)
        check(
          transition.approval.decider,
          'permissionReference',
          '$.stateMachines.transitions.approval.decider',
          transition.transitionId,
        );
    }
  }
  for (const surface of packageRevision.surfaces) {
    check(
      surface.module,
      'moduleReference',
      '$.surfaces.module',
      surface.surfaceId,
    );
    check(
      surface.dataSource,
      'queryReference',
      '$.surfaces.dataSource',
      surface.surfaceId,
    );
    for (const slot of surface.slots) {
      check(
        slot.content,
        'opaqueSurfaceContentReference',
        '$.surfaces.slots.content',
        surface.surfaceId,
      );
    }
  }
  for (const query of packageRevision.queries) {
    check(query.module, 'moduleReference', '$.queries.module', query.queryId);
    check(
      query.permission,
      'permissionReference',
      '$.queries.permission',
      query.queryId,
    );
    check(
      query.sourceEntity,
      'entityReference',
      '$.queries.sourceEntity',
      query.queryId,
    );
    if (query.queryType === 'aggregate') {
      check(
        query.aggregate.field,
        'fieldReference',
        '$.queries.aggregate.field',
        query.queryId,
      );
      if (query.aggregate.resultType.kind === 'quantityAggregateResultType') {
        check(
          query.aggregate.resultType.baseUnit,
          'unitReference',
          '$.queries.aggregate.resultType.baseUnit',
          query.queryId,
        );
      }
      for (const parameter of query.parameters) {
        if (parameter.parameterType.kind === 'quantityFieldType') {
          check(
            parameter.parameterType.baseUnit,
            'unitReference',
            '$.queries.parameters.parameterType.baseUnit',
            query.queryId,
          );
        }
      }
    } else {
      for (const selection of query.selections) {
        check(
          selection.field,
          'fieldReference',
          '$.queries.selections.field',
          query.queryId,
        );
      }
    }
    for (const matchKey of query.resolveMatchKeys ?? []) {
      check(
        matchKey.field,
        'fieldReference',
        '$.queries.resolveMatchKeys.field',
        query.queryId,
      );
    }
    visitPredicate(query.filter, (reference, path, expectedKind) =>
      check(reference, expectedKind, `$.queries.filter${path}`, query.queryId),
    );
  }
  for (const operation of packageRevision.operations) {
    check(
      operation.module,
      'moduleReference',
      '$.operations.module',
      operation.operationId,
    );
    check(
      operation.permission,
      'permissionReference',
      '$.operations.permission',
      operation.operationId,
    );
    check(
      operation.readBack,
      'queryReference',
      '$.operations.readBack',
      operation.operationId,
    );
    // X30-APPROVAL-BLOCK (X6): a change approval's decider and states.
    if ('changeApproval' in operation && operation.changeApproval) {
      check(
        operation.changeApproval.decider,
        'permissionReference',
        '$.operations.changeApproval.decider',
        operation.operationId,
      );
      for (const state of operation.changeApproval.whileIn)
        check(
          state,
          'stateReference',
          '$.operations.changeApproval.whileIn',
          operation.operationId,
        );
    }
    visitPredicate(operation.precondition, (reference, path, expectedKind) =>
      check(
        reference,
        expectedKind,
        `$.operations.precondition${path}`,
        operation.operationId,
      ),
    );
    if ('entity' in operation.effect) {
      check(
        operation.effect.entity,
        'entityReference',
        '$.operations.effect.entity',
        operation.operationId,
      );
    } else if ('transition' in operation.effect) {
      check(
        operation.effect.transition,
        'transitionReference',
        '$.operations.effect.transition',
        operation.operationId,
      );
    } else {
      check(
        operation.effect.capability,
        'capabilityReference',
        '$.operations.effect.capability',
        operation.operationId,
      );
      // X30 (X15, X18): the declared moves and gated writes resolve.
      for (const transition of operation.effect.transitions ?? [])
        check(
          transition,
          'transitionReference',
          '$.operations.effect.transitions',
          operation.operationId,
        );
      for (const write of operation.effect.gatedWrites ?? [])
        check(
          write.field,
          'fieldReference',
          '$.operations.effect.gatedWrites.field',
          operation.operationId,
        );
    }
  }
  for (const permission of packageRevision.permissions) {
    check(
      permission.resource,
      'entityReference',
      '$.permissions.resource',
      permission.permissionId,
    );
  }
  for (const assertion of packageRevision.assertions) {
    if (assertion.invocation.kind === 'queryInvocation') {
      check(
        assertion.invocation.query,
        'queryReference',
        '$.assertions.invocation.query',
        assertion.assertionId,
      );
    } else {
      check(
        assertion.invocation.operation,
        'operationReference',
        '$.assertions.invocation.operation',
        assertion.assertionId,
      );
    }
  }
  for (const storage of packageRevision.storageMappings) {
    check(
      storage.entity,
      'entityReference',
      '$.storageMappings.entity',
      storage.storageMappingId,
    );
  }
}

function validateSurfaceVocabulary(
  packageRevision: VersionedNormalizedApplicationPackage,
  diagnostics: CanonicalDiagnostic[],
): void {
  for (const surface of packageRevision.surfaces) {
    const allowed = new Set<string>(SURFACE_SLOTS[surface.archetype]);
    const seen = new Set<string>();
    for (const slot of surface.slots) {
      if (!allowed.has(slot.slot)) {
        diagnostics.push(
          diagnostic(
            'CANON_SURFACE_SLOT_UNSUPPORTED',
            '$.surfaces.slots.slot',
            `slot ${slot.slot} is not declared by ${surface.archetype}`,
            `use one of: ${[...allowed].join(', ')}`,
            surface.surfaceId,
          ),
        );
      }
      if (seen.has(slot.slot)) {
        diagnostics.push(
          diagnostic(
            'CANON_SURFACE_SLOT_DUPLICATE',
            '$.surfaces.slots.slot',
            'each named archetype slot has one content authority',
            'keep one surfaceSlot for the named slot',
            surface.surfaceId,
          ),
        );
      }
      seen.add(slot.slot);
    }
  }
  validateDisclosureTiers(packageRevision, diagnostics);
}

/**
 * The `ux-grammar` Disclosure tiers rule. **`always` is the only honourable
 * tier; `progressive` and `onDemand` are each refused by name.**
 *
 * ADR-0041's honour-or-refuse rule: a spelling that cannot be honoured is
 * refused by name rather than shipped as a silent alias. `onDemand` has been
 * refused here since the first round -- it means "fetched on expand" and this
 * application is server-rendered. `progressive` joins it, and the reason is the
 * same shape one level up.
 *
 * **Why `progressive` cannot be honoured at this granularity.** §3.2 declares
 * the tier per FIELD and per SECTION. The canonical model has neither: a slot's
 * `content` is an opaque module reference, and `record:sections` is one slot
 * rendering every field of its surface. So admitting `progressive` requires
 * proving that some SLOT renders nothing protected -- and that is a rendering
 * fact about `apps/web`, which a canonical rule cannot observe and a source-text
 * scanner cannot prove. Three rounds of predicates each bought one more spelling:
 * a field aliased before its bracket access, a helper imported from another
 * module, a helper moved into an arrow function. Each fix was a proxy standing in
 * for the fact. The authority question -- what may observe a rendering fact --
 * is `U5c`'s, and until it is answered nothing is admitted.
 *
 * **No behavioural loss.** No authored definition in this repository declares a
 * tier, so refusing `progressive` removes nothing that ships. What it removes is
 * a claim that was never proven.
 *
 * The rule holds no membership set by design. A set that can be emptied can be
 * refilled without proof; a refusal cannot.
 */
function validateDisclosureTiers(
  packageRevision: VersionedNormalizedApplicationPackage,
  diagnostics: CanonicalDiagnostic[],
): void {
  for (const surface of packageRevision.surfaces) {
    for (const slot of surface.slots) {
      if (
        slot.disclosureTier === undefined ||
        slot.disclosureTier === 'always'
      ) {
        continue;
      }
      if (slot.disclosureTier === 'onDemand') {
        diagnostics.push(
          diagnostic(
            'CANON_SURFACE_DISCLOSURE_TIER_UNHONOURED',
            '$.surfaces.slots.disclosureTier',
            'onDemand means fetched on expand, and this application is server-rendered with no fetch-on-expand behaviour to honour it',
            'declare always, the only honourable tier at slot granularity',
            slot.slotId,
          ),
        );
        continue;
      }
      diagnostics.push(
        diagnostic(
          'CANON_SURFACE_DISCLOSURE_TIER_NOT_DEFERRABLE',
          '$.surfaces.slots.disclosureTier',
          'progressive requires proving a slot renders nothing protected, which is a rendering fact no canonical rule can observe; §3.2 declares the tier per field and per section and the grammar has neither',
          'declare always, the only honourable tier at slot granularity',
          slot.slotId,
        ),
      );
    }
  }
}

function validateReferenceLocality(
  packageRevision: VersionedNormalizedApplicationPackage,
  diagnostics: CanonicalDiagnostic[],
): void {
  const entityModule = new Map(
    packageRevision.entities.map((entry) => [
      entry.entityId,
      entry.module.targetId,
    ]),
  );
  const fieldEntity = new Map(
    packageRevision.fields.map((entry) => [
      entry.fieldId,
      entry.entity.targetId,
    ]),
  );
  const fieldDefinitions = new Map(
    packageRevision.fields.map((entry) => [entry.fieldId, entry] as const),
  );
  const queryModule = new Map(
    packageRevision.queries.map((entry) => [
      entry.queryId,
      entry.module.targetId,
    ]),
  );
  const stateOwner = new Map(
    packageRevision.stateMachines.flatMap((machine) =>
      machine.states.map(
        (state) => [state.stateId, machine.machineId] as const,
      ),
    ),
  );
  const storageEntity = new Map(
    packageRevision.storageMappings.map((entry) => [
      entry.storageMappingId,
      entry.entity.targetId,
    ]),
  );
  const parentScopes = packageRevision.relations.filter(
    (relation) => relation.ownership === 'parentScopedChild',
  );
  const childEntities = new Set(
    parentScopes.map((relation) => relation.sourceEntity.targetId),
  );
  const parentScopeCount = new Map<string, number>();

  for (const field of packageRevision.fields) {
    const requiresDefault =
      field.defaultSemantics === 'declaredDefault' ||
      field.defaultSemantics === 'coalesceAtRead';
    if (requiresDefault !== (field.defaultValue !== undefined)) {
      diagnostics.push(
        diagnostic(
          'CANON_FIELD_DEFAULT_INVALID',
          '$.fields.defaultValue',
          'declared-default and coalesce-at-read semantics carry one typed canonical default value and other modes carry none',
          requiresDefault
            ? 'provide a defaultValue matching the field type'
            : 'remove defaultValue or declare default/coalesce semantics',
          field.fieldId,
        ),
      );
    }
    if (field.defaultValue !== undefined) {
      validateComparisonValue(
        {
          field: {
            kind: 'fieldReference',
            schemaVersion: packageRevision.languageVersion,
            targetId: field.fieldId,
          },
          kind: 'fieldComparisonPredicate',
          operator: 'equals',
          schemaVersion: packageRevision.languageVersion,
          value: field.defaultValue,
        },
        field,
        '$.fields.defaultValue',
        field.fieldId,
        diagnostics,
      );
    }
  }

  for (const entity of packageRevision.entities) {
    if (storageEntity.get(entity.storage.targetId) !== entity.entityId) {
      diagnostics.push(
        diagnostic(
          'CANON_STORAGE_ENTITY_MISMATCH',
          '$.entities.storage',
          'an entity and its storage mapping must reference each other',
          'use the storage mapping whose entity target is this entity ID',
          entity.entityId,
        ),
      );
    }
  }
  for (const relation of parentScopes) {
    const childId = relation.sourceEntity.targetId;
    const parentId = relation.targetEntity.targetId;
    parentScopeCount.set(childId, (parentScopeCount.get(childId) ?? 0) + 1);
    if (
      relation.cardinality !== 'manyToOne' ||
      !relation.required ||
      relation.archiveBehavior !== 'restrict'
    ) {
      diagnostics.push(
        diagnostic(
          'CANON_RELATION_PARENT_SCOPE_INVALID',
          '$.relations',
          'a parent-scoped child owns one required many-to-one parent link whose archive behavior is restrict',
          'use cardinality manyToOne, required true, and archiveBehavior restrict',
          relation.relationId,
        ),
      );
    }
    if (
      childId === parentId ||
      childEntities.has(parentId) ||
      (entityModule.has(childId) &&
        entityModule.has(parentId) &&
        entityModule.get(childId) !== entityModule.get(parentId))
    ) {
      diagnostics.push(
        diagnostic(
          'CANON_RELATION_PARENT_TOPOLOGY_INVALID',
          '$.relations',
          'a v0 parent-scoped child has one distinct top-level parent in the same module',
          'reference a distinct non-child entity owned by the child module',
          relation.relationId,
        ),
      );
    }
  }
  for (const [childId, count] of parentScopeCount) {
    if (count > 1) {
      diagnostics.push(
        diagnostic(
          'CANON_RELATION_PARENT_OWNER_DUPLICATE',
          '$.relations',
          'a v0 child entity has exactly one parent-scope authority',
          'keep one parentScopedChild relation for the child entity',
          childId,
        ),
      );
    }
  }
  for (const machine of packageRevision.stateMachines) {
    if (stateOwner.get(machine.initialState.targetId) !== machine.machineId) {
      diagnostics.push(
        diagnostic(
          'CANON_STATE_MACHINE_LOCALITY',
          '$.stateMachines.initialState',
          'initial state belongs to the same state machine',
          'reference one state declared by this machine',
          machine.machineId,
        ),
      );
    }
    for (const transition of machine.transitions) {
      // X30: the decider permission is a transition permission on this
      // machine's own record type, so a grant is always checked in the
      // record's company and never names another record type.
      const decider = transition.approval
        ? packageRevision.permissions.find(
            (permission) =>
              permission.permissionId === transition.approval!.decider.targetId,
          )
        : undefined;
      if (
        transition.approval &&
        decider &&
        (decider.action !== 'transition' ||
          decider.resource.targetId !== machine.entity.targetId)
      )
        diagnostics.push(
          diagnostic(
            'CANON_STATE_MACHINE_LOCALITY',
            '$.stateMachines.transitions.approval.decider',
            "an approval's decider is a transition permission on the machine's record type",
            "declare a transition permission whose resource is this machine's entity",
            transition.transitionId,
          ),
        );
      if (
        stateOwner.get(transition.fromState.targetId) !== machine.machineId ||
        stateOwner.get(transition.toState.targetId) !== machine.machineId
      ) {
        diagnostics.push(
          diagnostic(
            'CANON_STATE_MACHINE_LOCALITY',
            '$.stateMachines.transitions',
            'transition endpoints belong to the same state machine',
            'reference states declared by this machine',
            transition.transitionId,
          ),
        );
      }
    }
  }
  for (const query of packageRevision.queries) {
    if (
      entityModule.get(query.sourceEntity.targetId) !== query.module.targetId
    ) {
      diagnostics.push(
        diagnostic(
          'CANON_QUERY_ENTITY_MODULE_MISMATCH',
          '$.queries.sourceEntity',
          'v0 queries source an entity owned by their module',
          'use a source entity from the query module',
          query.queryId,
        ),
      );
    }
    if (query.queryType === 'aggregate') {
      const aggregateField = fieldDefinitions.get(
        query.aggregate.field.targetId,
      );
      if (aggregateField?.entity.targetId !== query.sourceEntity.targetId) {
        diagnostics.push(
          diagnostic(
            'CANON_QUERY_AGGREGATE_FIELD_LOCALITY',
            '$.queries.aggregate.field',
            'aggregate selections belong to the query source entity',
            'reference a field owned by the source entity',
            query.queryId,
          ),
        );
      }
    } else {
      if (
        'listSumFields' in query &&
        query.listSumFields &&
        (query.queryType !== 'list' ||
          query.tier !== 'q0' ||
          query.readModel ||
          new Set(query.listSumFields).size !== query.listSumFields.length ||
          query.listSumFields.some(
            (id) =>
              !query.selections.some(
                (selection) => selection.field.targetId === id,
              ) ||
              !['exactDecimalFieldType', 'integerFieldType'].includes(
                fieldDefinitions.get(id)?.fieldType.kind ?? '',
              ),
          ))
      ) {
        diagnostics.push(
          diagnostic(
            'CANON_LIST_SUM_FIELD_INVALID',
            '$.queries.listSumFields',
            'list sums require distinct selected exact-decimal or integer fields on a direct list query',
            'declare sums over stored numeric values of the listed record type',
            query.queryId,
          ),
        );
      }
      for (const selection of query.selections) {
        if (
          fieldEntity.get(selection.field.targetId) !==
          query.sourceEntity.targetId
        ) {
          diagnostics.push(
            diagnostic(
              'CANON_QUERY_FIELD_LOCALITY',
              '$.queries.selections.field',
              'v0 query selections belong to the source entity',
              'use a field owned by the source entity',
              query.queryId,
            ),
          );
        }
      }
    }
    visitFieldComparisons(query.filter, (comparison, path) => {
      if (
        fieldEntity.get(comparison.field.targetId) !==
        query.sourceEntity.targetId
      ) {
        diagnostics.push(
          diagnostic(
            'CANON_QUERY_FILTER_FIELD_LOCALITY',
            `$.queries.filter${path}.field`,
            'v0 query filter fields belong to the source entity',
            'use a field owned by the query source entity',
            query.queryId,
          ),
        );
      }
      validateComparisonValue(
        comparison,
        fieldDefinitions.get(comparison.field.targetId),
        `$.queries.filter${path}.value`,
        query.queryId,
        diagnostics,
      );
    });
    if (query.queryType !== 'aggregate') {
      visitQueryParameterReferences(query.filter, () => {
        diagnostics.push(
          diagnostic(
            'CANON_QUERY_PARAMETER_SCOPE_INVALID',
            '$.queries.filter.value',
            'query parameter references belong only to the aggregate query that declares them',
            'use a canonical scalar or declare an aggregate query parameter',
            query.queryId,
          ),
        );
      });
    }
  }
  for (const operation of packageRevision.operations) {
    visitFieldComparisons(operation.precondition, (comparison, path) => {
      validateComparisonValue(
        comparison,
        fieldDefinitions.get(comparison.field.targetId),
        `$.operations.precondition${path}.value`,
        operation.operationId,
        diagnostics,
      );
    });
    visitQueryParameterReferences(operation.precondition, () => {
      diagnostics.push(
        diagnostic(
          'CANON_QUERY_PARAMETER_SCOPE_INVALID',
          '$.operations.precondition.value',
          'query parameter references cannot escape their aggregate query',
          'use a canonical scalar operation precondition',
          operation.operationId,
        ),
      );
    });
  }
  for (const surface of packageRevision.surfaces) {
    if (
      queryModule.get(surface.dataSource.targetId) !== surface.module.targetId
    ) {
      diagnostics.push(
        diagnostic(
          'CANON_SURFACE_QUERY_MODULE_MISMATCH',
          '$.surfaces.dataSource',
          'a v0 surface and its data source belong to the same module',
          'use a query owned by the surface module',
          surface.surfaceId,
        ),
      );
    }
  }
  for (const assertion of packageRevision.assertions) {
    const expectsFailure = assertion.expectedOutcome === 'fails';
    if (expectsFailure !== (assertion.expectedDiagnosticCode !== null)) {
      diagnostics.push(
        diagnostic(
          'CANON_ASSERTION_DIAGNOSTIC_MISMATCH',
          '$.assertions.expectedDiagnosticCode',
          'failing assertions name one stable diagnostic code and successful assertions name none',
          expectsFailure ? 'provide the expected diagnostic code' : 'use null',
          assertion.assertionId,
        ),
      );
    }
  }
}

function validateSetCollections(
  packageRevision: VersionedNormalizedApplicationPackage,
  diagnostics: CanonicalDiagnostic[],
): void {
  for (const surface of packageRevision.surfaces) {
    rejectDuplicateStrings(
      surface.statusRoles,
      '$.surfaces.statusRoles',
      surface.surfaceId,
      diagnostics,
    );
  }
  for (const capability of packageRevision.capabilityRequirements) {
    rejectDuplicateStrings(
      capability.declaredEffects,
      '$.capabilityRequirements.declaredEffects',
      capability.capabilityId,
      diagnostics,
    );
    rejectDuplicateStrings(
      capability.requiredProjections,
      '$.capabilityRequirements.requiredProjections',
      capability.capabilityId,
      diagnostics,
    );
  }
  for (const assertion of packageRevision.assertions) {
    rejectDuplicateStrings(
      assertion.evidenceKinds,
      '$.assertions.evidenceKinds',
      assertion.assertionId,
      diagnostics,
    );
  }
  for (const query of packageRevision.queries) {
    rejectDuplicateStrings(
      (query.resolveMatchKeys ?? []).map((matchKey) => matchKey.field.targetId),
      '$.queries.resolveMatchKeys.field',
      query.queryId,
      diagnostics,
    );
  }
}

function rejectDuplicateStrings(
  entries: readonly string[],
  path: string,
  objectId: string,
  diagnostics: CanonicalDiagnostic[],
): void {
  const seen = new Set<string>();
  for (const entry of entries) {
    if (seen.has(entry)) {
      diagnostics.push(
        diagnostic(
          'CANON_SET_MEMBER_DUPLICATE',
          path,
          'set-like collections reject duplicate canonical members',
          'keep one occurrence of the member',
          objectId,
        ),
      );
    }
    seen.add(entry);
  }
}

function validateOrderKeys(
  packageRevision: VersionedNormalizedApplicationPackage,
  diagnostics: CanonicalDiagnostic[],
): void {
  const collections: Array<{
    entries: Array<{ orderKey: number }>;
    objectId: string;
    path: string;
  }> = [
    {
      entries: packageRevision.modules,
      objectId: packageRevision.package.packageId,
      path: '$.modules',
    },
    ...orderCollectionsByOwner(
      packageRevision.entities,
      (entry) => entry.module.targetId,
      '$.entities',
    ),
    ...orderCollectionsByOwner(
      packageRevision.fields,
      (entry) => entry.entity.targetId,
      '$.fields',
    ),
    ...orderCollectionsByOwner(
      packageRevision.relations,
      (entry) => entry.sourceEntity.targetId,
      '$.relations',
    ),
    ...packageRevision.fields.flatMap((field) =>
      field.fieldType.kind === 'enumFieldType'
        ? [
            {
              entries: field.fieldType.options,
              objectId: field.fieldId,
              path: '$.fields.fieldType.options',
            },
          ]
        : [],
    ),
    ...packageRevision.stateMachines.map((machine) => ({
      entries: machine.states,
      objectId: machine.machineId,
      path: '$.stateMachines.states',
    })),
    ...packageRevision.stateMachines.map((machine) => ({
      entries: machine.transitions,
      objectId: machine.machineId,
      path: '$.stateMachines.transitions',
    })),
    ...packageRevision.surfaces.map((surface) => ({
      entries: surface.slots,
      objectId: surface.surfaceId,
      path: '$.surfaces.slots',
    })),
    ...packageRevision.queries.map((query) => ({
      entries:
        query.queryType === 'aggregate' ? query.parameters : query.selections,
      objectId: query.queryId,
      path:
        query.queryType === 'aggregate'
          ? '$.queries.parameters'
          : '$.queries.selections',
    })),
    ...packageRevision.queries.map((query) => ({
      entries: query.resolveMatchKeys ?? [],
      objectId: query.queryId,
      path: '$.queries.resolveMatchKeys',
    })),
  ];
  for (const collection of collections) {
    const seen = new Set<number>();
    for (const entry of collection.entries) {
      if (seen.has(entry.orderKey)) {
        diagnostics.push(
          diagnostic(
            'CANON_ORDER_KEY_DUPLICATE',
            collection.path,
            'ordered siblings use unique explicit orderKey values',
            'assign a distinct integer orderKey; array position has no meaning',
            collection.objectId,
          ),
        );
      }
      seen.add(entry.orderKey);
    }
  }
}

function validateAuthoredDerivedStateFields(
  authored: VersionedAuthoredApplicationPackage,
): void {
  const diagnostics: CanonicalDiagnostic[] = [];
  for (const machine of authored.stateMachines) {
    if (
      machine.stateField !== undefined &&
      canonicalize(machine.stateField) !==
        canonicalize(
          derivedStateField(machine.machineId, authored.languageVersion),
        )
    ) {
      diagnostics.push(
        diagnostic(
          'CANON_DERIVED_STATE_FIELD_INVALID',
          '$.stateMachines.stateField',
          'the state field is compiler-derived from machine identity and stores only canonical stateId values',
          'omit stateField in authored form or use the exact normalized derived field',
          machine.machineId,
        ),
      );
    }
  }
  if (diagnostics.length > 0) throw new CanonicalModelError(diagnostics);
}

/**
 * The materialized form of a machine's state field. Every property is derived
 * from the machine, so the authored surface gains nothing and the field cannot
 * disagree with the states it admits:
 *
 * - `options` ARE the machine's states, so `stateId` and `optionId` are one
 *   identity rather than two that must be kept in step. This is why the state
 *   ids move out of the `stateMachines` id family in `collectIds`.
 * - `declaredDefault` carries `initialState`, so a generic create seeds the
 *   state without the caller naming it -- a caller that could choose the
 *   initial state could forge one.
 * - `presence: 'required'` with that default is what makes the column
 *   non-null without making it caller-constructible; the compiled input
 *   contract excludes it, exactly as `systemInput` excludes `legalEntityId`.
 * - `orderKey: 0` places state ahead of every authored field, which start at
 *   10 by convention, and is stable because a machine owns exactly one.
 */
interface StateMachineForMaterialization {
  readonly entity: unknown;
  readonly lifecycle: string;
  readonly initialState: { readonly targetId: string };
  readonly schemaVersion: string;
  readonly stateField: { readonly fieldId: string };
  readonly states: readonly {
    readonly label: string;
    readonly orderKey: number;
    readonly stateId: string;
  }[];
}

function materializeStateFields(packageRevision: {
  readonly fields: readonly { readonly fieldId: string }[];
  readonly stateMachines: readonly StateMachineForMaterialization[];
}): VersionedNormalizedApplicationPackage['fields'] {
  const existing = new Map(
    packageRevision.fields.map((field) => [field.fieldId, field]),
  );
  const diagnostics: CanonicalDiagnostic[] = [];
  const derived = packageRevision.stateMachines.map((machine) =>
    derivedStateFieldDefinition(machine),
  );
  packageRevision.stateMachines.forEach((machine, index) => {
    const collision = existing.get(machine.stateField.fieldId);
    if (collision === undefined) return;
    // Skipping on a bare ID match lets an AUTHORED field of any shape occupy
    // the state carrier: a required text field with the derived id and a
    // matching default suppresses generation and counterfeits the column, and
    // every downstream control still passes because the id is present. The ID
    // ownership this cut moved out of `stateMachines` in `collectIds` rests on
    // the collision BEING the derived field, so that is what is checked --
    // kind, entity, options, default and all.
    if (canonicalize(collision) !== canonicalize(derived[index])) {
      diagnostics.push(
        diagnostic(
          'CANON_STATE_FIELD_COLLISION',
          '$.fields',
          "a machine's state field identity is owned by the machine and materialized from it",
          'remove the authored field carrying the derived state identity',
          machine.stateField.fieldId,
        ),
      );
    }
  });
  if (diagnostics.length > 0) throw new CanonicalModelError(diagnostics);
  return packageRevision.stateMachines
    .filter((machine) => !existing.has(machine.stateField.fieldId))
    .map((machine) => derivedStateFieldDefinition(machine));
}

/**
 * ONE definition, used both to generate the field and to check a colliding
 * authored field against it. Two copies of this shape would drift, and a guard
 * that drifts from what it guards is worse than no guard.
 */
function derivedStateFieldDefinition(
  machine: StateMachineForMaterialization,
): VersionedNormalizedApplicationPackage['fields'][number] {
  return {
    classification: 'internal',
    collation: 'binary',
    defaultSemantics: 'declaredDefault',
    defaultValue: {
      kind: 'textValue',
      schemaVersion: machine.schemaVersion,
      value: machine.initialState.targetId,
    },
    entity: machine.entity,
    fieldId: machine.stateField.fieldId,
    fieldType: {
      kind: 'enumFieldType',
      options: machine.states.map((state) => ({
        kind: 'enumOption',
        label: state.label,
        optionId: state.stateId,
        orderKey: state.orderKey,
        schemaVersion: machine.schemaVersion,
      })),
      schemaVersion: machine.schemaVersion,
    },
    kind: 'fieldDefinition',
    label: 'State',
    lifecycle: machine.lifecycle,
    orderKey: 0,
    presence: 'required',
    reportable: true,
    schemaVersion: machine.schemaVersion,
    searchable: false,
  } as unknown as VersionedNormalizedApplicationPackage['fields'][number];
}

function derivedStateField(
  machineId: string,
  schemaVersion: CanonicalLanguageVersion,
): {
  fieldId: string;
  kind: 'derivedStateField';
  schemaVersion: CanonicalLanguageVersion;
  valueKind: 'stateId';
} {
  const separator = machineId.indexOf(':');
  const namespace = machineId.slice(0, separator);
  const localIdentity = machineId.slice(separator + 1);
  return {
    fieldId: `${namespace}:derived_state_field.${localIdentity}`,
    kind: 'derivedStateField',
    schemaVersion,
    valueKind: 'stateId',
  };
}

function orderCollectionsByOwner<T extends { orderKey: number }>(
  entries: readonly T[],
  ownerId: (entry: T) => string,
  path: string,
): Array<{ entries: T[]; objectId: string; path: string }> {
  const grouped = new Map<string, T[]>();
  for (const entry of entries) {
    const owner = ownerId(entry);
    const siblings = grouped.get(owner) ?? [];
    siblings.push(entry);
    grouped.set(owner, siblings);
  }
  return [...grouped.entries()]
    .sort(([left], [right]) => compareCodeUnits(left, right))
    .map(([objectId, siblings]) => ({ entries: siblings, objectId, path }));
}

function normalizePredicate(
  predicate: VersionedPredicateExpression,
  depth: number,
  fieldTypes: ReadonlyMap<string, FieldType>,
): VersionedPredicateExpression {
  if (depth > STRUCTURAL_LIMITS_V0.maximumExpressionDepth) {
    throw new CanonicalModelError([
      diagnostic(
        'CANON_LIMIT_EXPRESSION_DEPTH',
        '$',
        `predicate depth must not exceed ${STRUCTURAL_LIMITS_V0.maximumExpressionDepth}`,
        'split the predicate into a registered typed capability',
      ),
    ]);
  }
  if (predicate.kind === 'notPredicate') {
    return {
      ...predicate,
      term: normalizePredicate(predicate.term, depth + 1, fieldTypes),
    } as VersionedPredicateExpression;
  }
  if (predicate.kind === 'allPredicate' || predicate.kind === 'anyPredicate') {
    const terms = predicate.terms
      .map((term) => normalizePredicate(term, depth + 1, fieldTypes))
      .sort((left, right) =>
        compareCodeUnits(canonicalize(left), canonicalize(right)),
      );
    return { ...predicate, terms } as VersionedPredicateExpression;
  }
  if (predicate.kind === 'fieldComparisonPredicate') {
    return {
      ...predicate,
      value:
        predicate.value.kind === 'queryParameterReference'
          ? predicate.value
          : normalizeScalarForField(
              predicate.value,
              fieldTypes.get(predicate.field.targetId),
            ),
    } as VersionedPredicateExpression;
  }
  return predicate;
}

function normalizeScalarForField(
  value: CanonicalScalar,
  fieldType: FieldType | undefined,
): CanonicalScalar {
  if (value.kind === 'timeValue' && fieldType?.kind === 'timeFieldType') {
    const [whole, fraction] = value.value.split('.');
    return {
      ...value,
      value:
        fieldType.precision === 'millisecond'
          ? `${whole}.${fraction ?? '000'}`
          : fraction === undefined || fraction === '000'
            ? whole!
            : value.value,
    };
  }
  if (
    value.kind === 'dateTimeValue' &&
    fieldType?.kind === 'dateTimeFieldType'
  ) {
    return {
      ...value,
      value: canonicalDateTime(
        value.value,
        fieldType.precision,
        fieldType.timezoneSemantics,
      ),
    };
  }
  return value;
}

function canonicalDateTime(
  value: string,
  precision: 'second' | 'millisecond',
  timezoneSemantics: 'utcInstant' | 'offsetDateTime',
): string {
  const match =
    /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{3}))?(Z|[+-]\d{2}:\d{2})$/.exec(
      value,
    );
  if (!match) return value;
  const fraction = match[2] ?? '000';
  if (precision === 'second' && fraction !== '000') return value;
  if (timezoneSemantics === 'offsetDateTime') {
    const offset = match[3] === 'Z' ? '+00:00' : match[3];
    return `${match[1]}${precision === 'millisecond' ? `.${fraction}` : ''}${offset}`;
  }
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime())) return value;
  const iso = instant.toISOString();
  if (!/^\d{4}-/.test(iso)) return value;
  return precision === 'millisecond' ? iso : `${iso.slice(0, 19)}Z`;
}

function defaultPredicate(
  schemaVersion: CanonicalLanguageVersion,
): VersionedPredicateExpression {
  return {
    kind: 'booleanPredicate',
    schemaVersion,
    value: true,
  };
}

function normalizationProfileFor(
  languageVersion: CanonicalLanguageVersion,
): CanonicalNormalizationProfileVersion {
  return canonicalLanguageProfileFor(languageVersion)
    .normalizationProfileVersion;
}

function languageHasV2Features(
  languageVersion: CanonicalLanguageVersion,
): boolean {
  const featureLevel =
    canonicalLanguageProfileFor(languageVersion).featureLevel;
  // Feature levels are cumulative. Leaving a newly cut version out of a
  // predecessor's check is how a version cut silently drops a released rule.
  return (
    featureLevel === 'v2' ||
    featureLevel === 'v3' ||
    featureLevel === 'v4' ||
    featureLevel === 'v5' ||
    featureLevel === 'v6'
  );
}

function enforceFamilyBounds(
  authored:
    VersionedAuthoredApplicationPackage | VersionedNormalizedApplicationPackage,
): void {
  const diagnostics: CanonicalDiagnostic[] = [];
  for (const [family, maximum] of Object.entries(
    STRUCTURAL_LIMITS_V0.families,
  )) {
    const entries = (authored as unknown as Record<string, unknown>)[family];
    if (!Array.isArray(entries)) continue;
    const count = entries.length;
    if (count > maximum) {
      diagnostics.push(
        diagnostic(
          'CANON_LIMIT_FAMILY_COUNT',
          `$.${family}`,
          `${family} count must not exceed ${maximum}`,
          'split the package before compilation',
          authored.package.packageId,
        ),
      );
    }
  }
  if (diagnostics.length > 0) throw new CanonicalModelError(diagnostics);
}

function enforceValueBounds(value: unknown): void {
  const diagnostics: CanonicalDiagnostic[] = [];
  // The path is one stack of segments (an index or a key), printed only for
  // a diagnostic; a string's scalars are counted only when its UTF-16 length
  // (never fewer units than scalars) is over the limit.
  const segments: (string | number)[] = [];
  const path = () =>
    '$' +
    segments
      .map((segment) =>
        typeof segment === 'number' ? `[${segment}]` : `.${segment}`,
      )
      .join('');
  const visit = (entry: unknown): void => {
    if (typeof entry === 'string') {
      if (
        entry.length > STRUCTURAL_LIMITS_V0.maximumStringScalars &&
        [...entry].length > STRUCTURAL_LIMITS_V0.maximumStringScalars
      ) {
        diagnostics.push(
          diagnostic(
            'CANON_LIMIT_STRING_SCALARS',
            path(),
            `strings must not exceed ${STRUCTURAL_LIMITS_V0.maximumStringScalars} Unicode scalars`,
            'use bounded external documentation or a shorter label',
          ),
        );
      }
      return;
    }
    if (Array.isArray(entry)) {
      if (entry.length > STRUCTURAL_LIMITS_V0.maximumCollectionCount) {
        diagnostics.push(
          diagnostic(
            'CANON_LIMIT_COLLECTION_COUNT',
            path(),
            `collections must not exceed ${STRUCTURAL_LIMITS_V0.maximumCollectionCount} members`,
            'split the package or collection',
          ),
        );
      }
      for (let index = 0; index < entry.length; index += 1) {
        if (!(index in entry)) continue;
        segments.push(index);
        visit(entry[index]);
        segments.pop();
      }
      return;
    }
    if (typeof entry === 'object' && entry !== null) {
      for (const [key, child] of Object.entries(entry)) {
        segments.push(key);
        visit(child);
        segments.pop();
      }
    }
  };
  visit(value);
  if (diagnostics.length > 0) throw new CanonicalModelError(diagnostics);
}

function referenceIndex(
  packageRevision: VersionedNormalizedApplicationPackage,
): Map<string, Set<string>> {
  const capabilities = new Set(
    packageRevision.capabilityRequirements.map((entry) => entry.capabilityId),
  );
  return new Map<string, Set<string>>([
    [
      'moduleReference',
      new Set(packageRevision.modules.map((entry) => entry.moduleId)),
    ],
    [
      'entityReference',
      new Set(packageRevision.entities.map((entry) => entry.entityId)),
    ],
    [
      'fieldReference',
      new Set(packageRevision.fields.map((entry) => entry.fieldId)),
    ],
    [
      'stateMachineReference',
      new Set(packageRevision.stateMachines.map((entry) => entry.machineId)),
    ],
    [
      'stateReference',
      new Set(
        packageRevision.stateMachines.flatMap((entry) =>
          entry.states.map((state) => state.stateId),
        ),
      ),
    ],
    [
      'transitionReference',
      new Set(
        packageRevision.stateMachines.flatMap((entry) =>
          entry.transitions.map((transition) => transition.transitionId),
        ),
      ),
    ],
    [
      'surfaceReference',
      new Set(packageRevision.surfaces.map((entry) => entry.surfaceId)),
    ],
    [
      'queryReference',
      new Set(packageRevision.queries.map((entry) => entry.queryId)),
    ],
    [
      'operationReference',
      new Set(packageRevision.operations.map((entry) => entry.operationId)),
    ],
    [
      'permissionReference',
      new Set(packageRevision.permissions.map((entry) => entry.permissionId)),
    ],
    [
      'storageMappingReference',
      new Set(
        packageRevision.storageMappings.map((entry) => entry.storageMappingId),
      ),
    ],
    ['capabilityReference', capabilities],
    ['opaqueSurfaceContentReference', capabilities],
    ['unitReference', capabilities],
  ]);
}

function collectIds(
  packageRevision: VersionedNormalizedApplicationPackage,
): Record<string, string[]> {
  return {
    package: [packageRevision.package.packageId],
    modules: packageRevision.modules.map((entry) => entry.moduleId),
    entities: packageRevision.entities.map((entry) => entry.entityId),
    fields: packageRevision.fields.flatMap((entry) => [
      entry.fieldId,
      ...(entry.fieldType.kind === 'enumFieldType'
        ? entry.fieldType.options.map((option) => option.optionId)
        : []),
    ]),
    relations: packageRevision.relations.map((entry) => entry.relationId),
    // One identity, one owner. From v5 the state field and the state ids are
    // owned by the `fields` family, because normalization materializes them
    // there as a field and its enum options; claiming them here as well is
    // what `CANON_ID_DUPLICATE` exists to catch. Below v5 the machine remains
    // their only owner and nothing moves.
    stateMachines: packageRevision.stateMachines.flatMap((entry) =>
      languageHasMaterializedStateFields(packageRevision.languageVersion)
        ? [
            entry.machineId,
            ...entry.transitions.map((transition) => transition.transitionId),
          ]
        : [
            entry.machineId,
            entry.stateField.fieldId,
            ...entry.states.map((state) => state.stateId),
            ...entry.transitions.map((transition) => transition.transitionId),
          ],
    ),
    surfaces: packageRevision.surfaces.flatMap((entry) => [
      entry.surfaceId,
      ...(entry.renderer ? [entry.renderer.rendererId] : []),
      ...entry.slots.map((slot) => slot.slotId),
    ]),
    queries: packageRevision.queries.flatMap((entry) => [
      entry.queryId,
      ...(entry.resolveMatchKeys ?? []).map((matchKey) => matchKey.matchKeyId),
      ...(entry.queryType === 'aggregate'
        ? [
            entry.aggregate.selectionId,
            ...entry.parameters.map((parameter) => parameter.parameterId),
          ]
        : entry.selections.map((selection) => selection.selectionId)),
    ]),
    operations: packageRevision.operations.map((entry) => entry.operationId),
    permissions: packageRevision.permissions.map((entry) => entry.permissionId),
    assertions: packageRevision.assertions.map((entry) => entry.assertionId),
    storageMappings: packageRevision.storageMappings.map(
      (entry) => entry.storageMappingId,
    ),
    capabilityRequirements: packageRevision.capabilityRequirements.map(
      (entry) => entry.capabilityId,
    ),
    ...('impactAnalyses' in packageRevision ? { impactAnalyses: [] } : {}),
  };
}

function sortById<T extends Record<K, string>, K extends keyof T>(
  entries: readonly T[],
  idKey: K,
): T[] {
  return [...entries].sort((left, right) =>
    compareCodeUnits(left[idKey], right[idKey]),
  );
}

function sortByOrderAndId<
  T extends { orderKey: number } & Record<K, string>,
  K extends keyof T,
>(entries: readonly T[], idKey: K): T[] {
  return [...entries].sort(
    (left, right) =>
      left.orderKey - right.orderKey ||
      compareCodeUnits(left[idKey], right[idKey]),
  );
}

function sortByOwnerOrderAndId<
  T extends { orderKey: number } & Record<K, string>,
  K extends keyof T,
>(entries: readonly T[], ownerId: (entry: T) => string, idKey: K): T[] {
  return [...entries].sort(
    (left, right) =>
      compareCodeUnits(ownerId(left), ownerId(right)) ||
      left.orderKey - right.orderKey ||
      compareCodeUnits(left[idKey], right[idKey]),
  );
}

function sortedStrings<T extends string>(entries: readonly T[]): T[] {
  return [...entries].sort(compareCodeUnits);
}

function namespaceOf(id: string): string {
  return id.slice(0, id.indexOf(':'));
}

function acceptedAlternativeFor(code: string): string {
  const alternatives: Record<string, string> = {
    CANON_KIND_UNSUPPORTED: 'use a documented kind discriminator',
    CANON_RELATION_CARDINALITY_UNSUPPORTED:
      'use cardinality manyToOne until another cardinality has executing semantics',
    CANON_SCHEMA_INVALID:
      'use the exported authored schema and canonical example',
    CANON_SURFACE_ARCHETYPE_UNSUPPORTED:
      'use home, list, record, task, or builder',
    CANON_SURFACE_DISCLOSURE_TIER_NOT_DEFERRABLE:
      'declare always, the only honourable tier at slot granularity',
    CANON_SURFACE_DISCLOSURE_TIER_UNHONOURED:
      'declare progressive or always; onDemand has no fetch-on-expand to honour it',
    CANON_SURFACE_SLOT_UNSUPPORTED:
      'use a named slot declared by the selected archetype',
    CANON_SURFACE_STATUS_ROLE_UNSUPPORTED:
      'use success, attention, blocked, or inProgress',
    CANON_VERSION_UNSUPPORTED: `use a supported version through ${LATEST_LANGUAGE_VERSION}`,
  };
  return alternatives[code] ?? alternatives.CANON_SCHEMA_INVALID!;
}

function findObjectId(input: unknown, path: PropertyKey[]): string | null {
  let current = input;
  const candidates: unknown[] = [];
  for (const part of path) {
    if (typeof current !== 'object' || current === null) break;
    candidates.push(current);
    current = (current as Record<PropertyKey, unknown>)[part];
  }
  candidates.push(current);
  for (const candidate of candidates.reverse()) {
    if (typeof candidate !== 'object' || candidate === null) continue;
    const object = candidate as Record<string, unknown>;
    const kind = typeof object.kind === 'string' ? object.kind : null;
    const identityKey = kind === null ? null : IDENTITY_KEY_BY_KIND[kind];
    if (identityKey && typeof object[identityKey] === 'string') {
      return object[identityKey];
    }
    for (const key of OWNED_IDENTITY_KEYS) {
      if (typeof object[key] === 'string') return object[key];
    }
  }
  return null;
}

const IDENTITY_KEY_BY_KIND: Readonly<Record<string, string>> = Object.freeze({
  applicationPackageRevision: 'packageId',
  assertionDefinition: 'assertionId',
  capabilityRequirement: 'capabilityId',
  derivedStateField: 'fieldId',
  entityDefinition: 'entityId',
  enumOption: 'optionId',
  fieldDefinition: 'fieldId',
  moduleDefinition: 'moduleId',
  operationDefinition: 'operationId',
  packageDefinition: 'packageId',
  permissionDefinition: 'permissionId',
  queryDefinition: 'queryId',
  queryAggregateSelection: 'selectionId',
  queryParameterDefinition: 'parameterId',
  querySelection: 'selectionId',
  resolveMatchKey: 'matchKeyId',
  relationDefinition: 'relationId',
  rendererForm: 'rendererId',
  stateDefinition: 'stateId',
  stateMachineDefinition: 'machineId',
  storageMappingDefinition: 'storageMappingId',
  surfaceDefinition: 'surfaceId',
  surfaceSlot: 'slotId',
  transitionDefinition: 'transitionId',
});

const OWNED_IDENTITY_KEYS = Object.freeze([
  'assertionId',
  'capabilityId',
  'entityId',
  'fieldId',
  'matchKeyId',
  'machineId',
  'moduleId',
  'operationId',
  'optionId',
  'packageId',
  'permissionId',
  'parameterId',
  'queryId',
  'relationId',
  'rendererId',
  'selectionId',
  'slotId',
  'stateId',
  'storageMappingId',
  'surfaceId',
  'transitionId',
] as const);

function visitPredicate(
  predicate: VersionedPredicateExpression,
  visit: (
    reference: CanonicalReference,
    path: string,
    expectedKind: 'fieldReference' | 'unitReference',
  ) => void,
  path = '',
): void {
  if (predicate.kind === 'fieldComparisonPredicate') {
    visit(predicate.field, `${path}.field`, 'fieldReference');
    if (predicate.value.kind === 'quantityValue') {
      visit(
        predicate.value.baseUnit,
        `${path}.value.baseUnit`,
        'unitReference',
      );
    }
  } else if (predicate.kind === 'notPredicate') {
    visitPredicate(predicate.term, visit, `${path}.term`);
  } else if (
    predicate.kind === 'allPredicate' ||
    predicate.kind === 'anyPredicate'
  ) {
    predicate.terms.forEach((term, index) =>
      visitPredicate(term, visit, `${path}.terms[${index}]`),
    );
  }
}

type FieldComparison = Extract<
  VersionedPredicateExpression,
  { kind: 'fieldComparisonPredicate' }
>;
type NormalizedFieldDefinition =
  VersionedNormalizedApplicationPackage['fields'][number];

function visitFieldComparisons(
  predicate: VersionedPredicateExpression,
  visit: (comparison: FieldComparison, path: string) => void,
  path = '',
): void {
  if (predicate.kind === 'fieldComparisonPredicate') {
    visit(predicate, path);
  } else if (predicate.kind === 'notPredicate') {
    visitFieldComparisons(predicate.term, visit, `${path}.term`);
  } else if (
    predicate.kind === 'allPredicate' ||
    predicate.kind === 'anyPredicate'
  ) {
    predicate.terms.forEach((term, index) =>
      visitFieldComparisons(term, visit, `${path}.terms[${index}]`),
    );
  }
}

function validateComparisonValue(
  comparison: FieldComparison,
  field: NormalizedFieldDefinition | undefined,
  path: string,
  objectId: string,
  diagnostics: CanonicalDiagnostic[],
): void {
  if (!field) return;
  const value = comparison.value;
  if (value.kind === 'queryParameterReference') return;
  const expectedKind: Record<
    FieldType['kind'],
    CanonicalScalar['kind'] | null
  > = {
    addressFieldType: null,
    booleanFieldType: 'booleanValue',
    dateFieldType: 'dateValue',
    dateTimeFieldType: 'dateTimeValue',
    enumFieldType: 'textValue',
    exactDecimalFieldType: 'exactDecimalValue',
    integerFieldType: 'integerValue',
    moneyFieldType: 'moneyValue',
    quantityFieldType: 'quantityValue',
    textFieldType: 'textValue',
    timeFieldType: 'timeValue',
  };
  let valid = value.kind === expectedKind[field.fieldType.kind];
  if (valid) {
    switch (field.fieldType.kind) {
      case 'textFieldType':
        valid =
          value.kind === 'textValue' &&
          [...value.value].length <= field.fieldType.maximumLength;
        break;
      case 'exactDecimalFieldType':
        valid =
          value.kind === 'exactDecimalValue' &&
          decimalFits(
            value.value,
            field.fieldType.precision,
            field.fieldType.scale,
          );
        break;
      case 'moneyFieldType':
        valid =
          value.kind === 'moneyValue' &&
          value.currencyCode === field.fieldType.currencyCode &&
          value.minorUnit === field.fieldType.minorUnit &&
          decimalFits(
            value.value,
            field.fieldType.precision,
            field.fieldType.scale,
          );
        break;
      case 'quantityFieldType':
        valid =
          value.kind === 'quantityValue' &&
          value.baseUnit.kind === 'unitReference' &&
          value.baseUnit.targetId === field.fieldType.baseUnit.targetId &&
          decimalFits(
            value.value,
            field.fieldType.precision,
            field.fieldType.scale,
          );
        break;
      case 'timeFieldType':
        valid =
          value.kind === 'timeValue' &&
          (field.fieldType.precision === 'millisecond'
            ? /^\d{2}:\d{2}:\d{2}\.\d{3}$/.test(value.value)
            : /^\d{2}:\d{2}:\d{2}$/.test(value.value));
        break;
      case 'dateTimeFieldType':
        valid =
          value.kind === 'dateTimeValue' &&
          canonicalDateTimePattern(
            field.fieldType.precision,
            field.fieldType.timezoneSemantics,
          ).test(value.value);
        break;
      case 'enumFieldType':
        valid =
          value.kind === 'textValue' &&
          field.fieldType.options.some(
            (option) => option.optionId === value.value,
          );
        break;
      default:
        break;
    }
  }
  if (!valid) {
    diagnostics.push(
      diagnostic(
        'CANON_PREDICATE_VALUE_INVALID',
        path,
        'a field comparison value matches the field type, precision, scale, currency, timezone, or base-unit contract',
        `use ${expectedKind[field.fieldType.kind]} encoded for field ${field.fieldId}`,
        objectId,
      ),
    );
  }
}

function visitQueryParameterReferences(
  predicate: VersionedPredicateExpression,
  visit: (
    reference: QueryParameterReference,
    comparison: FieldComparison,
  ) => void,
): void {
  visitFieldComparisons(predicate, (comparison) => {
    if (comparison.value.kind === 'queryParameterReference') {
      visit(comparison.value, comparison);
    }
  });
}

function decimalFits(value: string, precision: number, scale: number): boolean {
  const unsigned = value.startsWith('-') ? value.slice(1) : value;
  const [integer, fraction = ''] = unsigned.split('.');
  const integerDigits = integer === '0' ? 0 : integer!.length;
  const totalDigits = Math.max(1, integerDigits + fraction.length);
  return (
    fraction.length <= scale &&
    integerDigits <= precision - scale &&
    totalDigits <= precision
  );
}

function canonicalDateTimePattern(
  precision: 'second' | 'millisecond',
  timezoneSemantics: 'utcInstant' | 'offsetDateTime',
): RegExp {
  const fraction = precision === 'millisecond' ? '\\.\\d{3}' : '';
  const zone = timezoneSemantics === 'utcInstant' ? 'Z' : '[+-]\\d{2}:\\d{2}';
  return new RegExp(
    `^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}${fraction}${zone}$`,
  );
}

function visitObjects(
  value: unknown,
  visit: (object: Record<string, unknown>) => void,
): void {
  if (Array.isArray(value)) {
    value.forEach((entry) => visitObjects(entry, visit));
  } else if (typeof value === 'object' && value !== null) {
    const object = value as Record<string, unknown>;
    visit(object);
    Object.values(object).forEach((entry) => visitObjects(entry, visit));
  }
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach((entry) => deepFreeze(entry));
  }
  return value;
}
