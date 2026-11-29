import {
  MAXIMUM_LINE_RELATIONS,
  MAXIMUM_LIFECYCLE_STATES,
  RecordTemplateBindingSchema,
  templateBindingDigest,
  templateBindingConflict,
  recordTemplateOffers,
  type TemplateSource,
  type RecordTemplateBinding,
} from '@north-star/canonical-model';
import { applyMapRevision } from './map-revision.js';
import {
  compilePresentation,
  PresentationProblem,
} from '../../canonical-model/src/surface-presentation.js';
import { type PopupRevision } from '../../canonical-model/src/popup-actions.js';
import type { ReplayOrigin } from './upgrade-diagnostics.js';
import { applyReportRevision, supersededReports } from './report-revision.js';
import { applyMeasureRevision } from './measure-revision.js';
import type { ReportCatalogSource } from '../../canonical-model/src/declared-report.js';
import {
  applyBoardRevision,
  type BoardApplyProblem,
  type BoardCheck,
  supersededBoardRevisions,
} from './board-revision.js';
import {
  applyLayoutRevision,
  historicalLayout,
  type LayoutReplay,
  placeAddedLayoutField,
} from './layout-revision.js';
import type {
  BoardSource,
  LayoutDefinition,
} from '@north-star/canonical-model';
import {
  CURRENCY_MINOR_UNITS_V0,
  CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS,
  LOGICAL_DECIMAL_PRECISION,
  LONG_TEXT_MAXIMUM_LENGTH,
  logicalUnitId,
  isNarrowableOperationId,
  canonicalize,
  normalizeApplicationPackage,
  CanonicalModelError,
} from '@north-star/canonical-model';
import type {
  CustomField,
  CustomizationPatch,
  SingleCustomizationPatch,
  UnsupportedCustomization,
} from './patch.js';
import {
  MAXIMUM_LIFECYCLE_TRANSITIONS,
  STORED_MONEY_CURRENCIES,
  unsupported,
} from './patch.js';
import type { DerivedValueTerm } from './derived-value.js';
import {
  DEFAULT_MAXIMUM_LINES,
  MAXIMUM_ROLLUP_PRECISION,
} from '../../canonical-model/src/line-totals.js';

/**
 * Patch application: an ordered patch chain applied to the first-party
 * AUTHORED application package yields the tenant's authored package, which the
 * canonical model then normalizes into the child revision (ADR-0013, plan
 * §5.6). Normalized bytes do not re-normalize, so the authored form is the
 * only base a patch can be applied to; the caller proves the base by comparing
 * its normalization against the parent revision's stored bytes.
 *
 * Pure and deterministic: the same base and the same chain give the same bytes.
 */

const version = 'v6' as const;

/** Every tenant-authored canonical id carries this prefix in its local part. */
export const TENANT_LOCAL_PREFIX = 'custom_' as const;

/**
 * Plan §10.6 for v1. A tenant may add a field or arrange a list on its own
 * record types, and on these first-party masters and document headers, whose
 * rows people enter through generic operations. The published inventory
 * posting set names only single fields of them (`item.base_unit`,
 * `item.lifecycle`, `location.lifecycle`), never the whole record, and a new
 * field is never one of those. Every other first-party entity -- lines,
 * posted facts, balances, reservations, counts, settings, and records a
 * capability without a published set writes -- is treated as inside a Tier B
 * dependency set, and a patch targeting it is refused.
 */
export { CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS } from '@north-star/canonical-model';

export type CustomizationRefusalCode =
  | 'CUSTOMIZE_CHOICE_PLATFORM_OWNED'
  | 'CUSTOMIZE_DUPLICATE_LABEL'
  | 'CUSTOMIZE_RECORD_TYPE_EXISTS'
  | 'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET'
  | 'CUSTOMIZE_TARGET_NOT_CHOICE'
  | 'CUSTOMIZE_TARGET_NOT_FOUND'
  | 'CUSTOMIZE_LIST_VIEW_INVALID'
  | 'CUSTOMIZE_FIELD_NOT_ON_LIST'
  | 'CUSTOMIZE_RECORD_TEMPLATE_CONFLICT'
  | 'CUSTOMIZE_MAP_CONFLICT'
  | 'CUSTOMIZE_BOARD_CONFLICT'
  | 'CUSTOMIZE_REPORT_CONFLICT'
  | 'CUSTOMIZE_LAYOUT_CONFLICT'
  | 'CUSTOMIZE_POPUP_CONFLICT'
  | 'CUSTOMIZE_PRESENTATION_CONFLICT';

export interface CustomizationRefusal {
  readonly code: CustomizationRefusalCode;
  readonly message: string;
  readonly patchIndex: number;
  readonly status: 'refused';
}

export interface AppliedCustomization {
  readonly authored: Record<string, unknown>;
  /** Evaluator bindings for the permissions the chain declares (ADR AUTH). */
  readonly permissionBindings: readonly CustomPermissionBinding[];
  readonly status: 'applied';
}

export interface CustomPermissionBinding {
  readonly action: string;
  readonly permissionId: string;
  readonly resource: string;
}

export type CustomizationApplication =
  | AppliedCustomization
  | CustomizationRefusal
  | (UnsupportedCustomization & { readonly patchIndex: number });

type Json = Record<string, unknown>;

export function applyCustomizationPatches(
  base: Readonly<Json>,
  patches: readonly CustomizationPatch[],
  origins?: readonly ReplayOrigin[],
): CustomizationApplication {
  const authored = structuredClone(base) as Json;
  const previous: SingleCustomizationPatch[] = [];
  const superseded = {
    addBoardViewRevision: supersededBoardRevisions(patches),
    addMapViewRevision: supersededBoardRevisions(patches),
    addRecordTemplateBindingRevision: supersededBoardRevisions(
      patches,
      'addRecordTemplateBindingRevision',
    ),
  };
  const pastReports = supersededReports(patches);
  for (const [index, change] of patches.entries()) {
    const members = change.kind === 'changeSet' ? change.patches : [change];
    for (const patch of members) {
      let layoutReplay: LayoutReplay | undefined;
      const origin = origins?.[index];
      if (patch.kind === 'addLayoutRevision' && origin?.differentBase) {
        const parent = origin.parent as unknown as LayoutDefinition;
        layoutReplay = historicalLayout(parent, patch);
        if (!layoutReplay)
          return {
            status: 'refused',
            code: 'CUSTOMIZE_LAYOUT_CONFLICT',
            message: 'The recorded layout authoring parent is missing.',
            patchIndex: index,
          };
      }
      const board =
        patch.kind === 'addBoardViewRevision' ||
        patch.kind === 'addRecordTemplateBindingRevision' ||
        patch.kind === 'addMapViewRevision'
          ? {
              check: superseded[patch.kind].has(patch.revisionId)
                ? ('identity' as const)
                : origin?.differentBase
                  ? ('structural' as const)
                  : ('authoring' as const),
            }
          : undefined;
      const outcome = applyOne(
        authored,
        patch,
        previous,
        layoutReplay,
        board,
        (patch.kind === 'addReportRevision' ||
          patch.kind === 'addMeasureRevision') &&
          pastReports.has(patch.revisionId),
      );
      if (outcome) return Object.freeze({ ...outcome, patchIndex: index });
      previous.push(patch);
    }
  }
  // A revision carrying a tenant patch is tenant-authored; the repository
  // checks the revision row against this value.
  if (patches.length > 0) {
    authored.package = {
      ...(authored.package as Json),
      provenance: 'tenantAuthored',
    };
  }
  return Object.freeze({
    authored,
    permissionBindings: customPermissionBindings(authored),
    status: 'applied' as const,
  });
}

/** The evaluator binding every tenant-declared permission needs to compile. */
export function customPermissionBindings(
  authored: Readonly<Json>,
): readonly CustomPermissionBinding[] {
  return Object.freeze(
    list(authored, 'permissions')
      .filter((permission) => isTenantId(String(permission.permissionId ?? '')))
      .map((permission) =>
        Object.freeze({
          action: String(permission.action),
          permissionId: String(permission.permissionId),
          resource: String((permission.resource as Json).targetId),
        }),
      ),
  );
}

export function isTenantId(id: string): boolean {
  return (id.split(':')[1] ?? '').split('.')[1]?.startsWith(TENANT_LOCAL_PREFIX)
    ? true
    : false;
}

type Outcome =
  Omit<CustomizationRefusal, 'patchIndex'> | UnsupportedCustomization;

export const ADD_LINK_LATER_CAPABILITY = 'links on a published record type';

export function addLinkLaterRefusal(): UnsupportedCustomization {
  return unsupported(
    ADD_LINK_LATER_CAPABILITY,
    'Links can be added when the record type is first created; adding one later is coming soon',
  );
}

export function recordTypeEntityId(namespace: string, label: string): string {
  return `${namespace}:entity.${TENANT_LOCAL_PREFIX}${slug(label)}`;
}

/** The record type `addLineTable` creates for a header's lines. */
export function lineTableEntityId(headerEntityId: string): string {
  return `${headerEntityId}_lines`;
}

/**
 * A link starts from a record type created in the same change: a new record
 * type, or a new line table (LINE-ROWS-1). Links stay create-time only, so a
 * published table never gains a relation column.
 */
export function checkCreateTimeLinks(
  change: CustomizationPatch,
): UnsupportedCustomization | null {
  const members = change.kind === 'changeSet' ? change.patches : [change];
  const newTypes: string[] = [];
  for (const member of members) {
    if (member.kind === 'addRecordType') newTypes.push(`label:${member.label}`);
    if (member.kind === 'addLineTable')
      newTypes.push(`entity:${lineTableEntityId(member.entity)}`);
    if (member.kind === 'addLink') {
      const namespace = member.entity.split(':', 1)[0]!;
      if (
        !newTypes.some((created) =>
          created.startsWith('entity:')
            ? created.slice('entity:'.length) === member.entity
            : recordTypeEntityId(namespace, created.slice('label:'.length)) ===
              member.entity,
        )
      )
        return addLinkLaterRefusal();
    }
  }
  return null;
}

