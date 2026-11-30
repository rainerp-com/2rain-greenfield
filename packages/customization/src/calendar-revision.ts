import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  CalendarBodySchema,
  CalendarAxisSchema,
  SurfaceCalendarSchema,
  CanonicalIdSchema,
  calendarPoint,
  calendarDigest,
  calendarSelfProblem,
  calendarBindingConflicts,
  SURFACE_SLOTS,
  type CalendarModel,
  type CalendarSource,
  type CalendarBody,
  type SurfaceCalendar,
  type BoardBindingConflict,
} from '@north-star/canonical-model';
import {
  collectionOffer,
  type BoardApplyProblem,
  type BoardCheck,
} from './board-revision.js';
type Row = Record<string, unknown>;
export const CalendarViewRevisionSchema = SurfaceCalendarSchema.extend({
  kind: z.literal('addCalendarViewRevision'),
  schemaVersion: z.literal('v6'),
  version: z.literal(1),
  surfaceId: CanonicalIdSchema,
  label: z.string().trim().min(1).max(240),
  lifecycle: z.enum(['active', 'retired']),
});
type Revision = z.infer<typeof CalendarViewRevisionSchema>;
export const CalendarChoicesSchema = z.strictObject({
  startFieldId: z.string(),
  endFieldId: z.string().optional(),
  endConvention: z.enum(['inclusiveCivil', 'exclusive']).optional(),
  axis: CalendarAxisSchema,
  factFieldIds: z.array(z.string()).max(3),
});
type Choices = z.infer<typeof CalendarChoicesSchema>;
interface CalendarView {
  surfaceId: string;
  revisionId: string;
  label: string;
  lifecycle: string;
  body: CalendarBody;
}
export interface CalendarTarget {
  frame: Omit<CalendarBody, 'version' | 'sources' | 'axis' | 'facts'>;
  listLabel: string;
  titleLabel?: string;
  points: { point: Exclude<CalendarSource, { kind: 'pair' }>; label: string }[];
  facts: { fieldId: string; fieldType: string; label: string }[];
  defaultFacts: string[];
  views: CalendarView[];
}
function calendarOffer(
  model: CalendarModel,
  listId: string,
): Omit<CalendarTarget, 'views'> | null {
  const offer = collectionOffer(model, listId);
  if (!offer) return null;
  const points = offer.selected.flatMap((id) => {
    const point = calendarPoint(model, id);
    return point
      ? [
          {
            point,
            label: String(
              model.fields?.find((f) => f.fieldId === id)?.label ?? id,
            ),
          },
        ]
      : [];
  });
  if (!points.length) return null;
  const { frame, listLabel, facts, defaultFacts } = offer;
  return {
    frame,
    listLabel,
    titleLabel:
      offer.list.columns.find((c) => c.field === frame.title.fieldId)?.label ??
      frame.title.fieldId,
    facts,
    defaultFacts,
    points,
  };
}
export function calendarTargets(model: CalendarModel): CalendarTarget[] {
  return model.surfaces.flatMap((list) => {
    if (!list.list) return [];
    const views = model.surfaces.flatMap((s) => {
      const v = s.calendar as SurfaceCalendar | undefined;
      return v?.body.listSurfaceId === list.surfaceId && v
        ? [
            {
              surfaceId: String(s.surfaceId),
              label: String(s.label),
              revisionId: v.revisionId,
              lifecycle: String(s.lifecycle ?? 'active'),
              body: v.body,
            },
          ]
        : [];
    });
    const offer = calendarOffer(model, String(list.surfaceId));
    if (offer) return [{ ...offer, views }];
    const prior = views.find((v) => v.lifecycle === 'active');
    if (!prior) return [];
    return [
      {
        frame: prior.body,
        listLabel: String(list.label),
        facts: [],
        points: [],
        defaultFacts: [],
        views,
      },
    ];
  });
}
export function calendarChoices(body: CalendarBody): Choices {
  const s = body.sources[0];
  return {
    axis: body.axis,
    factFieldIds: body.facts.map((f) => f.fieldId),
    ...(s.kind === 'pair'
      ? {
          startFieldId: s.start.fieldId,
          endFieldId: s.end.fieldId,
          endConvention: s.endConvention,
        }
      : { startFieldId: s.fieldId }),
  };
}
function calendarBodyFor(
  offer: Omit<CalendarTarget, 'views'>,
  choices: Choices,
): CalendarBody | string {
  const start = offer.points.find(
    (p) => p.point.fieldId === choices.startFieldId,
  )?.point;
  if (!start) return 'Choose a selected date or time field.';
  let source: CalendarSource = start;
  if (choices.endFieldId) {
    const end = offer.points.find(
      (p) => p.point.fieldId === choices.endFieldId,
    )?.point;
    if (
      !end ||
      start.kind === 'typedPoint' ||
      end.kind === 'typedPoint' ||
      start.fieldId === end.fieldId ||
      start.granularity !== end.granularity ||
      !choices.endConvention ||
      (start.granularity === 'instant' && choices.endConvention !== 'exclusive')
    )
      return 'Choose distinct compatible endpoints and their end convention.';
    const endpoint = (p: typeof start) => ({
      fieldId: p.fieldId,
      granularity: p.granularity,
    });
    source = {
      kind: 'pair',
      start: endpoint(start),
      end: endpoint(end),
      endConvention: choices.endConvention,
      boundaryRule: 'ADR-0083-A1',
    };
  } else if (choices.endConvention)
    return 'Choose an end field for this convention.';
  const facts = choices.factFieldIds.flatMap((id) =>
    offer.facts
      .filter((f) => f.fieldId === id)
      .map(({ fieldId, fieldType }) => ({ fieldId, fieldType })),
  );
  if (
    facts.length !== choices.factFieldIds.length ||
    facts.length > 3 ||
    new Set(choices.factFieldIds).size !== facts.length
  )
    return 'Choose up to three distinct facts from this List.';
  return CalendarBodySchema.parse({
    ...offer.frame,
    version: 1,
    sources: [source],
    axis: choices.axis,
    facts,
  });
}
export function draftCalendarRevision(
  target: CalendarTarget,
  label: string,
  choices: Choices,
  previous?: CalendarView,
  lifecycle: Revision['lifecycle'] = 'active',
): Revision {
  const body =
    lifecycle === 'retired' && previous
      ? previous.body
      : calendarBodyFor(target, choices);
  if (typeof body === 'string') throw new Error(body);
  return CalendarViewRevisionSchema.parse({
    kind: 'addCalendarViewRevision',
    schemaVersion: 'v6',
    version: 1,
    surfaceId:
      previous?.surfaceId ??
      body.listSurfaceId.split(':')[0] +
        ':surface.custom_calendar_' +
        randomUUID(),
    revisionId: randomUUID(),
    predecessor: previous?.revisionId ?? null,
    body,
    resultDigest: calendarDigest(body),
    label,
    lifecycle,
  });
}
export function applyCalendarRevision(
  def: CalendarModel & { surfaces: Record<string, unknown>[] },
  patch: Revision,
  check: BoardCheck,
): BoardApplyProblem | null {
  const { surfaceId, revisionId, predecessor, resultDigest, body } = patch;
  const listSurfaceId = body.listSurfaceId;
  const current = def.surfaces.find((s) => s.surfaceId === surfaceId);
  const prior = current?.calendar as SurfaceCalendar | undefined;
  const namespace = listSurfaceId.split(':')[0]!;
  const refuse = (
    message: string,
    conflicts: BoardBindingConflict[] = [],
  ): BoardApplyProblem => ({ message, conflicts });
  const self = calendarSelfProblem({
    revisionId,
    predecessor,
    body,
    resultDigest,
  });
  if (self) return refuse(self);
  if (
    !surfaceId.startsWith(namespace + ':surface.custom_calendar_') ||
    (current && (!prior || prior.body.listSurfaceId !== listSurfaceId)) ||
    (prior?.revisionId ?? null) !== predecessor ||
    (patch.lifecycle === 'retired' &&
      (!prior || calendarDigest(prior.body) !== resultDigest))
  )
    return refuse('The Calendar identity or predecessor has changed.');
  if (patch.lifecycle === 'active' && check !== 'identity') {
    if (check === 'authoring') {
      const offer = calendarOffer(def, listSurfaceId);
      const expected = offer
        ? calendarBodyFor(offer, calendarChoices(body))
        : 'Choose a List with a selected date and an accessible Record.';
      if (typeof expected === 'string') return refuse(expected);
      if (calendarDigest(expected) !== resultDigest)
        return refuse(
          'The Calendar digest does not match its recorded IDs and contracts on this base.',
        );
    }
    const conflicts = calendarBindingConflicts(def, body);
    if (conflicts.length)
      return refuse(
        'The Calendar binding ' + conflicts[0]!.subject + ' has changed.',
        conflicts,
      );
  }
  const owner = def.surfaces.find((s) => s.surfaceId === listSurfaceId);
  const slotContent = (surface: Row | undefined) =>
    (surface?.slots as { content: unknown }[] | undefined)?.[0]?.content;
  const content = slotContent(owner) ?? slotContent(current);
  if (!content) return refuse('The List has no registered slot content.');
  const local = surfaceId.split(':surface.')[1];
  const entry = (
    (owner ?? current)?.workspace as { entry?: unknown } | undefined
  )?.entry;
  const next = {
    kind: 'surfaceDefinition',
    schemaVersion: 'v6',
    archetype: 'calendar',
    surfaceId,
    label: patch.label,
    lifecycle: patch.lifecycle,
    module: owner?.module ?? current?.module,
    dataSource: {
      kind: 'queryReference',
      schemaVersion: 'v6',
      targetId: body.listQuery.queryId,
    },
    workspace: {
      membership: 'contextual',
      ownerSurfaceId: listSurfaceId,
      ...(entry ? { entry } : {}),
    },
    slots: SURFACE_SLOTS.calendar.map((slot, index) => ({
      kind: 'surfaceSlot',
      schemaVersion: 'v6',
      slot,
      orderKey: 10 * (index + 1),
      slotId: namespace + ':slot.' + local + '_' + slot.toLowerCase(),
      content,
    })),
    statusRoles: [],
    calendar: { body, revisionId, predecessor, resultDigest },
  };
  if (current) def.surfaces[def.surfaces.indexOf(current)] = next;
  else def.surfaces.push(next);
  return null;
}
