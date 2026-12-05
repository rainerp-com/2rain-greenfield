import type { VersionedNormalizedApplicationPackage } from '@north-star/canonical-model';
import {
  DOCUMENTS_PAYLOAD_VERSION,
  documentAttachOperation,
  documentAttachPermission,
  documentGenerateOperation,
} from '../../canonical-model/src/documents.js';

import {
  templateFieldIds,
  contactTask,
} from '../../canonical-model/src/document-template-schema.js';
import { compileDocumentTemplates } from './document-templates.js';

export function compileDocuments(
  definition: VersionedNormalizedApplicationPackage,
) {
  if (definition.languageVersion !== 'v6') return null;
  const fields = definition.documentFields ?? [];
  const categories = definition.documentCategories ?? [];
  const templates = compileDocumentTemplates(definition);
  if (templates.message) return templates;
  const links = definition.customerLinks;
  const linkIds = new Set<string>();
  for (const link of links ?? []) {
    const relation = definition.relations.find(
      (r) => r.relationId === link.contactRelationId,
    );
    const template = templates.templates?.revisions.find(
      (r) =>
        r.revisionId === link.purpose.revisionId &&
        r.entityId === link.entityId &&
        r.templateId === link.purpose.templateId,
    );
    const selected = [...link.purpose.disclosedFieldIds].sort();
    if (
      linkIds.has(link.definitionId) ||
      !relation ||
      relation.lifecycle !== 'active' ||
      relation.sourceEntity.targetId !== link.entityId ||
      !relation.recipientScope ||
      relation.cardinality !== 'manyToOne' ||
      relation.ownership !== 'reference' ||
      !definition.entities.some(
        (e) =>
          e.entityId === relation.targetEntity.targetId &&
          e.lifecycle === 'active',
      ) ||
      !template ||
      !templates.templates?.pointers.some(
        (p) =>
          p.templateId === template.templateId &&
          p.activeRevisionId === template.revisionId,
      ) ||
      !definition.queries.some(
        (q) => q.queryId === template.headerQueryId && q.legalEntityScope,
      ) ||
      JSON.stringify(templateFieldIds(template)) !== JSON.stringify(selected)
    )
      return {
        subjectId: link.definitionId,
        message:
          'A customer link needs a unique ID, a company record, a stored relation explicitly designated for a contact and every field of its active publication.',
      };
    if (link.purpose.kind === 'decide') {
      const refusal = customerDecisionRefusal(definition, link.entityId, [
        link.purpose.approveOperationId,
        link.purpose.declineOperationId,
      ]);
      if (refusal) return { subjectId: link.definitionId, message: refusal };
    }
    linkIds.add(link.definitionId);
  }
  if (fields.length === 0 && categories.length === 0 && !templates.templates)
    return null;

  const calculatedFields = definition.calculatedDisplayFields ?? [];
  const ids = new Set<string>(
    [...definition.fields, ...calculatedFields].map(({ fieldId }) => fieldId),
  );
  const labels = new Set([
    ...definition.fields.map(({ entity, label }) =>
      JSON.stringify([entity.targetId, label.toLowerCase()]),
    ),
    ...calculatedFields.map(({ entityId, label }) =>
      JSON.stringify([entityId, label.toLowerCase()]),
    ),
  ]);
  const fieldsById = new Map(fields.map((field) => [field.fieldId, field]));
  const categoriesById = new Map(
    categories.map((category) => [category.categoryId, category]),
  );
  for (const field of fields) {
    const labelKey = JSON.stringify([
      field.entityId,
      field.label.toLowerCase(),
    ]);
    if (ids.has(field.fieldId) || labels.has(labelKey)) {
      return {
        subjectId: field.fieldId,
        message: 'Document field IDs and labels must be unique on the record.',
      };
    }
    ids.add(field.fieldId);
    labels.add(labelKey);
    const allowed = new Set(field.allowedCategoryIds);
    if (allowed.size !== field.allowedCategoryIds.length) {
      return {
        subjectId: field.fieldId,
        message: 'A file field lists each allowed category once.',
      };
    }
    for (const categoryId of allowed) {
      const category = categoriesById.get(categoryId);
      if (
        category?.fieldId !== field.fieldId ||
        category.entityId !== field.entityId
      ) {
        return {
          subjectId: field.fieldId,
          message:
            'Each category must belong to this file field and record type.',
        };
      }
    }
  }
  const categoryIds = new Set<string>();
  for (const category of categories) {
    const field = fieldsById.get(category.fieldId);
    if (
      categoryIds.has(category.categoryId) ||
      new Set(category.contentTypes).size !== category.contentTypes.length ||
      !field ||
      field.entityId !== category.entityId ||
      !field.allowedCategoryIds.includes(category.categoryId) ||
      category.maxCount > field.maxCount
    ) {
      return {
        subjectId: category.categoryId,
        message:
          'A category needs a unique ID, distinct content types and a matching file field with room for its count.',
      };
    }
    categoryIds.add(category.categoryId);
  }

  const bindings = [];
  const recordTemplates = (templates.templates?.revisions ?? []).filter(
    (revision) => revision.documentKind !== 'customerStatement',
  );
  const templateEntityIds = new Set(
    recordTemplates.map(({ entityId }) => entityId),
  );
  const activeTemplateEntities = new Set(
    recordTemplates
      .filter((revision) =>
        templates.templates!.pointers.some(
          ({ activeRevisionId }) => activeRevisionId === revision.revisionId,
        ),
      )
      .map(({ entityId }) => entityId),
  );
  const fileEntityIds = new Set<string>(fields.map(({ entityId }) => entityId));
  for (const entityId of new Set([...fileEntityIds, ...templateEntityIds])) {
    const entity = definition.entities.find(
      (entry) => entry.entityId === entityId,
    );
    const surfaces = definition.surfaces.filter(
      (entry) => entry.surfaceRole === 'record' && entry.lifecycle === 'active',
    );
    const recordQueries = definition.queries.filter(
      (entry) =>
        entry.sourceEntity.targetId === entityId &&
        entry.queryType === 'get' &&
        entry.tier === 'q0' &&
        entry.lifecycle === 'active' &&
        surfaces.some(
          (surface) => surface.dataSource.targetId === entry.queryId,
        ),
    );
    const query =
      recordQueries.find(
        (entry) => !('readModel' in entry) || !entry.readModel,
      ) ?? (templateEntityIds.has(entityId) ? recordQueries[0] : undefined);
    if (!entity || entity.lifecycle !== 'active' || !query) {
      if (!activeTemplateEntities.has(entityId) && !fileEntityIds.has(entityId))
        continue;
      return {
        subjectId: entityId,
        message:
          'Documents need an active record type with a governed Record read.',
      };
    }
    bindings.push({
      entityId,
      queryId: query.queryId,
      attachPermissionId: documentAttachPermission(entityId),
      attachOperationId: documentAttachOperation(entityId),
      ...(activeTemplateEntities.has(entityId) && {
        generateOperationId: documentGenerateOperation(entityId),
      }),
      surfaceIds: surfaces
        .filter((surface) => surface.dataSource.targetId === query.queryId)
        .map((surface) => surface.surfaceId),
    });
  }
  return {
    payload: {
      kind: 'documentsPayload',
      schemaVersion: DOCUMENTS_PAYLOAD_VERSION,
      bindings,
      fields,
      categories,
      ...(links && {
        customerLinks: links,
        contactTasks: links.map(contactTask),
      }),
      ...(templates.templates && { templates: templates.templates }),
    },
  };
}