export function applyOne(
  authored: Json,
  patch: SingleCustomizationPatch,
  previous: readonly SingleCustomizationPatch[],
  layoutReplay?: LayoutReplay,
  board: { check: BoardCheck; problem?: BoardApplyProblem | undefined } = {
    check: 'authoring',
  },
  /**
   * Upgrade replay of a superseded Report or presentation revision: checked by
   * identity only, as Board's superseded revisions are (rule 10).
   */
  identityOnly = false,
): Outcome | null {
  switch (patch.kind) {
    case 'addDateTimeField':
      return addDateTimeField(authored, patch, previous);
    case 'addAddressField':
      return addField(authored, patch, previous);
    case 'addMapPlacement': {
      if (
        !isTenantId(patch.placementId) ||
        !patch.placementId.startsWith(namespaceOf(authored) + ':placement.')
      )
        return refusal(
          'CUSTOMIZE_TARGET_NOT_FOUND',
          'Use a tenant map placement ID.',
        );
      const { schemaVersion, placementId, sectionId, surfaceId, fieldId } =
        patch;
      const placement = {
        schemaVersion,
        placementId,
        sectionId,
        surfaceId,
        fieldId,
      };
      authored.mapPlacements = [
        ...((authored.mapPlacements as Json[]) ?? []),
        placement,
      ];
      return null;
    }
    case 'addRatePlanVersion': {
      const plans =
        authored.billingPlans === undefined
          ? []
          : list(authored, 'billingPlans');
      const plan = patch.ratePlan;
      if (plans.some((p) => p.id === plan.id && p.version === plan.version))
        return refusal(
          'CUSTOMIZE_DUPLICATE_LABEL',
          `Rate plan ${plan.id} version ${plan.version} already exists.`,
        );
      authored.billingPlans = [...plans, plan];
      return null;
    }
    case 'addRecordType':
      return addRecordType(authored, patch);
    case 'addField':
      return addField(authored, patch, previous);
    case 'addChoice':
      return addChoice(authored, patch.enumField, patch.option);
    case 'addLink':
      return addLink(authored, patch);
    case 'addLineTable':
      return addLineTable(authored, patch);
    case 'declareLifecycle':
      return declareLifecycle(authored, patch);
    case 'extendLifecycle':
      return extendLifecycle(authored, patch);
    case 'declareDocumentTax':
      return declareDocumentTax(authored, patch, previous);
    case 'addRecordTemplateBindingRevision': {
      const source = authored as unknown as TemplateSource;
      const form = list(authored, 'surfaces').find(
        (s) => s.surfaceId === patch.body.formId,
      );
      const prior = form?.recordTemplateBinding as
        RecordTemplateBinding | undefined;
      const { kind, schemaVersion, ...definition } = patch;
      if (
        !form ||
        (prior?.revisionId ?? null) !== patch.predecessor ||
        patch.revisionId === patch.predecessor ||
        previous.some(
          (p) => p.kind === kind && p.revisionId === patch.revisionId,
        ) ||
        templateBindingDigest(patch.body) !== patch.resultDigest ||
        (patch.status === 'retired' &&
          (prior?.status !== 'active' ||
            prior.resultDigest !== patch.resultDigest)) ||
        new Set(patch.body.columns.map((c) => c.fieldId)).size !==
          patch.body.columns.length
      )
        return refusal(
          'CUSTOMIZE_RECORD_TEMPLATE_CONFLICT',
          'The record template predecessor, identity or choices changed.',
        );
      if (patch.status === 'active' && board.check !== 'identity') {
        const offer = recordTemplateOffers(source).find(
          (o) => o.frame.formId === patch.body.formId,
        );
        const conflict = templateBindingConflict(patch, offer);
        if (conflict) {
          const message =
            'The record template contract changed for ' +
            conflict.subject +
            '.';
          board.problem = { message, conflicts: [conflict] };
          return refusal('CUSTOMIZE_RECORD_TEMPLATE_CONFLICT', message);
        }
      }
      void schemaVersion;
      form.recordTemplateBinding =
        RecordTemplateBindingSchema.parse(definition);
      return null;
    }
    case 'addMapViewRevision': {
      if (
        previous.some(
          (p) =>
            p.kind === 'addMapViewRevision' &&
            p.revisionId === patch.revisionId,
        )
      )
        return refusal(
          'CUSTOMIZE_MAP_CONFLICT',
          'This Map revision ID has already been used.',
        );
      const problem = applyMapRevision(
        authored as unknown as BoardSource & { surfaces: Json[] },
        patch,
        board.check,
      );
      if (problem) board.problem = problem;
      return problem
        ? refusal('CUSTOMIZE_MAP_CONFLICT', problem.message)
        : null;
    }
    case 'addReportRevision': {
      if (
        previous.some(
          (p) =>
            p.kind === 'addReportRevision' && p.revisionId === patch.revisionId,
        )
      )
        return refusal(
          'CUSTOMIZE_REPORT_CONFLICT',
          'This report revision ID has already been used.',
        );
      const problem = applyReportRevision(
        authored as unknown as ReportCatalogSource & { surfaces: Json[] },
        patch,
        identityOnly,
      );
      return problem ? refusal('CUSTOMIZE_REPORT_CONFLICT', problem) : null;
    }
    case 'addMeasureRevision': {
      if (
        previous.some(
          (p) =>
            p.kind === 'addMeasureRevision' &&
            p.revisionId === patch.revisionId,
        )
      )
        return refusal(
          'CUSTOMIZE_REPORT_CONFLICT',
          'This measure revision ID has already been used.',
        );
      const problem = applyMeasureRevision(
        authored as unknown as ReportCatalogSource & { surfaces: Json[] },
        patch,
        identityOnly,
      );
      return problem ? refusal('CUSTOMIZE_REPORT_CONFLICT', problem) : null;
    }
    case 'addPresentationRevision': {
      // UI-CUSTOM-1: one current revision per surface, edited and retired by
      // its predecessor; normalization compiles it (an active one only).
      const surface = list(authored, 'surfaces').find(
        (s) => s.surfaceId === patch.surface,
      );
      const fail = (message: string) =>
        refusal('CUSTOMIZE_PRESENTATION_CONFLICT', message);
      if (!surface || surface.archetype !== 'list' || !surface.list)
        return fail('Choose a list to present.');
      const { kind, ...revision } = patch;
      const prior = surface.presentation as
        { revisionId: string; status: string } | undefined;
      const stalePresentation =
        (prior?.revisionId ?? null) !== patch.predecessor;
      // A retired presentation is followed by a new one (a list has only one
      // presentation); only retiring what is not active is refused.
      if (
        stalePresentation ||
        (prior?.status !== 'active' && patch.status === 'retired') ||
        previous.some(
          (p) => p.kind === kind && p.revisionId === patch.revisionId,
        )
      )
        return fail(
          'The presentation revision is stale or its ID is already in use.',
        );
      surface.presentation = revision;
      // A superseded revision is replayed by identity only; its successor,
      // checked in full, replaces it.
      if (identityOnly) return null;
      try {
        // The authoring gates run here, on the authoring base only.
        const model = normalizeApplicationPackage(authored) as unknown as {
          surfaces: Json[];
        };
        compilePresentation(
          model as unknown as Parameters<typeof compilePresentation>[0],
          model.surfaces.find((s) => s.surfaceId === patch.surface)!,
          'authoring',
        );
      } catch (error) {
        if (error instanceof PresentationProblem) return fail(error.message);
        return fail(
          error instanceof CanonicalModelError
            ? error.diagnostics.map((d) => d.rule).join('. ')
            : String(error),
        );
      }
      return null;
    }
    case 'addPopupActionRevision': {
      if (patch.target.kind === 'workflowStart')
        return unsupported(
          'manually startable workflow',
          'This release does not provide a manually startable workflow operation.',
        );
      const surface = list(authored, 'surfaces').find(
        (s) => s.surfaceId === patch.surface,
      );
      const fail = (message: string) =>
        refusal('CUSTOMIZE_POPUP_CONFLICT', message);
      if (!surface) return fail('The record page is unavailable.');
      const { kind, ...revision } = patch;
      const revisions = (surface.popupActions ?? []) as PopupRevision[];
      const prior = revisions.find((r) => r.actionId === patch.actionId);
      if (
        (prior?.revisionId ?? null) !== patch.predecessor ||
        prior?.status === 'retired' ||
        (!prior && patch.status === 'retired') ||
        previous.some(
          (p) =>
            p.kind === kind &&
            (p.revisionId === patch.revisionId ||
              (p.actionId === patch.actionId && p.surface !== patch.surface)),
        )
      )
        return fail(
          'The button revision is stale or its ID is already in use.',
        );
      if (
        patch.status === 'retired' &&
        prior &&
        canonicalize({
          ...prior,
          predecessor: patch.predecessor,
          revisionId: patch.revisionId,
          status: 'retired',
        }) !== canonicalize(revision)
      )
        return fail('Retire the current version of the button.');
      surface.popupActions = [
        ...revisions.filter((r) => r.actionId !== patch.actionId),
        revision,
      ];
      try {
        normalizeApplicationPackage(authored);
      } catch (error) {
        return fail(
          error instanceof CanonicalModelError
            ? error.diagnostics.map((d) => d.rule).join('. ')
            : String(error),
        );
      }
      return null;
    }
    case 'addBoardViewRevision': {
      const problem = previous.some(
        (p) =>
          p.kind === 'addBoardViewRevision' &&
          p.revisionId === patch.revisionId,
      )
        ? {
            message: 'This Board revision ID has already been used.',
            conflicts: [],
          }
        : applyBoardRevision(
            authored as unknown as BoardSource & { surfaces: Json[] },
            patch,
            board.check,
          );
      if (problem) board.problem = problem;
      return problem
        ? refusal('CUSTOMIZE_BOARD_CONFLICT', problem.message)
        : null;
    }
    case 'addLayoutRevision': {
      if (
        previous.some(
          (p) =>
            p.kind === 'addLayoutRevision' && p.revisionId === patch.revisionId,
        )
      )
        return refusal(
          'CUSTOMIZE_LAYOUT_CONFLICT',
          'This revision ID has already been used.',
        );
      const createdIds = new Set(
        patch.edits.filter((e) => e.kind === 'createSection').map((e) => e.id),
      );
      if (
        previous.some(
          (p) =>
            p.kind === 'addLayoutRevision' &&
            p.edits.some(
              (e) => e.kind === 'createSection' && createdIds.has(e.id),
            ),
        )
      )
        return refusal(
          'CUSTOMIZE_LAYOUT_CONFLICT',
          'A section already owns that ID.',
        );
      const problem = applyLayoutRevision(
        authored as unknown as LayoutDefinition,
        patch,
        layoutReplay,
      );
      return problem ? refusal('CUSTOMIZE_LAYOUT_CONFLICT', problem) : null;
    }
    case 'arrangeLayout':
      return arrangeLayout(authored, patch);
    case 'saveListView':
      return saveListView(authored, patch);
    case 'addMetricCard':
      return addMetricCard(authored, patch);
    case 'addDocumentTemplateRevision':
    case 'retireDocumentTemplate':
      return applyDocumentTemplate(authored, patch);
    case 'saveWorkflow': {
      const workflows =
        authored.workflows === undefined ? [] : list(authored, 'workflows');
      authored.workflows = [
        ...workflows.filter(
          ({ workflowId }) => workflowId !== patch.workflow.workflowId,
        ),
        patch.workflow,
      ];
      return null;
    }
    case 'addDocumentField':
    case 'addUploadCategory':
      return addDocumentDeclaration(authored, patch);
    case 'addDerivedValue':
      return addDerivedValue(authored, patch);
    case 'addCalculatedDisplayField': {
      if (
        !isTenantId(patch.field.fieldId) ||
        !patch.field.fieldId.startsWith(`${namespaceOf(authored)}:field.`)
      ) {
        return refusal(
          'CUSTOMIZE_TARGET_NOT_FOUND',
          'Use a tenant field ID in the application namespace.',
        );
      }
      const fields =
        authored.calculatedDisplayFields === undefined
          ? []
          : list(authored, 'calculatedDisplayFields');
      if (fields.some((field) => field.fieldId === patch.field.fieldId)) {
        return refusal(
          'CUSTOMIZE_DUPLICATE_LABEL',
          'A calculated display field already uses that ID.',
        );
      }
      authored.calculatedDisplayFields = [...fields, patch.field];
      placeAddedLayoutField(
        authored as unknown as LayoutDefinition,
        patch.field.fieldId,
      );
      return null;
    }
    case 'addValidation': {
      if (
        !isTenantId(patch.rule.ruleId) ||
        !patch.rule.ruleId.startsWith(`${namespaceOf(authored)}:rule.`)
      ) {
        return refusal(
          'CUSTOMIZE_TARGET_NOT_FOUND',
          'Use a tenant rule ID in the application namespace.',
        );
      }
      const rules =
        authored.formulaRules === undefined
          ? []
          : list(authored, 'formulaRules');
      if (rules.some((rule) => rule.ruleId === patch.rule.ruleId)) {
        return refusal(
          'CUSTOMIZE_DUPLICATE_LABEL',
          'A validation rule already uses that ID.',
        );
      }
      authored.formulaRules = [...rules, patch.rule];
      return null;
    }
    case 'narrowPermission':
    case 'unNarrowPermission': {
      if (
        !isNarrowableOperationId(patch.target.id) ||
        !list(authored, 'operations').some(
          (operation) =>
            operation.operationId === patch.target.id &&
            operation.lifecycle !== 'retired',
        )
      )
        return refusal(
          'CUSTOMIZE_TARGET_NOT_FOUND',
          'Choose an active action to restrict.',
        );
      const restrictions =
        authored.operationRoleNarrowings === undefined
          ? []
          : list(authored, 'operationRoleNarrowings');
      const matches = (existing: Json) =>
        existing.operationId === patch.target.id &&
        existing.roleKey === patch.roleKey;
      const exists = restrictions.some(matches);
      if (patch.kind === 'unNarrowPermission') {
        if (!exists)
          return refusal(
            'CUSTOMIZE_TARGET_NOT_FOUND',
            'Choose an existing action restriction to remove.',
          );
        const remaining = restrictions.filter((entry) => !matches(entry));
        if (remaining.length) authored.operationRoleNarrowings = remaining;
        else delete authored.operationRoleNarrowings;
        return null;
      }
      if (exists)
        return refusal(
          'CUSTOMIZE_DUPLICATE_LABEL',
          'This action is already restricted for that role.',
        );
      authored.operationRoleNarrowings = [
        ...restrictions,
        { operationId: patch.target.id, roleKey: patch.roleKey },
      ];
      return null;
    }
  }
}

function addLink(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addLink' }>,
): Outcome | null {
  const entities = list(authored, 'entities');
  const source = entities.find((entity) => entity.entityId === patch.entity);
  const target = entities.find((entity) => entity.entityId === patch.target);
  if (!source || !target)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Both record types must exist before adding a link.',
    );
  const namespace = namespaceOf(authored);
  const local = localOf(patch.entity);
  if (isTenantId(patch.entity) && isLineEntity(authored, patch.entity))
    return addLineLink(authored, patch);
  const surfaces = list(authored, 'surfaces');
  const surface = (role: string) =>
    surfaces.find(
      (candidate) =>
        candidate.surfaceId === `${namespace}:surface.${local}_${role}`,
    );
  const form = surface('form');
  const detail = surface('detail');
  const listing = surface('list')?.list as Json | undefined;
  if (!isTenantId(patch.entity) || !form || !detail || !listing)
    return unsupported(
      'links on this source record type',
      'Choose a tenant record type with its own list and record page.',
    );
  if (patch.required && patch.entity === patch.target)
    return unsupported(
      'required links to the same record type',
      'Make a link to the same record type optional so the first record can be created.',
    );
  const targetLabel = linkTarget(authored, patch.target);
  if (!targetLabel)
    return unsupported(
      'link target without a readable list and record page',
      `Choose a record type with a list and record page, such as ${String(source.label)}.`,
    );
  const relations = list(authored, 'relations');
  const existing = relations.filter(
    (relation) => (relation.sourceEntity as Json).targetId === patch.entity,
  );
  const relationId = `${namespace}:relation.${local}_${slug(patch.label)}`;
  if (relations.some((relation) => relation.relationId === relationId))
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      'This record type already has a link with that name.',
    );
  const columns = listing.columns as Json[];
  if (existing.length >= 4 || columns.length >= 16)
    return unsupported(
      'additional links on this record type',
      'A record page can show four links and a list can show sixteen columns.',
    );
  push(authored, 'relations', {
    archiveBehavior: 'restrict',
    cardinality: 'manyToOne',
    joinEligibility: 'query',
    kind: 'relationDefinition',
    orderKey: nextOrder(existing),
    ownership: 'reference',
    relationId,
    required: patch.required ?? false,
    schemaVersion: version,
    sourceEntity: {
      kind: 'entityReference',
      schemaVersion: version,
      targetId: patch.entity,
    },
    targetEntity: {
      kind: 'entityReference',
      schemaVersion: version,
      targetId: patch.target,
    },
  });
  const composition = recordComposition(authored, detail, patch.entity);
  const fields = composition.fields as Json[];
  const column = {
    columnId: `${namespace}:column.${local}_link_${slug(patch.label)}`,
    field: relationId,
    label: patch.label,
    orderKey: nextOrder(fields),
  };
  const reference = (queryId: string) => ({
    query: {
      kind: 'queryReference',
      schemaVersion: version,
      targetId: queryId,
    },
    labelField: {
      kind: 'fieldReference',
      schemaVersion: version,
      targetId: targetLabel.fieldId,
    },
  });
  fields.push({ ...column, reference: reference(targetLabel.getQueryId) });
  const actions = composition.actions as Json[];
  actions.push({
    actionId: `${namespace}:action.${local}_open_${slug(patch.label)}`,
    label: `Open ${patch.label}`,
    description: `Open the linked ${patch.label}.`,
    orderKey: nextOrder(actions),
    conditions: [],
    inputs: [],
    steps: [],
    navigate: {
      surface: {
        kind: 'surfaceReference',
        schemaVersion: version,
        targetId: targetLabel.surfaceId,
      },
      query: reference(targetLabel.pageQueryId).query,
      record: { source: 'record', field: relationId },
    },
  });
  columns.push({
    ...column,
    orderKey: nextOrder(columns),
    reference: reference(targetLabel.queryId),
    relation: true,
    priority: columns.length,
    role: 'value',
    sortable: true,
  });
  if (form.documentEditor)
    appendEditorLink(
      form.documentEditor as Json,
      relationId,
      patch.label,
      targetLabel,
    );
  return null;
}

/**
 * LINE-ROWS-1 (G3): a to-one link from a line row to any record type with a
 * list and record page -- an invoice line's item, a rental line's unit, a
 * receipt line's lot. The relation is the same reference relation a header
 * link declares, so the compiler classifies its company semantics and the
 * provider's foreign key keeps a company-owned line on targets of its own
 * company. The line has no list or record page of its own: the link is
 * chosen in the header's editor when the line is added (create-only, like a
 * header link) and shown in the header page's line table through the
 * target's List.
 */
function addLineLink(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addLink' }>,
): Outcome | null {
  const namespace = namespaceOf(authored);
  const lineLocal = localOf(patch.entity);
  const relations = list(authored, 'relations');
  const parentRelation = relations.find(
    (relation) =>
      relation.ownership === 'parentScopedChild' &&
      (relation.sourceEntity as Json).targetId === patch.entity,
  )!;
  const parentRelationId = String(parentRelation.relationId);
  const headerLocal = localOf(
    String((parentRelation.targetEntity as Json).targetId),
  );
  const surfaces = list(authored, 'surfaces');
  const form = surfaces.find(
    (surface) =>
      surface.surfaceId === `${namespace}:surface.${headerLocal}_form`,
  );
  const detail = surfaces.find(
    (surface) =>
      surface.surfaceId === `${namespace}:surface.${headerLocal}_detail`,
  );
  const editor = form?.documentEditor as Json | undefined;
  const dataset = (
    (detail?.composition as Json | undefined)?.children as Json[] | undefined
  )?.find(
    (child) =>
      (child.parent as Json | undefined)?.relationId === parentRelationId,
  );
  if (!editor || !dataset)
    return unsupported(
      'links on this source record type',
      'Choose a tenant record type with its own list and record page.',
    );
  if (patch.required && patch.entity === patch.target)
    return unsupported(
      'required links to the same record type',
      'Make a link to the same record type optional so the first record can be created.',
    );
  const targetLabel = linkTarget(authored, patch.target);
  if (!targetLabel)
    return unsupported(
      'link target without a readable list and record page',
      'Choose a record type with a list and record page.',
    );
  const relationId = `${namespace}:relation.${lineLocal}_${slug(patch.label)}`;
  if (relations.some((relation) => relation.relationId === relationId))
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      'These lines already have a link with that name.',
    );
  const existing = relations.filter(
    (relation) =>
      relation.ownership === 'reference' &&
      (relation.sourceEntity as Json).targetId === patch.entity,
  );
  if (existing.length >= MAXIMUM_LINE_RELATIONS)
    return unsupported(
      'additional links on these lines',
      `A line can carry ${String(MAXIMUM_LINE_RELATIONS)} links.`,
    );
  push(authored, 'relations', {
    archiveBehavior: 'restrict',
    cardinality: 'manyToOne',
    joinEligibility: 'query',
    kind: 'relationDefinition',
    orderKey: nextOrder([parentRelation, ...existing]),
    ownership: 'reference',
    relationId,
    required: patch.required ?? false,
    schemaVersion: version,
    sourceEntity: {
      kind: 'entityReference',
      schemaVersion: version,
      targetId: patch.entity,
    },
    targetEntity: {
      kind: 'entityReference',
      schemaVersion: version,
      targetId: patch.target,
    },
  });
  editor.lineRelations = [
    ...((editor.lineRelations as Json[] | undefined) ?? []),
    {
      fieldId: relationId,
      label: patch.label,
      reference: {
        queryId: targetLabel.queryId,
        getQueryId: targetLabel.getQueryId,
        labelFieldIds: [targetLabel.fieldId],
      },
    },
  ];
  const columns = dataset.columns as Json[];
  columns.push({
    columnId: `${namespace}:column.${lineLocal}_link_${slug(patch.label)}`,
    field: relationId,
    label: patch.label,
    orderKey: nextOrder(columns),
    reference: {
      query: {
        kind: 'queryReference',
        schemaVersion: version,
        targetId: targetLabel.queryId,
      },
      labelField: {
        kind: 'fieldReference',
        schemaVersion: version,
        targetId: targetLabel.fieldId,
      },
    },
  });
  return null;
}

