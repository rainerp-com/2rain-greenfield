import {
  type TimelinePageInput,
  deskCursor,
} from '../../canonical-model/src/resource-window.js';
export { TimelinePageInput } from '../../canonical-model/src/resource-window.js';
import {
  createHmac,
  randomBytes,
  timingSafeEqual,
  createHash,
} from 'node:crypto';
import {
  SurfaceTimelineSchema,
  canonicalize,
  type SurfaceTimeline,
  type WorkPlanPage,
} from '@north-star/canonical-model';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SEMANTIC_QUERY_RESULT_VERSION,
  registeredQueryFromPinnedView,
  type SemanticQueryGateway,
  type SemanticQueryResultEnvelope,
  type RegisteredQueryDefinition,
} from './semantic-query-gateway.js';
import type { RequestRuntimeView } from './request-runtime-view.js';
import type {
  ResourceWindowPage,
  WindowResource,
  WindowSegment,
} from '../../canonical-model/src/resource-window.js';

export interface TimelineRow extends WindowResource {
  entityId: string;
  entries: WindowSegment[];
  incompleteFrom: string | null;
}
export type TimelinePage = Omit<
  ResourceWindowPage,
  'segments' | 'resources' | 'incompleteFrom' | 'endCursor'
> & {
  rows: TimelineRow[];
  continuation: boolean;
  /** SHOP-PLAN-1: the worked-out plan of a `plannedWork` timeline. */
  plan?: WorkPlanPage;
};
const key = randomBytes(32);
export function timelineToken(data: unknown) {
  const body = Buffer.from(JSON.stringify(data)).toString('base64url');
  return (
    body + '.' + createHmac('sha256', key).update(body).digest('base64url')
  );
}
export function timelinePayload(token: string) {
  const [body, signature, extra] = token.split('.');
  if (!body || !signature || extra !== undefined) return null;
  const expected = createHmac('sha256', key).update(body).digest(),
    actual = Buffer.from(signature, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    return null;
  return JSON.parse(Buffer.from(body, 'base64url').toString()) as unknown;
}
export function timelineBinding(
  view: RequestRuntimeView,
  def: RegisteredQueryDefinition,
  ask: TimelinePageInput,
) {
  const manifest = view.projections.surface.payload as {
    surfaces?: {
      surfaceId: string;
      archetype: string;
      lifecycle: string;
      calendarResourceRows?: unknown;
    }[];
  };
  const surface = manifest.surfaces?.find(
    (s) =>
      s.surfaceId === ask.surfaceId &&
      s.archetype === 'calendar' &&
      s.lifecycle === 'active',
  );
  const timeline = SurfaceTimelineSchema.parse(surface?.calendarResourceRows);
  if (
    ask.revisionId !== timeline.revisionId ||
    def.queryId !== timeline.body.listQuery.queryId ||
    def.queryType !== 'list' ||
    def.readModel ||
    def.sourceEntityId !== timeline.body.entityId ||
    Object.keys(ask.filters).some(
      (id) => !def.selections.some((s) => s.fieldId === id),
    ) ||
    (ask.resource &&
      !timeline.body.sources.some(
        (s) => s.resourceEntityId === ask.resource!.entityId,
      ))
  )
    throw new Error('Timeline binding unavailable.');
  return timeline;
}
export function timelineTraversal(
  view: RequestRuntimeView,
  ask: TimelinePageInput,
) {
  const selection = { ...ask };
  delete selection.cursor;
  return createHash('sha256')
    .update(
      canonicalize([
        view.tenantId,
        view.environmentId,
        view.principalId,
        view.pointer.fence,
        view.release.contentHash,
        view.entryPolicyVersion,
        selection,
      ]),
    )
    .digest('hex');
}
export async function readDispatchPage(
  gateway: SemanticQueryGateway,
  view: RequestRuntimeView,
  timeline: SurfaceTimeline,
  ask: TimelinePageInput,
): Promise<SemanticQueryResultEnvelope> {
  const body = timeline.body,
    binding = timelineTraversal(view, ask),
    token = ask.cursor
      ? deskCursor.safeParse(timelinePayload(ask.cursor))
      : null;
  const cursor =
    token?.success && token.data.binding === binding ? token.data : null;
  const groups = new Map<
    string,
    Extract<(typeof body.sources)[number], { kind: 'bookingSlot' }>[]
  >();
  for (const s of body.sources) {
    if (
      s.kind !== 'bookingSlot' ||
      (ask.resource && s.resourceEntityId !== ask.resource.entityId)
    )
      continue;
    const group = groups.get(s.resourceEntityId) ?? [];
    group.push(s);
    groups.set(s.resourceEntityId, group);
  }
  const ordered = [...groups.keys()].sort();
  let page: TimelinePage | undefined,
    count = 0;
  const rows: TimelineRow[] = [];
  for (const entityId of ordered) {
    if (cursor && entityId < cursor.entityId) continue;
    const group = groups.get(entityId)!,
      source = group[0]!,
      q = registeredQueryFromPinnedView(view, source.windowQueryId);
    if (!q) throw new Error('Booking resource-window query unavailable.');
    const scope = q.legalEntityScope;
    const result = await gateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: q.queryId,
      arguments: {
        ...(scope
          ? {
              [scope.operand.parameterId]:
                scope.cardinality === 'exactlyOne'
                  ? ask.company
                  : [ask.company],
            }
          : {}),
        resourceWindow: {
          company: ask.company,
          ...(ask.date ? { date: ask.date } : {}),
          days: ask.days ?? 1,
          slots: group.map((s) => s.slotId),
          resourceLabel: source.resourceTitle.fieldId,
          ownerFields: [
            ...new Set([
              body.title.fieldId,
              ...body.facts.map((f) => f.fieldId),
            ]),
          ],
          filters: ask.filters,
          rows: 20 - rows.length,
          segments: 100 - count,
          viewRevision: timeline.revisionId,
          ...(ask.resource ? { ids: [ask.resource.recordId] } : {}),
          ...(cursor?.entityId === entityId && cursor.next
            ? { cursor: cursor.next }
            : {}),
        },
      },
    });
    const part = result.resourceWindow;
    if (!part || result.outcome !== 'exact')
      throw new Error('Booking resource-window query unavailable.');
    const { resources, segments, incompleteFrom, endCursor, ...summary } = part;
    page = { ...summary, cursor: null, rows, continuation: !!ask.cursor };
    if ((ask.cursor && !cursor) || part.restart) {
      page.restart = true;
      rows.length = 0;
      break;
    }
    const byId = new Map<string, WindowSegment[]>();
    for (const segment of segments) {
      const entries = byId.get(segment.recordId) ?? [];
      entries.push(segment);
      byId.set(segment.recordId, entries);
    }
    for (const r of resources)
      rows.push({
        ...r,
        entityId,
        entries: byId.get(r.recordId) ?? [],
        incompleteFrom: part.partial
          ? part.start
          : incompleteFrom && r.recordId >= incompleteFrom.recordId
            ? r.recordId === incompleteFrom.recordId
              ? incompleteFrom.at
              : part.start
            : null,
      });
    count += segments.length;
    // At an exact type boundary, replay the exhausted resource page before
    // advancing. Its signed cursor detects new rows, assignments and blocks.
    const atBoundary =
      (rows.length === 20 || count === 100) && entityId !== ordered.at(-1);
    const next = part.cursor ?? (atBoundary ? endCursor : null);
    if (next) {
      page.cursor = timelineToken({
        binding: timelineTraversal(view, { ...ask, date: part.date }),
        entityId,
        next,
      });
      break;
    }
    if (part.partial) break;
  }
  if (!page) throw new Error('Timeline selection unavailable.');
  return {
    kind: 'semanticQueryResult',
    queryId: body.listQuery.queryId,
    outcome: 'exact',
    records: [],
    unsupportedReason: null,
    schemaVersion: SEMANTIC_QUERY_RESULT_VERSION,
    timelinePage: page,
  };
}
