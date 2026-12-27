import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  CanonicalIdSchema,
  SurfaceTimelineSchema,
  TimelineBodySchema,
  derivedStateFieldId,
  normalizeApplicationPackage,
  resourcePlanOf,
  selectedFieldIds,
  timelineDigest,
  timelineProblem,
  workPlansOf,
  type BoardSource,
  type PlannedWorkSource,
  type TimelineBody,
} from '@north-star/canonical-model';
import { collectionOffer, type BoardCheck } from './board-revision.js';
import { bookingDiary, writeRowsSurface } from './resource-rows-revision.js';
import {
  linksOf,
  type Catalog,
  type TimelineViewLink,
} from './timeline-view-revision.js';
import type { SingleCustomizationPatch } from './patch.js';

/**
 * SHOP-PLAN-1: the work of a record type planned day by day on the machine or
 * person its link names. The change names fields, one or two links and what
 * each stage means; it mints no query, permission, operation or column.
 */
const id: z.ZodType<string, string> = CanonicalIdSchema;
export const WORK_PLAN_PREFIX = ':surface.custom_work_plan_';
export const WorkPlanPatch = SurfaceTimelineSchema.extend({
  kind: z.literal('addWorkPlan'),
  schemaVersion: z.literal('v6'),
  version: z.literal(1),
  surfaceId: CanonicalIdSchema,
  label: z.string().trim().min(1).max(240),
  lifecycle: z.enum(['active', 'retired']),
});
export type WorkPlanRevision = z.infer<typeof WorkPlanPatch>;

export const WORK_PHASES = ['quoted', 'agreed', 'started', 'done'] as const;
const stages = z.strictObject({
  quoted: z.array(id).max(64).optional(),
  agreed: z.array(id).max(64).optional(),
  started: z.array(id).max(64).optional(),
  done: z.array(id).max(64).optional(),
});
/** The optional choices of a plan, each a field or link of the listed offer. */
export const WORK_PLAN_OPTIONS = [
  'afterRelationId',
  'withRelationId',
  'earliestFieldId',
  'fixedFieldId',
  'dueFieldId',
  'priorityFieldId',
  'sinceFieldId',
  'resourceHoursFieldId',
] as const;
const optional = z.string().max(240).optional();
/** What the Customize form and the AI drafter both submit. */
export const WorkPlanDraft = z.strictObject({
  kind: z.literal('addWorkPlan'),
  label: z.string().trim().min(1).max(240),
  /** An existing plan, to change or remove it. */
  surface: id.optional(),
  entity: id.optional(),
  relationId: optional,
  neededFieldId: optional,
  afterRelationId: optional,
  withRelationId: optional,
  earliestFieldId: optional,
  fixedFieldId: optional,
  dueFieldId: optional,
  priorityFieldId: optional,
  sinceFieldId: optional,
  resourceHoursFieldId: optional,
  stages: stages.optional(),
  lifecycle: z.enum(['active', 'retired']).optional(),
});
export type WorkPlanDraftInput = z.input<typeof WorkPlanDraft>;

export const WORK_PLAN_REFUSALS = {
  revision:
    'This work plan was drafted against an older version; draft it again.',
  identity: 'The work plan’s identity or predecessor has changed.',
  noType:
    'Choose a record type with a List, stages, a number field for its hours and a single link to a machine or person.',
  link: 'Choose the link from {Owner} to the machine or person that does the work.',
  hours:
    '{Resource} has no working hours yet. Set its working days and hours first, under bookings, as the plan of {Resource}.',
  diary:
    'The bookings of {Resource} cannot be read here, so booked time would look free. Publish its booking role again with booking buttons first.',
  field: 'Choose a listed field for {what}.',
  links:
    'Choose two different links: one for what it waits for, one for what it starts together with.',
  stages:
    'Give each stage one meaning at most, with at least one stage that means done and one that means agreed or started.',
  second: '{Owner} already has a work plan. Change that one.',
  compile: 'The work plan does not fit the published app: {subject}.',
} as const;
export type WorkPlanRefusal = keyof typeof WORK_PLAN_REFUSALS;
export interface WorkPlanProblem {
  readonly cause: WorkPlanRefusal;
  readonly subject: string;
  readonly words?: Readonly<Record<string, string>>;
}
/** One sentence with the blocking ID appended, as every view's refusal. */
export function workPlanMessage(problem: WorkPlanProblem): string {
  let text: string = WORK_PLAN_REFUSALS[problem.cause];
  for (const [key, value] of Object.entries({
    subject: problem.subject,
    ...problem.words,
  }))
    text = text.replaceAll('{' + key + '}', value);
  return text + ' (' + problem.subject + ')';
}

