import { z } from 'zod';
import {
  rolesThatBook,
  isMomentField,
  isPlaceField,
  linkLabel,
  MAX_PLAN_BOOKS,
  MOST_PLAN_SPEED,
  PLAN_NUMBER_KINDS,
  placePlansOf,
  MOST_TRIP_COSTS,
  PLAN_WEIGHT,
} from '../../../canonical-model/src/place-plan.js';
import { companyListOf } from '../../../canonical-model/src/step-deadline.js';
import { applyPlacePlan } from '../apply/declare-place-plan.js';
import { isTenantId } from '../apply/shared.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

interface Choice {
  readonly value: string;
  readonly label: string;
}
/** One record type, and one of its links to what goes out and comes back. */
export interface PlacePlanOffer {
  readonly entityId: string;
  readonly label: string;
  readonly trip: string;
  readonly tripLabel: string;
  readonly wholeNumbers: readonly Choice[];
  readonly numbers: readonly Choice[];
  readonly places: readonly Choice[];
  readonly moments: readonly Choice[];
  readonly states: readonly Choice[];
  readonly tripPlaces: readonly Choice[];
  readonly tripMoments: readonly Choice[];
  /** What the plan says now, by the names of the change. */
  readonly now: Readonly<Record<string, string>> | null;
  readonly leftOut: readonly string[];
  /** ROUTES-3C: a yes/no of it. */
  readonly yesNos: readonly Choice[];
  /** A link of the trip with a role that books what it leads to. */
  readonly books: readonly Choice[];
  readonly booked: readonly string[];
}

/**
 * ROUTES-3A. The persisted member, and the drafter's input as it is: it states
 * the whole of how the work of one record type is gone to.
 */
export const PlacePlanPatch = z.strictObject({
  kind: z.literal('declarePlacePlan'),
  entity: draftId,
  /** The link to what goes out and comes back. */
  trip: draftId,
  /** Its turn: the number that gives the order. `order` is an object elsewhere,
   * and one word for two shapes gets the wrong one sent. */
  turn: draftId.optional(),
  place: draftId.optional(),
  from: draftId.optional(),
  until: draftId.optional(),
  within: z.enum(['begin', 'finish']).optional(),
  minutes: draftId.optional(),
  leftOut: z.array(draftId).max(64).optional(),
  leaves: draftId.optional(),
  back: draftId.optional(),
  start: draftId.optional(),
  ends: z.enum(['start', 'lastStop']).optional(),
  /** Kilometres an hour in a straight line. */
  speed: z
    .string()
    .regex(/^[1-9]\d{0,2}$/u)
    .optional(),
  /** ROUTES-3B: each a link of the trip and, after a space, the role that books
   * what it names. */
  books: z
    .array(z.string().regex(/^\S{1,200} \S{1,200}$/u))
    .max(MAX_PLAN_BOOKS)
    .optional(),
  /** ROUTES-3C: what counts when a whole day is planned. */
  urgent: draftId.optional(),
  keep: draftId.optional(),
  /** Minutes, as text. */
  tripCosts: z
    .string()
    .regex(/^[1-9]\d{0,3}$/u)
    .optional(),
  waitCosts: z.string().regex(PLAN_WEIGHT).optional(),
  unevenCosts: z.string().regex(PLAN_WEIGHT).optional(),
  remove: z.literal('yes').optional(),
});

type Row = Readonly<Record<string, unknown>>;
const rows = (def: unknown, key: string) =>
  ((def as Row | undefined)?.[key] ?? []) as readonly Row[];
const ref = (value: unknown) => String((value as Row | undefined)?.targetId);