/**
 * LINE-ROWS-1 (G6c): a published lifecycle grows add-only. Existing states,
 * actions, their ids, labels, order and the initial state are never touched;
 * new states append after the last (orderKey = the highest + 10, read from
 * the machine, so a replay cannot renumber), and the stored state field only
 * widens, which storage admits as an additive enum change.
 */
function extendLifecycle(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'extendLifecycle' }>,
): Outcome | null {
  const entity = list(authored, 'entities').find(
    (candidate) => candidate.entityId === patch.entity,
  );
  const machine = list(authored, 'stateMachines').find(
    (candidate) => (candidate.entity as Json).targetId === patch.entity,
  );
  if (!entity || !isTenantId(patch.entity))
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `There is no tenant record type ${patch.entity}.`,
    );
  if (!machine)
    return unsupported(
      'extending a lifecycle that does not exist',
      'Declare a lifecycle on this record type first.',
    );
  const namespace = namespaceOf(authored);
  const local = localOf(patch.entity);
  const id = (kind: string, suffix = '') =>
    `${namespace}:${kind}.${local}${suffix}`;
  const reference = (kind: string, targetId: string) => ({
    kind,
    schemaVersion: version,
    targetId,
  });
  const states = machine.states as Json[];
  const transitions = machine.transitions as Json[];
  const stateIdOf = new Map<string, string>(
    states.map((state) => [slug(String(state.label)), String(state.stateId)]),
  );
  const newSlugs = patch.states.map((state) => slug(state.label));
  const newTransitionSlugs = patch.transitions.map((transition) =>
    slug(transition.label),
  );
  if (
    firstDuplicate([...stateIdOf.keys(), ...newSlugs]) ||
    firstDuplicate([
      ...transitions.map((transition) => slug(String(transition.label))),
      ...newTransitionSlugs,
    ])
  )
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      'Use names for the new states and actions that this lifecycle does not have yet.',
    );
  if (states.length + patch.states.length > MAXIMUM_LIFECYCLE_STATES)
    return unsupported(
      'lifecycles over twelve states',
      `A lifecycle has at most ${String(MAXIMUM_LIFECYCLE_STATES)} states.`,
    );
  if (
    transitions.length + patch.transitions.length >
    MAXIMUM_LIFECYCLE_TRANSITIONS
  )
    return unsupported(
      'lifecycles over twenty-four actions',
      `A lifecycle has at most ${String(MAXIMUM_LIFECYCLE_TRANSITIONS)} actions.`,
    );
  for (const name of newSlugs) stateIdOf.set(name, id('state', `_${name}`));
  if (
    patch.transitions.some(
      (transition) =>
        !stateIdOf.has(slug(transition.from)) ||
        !stateIdOf.has(slug(transition.to)) ||
        slug(transition.from) === slug(transition.to),
    )
  )
    return unsupported(
      'invalid lifecycle state',
      'Both ends of every new action must be a state of this lifecycle, and an action moves to a different state.',
    );
  const collision = lifecycleIdCollision(authored, [
    ...newSlugs.map((name) => stateIdOf.get(name)!),
    ...newTransitionSlugs.flatMap((name) => [
      id('transition', `_${name}`),
      id('permission', `_action_${name}`),
      id('operation', `_action_${name}`),
    ]),
  ]);
  if (collision)
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `The name of a state or action is already used here (${collision}); choose another.`,
    );
  const lineHeader = lineTableHeader(authored, patch.entity);
  const surfaces = list(authored, 'surfaces');
  const detail = surfaces.find(
    (surface) => surface.surfaceId === id('surface', '_detail'),
  );
  const composition = detail?.composition as Json | undefined;
  const progression = (composition?.presentation as Json | undefined)
    ?.progression as Json | undefined;
  const stateFieldId = `${namespace}:derived_state_field.${String(machine.machineId).split(':')[1]}`;
  let stateOrder = Math.max(
    0,
    ...states.map((state) => Number(state.orderKey)),
  );
  for (const [index, state] of patch.states.entries())
    states.push({
      kind: 'stateDefinition',
      label: state.label,
      orderKey: (stateOrder += 10),
      schemaVersion: version,
      stateId: stateIdOf.get(newSlugs[index]!)!,
      terminal: true,
    });
  let transitionOrder = Math.max(
    0,
    ...transitions.map((transition) => Number(transition.orderKey)),
  );
  for (const [index, transition] of patch.transitions.entries()) {
    const name = newTransitionSlugs[index]!;
    const permissionId = id('permission', `_action_${name}`);
    transitions.push({
      fromState: reference(
        'stateReference',
        stateIdOf.get(slug(transition.from))!,
      ),
      kind: 'transitionDefinition',
      label: transition.label,
      orderKey: (transitionOrder += 10),
      permission: reference('permissionReference', permissionId),
      schemaVersion: version,
      toState: reference('stateReference', stateIdOf.get(slug(transition.to))!),
      transitionId: id('transition', `_${name}`),
    });
    push(authored, 'permissions', {
      action: 'transition',
      kind: 'permissionDefinition',
      label: transition.label,
      permissionId,
      resource: reference('entityReference', patch.entity),
      schemaVersion: version,
    });
    push(authored, 'operations', {
      confirmation: 'humanRequired',
      effect: {
        kind: 'transitionStateEffect',
        schemaVersion: version,
        transition: reference(
          'transitionReference',
          id('transition', `_${name}`),
        ),
      },
      kind: 'operationDefinition',
      label: transition.label,
      module: entity.module,
      operationId: id('operation', `_action_${name}`),
      permission: reference('permissionReference', permissionId),
      precondition: statePrecondition(
        stateFieldId,
        stateIdOf.get(slug(transition.from))!,
      ),
      readBack: reference('queryReference', id('query', '_get')),
      schemaVersion: version,
      tier: 'o0',
    });
  }
  // A state with an outgoing action is not terminal; a new action from an
  // existing terminal state makes it non-terminal (nothing reads the flag
  // but the schema and normalization).
  for (const state of states)
    state.terminal = !transitions.some(
      (transition) => (transition.fromState as Json).targetId === state.stateId,
    );
  if (lineHeader) {
    lineLifecycleSurface(
      authored,
      lineHeader.dataset!,
      patch.entity,
      stateFieldId,
      patch.transitions.map((transition, index) => ({
        label: transition.label,
        slug: newTransitionSlugs[index]!,
        from: stateIdOf.get(slug(transition.from))!,
      })),
    );
    return null;
  }
  const listing = surfaces.find(
    (surface) => surface.surfaceId === id('surface', '_list'),
  )?.list as Json | undefined;
  const status = (listing?.columns as Json[] | undefined)?.find(
    (column) => column.field === stateFieldId,
  );
  if (status)
    status.statusRoles = [
      ...((status.statusRoles as Json[] | undefined) ?? []),
      ...patch.states.flatMap((state, index) =>
        state.role
          ? [{ value: stateIdOf.get(newSlugs[index]!)!, role: state.role }]
          : [],
      ),
    ];
  if (progression) {
    // Each new state is a step: a record in it is never shown on no step.
    (progression.steps as Json[]).push(
      ...patch.states.map((state, index) => ({
        label: state.label,
        current: [
          {
            value: { source: 'record', field: stateFieldId },
            operator: 'equals',
            compare: stateIdOf.get(newSlugs[index]!)!,
          },
        ],
        complete: [],
      })),
    );
  }
  return null;
}

/** The first id among `ids` the definition already declares anywhere. */
function lifecycleIdCollision(
  authored: Json,
  ids: readonly string[],
): string | null {
  const taken = new Set<string>();
  for (const machine of list(authored, 'stateMachines')) {
    taken.add(String(machine.machineId));
    for (const state of machine.states as Json[])
      taken.add(String(state.stateId));
    for (const transition of machine.transitions as Json[])
      taken.add(String(transition.transitionId));
  }
  for (const permission of list(authored, 'permissions'))
    taken.add(String(permission.permissionId));
  for (const operation of list(authored, 'operations'))
    taken.add(String(operation.operationId));
  return (
    firstDuplicate([...ids]) ?? ids.find((value) => taken.has(value)) ?? null
  );
}

/**
 * LINE-ROWS-1 (G6): a line row's status as a column of its header page's
 * line table, and each move as an action on the selected line, offered only
 * from its from-state. The move's operation is the generic transition.
 */
function lineLifecycleSurface(
  authored: Json,
  dataset: Json,
  lineEntityId: string,
  stateFieldId: string,
  moves: readonly { label: string; slug: string; from: string }[],
): void {
  const namespace = namespaceOf(authored);
  const local = localOf(lineEntityId);
  const columns = dataset.columns as Json[];
  if (!columns.some((column) => column.field === stateFieldId))
    columns.push({
      columnId: `${namespace}:column.${local}-status`,
      field: stateFieldId,
      label: 'Status',
      orderKey: nextOrder(columns),
    });
  dataset.presentation = {
    ...((dataset.presentation as Json | undefined) ?? {}),
    selection: 'explicit',
  };
  const headerDetail = list(authored, 'surfaces').find((surface) =>
    (
      (surface.composition as Json | undefined)?.children as Json[] | undefined
    )?.includes(dataset),
  )!;
  const actions = (headerDetail.composition as Json).actions as Json[];
  for (const move of moves)
    actions.push({
      actionId: `${namespace}:action.${local}_${move.slug}`,
      conditions: [
        {
          value: { source: 'selected', field: stateFieldId },
          operator: 'equals',
          compare: move.from,
        },
      ],
      datasetId: dataset.datasetId,
      description: `${move.label} the selected line.`,
      inputs: [],
      label: move.label,
      orderKey: nextOrder(actions),
      presentation: { placement: 'selection' },
      steps: [
        {
          stepId: `${namespace}:step.${local}_${move.slug}`,
          operation: {
            kind: 'operationReference',
            schemaVersion: version,
            targetId: `${namespace}:operation.${local}_action_${move.slug}`,
          },
          bindings: [
            {
              path: ['recordId'],
              value: { source: 'selected', field: 'recordId' },
            },
            {
              path: ['expectedRevision'],
              value: { source: 'selected', field: 'revision' },
            },
          ],
        },
      ],
    });
}

/** A record type whose rows belong to a parent record: a line table. */
export function isLineEntity(
  authored: Readonly<Json>,
  entityId: string,
): boolean {
  return list(authored, 'relations').some(
    (relation) =>
      relation.ownership === 'parentScopedChild' &&
      (relation.sourceEntity as Json).targetId === entityId,
  );
}

export function linkTarget(authored: Readonly<Json>, entityId: string) {
  const namespace = entityId.split(':')[0];
  const local = localOf(entityId);
  const queries = list(authored, 'queries');
  const query = queries.find(
    (candidate) => candidate.queryId === `${namespace}:query.${local}_list`,
  );
  const get = queries.find(
    (candidate) => candidate.queryId === `${namespace}:query.${local}_get`,
  );
  if (!query || !get) return null;
  const recordQueries = new Set(
    queries
      .filter(
        (candidate) =>
          candidate.queryType === 'get' &&
          (candidate.sourceEntity as Json).targetId === entityId,
      )
      .map((candidate) => candidate.queryId),
  );
  const detail = list(authored, 'surfaces').find(
    (surface) =>
      surface.surfaceRole === 'record' &&
      recordQueries.has((surface.dataSource as Json).targetId),
  );
  if (!detail) return null;
  const fields = new Map(
    list(authored, 'fields').map((field) => [field.fieldId, field]),
  );
  const selected = (query.selections as Json[]).map((selection) =>
    String((selection.field as Json).targetId),
  );
  const exactFields = new Set(
    (get.selections as Json[]).map((selection) =>
      String((selection.field as Json).targetId),
    ),
  );
  const usable = selected.filter(
    (fieldId) =>
      exactFields.has(fieldId) &&
      (fields.get(fieldId)?.fieldType as Json | undefined)?.kind ===
        'textFieldType',
  );
  const fieldId = usable.find((id) => id.endsWith('_name')) ?? usable[0];
  return fieldId
    ? {
        fieldId,
        queryId: String(query.queryId),
        getQueryId: String(get.queryId),
        pageQueryId: String((detail.dataSource as Json).targetId),
        surfaceId: String(detail.surfaceId),
        companyOwned: get.legalEntityScope !== undefined,
      }
    : null;
}

function appendEditorLink(
  editor: Json,
  fieldId: string,
  label: string,
  target: NonNullable<ReturnType<typeof linkTarget>>,
): void {
  const links = (editor.headerRelations ??= []) as Json[];
  links.push({
    fieldId,
    label,
    reference: {
      queryId: target.queryId,
      getQueryId: target.getQueryId,
      labelFieldIds: [target.fieldId],
    },
  });
}

