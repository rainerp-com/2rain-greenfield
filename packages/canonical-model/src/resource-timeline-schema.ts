import { z } from 'zod';
import { BoardBodySchema } from './board.js';
import {
  CalendarAxisSchema,
  CalendarSourceSchema,
  CalendarBodySchema,
} from './calendar-view.js';

const id = BoardBodySchema.shape.entityId;
const resource = z.strictObject({
  resourceEntityId: id,
  resourceListQueryId: id,
  resourceGetQueryId: id,
  resourceTitle: BoardBodySchema.shape.title,
});
const slot = resource.extend({
  kind: z.literal('bookingSlot'),
  version: z.literal(1),
  slotId: id,
  roleLabel: z.string().trim().min(1).max(120),
  windowQueryId: id,
});
const interval = resource.extend({
  kind: z.literal('relatedInterval'),
  version: z.literal(1),
  relationId: id,
  interval: CalendarSourceSchema.options[2],
  /**
   * SCREENS-UPGRADE-1: what a bar also says. Each is absent unless chosen, so
   * a timeline without them keeps its bytes and its reader.
   */
  /** A whole or decimal number read as 0 to 100 percent done. */
  progress: BoardBodySchema.shape.title.optional(),
  /** A single link to the type itself: the record this one waits for. */
  afterRelationId: id.optional(),
  /** Two bars at the same time in one row are said to overlap. */
  overlap: z.literal('warn').optional(),
});
const stateIds = z.array(id).max(64);
/** SHOP-PLAN-2: a yes/no that says yes, or one option of a choice. */
const says = z.strictObject({ fieldId: id, optionId: id.optional() });
export type PlanSays = z.infer<typeof says>;
/** SHOP-PLAN-3: the work stands there after its end, round the clock: with the
 * work and after it, or only after it. How many hours, else the time that must
 * pass; how many places it takes, else one. */
const stands = z.strictObject({
  how: z.enum(['also', 'only']),
  hoursFieldId: id.optional(),
  placesFieldId: id.optional(),
});
/**
 * SHOP-PLAN-1: the work of a type planned day by day on the one resource its
 * link names, by `planWork`. It names fields, stages and links only; the
 * hours of a day come from the resource type's booking plan (0197) and the
 * hours done from the type's own clock, both read live.
 */
const planned = resource.extend({
  kind: z.literal('plannedWork'),
  version: z.literal(1),
  relationId: id,
  /** The released booking diary of the resource type (0110). */
  windowQueryId: id,
  neededFieldId: id,
  /** A single link to the type itself: the work it waits for. */
  afterRelationId: id.optional(),
  /** PLAN-DATES-1: another such link: the work it starts together with. */
  withRelationId: id.optional(),
  /** SHOP-PLAN-3: a list on the work; each of its rows names one it waits for. */
  afterRows: z
    .strictObject({
      entityId: id,
      getQueryId: id,
      /** From the row to the work it stands on. */
      rowRelationId: id,
      /** From the row to the work that is waited for. */
      afterRelationId: id,
    })
    .optional(),
  /** Another single link to the type itself, read from the other side: this
   * work goes into that one, which waits for all that goes into it. */
  intoRelationId: id.optional(),
  /** SHOP-PLAN-3: hours that must pass after it, in which nobody works; within
   * how many hours what follows must start; and the moment both count from
   * once it is done, where that is not its last move to done. */
  passing: z
    .strictObject({
      hoursFieldId: id,
      withinFieldId: id.optional(),
      sinceFieldId: id.optional(),
    })
    .optional(),
  earliestFieldId: id.optional(),
  fixedFieldId: id.optional(),
  dueFieldId: id.optional(),
  /** A whole number; 1 goes first. */
  priorityFieldId: id.optional(),
  /** The date its age is counted from; the oldest goes first. */
  sinceFieldId: id.optional(),
  /** The resource's own hours a day, where they differ within the type. */
  resourceHoursFieldId: id.optional(),
  /** SHOP-PLAN-2: where nobody is chosen, the plan chooses one of the resources
   * that say this. */
  anyOf: says.optional(),
  /** The first machine or place is never needed only afterwards. */
  stands: stands.optional(),
  /** What it needs beside the first resource, all at the same time. */
  also: z
    .array(
      resource.extend({
        relationId: id,
        windowQueryId: id,
        /** How long from the start; empty on a record: as long as the work, or
         * not needed where nobody is chosen. */
        hoursFieldId: id.optional(),
        anyOf: says.optional(),
        stands: stands.optional(),
        resourceHoursFieldId: id.optional(),
      }),
    )
    .min(1)
    .max(5)
    .optional(),
  /** Whose hours the clock of the work adds up; absent: one at a time. */
  clockedBy: z.enum(['also', 'all']).optional(),
  /** Not cut by the end of a shift: all of this work, or what says so. */
  whole: z.union([z.literal('all'), says]).optional(),
  /** The dates a person may have the plan write onto the work. */
  startFieldId: id.optional(),
  endFieldId: id.optional(),
  stages: z.strictObject({
    machineId: id,
    quoted: stateIds,
    agreed: stateIds,
    started: stateIds,
    done: stateIds.min(1),
  }),
});
export const TimelineBodySchema = CalendarBodySchema.omit({
  sources: true,
}).extend({
  sources: z.union([
    z.tuple([interval]),
    z.tuple([planned]),
    z.array(slot).min(1).max(20),
  ]),
  axis: CalendarAxisSchema,
});
export const SurfaceTimelineSchema = z.strictObject({
  revisionId: z.uuid(),
  predecessor: z.uuid().nullable(),
  body: TimelineBodySchema,
  resultDigest: z.string().regex(/^[0-9a-f]{64}$/u),
});
export type SurfaceTimeline = z.infer<typeof SurfaceTimelineSchema>;
export type TimelineBody = SurfaceTimeline['body'];
export type TimelineSource = TimelineBody['sources'][number];
export type PlannedWorkSource = Extract<
  TimelineSource,
  { kind: 'plannedWork' }
>;
