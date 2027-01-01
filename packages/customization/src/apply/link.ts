import { relationLabels } from '../relation-labels.js';
import { changeMemberTitle } from '../change-member.js';
import { recordLink } from '../../../canonical-model/src/record-expansion.js';
import {
  asDeclared,
  LINK_NOT_ASKED_LATER,
  MAXIMUM_LINE_RELATIONS,
} from '@north-star/canonical-model';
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
import { placeAddedField } from './place-field.js';
import {
  type Json,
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
    'A link can be added when a record type is first created, or later to a record type or line table you built, or to a shared built-in record such as an item or location (optional only, to a record type you built)',
  );
}

/**
 * BUILTIN-LINKS-1: a built-in header the owner may link FROM. Admitted by
 * shape, never by name: a first-party type Customize already extends
 * (`tierBoundary` passes), not a line, read in exactly one company (its get
 * carries a company scope), with its own create form, record page and list.
 * The shipped application has none any more. The built-in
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
          member.key,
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
      if (member.required && !member.olderRecords)
        return { ...requiredLinkLaterRefusal(), ...named };
    }
  }
  return null;
}

export function addLink(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addLink' }>,
): Outcome | null {
  if (patch.olderRecords && !patch.required)
    return unsupported(
      'an answer for older records without a must',
      'Say what is asked of older records only for a link that must be filled in.',
    );
  // A link that is new cannot be changed later yet.
  if (patch.olderRecords === 'whenEdited')
    return unsupported(
      'asking an older record for a link that it cannot be given',
      LINK_NOT_ASKED_LATER,
    );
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
  // RECORD-TREE-3: one to its own kind (an item in an item) reaches into none.
  if (
    builtIn &&
    ((!isTenantId(patch.target) && patch.target !== patch.entity) ||
      patch.required)
  )
    return unsupported(
      'this link on a built-in record type',
      `A link on ${String(source.label)} is optional and points to a record type you built, or to another ${String(source.label)}.`,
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
  placeAddedField(authored, {
    fieldId: relationId,
    reseat: detail,
    ...(showOnPage && {
      page: {
        compositions: [composition],
        column: { ...column, reference: reference(targetLabel.getQueryId) },
      },
    }),
    list: {
      declared: listing,
      column: {
        ...column,
        reference: reference(targetLabel.queryId),
        relation: true,
        role: 'value',
        sortable: true,
      },
    },
  });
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
  const declared = asDeclared(patch);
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
    required: declared.required,
    ...declared.mark,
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
  placeAddedField(authored, {
    fieldId: relationId,
    rows: {
      columns: dataset.columns as Json[],
      column: {
        columnId: `${namespace}:column.${lineLocal}_link_${slug(patch.label)}`,
        field: relationId,
        label: patch.label,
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

/**
 * STEP-REQUIRED-1: a required link that nobody could go live with. The check
 * before go-live makes a record of the type, and so one for each required
 * link, and one for each of theirs. Two that need each other can never be
 * made, by a person neither; and a type only the system writes cannot be made
 * by the check. Asked of the links a new change adds, on the whole result.
 */
export function requiredLinksProblem(
  authored: Json,
  members: readonly SingleCustomizationPatch[],
): UnsupportedCustomization | null {
  const relations = list(authored, 'relations').filter(
    (one) => one.required === true && one.lifecycle !== 'retired',
  );
  const targetOf = (value: unknown) => String((value as Json).targetId);
  const label = (entityId: string) =>
    String(
      list(authored, 'entities').find((one) => one.entityId === entityId)
        ?.label ?? entityId,
    );
  let labels: ReturnType<typeof relationLabels> | undefined;
  const named = (relation: Json) =>
    (labels ??= relationLabels(authored))(String(relation.relationId));
  const made = new Set(
    list(authored, 'operations')
      .filter(
        (one) =>
          one.lifecycle !== 'retired' &&
          (one.effect as Json).kind === 'createRecordEffect',
      )
      .map((one) => targetOf((one.effect as Json).entity)),
  );
  for (const member of members) {
    if (member.kind !== 'addLink' || !member.required) continue;
    // Nothing makes a record of a type without a create, so nothing checks it.
    if (!made.has(member.entity)) continue;
    const seen = new Set<string>([member.entity]);
    const walk = (
      entityId: string,
      path: readonly Json[],
    ): UnsupportedCustomization | null => {
      for (const relation of relations) {
        if (targetOf(relation.sourceEntity) !== entityId) continue;
        const next = targetOf(relation.targetEntity);
        const links = [...path, relation];
        const chain = links
          .map(
            (one) =>
              `${label(targetOf(one.sourceEntity))} needs “${named(one)}” (${label(targetOf(one.targetEntity))})`,
          )
          .join(', ');
        if (next === member.entity)
          return unsupported(
            'required links that need each other',
            `${chain}: no first record could ever be made, by a person or by the check before go-live. Make one of these links optional.`,
          );
        if (!made.has(next))
          return unsupported(
            'a required link to records only the system writes',
            `${chain}: only the system writes ${label(next)}, so the check before go-live cannot make one to try this with, and the change could not go live. Make the link “${named(relation)}” on ${label(entityId)} optional.`,
          );
        if (seen.has(next)) continue;
        seen.add(next);
        const problem = walk(next, links);
        if (problem) return problem;
      }
      return null;
    };
    const problem = walk(member.entity, []);
    if (problem) return problem;
  }
  return null;
}
