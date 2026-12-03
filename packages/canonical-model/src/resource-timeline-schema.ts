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
});
export const TimelineBodySchema = CalendarBodySchema.omit({
  sources: true,
}).extend({
  sources: z.union([z.tuple([interval]), z.array(slot).min(1).max(20)]),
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
