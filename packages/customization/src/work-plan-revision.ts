import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  CanonicalIdSchema,
  SurfaceTimelineSchema,
  datesHeldElsewhere,
  planPlaces,
  stagesOpenForEdit,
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
  type PlanPlace,
  type PlanSays,
  type TimelineBody,
} from '@north-star/canonical-model';
import { collectionOffer, type BoardCheck } from './board-revision.js';
import {
  bookingDiary,
  takeOffDiaries,
  writeRowsSurface,
} from './resource-rows-revision.js';
import {
  linksOf,
  type Catalog,
  type TimelineViewLink,
} from './timeline-view-revision.js';
import { relationLabels } from './relation-labels.js';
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
  'intoRelationId',
  'earliestFieldId',
  'fixedFieldId',
  'dueFieldId',
  'priorityFieldId',
  'sinceFieldId',
  'resourceHoursFieldId',
  'startFieldId',
  'endFieldId',
] as const;
/** SHOP-PLAN-2: how many machines or people beside the first one. */
export const WORK_PLAN_ALSO = 5;
const optional = z.string().max(240).optional();
/** SHOP-PLAN-3: whether the work stands there after its end, for how many hours
 * (else the time that must pass after it) and on how many places (else one). */
const standing = {
  standsHow: z.enum(['', 'also', 'only']).optional(),
  standsHoursFieldId: optional,
  standsPlacesFieldId: optional,
};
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
  /** SHOP-PLAN-3: the listed link of a list on the work, whose rows name what
   * it waits for; and the link that says what this work goes into. */
  afterRowsRelationId: optional,
  intoRelationId: optional,
  /** Hours that must pass after it; within how many what follows must start;
   * and the date and time both count from once it is done. */
  passHoursFieldId: optional,
  passWithinFieldId: optional,
  passSinceFieldId: optional,
  earliestFieldId: optional,
  fixedFieldId: optional,
  dueFieldId: optional,
  priorityFieldId: optional,
  sinceFieldId: optional,
  resourceHoursFieldId: optional,
  startFieldId: optional,
  endFieldId: optional,
  /** SHOP-PLAN-2: a listed `says` of the machine or person: the plan chooses
   * one of them where nobody is chosen. */
  anyOf: optional,
  ...standing,
  /** What each piece needs beside it, all at the same time; empty: nothing. */
  also: z
    .array(
      z.strictObject({
        relationId: id,
        hoursFieldId: optional,
        anyOf: optional,
        resourceHoursFieldId: optional,
        ...standing,
      }),
    )
    .max(WORK_PLAN_ALSO)
    .optional(),
  clockedBy: z.enum(['', 'first', 'also', 'all']).optional(),
  /** `all`, or a listed `says` of the work: it is not cut by a shift's end. */
  whole: optional,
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
  passing:
    'Choose the hours that must pass after it first: the hours within which what follows must start, and the date and time they count from, belong to it.',
  standsFirst:
    'The machine or person that does the work is needed for the work. Choose “With it and after it” there, or another place for only after it.',
  standsOnly:
    'A place that is needed only after the work takes no hours from its start and no hours a day of its own. Say how long the work stands there instead.',
  standsHow:
    'Choose how long the work stands at {Link}: a number of hours of its own, or the hours that must pass after it.',
  into: 'Choose another link for what it goes into: this one already says what it waits for or starts together with.',
  stages:
    'Give each stage one meaning at most, with at least one stage that means done and one that means agreed or started.',
  places:
    'Choose each link once: one for the first machine or person, one for each further one, and others for what it waits for or starts together with.',
  anyHours:
    'Choose the hours for {Link}: where the plan chooses who does it, the hours say on each {Owner} whether anybody is needed.',
  written:
    'The planned start and end need two dates of their own: not one the plan reads itself, and not one by which an amount, an invoice, a booking or another rule goes.',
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
interface SaysChoice extends Choice {
  readonly says: PlanSays;
}
interface RowsChoice extends Choice {
  readonly rows: NonNullable<PlannedWorkSource['afterRows']>;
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
  /** Dates with a time. */
  readonly moments: readonly Choice[];
  /** SHOP-PLAN-2: dates the plan may write, for nothing else uses them. */
  readonly written: readonly Choice[];
  /** What a record of it can say: a yes/no, or one option of a choice. */
  readonly says: readonly SaysChoice[];
  readonly numbers: readonly Choice[];
  /** Single links to its own type. */
  readonly waits: readonly Choice[];
  /** SHOP-PLAN-3: lists on the work whose rows link to its own type. */
  readonly lists: readonly RowsChoice[];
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
    /** What the machine or person can say of itself, such as "Can weld". */
    readonly says: readonly SaysChoice[];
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
/** Every yes/no and every option of a choice among the fields a read shows. */
function saysOf(
  source: Catalog,
  entityId: string,
  among: readonly string[],
): SaysChoice[] {
  return fieldsOf(
    source,
    entityId,
    ['booleanFieldType', 'enumFieldType'],
    among,
  ).flatMap(({ id: fieldId, label }): SaysChoice[] => {
    const type = source.fields!.find((f) => f.fieldId === fieldId)!
      .fieldType as Row;
    return type.kind === 'booleanFieldType'
      ? [{ id: fieldId, label: `${label}: yes`, says: { fieldId } }]
      : ((type.options ?? []) as Row[])
          .filter((o) => o.lifecycle !== 'retired')
          .map((o) => {
            const optionId = String(o.optionId);
            return {
              id: optionId,
              label: `${label}: ${String(o.label ?? optionId)}`,
              says: { fieldId, optionId },
            };
          });
  });
}
/** Every link back to the type in a list that stands on it. */
function listsOf(source: Catalog, entityId: string): RowsChoice[] {
  const links = (source.relations ?? []).filter(
    (r) =>
      active(r) &&
      r.cardinality === 'manyToOne' &&
      target(r.targetEntity) === entityId &&
      target(r.sourceEntity) !== entityId,
  );
  const found = links.flatMap((r) => {
    const rows = target(r.sourceEntity)!;
    const parent = links.find(
      (p) =>
        p.ownership === 'parentScopedChild' && target(p.sourceEntity) === rows,
    );
    const get = source.queries.find(
      (q) =>
        q.lifecycle !== 'retired' &&
        q.queryType === 'get' &&
        !q.readModel &&
        target(q.sourceEntity) === rows,
    );
    return parent && get && r.ownership === 'reference'
      ? [
          {
            entityId: rows,
            getQueryId: String(get.queryId),
            rowRelationId: String(parent.relationId),
            afterRelationId: String(r.relationId),
          },
        ]
      : [];
  });
  if (!found.length) return [];
  const label = relationLabels(source);
  return found.map((rows) => ({
    id: rows.afterRelationId,
    label: `${labelOf(source, rows.entityId)}: ${label(rows.afterRelationId)}`,
    rows,
  }));
}
const saysId = (says: PlanSays) => says.optionId ?? says.fieldId;
/** The choices of a place where the work stands afterwards, as they are drafted. */
const standsChoice = (stands: PlanPlace['stands']) =>
  stands
    ? {
        standsHow: stands.how,
        ...(stands.hoursFieldId && { standsHoursFieldId: stands.hoursFieldId }),
        ...(stands.placesFieldId && {
          standsPlacesFieldId: stands.placesFieldId,
        }),
      }
    : {};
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

const selectedIn = (source: Catalog, queryId: string): readonly string[] => {
  const query = source.queries.find((q) => q.queryId === queryId);
  return query ? selectedFieldIds(query) : [];
};

/** Every record type a work plan can be made for, with what it may name. */
export function workPlanOffers(
  definition: Readonly<Record<string, unknown>>,
): WorkPlanOffer[] {
  const source = definition as unknown as Catalog;
  const seen = new Set<string>();
  let held: ReadonlySet<string> | undefined;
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
        says: saysOf(
          source,
          l.rowEntity,
          selectedIn(source, (diary?.row ?? l.row).resourceGetQueryId),
        ),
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
    const dates = fieldsOf(source, entityId, ['dateFieldType'], reads);
    held ??= datesHeldElsewhere(source);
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
        dates,
        moments: fieldsOf(source, entityId, ['dateTimeFieldType'], reads),
        written: dates.filter((d) => !held!.has(d.id)),
        says: saysOf(source, entityId, reads),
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
                relationLabels(source)(String(r.relationId)),
            ),
          })),
        lists: listsOf(source, entityId),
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
    ...(s.afterRows && { afterRowsRelationId: s.afterRows.afterRelationId }),
    ...(s.passing && {
      passHoursFieldId: s.passing.hoursFieldId,
      ...(s.passing.withinFieldId && {
        passWithinFieldId: s.passing.withinFieldId,
      }),
      ...(s.passing.sinceFieldId && {
        passSinceFieldId: s.passing.sinceFieldId,
      }),
    }),
    ...(s.anyOf && { anyOf: saysId(s.anyOf) }),
    ...standsChoice(s.stands),
    ...(s.also && {
      also: s.also.map((p) => ({
        relationId: p.relationId,
        ...(p.hoursFieldId && { hoursFieldId: p.hoursFieldId }),
        ...(p.anyOf && { anyOf: saysId(p.anyOf) }),
        ...(p.resourceHoursFieldId && {
          resourceHoursFieldId: p.resourceHoursFieldId,
        }),
        ...standsChoice(p.stands),
      })),
    }),
    ...(s.clockedBy && { clockedBy: s.clockedBy }),
    ...(s.whole && { whole: s.whole === 'all' ? 'all' : saysId(s.whole) }),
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
  const place = (
    relationId: string | undefined,
  ):
    | (WorkPlanOffer['links'][number] & { windowQueryId: string })
    | WorkPlanProblem => {
    const link = offer.links.find((l) => l.id === relationId);
    if (!link)
      return {
        cause: 'link',
        subject: relationId || offer.entityId,
        words: { Owner },
      };
    const { windowQueryId } = link;
    if (!link.hasHours || !windowQueryId)
      return {
        cause: link.hasHours ? 'diary' : 'hours',
        subject: link.row.resourceEntityId,
        words: { Resource: link.resourceLabel },
      };
    return { ...link, windowQueryId };
  };
  const link = place(draft.relationId);
  if ('cause' in link) return link;
  const listed: Record<string, readonly [readonly Choice[], string]> = {
    neededFieldId: [offer.hours, 'the hours it needs'],
    afterRelationId: [offer.waits, 'what it waits for'],
    withRelationId: [offer.waits, 'what it starts together with'],
    intoRelationId: [offer.waits, 'what it goes into'],
    earliestFieldId: [offer.dates, 'the earliest date'],
    fixedFieldId: [offer.dates, 'the fixed date'],
    dueFieldId: [offer.dates, 'the due date'],
    priorityFieldId: [offer.numbers, 'the priority'],
    sinceFieldId: [offer.dates, 'the date its age is counted from'],
    resourceHoursFieldId: [link.hours, 'the hours a day'],
    startFieldId: [offer.dates, 'the planned start'],
    endFieldId: [offer.dates, 'the planned end'],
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
  if (
    chosen.intoRelationId &&
    [chosen.afterRelationId, chosen.withRelationId].includes(
      chosen.intoRelationId,
    )
  )
    return { cause: 'into', subject: chosen.intoRelationId };
  const list = offer.lists.find((l) => l.id === draft.afterRowsRelationId);
  if (draft.afterRowsRelationId && !list)
    return {
      cause: 'field',
      subject: draft.afterRowsRelationId,
      words: { what: 'the list of what it waits for' },
    };
  const passing: Record<string, string> = {};
  for (const [key, value, choices, what] of [
    [
      'hoursFieldId',
      draft.passHoursFieldId,
      offer.hours,
      'the hours that must pass after it',
    ],
    [
      'withinFieldId',
      draft.passWithinFieldId,
      offer.hours,
      'the hours within which what follows must start',
    ],
    [
      'sinceFieldId',
      draft.passSinceFieldId,
      offer.moments,
      'the date and time its hours count from',
    ],
  ] as const) {
    if (!value) continue;
    if (!choices.some((c) => c.id === value))
      return { cause: 'field', subject: value, words: { what } };
    passing[key] = value;
  }
  if (Object.keys(passing).length && !passing.hoursFieldId)
    return { cause: 'passing', subject: offer.entityId };
  const written = [chosen.startFieldId, chosen.endFieldId].filter(
    (fieldId) => fieldId !== undefined,
  );
  const read = [
    'earliestFieldId',
    'fixedFieldId',
    'dueFieldId',
    'sinceFieldId',
  ];
  const taken = written.find(
    (fieldId, n) =>
      written.indexOf(fieldId) !== n ||
      read.some((key) => chosen[key] === fieldId) ||
      !offer.written.some((d) => d.id === fieldId),
  );
  if (taken) return { cause: 'written', subject: taken };
  const wrong = (what: string, subject = offer.entityId): WorkPlanProblem => ({
    cause: 'field',
    subject,
    words: { what },
  });
  const saysIn = (choices: readonly SaysChoice[], value: string | undefined) =>
    value ? (choices.find((c) => c.id === value)?.says ?? null) : undefined;
  const anyOf = saysIn(link.says, draft.anyOf);
  if (anyOf === null) return wrong('who can do it', draft.anyOf);
  const whole = draft.whole === 'all' ? 'all' : saysIn(offer.says, draft.whole);
  if (whole === null) return wrong('what is not cut', draft.whole);
  const standsAt = (
    one: {
      readonly standsHow?: string | undefined;
      readonly standsHoursFieldId?: string | undefined;
      readonly standsPlacesFieldId?: string | undefined;
    },
    label: string,
    subject: string,
  ): PlanPlace['stands'] | WorkPlanProblem | null => {
    const { standsHow: how } = one;
    if (!how) return null;
    const [hoursId, placesId] = [
      one.standsHoursFieldId,
      one.standsPlacesFieldId,
    ];
    if (hoursId && !offer.hours.some((c) => c.id === hoursId))
      return wrong(`the hours the work stands at ${label}`, hoursId);
    if (placesId && !offer.numbers.some((c) => c.id === placesId))
      return wrong(`the places it takes at ${label}`, placesId);
    if (!hoursId && !passing.hoursFieldId)
      return { cause: 'standsHow', subject, words: { Link: `“${label}”` } };
    return {
      how: how as 'also' | 'only',
      ...(hoursId && { hoursFieldId: hoursId }),
      ...(placesId && { placesFieldId: placesId }),
    };
  };
  const stands = standsAt(draft, link.label, link.id);
  if (stands && 'cause' in stands) return stands;
  if (stands?.how === 'only') return { cause: 'standsFirst', subject: link.id };
  const also: NonNullable<PlannedWorkSource['also']> = [];
  for (const one of draft.also ?? []) {
    const further = place(one.relationId);
    if ('cause' in further) return further;
    const can = saysIn(further.says, one.anyOf);
    if (can === null) return wrong('who can do it', one.anyOf);
    if (one.hoursFieldId && !offer.hours.some((c) => c.id === one.hoursFieldId))
      return wrong(`the hours of ${further.label}`, one.hoursFieldId);
    if (
      one.resourceHoursFieldId &&
      !further.hours.some((c) => c.id === one.resourceHoursFieldId)
    )
      return wrong('the hours a day', one.resourceHoursFieldId);
    const after = standsAt(one, further.label, further.id);
    if (after && 'cause' in after) return after;
    const only = after?.how === 'only';
    if (only && (one.hoursFieldId || one.resourceHoursFieldId))
      return { cause: 'standsOnly', subject: further.id };
    if (can && !one.hoursFieldId && !only)
      return {
        cause: 'anyHours',
        subject: one.relationId,
        words: { Link: `“${further.label}”`, Owner },
      };
    also.push({
      ...further.row,
      relationId: further.id,
      windowQueryId: further.windowQueryId,
      ...(one.hoursFieldId && { hoursFieldId: one.hoursFieldId }),
      ...(can && { anyOf: can }),
      ...(after && { stands: after }),
      ...(one.resourceHoursFieldId && {
        resourceHoursFieldId: one.resourceHoursFieldId,
      }),
    });
  }
  const links = [
    link.id,
    ...also.map((p) => p.relationId),
    chosen.afterRelationId,
    chosen.withRelationId,
  ].filter((relationId) => relationId !== undefined);
  const twice = links.find((one, n) => links.indexOf(one) !== n);
  if (twice) return { cause: 'places', subject: twice };
  const clockedBy =
    also.length && (draft.clockedBy === 'also' || draft.clockedBy === 'all')
      ? draft.clockedBy
      : undefined;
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
        ...(list && { afterRows: list.rows }),
        ...(passing.hoursFieldId && { passing }),
        ...(anyOf && { anyOf }),
        ...(stands && { stands }),
        ...(also.length && { also }),
        ...(clockedBy && { clockedBy }),
        ...(whole && { whole }),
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
    for (const { relationId, resourceEntityId } of planPlaces(planned)) {
      if (!active(source.relations?.find((r) => r.relationId === relationId)))
        return { cause: 'link', subject: relationId, words: { Owner } };
      if (
        !resourcePlanOf((source as BoardSource).operations, resourceEntityId)
          ?.calendar
      )
        return {
          cause: 'hours',
          subject: resourceEntityId,
          words: { Resource: labelOf(source, resourceEntityId) },
        };
    }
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
  if (full)
    for (const { resourceEntityId, windowQueryId } of planPlaces(planned)) {
      const diary = bookingDiary(source, resourceEntityId, body.entityId);
      if (!diary || diary.ensure() !== null)
        return {
          cause: 'diary',
          subject: windowQueryId,
          words: { Resource: labelOf(source, resourceEntityId) },
        };
    }
  // The reads the plan before this one added (WRITTEN-AT-APPLY-1).
  const had = prior ? diariesOf(source, prior.body) : [];
  if (!writeRowsSurface(source, patch, current))
    return { cause: 'noType', subject: body.listSurfaceId };
  if (had.length)
    takeOffDiaries(
      source,
      had,
      new Set(
        workPlansOf(source.surfaces).flatMap((p) => diariesOf(source, p.body)),
      ),
      previous,
    );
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

const diariesOf = (source: Catalog, body: TimelineBody): string[] =>
  body.sources.flatMap((s) =>
    s.kind === 'plannedWork'
      ? planPlaces(s).flatMap(
          ({ resourceEntityId }) =>
            bookingDiary(source, resourceEntityId, body.entityId)?.queryIds ??
            [],
        )
      : [],
  );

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
          ([s.afterRows?.afterRelationId, s.intoRelationId].includes(relationId)
            ? relationLabels(source)(relationId)
            : fallback),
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
  const byTheHour = (entityId: string) =>
    `So this plan, and every plan that shares a ${labelOf(source, entityId)}${s.also ? ' or another machine or person of it' : ''}, shows the time of day of each piece of work.`;
  const order = [
    'started work',
    ...(s.stages.quoted.length ? ['agreed before quoted'] : []),
    ...(s.fixedFieldId ? [`work with a ${name(s.fixedFieldId)}`] : []),
    ...(s.priorityFieldId ? [`${name(s.priorityFieldId)} (1 first)`] : []),
    ...(s.dueFieldId ? [`the nearest ${name(s.dueFieldId)}`] : []),
    ...(s.sinceFieldId ? [`the oldest ${name(s.sinceFieldId)}`] : []),
    'name',
  ];
  const editable = stagesOpenForEdit(source.surfaces, body.entityId);
  const closed = editable
    ? [...s.stages.quoted, ...s.stages.agreed, ...s.stages.started].filter(
        (x) => !editable.includes(x),
      )
    : [];
  const says = ({ fieldId, optionId }: PlanSays) => {
    const type = source.fields?.find((f) => f.fieldId === fieldId)
      ?.fieldType as Row | undefined;
    const option = ((type?.options ?? []) as Row[]).find(
      (o) => o.optionId === optionId,
    );
    return `${name(fieldId)} is ${optionId === undefined ? 'yes' : `“${String(option?.label ?? optionId)}”`}`;
  };
  /** SHOP-PLAN-3: how long the work stands there, and on how many places. */
  const stays = ({ stands: x }: PlanPlace, type: string) => {
    const { hoursFieldId, placesFieldId } = x!;
    const passes = s.passing && name(s.passing.hoursFieldId);
    return (
      `for the hours in ${
        hoursFieldId
          ? name(hoursFieldId) +
            (passes ? `, else, where that is empty, those in ${passes}` : '')
          : passes!
      }` +
      (placesFieldId
        ? `, on as many places of the ${type} as ${name(placesFieldId)} says (empty: one)`
        : `, on one place of the ${type}`)
    );
  };
  const standing = planPlaces(s).filter((p) => p.stands);
  const places = (s.also ?? []).map((p) => {
    const type = labelOf(source, p.resourceEntityId);
    if (p.stands?.how === 'only')
      return (
        `After its end a ${Owner} stands at the ${type} in ${link(p.relationId, type)} ${stays(p, type)}. It is not needed there before.` +
        (p.anyOf
          ? ` Where nobody chose one, the plan chooses a ${type} whose ${says(p.anyOf)}.`
          : ` Where none is chosen, no place is counted.`)
      );
    return (
      `Beside it, the ${type} in ${link(p.relationId, type)}` +
      (p.hoursFieldId
        ? ` for the first hours of the work, as many as ${name(p.hoursFieldId)} says; empty: as long as the work`
        : ' as long as the work') +
      (p.anyOf
        ? `. Where nobody is chosen there and ${name(p.hoursFieldId!)} is filled in, the plan chooses a ${type} whose ${says(p.anyOf)}`
        : '') +
      '. Nobody chosen' +
      (p.anyOf ? ' and no hours' : '') +
      ': none is needed.' +
      (p.resourceHoursFieldId
        ? ` ${name(p.resourceHoursFieldId)} on a ${type} lowers its hours a day where it is filled in.`
        : '')
    );
  });
  return [
    `Each ${Owner} takes the hours in ${name(s.neededFieldId)}, day by day, on the ${Resource} in ${link(s.relationId, Resource)}.`,
    ...(s.anyOf
      ? [
          `Where no ${Resource} is chosen, the plan chooses one whose ${says(s.anyOf)}. A chosen one stays, and nothing the plan chooses is saved.`,
        ]
      : []),
    ...(s.stands
      ? [
          `After its end a ${Owner} stays at its ${Resource} ${stays(s, Resource)}.`,
        ]
      : []),
    ...places,
    ...(s.also ?? []).flatMap((p) => {
      const type = labelOf(source, p.resourceEntityId);
      return p.stands?.how === 'also'
        ? [
            `After its end a ${Owner} stays at the ${type} in ${link(p.relationId, type)} ${stays(p, type)}.`,
          ]
        : [];
    }),
    ...(standing.length
      ? [
          `What stands there does so round the clock: nights, closed days and days off end nothing, only bookings of the place are counted. Work that goes on the next day does not hold its place by night against what only stands there: the plan can put both in one place then. No ${Owner} is planned to start that has no place at its end. One that has begun or is booked keeps its time and is marked. A ${Owner} that is done keeps its place until its time is over, also one this person may not read; where the plan had chosen the place, nothing says which it was, and the page says so.`,
        ]
      : []),
    ...((s.also ?? []).some((p) => p.stands?.how !== 'only')
      ? [
          'It starts only when all it needs are free at the same time, goes on only while all it still needs are free, and none of them is planned elsewhere meanwhile. Each keeps its own working hours, days off and bookings.',
          ...(clocked
            ? [
                {
                  first: 'Hours clocked on it are counted one after the other.',
                  also: `Hours clocked on it are those of all it needs beside the ${Resource}, added up.`,
                  all: 'Hours clocked on it are those of all it needs, added up.',
                }[s.clockedBy ?? 'first'],
              ]
            : []),
        ]
      : []),
    ...(s.whole
      ? [
          `${s.whole === 'all' ? `A ${Owner}` : `A ${Owner} whose ${says(s.whole)}`} is not cut: where it does not fit before the end of a shift it waits for one that holds all of it, and one that fits into no shift is not planned.${s.whole === 'all' ? '' : ' Any other goes on over the end of the shift.'}`,
        ]
      : []),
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
    ...(s.afterRows
      ? [
          `A ${Owner} waits for every ${Owner} that its list “${labelOf(source, s.afterRows.entityId)}” names in ${link(s.afterRows.afterRelationId, Owner)}, and starts after the last of them. A person who may not read that list sees the same dates and only “other work”.`,
        ]
      : []),
    ...(s.intoRelationId
      ? [
          `A ${Owner} waits for every ${Owner} that names it in ${link(s.intoRelationId, Owner)}, and starts after the last of them.${s.stages.quoted.length ? ' A quote that names agreed work there does not hold it, and the page says so.' : ''}`,
        ]
      : []),
    ...(s.afterRows || s.intoRelationId
      ? [
          `Whatever is named twice counts once; what is done or archived holds nothing; one that is neither done nor in the plan stops the ${Owner}, and the page names it.`,
        ]
      : []),
    ...(s.passing
      ? [
          `What follows a ${Owner} starts only when the hours in ${name(s.passing.hoursFieldId)} have passed after its end. They are hours of the clock: nights and days off count, nobody works in them, and empty means none. They go on once it is done, from ${
            s.passing.sinceFieldId
              ? `${name(s.passing.sinceFieldId)}, else, where that is empty, from the moment it was moved to done`
              : 'the moment it was moved to done'
          }. Where all its hours are used and it is not done, they count from now, and the page says so.`,
          ...(s.passing.withinFieldId
            ? [
                `Where what follows starts later than the hours in ${name(s.passing.withinFieldId)} after its end, the page marks it; the plan moves nothing to avoid that.`,
              ]
            : []),
        ]
      : []),
    ...(s.passing || standing.length ? [byTheHour(s.resourceEntityId)] : []),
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
    ...(s.startFieldId || s.endFieldId
      ? [
          `“Use these dates”: a person who may edit a ${Owner} ticks some, reads old and new, and with one yes writes ${[
            ...(s.startFieldId
              ? [`the planned start into ${name(s.startFieldId)}`]
              : []),
            ...(s.endFieldId
              ? [`the planned end into ${name(s.endFieldId)}`]
              : []),
          ].join(
            ' and ',
          )}. Only an empty date, or one this button wrote last, is changed; a date typed or set by anything else stays. Once work has begun its start stays, and a date by which an amount, an invoice, a booking or another rule goes is never written.` +
            (closed.length
              ? ` In the stages ${closed.map(stage).join(', ')} a ${Owner} cannot be edited, so nothing is written there.`
              : ''),
        ]
      : []),
  ];
}
