import { changeMemberTitle } from '../change-member.js';
import { recordLink } from '../../../canonical-model/src/record-expansion.js';
import {
  MAXIMUM_LINE_RELATIONS,
  type LayoutDefinition,
} from '@north-star/canonical-model';
import {
  placeAddedLayoutField,
  reseatAdoptedLayouts,
} from '../layout-revision.js';
import type {
  CustomizationPatch,
  SingleCustomizationPatch,
  UnsupportedCustomization,
} from '../patch.js';
import { unsupported } from '../patch.js';
import {
  appendEditorLink,
  lineTableHeader,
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
  TENANT_LOCAL_PREFIX,
  tierBoundary,
  version,
} from './shared.js';

export const ADD_LINK_LATER_CAPABILITY = 'links on a published record type';

export const REQUIRED_LINK_LATER_CAPABILITY =
  'a required link on a published record type';

export function addLinkLaterRefusal(): UnsupportedCustomization {
  return unsupported(
    ADD_LINK_LATER_CAPABILITY,
    'A link can be added when a record type is first created, or later to a record type or line table you built, or to a built-in document such as a sales or purchase order, or a shared built-in record such as an item or location (optional only, to a record type you built)',
  );
}

/**
 * BUILTIN-LINKS-1: a built-in header the owner may link FROM. Admitted by
 * shape, never by name: a first-party type Customize already extends
 * (`tierBoundary` passes), not a line, read in exactly one company (its get
 * carries a company scope), with its own create form, record page and list.
 * Today that is the sales order and the purchase order. The built-in
 * definition stays untouched; the link is a tenant relation whose column
 * lives on the tenant's own table, nullable, and the compiler carries the
 * company on both sides of its foreign key, as for any owner link.
 */
export function linkableBuiltInHeader(
  authored: Readonly<Json>,
  entityId: string,
): boolean {
  if (isTenantId(entityId) || tierBoundary(entityId)) return false;
  if (lineTableHeader(authored as Json, entityId)) return false;
  const namespace = namespaceOf(authored as Json);
  const local = localOf(entityId);
  const get = list(authored as Json, 'queries').find(
    (q) => q.queryId === `${namespace}:query.${local}_get`,
  );
  if (!get?.legalEntityScope) return false;
  const surfaces = new Set(
    list(authored as Json, 'surfaces').map((s) => String(s.surfaceId)),
  );
  return ['form', 'detail', 'list'].every((role) =>
    surfaces.has(`${namespace}:surface.${local}_${role}`),
  );
}

/**
 * EXT-FIELDS-1: a shared built-in record (read in every company, such as an
 * item or a location) the owner may link FROM. Admitted by shape, as above,
 * with a declared list. Its link points only to a shared record type the owner
 * built:
 * a link to one company's record would show that company's record in the
 * others.
 */
export function linkableSharedBuiltIn(
  authored: Readonly<Json>,
  entityId: string,
): boolean {
  if (isTenantId(entityId) || tierBoundary(entityId)) return false;
  if (lineTableHeader(authored as Json, entityId)) return false;
  const namespace = namespaceOf(authored as Json);
  const local = localOf(entityId);
  const get = list(authored as Json, 'queries').find(
    (q) => q.queryId === `${namespace}:query.${local}_get`,
  );
  if (!get || get.legalEntityScope) return false;
  const surface = (role: string) =>
    list(authored as Json, 'surfaces').find(
      (s) => s.surfaceId === `${namespace}:surface.${local}_${role}`,
    );
  return Boolean(surface('form') && surface('detail') && surface('list')?.list);
}

/** The local part every tenant-made ID on a built-in header starts with. */
const linkLocal = (entityId: string) =>
  isTenantId(entityId)
    ? localOf(entityId)
    : `${TENANT_LOCAL_PREFIX}${localOf(entityId)}`;

/**
 * CUSTOMIZE-LINK-LATER: a link added after its record type was published must
 * be optional. The new reference column is nullable and the records already
 * saved keep null; a required link would leave every existing record invalid,
 * and the apply path cannot see whether the type has rows, so the rule is
 * declared rather than measured.
 */
export function requiredLinkLaterRefusal(): UnsupportedCustomization {
  return unsupported(
    REQUIRED_LINK_LATER_CAPABILITY,
    'A link added to a record type that already exists is optional; existing records keep it empty and cannot be given it yet. Add it without "required".',
  );
}

/**
 * A link starts from a record type created in the same change: a new record
 * type, or a new line table (LINE-ROWS-1). A link on a published tenant
 * record type or line table (`laterTypes`) is allowed when optional
 * (CUSTOMIZE-LINK-LATER; line tables FAB-GAPS-2).
 */