export function placePlanOffers(definition: Row): PlacePlanOffer[] {
  const plans = placePlansOf(definition);
  const own = (id: string) =>
    isTenantId(id) && companyListOf(definition, id) !== undefined;
  const label = (id: string) =>
    String(
      rows(definition, 'entities').find((one) => one.entityId === id)?.label ??
        id,
    );
  const fields = (entityId: string, fits: (field: Row) => boolean): Choice[] =>
    rows(definition, 'fields')
      .filter(
        (one) =>
          one.lifecycle !== 'retired' &&
          ref(one.entity) === entityId &&
          fits(one),
      )
      .map((one) => ({ value: String(one.fieldId), label: String(one.label) }));
  const kind = (one: Row) => String((one.fieldType as Row).kind);
  const place = (one: Row) => isPlaceField(definition, String(one.fieldId));
  const moment = (one: Row) => isMomentField(definition, String(one.fieldId));
  return rows(definition, 'relations')
    .filter(
      (link) =>
        link.lifecycle !== 'retired' &&
        link.cardinality === 'manyToOne' &&
        ref(link.sourceEntity) !== ref(link.targetEntity) &&
        own(ref(link.sourceEntity)) &&
        own(ref(link.targetEntity)),
    )
    .map((link): PlacePlanOffer => {
      const entityId = ref(link.sourceEntity);
      const trip = String(link.relationId);
      const tripType = ref(link.targetEntity);
      const plan = plans.find(
        (one) => one.entityId === entityId && one.tripRelationId === trip,
      );
      return {
        entityId,
        label: label(entityId),
        trip,
        tripLabel: linkLabel(definition, trip),
        wholeNumbers: fields(
          entityId,
          (one) => kind(one) === 'integerFieldType',
        ),
        numbers: fields(entityId, (one) =>
          PLAN_NUMBER_KINDS.includes(kind(one)),
        ),
        yesNos: fields(entityId, (one) => kind(one) === 'booleanFieldType'),
        places: fields(entityId, place),
        moments: fields(entityId, moment),
        states: rows(
          rows(definition, 'stateMachines').find(
            (one) =>
              one.lifecycle !== 'retired' && ref(one.entity) === entityId,
          ),
          'states',
        ).map((one) => ({
          value: String(one.stateId),
          label: String(one.label),
        })),
        tripPlaces: fields(tripType, place),
        tripMoments: fields(tripType, moment),
        now: plan
          ? {
              turn: plan.orderFieldId,
              place: plan.placeFieldId,
              from: plan.fromFieldId ?? '',
              until: plan.untilFieldId ?? '',
              within: plan.within,
              minutes: plan.minutesFieldId ?? '',
              leaves: plan.leavesFieldId,
              back: plan.backFieldId ?? '',
              start: plan.startFieldId,
              ends: plan.ends,
              speed: String(plan.speed),
              urgent: plan.day?.urgentFieldId ?? '',
              keep: plan.day?.keepFieldId ?? '',
              tripCosts: String(plan.day?.tripCosts ?? ''),
              waitCosts: plan.day?.waitCosts ?? '',
              unevenCosts: plan.day?.unevenCosts ?? '',
            }
          : null,
        leftOut: plan?.leftOut ?? [],
        books: rolesThatBook(definition, tripType).flatMap((role) =>
          rows(definition, 'relations')
            .filter(
              (one) =>
                one.lifecycle !== 'retired' &&
                one.cardinality === 'manyToOne' &&
                ref(one.sourceEntity) === tripType &&
                ref(one.targetEntity) === role.resourceEntityId,
            )
            .map((one) => ({
              value: `${String(one.relationId)} ${role.slotId}`,
              label: `${role.label} is what “${linkLabel(definition, String(one.relationId))}” names`,
            })),
        ),
        booked: (plan?.books ?? []).map(
          (one) => `${one.relationId} ${one.slotId}`,
        ),
      };
    })
    .filter(
      (offer) =>
        offer.now !== null ||
        (offer.wholeNumbers.length > 0 &&
          offer.places.length > 0 &&
          offer.tripPlaces.length > 0 &&
          offer.tripMoments.length > 0),
    )
    .sort((a, b) => a.label.localeCompare(b.label));
}

type Lists = {
  [K in keyof PlacePlanOffer]: PlacePlanOffer[K] extends readonly Choice[]
    ? K
    : never;
}[keyof PlacePlanOffer];
const minutesOf = (name: string, label: string, maxLength: number) => ({
  name,
  label,
  control: 'text' as const,
  maxLength,
  now: (offer: unknown) => (offer as PlacePlanOffer).now?.[name] ?? '',
});
const field = (
  name: string,
  label: string,
  options: Lists | readonly Choice[],
  more: { readonly required?: true } = {},
) => ({
  name,
  label,
  control: 'select' as const,
  options: (offer: unknown) =>
    typeof options === 'string'
      ? (offer as PlacePlanOffer)[options as Lists]
      : (options as readonly Choice[]),
  now: (offer: unknown) => (offer as PlacePlanOffer).now?.[name] ?? '',
  ...more,
});

