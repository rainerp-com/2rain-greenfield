import { z } from 'zod';
import {
  BoardBodySchema,
  collectionBindingConflicts,
  companyScopeOf,
  type BoardSource,
} from './board.js';
import { canonicalizeAndHash, canonicalize } from './canonicalize.js';
import { canonicalZone, DateTimeZoneSourceSchema } from './date-time-field.js';

export const CALENDAR_READER = 75;
const field = BoardBodySchema.shape.title;
const endpoint = z.strictObject({
  fieldId: field.shape.fieldId,
  granularity: z.enum(['date', 'instant']),
});
const typedPoint = z.strictObject({
  kind: z.literal('typedPoint'),
  fieldId: field.shape.fieldId,
  granularity: z.literal('instant'),
  expectedContract: z.strictObject({
    logicalType: z.literal('dateTime'),
    zoneSource: DateTimeZoneSourceSchema,
  }),
});
export const CalendarSourceSchema = z.discriminatedUnion('kind', [
  endpoint.extend({ kind: z.literal('point') }),
  typedPoint,
  z.strictObject({
    kind: z.literal('pair'),
    start: endpoint,
    end: endpoint,
    endConvention: z.enum(['exclusive', 'inclusiveCivil']),
    boundaryRule: z.literal('ADR-0083-A1'),
  }),
]);
export const CalendarAxisSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('iana'),
    zone: z
      .string()
      .max(64)
      .refine((z) => !!canonicalZone(z)),
  }),
  z.strictObject({ kind: z.literal('companyBusinessCalendar') }),
]);
export const CalendarBodySchema = BoardBodySchema.omit({
  grouping: true,
  version: true,
}).extend({
  version: z.literal(1),
  listQuery: BoardBodySchema.shape.listQuery.extend({
    tier: z.enum(['q0', 'q1']),
  }),
  sources: z.tuple([CalendarSourceSchema]),
  axis: CalendarAxisSchema,
});
export const SurfaceCalendarSchema = z.strictObject({
  revisionId: z.uuid(),
  predecessor: z.uuid().nullable(),
  body: CalendarBodySchema,
  resultDigest: z.string().regex(/^[a-f0-9]{64}$/u),
});
export type CalendarBody = z.infer<typeof CalendarBodySchema>;
export type SurfaceCalendar = z.infer<typeof SurfaceCalendarSchema>;
export type CalendarSource = z.infer<typeof CalendarSourceSchema>;
export type CalendarModel = BoardSource & {
  dateTimeFields?: readonly Record<string, unknown>[] | undefined;
};
export function calendarPoint(
  model: CalendarModel,
  fieldId: string,
): Exclude<CalendarSource, { kind: 'pair' }> | null {
  const f = model.fields?.find(
    (f) => f.fieldId === fieldId && f.lifecycle !== 'retired',
  );
  const type = f?.fieldType as
    | { kind?: string; timezoneSemantics?: string; precision?: string }
    | undefined;
  if (
    type?.kind === 'dateFieldType' &&
    type.timezoneSemantics === 'calendarDate'
  )
    return { kind: 'point', fieldId, granularity: 'date' };
  if (
    type?.kind !== 'dateTimeFieldType' ||
    type.timezoneSemantics !== 'utcInstant'
  )
    return null;
  const decl = model.dateTimeFields?.find((d) => d.fieldId === fieldId);
  if (!decl) return { kind: 'point', fieldId, granularity: 'instant' };
  const parsed = typedPoint.safeParse({
    kind: 'typedPoint',
    fieldId,
    granularity: 'instant',
    expectedContract: {
      logicalType: decl.logicalType,
      zoneSource: decl.zoneSource,
    },
  });
  return parsed.success ? parsed.data : null;
}
export const calendarDigest = (body: CalendarBody) =>
  canonicalizeAndHash(body).contentHash;
export function calendarSelfProblem(view: SurfaceCalendar) {
  const { body } = view,
    source = body.sources[0];
  if (
    calendarDigest(body) !== view.resultDigest ||
    view.revisionId === view.predecessor
  )
    return 'The Calendar revision does not match its recorded choices.';
  if (new Set(body.facts.map((f) => f.fieldId)).size !== body.facts.length)
    return 'Choose distinct Calendar facts.';
  return calendarEndpointProblem(source);
}
export function calendarEndpointProblem(source: CalendarSource) {
  if (
    source.kind === 'pair' &&
    (source.start.fieldId === source.end.fieldId ||
      source.start.granularity !== source.end.granularity ||
      (source.start.granularity === 'instant' &&
        source.endConvention !== 'exclusive'))
  )
    return 'Choose compatible endpoints and an exclusive end for timed intervals.';
  return null;
}
export function calendarBindingConflicts(
  model: CalendarModel,
  body: CalendarBody,
) {
  const s = body.sources[0];
  const points =
    s.kind === 'pair'
      ? [s.start, s.end].map((endpoint) => ({
          ...endpoint,
          kind: 'point' as const,
        }))
      : [s];
  const fields = [
    body.title,
    ...body.facts,
    ...points.map((p) => ({
      fieldId: p.fieldId,
      fieldType:
        p.granularity === 'date' ? 'dateFieldType' : 'dateTimeFieldType',
    })),
  ];
  const out = collectionBindingConflicts(model, body, fields);
  for (const field of fields) {
    const declared = model.fields?.find((f) => f.fieldId === field.fieldId);
    const owner = (declared?.entity as { targetId?: string } | undefined)
      ?.targetId;
    if (declared && owner !== body.entityId)
      out.push({
        code: 'INCOMPATIBLE_TYPE',
        subject: field.fieldId,
        expected: body.entityId,
        observed: owner ?? null,
      });
  }
  for (const expected of points) {
    const observed = calendarPoint(model, expected.fieldId);
    if (
      canonicalize(observed) !== canonicalize(expected) &&
      !out.some((c) => c.subject === expected.fieldId)
    )
      out.push({
        code: 'INCOMPATIBLE_TYPE',
        subject: expected.fieldId,
        expected,
        observed,
      });
  }
  const query = model.queries.find((q) => q.queryId === body.listQuery.queryId);
  const owner = model.surfaces.find((s) => s.surfaceId === body.listSurfaceId);
  const ownerId = (owner?.dataSource as { targetId?: string } | undefined)
    ?.targetId;
  if (query && ownerId && ownerId !== body.listQuery.queryId) {
    const companion = model.queries.find((q) => q.queryId === ownerId);
    if (!companion || companion.lifecycle === 'retired')
      out.push({
        code: 'RETIRED_TARGET',
        subject: ownerId,
        expected: ownerId,
        observed: null,
      });
    else if (
      companyScopeOf(companion) !== companyScopeOf(query) ||
      ['sourceEntity', 'permission', 'filter'].some(
        (key) =>
          canonicalize(companion[key] ?? null) !==
          canonicalize(query[key] ?? null),
      )
    )
      out.push({
        code: 'INCOMPATIBLE_TYPE',
        subject: ownerId,
        expected: body.listQuery.queryId,
        observed: ownerId,
      });
  }
  const parameter = (
    query?.legalEntityScope as
      { operand?: { parameterId?: string } } | undefined
  )?.operand?.parameterId;
  if (
    query &&
    (query.readModel ||
      Number(query.maximumResultCount) < 1 ||
      (query.parameters as { parameterId: string }[] | undefined)?.some(
        (p) => p.parameterId !== parameter,
      ))
  )
    out.push({
      code: 'INCOMPATIBLE_TYPE',
      subject: body.listQuery.queryId,
      expected: 'pageable scoped collection',
      observed: query.queryId,
    });
  return out;
}