function declareLifecycle(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareLifecycle' }>,
): Outcome | null {
  const entity = list(authored, 'entities').find(
    (candidate) => candidate.entityId === patch.entity,
  );
  if (!entity)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `There is no record type ${patch.entity}.`,
    );
  if (!isTenantId(patch.entity))
    return unsupported(
      'first-party lifecycle changes',
      'Choose a tenant record type for this lifecycle.',
    );
  // LINE-ROWS-1 (G6): a line row has no list or record page of its own, so
  // its status and moves live in its header page's line table.
  const lineHeader = lineTableHeader(authored, patch.entity);
  if (lineHeader && (!lineHeader.dataset || !lineHeader.editor))
    return unsupported(
      'lifecycles on line tables',
      'This line table has no line table on its header page to move lines from.',
    );
  if (
    list(authored, 'stateMachines').some(
      (machine) => (machine.entity as Json).targetId === patch.entity,
    )
  ) {
    return unsupported(
      'editing a declared lifecycle',
      'This record type already has a lifecycle.',
    );
  }
  const stateSlugs = patch.states.map((state) => slug(state.label));
  const transitionSlugs = patch.transitions.map((transition) =>
    slug(transition.label),
  );
  if (firstDuplicate(stateSlugs) || firstDuplicate(transitionSlugs))
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      'Use distinct names for the states and for the actions.',
    );
  const initial = slug(patch.initial);
  const stateNames = new Set(stateSlugs);
  if (
    !stateNames.has(initial) ||
    patch.transitions.some(
      (transition) =>
        !stateNames.has(slug(transition.from)) ||
        !stateNames.has(slug(transition.to)) ||
        slug(transition.from) === slug(transition.to),
    )
  ) {
    return unsupported(
      'invalid lifecycle state',
      'The initial state and both ends of every action must be declared, and actions must move to a different state.',
    );
  }
  const namespace = namespaceOf(authored);
  const local = localOf(patch.entity);
  const id = (kind: string, suffix = '') =>
    `${namespace}:${kind}.${local}${suffix}`;
  const reference = (kind: string, targetId: string) => ({
    kind,
    schemaVersion: version,
    targetId,
  });
  const stateRef = (name: string) =>
    reference('stateReference', id('state', `_${name}`));
  const machineId = id('machine');
  const stateFieldId = `${namespace}:derived_state_field.${machineId.split(':')[1]}`;
  const entityRef = reference('entityReference', patch.entity);
  // Ids are slugs of labels, and a line's ids extend its header's: "Lines
  // out" on a header and "Out" on its lines would share one id. Any id this
  // lifecycle would mint that already exists is refused, never re-pointed.
  const collision = lifecycleIdCollision(authored, [
    machineId,
    ...stateSlugs.map((name) => stateRef(name).targetId),
    ...transitionSlugs.flatMap((name) => [
      id('transition', `_${name}`),
      id('permission', `_action_${name}`),
      id('operation', `_action_${name}`),
    ]),
  ]);
  if (collision)
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `The name of a state or action is already used here (${collision}); choose another.`,
    );
  push(authored, 'stateMachines', {
    entity: entityRef,
    initialState: stateRef(initial),
    kind: 'stateMachineDefinition',
    machineId,
    schemaVersion: version,
    states: patch.states.map((state, index) => ({
      kind: 'stateDefinition',
      label: state.label,
      orderKey: (index + 1) * 10,
      schemaVersion: version,
      stateId: stateRef(stateSlugs[index]!).targetId,
      terminal: !patch.transitions.some(
        (transition) => slug(transition.from) === stateSlugs[index],
      ),
    })),
    transitions: patch.transitions.map((transition, index) => ({
      fromState: stateRef(slug(transition.from)),
      kind: 'transitionDefinition',
      label: transition.label,
      orderKey: (index + 1) * 10,
      permission: reference(
        'permissionReference',
        id('permission', `_action_${transitionSlugs[index]}`),
      ),
      schemaVersion: version,
      toState: stateRef(slug(transition.to)),
      transitionId: id('transition', `_${transitionSlugs[index]}`),
    })),
  });
  for (const [index, transition] of patch.transitions.entries()) {
    const localAction = transitionSlugs[index]!;
    const permissionId = id('permission', `_action_${localAction}`);
    push(authored, 'permissions', {
      action: 'transition',
      kind: 'permissionDefinition',
      label: transition.label,
      permissionId,
      resource: entityRef,
      schemaVersion: version,
    });
    push(authored, 'operations', {
      confirmation: 'humanRequired',
      effect: {
        kind: 'transitionStateEffect',
        schemaVersion: version,
        transition: reference(
          'transitionReference',
          id('transition', `_${localAction}`),
        ),
      },
      kind: 'operationDefinition',
      label: transition.label,
      module: entity.module,
      operationId: id('operation', `_action_${localAction}`),
      permission: reference('permissionReference', permissionId),
      precondition: statePrecondition(
        stateFieldId,
        stateRef(slug(transition.from)).targetId,
      ),
      readBack: reference('queryReference', id('query', '_get')),
      schemaVersion: version,
      tier: 'o0',
    });
  }
  for (const query of list(authored, 'queries')) {
    if ((query.sourceEntity as Json).targetId !== patch.entity) continue;
    const selections = query.selections as Json[];
    selections.push({
      field: reference('fieldReference', stateFieldId),
      kind: 'querySelection',
      orderKey: nextOrder(selections),
      schemaVersion: version,
      selectionId: id('selection', `_${String(query.queryType)}_state`),
    });
  }
  if (lineHeader) {
    lineLifecycleSurface(
      authored,
      lineHeader.dataset!,
      patch.entity,
      stateFieldId,
      patch.transitions.map((transition, index) => ({
        label: transition.label,
        slug: transitionSlugs[index]!,
        from: stateRef(slug(transition.from)).targetId,
      })),
    );
    return null;
  }
  const surfaces = list(authored, 'surfaces');
  const detail = surfaces.find(
    (surface) => surface.surfaceId === id('surface', '_detail'),
  )!;
  const form = surfaces.find(
    (surface) => surface.surfaceId === id('surface', '_form'),
  )!;
  if (form.documentEditor) {
    const machine = list(authored, 'stateMachines').find(
      (candidate) => candidate.machineId === machineId,
    )!;
    Object.assign(
      form.documentEditor,
      editorLifecycle(authored, patch.entity, machine),
    );
  }
  const listing = surfaces.find(
    (surface) => surface.surfaceId === id('surface', '_list'),
  )!.list as Json;
  const columns = listing.columns as Json[];
  const statusColumn = {
    columnId: id('column', '-status'),
    field: stateFieldId,
    label: 'Status',
    orderKey: nextOrder(columns),
  };
  if (columns.length === 16)
    return unsupported(
      'a status column on a full list',
      'Hide one list column before adding a lifecycle. A list can show up to 16 columns.',
    );
  columns.push({
    ...statusColumn,
    priority: columns.length,
    role: 'status',
    sortable: true,
    statusRoles: patch.states.flatMap((state) =>
      state.role
        ? [
            {
              value: stateRef(slug(state.label)).targetId,
              role: state.role,
            },
          ]
        : [],
    ),
  });
  const composition = recordComposition(authored, detail, patch.entity);
  const fields = composition.fields as Json[];
  const stateCondition = (state: string) => ({
    value: { source: 'record', field: stateFieldId },
    operator: 'equals',
    compare: state,
  });
  fields.push({ ...statusColumn, orderKey: nextOrder(fields) });
  composition.presentation = {
    ...(composition.presentation as Json),
    header: {
      title: fields[0]!.columnId,
      facts: [],
      subtitle: [],
      status: statusColumn.columnId,
    },
    recordActions: 'progressive',
    technicalDetails: 'progressive',
    progression: {
      title: `${String(entity.label)} status`,
      steps: patch.states.map((state, index) => ({
        label: state.label,
        current: [stateCondition(stateRef(stateSlugs[index]!).targetId)],
        complete: [],
      })),
      next: [],
    },
  };
  return null;
}

function addMetricCard(
  authored: Json,
  patch: Extract<CustomizationPatch, { kind: 'addMetricCard' }>,
): Outcome | null {
  const namespace = namespaceOf(authored);
  const today = list(authored, 'surfaces').find(
    (surface) => surface.surfaceId === `${namespace}:surface.inventory_today`,
  );
  const launcher = today?.launcher as Json | undefined;
  const target = list(authored, 'surfaces').find(
    (surface) =>
      surface.surfaceId === patch.surface && surface.surfaceRole === 'list',
  );
  const targetList = target?.list as Json | undefined;
  const query = list(authored, 'queries').find(
    (candidate) =>
      candidate.queryId === (target?.dataSource as Json | undefined)?.targetId,
  );
  if (!launcher || !targetList || query?.tier !== 'q0' || query.readModel)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Choose a list that reads records directly.',
    );
  if (
    patch.view &&
    !(targetList.views as Json[]).some((view) => view.viewId === patch.view)
  )
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Choose a saved view of this list.',
    );
  if (
    patch.sumField &&
    (targetList.progress ||
      targetList.figures ||
      !(query.listSumFields as string[] | undefined)?.includes(patch.sumField))
  )
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Choose a sum declared for this list.',
    );
  const metrics = (launcher.metrics ??= []) as Json[];
  const metricId = `${namespace}:metric.custom_${slug(patch.label)}`;
  if (metrics.some((metric) => metric.metricId === metricId))
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      'Today already has a metric card with that name.',
    );
  if (metrics.length >= 8)
    return unsupported(
      'addMetricCard.limit',
      'Today already has eight metric cards.',
    );
  metrics.push({
    metricId,
    label: patch.label,
    surface: patch.surface,
    ...(patch.view ? { view: patch.view } : {}),
    ...(patch.sumField ? { sumField: patch.sumField } : {}),
  });
  return null;
}

function addRecordType(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addRecordType' }>,
): Outcome | null {
  const { companyOwnership, fields, label } = patch;
  const namespace = namespaceOf(authored);
  const local = `${TENANT_LOCAL_PREFIX}${slug(label)}`;
  const id = (kind: string, suffix = '') =>
    `${namespace}:${kind}.${local}${suffix}`;
  const entityId = recordTypeEntityId(namespace, label);
  // The one menu group every record type a tenant adds is listed under
  // (LOOK-1 round 2): declared by the expansion, never guessed from ids. Its
  // local id has a hyphen, which no record type's slug can produce.
  const groupId = `${namespace}:module.${TENANT_LOCAL_PREFIX}record-types`;
  if (
    list(authored, 'entities').some((entity) => entity.entityId === entityId) ||
    list(authored, 'modules').some(
      (module) =>
        module.moduleId !== groupId &&
        String(module.label).toLowerCase() === label.trim().toLowerCase(),
    )
  ) {
    return refusal(
      'CUSTOMIZE_RECORD_TYPE_EXISTS',
      `A record type called "${label.trim()}" already exists.`,
    );
  }
  const duplicate = firstDuplicate(fields.map((field) => slug(field.label)));
  if (duplicate) {
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `Two fields of "${label.trim()}" would share the name "${duplicate}".`,
    );
  }
  const moduleId = id('module');
  const packageId = String((authored.package as Json).packageId);
  const orderKey =
    Math.max(
      0,
      ...list(authored, 'modules').map((module) => Number(module.orderKey)),
    ) + 10;
  const fieldDefinitions = fields.map((field, index) =>
    fieldDefinition(namespace, entityId, `${local}_${slug(field.label)}`, {
      ...field,
      // The first field names the record: always present, searchable.
      ...(index === 0 ? { required: true } : {}),
      orderKey: (index + 1) * 10,
      // A currency code is searchable too: a 3-character value is a
      // substring of the record name's search text, so it cannot be held
      // out of search, and finding records by their currency is wanted.
      searchable: index === 0 || field.type === 'currency',
    }),
  );
  const fieldIds = fieldDefinitions.map((field) => String(field.fieldId));
  const reference = (kind: string, targetId: string) => ({
    kind,
    schemaVersion: version,
    targetId,
  });

  if (!list(authored, 'modules').some((module) => module.moduleId === groupId))
    push(authored, 'modules', {
      composition: {
        kind: 'compositionSeam',
        schemaVersion: version,
        status: 'unsupported',
      },
      kind: 'moduleDefinition',
      label: 'Custom',
      moduleId: groupId,
      orderKey,
      ownerPackageId: packageId,
      schemaVersion: version,
    });
  push(authored, 'modules', {
    composition: {
      kind: 'compositionSeam',
      schemaVersion: version,
      status: 'unsupported',
    },
    kind: 'moduleDefinition',
    label: label.trim(),
    moduleId,
    orderKey: orderKey + 5,
    ownerPackageId: packageId,
    schemaVersion: version,
  });
  push(authored, 'entities', {
    ...(companyOwnership === undefined ? {} : { companyOwnership }),
    ...(patch.companyAccessIndex && {
      companyAccessIndex: patch.companyAccessIndex,
    }),
    entityId,
    kind: 'entityDefinition',
    label: label.trim(),
    module: reference('moduleReference', moduleId),
    orderKey: 10,
    schemaVersion: version,
    storage: reference('storageMappingReference', id('storage')),
  });
  push(authored, 'fields', ...fieldDefinitions);
  const declared = declareLogicalFields(
    authored,
    entityId,
    fields.map((field, index) => ({ field, fieldId: fieldIds[index]! })),
  );
  if (declared) return declared;
  push(authored, 'storageMappings', {
    entity: reference('entityReference', entityId),
    kind: 'storageMappingDefinition',
    schemaVersion: version,
    storageClass: 'dedicatedTable',
    storageMappingId: id('storage'),
  });
  addRecordOperations(
    authored,
    entityId,
    moduleId,
    label,
    fieldIds,
    companyOwnership === 'entityOwned',
  );
  const contentCapability = `${namespace}:capability.standard_surface_content`;
  const surfaces = (
    [
      ['list', 'list', ['title', 'dataGrid', 'bulkActions'], 'list'],
      [
        'detail',
        'record',
        ['breadcrumb', 'titleStatus', 'commandBar', 'keyFacts', 'sections'],
        'record',
      ],
      [
        'form',
        'record',
        ['breadcrumb', 'titleStatus', 'commandBar', 'keyFacts', 'sections'],
        'form',
      ],
    ] as const
  ).map(([suffix, archetype, slots, surfaceRole]) => ({
    archetype,
    dataSource: reference(
      'queryReference',
      id('query', surfaceRole === 'list' ? '_list' : '_get'),
    ),
    kind: 'surfaceDefinition',
    label: suffix === 'list' ? label.trim() : `${label.trim()} ${suffix}`,
    module: reference('moduleReference', moduleId),
    schemaVersion: version,
    slots: slots.map((slot, index) => ({
      content: reference('opaqueSurfaceContentReference', contentCapability),
      kind: 'surfaceSlot',
      orderKey: (index + 1) * 10,
      schemaVersion: version,
      slot,
      slotId: id(
        'slot',
        `_${suffix}_${slot.replace(/[A-Z]/gu, (character) => `_${character.toLowerCase()}`)}`,
      ),
    })),
    statusRoles: [],
    surfaceId: id('surface', `_${suffix}`),
    surfaceRole,
    workspace: {
      membership: surfaceRole === 'list' ? 'operational' : 'contextual',
      ...(companyOwnership === 'entityOwned'
        ? {
            entry: {
              companyQueryId: `${namespace}:query.legal_entity_list`,
              companyNameFieldId: `${namespace}:field.legal_entity_name`,
              companyStateFieldId: `${namespace}:field.legal_entity_status`,
              activeStateId: `${namespace}:option.legal_entity_status_active`,
              policy: 'authorizedSingleOrPreference',
              authorizationQueryId: id('query', '_list'),
            },
          }
        : {}),
      // Listed in the Custom group, not a group of its own (LOOK-1 round 2).
      ...(surfaceRole === 'list' ? { navigationModuleId: groupId } : {}),
    },
    ...(surfaceRole === 'list'
      ? {
          list: {
            columns: fieldIds.slice(0, 16).map((fieldId, index) => ({
              columnId: id(
                'list_column',
                `_list_${fieldId
                  .split('.')
                  .at(-1)!
                  .slice(local.length + 1)}`,
              ),
              field: fieldId,
              label: fields[index]!.label.trim(),
              orderKey: (index + 1) * 10,
              priority: index,
              role: index === 0 ? 'title' : 'value',
              sortable: true,
              ...(fields[index]!.type === 'date' ? { format: 'date' } : {}),
            })),
            defaultSort: [],
            filters: [],
            kind: 'surfaceList',
            pageSize: 50,
            schemaVersion: version,
            views: [],
          },
        }
      : {}),
  }));
  push(authored, 'surfaces', ...surfaces);
  push(authored, 'assertions', {
    assertionId: id('assertion', '_walking_slice'),
    evidenceKinds: [
      'structure',
      'provider',
      'userInterface',
      'agent',
      'migration',
      'recovery',
    ],
    expectedDiagnosticCode: null,
    expectedOutcome: 'succeeds',
    invocation: {
      kind: 'queryInvocation',
      query: reference('queryReference', id('query', '_get')),
      schemaVersion: version,
    },
    kind: 'assertionDefinition',
    schemaVersion: version,
  });
  return null;
}

function addRecordOperations(
  authored: Json,
  entityId: string,
  moduleId: string,
  label: string,
  fieldIds: readonly string[],
  companyOwned: boolean,
  nameFieldId = fieldIds[0]!,
): void {
  const namespace = namespaceOf(authored);
  const id = (kind: string, suffix = '') =>
    `${namespace}:${kind}.${localOf(entityId)}${suffix}`;
  const reference = (kind: string, targetId: string) => ({
    kind,
    schemaVersion: version,
    targetId,
  });
  push(
    authored,
    'permissions',
    ...['create', 'read', 'update', 'archive', 'restore'].map((action) => ({
      action,
      kind: 'permissionDefinition',
      label: `${label.trim()} ${action}`,
      permissionId: id('permission', `_${action}`),
      resource: reference('entityReference', entityId),
      schemaVersion: version,
    })),
  );
  push(
    authored,
    'queries',
    ...['get', 'list', 'search', 'resolve'].map((queryType) => {
      const parameterId = id('parameter', `_${queryType}_legal_entity_scope`);
      return {
        kind: 'queryDefinition',
        ...(companyOwned
          ? {
              legalEntityScope: {
                cardinality: 'exactlyOne',
                kind: 'queryLegalEntityScope',
                operand: {
                  kind: 'queryParameterReference',
                  parameterId,
                  schemaVersion: version,
                },
                schemaVersion: version,
              },
              parameters: [
                {
                  kind: 'queryParameterDefinition',
                  orderKey: 10,
                  parameterId,
                  schemaVersion: version,
                },
              ],
            }
          : {}),
        maximumResultCount: queryType === 'get' ? 1 : 100,
        module: reference('moduleReference', moduleId),
        permission: reference('permissionReference', id('permission', '_read')),
        queryId: id('query', `_${queryType}`),
        queryType,
        ...(queryType === 'resolve'
          ? {
              resolveMatchKeys: [
                {
                  authority: 'advisory',
                  field: reference('fieldReference', nameFieldId),
                  kind: 'resolveMatchKey',
                  matchKeyId: id('resolve-key', '_name'),
                  orderKey: 10,
                  schemaVersion: version,
                },
              ],
            }
          : {}),
        schemaVersion: version,
        selections: fieldIds.map((fieldId, index) => ({
          field: reference('fieldReference', fieldId),
          kind: 'querySelection',
          orderKey: (index + 1) * 10,
          schemaVersion: version,
          selectionId: id('selection', `_${queryType}_${String(index + 1)}`),
        })),
        sourceEntity: reference('entityReference', entityId),
        tier: 'q0',
      };
    }),
  );
  push(
    authored,
    'operations',
    ...(
      [
        ['create', 'createRecordEffect'],
        ['update', 'updateRecordEffect'],
        ['archive', 'archiveRecordEffect'],
        ['restore', 'restoreRecordEffect'],
      ] as const
    ).map(([action, kind]) => ({
      confirmation: action === 'archive' ? 'humanRequired' : 'none',
      effect: {
        entity: reference('entityReference', entityId),
        kind,
        schemaVersion: version,
      },
      kind: 'operationDefinition',
      module: reference('moduleReference', moduleId),
      operationId: id('operation', `_${action}`),
      permission: reference(
        'permissionReference',
        id('permission', `_${action}`),
      ),
      readBack: reference('queryReference', id('query', '_get')),
      schemaVersion: version,
      tier: 'o0',
    })),
  );
}

