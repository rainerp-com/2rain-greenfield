/**
 * Customize patch application, link (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import { MAXIMUM_LINE_RELATIONS } from '@north-star/canonical-model';
import type {
  CustomizationPatch,
  SingleCustomizationPatch,
  UnsupportedCustomization,
} from '../patch.js';
import { unsupported } from '../patch.js';
import {
  appendEditorLink,
  isLineEntity,
  linkTarget,
  recordComposition,
} from './editor.js';
import {
  type Json,
  LIST_COLUMN_DISPLAY_LIMIT,
  type Outcome,
  RECORD_ACTION_DISPLAY_LIMIT,
  RECORD_FIELD_DISPLAY_LIMIT,
  RECORD_RELATED_DISPLAY_LIMIT,
  isTenantId,
  lineTableEntityId,
  list,
  localOf,
  namespaceOf,
  nextOrder,
  push,
  recordTypeEntityId,
  refusal,
  slug,
  version,
} from './shared.js';

export const ADD_LINK_LATER_CAPABILITY = 'links on a published record type';

export function addLinkLaterRefusal(): UnsupportedCustomization {
  return unsupported(
    ADD_LINK_LATER_CAPABILITY,
    'Links can be added when the record type is first created; adding one later is coming soon',
  );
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

export function addLink(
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
  // Display rule (X10): a record type holds any number of links. The list shows
  // at most LIST_COLUMN_DISPLAY_LIMIT columns and the record page at most
  // RECORD_FIELD_DISPLAY_LIMIT entries by default; a link past either stays
  // stored, queryable and available to Arrange, just not shown by default.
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
  // The record's get states each shown related record in one read, so the
  // schema allows four per record page; links past four stay stored and are
  // still picked on the form, and are not added to the page's default view.
  const showOnPage =
    fields.filter((field) => field.reference).length <
      RECORD_RELATED_DISPLAY_LIMIT &&
    fields.length < RECORD_FIELD_DISPLAY_LIMIT;
  const actions = composition.actions as Json[];
  if (showOnPage)
    fields.push({ ...column, reference: reference(targetLabel.getQueryId) });
  if (showOnPage && actions.length < RECORD_ACTION_DISPLAY_LIMIT)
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
  if (columns.length < LIST_COLUMN_DISPLAY_LIMIT)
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