export const placePlanKind = defineChangeKind({
  kind: 'declarePlacePlan',
  upgrade: true,
  // What is booked with a trip is compared with what it can carry.
  takenOff: { holds: ['check'] },
  refusal: {
    code: 'CUSTOMIZE_PLACE_PLAN_INVALID',
    repairable: true,
    rules: [
      `declarePlacePlan names a listed record type with its listed trip link, and needs turn (a whole number, the order in which it is reached), place (an address), leaves and start (a date with a time and an address of what goes out) and speed from 1 to ${String(MOST_PLAN_SPEED)} km an hour as text; every field is one listed for that offer. from and until are two different dates with a time. tripCosts is 1 to ${String(MOST_TRIP_COSTS)} minutes; waitCosts and unevenCosts are 0 to 100 with two decimals at most. A record type has one place plan. Stating it again replaces it and keeps what fits; remove: "yes", with entity and trip alone, takes it off with what fits, unless an action waits for it. It is refused when it changes nothing.`,
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'placePlanOffers', offers: placePlanOffers },
  apply: applyPlacePlan,
  drafter: {
    input: PlacePlanPatch,
    guidance:
      'Use declarePlacePlan when somebody goes from one place of work to the next. People put the pieces in order with a number, and a list tells for each when it is reached, what is too late and the latest leaving. entity is the piece of work at one place, trip its link to what goes out and comes back. minutes is the time there; from and until the time it can be there, within says whether it must begin or be finished in it (finish if nothing is said). leaves, back, start are fields of what goes out; ends: start (it returns there) or lastStop. leftOut: stages no longer gone to, such as cancelled. speed: km an hour in a straight line, for example "50"; ask for it. Driving times are estimates. books: what goes out books what goes along; each entry is a listed link of it, a space and the booking role that books what the link names. Then “holds” also compares what is booked with it. urgent (a whole number), keep (a yes/no), tripCosts, waitCosts and unevenCosts (minutes as text) say what counts for the button that plans a whole day; leave out what nobody said. What may stand on what is declareLoadLimits. To see it, make a list with saveListView over its source. It books, moves and stores nothing and adds no permissions.',
    examples: [
      {
        kind: 'declarePlacePlan',
        entity: 'northstar.app:entity.custom_example',
        trip: 'northstar.app:relation.custom_example_round',
        turn: 'northstar.app:field.custom_example_turn',
        place: 'northstar.app:field.custom_example_where',
        until: 'northstar.app:field.custom_example_ready_by',
        within: 'finish',
        leaves: 'northstar.app:field.custom_round_leaves',
        start: 'northstar.app:field.custom_round_from',
        ends: 'start',
        speed: '50',
      },
    ],
  },
  builder: {
    reviewLabel: (label) =>
      label
        ? `Work plan at a place: “${label}”`
        : 'Work plan: the work is at a place',
    fields: [
      field('turn', 'The number that gives the order', 'wholeNumbers', {
        required: true,
      }),
      field('place', 'Where it is', 'places', { required: true }),
      field('from', 'It can be there from', 'moments'),
      field('until', 'and until', 'moments'),
      field('within', 'In that time it has to', [
        { value: 'finish', label: 'be finished' },
        { value: 'begin', label: 'begin' },
      ]),
      field('minutes', 'Minutes there', 'numbers'),
      {
        name: 'leftOut',
        label: 'Not gone to in these stages (such as cancelled)',
        control: 'checkboxes',
        options: (offer) => (offer as PlacePlanOffer).states,
        chosen: (offer) => (offer as PlacePlanOffer).leftOut,
      },
      field('leaves', 'What goes out may leave from', 'tripMoments', {
        required: true,
      }),
      field('back', 'and has to be back by', 'tripMoments'),
      field('start', 'It starts at', 'tripPlaces', { required: true }),
      field('ends', 'It ends', [
        { value: 'start', label: 'where it started' },
        { value: 'lastStop', label: 'at the last one' },
      ]),
      {
        name: 'speed',
        label:
          'Kilometres an hour in a straight line, for an estimate of the driving (roads are longer: take less than people drive)',
        control: 'text',
        required: true,
        maxLength: 3,
        now: (offer) => (offer as PlacePlanOffer).now?.speed ?? '',
      },
      {
        name: 'books',
        label:
          'It books these: what is booked is compared with it, and it does not hold where they differ',
        control: 'checkboxes',
        options: (offer) => (offer as PlacePlanOffer).books,
        chosen: (offer) => (offer as PlacePlanOffer).booked,
      },
      field(
        'urgent',
        'When a whole day is planned: the number that says how urgent it is (higher goes first)',
        'wholeNumbers',
      ),
      field('keep', 'and the yes/no that says it stays where it is', 'yesNos'),
      minutesOf(
        'tripCosts',
        'Minutes of driving that are worth it to save one trip (empty: none)',
        4,
      ),
      minutesOf(
        'waitCosts',
        'One minute of waiting counts as so many of driving (empty: 1)',
        5,
      ),
      minutesOf(
        'unevenCosts',
        'Each minute the longest trip is longer than the shortest counts as so many of driving (empty: 0)',
        5,
      ),
      {
        name: 'remove',
        label: 'Take this plan off instead, with all that says what fits',
        control: 'select',
        options: () => [{ value: 'yes', label: 'Yes, take it off' }],
        shown: (offer) => (offer as PlacePlanOffer).now !== null,
      },
    ],
    offerInput: (offer) => ({
      entity: (offer as PlacePlanOffer).entityId,
      trip: (offer as PlacePlanOffer).trip,
    }),
    offerLabel: (offer) => {
      const { label, tripLabel, now } = offer as PlacePlanOffer;
      return `${label}, gone to by its “${tripLabel}”${now ? ' (planned now)' : ''}`;
    },
    listed: true,
  },
});