/**
 * X14 Decide (ADR-0081 amendment 2026-12-05; design read A7). A customer
 * decision moves only an ordinary declared edge of the link's own record type:
 * a generic transition operation whose only precondition is its prior state,
 * with no staff approval block, review arguments, guard rule, engine or
 * posting binding, and no workflow trigger that could match its move. The two
 * outcomes leave the same state for different states. The contact writer
 * (migration 0125) re-reads the same facts from the released package.
 */
export function customerDecisionRefusal(
  definition: Pick<
    Extract<VersionedNormalizedApplicationPackage, { languageVersion: 'v6' }>,
    'stateMachines' | 'operations' | 'formulaRules' | 'workflows'
  >,
  entityId: string,
  operationIds: readonly [string, string],
): string | null {
  const refuse =
    'A customer decision needs two different ordinary moves of this record type that leave the same state: no approval block, review fields, guard rule, engine, posting or workflow trigger.';
  if (operationIds[0] === operationIds[1]) return refuse;
  const machine = definition.stateMachines.find(
    (m) => m.lifecycle === 'active' && m.entity.targetId === entityId,
  );
  if (!machine) return refuse;
  const moves = [];
  for (const operationId of operationIds) {
    const operation = definition.operations.find(
      (o) => o.operationId === operationId,
    ) as
      | (Record<string, unknown> & (typeof definition.operations)[number])
      | undefined;
    if (
      !operation ||
      operation.lifecycle !== 'active' ||
      operation.effect.kind !== 'transitionStateEffect' ||
      [
        'booking',
        'changeApproval',
        'stagedChangeWriter',
        'custody',
        'stockBinding',
        'documentPosting',
      ].some((key) => key in operation)
    )
      return refuse;
    const transitionId = operation.effect.transition.targetId;
    const transition = machine.transitions.find(
      (t) => t.transitionId === transitionId,
    );
    if (
      !transition ||
      transition.approval ||
      transition.argumentFields ||
      !priorStateOnly(
        operation.precondition,
        machine.stateField.fieldId,
        transition.fromState.targetId,
      ) ||
      (definition.formulaRules ?? []).some((rule) =>
        rule.boundOperationIds.includes(operationId),
      ) ||
      definition.operations.some(
        (o) =>
          o.lifecycle === 'active' &&
          o.effect.kind === 'registeredCapabilityEffect' &&
          (o.effect.transitions ?? []).some((t) => t.targetId === transitionId),
      ) ||
      (definition.workflows ?? []).some(
        ({ trigger }) =>
          typeof trigger === 'object' &&
          trigger.kind === 'recordTransitioned' &&
          trigger.recordTypeId === entityId &&
          trigger.toStateId === transition.toState.targetId &&
          (trigger.fromStateId === undefined ||
            trigger.fromStateId === transition.fromState.targetId),
      )
    )
      return refuse;
    moves.push(transition);
  }
  const [approve, decline] = moves;
  return approve!.fromState.targetId === decline!.fromState.targetId &&
    approve!.toState.targetId !== decline!.toState.targetId
    ? null
    : refuse;
}

function priorStateOnly(
  precondition: unknown,
  stateFieldId: string,
  fromStateId: string,
): boolean {
  const p = precondition as {
    kind?: unknown;
    operator?: unknown;
    field?: { targetId?: unknown };
    value?: { kind?: unknown; value?: unknown };
  };
  return (
    p?.kind === 'fieldComparisonPredicate' &&
    p.operator === 'equals' &&
    p.field?.targetId === stateFieldId &&
    p.value?.kind === 'textValue' &&
    p.value.value === fromStateId
  );
}
