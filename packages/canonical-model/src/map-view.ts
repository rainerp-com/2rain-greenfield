import { z } from 'zod';
import {
  companyScopeOf,
  fieldTypeKindOf,
  selectedFieldIds,
  type BoardSource,
} from './board.js';
import { canonicalizeAndHash } from './canonicalize.js';
import { inspectPredicateForExecution } from './predicate-kernel.js';
import type { QueryLegalEntityScope, SurfaceList } from './schemas.js';

// One rung for the Map member and its viewport binding: a viewport exists
// only with an active Map, so an older reader refuses both by one name.
// Provisional against main; the integrator assigns it again at merge.
export const MAP_VIEW_READER = 46;
export const LINK_GROUP_SURFACE_READER = 71;
export const RESTRICTED_LINK_GROUP = 'restricted' as const;
export const VIEWPORT_CONTRACT = 'map.viewport/v1' as const;
const id = z.string().min(5).max(180);
const field = z.strictObject({ fieldId: id, fieldType: z.string().min(1) });
const linkGroup = z.strictObject({
  fieldType: z.literal('relation'),
  fieldId: id,
  queryId: id,
  titleFieldId: id,
});
export type LinkGroup = z.infer<typeof linkGroup>;
export const MapBodySchema = z.strictObject({
  version: z.literal(1),
  viewport: z.literal(VIEWPORT_CONTRACT),
  entityId: id,
  listSurfaceId: id,
  listQueryId: id,
  recordSurfaceId: id,
  getQueryId: id,
  companyScope: z.enum(['none', 'exactlyOne', 'nonEmptySet']),
  label: field,
  addressFieldId: id,
  group: z
    .discriminatedUnion('fieldType', [
      z.strictObject({ fieldId: id, fieldType: z.literal('enumFieldType') }),
      linkGroup,
    ])
    .optional(),
  order: z.strictObject({
    kind: z.literal('byField'),
    field,
    direction: z.enum(['asc', 'desc']),
  }),
  defaultScope: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('collection') }),
    z.strictObject({
      kind: z.literal('day'),
      fieldId: id,
      timeZone: z.string().min(1).max(100),
    }),
  ]),
  savedViewId: id.optional(),
});
export const SurfaceMapSchema = z.strictObject({
  revisionId: z.uuid(),
  predecessor: z.uuid().nullable(),
  body: MapBodySchema,
  resultDigest: z.string().regex(/^[a-f0-9]{64}$/u),
});
export type MapBody = z.infer<typeof MapBodySchema>;
export type SurfaceMap = z.infer<typeof SurfaceMapSchema>;
export const mapDigest = (body: MapBody) =>
  canonicalizeAndHash(body).contentHash;
export const sortableMapTypes = new Set([
  'textFieldType',
  'integerFieldType',
  'exactDecimalFieldType',
  'dateTimeFieldType',
  'dateFieldType',
  'timeFieldType',
  'enumFieldType',
]);
const target = (ref: unknown) =>
  (ref as { targetId?: string } | undefined)?.targetId;
export type MapSource = BoardSource & {
  relations?: readonly Record<string, unknown>[];
};

function groupRelations(def: MapSource, entityId: string) {
  return (def.relations ?? []).filter(
    (r) =>
      r.lifecycle !== 'retired' &&
      r.cardinality === 'manyToOne' &&
      r.joinEligibility === 'query' &&
      target(r.sourceEntity) === entityId,
  );
}

function titleSelected(
  def: MapSource,
  query: Record<string, unknown>,
  titleFieldId: string,
) {
  const scope = query.legalEntityScope as QueryLegalEntityScope | undefined;
  const parameters = query.parameters as { parameterId: string }[] | undefined;
  return (
    query.lifecycle !== 'retired' &&
    query.tier === 'q0' &&
    query.queryType === 'list' &&
    !query.readModel &&
    (!query.filter ||
      inspectPredicateForExecution(query.filter).outcome === 'accepted') &&
    !parameters?.some((p) => p.parameterId !== scope?.operand.parameterId) &&
    selectedFieldIds(query).includes(titleFieldId) &&
    fieldTypeKindOf(def, titleFieldId) === 'textFieldType'
  );
}

export function mapLinkGroups(
  def: MapSource,
  entityId: string,
  owner: SurfaceList,
): (LinkGroup & { label: string })[] {
  return groupRelations(def, entityId).flatMap((relation) => {
    const fieldId = String(relation.relationId);
    const column = owner.columns.find((c) => c.relation && c.field === fieldId);
    if (!column) return [];
    const bindings = new Map<string, LinkGroup>();
    for (const list of def.surfaces) {
      if (list.archetype !== 'list' || list.lifecycle === 'retired') continue;
      const queryId = target(list.dataSource);
      const titleFieldId = (list.list as SurfaceList | undefined)?.columns.find(
        (c) => c.role === 'title' && !c.reference,
      )?.field;
      if (!queryId || !titleFieldId) continue;
      const q = def.queries.find((q) => q.queryId === queryId);
      if (
        q &&
        target(q.sourceEntity) === target(relation.targetEntity) &&
        titleSelected(def, q, titleFieldId)
      ) {
        bindings.set(queryId + ' ' + titleFieldId, {
          fieldId,
          fieldType: 'relation',
          queryId,
          titleFieldId,
        });
      }
    }
    const declared = column.reference;
    const binding =
      (declared &&
        bindings.get(
          declared.query.targetId + ' ' + declared.labelField.targetId,
        )) ||
      (bindings.size === 1 ? bindings.values().next().value : undefined);
    return binding ? [{ ...binding, label: column.label }] : [];
  });
}

