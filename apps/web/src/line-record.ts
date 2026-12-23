import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import {
  type CompiledSurfaceDefinition,
  readCompiledSurfaceDataBinding,
  readCompiledSurfaceManifest,
  surfaceSourceEntityId,
} from './surface-contract.js';

/**
 * LINE-HOST-1: the way to one line of a record and back. A line of an
 * owner-built table has a page of its own, where its clock, its work log and
 * its bookings are. The table of lines opens it ("Open line"), and that page names
 * the record it is a line of. Both follow the stored relation between the
 * two; the design holds nothing for it.
 */
type Child = NonNullable<
  CompiledSurfaceDefinition['composition']
>['children'][number];

/** The child table that shows a record's own lines, by the stored relation. */
const isLineTable = (child: Child) =>
  child.parent?.ownership === 'parentScopedChild' &&
  child.parent.value.source === 'record' &&
  child.parent.value.field === 'recordId';

const recordPage = (view: RequestRuntimeView, entityId: string) =>
  readCompiledSurfaceManifest(view).surfaces.find(
    (surface) =>
      surface.lifecycle === 'active' &&
      surface.surfaceRole === 'record' &&
      surfaceSourceEntityId(view, surface) === entityId,
  );

function pageHref(
  view: RequestRuntimeView,
  page: CompiledSurfaceDefinition,
  recordId: string,
  company: string | null,
): string {
  const parameters = new URLSearchParams({
    surface: page.surfaceId,
    record: recordId,
  });
  const scope = registeredSemanticQueryFromPinnedView(
    view,
    page.dataSourceQueryId,
  )?.legalEntityScope;
  if (scope && company) parameters.set(scope.operand.parameterId, company);
  return `/?${parameters.toString()}`;
}

/** What a line is called: its own name field, never its line number. */
function lineName(
  view: RequestRuntimeView,
  page: CompiledSurfaceDefinition,
  line: SemanticRecordDto,
): string | null {
  const field = readCompiledSurfaceDataBinding(view, page).displayFieldId;
  const value = field
    ? (line.displayValues?.[field] ?? line.values[field])
    : null;
  return typeof value === 'string' && value.trim() ? value : null;
}

export interface LineLink {
  readonly href: string;
  readonly name: string | null;
}

/**
 * The way to each line of `child`, or null where it opens nothing: not an
 * owner-built line table, or a page read under another right than the list
 * that showed the lines.
 */
export function lineLinks(
  view: RequestRuntimeView,
  child: Child,
  company: string | null,
): ((line: SemanticRecordDto) => LineLink) | null {
  if (!isLineTable(child)) return null;
  const list = registeredSemanticQueryFromPinnedView(
    view,
    child.query.targetId,
  );
  if (!list?.sourceEntityId.includes(':entity.custom_')) return null;
  const page = recordPage(view, list.sourceEntityId);
  const get =
    page && registeredSemanticQueryFromPinnedView(view, page.dataSourceQueryId);
  if (!page || get?.permissionId !== list.permissionId) return null;
  return (line) => ({
    href: pageHref(view, page, line.recordId, company),
    name: lineName(view, page, line),
  });
}

/** The record a line belongs to, as the reader may open it. */
export interface LineRecord {
  readonly surface: CompiledSurfaceDefinition;
  readonly href: string;
  readonly title: string;
  /** What this line is called, for its own heading. */
  readonly line: string | null;
}

/**
 * The record `line` is a line of; null for a record of its own, and when the
 * reader may not read that record. `nameOf` reads its name under their rights.
 */
export async function loadLineRecord(
  view: RequestRuntimeView,
  gateway: Pick<SemanticQueryGateway, 'invoke'>,
  page: CompiledSurfaceDefinition,
  line: SemanticRecordDto,
  company: string | null,
  nameOf: (entityId: string, recordId: string) => Promise<string | null>,
): Promise<LineRecord | null> {
  if (!line.entityId.includes(':entity.custom_')) return null;
  for (const surface of readCompiledSurfaceManifest(view).surfaces) {
    if (surface.lifecycle !== 'active' || surface.surfaceRole !== 'record')
      continue;
    const table = surface.composition?.children.find(
      (child) =>
        isLineTable(child) &&
        registeredSemanticQueryFromPinnedView(view, child.query.targetId)
          ?.sourceEntityId === line.entityId,
    );
    const owner = table && surfaceSourceEntityId(view, surface);
    if (!table || !owner) continue;
    const relationId = table.parent!.relationId;
    const scope = registeredSemanticQueryFromPinnedView(
      view,
      page.dataSourceQueryId,
    )?.legalEntityScope;
    const stated = await gateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: page.dataSourceQueryId,
      arguments: {
        recordId: line.recordId,
        includeArchived: line.archived,
        relationTargets: [relationId],
        ...(scope && company ? { [scope.operand.parameterId]: company } : {}),
      },
    });
    const recordId = stated.records[0]?.relationLabels?.[relationId]?.recordId;
    const title = recordId ? await nameOf(owner, recordId) : null;
    return recordId && title !== null
      ? {
          surface,
          href: pageHref(view, surface, recordId, company),
          title,
          line: lineName(view, page, line),
        }
      : null;
  }
  return null;
}

/** Whether rows of this type are lines of a record, whoever is reading. */
export const isRecordLine = (
  view: RequestRuntimeView,
  entityId: string,
): boolean =>
  readCompiledSurfaceManifest(view).surfaces.some(
    (surface) =>
      surface.lifecycle === 'active' &&
      surface.surfaceRole === 'record' &&
      surface.composition?.children.some(
        (child) =>
          isLineTable(child) &&
          registeredSemanticQueryFromPinnedView(view, child.query.targetId)
            ?.sourceEntityId === entityId,
      ),
  );

/** The record that adds up the clocked hours of these lines, by its name. */
function hoursAddedOn(view: RequestRuntimeView, lineEntityId: string) {
  for (const surface of readCompiledSurfaceManifest(view).surfaces) {
    if (surface.lifecycle !== 'active' || surface.surfaceRole !== 'record')
      continue;
    const get = registeredSemanticQueryFromPinnedView(
      view,
      surface.dataSourceQueryId,
    );
    const total =
      get?.queryType === 'get'
        ? get.rollups?.find(
            (one) =>
              one.source === undefined &&
              one.lineEntityId === lineEntityId &&
              one.aggregandTotal?.source === 'timeEntries',
          )
        : undefined;
    if (total)
      return {
        record: surface.label.replace(/ detail$/iu, ''),
        hoursFieldId: total.aggregandTotal!.fieldId,
      };
  }
  return null;
}

/**
 * What the person who removes this line is told about its hours: the record
 * stops adding them up, and the entries stay. Null when no record adds them
 * or the line has none; a person who may not see the time reads no figure.
 */
export function lineRemovalWords(
  view: RequestRuntimeView,
  line: SemanticRecordDto,
): string | null {
  const added = hoursAddedOn(view, line.entityId);
  if (!added) return null;
  const { record, hoursFieldId } = added;
  const after = `Once the line is removed, the ${record} no longer adds them up. The time entries are kept.`;
  const hours = line.values[hoursFieldId];
  if (line.withheldFieldIds?.includes(hoursFieldId))
    return `You may not see the time of this line. If hours are clocked on it: ${after[0]!.toLowerCase()}${after.slice(1)}`;
  return typeof hours === 'string' && /[1-9]/u.test(hours)
    ? `${hours} hours are clocked on this line. ${after}`
    : null;
}
