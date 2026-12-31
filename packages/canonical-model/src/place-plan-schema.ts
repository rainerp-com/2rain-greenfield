import { z } from 'zod';

/**
 * ROUTES-3: work that is at a place, as a company says it: which of its own
 * record types is one going out and coming back ("trip" here), which is one
 * place on the way ("stop" here), and what may stand on what. One optional v6
 * key, `placePlans`. Nothing is stored but this: when somebody looks, the
 * routing engine works out from the records whether the order that stands works.
 */
export const PLACE_PLAN_SURFACE_READER = 412;
/** ROUTES-3C: a plan says how a whole day is planned; an older reader would
 * refuse the key without a word a person can use. */
export const PLACE_PLAN_DAY_SURFACE_READER = 416;
export const MAX_PLACE_PLANS = 32;
export const MAX_PLAN_CARRIERS = 8;
export const MAX_PLAN_LIMITS = 24;
/** Kilometres an hour, in a straight line. */
export const MOST_PLAN_SPEED = 200;
export const MOST_ASIDE_MINUTES = 1_440;
export const MAX_PLAN_BOOKS = 20;
/** What one more trip on the road is worth at most: a day, in minutes. */
export const MOST_TRIP_COSTS = 1_440;
/** What a minute of something is worth in minutes of driving: "0.5", "2". */
export const PLAN_WEIGHT = /^(?:100|\d{1,2}(?:\.\d{1,2})?)$/u;

export const placePlanSchemas = (id: z.ZodType<string>) => {
  /** A yes/no that says yes, or one option of a choice. */
  const says = z.strictObject({ fieldId: id, optionId: id.optional() });
  /** A number of the record the links lead to; no link: of the record itself. */
  const number = z.strictObject({
    path: z.array(id).max(2),
    fieldId: id,
  });
  const ids = z.array(id).max(64);
  const carrier = z.strictObject({
    /** The link of the trip to what the load stands on. */
    relationId: id,
    /** A stop that says this stands here; absent: every other stop. */
    when: says.optional(),
    /** `end`: what went on last comes off first. */
    reach: z.enum(['end', 'anywhere']),
    /** To move one thing out of the way and back; absent: it may not be. */
    asideMinutes: z.int().min(0).max(MOST_ASIDE_MINUTES).optional(),
  });
  const limit = z.strictObject({
    label: z.string().trim().min(1).max(80),
    /** `sum`: all that stands there together. `piece`: what each stop brings. */
    kind: z.enum(['sum', 'piece']),
    /** On the stop, or behind its links: the first that is filled in. */
    amount: z.array(number).min(1).max(3),
    /** The links of the carriers it is over. */
    over: z.array(id).min(1).max(MAX_PLAN_CARRIERS),
    /** What counts before anything stands there; paths start at the trip. */
    counts: z.array(number).max(MAX_PLAN_CARRIERS),
    most: z.array(number).min(1).max(3),
    passing: z.enum(['refuse', 'warn']),
    /** Where nobody gave the most: no, or a word that it is not checked. */
    ungiven: z.enum(['refuse', 'say']),
  });
  return {
    placePlans: z
      .array(
        z.strictObject({
          schemaVersion: z.literal('v6'),
          /** The stop. */
          entityId: id,
          tripRelationId: id,
          orderFieldId: id,
          placeFieldId: id,
          fromFieldId: id.optional(),
          untilFieldId: id.optional(),
          within: z.enum(['begin', 'finish']),
          minutesFieldId: id.optional(),
          /** The stages of a stop that is no longer gone to. */
          leftOut: ids,
          /** On the trip. */
          leavesFieldId: id,
          backFieldId: id.optional(),
          startFieldId: id,
          ends: z.enum(['start', 'lastStop']),
          speed: z.int().min(1).max(MOST_PLAN_SPEED),
          /** What a stop does with a load, by the options of one choice. An
           * option that is none of them does nothing with one. */
          does: z
            .strictObject({
              fieldId: id,
              brings: ids,
              collects: ids,
              reloads: ids,
            })
            .optional(),
          carriers: z.array(carrier).max(MAX_PLAN_CARRIERS),
          limits: z.array(limit).max(MAX_PLAN_LIMITS),
          /** ROUTES-3B: which link of the trip names what it books in which
           * role; what is booked is compared with the trip. */
          books: z
            .array(z.strictObject({ relationId: id, slotId: id }))
            .min(1)
            .max(MAX_PLAN_BOOKS)
            .optional(),
          /** ROUTES-3C: what counts when a whole day is planned. */
          day: z
            .strictObject({
              /** A whole number of the stop: higher goes first. */
              urgentFieldId: id.optional(),
              /** A yes/no of the stop: it stays where it is. */
              keepFieldId: id.optional(),
              /** Minutes that one more trip on the road is worth. */
              tripCosts: z.int().min(1).max(MOST_TRIP_COSTS).optional(),
              /** Of one minute of waiting; absent: as much as one of driving. */
              waitCosts: z.string().regex(PLAN_WEIGHT).optional(),
              /** Of each minute the longest trip is longer than the shortest. */
              unevenCosts: z.string().regex(PLAN_WEIGHT).optional(),
            })
            .refine(
              (one) => Object.keys(one).length > 0,
              'placePlans: empty day',
            )
            .optional(),
        }),
      )
      .min(1)
      .max(MAX_PLACE_PLANS)
      .refine(
        (all) => new Set(all.map((one) => one.entityId)).size === all.length,
        'placePlans: one entry per record type',
      )
      .optional(),
  };
};
export type PlacePlan = NonNullable<
  z.infer<ReturnType<typeof placePlanSchemas>['placePlans']>
>[number];
export type PlanNumber = PlacePlan['limits'][number]['most'][number];
export type PlanLimit = PlacePlan['limits'][number];
export type PlanCarrier = PlacePlan['carriers'][number];