export function checkCreateTimeLinks(
  change: CustomizationPatch,
  existingLineHeaders: Iterable<string> = [],
  laterTypes: ReadonlySet<string> = new Set(),
): UnsupportedCustomization | null {
  const members = change.kind === 'changeSet' ? change.patches : [change];
  const headers = new Set(existingLineHeaders);
  const newTypes = new Set<string>();
  const newLabels = new Set<readonly [string, string | undefined]>();
  for (const [memberIndex, member] of members.entries()) {
    if (member.kind === 'addRecordType')
      newLabels.add([member.label, member.key]);
    if (member.kind === 'addLineTable') {
      newTypes.add(
        lineTableEntityId(
          member.entity,
          headers.has(member.entity) ? member.label : undefined,
        ),
      );
      headers.add(member.entity);
    }
    if (
      member.kind === 'addLink' &&
      !newTypes.has(member.entity) &&
      ![...newLabels].some(
        ([label, key]) =>
          recordTypeEntityId(member.entity.split(':', 1)[0]!, label, key) ===
          member.entity,
      )
    ) {
      // PUBLISH-SET-1 review M4: the refusal names the link member.
      const named =
        change.kind === 'changeSet'
          ? { memberIndex, memberTitle: changeMemberTitle(member) }
          : {};
      if (!laterTypes.has(member.entity))
        return { ...addLinkLaterRefusal(), ...named };
      if (member.required) return { ...requiredLinkLaterRefusal(), ...named };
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
  const builtIn = !isTenantId(patch.entity);
  const header = lineTableHeader(authored, patch.entity);
  if (header && patch.recipientScope)
    return unsupported(
      'contact recipient on a line table',
      'Choose a company record with its own Record page.',
    );
  if (header) return addLineLink(authored, patch, header);
  const surfaces = list(authored, 'surfaces');
  const surface = (role: string) =>
    surfaces.find(
      (candidate) =>
        candidate.surfaceId === `${namespace}:surface.${local}_${role}`,
    );
  const form = surface('form');
  const detail = surface('detail');
  const listing = surface('list')?.list as Json | undefined;
  if (
    (builtIn &&
      !linkableBuiltInHeader(authored, patch.entity) &&
      !linkableSharedBuiltIn(authored, patch.entity)) ||
    !form ||
    !detail ||
    !listing
  )
    return unsupported(
      'links on this source record type',
      'Choose a tenant record type with its own list and record page.',
    );
  // BUILTIN-LINKS-1: a built-in header links only to a record type the owner
  // built, optionally. A built-in to built-in link would reach into another
  // module's engine; a required one would refuse that module's own creates.
  if (builtIn && (!isTenantId(patch.target) || patch.required))
    return unsupported(
      'this link on a built-in record type',
      `A link on ${String(source.label)} is optional and points to a record type you built.`,
    );
  if (
    builtIn &&
    !linkableBuiltInHeader(authored, patch.entity) &&
    target.companyOwnership === 'entityOwned'
  )
    return unsupported(
      'a link from a shared record to a company record',
      `${String(source.label)} is shared by every company, so its link points to a shared record type you built. ${String(target.label)} belongs to one company.`,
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
  const idLocal = linkLocal(patch.entity);
  const relationId = `${namespace}:relation.${idLocal}_${slug(patch.label)}`;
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
  push(
    authored,
    'relations',
    recordLink(patch, relationId, nextOrder(existing)),
  );
  const composition = recordComposition(authored, detail, patch.entity);
  const fields = composition.fields as Json[];
  const column = {
    columnId: `${namespace}:column.${idLocal}_link_${slug(patch.label)}`,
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
      actionId: `${namespace}:action.${idLocal}_open_${slug(patch.label)}`,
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
  // An arranged create form or record page already holds exactly the base's
  // fields. The create form is extended with the new link as addField does;
  // the record page may gain its composition with this link (it has none
  // until a link or lifecycle declares one), which changes every field's
  // contract, so its adopted layout is re-seated on the new base.
  reseatAdoptedLayouts(authored as unknown as LayoutDefinition, detail);
  placeAddedLayoutField(authored as unknown as LayoutDefinition, relationId);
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
  { editor, dataset }: NonNullable<ReturnType<typeof lineTableHeader>>,
): Outcome | null {
  const namespace = namespaceOf(authored);
  const lineLocal = localOf(patch.entity);
  const relations = list(authored, 'relations');
  if (!dataset)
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
    orderKey: nextOrder(
      relations.filter(
        (relation) => (relation.sourceEntity as Json).targetId === patch.entity,
      ),
    ),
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
  if (editor)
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
 * Published tenant record types that accept a later (optional) link. FAB-GAPS-2:
 * the lines of a line table the owner built do too, by the same rule: the new
 * reference column is nullable, lines saved before it keep it empty, and it
 * is chosen when a line is added (`addLineLink`). A line table is a tenant
 * type only on a tenant header, so built-in lines stay refused.
 */
export function linkableLaterTypes(authored: Json): Set<string> {
  return new Set(
    list(authored, 'entities')
      .map((entity) => String(entity.entityId))
      .filter(
        (entityId) =>
          isTenantId(entityId) ||
          linkableBuiltInHeader(authored, entityId) ||
          linkableSharedBuiltIn(authored, entityId),
      ),
  );
}
