import { z } from 'zod';
import {
  linkLabel,
  MAX_PLAN_LIMITS,
  MOST_ASIDE_MINUTES,
  numberKey,
  PLAN_NUMBER_KINDS,
  placePlansOf,
  planTotalOf,
  type PlacePlan,
} from '../../../canonical-model/src/place-plan.js';
import { companyListOf } from '../../../canonical-model/src/step-deadline.js';
import { applyLoadLimits } from '../apply/declare-load-limits.js';
import { defineChangeKind, type ChangeKindBuilderField } from './descriptor.js';
import { draftId } from './draft-ids.js';

interface Choice {
  readonly value: string;
  readonly label: string;
}
/** One thing that can be said about what fits, on one place plan. */
export interface LoadLimitsOffer {
  readonly entityId: string;
  readonly label: string;
  readonly say: 'does' | 'carrier' | 'limit';
  readonly about: string;
  /** For `carrier`: the link of what goes out. */
  readonly carrier?: string;
  /** For `limit`: one that is there; without it a new one. */
  readonly limit?: string;
  /** For `does`: the options of the choices; for `carrier`: what a stop says. */
  readonly options?: readonly Choice[];
  /** For `limit`: numbers of the stop, and numbers of what goes out. */
  readonly amounts?: readonly Choice[];
  readonly carriers?: readonly Choice[];
  readonly most?: readonly Choice[];
  readonly now: Readonly<Record<string, string>>;
  readonly ticked: Readonly<Record<string, readonly string[]>>;
}

/** Links and a number, as listed: IDs with a space between. */
const numberId = z.string().min(1).max(600).meta({ description: 'ID' });
/**
 * ROUTES-3A. The persisted member, and the drafter's input as it is: one thing
 * about what fits on one place plan.
 */
export const LoadLimitsPatch = z.strictObject({
  kind: z.literal('declareLoadLimits'),
  entity: draftId,
  say: z.enum(['does', 'carrier', 'limit']),
  /** does: the options of one choice of the record type. */
  brings: z.array(draftId).max(64).optional(),
  collects: z.array(draftId).max(64).optional(),
  reloads: z.array(draftId).max(64).optional(),
  /** carrier */
  carrier: draftId.optional(),
  when: draftId.optional(),
  reach: z.enum(['end', 'anywhere']).optional(),
  aside: z
    .string()
    .regex(/^\d{1,4}$/u)
    .optional(),
  /** limit */
  limit: z.string().trim().min(1).max(80).optional(),
  amount: z.array(numberId).max(3).optional(),
  over: z.array(draftId).max(8).optional(),
  counts: z.array(numberId).max(8).optional(),
  most: z.array(numberId).max(3).optional(),
  each: z.enum(['together', 'piece']).optional(),
  passing: z.enum(['refuse', 'warn']).optional(),
  ungiven: z.enum(['refuse', 'say']).optional(),
  remove: z.literal('yes').optional(),
});

type Row = Readonly<Record<string, unknown>>;
const rows = (def: unknown, key: string) =>
  ((def as Row | undefined)?.[key] ?? []) as readonly Row[];
const ref = (value: unknown) => String((value as Row | undefined)?.targetId);
const live = (row: Row) => row.lifecycle !== 'retired';
const typeLabel = (def: unknown, id: string) =>
  String(rows(def, 'entities').find((one) => one.entityId === id)?.label ?? id);
const linksFrom = (def: unknown, entityId: string) =>
  rows(def, 'relations').filter(
    (one) =>
      live(one) &&
      one.cardinality === 'manyToOne' &&
      ref(one.sourceEntity) === entityId &&
      companyListOf(def, ref(one.targetEntity)) !== undefined,
  );
const kindOf = (field: Row) => String((field.fieldType as Row).kind);

/** The numbers of a type and of what it links to, two links deep, by the keys
 * of the change. */
