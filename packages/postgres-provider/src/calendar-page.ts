import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { SurfaceCalendarSchema } from '@north-star/canonical-model';
import type { SemanticQueryExecutionRequest } from '../../runtime/src/semantic-query-gateway.js';
const inputSchema = z.strictObject({
  surfaceId: z.string(),
  revisionId: z.uuid(),
  period: z.enum(['day', 'week', 'month', 'unscheduled', 'diagnostics']),
  date: z.iso.date().optional(),
  company: z.uuid().nullable(),
  cursor: z.string().max(2048).optional(),
  filters: z
    .array(z.strictObject({ fieldId: z.string(), value: z.string().max(240) }))
    .max(8),
});
const cache = new WeakMap<
  object,
  Map<string, z.infer<typeof SurfaceCalendarSchema>>
>();
export function calendarBinding(request: SemanticQueryExecutionRequest) {
  const args = request.arguments as Record<string, unknown>;
  const input = inputSchema.parse(args.calendarPage);
  const manifest = request.view.projections.surface.payload as {
    surfaces?: {
      surfaceId: string;
      archetype: string;
      lifecycle: string;
      calendar?: unknown;
    }[];
  };
  let bindings = cache.get(manifest);
  if (!bindings) {
    bindings = new Map();
    for (const s of manifest.surfaces ?? [])
      if (s.lifecycle === 'active' && s.archetype === 'calendar' && s.calendar)
        bindings.set(s.surfaceId, SurfaceCalendarSchema.parse(s.calendar));
    cache.set(manifest, bindings);
  }
  const view = bindings.get(input.surfaceId);
  if (
    !view ||
    input.revisionId !== view.revisionId ||
    view.body.listQuery.queryId !== request.definition.queryId ||
    view.body.entityId !== request.definition.sourceEntityId ||
    request.definition.queryType !== 'list' ||
    request.definition.readModel ||
    request.list ||
    request.companyListScope ||
    args.includeArchived ||
    args.boardPage ||
    args.mapPage
  )
    throw new Error('Calendar binding unavailable.');
  return { input, view };
}
const key = randomBytes(32);
const anchorSchema = z.strictObject({
  binding: z.string(),
  effective: z.number(),
  id: z.uuid(),
  revision: z.number(),
  snapshot: z.string(),
});
export type CalendarAnchor = z.infer<typeof anchorSchema>;
export function calendarCursor(anchor: CalendarAnchor) {
  const bytes = Buffer.from(JSON.stringify(anchor)).toString('base64url');
  return (
    bytes + '.' + createHmac('sha256', key).update(bytes).digest('base64url')
  );
}
export function readCalendarCursor(token: string, binding: string) {
  const [data, sig, extra] = token.split('.');
  if (!data || !sig || extra !== undefined) return null;
  const expected = createHmac('sha256', key).update(data).digest(),
    actual = Buffer.from(sig, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    return null;
  const parsed = anchorSchema.safeParse(
    JSON.parse(Buffer.from(data, 'base64url').toString()),
  );
  return parsed.success && parsed.data.binding === binding ? parsed.data : null;
}
