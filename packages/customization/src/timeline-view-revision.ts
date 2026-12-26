import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  CalendarAxisSchema,
  CanonicalIdSchema,
  PROGRESS_FIELD_KINDS,
  SurfaceTimelineSchema,
  TimelineBodySchema,
  normalizeApplicationPackage,
  timelineDigest,
  timelineProblem,
  type BoardSource,
  type CalendarModel,
  type TimelineBody,
} from '@north-star/canonical-model';
import { calendarTargets, type CalendarTarget } from './calendar-revision.js';
import type { BoardCheck } from './board-revision.js';
import { linkTarget } from './apply/editor.js';
import { writeRowsSurface } from './resource-rows-revision.js';
import type { SingleCustomizationPatch } from './patch.js';

/**
 * TIMELINE-VIEW slice 1 (docs/design-notes/TIMELINE-VIEW.md §3.1): a read-only
 * timeline of a record type's start/end, one row per record its single link
 * points to. It writes the served `calendarResourceRows` layout with one
 * `relatedInterval` source (reader 79) and mints nothing: no query,
 * permission, capability, storage or rung.
 */
const id: z.ZodType<string, string> = CanonicalIdSchema;
export const TIMELINE_VIEW_PREFIX = ':surface.custom_gantt_';
export const TimelineViewRevisionSchema = SurfaceTimelineSchema.extend({
  kind: z.literal('addTimelineViewRevision'),
  schemaVersion: z.literal('v6'),
  version: z.literal(1),
  surfaceId: CanonicalIdSchema,
  label: z.string().trim().min(1).max(240),
  lifecycle: z.enum(['active', 'retired']),
});
export type TimelineViewRevision = z.infer<typeof TimelineViewRevisionSchema>;
export const TimelineViewChoicesSchema = z.strictObject({
  relationId: id,
  startFieldId: id,
  endFieldId: id,
  endConvention: z.enum(['inclusiveCivil', 'exclusive']).optional(),
  axis: CalendarAxisSchema,
  factFieldIds: z.array(id).max(3),
  /** SCREENS-UPGRADE-1: what a bar also says; absent says nothing. */
  progressFieldId: id.optional(),
  afterRelationId: id.optional(),
  overlap: z.literal('warn').optional(),
});
export type TimelineViewChoices = z.infer<typeof TimelineViewChoicesSchema>;

export const TIMELINE_VIEW_REFUSALS = {
  revision:
    'This timeline was drafted against an older version; draft it again.',
  identity: 'The timeline identity or predecessor has changed.',
  noList: 'Choose a record type with a List that offers date fields.',
  link: 'Group by a single link from {Owner} to another record type.',
  endpoints:
    'Choose two different fields of the same kind for start and finish: two dates, or two date and times.',
  convention: 'A timeline over date and times ends at its finish (exclusive).',
  facts: 'Choose up to three distinct facts from this List.',
  progress:
    'Percent done is a whole or decimal number shown in the List of {Owner}.',
  after: 'What a {Owner} waits for is a single link from {Owner} to {Owner}.',
  missing: 'Choose the {what} for the timeline.',
  compile: 'The timeline does not fit the published app: {subject}.',
} as const;
export type TimelineViewRefusal = keyof typeof TIMELINE_VIEW_REFUSALS;
export interface TimelineViewProblem {
  readonly cause: TimelineViewRefusal;
  readonly subject: string;
  readonly words?: Readonly<Record<string, string>>;
}
/** One sentence with the blocking ID appended, as `resourceRowsMessage`. */
export function timelineViewMessage(problem: TimelineViewProblem): string {
  let text: string = TIMELINE_VIEW_REFUSALS[problem.cause];
  for (const [key, value] of Object.entries({
    subject: problem.subject,
    ...problem.words,
  }))
    text = text.replaceAll('{' + key + '}', value);
  return text + ' (' + problem.subject + ')';
}

type Row = Record<string, unknown>;
export type Catalog = CalendarModel & {
  entities?: readonly Row[];
  relations?: readonly Row[];
};
const ns = (anyId: string) => anyId.split(':')[0]!;
const active = (row: Row | undefined): row is Row =>
  !!row && row.lifecycle !== 'retired';
const target = (value: unknown) =>
  (value as { targetId?: string } | undefined)?.targetId;
const labelOf = (source: Catalog, entityId: string) =>
  String(
    source.entities?.find((e) => e.entityId === entityId)?.label ?? entityId,
  );