function addLineTable(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addLineTable' }>,
): Outcome | null {
  const parent = list(authored, 'entities').find(
    (entity) => entity.entityId === patch.entity,
  );
  const machine = list(authored, 'stateMachines').find(
    (candidate) => (candidate.entity as Json).targetId === patch.entity,
  );
  if (!parent || !isTenantId(patch.entity))
    return unsupported(
      'line tables on first-party record types',
      'Choose a tenant record type for this line table.',
    );

  const namespace = namespaceOf(authored);
  const parentLocal = localOf(patch.entity);
  const local = `${parentLocal}_lines`;
  const id = (kind: string, suffix = '') =>
    `${namespace}:${kind}.${local}${suffix}`;
  const reference = (kind: string, targetId: string) => ({
    kind,
    schemaVersion: version,
    targetId,
  });
  const entityId = id('entity');
  const surfaces = list(authored, 'surfaces');
  const parentForm = surfaces.find(
    (surface) =>
      surface.surfaceId === `${namespace}:surface.${parentLocal}_form`,
  )!;
  const parentDetail = surfaces.find(
    (surface) =>
      surface.surfaceId === `${namespace}:surface.${parentLocal}_detail`,
  )!;
  if (
    parentForm.documentEditor ||
    list(authored, 'entities').some((entity) => entity.entityId === entityId)
  )
    return unsupported(
      'multiple line tables',
      'This record type already has a line table, or its generated line type name is in use.',
    );

  const nameIndex = patch.fields.findIndex((field) => field.type === 'text');
  if (nameIndex < 0)
    return unsupported(
      'line tables without a text field',
      'Add a text field such as Characteristic to identify the line.',
    );
  const duplicate = firstDuplicate([
    'line_number',
    ...patch.fields.map((field) => slug(field.label)),
  ]);
  if (duplicate)
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `Two line fields would share the name "${duplicate}".`,
    );

  const moduleId = String((parent.module as Json).targetId);
  const lineNumberId = id('field', '_line_number');
  const fields = [
    { label: 'Line number', type: 'number', required: true } as const,
    ...patch.fields,
  ];
  const lineFields = fields.map((field, index) =>
    fieldDefinition(namespace, entityId, `${local}_${slug(field.label)}`, {
      ...field,
      orderKey: (index + 1) * 10,
      // A line currency code is searchable, as on a record (addRecordType):
      // a 3-character value cannot be held out of search.
      searchable: index === nameIndex + 1 || field.type === 'currency',
    }),
  );
  push(authored, 'entities', {
    ...(parent.companyOwnership === undefined
      ? {}
      : { companyOwnership: parent.companyOwnership }),
    entityId,
    kind: 'entityDefinition',
    label: patch.label,
    module: parent.module,
    orderKey: nextOrder(
      list(authored, 'entities').filter(
        (entity) => (entity.module as Json).targetId === moduleId,
      ),
    ),
    schemaVersion: version,
    storage: reference('storageMappingReference', id('storage')),
  });
  push(authored, 'fields', ...lineFields);
  push(authored, 'storageMappings', {
    entity: reference('entityReference', entityId),
    kind: 'storageMappingDefinition',
    schemaVersion: version,
    storageClass: 'dedicatedTable',
    storageMappingId: id('storage'),
  });
  const parentRelationId = id('relation', '_parent');
  push(authored, 'relations', {
    archiveBehavior: 'restrict',
    cardinality: 'manyToOne',
    joinEligibility: 'query',
    kind: 'relationDefinition',
    orderKey: 10,
    ownership: 'parentScopedChild',
    relationId: parentRelationId,
    required: true,
    schemaVersion: version,
    sourceEntity: reference('entityReference', entityId),
    targetEntity: reference('entityReference', patch.entity),
  });
  // CUSTOMIZE-6 slice 2: line fields hold the same logical kinds as their
  // header, and line money may read the header's currency.
  const declared = declareLogicalFields(
    authored,
    entityId,
    patch.fields.map((field, index) => ({
      fieldId: String(lineFields[index + 1]!.fieldId),
      field,
    })),
  );
  if (declared) return declared;
  addRecordOperations(
    authored,
    entityId,
    moduleId,
    patch.label,
    lineFields.map((field) => String(field.fieldId)),
    parent.companyOwnership === 'entityOwned',
    String(lineFields[nameIndex + 1]!.fieldId),
  );
  // The gateway uses the parent's update precondition for child mutations.
  const lifecycle = machine
    ? editorLifecycle(authored, patch.entity, machine)
    : {};
  const lineFormId = id('surface', '_form');
  for (const [role, suffix, source] of [
    ['form', '_form', parentForm],
    ['record', '_detail', parentDetail],
    [
      'list',
      '_list',
      surfaces.find(
        (surface) =>
          surface.surfaceId === `${namespace}:surface.${parentLocal}_list`,
      )!,
    ],
  ] as const) {
    push(authored, 'surfaces', {
      archetype: role === 'list' ? 'list' : 'record',
      dataSource: reference(
        'queryReference',
        id('query', role === 'list' ? '_list' : '_get'),
      ),
      kind: 'surfaceDefinition',
      label: `${patch.label} ${suffix.slice(1)}`,
      module: parent.module,
      schemaVersion: version,
      slots: (source.slots as Json[])
        .filter((slot) => slot.slot !== 'childTables')
        .map((slot) => ({
          ...slot,
          slotId: id(
            'slot',
            `${suffix}_${String(slot.slot).replace(/[A-Z]/gu, (character) => `_${character.toLowerCase()}`)}`,
          ),
        })),
      statusRoles: [],
      surfaceId: id('surface', suffix),
      surfaceRole: role,
      workspace: {
        ...(parentForm.workspace as Json),
        ownerSurfaceId: `${namespace}:surface.${parentLocal}_list`,
      },
    });
  }
  push(authored, 'assertions', {
    assertionId: id('assertion', '_read_line'),
    evidenceKinds: [
      'structure',
      'provider',
      'userInterface',
      'agent',
      'migration',
      'recovery',
    ],
    expectedDiagnosticCode: null,
    expectedOutcome: 'succeeds',
    invocation: {
      kind: 'queryInvocation',
      query: reference('queryReference', id('query', '_get')),
      schemaVersion: version,
    },
    kind: 'assertionDefinition',
    schemaVersion: version,
  });
  const headerFields = list(authored, 'fields').filter(
    (field) => (field.entity as Json).targetId === patch.entity,
  );
  parentForm.documentEditor = {
    ...lifecycle,
    ...(parent.companyOwnership === 'entityOwned'
      ? {}
      : { scope: 'tenantShared' }),
    headerFields: headerFields.map((field) =>
      editorField(field, longTextFields(authored)),
    ),
    headerFormSurfaceId: parentForm.surfaceId,
    kind: 'draftDocumentEditor',
    lineFields: lineFields
      .slice(1)
      .map((field) => editorField(field, longTextFields(authored))),
    lineFormSurfaceId: lineFormId,
    lineNumberFieldId: lineNumberId,
    lineQueryId: id('query', '_list'),
    linesLabel: patch.label,
    parentRelationId,
    recordSurfaceId: parentDetail.surfaceId,
    saveMode: 'sequential',
  };
  const composition = recordComposition(authored, parentDetail, patch.entity);
  for (const column of composition.fields as Json[]) {
    const relation = list(authored, 'relations').find(
      (candidate) => candidate.relationId === column.field,
    );
    if (!relation || relation.ownership !== 'reference') continue;
    const target = linkTarget(
      authored,
      String((relation.targetEntity as Json).targetId),
    );
    if (!target) throw new Error('A declared link has no picker target');
    appendEditorLink(
      parentForm.documentEditor as Json,
      String(relation.relationId),
      String(column.label),
      target,
    );
  }
  (composition.children as Json[]).push({
    columns: lineFields.map((field) => ({
      columnId: id('column', `_${slug(String(field.label))}`),
      field: field.fieldId,
      label: field.label,
      orderKey: field.orderKey,
    })),
    datasetId: id('dataset'),
    label: patch.label,
    orderKey: 10,
    parent: {
      relationId: parentRelationId,
      value: { source: 'record', field: 'recordId' },
      ownership: 'parentScopedChild',
    },
    presentation: { selection: 'none', compact: 'scrollTable' },
    query: reference('queryReference', id('query', '_list')),
    sort: [{ fieldId: lineNumberId, direction: 'ascending' }],
  });
  return null;
}

function editorLifecycle(
  authored: Json,
  entityId: string,
  machine: Json,
): Json {
  const namespace = namespaceOf(authored);
  const editableState = String((machine.initialState as Json).targetId);
  const stateFieldId = `${namespace}:derived_state_field.${String(machine.machineId).split(':')[1]}`;
  const updateId = `${namespace}:operation.${localOf(entityId)}_update`;
  const update = list(authored, 'operations').find(
    (operation) => operation.operationId === updateId,
  )!;
  update.precondition = statePrecondition(stateFieldId, editableState);
  return { stateFieldId, editableStateIds: [editableState] };
}

function recordComposition(
  authored: Json,
  surface: Json,
  entityId: string,
): Json {
  if (surface.composition) return surface.composition as Json;
  const namespace = namespaceOf(authored);
  const fields = list(authored, 'fields')
    .filter((field) => (field.entity as Json).targetId === entityId)
    .map((field) => ({
      columnId: `${namespace}:column.${localOf(String(field.fieldId))}`,
      field: field.fieldId,
      label: field.label,
      orderKey: field.orderKey,
      showWhenEmpty: true,
    }));
  ensureChildTables(authored, surface, localOf(entityId));
  const composition = {
    kind: 'surfaceComposition',
    schemaVersion: version,
    fields,
    children: [],
    actions: [],
    presentation: {
      header: { title: fields[0]!.columnId, facts: [], subtitle: [] },
      recordActions: 'progressive',
      technicalDetails: 'progressive',
    },
  };
  surface.composition = composition;
  return composition;
}

function ensureChildTables(authored: Json, surface: Json, local: string): void {
  const slots = surface.slots as Json[];
  if (slots.some((slot) => slot.slot === 'childTables')) return;
  const namespace = namespaceOf(authored);
  slots.push({
    content: {
      kind: 'opaqueSurfaceContentReference',
      schemaVersion: version,
      targetId: `${namespace}:capability.standard_surface_content`,
    },
    kind: 'surfaceSlot',
    orderKey: nextOrder(slots),
    schemaVersion: version,
    slot: 'childTables',
    slotId: `${namespace}:slot.${local}_detail_child_tables`,
  });
}

function editorField(field: Json, longText?: ReadonlySet<string>): Json {
  const type = field.fieldType as Json;
  return {
    fieldId: field.fieldId,
    label: field.label,
    ...(longText?.has(String(field.fieldId))
      ? { presentation: { kind: 'multiline' } }
      : {}),
    ...(type.kind === 'enumFieldType'
      ? {
          presentation: {
            kind: 'choice',
            options: (type.options as Json[]).map((option) => ({
              label: option.label,
              value: option.optionId,
            })),
          },
        }
      : {}),
  };
}

function statePrecondition(fieldId: string, stateId: string): Json {
  return {
    field: {
      kind: 'fieldReference',
      schemaVersion: version,
      targetId: fieldId,
    },
    kind: 'fieldComparisonPredicate',
    operator: 'equals',
    schemaVersion: version,
    value: { kind: 'textValue', schemaVersion: version, value: stateId },
  };
}

function applyDocumentTemplate(
  authored: Json,
  patch: Extract<
    SingleCustomizationPatch,
    { kind: 'addDocumentTemplateRevision' | 'retireDocumentTemplate' }
  >,
): Outcome | null {
  const pointers = authored.documentTemplatePointers
    ? list(authored, 'documentTemplatePointers')
    : [];
  const revisions = authored.documentTemplateRevisions
    ? list(authored, 'documentTemplateRevisions')
    : [];
  const pointer = pointers.find(
    ({ templateId }) => templateId === patch.templateId,
  );
  if (
    pointer?.activeRevisionId === null ||
    (pointer?.activeRevisionId ?? null) !== patch.previousRevisionId
  ) {
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Choose the current active template revision.',
    );
  }

  if (patch.kind === 'retireDocumentTemplate') {
    pointer!.activeRevisionId = null;
    return null;
  }

  const { templateId, revisionId } = patch;
  if (
    ![templateId, revisionId].every(
      (id) => isTenantId(id) && id.split(':')[0] === namespaceOf(authored),
    ) ||
    revisions.some((revision) => revision.revisionId === revisionId)
  ) {
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Use unique stable tenant IDs for the template and revision.',
    );
  }
  authored.documentTemplateRevisions = [
    ...revisions,
    {
      schemaVersion: version,
      templateId,
      revisionId,
      entityId: patch.entityId,
      label: patch.label,
      documentKind: patch.documentKind,
      headerQueryId: patch.headerQueryId,
      identityFieldId: patch.identityFieldId,
      currencyFieldId: patch.currencyFieldId,
      format: patch.format,
      layout: patch.layout,
      pageNumbers: patch.pageNumbers,
    },
  ];
  authored.documentTemplatePointers = [
    ...pointers.filter((pointer) => pointer.templateId !== templateId),
    {
      schemaVersion: version,
      templateId,
      activeRevisionId: revisionId,
    },
  ];
  return null;
}

function addDocumentDeclaration(
  authored: Json,
  patch: Extract<
    SingleCustomizationPatch,
    { kind: 'addDocumentField' | 'addUploadCategory' }
  >,
): Outcome | null {
  const { kind, ...declaration } = patch;
  const collection =
    kind === 'addDocumentField' ? 'documentFields' : 'documentCategories';
  const idKey = kind === 'addDocumentField' ? 'fieldId' : 'categoryId';
  if (
    !list(authored, 'entities').some(
      (entity) => entity.entityId === declaration.entityId,
    )
  )
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Choose an existing record type.',
    );
  const id = kind === 'addDocumentField' ? patch.fieldId : patch.categoryId;
  if (!isTenantId(id) || id.split(':')[0] !== namespaceOf(authored))
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Use a stable tenant ID for this declaration.',
    );
  const declarations = authored[collection] ? list(authored, collection) : [];
  if (declarations.some((item) => item[idKey] === id))
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      'This document declaration already exists.',
    );
  authored[collection] = [
    ...declarations,
    { ...declaration, schemaVersion: version },
  ];
  return null;
}

/**
 * ADR-0087: one logical `dateTime` field on a tenant record type. The field's
 * declared type is the existing millisecond UTC instant, and the v6
 * `dateTimeFields` declaration projects it with its private capture. Every ID
 * derives from the author's stable field ID, never from the label.
 */
function addDateTimeField(
  authored: Json,
  patch: Extract<CustomizationPatch, { kind: 'addDateTimeField' }>,
  previous: readonly SingleCustomizationPatch[],
): Outcome | null {
  const entityId = patch.target.recordTypeId;
  const namespace = namespaceOf(authored);
  if (!isTenantId(entityId))
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Date-time fields are available on your own record types; standard records, document headers and lines are not supported yet.',
    );
  if (
    ['fields', 'documentFields', 'calculatedDisplayFields'].some((table) =>
      ((authored[table] as Json[] | undefined) ?? []).some(
        (f) => f.fieldId === patch.fieldId,
      ),
    )
  )
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      'Choose a unique tenant date-time field ID.',
    );
  return addField(
    authored,
    {
      kind: 'addField',
      entity: entityId,
      field: { label: patch.label, type: 'text', required: patch.required },
    },
    previous,
    {
      fieldId: patch.fieldId,
      declaration: {
        schemaVersion: version,
        fieldId: patch.fieldId,
        entityId,
        logicalType: 'dateTime',
        zoneSource: { ...patch.zoneSource },
      },
      prefix: `${namespace}:field.custom_`,
    },
  );
}