type Row = Record<string, unknown>;
const ns = (anyId: string) => anyId.split(':')[0]!;
const target = (value: unknown) =>
  (value as { targetId?: string } | undefined)?.targetId;
const active = (row: Row | undefined): row is Row =>
  !!row && row.lifecycle !== 'retired';
const labelOf = (source: Catalog, entityId: string) =>
  String(
    source.entities?.find((e) => e.entityId === entityId)?.label ?? entityId,
  );
interface Choice {
  readonly id: string;
  readonly label: string;
}
export interface WorkPlanOffer {
  readonly frame: Omit<TimelineBody, 'version' | 'sources' | 'axis' | 'facts'>;
  readonly entityId: string;
  readonly label: string;
  readonly listLabel: string;
  readonly machineId: string;
  readonly stages: readonly Choice[];
  /** Number fields that can say how many hours. */
  readonly hours: readonly Choice[];
  readonly dates: readonly Choice[];
  readonly numbers: readonly Choice[];
  /** Single links to its own type. */
  readonly waits: readonly Choice[];
  readonly links: readonly {
    readonly id: string;
    readonly label: string;
    readonly resourceLabel: string;
    readonly row: TimelineViewLink['row'];
    /** The diary booked time is taken from; null when there is none yet. */
    readonly windowQueryId: string | null;
    /** The working hours found, such as `08:00 to 16:00`. */
    readonly found: string | null;
    /** False: the resource type has no working hours to plan with yet. */
    readonly hasHours: boolean;
    readonly hours: readonly Choice[];
  }[];
  /** The type records time, so hours done come from its clock. */
  readonly clocked: boolean;
  readonly plan: {
    readonly surfaceId: string;
    readonly revisionId: string;
    readonly label: string;
    readonly lifecycle: string;
    readonly body: TimelineBody;
  } | null;
}
/** Fields of `entityId` of these kinds, only those `among` when given. */
function fieldsOf(
  source: Catalog,
  entityId: string,
  kinds: readonly string[],
  among?: readonly string[],
): Choice[] {
  return (source.fields ?? [])
    .filter(
      (f) =>
        active(f) &&
        target(f.entity) === entityId &&
        kinds.includes(String((f.fieldType as Row | undefined)?.kind)) &&
        (!among || among.includes(String(f.fieldId))),
    )
    .map((f) => ({ id: String(f.fieldId), label: String(f.label) }));
}
const HOURS = ['exactDecimalFieldType', 'integerFieldType'] as const;