export interface TimelineViewLink {
  relationId: string;
  label: string;
  rowEntity: string;
  rowLabel: string;
  row: NonNullable<ReturnType<typeof rowSource>>;
}
export interface TimelineViewTarget {
  frame: CalendarTarget['frame'];
  entityId: string;
  ownerLabel: string;
  listLabel: string;
  titleLabel?: string | undefined;
  points: CalendarTarget['points'];
  facts: CalendarTarget['facts'];
  links: TimelineViewLink[];
  /** Numbers of its List that can read as percent done. */
  progress: { fieldId: string; fieldType: string; label: string }[];
  /** Single links of the type to itself: what a record waits for. */
  waits: { relationId: string; label: string }[];
  views: {
    surfaceId: string;
    revisionId: string;
    label: string;
    lifecycle: string;
    body: TimelineBody;
  }[];
}

/** The row source a link's target offers: its list, get and title. */
function rowSource(source: Catalog, rowEntity: string) {
  const link = linkTarget(source as unknown as Row, rowEntity);
  if (!link) return null;
  const field = source.fields?.find((f) => f.fieldId === link.fieldId);
  const fieldType = (field?.fieldType as { kind?: string } | undefined)?.kind;
  if (!fieldType) return null;
  return {
    resourceEntityId: rowEntity,
    resourceListQueryId: link.queryId,
    resourceGetQueryId: link.getQueryId,
    resourceTitle: { fieldId: link.fieldId, fieldType },
  };
}

/** A link's own name: its List column's label, else the row type's label. */
export function timelineLinkLabel(
  source: Catalog,
  listSurfaceId: string,
  relationId: string,
  rowLabel: string,
): string {
  const columns =
    (
      source.surfaces.find((s) => s.surfaceId === listSurfaceId)?.list as
        { columns?: { field?: string; label?: string }[] } | undefined
    )?.columns ?? [];
  return columns.find((c) => c.field === relationId)?.label ?? rowLabel;
}

/** SCREENS-UPGRADE-1: what the bars also say, for the person approving it. */
export function timelineExtraWords(
  source: Extract<TimelineBody['sources'][number], { kind: 'relatedInterval' }>,
  field: (id: string) => string,
  link: (id: string) => string,
): string {
  return [
    ...(source.progress
      ? [`Each bar shows “${field(source.progress.fieldId)}” as percent done.`]
      : []),
    ...(source.afterRelationId
      ? [
          `It says what a bar waits for, by the link “${link(source.afterRelationId)}”, and when it starts too early.`,
        ]
      : []),
    ...(source.overlap ? ['It says when two bars in one row overlap.'] : []),
  ].join(' ');
}

/** What a reader silently leaves out (served reader), said where it is chosen. */
export const timelineNotShown = (link: string) =>
  `A record without both dates, with a finish before its start, or without a ${link} is not shown.`;

/** Single links from the type to another type whose rows can be listed. */
export function linksOf(
  source: Catalog,
  entityId: string,
  listSurfaceId: string,
) {
  const found = (source.relations ?? []).flatMap((r): TimelineViewLink[] => {
    const rowEntity = target(r.targetEntity);
    if (
      !active(r) ||
      r.cardinality !== 'manyToOne' ||
      r.joinEligibility !== 'query' ||
      r.ownership !== 'reference' ||
      target(r.sourceEntity) !== entityId ||
      !rowEntity ||
      rowEntity === entityId
    )
      return [];
    // Asked last: it looks through every query and page of the design.
    const row = rowSource(source, rowEntity);
    if (!row) return [];
    const rowLabel = labelOf(source, rowEntity);
    return [
      {
        relationId: String(r.relationId),
        label: timelineLinkLabel(
          source,
          listSurfaceId,
          String(r.relationId),
          rowLabel,
        ),
        rowEntity,
        rowLabel,
        row,
      },
    ];
  });
  // Two links must never read alike at approval.
  return found.map((l) =>
    found.filter((o) => o.label === l.label).length > 1
      ? { ...l, label: l.label + ' (' + l.relationId.split(':').pop() + ')' }
      : l,
  );
}