function addField(
  authored: Json,
  patch: Extract<CustomizationPatch, { kind: 'addField' | 'addAddressField' }>,
  previous: readonly SingleCustomizationPatch[],
  dateTime?: { fieldId: string; declaration: Json; prefix: string },
): Outcome | null {
  const { entity: entityId } = patch;
  const address = patch.kind === 'addAddressField' ? patch : null;
  const field: CustomField =
    patch.kind === 'addField'
      ? patch.field
      : { type: 'text', label: patch.label, required: patch.required };
  const legacy = 'legacy' in patch;
  const entity = list(authored, 'entities').find(
    (candidate) => candidate.entityId === entityId,
  );
  if (!entity) {
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `There is no record type ${entityId} to add a field to.`,
    );
  }
  const boundary = tierBoundary(entityId);
  if (boundary) return boundary;
  if (field.type in LOGICAL_TYPES) {
    // CUSTOMIZE-6 named gaps: a first-party record type's amounts are bound
    // by its own report source and storage, and line fields follow lines.
    if (!isTenantId(entityId))
      return unsupported(
        'decimal, money, quantity, currency and long-text fields on built-in record types',
        'Add these fields to your own record types for now.',
      );
  }
  const lineHeader = lineTableHeader(authored, entityId);
  if (lineHeader && !lineHeader.editor)
    return unsupported(
      'fields on this line table',
      'This line table has no document editor to enter the field in.',
    );
  if (
    lineHeader &&
    ((lineHeader.editor!.lineFields as Json[]).length >= 15 ||
      (lineHeader.dataset?.columns as Json[] | undefined)?.length === 30)
  )
    return unsupported(
      'additional fields on these lines',
      'A line table holds fifteen entered fields.',
    );
  const entityLocal = localOf(entityId);
  const fieldLocal = dateTime
    ? localOf(dateTime.fieldId)
    : isTenantId(entityId)
      ? `${entityLocal}_${slug(field.label)}`
      : `${TENANT_LOCAL_PREFIX}${entityLocal}_${slug(field.label)}`;
  const namespace = namespaceOf(authored);
  const fieldId =
    dateTime?.fieldId ?? address?.fieldId ?? `${namespace}:field.${fieldLocal}`;
  if (dateTime && !fieldId.startsWith(dateTime.prefix))
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      'A tenant date-time field ID starts with field.custom_.',
    );
  if (
    address &&
    (!fieldId.startsWith(namespace + ':field.custom_') ||
      list(authored, 'fields').some((f) => f.fieldId === fieldId))
  )
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      'Choose a unique tenant Address field ID.',
    );
  if (
    address &&
    list(authored, 'relations').some(
      (r) =>
        r.ownership === 'parentScopedChild' &&
        (r.sourceEntity as Json).targetId === entityId,
    )
  )
    return refusal(
      'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET',
      'Lines cannot have Address fields.',
    );
  const siblings = list(authored, 'fields').filter(
    (candidate) => (candidate.entity as Json).targetId === entityId,
  );
  // Re-drafting the same formerly query-only field publishes its screens
  // on a new revision, retaining its canonical id, column and saved values.
  const prior = previous.findLast(
    (p) =>
      !dateTime &&
      p.kind === 'addField' &&
      p.entity === entityId &&
      p.field.label === field.label,
  );
  const bindExisting =
    !legacy &&
    prior?.kind === 'addField' &&
    'legacy' in prior &&
    prior.field.type === field.type &&
    JSON.stringify(prior.field.options) === JSON.stringify(field.options) &&
    prior.field.scale === field.scale &&
    JSON.stringify(prior.field.currency) === JSON.stringify(field.currency) &&
    prior.field.unit === field.unit &&
    (!isTenantId(entityId) ||
      Boolean(prior.field.required) === Boolean(field.required));
  if (
    !bindExisting &&
    siblings.some(
      (candidate) =>
        candidate.fieldId === fieldId ||
        String(candidate.label).toLowerCase() ===
          field.label.trim().toLowerCase(),
    )
  ) {
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `${String(entity.label)} already has a field called "${field.label.trim()}".`,
    );
  }
  if (!bindExisting)
    push(
      authored,
      'fields',
      fieldDefinition(namespace, entityId, fieldLocal, {
        ...field,
        // Other first-party callers can keep creating records without this field.
        ...(isTenantId(entityId) ? {} : { required: false }),
        orderKey:
          Math.max(
            0,
            ...siblings.map((candidate) => Number(candidate.orderKey)),
          ) + 10,
        searchable: field.type === 'currency',
      }),
    );
  if (!bindExisting && !address && !dateTime) {
    const declared = declareLogicalFields(authored, entityId, [
      { fieldId, field },
    ]);
    if (declared) return declared;
  }
  if (address) {
    const added = list(authored, 'fields').at(-1)!;
    Object.assign(added, {
      fieldId,
      collation: 'binary',
      searchable: false,
      fieldType: { kind: 'addressFieldType', schemaVersion: version },
      presence: address.required ? 'required' : 'optional',
      defaultSemantics: address.required ? 'none' : 'nullable',
    });
    authored.connectorBindings = [
      ...((authored.connectorBindings as Json[]) ?? []),
      {
        schemaVersion: version,
        entityId,
        fieldId,
        contractVersion: 'northstar.address/v1',
        mappingVersion: 'v1',
      },
    ];
  }
  if (dateTime) {
    const added = list(authored, 'fields').at(-1)!;
    const required = field.required === true;
    Object.assign(added, {
      collation: 'binary',
      searchable: false,
      reportable: false,
      fieldType: {
        kind: 'dateTimeFieldType',
        precision: 'millisecond',
        schemaVersion: version,
        timezoneSemantics: 'utcInstant',
      },
      presence: required ? 'required' : 'optional',
      defaultSemantics: required ? 'none' : 'nullable',
    });
    authored.dateTimeFields = [
      ...((authored.dateTimeFields as Json[] | undefined) ?? []),
      dateTime.declaration,
    ];
  }
  // A tenant record type's own list shows the new field as a column.
  if (!bindExisting && (address || isTenantId(entityId))) {
    for (const surface of list(authored, 'surfaces')) {
      const declared = surface.list as Json | undefined;
      if (
        surface.surfaceId !== `${namespace}:surface.${entityLocal}_list` ||
        !declared ||
        (declared.columns as Json[]).length >= 16
      ) {
        continue;
      }
      const columns = declared.columns as Json[];
      columns.push({
        columnId: `${namespace}:list_column.${entityLocal}_list_${dateTime ? fieldLocal : address ? slug(field.label) : fieldLocal.slice(entityLocal.length + 1)}`,
        field: fieldId,
        label: field.label.trim(),
        orderKey:
          Math.max(0, ...columns.map((column) => Number(column.orderKey))) + 10,
        priority: columns.length,
        role: 'value',
        sortable: !address,
        ...(field.type === 'date' ? { format: 'date' } : {}),
      });
    }
  }
  const family = list(authored, 'surfaces').filter((surface) =>
    ['form', 'detail', 'list'].some(
      (role) =>
        surface.surfaceId === `${namespace}:surface.${entityLocal}_${role}`,
    ),
  );
  const surfaceQueries = new Set<string>();
  if (!legacy) {
    for (const surface of family) {
      surfaceQueries.add(String((surface.dataSource as Json).targetId));
      const presentation = {
        fieldId,
        label: field.label.trim(),
        ...(isTenantId(entityId) ? {} : { disclosure: 'more' }),
      };
      const editor = surface.documentEditor as Json | undefined;
      if (editor)
        (editor.headerFields as Json[]).push({
          ...presentation,
          ...(field.type === 'longText'
            ? { presentation: { kind: 'multiline' } }
            : {}),
        });
      else if (surface.surfaceRole === 'form') {
        const form = (surface.form ??= {
          kind: 'surfaceForm',
          schemaVersion: version,
        }) as Json;
        ((form.fields ??= []) as Json[]).push(presentation);
      }
      const composition = surface.composition as Json | undefined;
      if (composition) {
        const fields = composition.fields as Json[];
        fields.push({
          columnId: `${namespace}:column.${fieldLocal}`,
          field: fieldId,
          label: field.label.trim(),
          orderKey: nextOrder(fields),
          showWhenEmpty: true,
        });
      }
      // A generic list (Party) already shows its selected fields. Declare
      // those columns before offering additional ones through Arrange.
      if (surface.surfaceRole === 'list' && !surface.list) {
        const query = list(authored, 'queries').find(
          (q) => q.queryId === (surface.dataSource as Json).targetId,
        )!;
        const columns = (query.selections as Json[])
          .filter((selection) => (selection.field as Json).targetId !== fieldId)
          .map((selection, index) => {
            const id = (selection.field as Json).targetId;
            const sibling = siblings.find((f) => f.fieldId === id);
            // LINE-ROWS-1: a line table's list selects its lifecycle's
            // derived state field, which is no stored field: its status.
            if (
              !sibling &&
              id ===
                `${namespace}:derived_state_field.machine.${entityLocal}` &&
              list(authored, 'stateMachines').some(
                (machine) => (machine.entity as Json).targetId === entityId,
              )
            )
              return {
                columnId: `${namespace}:column.${entityLocal}-status`,
                field: id,
                label: 'Status',
                orderKey: (index + 1) * 10,
                priority: index,
                role: 'status',
                sortable: true,
                statusRoles: [],
              };
            return {
              ...listColumn(namespace, entityLocal, sibling!, index),
              role: index === 0 ? 'title' : 'value',
            };
          });
        surface.list = {
          kind: 'surfaceList',
          schemaVersion: version,
          columns,
          defaultSort: [],
          filters: [],
          views: [],
          pageSize: 50,
        };
      }
    }
  }
  for (const query of list(authored, 'queries')) {
    const plain =
      String(query.queryId) ===
      `${namespace}:query.${entityLocal}_${String(query.queryType)}`;
    if (
      query.tier !== 'q0' ||
      (query.sourceEntity as Json | undefined)?.targetId !== entityId ||
      !['get', 'list'].includes(String(query.queryType)) ||
      (!plain && !surfaceQueries.has(String(query.queryId)))
    )
      continue;
    const selections = query.selections as Json[];
    if (
      selections.some(
        (selection) => (selection.field as Json).targetId === fieldId,
      )
    )
      continue;
    selections.push({
      field: {
        kind: 'fieldReference',
        schemaVersion: version,
        targetId: fieldId,
      },
      kind: 'querySelection',
      orderKey:
        Math.max(
          0,
          ...selections.map((selection) => Number(selection.orderKey)),
        ) + 10,
      schemaVersion: version,
      selectionId: `${namespace}:selection.${fieldLocal}_${plain ? String(query.queryType) : localOf(String(query.queryId))}`,
    });
  }
  // LINE-ROWS-1: a field added to a line table is entered in its header's
  // editor and shown in its header page's line table, as a field declared
  // with the table is.
  if (lineHeader && !bindExisting) {
    const added = list(authored, 'fields').find(
      (candidate) => candidate.fieldId === fieldId,
    )!;
    (lineHeader.editor!.lineFields as Json[]).push(
      editorField(added, longTextFields(authored)),
    );
    if (lineHeader.dataset) {
      const columns = lineHeader.dataset.columns as Json[];
      columns.push({
        columnId: `${namespace}:column.${fieldLocal}`,
        field: fieldId,
        label: field.label.trim(),
        orderKey: nextOrder(columns),
      });
    }
  }
  placeAddedLayoutField(authored as unknown as LayoutDefinition, fieldId);
  return null;
}

/** A line table's header editor and the header page's dataset of its lines. */
function lineTableHeader(
  authored: Json,
  entityId: string,
): { editor: Json | undefined; dataset: Json | undefined } | null {
  const parent = list(authored, 'relations').find(
    (relation) =>
      relation.ownership === 'parentScopedChild' &&
      (relation.sourceEntity as Json).targetId === entityId,
  );
  if (!parent || !isTenantId(entityId)) return null;
  const namespace = namespaceOf(authored);
  const headerLocal = localOf(String((parent.targetEntity as Json).targetId));
  const surfaces = list(authored, 'surfaces');
  const surface = (role: string) =>
    surfaces.find(
      (candidate) =>
        candidate.surfaceId === `${namespace}:surface.${headerLocal}_${role}`,
    );
  return {
    editor: surface('form')?.documentEditor as Json | undefined,
    dataset: (
      (surface('detail')?.composition as Json | undefined)?.children as
        Json[] | undefined
    )?.find(
      (child) =>
        (child.parent as Json | undefined)?.relationId === parent.relationId,
    ),
  };
}

/** The `unsupported` capability a credit-side tax without its tax point names. */
export const DOCUMENT_TAX_CREDIT_TAX_POINT_CAPABILITY =
  'document tax on a credit without its tax point';

/**
 * TAX-2: declare tax on a document type that carries an issuing role with
 * lines (an open item with lines and a document date). Adds a required "Tax
 * code" text field on the line type, an optional "Tax" total on the document
 * at the item's money scale and currency (the core writes it at issue, so no
 * editor offers it), optionally a "Tax point" date and the line exemption
 * pair, then appends the `documentTaxes` entry naming them. Field IDs are
 * generated from the entity and these fixed labels, as every added field's.
 */
function declareDocumentTax(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareDocumentTax' }>,
  previous: readonly SingleCustomizationPatch[],
): Outcome | null {
  const entityId = patch.entity;
  const entity = list(authored, 'entities').find(
    (candidate) => candidate.entityId === entityId,
  );
  const item = ((authored.openItems ?? []) as Json[]).find(
    (candidate) => candidate.entityId === entityId,
  );
  const lines = item?.lines as Json | undefined;
  const relation =
    lines &&
    list(authored, 'relations').find(
      (candidate) => candidate.relationId === lines.relationId,
    );
  if (!entity || !item || !lines || !relation)
    return unsupported(
      'document tax on a document type without an issuing role with lines',
      `${String(entity?.label ?? entityId)} is not an issued document with lines; tax is declared on one.`,
    );
  const label = String(entity.label);
  if (
    ((authored.documentTaxes ?? []) as Json[]).some(
      (declared) => declared.entityId === entityId,
    )
  )
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `${label} already declares tax.`,
    );
  if (item.documentDateFieldId === undefined)
    return unsupported(
      'document tax without a document date',
      `${label} declares no document date, which the tax point falls back to.`,
    );
  if (item.side === 'credit' && patch.taxPoint !== true)
    return unsupported(
      DOCUMENT_TAX_CREDIT_TAX_POINT_CAPABILITY,
      `${label} is a credit: set taxPoint so it carries the original document's date and reverses at the rate the original bore.`,
    );
  const lineEntityId = String((relation.sourceEntity as Json).targetId);
  const total = list(authored, 'fields').find(
    (field) => field.fieldId === item.totalFieldId,
  );
  const totalType = total?.fieldType as Json | undefined;
  if (!total || totalType?.kind !== 'exactDecimalFieldType')
    return unsupported(
      'document tax on a document without an exact total',
      `${label}'s total is not an exact amount, so its tax total has no scale to follow.`,
    );
  // The tax total follows the item's total: its currency when it is money,
  // else its scale.
  const amount = (
    ((entity.reportSource as Json | undefined)?.amounts ?? []) as Json[]
  ).find((candidate) => candidate.fieldId === item.totalFieldId);
  const currency = amount?.currency as Json | undefined;
  const taxTotal: CustomField =
    currency?.kind === 'fixed'
      ? {
          label: 'Tax',
          type: 'money',
          currency: {
            kind: 'fixed',
            code: currency.currencyCode as keyof typeof CURRENCY_MINOR_UNITS_V0,
          },
        }
      : currency?.kind === 'stored' && currency.via === undefined
        ? {
            label: 'Tax',
            type: 'money',
            currency: { kind: 'stored', fieldId: String(currency.fieldId) },
          }
        : { label: 'Tax', type: 'decimal', scale: Number(totalType.scale) };
  const header: CustomField[] = [
    taxTotal,
    ...(patch.taxPoint === true
      ? [{ label: 'Tax point', type: 'date' } as const]
      : []),
  ];
  const lineFields: CustomField[] = [
    { label: 'Tax code', type: 'text', required: true },
    ...(patch.lineExemptions === true
      ? [
          { label: 'Exemption reason', type: 'text' } as const,
          { label: 'Exempt components', type: 'text' } as const,
        ]
      : []),
  ];
  const added = (target: string, field: CustomField) => {
    const outcome = addField(
      authored,
      { kind: 'addField', entity: target, field },
      previous,
    );
    if (outcome) return outcome;
    return list(authored, 'fields').find(
      (candidate) =>
        (candidate.entity as Json).targetId === target &&
        candidate.label === field.label,
    )!;
  };
  const headerIds: string[] = [];
  for (const field of header) {
    const result = added(entityId, field);
    if (!('fieldId' in result)) return result as Outcome;
    headerIds.push(String(result.fieldId));
  }
  const taxTotalFieldId = headerIds[0]!;
  const taxTotalField = list(authored, 'fields').find(
    (field) => field.fieldId === taxTotalFieldId,
  )!;
  if ((taxTotalField.fieldType as Json).scale !== totalType.scale)
    return unsupported(
      'document tax on a document whose total scale differs from its currency',
      `${label}'s total is not at its currency's scale, so its tax total cannot follow it.`,
    );
  const lineDefinitions: Json[] = [];
  for (const field of lineFields) {
    const result = added(lineEntityId, field);
    if (!('fieldId' in result)) return result as Outcome;
    lineDefinitions.push(result);
  }
  for (const surface of list(authored, 'surfaces')) {
    // The core writes the tax total at issue: it is nobody's input.
    const editor = surface.documentEditor as Json | undefined;
    if (editor && editor.parentRelationId === relation.relationId) {
      for (const key of ['headerFields', 'createValues'])
        if (Array.isArray(editor[key]))
          editor[key] = (editor[key] as Json[]).filter(
            (entry) => entry.fieldId !== taxTotalFieldId,
          );
    }
    // LINE-ROWS-1: addField puts each line field in the header's editor and
    // the record page's line table itself.
  }
  const [taxCode, reason, exempt] = lineDefinitions.map((field) =>
    String(field.fieldId),
  );
  authored.documentTaxes = [
    ...((authored.documentTaxes ?? []) as Json[]),
    {
      schemaVersion: version,
      entityId,
      lineTaxCodeFieldId: taxCode!,
      ...(reason !== undefined && exempt !== undefined
        ? {
            lineExemptionReasonFieldId: reason,
            lineExemptComponentsFieldId: exempt,
          }
        : {}),
      ...(headerIds[1] !== undefined ? { taxPointFieldId: headerIds[1] } : {}),
      taxTotalFieldId,
    },
  ];
  return null;
}