export function planNumbers(def: unknown, entityId: string): Choice[] {
  const of = (at: string, path: readonly string[], words: string): Choice[] => [
    // A total of lines is no field of its own.
    ...rows(def, 'rollups')
      .filter(
        (one) =>
          one.entityId === at && planTotalOf(def, String(one.fieldId)) != null,
      )
      .map((one) => ({
        value: numberKey({ path: [...path], fieldId: String(one.fieldId) }),
        label: `${words}${String(one.label)}`,
      })),
    ...rows(def, 'fields')
      .filter(
        (one) =>
          live(one) &&
          ref(one.entity) === at &&
          PLAN_NUMBER_KINDS.includes(kindOf(one)) &&
          planTotalOf(def, String(one.fieldId)) !== null,
      )
      .map((one) => ({
        value: numberKey({ path: [...path], fieldId: String(one.fieldId) }),
        label: `${words}${String(one.label)}`,
      })),
    ...(path.length < 2
      ? linksFrom(def, at).flatMap((link) =>
          of(
            ref(link.targetEntity),
            [...path, String(link.relationId)],
            `${words}${linkLabel(def, String(link.relationId))}: `,
          ),
        )
      : []),
  ];
  return of(entityId, [], '');
}
/** What a record of the type can say: a yes/no, or one option of a choice. */
const saysOf = (def: unknown, entityId: string, choicesOnly: boolean) =>
  rows(def, 'fields')
    .filter((one) => live(one) && ref(one.entity) === entityId)
    .flatMap((one): Choice[] => {
      const label = String(one.label);
      if (kindOf(one) === 'booleanFieldType' && !choicesOnly)
        return [{ value: String(one.fieldId), label: `${label}: yes` }];
      return kindOf(one) === 'enumFieldType'
        ? rows(one.fieldType, 'options')
            .filter(live)
            .map((option) => ({
              value: String(option.optionId),
              label: `${label}: ${String(option.label)}`,
            }))
        : [];
    });

const limitNow = (one: PlacePlan['limits'][number] | undefined) => ({
  now: {
    limit: one?.label ?? '',
    each: one?.kind === 'piece' ? 'piece' : 'together',
    passing: one?.passing ?? 'refuse',
    ungiven: one?.ungiven ?? 'refuse',
  },
  ticked: {
    amount: (one?.amount ?? []).map(numberKey),
    over: one?.over ?? [],
    counts: (one?.counts ?? []).map(numberKey),
    most: (one?.most ?? []).map(numberKey),
  },
});

export function loadLimitsOffers(definition: Row): LoadLimitsOffer[] {
  return placePlansOf(definition).flatMap((plan): LoadLimitsOffer[] => {
    const { entityId } = plan;
    const label = typeLabel(definition, entityId);
    const trip = ref(
      rows(definition, 'relations').find(
        (one) => one.relationId === plan.tripRelationId,
      )?.targetEntity,
    );
    const own = { entityId, label };
    const options = saysOf(definition, entityId, true);
    const says = saysOf(definition, entityId, false);
    const carriers = plan.carriers.map(({ relationId }) => ({
      value: relationId,
      label: linkLabel(definition, relationId),
    }));
    const amounts = planNumbers(definition, entityId);
    const most = planNumbers(definition, trip);
    return [
      ...(options.length
        ? [
            {
              ...own,
              say: 'does' as const,
              about: 'what is brought and what is collected',
              options,
              now: {},
              ticked: {
                brings: plan.does?.brings ?? [],
                collects: plan.does?.collects ?? [],
                reloads: plan.does?.reloads ?? [],
              },
            },
          ]
        : []),
      ...(plan.does
        ? linksFrom(definition, trip).map((link): LoadLimitsOffer => {
            const relationId = String(link.relationId);
            const one = plan.carriers.find(
              (carrier) => carrier.relationId === relationId,
            );
            return {
              ...own,
              say: 'carrier',
              about: `what stands on “${linkLabel(definition, relationId)}”`,
              carrier: relationId,
              options: says,
              now: {
                when: one?.when?.optionId ?? one?.when?.fieldId ?? '',
                reach: one?.reach ?? '',
                aside:
                  one?.asideMinutes === undefined
                    ? ''
                    : String(one.asideMinutes),
              },
              ticked: {},
            };
          })
        : []),
      ...(carriers.length && amounts.length && most.length
        ? [...plan.limits, undefined].map((one): LoadLimitsOffer => ({
            ...own,
            say: 'limit',
            about: one ? `the limit “${one.label}”` : 'a new limit',
            ...(one && { limit: one.label }),
            amounts,
            carriers,
            most,
            ...limitNow(one),
          }))
        : []),
    ];
  });
}