/** SCREENS-UPGRADE-1: single links from the type to itself. */
function waitsOf(source: Catalog, entityId: string, listSurfaceId: string) {
  return (source.relations ?? []).flatMap((r) =>
    active(r) &&
    r.cardinality === 'manyToOne' &&
    r.joinEligibility === 'query' &&
    r.ownership === 'reference' &&
    target(r.sourceEntity) === entityId &&
    target(r.targetEntity) === entityId
      ? [
          {
            relationId: String(r.relationId),
            label: timelineLinkLabel(
              source,
              listSurfaceId,
              String(r.relationId),
              String(r.label ?? labelOf(source, entityId)),
            ),
          },
        ]
      : [],
  );
}

function timelineViews(source: Catalog, listSurfaceId?: string) {
  return source.surfaces.flatMap((s) => {
    const rows = s.calendarResourceRows as
      { body: TimelineBody; revisionId: string } | undefined;
    return rows &&
      String(s.surfaceId).includes(TIMELINE_VIEW_PREFIX) &&
      (!listSurfaceId || rows.body.listSurfaceId === listSurfaceId)
      ? [
          {
            surfaceId: String(s.surfaceId),
            revisionId: rows.revisionId,
            label: String(s.label),
            lifecycle: String(s.lifecycle ?? 'active'),
            body: rows.body,
          },
        ]
      : [];
  });
}

/** Lists of a type with two compatible endpoints and at least one link (§3.1). */
export function timelineViewTargets(model: Catalog): TimelineViewTarget[] {
  return calendarTargets(model).flatMap((t) => {
    const entityId = t.frame.entityId;
    const links = linksOf(model, entityId, t.frame.listSurfaceId);
    const pairable = t.points.filter((p) => p.point.kind === 'point');
    const views = timelineViews(model, t.frame.listSurfaceId);
    if (
      (!links.length ||
        !['date', 'instant'].some(
          (g) => pairable.filter((p) => p.point.granularity === g).length >= 2,
        )) &&
      !views.length
    )
      return [];
    return [
      {
        frame: t.frame,
        entityId,
        ownerLabel: labelOf(model, entityId),
        listLabel: t.listLabel,
        titleLabel: t.titleLabel,
        points: pairable,
        facts: t.facts,
        links,
        progress: t.facts.filter((f) =>
          PROGRESS_FIELD_KINDS.includes(f.fieldType),
        ),
        waits: waitsOf(model, entityId, t.frame.listSurfaceId),
        views,
      },
    ];
  });
}

export function timelineViewChoices(body: TimelineBody): TimelineViewChoices {
  const s = body.sources[0];
  if (s?.kind !== 'relatedInterval')
    throw new Error('Not a timeline grouped by a link.');
  return {
    relationId: s.relationId,
    startFieldId: s.interval.start.fieldId,
    endFieldId: s.interval.end.fieldId,
    endConvention: s.interval.endConvention,
    axis: body.axis,
    factFieldIds: body.facts.map((f) => f.fieldId),
    ...(s.progress && { progressFieldId: s.progress.fieldId }),
    ...(s.afterRelationId && { afterRelationId: s.afterRelationId }),
    ...(s.overlap && { overlap: s.overlap }),
  };
}

/**
 * What may be pre-selected without a guess: the only link, or the one
 * field whose own name says start / finish. Never field order.
 */
export function timelineViewDefaults(t: TimelineViewTarget) {
  const only = (ids: string[]) => (ids.length === 1 ? ids[0] : undefined);
  const named = (re: RegExp) =>
    only(
      t.points
        .filter((p) => re.test(p.label.trim()))
        .map((p) => p.point.fieldId),
    );
  return {
    relationId: only(t.links.map((l) => l.relationId)),
    startFieldId: named(/^(start|begin)|\b(start|begin)s?$/iu),
    endFieldId: named(/^(finish|end)|\b(finish|end)(s|ed)?$/iu),
  };
}