type Conflict = {
  code: 'RETIRED_TARGET' | 'INCOMPATIBLE_TYPE' | 'INCOMPATIBLE_SCOPE';
  subject: string;
  expected: unknown;
  observed: unknown;
};
export function mapBindingConflicts(def: MapSource, body: MapBody): Conflict[] {
  const conflicts: Conflict[] = [];
  const missing = (subject: string) =>
    conflicts.push({
      code: 'RETIRED_TARGET',
      subject,
      expected: subject,
      observed: null,
    });
  const changed = (subject: string, expected: unknown, observed: unknown) =>
    conflicts.push({ code: 'INCOMPATIBLE_TYPE', subject, expected, observed });
  const active = (
    rows: readonly Record<string, unknown>[],
    key: string,
    value: string,
  ) => rows.find((r) => r[key] === value && r.lifecycle !== 'retired');
  const list = active(def.surfaces, 'surfaceId', body.listSurfaceId);
  const record = active(def.surfaces, 'surfaceId', body.recordSurfaceId);
  const query = active(def.queries, 'queryId', body.listQueryId);
  const get = active(def.queries, 'queryId', body.getQueryId);
  if (!list) missing(body.listSurfaceId);
  else if (
    list.archetype !== 'list' ||
    target(list.dataSource) !== body.listQueryId
  )
    changed(body.listSurfaceId, body.listQueryId, target(list.dataSource));
  if (!record) missing(body.recordSurfaceId);
  else if (
    record.surfaceRole !== 'record' ||
    target(record.dataSource) !== body.getQueryId
  )
    changed(body.recordSurfaceId, body.getQueryId, target(record.dataSource));
  for (const [q, id, kind] of [
    [query, body.listQueryId, 'list'],
    [get, body.getQueryId, 'get'],
  ] as const) {
    if (!q) {
      missing(id);
      continue;
    }
    if (
      q.tier !== 'q0' ||
      (kind === 'list' && q.readModel) ||
      q.queryType !== kind ||
      target(q.sourceEntity) !== body.entityId
    )
      changed(id, body.entityId, target(q.sourceEntity));
    if (companyScopeOf(q) !== body.companyScope)
      conflicts.push({
        code: 'INCOMPATIBLE_SCOPE',
        subject: id,
        expected: body.companyScope,
        observed: companyScopeOf(q),
      });
  }
  const selected = query ? selectedFieldIds(query) : [];
  const fields = [
    body.label,
    body.order.field,
    { fieldId: body.addressFieldId, fieldType: 'addressFieldType' },
  ];
  if (body.group?.fieldType === 'enumFieldType') fields.push(body.group);
  if (body.group?.fieldType === 'relation') {
    const { fieldId, queryId, titleFieldId } = body.group;
    const relation = groupRelations(def, body.entityId).find(
      (r) => r.relationId === fieldId,
    );
    const read = active(def.queries, 'queryId', queryId);
    if (!relation) missing(fieldId);
    else if (
      !(list?.list as SurfaceList | undefined)?.columns.some(
        (c) => c.relation && c.field === fieldId,
      )
    )
      changed(fieldId, 'listed link', 'unselected');
    if (!read) missing(queryId);
    else if (
      (relation &&
        target(read.sourceEntity) !== target(relation.targetEntity)) ||
      !titleSelected(def, read, titleFieldId)
    )
      changed(titleFieldId, 'selected target title', titleFieldId);
  }
  if (body.defaultScope.kind === 'day') {
    fields.push({
      fieldId: body.defaultScope.fieldId,
      fieldType: 'dateFieldType',
    });
    try {
      new Intl.DateTimeFormat('en', { timeZone: body.defaultScope.timeZone });
    } catch {
      changed(
        body.defaultScope.fieldId,
        'IANA time zone',
        body.defaultScope.timeZone,
      );
    }
  }
  for (const { fieldId, fieldType } of fields) {
    const kind = fieldTypeKindOf(def, fieldId);
    if (!kind) missing(fieldId);
    else if (kind !== fieldType || !selected.includes(fieldId))
      changed(
        fieldId,
        fieldType,
        selected.includes(fieldId) ? kind : 'unselected',
      );
  }
  if (!sortableMapTypes.has(body.order.field.fieldType))
    changed(
      body.order.field.fieldId,
      'sortable field',
      body.order.field.fieldType,
    );
  if (
    body.savedViewId &&
    !(list?.list as { views?: { viewId: string }[] } | undefined)?.views?.some(
      (v) => v.viewId === body.savedViewId,
    )
  )
    missing(body.savedViewId);
  return conflicts;
}