/** The type's plan, a live one before a retired one. */
function planOf(source: Catalog, entityId: string): WorkPlanOffer['plan'] {
  const plans = source.surfaces.flatMap((s) => {
    const rows = s.calendarResourceRows as
      { body: TimelineBody; revisionId: string } | undefined;
    return rows?.body.entityId === entityId &&
      rows.body.sources[0]?.kind === 'plannedWork'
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
  return plans.find((p) => p.lifecycle !== 'retired') ?? plans.at(-1) ?? null;
}

/** Every record type a work plan can be made for, with what it may name. */
export function workPlanOffers(
  definition: Readonly<Record<string, unknown>>,
): WorkPlanOffer[] {
  const source = definition as unknown as Catalog;
  const seen = new Set<string>();
  return source.surfaces.flatMap((s): WorkPlanOffer[] => {
    const offer = s.list ? collectionOffer(source, String(s.surfaceId)) : null;
    if (!offer) return [];
    const { frame } = offer;
    const { entityId } = frame;
    if (seen.has(entityId)) return [];
    const machine = (source as BoardSource).stateMachines?.find(
      (m) => target(m.entity) === entityId && active(m),
    );
    const record = source.queries.find((q) => q.queryId === frame.getQueryId);
    const reads = record ? selectedFieldIds(record) : [];
    const plan = planOf(source, entityId);
    if (!machine) return [];
    const machineId = String(machine.machineId);
    const links = linksOf(source, entityId, frame.listSurfaceId).map((l) => {
      const calendar = resourcePlanOf(
        (source as BoardSource).operations,
        l.rowEntity,
      )?.calendar;
      const diary = bookingDiary(source, l.rowEntity, entityId);
      return {
        id: l.relationId,
        label: l.label,
        resourceLabel: l.rowLabel,
        row: diary?.row ?? l.row,
        windowQueryId: diary?.queryId ?? null,
        found: calendar ? `${calendar.from} to ${calendar.to}` : null,
        hasHours: !!calendar,
        hours: fieldsOf(source, l.rowEntity, HOURS),
      };
    });
    const hours = fieldsOf(source, entityId, HOURS, reads);
    if (
      (!links.length ||
        !hours.length ||
        !reads.includes(derivedStateFieldId(machineId))) &&
      !plan
    )
      return [];
    seen.add(entityId);
    return [
      {
        frame,
        entityId,
        label: labelOf(source, entityId),
        listLabel: offer.listLabel,
        machineId,
        stages: ((machine.states ?? []) as Row[]).filter(active).map((x) => ({
          id: String(x.stateId),
          label: String(x.label ?? x.stateId),
        })),
        hours,
        dates: fieldsOf(source, entityId, ['dateFieldType'], reads),
        numbers: fieldsOf(source, entityId, ['integerFieldType'], reads),
        waits: (source.relations ?? [])
          .filter(
            (r) =>
              active(r) &&
              r.cardinality === 'manyToOne' &&
              target(r.sourceEntity) === entityId &&
              target(r.targetEntity) === entityId,
          )
          .map((r) => ({
            id: String(r.relationId),
            label: String(
              offer.list.columns.find((c) => c.field === r.relationId)?.label ??
                r.label ??
                r.relationId,
            ),
          })),
        links,
        clocked: ((source as BoardSource).operations ?? []).some(
          (op) =>
            active(op) &&
            (op.timeClock as Row | undefined)?.entityId === entityId,
        ),
        plan,
      },
    ];
  });
}

/** The choices of a saved plan, as the form and the drafter name them. */
export function workPlanChoices(body: TimelineBody) {
  const s = body.sources[0];
  if (s?.kind !== 'plannedWork') throw new Error('Not a work plan.');
  const { quoted, agreed, started, done } = s.stages;
  return {
    relationId: s.relationId,
    neededFieldId: s.neededFieldId,
    ...Object.fromEntries(
      WORK_PLAN_OPTIONS.flatMap((key) => (s[key] ? [[key, s[key]]] : [])),
    ),
    stages: { quoted, agreed, started, done },
  } as Omit<WorkPlanDraftInput, 'kind' | 'label'> & {
    stages: Record<(typeof WORK_PHASES)[number], string[]>;
  };
}

function bodyFor(
  offer: WorkPlanOffer,
  draft: Omit<WorkPlanDraftInput, 'kind' | 'label'>,
): TimelineBody | WorkPlanProblem {
  const Owner = offer.label;
  const link = offer.links.find((l) => l.id === draft.relationId);
  if (!link)
    return {
      cause: 'link',
      subject: draft.relationId || offer.entityId,
      words: { Owner },
    };
  if (!link.hasHours)
    return {
      cause: 'hours',
      subject: link.row.resourceEntityId,
      words: { Resource: link.resourceLabel },
    };
  if (!link.windowQueryId)
    return {
      cause: 'diary',
      subject: link.row.resourceEntityId,
      words: { Resource: link.resourceLabel },
    };
  const listed: Record<string, readonly [readonly Choice[], string]> = {
    neededFieldId: [offer.hours, 'the hours it needs'],
    afterRelationId: [offer.waits, 'what it waits for'],
    withRelationId: [offer.waits, 'what it starts together with'],
    earliestFieldId: [offer.dates, 'the earliest date'],
    fixedFieldId: [offer.dates, 'the fixed date'],
    dueFieldId: [offer.dates, 'the due date'],
    priorityFieldId: [offer.numbers, 'the priority'],
    sinceFieldId: [offer.dates, 'the date its age is counted from'],
    resourceHoursFieldId: [link.hours, 'the hours a day'],
  };
  const chosen: Record<string, string> = {};
  for (const [key, [choices, what]] of Object.entries(listed)) {
    const value = draft[key as keyof typeof draft] as string | undefined;
    if (!value && key !== 'neededFieldId') continue;
    if (!choices.some((c) => c.id === value))
      return {
        cause: 'field',
        subject: value || offer.entityId,
        words: { what },
      };
    chosen[key] = value!;
  }
  if (chosen.withRelationId && chosen.withRelationId === chosen.afterRelationId)
    return { cause: 'links', subject: chosen.withRelationId };
  const meaning = (phase: (typeof WORK_PHASES)[number]) => [
    ...(draft.stages?.[phase] ?? []),
  ];
  const all = WORK_PHASES.flatMap(meaning);
  if (
    new Set(all).size !== all.length ||
    all.some((s) => !offer.stages.some((x) => x.id === s)) ||
    !meaning('done').length ||
    meaning('agreed').length + meaning('started').length === 0
  )
    return { cause: 'stages', subject: offer.machineId };
  return TimelineBodySchema.parse({
    ...offer.frame,
    version: 1,
    sources: [
      {
        ...link.row,
        kind: 'plannedWork',
        version: 1,
        relationId: link.id,
        windowQueryId: link.windowQueryId,
        ...chosen,
        stages: {
          machineId: offer.machineId,
          quoted: meaning('quoted'),
          agreed: meaning('agreed'),
          started: meaning('started'),
          done: meaning('done'),
        },
      },
    ],
    axis: { kind: 'companyBusinessCalendar' },
    facts: [],
  });
}

/** The one builder of the member: the form and the drafter both end here. */
export function draftWorkPlan(
  offers: readonly WorkPlanOffer[],
  input: unknown,
): WorkPlanRevision {
  const d = WorkPlanDraft.parse(input);
  const offer = offers.find((o) =>
    d.surface ? o.plan?.surfaceId === d.surface : o.entityId === d.entity,
  );
  if (!offer)
    throw new Error(
      workPlanMessage({
        cause: 'noType',
        subject: d.surface ?? d.entity ?? '—',
      }),
    );
  const prior = offer.plan;
  // A live plan is only ever changed by naming it, never by making another.
  if (!d.surface && prior && prior.lifecycle !== 'retired')
    throw new Error(
      workPlanMessage({
        cause: 'second',
        subject: prior.surfaceId,
        words: { Owner: offer.label },
      }),
    );
  let body: TimelineBody;
  if (d.lifecycle === 'retired') {
    if (!d.surface || !prior)
      throw new Error('Choose an existing work plan to remove.');
    body = prior.body;
  } else {
    // Naming a plan changes what is said and keeps the rest; an empty
    // choice takes an optional one off.
    const was = d.surface && prior ? workPlanChoices(prior.body) : {};
    const said = Object.fromEntries(
      Object.entries(d).filter(([, value]) => value !== undefined),
    );
    const built = bodyFor(offer, { ...was, ...said });
    if ('cause' in built) throw new Error(workPlanMessage(built));
    body = built;
  }
  return WorkPlanPatch.parse({
    kind: 'addWorkPlan',
    schemaVersion: 'v6',
    version: 1,
    surfaceId:
      (d.surface ? prior?.surfaceId : undefined) ??
      ns(offer.frame.listSurfaceId) + WORK_PLAN_PREFIX + randomUUID(),
    revisionId: randomUUID(),
    predecessor: d.surface ? (prior?.revisionId ?? null) : null,
    body,
    resultDigest: timelineDigest(body),
    label: d.label,
    lifecycle: d.lifecycle ?? 'active',
  });
}

export function applyWorkPlanRevision(
  authored: Row,
  patch: WorkPlanRevision,
  previous: readonly SingleCustomizationPatch[],
  check: BoardCheck,
): WorkPlanProblem | null {
  const source = authored as unknown as Catalog & { surfaces: Row[] };
  const { surfaceId, revisionId, predecessor, resultDigest, body } = patch;
  const Owner = labelOf(source, body.entityId);
  const planned = body.sources[0];
  const current = source.surfaces.find((s) => s.surfaceId === surfaceId);
  const prior = current?.calendarResourceRows as
    { body: TimelineBody; revisionId: string } | undefined;
  if (
    previous.some(
      (p) => p.kind === 'addWorkPlan' && p.revisionId === revisionId,
    ) ||
    timelineDigest(body) !== resultDigest ||
    planned?.kind !== 'plannedWork' ||
    body.facts.length
  )
    return { cause: 'revision', subject: revisionId };
  if (
    !surfaceId.startsWith(ns(body.listSurfaceId) + WORK_PLAN_PREFIX) ||
    (current && prior?.body.entityId !== body.entityId) ||
    (prior?.revisionId ?? null) !== predecessor ||
    (patch.lifecycle === 'retired' &&
      (!prior || timelineDigest(prior.body) !== resultDigest))
  )
    return { cause: 'identity', subject: surfaceId };
  const full = patch.lifecycle === 'active' && check !== 'identity';
  if (full) {
    const other = workPlansOf(source.surfaces).find(
      (p) => p.body.entityId === body.entityId && p.surfaceId !== surfaceId,
    );
    if (other)
      return { cause: 'second', subject: other.surfaceId, words: { Owner } };
    if (
      !active(
        source.relations?.find((r) => r.relationId === planned.relationId),
      )
    )
      return { cause: 'link', subject: planned.relationId, words: { Owner } };
    if (
      !resourcePlanOf(
        (source as BoardSource).operations,
        planned.resourceEntityId,
      )?.calendar
    )
      return {
        cause: 'hours',
        subject: planned.resourceEntityId,
        words: { Resource: labelOf(source, planned.resourceEntityId) },
      };
  }
  if (full && check === 'authoring') {
    const offer = workPlanOffers(authored).find(
      (o) => o.entityId === body.entityId,
    );
    if (!offer) return { cause: 'noType', subject: body.entityId };
    const built = bodyFor(offer, workPlanChoices(body));
    if ('cause' in built) return built;
    if (timelineDigest(built) !== resultDigest)
      return { cause: 'revision', subject: revisionId };
  }
  if (full) {
    const diary = bookingDiary(source, planned.resourceEntityId, body.entityId);
    if (!diary || diary.ensure() !== null)
      return {
        cause: 'diary',
        subject: planned.windowQueryId,
        words: { Resource: labelOf(source, planned.resourceEntityId) },
      };
  }
  if (!writeRowsSurface(source, patch, current))
    return { cause: 'noType', subject: body.listSurfaceId };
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

/**
 * What the plan does, for the author's preview and the approver alike: every
 * choice by its own name, what is left out, and what the plan does not know.
 */
export function workPlanSentences(
  definition: Readonly<Record<string, unknown>>,
  body: TimelineBody,
): string[] {
  const source = definition as unknown as Catalog;
  const s = body.sources[0] as PlannedWorkSource;
  const Owner = labelOf(source, body.entityId);
  const Resource = labelOf(source, s.resourceEntityId);
  const name = (fieldId: string) =>
    '“' +
    String(
      source.fields?.find((f) => f.fieldId === fieldId)?.label ?? fieldId,
    ) +
    '”';
  const columns =
    (
      source.surfaces.find((x) => x.surfaceId === body.listSurfaceId)?.list as
        { columns?: { field?: string; label?: string }[] } | undefined
    )?.columns ?? [];
  const link = (relationId: string, fallback: string) =>
    '“' +
    (columns.find((c) => c.field === relationId)?.label ??
      String(
        source.relations?.find((r) => r.relationId === relationId)?.label ??
          fallback,
      )) +
    '”';
  const machine = (source as BoardSource).stateMachines?.find(
    (m) => m.machineId === s.stages.machineId,
  );
  const states = ((machine?.states ?? []) as Row[]).filter(active);
  const stage = (stateId: string) =>
    String(states.find((x) => x.stateId === stateId)?.label ?? stateId);
  const listed = WORK_PHASES.flatMap((phase) => s.stages[phase]);
  const left = states
    .map((x) => String(x.stateId))
    .filter((x) => !listed.includes(x));
  const clocked = ((source as BoardSource).operations ?? []).some(
    (op) =>
      active(op) &&
      (op.timeClock as Row | undefined)?.entityId === body.entityId,
  );
  const order = [
    'started work',
    ...(s.stages.quoted.length ? ['agreed before quoted'] : []),
    ...(s.fixedFieldId ? [`work with a ${name(s.fixedFieldId)}`] : []),
    ...(s.priorityFieldId ? [`${name(s.priorityFieldId)} (1 first)`] : []),
    ...(s.dueFieldId ? [`the nearest ${name(s.dueFieldId)}`] : []),
    ...(s.sinceFieldId ? [`the oldest ${name(s.sinceFieldId)}`] : []),
    'name',
  ];
  return [
    `Each ${Owner} takes the hours in ${name(s.neededFieldId)}, day by day, on the ${Resource} in ${link(s.relationId, Resource)}.`,
    clocked
      ? `Hours clocked on the ${Owner} are taken off, those of a running clock up to now; hours clocked on its lines are not. A person who may not see its time sees the plan with the full hours, and the page says so.`
      : `${Owner} records no time, so no hours are taken off until it is done.`,
    `The hours of a day, days off and how many at once come from the working hours of ${Resource}` +
      (s.resourceHoursFieldId
        ? `; ${name(s.resourceHoursFieldId)} on a ${Resource} lowers them where it is filled in.`
        : '.'),
    `Order: ${order.join(', then ')}.` +
      (s.stages.quoted.length
        ? ' A quote never moves agreed work, also when it has a day of its own; only agreed work that itself waits for a quote starts after it.'
        : ''),
    ...(s.afterRelationId
      ? [
          `Work with a ${link(s.afterRelationId, Owner)} starts after that ${Owner} ends: the same day only on the same ${Resource}, otherwise the next day.`,
        ]
      : []),
    ...(s.withRelationId
      ? [
          `Work with a ${link(s.withRelationId, Owner)} starts at the same moment as that ${Owner}, each on its own ${Resource}: where one of them has no free hours, both wait, and the page says for which one. They take the turn of whichever comes first. Work that has started or is done holds nobody, a booking is not moved, and a quote never holds agreed work.`,
        ]
      : []),
    ...(s.earliestFieldId
      ? [
          `Nothing starts before its ${name(s.earliestFieldId)}, also beside an earlier fixed date; only work that has started and its own booking stand where they are, and the page says so.`,
        ]
      : []),
    'Stages: ' +
      WORK_PHASES.filter((phase) => s.stages[phase].length)
        .map((phase) => `${phase}: ${s.stages[phase].map(stage).join(', ')}`)
        .join('; ') +
      '.' +
      (left.length ? ` Not in the plan: ${left.map(stage).join(', ')}.` : ''),
    `Booked time of a ${Resource} is taken off; a ${Owner}'s own booking of it is its fixed time and counts once. A ${Resource} that cannot be booked now, such as one that is down, gets no work.`,
    `Work a person may not read still takes its hours and shows only as “Other work”, one sum a day. A person who may not see when a ${Resource} is free gets no plan.`,
    'Every kind of work planned on the same machine or person is placed in one order, so priority 1 of one is equal to priority 1 of another.',
    'It is worked out each time the page opens. It stores and changes nothing and adds no permissions.',
  ];
}