/** §3.1: the body, from the type's List frame and the person's choices. */
export function timelineViewBodyFor(
  t: TimelineViewTarget,
  choices: TimelineViewChoices,
): TimelineBody | TimelineViewProblem {
  const Owner = t.ownerLabel;
  for (const [value, what] of [
    [choices.relationId, 'link to group by'],
    [choices.startFieldId, 'Start'],
    [choices.endFieldId, 'Finish'],
  ] as const)
    if (!value)
      return { cause: 'missing', subject: t.entityId, words: { what } };
  const link = t.links.find((l) => l.relationId === choices.relationId);
  if (!link)
    return { cause: 'link', subject: choices.relationId, words: { Owner } };
  const start = t.points.find(
    (p) => p.point.fieldId === choices.startFieldId,
  )?.point;
  const end = t.points.find(
    (p) => p.point.fieldId === choices.endFieldId,
  )?.point;
  if (
    !start ||
    !end ||
    start.kind !== 'point' ||
    end.kind !== 'point' ||
    start.fieldId === end.fieldId ||
    start.granularity !== end.granularity
  )
    return {
      cause: 'endpoints',
      subject: choices.endFieldId || choices.startFieldId,
    };
  const endConvention =
    choices.endConvention ??
    (start.granularity === 'date' ? 'inclusiveCivil' : 'exclusive');
  if (start.granularity === 'instant' && endConvention !== 'exclusive')
    return { cause: 'convention', subject: end.fieldId };
  const facts = choices.factFieldIds.flatMap((fid) =>
    t.facts
      .filter((f) => f.fieldId === fid)
      .map(({ fieldId, fieldType }) => ({ fieldId, fieldType })),
  );
  if (
    facts.length !== choices.factFieldIds.length ||
    new Set(choices.factFieldIds).size !== facts.length
  )
    return { cause: 'facts', subject: t.entityId };
  const progress = t.progress.find(
    (f) => f.fieldId === choices.progressFieldId,
  );
  if (choices.progressFieldId && !progress)
    return {
      cause: 'progress',
      subject: choices.progressFieldId,
      words: { Owner },
    };
  if (
    choices.afterRelationId &&
    !t.waits.some((w) => w.relationId === choices.afterRelationId)
  )
    return {
      cause: 'after',
      subject: choices.afterRelationId,
      words: { Owner },
    };
  return TimelineBodySchema.parse({
    ...t.frame,
    version: 1,
    sources: [
      {
        ...link.row,
        kind: 'relatedInterval',
        version: 1,
        relationId: link.relationId,
        interval: {
          kind: 'pair',
          start: { fieldId: start.fieldId, granularity: start.granularity },
          end: { fieldId: end.fieldId, granularity: end.granularity },
          endConvention,
          boundaryRule: 'ADR-0083-A1',
        },
        ...(progress && {
          progress: {
            fieldId: progress.fieldId,
            fieldType: progress.fieldType,
          },
        }),
        ...(choices.afterRelationId && {
          afterRelationId: choices.afterRelationId,
        }),
        ...(choices.overlap && { overlap: choices.overlap }),
      },
    ],
    axis: choices.axis,
    facts,
  });
}

/** The screen form and the drafter both end here. */
export function draftTimelineViewRevision(
  t: TimelineViewTarget,
  label: string,
  choices: TimelineViewChoices,
  previous?: TimelineViewTarget['views'][number],
  lifecycle: 'active' | 'retired' = 'active',
): TimelineViewRevision {
  let body: TimelineBody;
  if (lifecycle === 'retired') {
    if (!previous) throw new Error('Choose an existing timeline to remove.');
    body = previous.body;
  } else {
    const built = timelineViewBodyFor(t, choices);
    if ('cause' in built) throw new Error(timelineViewMessage(built));
    body = built;
  }
  return TimelineViewRevisionSchema.parse({
    kind: 'addTimelineViewRevision',
    schemaVersion: 'v6',
    version: 1,
    surfaceId:
      previous?.surfaceId ??
      ns(t.frame.listSurfaceId) + TIMELINE_VIEW_PREFIX + randomUUID(),
    revisionId: randomUUID(),
    predecessor: previous?.revisionId ?? null,
    body,
    resultDigest: timelineDigest(body),
    label,
    lifecycle,
  });
}

export const TimelineViewDraft = z.strictObject({
  kind: z.literal('addTimelineViewRevision'),
  label: z.string().trim().min(1).max(240),
  surface: id.optional(),
  entity: id.optional(),
  relationId: id.optional(),
  startFieldId: id.optional(),
  endFieldId: id.optional(),
  factFieldIds: z.array(id).max(3).optional(),
  /** Null takes the choice away again. */
  progressFieldId: id.nullable().optional(),
  afterRelationId: id.nullable().optional(),
  warnOverlap: z.boolean().optional(),
  lifecycle: z.enum(['active', 'retired']).optional(),
});

/**
 * The drafter's entry (§3.1): defaults are the type's only single link and
 * its start and finish only when one link or one field name says so; naming an existing timeline (`surface`)
 * revises or removes it.
 */
