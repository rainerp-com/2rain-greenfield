/**
 * Customize patch application, field (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import { placeAddedLayoutField } from '../layout-revision.js';
import type { LayoutDefinition } from '@north-star/canonical-model';
import type {
  CustomField,
  CustomizationPatch,
  SingleCustomizationPatch,
} from '../patch.js';
import { unsupported } from '../patch.js';
import {
  editorField,
  linkTarget,
  lineTableHeader,
  declareDefaultList,
  longTextFields,
} from './editor.js';
import {
  LOGICAL_TYPES,
  declareLogicalFields,
  fieldDefinition,
  uniqueFieldProblem,
} from './field-definition.js';
import {
  type Json,
  LIST_COLUMN_DISPLAY_LIMIT,
  type Outcome,
  RECORD_FIELD_DISPLAY_LIMIT,
  TENANT_LOCAL_PREFIX,
  isTenantId,
  list,
  localOf,
  namespaceOf,
  nextOrder,
  push,
  refusal,
  slug,
  tierBoundary,
  version,
} from './shared.js';

/**
 * ADR-0087: one logical `dateTime` field on a tenant record type. The field's
 * declared type is the existing millisecond UTC instant, and the v6
 * `dateTimeFields` declaration projects it with its private capture. Every ID
 * derives from the author's stable field ID, never from the label.
 */
export function addDateTimeField(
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

export function addField(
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
  // BUILTIN-LINKS-2 (owner ruling 4): a text field that holds another
  // record's ID is filled with the ordinary record picker (search by name),
  // as the built-in supplier and customer fields are, never a pasted ID.
  const pickFrom = patch.kind === 'addField' ? patch.pickFrom : undefined;
  const picked = pickFrom === undefined ? null : linkTarget(authored, pickFrom);
  if (pickFrom !== undefined) {
    const editorSurface = list(authored, 'surfaces').some(
      (surface) =>
        surface.documentEditor !== undefined &&
        ['form', 'detail', 'list'].some(
          (role) =>
            surface.surfaceId ===
            `${namespaceOf(authored)}:surface.${localOf(entityId)}_${role}`,
        ),
    );
    if (field.type !== 'text' || lineHeader || !editorSurface)
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        `A record picker fills a text field on the header of a record entered in a document editor; choose a text field on such a record instead of ${String(entity.label)}.`,
      );
    if (!picked)
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        `There is no record type ${pickFrom} with a list and a page to pick from.`,
      );
  }
  const problem = uniqueFieldProblem(
    [field],
    entity.companyOwnership,
    Boolean(lineHeader),
  );
  if (problem) return problem;
  if (field.unique && field.required)
    return unsupported(
      'required unique field on an existing type',
      `Add "${field.label}" as optional so existing rows can leave it empty.`,
    );
  if (lineHeader && !lineHeader.dataset && !lineHeader.editor)
    return unsupported(
      'fields on this line table',
      'Choose a line table declared on a header form or record page.',
    );
  if (
    lineHeader &&
    (((lineHeader.editor?.lineFields as Json[] | undefined)?.length ?? 0) >=
      15 ||
      (lineHeader.dataset?.columns as Json[] | undefined)?.length === 30)
  )
    return unsupported(
      'additional fields on these lines',
      'The line editor or the related list has reached its field display limit.',
    );
  const entityLocal = localOf(entityId);
  // FIELD-ID-CHOICE-1: an explicit key (chosen once, when drafted) replaces
  // the label's own identity; without one this is the label's, as before.
  const identity =
    patch.kind === 'addField' && patch.key !== undefined
      ? patch.key
      : slug(field.label);
  const fieldLocal = dateTime
    ? localOf(dateTime.fieldId)
    : isTenantId(entityId)
      ? `${entityLocal}_${identity}`
      : `${TENANT_LOCAL_PREFIX}${entityLocal}_${identity}`;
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
    prior.field.unique === field.unique &&
    (!isTenantId(entityId) ||
      Boolean(prior.field.required) === Boolean(field.required));
  const fieldExists = siblings.some(
    (candidate) =>
      candidate.fieldId === fieldId ||
      String(candidate.label).toLowerCase() ===
        field.label.trim().toLowerCase(),
  );
  if (fieldExists && field.unique)
    return unsupported(
      'uniqueness on an existing field',
      `"${field.label}" already exists. Uniqueness can be declared when adding a new field.`,
    );
  if (!bindExisting && fieldExists) {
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
        (declared.columns as Json[]).length >= LIST_COLUMN_DISPLAY_LIMIT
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
          ...(picked && {
            reference: {
              queryId: picked.queryId,
              getQueryId: picked.getQueryId,
              labelFieldIds: [picked.fieldId],
            },
          }),
        });
      else if (surface.surfaceRole === 'form') {
        const form = (surface.form ??= {
          kind: 'surfaceForm',
          schemaVersion: version,
        }) as Json;
        ((form.fields ??= []) as Json[]).push(presentation);
      }
      const composition = surface.composition as Json | undefined;
      if (
        composition &&
        (composition.fields as Json[]).length < RECORD_FIELD_DISPLAY_LIMIT
      ) {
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
        declareDefaultList(authored, surface, query, entityId, fieldId);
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
    if (lineHeader.editor)
      (lineHeader.editor.lineFields as Json[]).push(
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