const offerOf = (offer: unknown) => offer as LoadLimitsOffer;
const only = (
  say: LoadLimitsOffer['say'],
  field: ChangeKindBuilderField,
): ChangeKindBuilderField => {
  const { options, chosen, now } = field;
  const mine = (offer: unknown) => offerOf(offer).say === say;
  return {
    ...field,
    shown: mine,
    ...(options && {
      options: (offer: unknown) => (mine(offer) ? options(offer) : []),
    }),
    ...(field.control === 'ordered' || field.control === 'checkboxes'
      ? {
          chosen:
            chosen ??
            ((offer: unknown) => offerOf(offer).ticked[field.name] ?? []),
        }
      : {
          now:
            now ?? ((offer: unknown) => offerOf(offer).now[field.name] ?? ''),
        }),
  };
};
const listed = (key: 'options' | 'amounts' | 'carriers' | 'most') => ({
  options: (offer: unknown) => offerOf(offer)[key] ?? [],
});
const fixed = (...all: readonly (readonly [string, string])[]) => ({
  options: () => all.map(([value, label]) => ({ value, label })),
});

export const loadLimitsKind = defineChangeKind({
  kind: 'declareLoadLimits',
  upgrade: true,
  takenOff: { holds: ['check'] },
  refusal: {
    code: 'CUSTOMIZE_LOAD_LIMITS_INVALID',
    repairable: true,
    rules: [
      `declareLoadLimits names a record type that has a place plan (declarePlacePlan) and says one thing, in this order: say "does" with brings, collects and reloads (options of ONE choice, each once, at least one that brings or collects); then say "carrier" with carrier (a listed link), reach, when (a listed option or yes/no; left out for one carrier at most) and aside (minutes, up to ${String(MOST_ASIDE_MINUTES)}, as text); then say "limit" with limit (its name), amount, over, most and, if any, counts, all listed for that offer. At most ${String(MAX_PLAN_LIMITS)} limits. Naming one again replaces it; remove: "yes" takes it off; what a limit is over goes after the limit. It is refused when it changes nothing.`,
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'loadLimitsOffers', offers: loadLimitsOffers },
  apply: applyLoadLimits,
  drafter: {
    input: LoadLimitsPatch,
    guidance:
      'Use declareLoadLimits when what is brought there has to fit (weight, places). It comes after declarePlacePlan; a longest piece, or what one vehicle may pull, is a limit too. say: does, carrier, limit; one change for each thing. A carrier is what goes along and carries (a link of what goes out); reach end: what went on last comes off first; aside: minutes to move one thing out of the way, left out: it may not be moved. A limit: amount is the number on the work, or behind its links; name the closer number first and the general one after it (the unit before its model): the first that is filled in counts. counts: empty weights and the like that count before anything stands there. Example, what a truck pulls: over the trailer, counts the empty trailer, most what the truck pulls. each piece: for a height or a length. passing warn: only said. ungiven say: where nobody gave the most, it is said as not checked. An empty number is never zero. Publishing adds no permissions.',
    examples: [
      {
        kind: 'declareLoadLimits',
        entity: 'northstar.app:entity.custom_example',
        say: 'does',
        brings: ['northstar.app:option.custom_example_bring'],
        collects: ['northstar.app:option.custom_example_fetch'],
      },
      {
        kind: 'declareLoadLimits',
        entity: 'northstar.app:entity.custom_example',
        say: 'limit',
        limit: 'Weight',
        amount: ['northstar.app:field.custom_example_weight'],
        over: ['northstar.app:relation.custom_round_wagon'],
        most: [
          'northstar.app:relation.custom_round_wagon northstar.app:field.custom_wagon_carries',
        ],
      },
    ],
  },
  builder: {
    reviewLabel: (label) => (label ? `What fits: “${label}”` : 'What fits'),
    fields: [
      only('does', {
        name: 'brings',
        label: 'It brings something where this is chosen',
        control: 'checkboxes',
        ...listed('options'),
      }),
      only('does', {
        name: 'collects',
        label: 'It collects something',
        control: 'checkboxes',
        ...listed('options'),
      }),
      only('does', {
        name: 'reloads',
        label:
          'It is a way back to load again: what was collected comes off, what is brought next goes on',
        control: 'checkboxes',
        ...listed('options'),
      }),
      only('carrier', {
        name: 'when',
        label: 'It stands there where this is chosen (empty: all the rest)',
        control: 'select',
        ...listed('options'),
      }),
      only('carrier', {
        name: 'reach',
        label: 'How it is reached',
        control: 'select',
        ...fixed(
          ['anywhere', 'Everything can be reached at any time'],
          ['end', 'From one end: what went on last comes off first'],
        ),
      }),
      only('carrier', {
        name: 'aside',
        label:
          'Minutes to move one thing out of the way and back (empty: it may not be moved)',
        control: 'text',
        maxLength: 4,
      }),
      only('limit', {
        name: 'limit',
        label: 'Its name, such as Weight',
        control: 'text',
        maxLength: 80,
      }),
      only('limit', {
        name: 'amount',
        label: 'How much one takes: the first of these that is filled in',
        control: 'ordered',
        places: 3,
        ...listed('amounts'),
      }),
      only('limit', {
        name: 'over',
        label: 'Over what stands on',
        control: 'checkboxes',
        ...listed('carriers'),
      }),
      only('limit', {
        name: 'counts',
        label: 'What counts already, such as an empty weight',
        control: 'checkboxes',
        ...listed('most'),
      }),
      only('limit', {
        name: 'most',
        label: 'The most: the first of these that is filled in',
        control: 'ordered',
        places: 3,
        ...listed('most'),
      }),
      only('limit', {
        name: 'each',
        label: 'It holds for',
        control: 'select',
        ...fixed(
          ['together', 'all that stands there together'],
          ['piece', 'each one alone, such as a height'],
        ),
      }),
      only('limit', {
        name: 'passing',
        label: 'Where it is passed',
        control: 'select',
        ...fixed(
          ['refuse', 'the order does not hold'],
          ['warn', 'it is only said'],
        ),
      }),
      only('limit', {
        name: 'ungiven',
        label: 'Where nobody filled in the most',
        control: 'select',
        ...fixed(
          ['refuse', 'it is not known whether the order holds'],
          ['say', 'it says “not checked” and goes on'],
        ),
      }),
      {
        name: 'remove',
        label: 'Take this off instead',
        control: 'select',
        options: () => [{ value: 'yes', label: 'Yes, take it off' }],
        shown: (offer) => {
          const { say, limit, now, ticked } = offerOf(offer);
          return say === 'limit'
            ? limit !== undefined
            : say === 'carrier'
              ? !!now.reach
              : Object.values(ticked).some((one) => one.length > 0);
        },
      },
    ],
    offerInput: (offer) => {
      const { entityId, say, carrier, limit } = offerOf(offer);
      return {
        entity: entityId,
        say,
        ...(carrier && { carrier }),
        ...(limit && { limit }),
      };
    },
    offerLabel: (offer) => `${offerOf(offer).label}: ${offerOf(offer).about}`,
    listed: true,
  },
});