export function draftTimelineViewFromInput(
  authored: Readonly<Row>,
  input: unknown,
): TimelineViewRevision {
  const d = TimelineViewDraft.parse(input);
  const source = authored as unknown as Catalog;
  const targets = timelineViewTargets(source);
  const prior = d.surface
    ? targets.flatMap((t) => t.views).find((v) => v.surfaceId === d.surface)
    : undefined;
  if (d.surface && !prior)
    throw new Error('Choose an existing timeline: ' + d.surface);
  const t = prior
    ? targets.find((x) => x.views.includes(prior))
    : targets.find((x) => x.entityId === d.entity);
  if (!t)
    throw new Error(
      timelineViewMessage({ cause: 'noList', subject: d.entity ?? '—' }),
    );
  const was = prior ? timelineViewChoices(prior.body) : undefined;
  const guess = timelineViewDefaults(t);
  const progressFieldId =
    d.progressFieldId === undefined ? was?.progressFieldId : d.progressFieldId;
  const afterRelationId =
    d.afterRelationId === undefined ? was?.afterRelationId : d.afterRelationId;
  return draftTimelineViewRevision(
    t,
    d.label,
    {
      relationId: d.relationId ?? was?.relationId ?? guess.relationId ?? '',
      startFieldId:
        d.startFieldId ?? was?.startFieldId ?? guess.startFieldId ?? '',
      endFieldId: d.endFieldId ?? was?.endFieldId ?? guess.endFieldId ?? '',
      axis: was?.axis ?? { kind: 'companyBusinessCalendar' },
      factFieldIds: d.factFieldIds ?? was?.factFieldIds ?? [],
      ...(progressFieldId && { progressFieldId }),
      ...(afterRelationId && { afterRelationId }),
      ...((d.warnOverlap ?? !!was?.overlap) && { overlap: 'warn' as const }),
    },
    prior,
    d.lifecycle ?? 'active',
  );
}

export function applyTimelineViewRevision(
  authored: Row,
  patch: TimelineViewRevision,
  previous: readonly SingleCustomizationPatch[],
  check: BoardCheck,
): TimelineViewProblem | null {
  const source = authored as unknown as Catalog & { surfaces: Row[] };
  const { surfaceId, revisionId, predecessor, resultDigest, body } = patch;
  const Owner = labelOf(source, body.entityId);
  const current = source.surfaces.find((s) => s.surfaceId === surfaceId);
  const prior = current?.calendarResourceRows as
    { body: TimelineBody; revisionId: string } | undefined;
  if (
    previous.some(
      (p) =>
        p.kind === 'addTimelineViewRevision' && p.revisionId === revisionId,
    ) ||
    timelineDigest(body) !== resultDigest ||
    body.sources.length !== 1 ||
    body.sources[0]!.kind !== 'relatedInterval'
  )
    return { cause: 'revision', subject: revisionId };
  if (
    !surfaceId.startsWith(ns(body.listSurfaceId) + TIMELINE_VIEW_PREFIX) ||
    (current && (!prior || prior.body.listSurfaceId !== body.listSurfaceId)) ||
    (prior?.revisionId ?? null) !== predecessor ||
    (patch.lifecycle === 'retired' &&
      (!prior || timelineDigest(prior.body) !== resultDigest))
  )
    return { cause: 'identity', subject: surfaceId };
  const full = patch.lifecycle === 'active' && check !== 'identity';
  const link = body.sources[0]!.relationId;
  if (full && !active(source.relations?.find((r) => r.relationId === link)))
    return { cause: 'link', subject: link, words: { Owner } };
  if (full && check === 'authoring') {
    const t = timelineViewTargets(source).find(
      (x) => x.frame.listSurfaceId === body.listSurfaceId,
    );
    if (!t) return { cause: 'noList', subject: body.listSurfaceId };
    const built = timelineViewBodyFor(t, timelineViewChoices(body));
    if ('cause' in built) return built;
    if (timelineDigest(built) !== resultDigest)
      return { cause: 'revision', subject: revisionId, words: { Owner } };
  }
  if (!writeRowsSurface(source, patch, current))
    return { cause: 'noList', subject: body.listSurfaceId };
  if (full) {
    let problem: string | null;
    try {
      problem = timelineProblem(
        normalizeApplicationPackage(authored) as unknown as BoardSource,
        body,
      );
    } catch {
      problem = surfaceId;
    }
    if (problem) return { cause: 'compile', subject: problem };
  }
  return null;
}
