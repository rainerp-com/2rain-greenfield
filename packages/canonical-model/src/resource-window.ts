import { z } from 'zod';

const id = z.string().min(1).max(180);
/** What anybody may ask a diary for at once; only a work plan asks for more. */
export const WINDOW_DAYS = 31;
export const WINDOW_SEGMENTS = 100;
/** SHOP-PLAN-1: every day of a plan and the one before, and all that one
 * answer may hold (migration 0286). */
export const WHOLE_PLAN_WINDOW_DAYS = 367;
export const WHOLE_PLAN_WINDOW_SEGMENTS = 1024;
export const WindowRequestSchema = z.strictObject({
  company: z.uuid(),
  date: z.iso.date().optional(),
  days: z.int().min(1).max(WHOLE_PLAN_WINDOW_DAYS).optional(),
  slots: z.array(id).min(1).max(20),
  resourceLabel: id,
  ownerFields: z.array(id).min(1).max(4),
  filters: z
    .record(id, z.string().max(240))
    .refine((f) => Object.keys(f).length <= 8),
  ids: z.array(z.uuid()).min(1).max(20).optional(),
  rows: z.int().min(1).max(20).optional(),
  segments: z.int().min(1).max(WHOLE_PLAN_WINDOW_SEGMENTS).optional(),
  cursor: z.string().max(4096).optional(),
  viewRevision: z.uuid().optional(),
});
export type WindowRequest = z.infer<typeof WindowRequestSchema>;
const instant = z.iso.datetime({ offset: true });
const base = z.strictObject({
  recordId: z.uuid(),
  start: instant,
  end: instant,
});
export const WindowSegmentSchema = z.discriminatedUnion('kind', [
  base.extend({ kind: z.literal('busy') }),
  base.extend({
    kind: z.literal('booking'),
    bookingId: z.uuid(),
    revision: z.int(),
    ownerId: z.uuid(),
    slotId: id,
    state: z.string(),
    fulfilmentMode: z.string(),
    quantity: z.string(),
    facts: z.record(z.string(), z.string().nullable()),
    occupiedStart: instant.nullable(),
    occupiedEnd: instant.nullable(),
    overdue: z.boolean(),
    /** RENT-STOPS-1: collected and on its way back, in the company's words. */
    place: z.string().optional(),
    calendar: z.record(z.string(), z.unknown()),
    entered: z.record(z.string(), z.unknown()),
  }),
]);
export const WindowResourceSchema = z.strictObject({
  recordId: z.uuid(),
  revision: z.int(),
  label: z.string().nullable(),
  capacity: z.enum(['blocked', 'unavailable', 'unchecked']),
});
export const WindowPositionSchema = z.strictObject({
  recordId: z.uuid(),
  at: instant,
  key: z.string().max(64),
});
export const BookingWindowAnswerSchema = z.strictObject({
  schemaVersion: z.literal('booking.resourceWindow/v1'),
  resources: z.array(WindowResourceSchema).max(20),
  segments: z.array(WindowSegmentSchema).max(WHOLE_PLAN_WINDOW_SEGMENTS),
  next: WindowPositionSchema.nullable(),
  moreResources: z.boolean(),
  asOf: instant,
  fingerprint: z.string().optional(),
  partial: z.literal(true).optional(),
});
export type WindowResource = z.infer<typeof WindowResourceSchema>;
export type WindowSegment =
  | z.infer<typeof WindowSegmentSchema>
  | {
      kind: 'interval';
      recordId: string;
      ownerId: string;
      start: string;
      end: string;
      allDay: boolean;
      facts: Record<string, string | null>;
      /** SCREENS-UPGRADE-1: the record it waits for; without a label, one this
       * person may not read. */
      after?:
        | {
            recordId: string;
            label: string;
            end: string | null;
            archived?: true;
          }
        | 'hidden';
    };
export interface ResourceWindowPage {
  endCursor?: string;
  resources: WindowResource[];
  segments: WindowSegment[];
  date: string;
  zone: string;
  boundary: string;
  calendarId: string;
  calendarVersion: number;
  start: string;
  end: string;
  previous: string;
  nextDate: string;
  readInstant: string;
  cursor: string | null;
  partial: boolean;
  restart: boolean;
  incompleteFrom: { recordId: string; at: string } | null;
}

export const TimelinePageInput = z.strictObject({
  surfaceId: z.string(),
  revisionId: z.uuid(),
  company: z.uuid(),
  date: z.iso.date().optional(),
  days: z.int().min(1).max(31).optional(),
  cursor: z.string().max(8192).optional(),
  resource: z
    .strictObject({ entityId: z.string(), recordId: z.uuid() })
    .optional(),
  filters: z
    .record(z.string(), z.string().max(240))
    .refine((f) => Object.keys(f).length <= 8),
  /** SHOP-PLAN-1: plan as if quoted work did not exist. */
  withoutQuoted: z.literal(true).optional(),
});
export type TimelinePageInput = z.infer<typeof TimelinePageInput>;
export const deskCursor = z.strictObject({
  binding: z.string(),
  entityId: z.string(),
  next: z.string(),
});