function nextOrder(entries: Json[]): number {
  return Math.max(0, ...entries.map((entry) => Number(entry.orderKey))) + 10;
}

function listColumn(
  namespace: string,
  entityLocal: string,
  field: Json,
  index: number,
): Json {
  return {
    columnId: listColumnId(namespace, entityLocal, String(field.fieldId)),
    field: field.fieldId,
    label: field.label,
    orderKey: (index + 1) * 10,
    priority: index,
    role: 'value',
    sortable: true,
    ...((field.fieldType as Json).kind === 'dateFieldType'
      ? { format: 'date' }
      : {}),
  };
}

export function listColumnId(
  namespace: string,
  entityLocal: string,
  fieldId: string,
): string {
  return `${namespace}:list_column.${entityLocal}_list_${localOf(fieldId)}`;
}

function addChoice(
  authored: Json,
  enumFieldId: string,
  option: string,
): Outcome | null {
  const field = list(authored, 'fields').find(
    (candidate) => candidate.fieldId === enumFieldId,
  );
  if (!field) {
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `There is no field ${enumFieldId} to add a choice to.`,
    );
  }
  // A first-party choice list can be branched on by a platform capability --
  // a location's inventory status decides what stock may be sold -- and no
  // published dependency set clears one yet (plan §10.6). v1 widens only the
  // choice lists a tenant added.
  if (!isTenantId(enumFieldId)) {
    return refusal(
      'CUSTOMIZE_CHOICE_PLATFORM_OWNED',
      `The choices of ${String(field.label)} belong to the platform; only a choice field added by customization can gain choices.`,
    );
  }
  const boundary = tierBoundary(String((field.entity as Json).targetId));
  if (boundary) return boundary;
  const fieldType = field.fieldType as Json;
  if (fieldType.kind !== 'enumFieldType') {
    return refusal(
      'CUSTOMIZE_TARGET_NOT_CHOICE',
      `${String(field.label)} is not a choice field.`,
    );
  }
  const options = fieldType.options as Json[];
  if (
    options.some(
      (candidate) =>
        String(candidate.label).toLowerCase() === option.trim().toLowerCase(),
    )
  ) {
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `${String(field.label)} already offers "${option.trim()}".`,
    );
  }
  const fieldLocal = localOf(enumFieldId);
  options.push({
    kind: 'enumOption',
    label: option.trim(),
    optionId: `${namespaceOf(authored)}:option.${fieldLocal}_${slug(option)}`,
    orderKey:
      Math.max(0, ...options.map((candidate) => Number(candidate.orderKey))) +
      10,
    schemaVersion: version,
  });
  return null;
}

function arrangeLayout(
  authored: Json,
  patch: Extract<CustomizationPatch, { kind: 'arrangeLayout' }>,
): Outcome | null {
  const surface = list(authored, 'surfaces').find(
    (candidate) => candidate.surfaceId === patch.surface,
  );
  if (!surface) {
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `There is no screen ${patch.surface} to arrange.`,
    );
  }
  if (
    surface.layouts ||
    list(authored, 'surfaces').some(
      (s) =>
        s.layouts &&
        (surface.documentEditor as Json | undefined)?.headerFormSurfaceId ===
          s.surfaceId,
    )
  ) {
    return refusal(
      'CUSTOMIZE_LAYOUT_CONFLICT',
      'This surface now uses layout revisions.',
    );
  }
  if (patch.upFront) {
    if (
      surface.surfaceRole !== 'form' ||
      patch.order ||
      patch.hide ||
      patch.relabel
    )
      return unsupported(
        'arrangeLayout.upFront',
        'Choose added fields to show up front on one form.',
      );
    const query = list(authored, 'queries').find(
      (q) => q.queryId === (surface.dataSource as Json).targetId,
    )!;
    const entityId = String((query.sourceEntity as Json).targetId);
    const boundary = tierBoundary(entityId);
    if (boundary) return boundary;
    const fieldsOf = (s: Json) =>
      ((s.documentEditor as Json | undefined)?.headerFields ??
        (s.form as Json | undefined)?.fields ??
        []) as Json[];
    const eligible = fieldsOf(surface).filter((f) =>
      isTenantId(String(f.fieldId)),
    );
    const chosen = new Set(patch.upFront);
    if (patch.upFront.some((id) => !eligible.some((f) => f.fieldId === id)))
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        'Choose a field added to this form.',
      );
    const required = new Set(
      list(authored, 'fields')
        .filter((f) => f.presence === 'required')
        .map((f) => f.fieldId),
    );
    for (const candidate of list(authored, 'surfaces')) {
      if (
        candidate !== surface &&
        (candidate.documentEditor as Json | undefined)?.headerFormSurfaceId !==
          surface.surfaceId
      )
        continue;
      for (const field of fieldsOf(candidate)) {
        if (!eligible.some((f) => f.fieldId === field.fieldId)) continue;
        if (chosen.has(String(field.fieldId)) || required.has(field.fieldId))
          delete field.disclosure;
        else field.disclosure = 'more';
      }
    }
    return null;
  }
  if (surface.surfaceRole !== 'list') {
    return unsupported(
      'arrangeLayout.recordPage',
      'This layout change arranges list columns. For a form, choose which added fields to show up front.',
    );
  }
  const query = list(authored, 'queries').find(
    (candidate) => candidate.queryId === (surface.dataSource as Json).targetId,
  );
  const entityId = String(
    ((query?.sourceEntity as Json | undefined)?.targetId as string) ?? '',
  );
  const boundary = tierBoundary(entityId);
  if (boundary) return boundary;
  let declared = surface.list as Json | undefined;
  if (!declared) {
    const fields = new Map(
      list(authored, 'fields').map((field) => [field.fieldId, field]),
    );
    declared = {
      kind: 'surfaceList',
      schemaVersion: version,
      columns: (query!.selections as Json[]).map((selection, index) => ({
        ...listColumn(
          namespaceOf(authored),
          localOf(entityId),
          fields.get((selection.field as Json).targetId)!,
          index,
        ),
        role: index === 0 ? 'title' : 'value',
      })),
      defaultSort: [],
      filters: [],
      views: [],
      pageSize: Math.min(50, Number(query!.maximumResultCount)),
    };
    surface.list = declared;
  }
  const columns = declared.columns as Json[];
  const byField = new Map(
    columns.map((column) => [String(column.field), column]),
  );
  // Every field of the listed entity may become a column. Only fields used
  // by this arrangement are added to the query, so earlier patches reproduce
  // their original selections and release roots.
  const selected = new Set(
    (query!.selections as Json[]).map((s) => (s.field as Json).targetId),
  );
  for (const field of list(authored, 'fields')) {
    const id = String(field.fieldId);
    if ((field.entity as Json).targetId === entityId && !byField.has(id))
      byField.set(
        id,
        listColumn(
          namespaceOf(authored),
          localOf(entityId),
          field,
          columns.length,
        ),
      );
  }
  for (const fieldId of [
    ...(patch.order ?? []),
    ...(patch.hide ?? []),
    ...(patch.relabel ?? []).map((entry) => entry.field),
  ]) {
    if (!byField.has(fieldId)) {
      return refusal(
        'CUSTOMIZE_FIELD_NOT_ON_LIST',
        `${String(surface.label)} has no column for ${fieldId}.`,
      );
    }
  }
  for (const entry of patch.relabel ?? []) {
    byField.get(entry.field)!.label = entry.label.trim();
  }
  const hidden = new Set(patch.hide ?? []);
  const ordered = [
    ...(patch.order ?? []).map((fieldId) => byField.get(fieldId)!),
    ...columns.filter(
      (column) => !(patch.order ?? []).includes(String(column.field)),
    ),
  ].filter((column) => !hidden.has(String(column.field)));
  if (ordered.length === 0) {
    return refusal(
      'CUSTOMIZE_FIELD_NOT_ON_LIST',
      `${String(surface.label)} must keep at least one column.`,
    );
  }
  for (const column of ordered) {
    if (selected.has(column.field)) continue;
    // Existing columns can also be derived outputs. Those already have a
    // declared provider and never become stored-field selections.
    if (!list(authored, 'fields').some((f) => f.fieldId === column.field))
      continue;
    const selections = query!.selections as Json[];
    selections.push({
      kind: 'querySelection',
      schemaVersion: version,
      selectionId: `${namespaceOf(authored)}:selection.custom_${localOf(String(query!.queryId))}_${localOf(String(column.field))}`,
      field: {
        kind: 'fieldReference',
        schemaVersion: version,
        targetId: column.field,
      },
      orderKey: nextOrder(selections),
    });
    selected.add(column.field);
  }
  const titleKept = ordered.some((column) => column.role === 'title');
  declared.columns = ordered.map((column, index) => ({
    ...column,
    orderKey: (index + 1) * 10,
    priority: index,
    ...(titleKept || index !== 0 ? {} : { role: 'title' }),
  }));
  const keptIds = new Set(
    (declared.columns as Json[]).map((column) => String(column.columnId)),
  );
  const affected = (declared.views as Json[]).find((view) =>
    ((view.layout as { columns: string[] } | undefined)?.columns ?? []).some(
      (id) => !keptIds.has(id),
    ),
  );
  if (affected)
    return refusal(
      'CUSTOMIZE_LIST_VIEW_INVALID',
      `Keep the columns used by the "${String(affected.label)}" view.`,
    );
  declared.defaultSort = (declared.defaultSort as Json[]).filter((sort) =>
    keptIds.has(String(sort.columnId)),
  );
  return null;
}

function tierBoundary(entityId: string): Outcome | null {
  if (isTenantId(entityId)) return null;
  if (
    (CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS as readonly string[]).includes(
      localOf(entityId),
    )
  ) {
    return null;
  }
  return refusal(
    'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET',
    `${entityId} is read or written as a whole by a platform capability (plan §10.6), so it cannot be customized.`,
  );
}

function saveListView(
  authored: Json,
  patch: Extract<CustomizationPatch, { kind: 'saveListView' }>,
): Outcome | null {
  const surface = list(authored, 'surfaces').find(
    (candidate) =>
      candidate.surfaceId === patch.surface && candidate.surfaceRole === 'list',
  );
  if (!surface)
    return refusal('CUSTOMIZE_TARGET_NOT_FOUND', 'Choose an existing list.');

  const query = list(authored, 'queries').find(
    (candidate) => candidate.queryId === (surface.dataSource as Json).targetId,
  );
  const boundary = tierBoundary(
    String((query?.sourceEntity as Json | undefined)?.targetId ?? ''),
  );
  if (boundary) return boundary;
  if (!surface.list) {
    const arranged = arrangeLayout(authored, {
      kind: 'arrangeLayout',
      surface: patch.surface,
    });
    if (arranged) return arranged;
  }
  const declared = surface.list as Json;
  const views = declared.views as Json[];
  const namespace = namespaceOf(authored);
  const local = localOf(patch.surface);
  const viewId = `${namespace}:list_view.custom_${local}_${slug(patch.label)}`;
  if (
    views.some(
      (view) =>
        view.viewId === viewId ||
        String(view.label).toLowerCase() === patch.label.toLowerCase(),
    ) ||
    (views.length === 0 && patch.label.toLowerCase() === 'all')
  )
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      'This list already has a view with that name.',
    );
  if (views.filter((view) => view.layout).length >= 8)
    return refusal(
      'CUSTOMIZE_LIST_VIEW_INVALID',
      'This list already has eight saved views.',
    );

  const columns = new Map(
    (declared.columns as Json[]).map((column) => [
      String(column.columnId),
      column,
    ]),
  );
  if (
    firstDuplicate(patch.columns) ||
    patch.columns.some((id) => !columns.has(id)) ||
    !patch.columns.some((id) => columns.get(id)?.role === 'title')
  )
    return refusal(
      'CUSTOMIZE_FIELD_NOT_ON_LIST',
      'Choose distinct columns from this list and keep its record title.',
    );
  const sort = patch.sort.map(({ column, direction }) => ({
    columnId: column,
    direction,
  }));
  if (
    firstDuplicate(sort.map((entry) => entry.columnId)) ||
    sort.some(
      ({ columnId }) =>
        !patch.columns.includes(columnId) ||
        columns.get(columnId)?.sortable !== true,
    )
  )
    return refusal(
      'CUSTOMIZE_LIST_VIEW_INVALID',
      'Sort by a column shown in this view that supports sorting.',
    );
  const filters = declared.filters as {
    field: string;
    options: { value: string }[];
  }[];
  if (
    firstDuplicate(patch.filters.map((filter) => filter.field)) ||
    patch.filters.some(
      ({ field, value }) =>
        !filters.some(
          (filter) =>
            filter.field === field &&
            filter.options.some((option) => option.value === value),
        ),
    )
  )
    return refusal(
      'CUSTOMIZE_LIST_VIEW_INVALID',
      'Choose one declared filter value for each field you want to filter.',
    );

  if (views.length === 0) {
    views.push({
      viewId: `${namespace}:list_view.${local}_all`,
      label: 'All',
      orderKey: 10,
      filters: [],
    });
    (surface.slots as Json[]).push({
      kind: 'surfaceSlot',
      schemaVersion: version,
      slot: 'savedViews',
      slotId: `${namespace}:slot.${local}_saved_views`,
      orderKey: 15,
      content: {
        kind: 'opaqueSurfaceContentReference',
        schemaVersion: version,
        targetId: `${namespace}:capability.standard_surface_content`,
      },
    });
  }
  views.push({
    viewId,
    label: patch.label,
    orderKey: nextOrder(views),
    filters: patch.filters,
    layout: { columns: patch.columns, sort },
  });
  return null;
}

function fieldDefinition(
  namespace: string,
  entityId: string,
  fieldLocal: string,
  field: CustomField & { orderKey: number; searchable: boolean },
): Json {
  const required = field.required === true;
  const common = {
    classification: 'internal',
    defaultSemantics: required ? 'none' : 'nullable',
    entity: {
      kind: 'entityReference',
      schemaVersion: version,
      targetId: entityId,
    },
    fieldId: `${namespace}:field.${fieldLocal}`,
    kind: 'fieldDefinition',
    label: field.label.trim(),
    orderKey: field.orderKey,
    presence: required ? 'required' : 'optional',
    reportable: true,
    schemaVersion: version,
    searchable: field.searchable,
  };
  switch (field.type) {
    case 'text':
      return {
        ...common,
        collation: 'unicodeCaseInsensitive',
        fieldType: {
          kind: 'textFieldType',
          maximumLength: 240,
          schemaVersion: version,
        },
      };
    case 'number':
      return {
        ...common,
        collation: 'binary',
        fieldType: {
          kind: 'integerFieldType',
          representation: 'canonicalString',
          schemaVersion: version,
        },
      };
    case 'date':
      return {
        ...common,
        collation: 'binary',
        fieldType: {
          calendar: 'iso8601',
          kind: 'dateFieldType',
          schemaVersion: version,
          timezoneSemantics: 'calendarDate',
        },
      };
    case 'yesNo':
      return {
        ...common,
        collation: 'binary',
        fieldType: { kind: 'booleanFieldType', schemaVersion: version },
      };
    case 'choice':
      return {
        ...common,
        collation: 'binary',
        fieldType: {
          kind: 'enumFieldType',
          options: (field.options ?? []).map((option, index) => ({
            kind: 'enumOption',
            label: option.trim(),
            optionId: `${namespace}:option.${fieldLocal}_${slug(option)}`,
            orderKey: (index + 1) * 10,
            schemaVersion: version,
          })),
          schemaVersion: version,
        },
      };
    case 'decimal':
    case 'money':
      return {
        ...common,
        collation: 'binary',
        fieldType: {
          kind: 'exactDecimalFieldType',
          precision: LOGICAL_DECIMAL_PRECISION,
          representation: 'canonicalString',
          scale: moneyScale(field) ?? field.scale!,
          schemaVersion: version,
        },
      };
    case 'quantity':
      return {
        ...common,
        collation: 'binary',
        fieldType: {
          baseUnit: {
            kind: 'unitReference',
            schemaVersion: version,
            targetId: logicalUnitId(namespace, field.unit!),
          },
          kind: 'quantityFieldType',
          precision: LOGICAL_DECIMAL_PRECISION,
          representation: 'canonicalString',
          scale: field.scale!,
          schemaVersion: version,
        },
      };
    case 'longText':
    case 'currency':
      return {
        ...common,
        // A currency code compares exactly (as every first-party currency
        // field does): a report partitions amounts by the stored code.
        collation:
          field.type === 'currency' ? 'binary' : 'unicodeCaseInsensitive',
        fieldType: {
          kind: 'textFieldType',
          maximumLength:
            field.type === 'currency' ? 3 : LONG_TEXT_MAXIMUM_LENGTH,
          schemaVersion: version,
        },
      };
  }
}

/** A money field's scale is its currency's minor unit; every stored currency has two. */
function moneyScale(field: CustomField): number | undefined {
  if (field.type !== 'money' || !field.currency) return undefined;
  return field.currency.kind === 'fixed'
    ? CURRENCY_MINOR_UNITS_V0[field.currency.code]
    : 2;
}

const LOGICAL_TYPES = {
  decimal: 'decimal',
  money: 'money',
  quantity: 'quantity',
  longText: 'longText',
  currency: 'currencyCode',
} as const;

/**
 * CUSTOMIZE-6: declare each new field's logical kind beside its existing
 * canonical scalar. Money appends its currency to the record type's REPORTS-1
 * amount binding (never rebuilding it), and a quantity's unit is declared
 * once per namespace, so two record types weighing in kg share one unit.
 */
function declareLogicalFields(
  authored: Json,
  entityId: string,
  added: readonly { readonly fieldId: string; readonly field: CustomField }[],
): Outcome | null {
  const namespace = namespaceOf(authored);
  const entity = list(authored, 'entities').find(
    (candidate) => candidate.entityId === entityId,
  )!;
  const declarations = (authored.logicalFields ?? []) as Json[];
  for (const { fieldId, field } of added) {
    if (!(field.type in LOGICAL_TYPES)) continue;
    const logicalType = LOGICAL_TYPES[field.type as keyof typeof LOGICAL_TYPES];
    let currencyFieldId: string | undefined;
    let currencyVia: string[] | undefined;
    if (field.type === 'money' && field.currency?.kind === 'stored') {
      currencyFieldId = storedCurrencyField(
        authored,
        entityId,
        [...declarations, ...pendingCurrency(entityId, added)],
        added,
        field.currency,
      );
      // CUSTOMIZE-6 slice 2: a line's money may read its header's currency,
      // through the line's own parent link.
      const parent = list(authored, 'relations').find(
        (r) =>
          r.ownership === 'parentScopedChild' &&
          (r.sourceEntity as Json).targetId === entityId,
      );
      const onHeader = parent
        ? storedCurrencyField(
            authored,
            String((parent.targetEntity as Json).targetId),
            declarations,
            [],
            field.currency,
          )
        : undefined;
      if (currencyFieldId && onHeader)
        return refusal(
          'CUSTOMIZE_DUPLICATE_LABEL',
          `Both the line and its record have a currency field "${String(field.currency.fieldLabel)}" for "${field.label.trim()}"; name the one to read by its field ID.`,
        );
      if (!currencyFieldId && onHeader) {
        currencyFieldId = onHeader;
        currencyVia = [String(parent!.relationId)];
      }
      if (!currencyFieldId)
        return refusal(
          'CUSTOMIZE_TARGET_NOT_FOUND',
          `${String(entity.label)} has no currency field ${field.currency.fieldId ?? `"${String(field.currency.fieldLabel)}"`} for "${field.label.trim()}"; add a currency field first.`,
        );
    }
    if (field.type === 'money') {
      const source = (entity.reportSource ??= {
        version: 'report-source/v1',
      }) as Json;
      const amounts = (source.amounts ??= []) as Json[];
      amounts.push({
        fieldId,
        currency:
          field.currency!.kind === 'fixed'
            ? { kind: 'fixed', currencyCode: field.currency!.code }
            : {
                kind: 'stored',
                fieldId: currencyFieldId!,
                ...(currencyVia ? { via: currencyVia } : {}),
                codes: [...STORED_MONEY_CURRENCIES],
              },
      });
    }
    if (field.type === 'quantity') {
      const unitId = logicalUnitId(namespace, field.unit!);
      const label = declarations.find(
        (d) =>
          d.logicalType === 'quantity' &&
          logicalUnitId(namespace, String(d.unitLabel)) === unitId,
      )?.unitLabel;
      if (label !== undefined && label !== field.unit!.trim())
        return refusal(
          'CUSTOMIZE_DUPLICATE_LABEL',
          `The unit is already written "${String(label)}"; use that spelling for "${field.label.trim()}".`,
        );
      const requirements = list(authored, 'capabilityRequirements');
      if (!requirements.some((r) => r.capabilityId === unitId))
        requirements.push({
          capabilityId: unitId,
          capabilityVersion: 1,
          declaredEffects: ['read'],
          kind: 'capabilityRequirement',
          requiredProjections: ['query'],
          schemaVersion: version,
          supportStatus: 'supported',
        });
    }
    declarations.push({
      schemaVersion: version,
      fieldId,
      entityId,
      logicalType,
      ...(field.type === 'quantity' ? { unitLabel: field.unit!.trim() } : {}),
      // A currency field allows exactly the stored codes, declared on itself.
      ...(field.type === 'currency'
        ? { allowedValues: [...STORED_MONEY_CURRENCIES] }
        : {}),
    });
  }
  if (declarations.length) authored.logicalFields = declarations;
  return null;
}

/**
 * The currency field a stored money field reads: one declared currency field
 * of the same record type, named by its ID or by its label.
 */
function storedCurrencyField(
  authored: Readonly<Json>,
  entityId: string,
  declared: readonly Json[],
  added: readonly { readonly fieldId: string; readonly field: CustomField }[],
  currency: {
    readonly fieldId?: string | undefined;
    readonly fieldLabel?: string | undefined;
  },
): string | undefined {
  const currencyIds = new Set(
    declared
      .filter(
        (d) => d.entityId === entityId && d.logicalType === 'currencyCode',
      )
      .map((d) => String(d.fieldId)),
  );
  if (currency.fieldId !== undefined)
    return currencyIds.has(currency.fieldId) ? currency.fieldId : undefined;
  const wanted = String(currency.fieldLabel).trim().toLowerCase();
  const labelOf = (fieldId: string) =>
    added.find((entry) => entry.fieldId === fieldId)?.field.label ??
    list(authored, 'fields').find((f) => f.fieldId === fieldId)?.label;
  const matches = [...currencyIds].filter(
    (fieldId) => String(labelOf(fieldId)).trim().toLowerCase() === wanted,
  );
  return matches.length === 1 ? matches[0] : undefined;
}

function pendingCurrency(
  entityId: string,
  added: readonly { readonly fieldId: string; readonly field: CustomField }[],
): Json[] {
  return added
    .filter((entry) => entry.field.type === 'currency')
    .map((entry) => ({
      fieldId: entry.fieldId,
      entityId,
      logicalType: 'currencyCode',
    }));
}

/** The field IDs the record type declares as long text. */
function longTextFields(authored: Readonly<Json>): Set<string> {
  return new Set(
    ((authored.logicalFields ?? []) as Json[])
      .filter((d) => d.logicalType === 'longText')
      .map((d) => String(d.fieldId)),
  );
}

/** A label's canonical-id local: lower case words joined by underscores. */
export function slug(label: string): string {
  const words = label
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, ' ')
    .trim()
    .split(/\s+/u)
    .filter(Boolean);
  const joined = words.join('_').slice(0, 40).replace(/_+$/u, '');
  if (joined === '') return 'field';
  return /^[a-z]/u.test(joined) ? joined : `n${joined}`;
}

/**
 * X12: place one computed-value declaration (derived-value.ts). A total's or
 * derived total's ID comes from its label; a `value` operand names one of
 * this record's totals or derived totals by label. The compiler's binder
 * refuses every typing, order and cycle error by name.
 */
function addDerivedValue(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addDerivedValue' }>,
): Outcome | null {
  const namespace = namespaceOf(authored);
  const entity = list(authored, 'entities').find(
    (candidate) => candidate.entityId === patch.entity,
  );
  // A built-in record type takes a computed value on a field the tenant
  // added (extension fields on built-ins); its own fields stay as shipped.
  if (!entity)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Choose a record type to compute a value on.',
    );
  const tenantField = (fieldId: string) =>
    isTenantId(fieldId) && fieldId.startsWith(`${namespace}:field.`);
  const computed = (name: 'rollups' | 'derivedTotals') =>
    authored[name] === undefined ? [] : list(authored, name);
  const byLabel = (wanted: string): string | null => {
    const key = wanted.trim().toLowerCase();
    const hit = [...computed('rollups'), ...computed('derivedTotals')].find(
      (entry) =>
        entry.entityId === patch.entity &&
        String(entry.label).trim().toLowerCase() === key,
    );
    return hit ? String(hit.fieldId) : null;
  };
  let missing: string | null = null;
  const resolve = (term: DerivedValueTerm): Json => {
    switch (term.kind) {
      case 'value': {
        const fieldId = byLabel(term.label);
        if (!fieldId) missing ??= term.label;
        return { kind: 'field', fieldId: fieldId ?? '' };
      }
      case 'arithmetic':
        return {
          kind: 'arithmetic',
          operator: term.operator,
          left: resolve(term.left),
          right: resolve(term.right),
        };
      // X7: a duration or shift is placed as is, its operands resolved.
      case 'duration':
        return {
          ...term,
          from: resolve(term.from),
          to: resolve(term.to),
        };
      case 'shift':
        return {
          ...term,
          from: resolve(term.from),
          amount: resolve(term.amount),
        };
      default:
        return { ...term };
    }
  };
  const [, entityLocal = 'record'] = patch.entity.split(':entity.');
  const newId = (text: string) =>
    `${namespace}:field.custom_${entityLocal.replace(/^custom_/u, '')}_${slug(text).slice(0, 45)}`;
  const taken = (fieldId: string) =>
    [
      ...list(authored, 'fields'),
      ...(authored.calculatedDisplayFields === undefined
        ? []
        : list(authored, 'calculatedDisplayFields')),
      ...computed('rollups'),
      ...computed('derivedTotals'),
    ].some((entry) => entry.fieldId === fieldId);
  const value = patch.value;
  const append = (name: string, declaration: Json) => {
    authored[name] = [
      ...(authored[name] === undefined ? [] : list(authored, name)),
      declaration,
    ];
  };
  switch (value.kind) {
    case 'derived':
    case 'createOnly': {
      if (!tenantField(value.fieldId))
        return refusal(
          'CUSTOMIZE_TARGET_NOT_FOUND',
          'Choose a field you added to this record type.',
        );
      const name =
        value.kind === 'derived' ? 'derivedDecimals' : 'createOnlyFields';
      if (
        authored[name] !== undefined &&
        list(authored, name).some((entry) => entry.fieldId === value.fieldId)
      )
        return refusal(
          'CUSTOMIZE_DUPLICATE_LABEL',
          value.kind === 'derived'
            ? 'That field is already computed.'
            : 'That field is already fixed at creation.',
        );
      if (value.kind === 'createOnly') {
        append(name, {
          schemaVersion: 'v6',
          fieldId: value.fieldId,
          entityId: patch.entity,
        });
        return null;
      }
      const expression = resolve(value.expression);
      if (missing !== null)
        return refusal(
          'CUSTOMIZE_TARGET_NOT_FOUND',
          `No total or derived total of this record is named ${String(missing)}.`,
        );
      append(name, {
        schemaVersion: 'v6',
        fieldId: value.fieldId,
        entityId: patch.entity,
        expression,
        rounding: 'halfAwayFromZero',
        ...(value.absentAs ? { absentAs: value.absentAs } : {}),
      });
      return null;
    }
    case 'total':
    case 'derivedTotal': {
      const fieldId = newId(value.label);
      if (taken(fieldId) || byLabel(value.label))
        return refusal(
          'CUSTOMIZE_DUPLICATE_LABEL',
          'A field of this record already uses that name.',
        );
      if (value.kind === 'total') {
        append('rollups', {
          schemaVersion: 'v6',
          fieldId,
          entityId: patch.entity,
          label: value.label,
          relationId: value.relationId,
          operator: 'sum',
          aggregandFieldId: value.aggregandFieldId,
          maximumLines: value.maximumLines ?? DEFAULT_MAXIMUM_LINES,
          materialize: 'onRead',
        });
        return null;
      }
      const expression = resolve(value.expression);
      if (missing !== null)
        return refusal(
          'CUSTOMIZE_TARGET_NOT_FOUND',
          `No total or derived total of this record is named ${String(missing)}.`,
        );
      append('derivedTotals', {
        schemaVersion: 'v6',
        fieldId,
        entityId: patch.entity,
        label: value.label,
        expression,
        rounding: 'halfAwayFromZero',
        precision: value.precision ?? MAXIMUM_ROLLUP_PRECISION,
        scale: value.scale,
        ...(value.absentAs ? { absentAs: value.absentAs } : {}),
      });
      return null;
    }
  }
}

function firstDuplicate(values: readonly string[]): string | null {
  const seen = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) return value;
    seen.add(value);
  }
  return null;
}

function refusal(
  code: CustomizationRefusalCode,
  message: string,
): Omit<CustomizationRefusal, 'patchIndex'> {
  return Object.freeze({ code, message, status: 'refused' as const });
}

function namespaceOf(authored: Json): string {
  return String((authored.package as Json).namespace);
}

function localOf(id: string): string {
  return (id.split(':')[1] ?? '').split('.').slice(1).join('.');
}

function list(authored: Readonly<Json>, name: string): Json[] {
  const value = authored[name];
  if (!Array.isArray(value)) {
    throw new TypeError(`authored application is missing ${name}`);
  }
  return value as Json[];
}

function push(authored: Json, name: string, ...values: Json[]): void {
  list(authored, name).push(...values);
}
