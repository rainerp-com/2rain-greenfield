import { mustBeGiven } from '../../../canonical-model/src/older-may-lack.js';
import {
  changesLater,
  expectedNumbersOf,
  keepsAfterArchive,
  orderTypesOf,
  parentOf,
  planLinkOn,
  plannedNumbersOf,
  stagesOfRecord,
  type ExpectedDeclaration,
} from '../../../canonical-model/src/expected-design.js';
import { TIMES_A_YEAR } from '../../../canonical-model/src/expected-need.js';
import {
  archiveOperationOf,
  endingLinks,
} from '../../../canonical-model/src/kept-records.js';
import { madePlanDeclared } from '../../../canonical-model/src/made-plan.js';
import { neededOnOf } from '../../../canonical-model/src/enough.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { relationLabels } from '../relation-labels.js';
import { type BuyingOrderChoice, writable } from './declare-buying-orders.js';
import { setKeeps } from './declare-kept-while.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  refusal,
} from './shared.js';

/**
 * DEMAND-1: one key on the list of a record type an owner built, `expected`: it
 * holds the expected numbers of a kind of thing, and says where the past is
 * read. It adds no action and no permission: a number is kept with the right to
 * create that record type, as when a person types it.
 */
export interface ExpectedNeedHost {
  readonly entityId: string;
  readonly label: string;
  /** It holds expected numbers already. */
  readonly expecting: boolean;
  readonly things: readonly BuyingOrderChoice[];
  readonly days: readonly BuyingOrderChoice[];
  readonly numbers: readonly BuyingOrderChoice[];
  readonly texts: readonly BuyingOrderChoice[];
  /** Links of other record types to the same kinds of thing. */
  readonly pasts: readonly BuyingOrderChoice[];
  readonly pastAmounts: readonly BuyingOrderChoice[];
  readonly pastDays: readonly BuyingOrderChoice[];
  readonly pastStages: readonly BuyingOrderChoice[];
  /** Orders the numbers can stand for, and their stages. */
  readonly orders: readonly BuyingOrderChoice[];
  readonly orderStages: readonly BuyingOrderChoice[];
  /** Links to a record that can be a plan the numbers are tried in. */
  readonly plans: readonly BuyingOrderChoice[];
}

type Row = Readonly<Json>;
const target = (value: unknown) =>
  String((value as { targetId?: unknown } | undefined)?.targetId);
const rows = (def: Row, key: string) =>
  ((def[key] ?? []) as readonly Row[]).filter((r) => r.lifecycle !== 'retired');
const kindOf = (field: Row) => String((field.fieldType as Row).kind);
const NUMBERS = ['exactDecimalFieldType', 'integerFieldType'];
const single = (r: Row) =>
  r.cardinality === 'manyToOne' && r.ownership === 'reference';
const uniqueChoices = (all: readonly BuyingOrderChoice[]) => [
  ...new Map(all.map((one) => [one.value, one])).values(),
];

/** Every record type an owner built that can hold expected numbers. */
export function expectedNeedHosts(def: Row): ExpectedNeedHost[] {
  const relations = rows(def, 'relations');
  const entities = new Map(
    rows(def, 'entities').map((e) => [String(e.entityId), e]),
  );
  const links = relations.filter(single);
  const scoped = new Set(
    rows(def, 'queries')
      .filter((q) => q.legalEntityScope)
      .map((q) => String(q.queryId)),
  );
  const ofCompany = (id: string) =>
    scoped.has(`${id.replace(':entity.', ':query.')}_list`);
  const holding = expectedNumbersOf(def);
  const label = (id: string) => String(entities.get(id)?.label);
  let names: ReturnType<typeof relationLabels> | null = null;
  const fields = Map.groupBy(rows(def, 'fields'), (f) => target(f.entity));
  return [...entities.keys()].flatMap((entityId): ExpectedNeedHost[] => {
    if (!isTenantId(entityId) || !ofCompany(entityId)) return [];
    const own = links.filter((r) => target(r.sourceEntity) === entityId);
    if (!own.length || parentOf(def, entityId)) return [];
    const mine = (fields.get(entityId) ?? []).length
      ? writable(def, entityId)
      : [];
    const of = (...kinds: string[]) =>
      mine
        .filter((f) => kinds.includes(kindOf(f)))
        .map((f) => ({ value: String(f.fieldId), label: String(f.label) }));
    const [days, numbers, texts] = [
      of('dateFieldType'),
      // Two a year are 0.17 a month: a whole number cannot hold that.
      of('exactDecimalFieldType').filter(({ value }) =>
        mine.some(
          (f) =>
            f.fieldId === value &&
            Number((f.fieldType as { scale?: number }).scale ?? 0) > 0,
        ),
      ),
      of('textFieldType'),
    ];
    if (!days.length || !numbers.length || texts.length < 2) return [];
    names ??= relationLabels(def);
    const kinds = new Set(own.map((r) => target(r.targetEntity)));
    const pasts = links.flatMap((r) => {
      const from = target(r.sourceEntity);
      const amounts = (fields.get(from) ?? []).filter(
        (f) =>
          NUMBERS.includes(kindOf(f)) &&
          !String(f.fieldId).endsWith('_line_number'),
      );
      const parent = parentOf(def, from);
      const on = parent ? [from, target(parent.targetEntity)] : [from];
      const dates = on.flatMap((id) =>
        (fields.get(id) ?? []).filter((f) => kindOf(f) === 'dateFieldType'),
      );
      return from !== entityId &&
        kinds.has(target(r.targetEntity)) &&
        entities.has(from) &&
        ofCompany(from) &&
        amounts.length &&
        dates.length
        ? [{ relation: r, from, on, amounts, dates }]
        : [];
    });
    const orders = [...kinds].flatMap((kind) => orderTypesOf(def, kind));
    const named = (f: Row) => ({
      value: String(f.fieldId),
      label: `${String(f.label)} of ${label(target(f.entity))}`,
    });
    return pasts.length
      ? [
          {
            entityId,
            label: label(entityId),
            expecting: holding.some((one) => one.entityId === entityId),
            things: own.map((r) => ({
              value: String(r.relationId),
              label: names!(String(r.relationId)),
            })),
            days,
            numbers,
            texts,
            pasts: pasts.map(({ relation, from, on }) => ({
              value: String(relation.relationId),
              label: `${label(from)}${on[1] ? ` of ${label(on[1])}` : ''}, by “${names!(String(relation.relationId))}”`,
            })),
            plans: own
              .filter(
                (r) =>
                  !mustBeGiven(r) &&
                  isTenantId(target(r.targetEntity)) &&
                  ofCompany(target(r.targetEntity)) &&
                  !changesLater(def, String(r.relationId)) &&
                  endingLinks(def as never, target(r.targetEntity)).some(
                    (one) => one.relationId === r.relationId,
                  ),
              )
              .map((r) => ({
                value: String(r.relationId),
                label: names!(String(r.relationId)),
              })),
            pastAmounts: uniqueChoices(
              pasts.flatMap(({ amounts }) => amounts.map(named)),
            ),
            pastDays: uniqueChoices(
              pasts.flatMap(({ dates }) => dates.map(named)),
            ),
            pastStages: uniqueChoices(
              pasts.flatMap(({ on }) =>
                on.flatMap((id) =>
                  (stagesOfRecord(def, id)?.states ?? []).map((state) => ({
                    value: state.stateId,
                    label: `${state.label} of ${label(id)}`,
                  })),
                ),
              ),
            ),
            orders: uniqueChoices(
              orders.map((one) => ({
                value: one.entityId,
                label: label(one.entityId),
              })),
            ),
            orderStages: uniqueChoices(
              orders.flatMap((one) =>
                (stagesOfRecord(def, one.entityId)?.states ?? []).map(
                  (state) => ({
                    value: state.stateId,
                    label: `${state.label} of ${label(one.entityId)}`,
                  }),
                ),
              ),
            ),
          },
        ]
      : [];
  });
}

const fail = (sentence: string) =>
  refusal('CUSTOMIZE_EXPECTED_NEED_INVALID', sentence);

export function applyExpectedNeed(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareExpectedNeed' }>,
): Outcome | null {
  const host = expectedNeedHosts(authored).find(
    (h) => h.entityId === patch.entity,
  );
  if (!host)
    return fail(
      `Choose a record type you built that links to a thing and has a day, a number and a text beside its name, while another list links to the same kind of thing with a number and a day (${patch.entity}).`,
    );
  const surfaceId = `${host.entityId.replace(':entity.', ':surface.')}_list`;
  const surfaces = list(authored, 'surfaces');
  if (!surfaces.some((one) => one.surfaceId === surfaceId && one.list))
    return fail(`${host.label} has no list to keep this on.`);
  const write = (
    expected: ExpectedDeclaration | undefined,
    apart: string | null = null,
  ) => {
    authored.surfaces = surfaces.map((surface) => {
      if (surface.surfaceId !== surfaceId) return surface;
      const next = { ...(surface.list as Json) };
      delete next.expected;
      delete next.expectedPlan;
      return {
        ...surface,
        list: {
          ...next,
          ...(expected && { expected }),
          ...(apart !== null && { expectedPlan: apart }),
        },
      };
    });
    return null;
  };
  const before = expectedNumbersOf(authored);
  const standing = before.find((one) => one.entityId === host.entityId);
  if (patch.expecting === 'no')
    return standing
      ? // Numbers of plans stay there: set up again, they are kept apart again.
        write(undefined, standing.plan ?? null)
      : fail(
          `${host.label} holds no expected numbers, so there is nothing to take off.`,
        );
  const among = (
    choices: readonly BuyingOrderChoice[],
    value: string | undefined,
  ) => value === undefined || choices.some((c) => c.value === value);
  if (patch.thing === undefined || !among(host.things, patch.thing))
    return fail(`Choose the link of ${host.label} to the thing it is about.`);
  if (
    patch.day === undefined ||
    !among(host.days, patch.day) ||
    !among(host.days, patch.until)
  )
    return fail(
      `Choose a date of ${host.label} for the day an expected number begins, and another for its last day, or none.`,
    );
  if (
    patch.likely === undefined ||
    ![patch.likely, patch.low, patch.high].every((id) =>
      among(host.numbers, id),
    )
  )
    return fail(
      `Choose a number of ${host.label} for what is likely, and others for low and high, or none.`,
    );
  if (
    patch.madeBy === undefined ||
    ![patch.madeBy, patch.reason].every((id) => among(host.texts, id))
  )
    return fail(
      `Choose a text of ${host.label} that says how a number was made, and another for the reason, or none.`,
    );
  const name = `${host.entityId.replace(':entity.', ':field.')}_name`;
  const kept = [
    patch.day,
    patch.until,
    patch.likely,
    patch.low,
    patch.high,
    patch.madeBy,
    patch.reason,
    name,
  ].filter((id) => id !== undefined);
  if (new Set(kept).size !== kept.length)
    return fail(
      'Each of these stands in a field of its own, and none of them in the name.',
    );
  const apart = planLinkOn(authored, host.entityId);
  if (apart !== null && patch.triedIn !== apart)
    return fail(
      `“${relationLabels(authored)(apart)}” keeps the numbers of ${host.label} that are only tried in a plan apart from the real ones. Name it again: without it they would be ordered in earnest.`,
    );
  if (!among(host.plans, patch.triedIn) || patch.triedIn === patch.thing)
    return fail(
      `Choose a link of ${host.label} to a record type you built for the plan a number is only tried in, or none. It is not the thing itself, may stay empty, and does not change on a saved record.`,
    );
  const { every } = patch;
  if (every === undefined)
    return fail('Choose whether the numbers are for a week or for a month.');
  if (standing && standing.every !== every)
    return fail(
      `The numbers of ${host.label} are for a ${standing.every} each. Read as numbers for a ${every} they would mean something else: make another record type for those.`,
    );
  const ahead = Number(
    patch.ahead ?? TIMES_A_YEAR[every] / (every === 'week' ? 4 : 1),
  );
  if (ahead < 1 || ahead > TIMES_A_YEAR[every])
    return fail(
      `Say how many ${every}s ahead, from 1 to ${String(TIMES_A_YEAR[every])}.`,
    );
  const relation = (id: string | undefined) =>
    rows(authored, 'relations').find((r) => r.relationId === id);
  const thing = target(relation(patch.thing)?.targetEntity);
  const other = before.find(
    (one) => one.entityId !== host.entityId && one.thingEntityId === thing,
  );
  const labelOf = (id: string) =>
    String(rows(authored, 'entities').find((e) => e.entityId === id)?.label);
  if (other)
    return fail(
      `${labelOf(other.entityId)} holds the expected numbers of the same kind of thing already. Take that off first: with two, nobody knows which one counts.`,
    );
  const from = relation(patch.past);
  if (
    !from ||
    !among(host.pasts, patch.past) ||
    target(from.targetEntity) !== thing
  )
    return fail(
      `Choose a listed record type for the past: one that links to ${labelOf(thing)} and has a number and a day.`,
    );
  const pastId = target(from.sourceEntity);
  const parent = parentOf(authored, pastId) as Row | undefined;
  const on = parent ? [pastId, target(parent.targetEntity)] : [pastId];
  const standsOn = (fieldId: string | undefined, where: readonly string[]) =>
    rows(authored, 'fields').some(
      (f) => f.fieldId === fieldId && where.includes(target(f.entity)),
    );
  if (
    !among(host.pastAmounts, patch.pastAmount) ||
    !standsOn(patch.pastAmount, [pastId])
  )
    return fail(`Choose the number of ${labelOf(pastId)} that says how many.`);
  if (!among(host.pastDays, patch.pastDay) || !standsOn(patch.pastDay, on))
    return fail(
      `Choose a date of ${on.map(labelOf).join(' or ')} for the day it counts on.`,
    );
  const not = [...new Set(patch.pastNot ?? [])];
  const stages = on
    .map((id) => stagesOfRecord(authored, id))
    .find((one) => one?.states.some(({ stateId }) => not.includes(stateId)));
  if (
    not.length &&
    !not.every((id) => stages?.states.some(({ stateId }) => stateId === id))
  )
    return fail(
      `The stages that do not count are all stages of ${on.map(labelOf).join(', or all of ')}.`,
    );
  if (stages && stages.states.every(({ stateId }) => not.includes(stateId)))
    return fail('Leave at least one stage that counts.');
  const orders = orderTypesOf(authored, thing);
  const eaten = [...new Set(patch.eats ?? [])];
  if (!eaten.every((id) => orders.some((one) => one.entityId === id)))
    return fail(
      `Choose listed orders whose lines are promised of ${labelOf(thing)}. Records that make something are none: what they take is chosen by what the numbers stand for.`,
    );
  if (orders.length && !eaten.length)
    return fail(
      `Say which orders the numbers stand for: ${orders.map((one) => labelOf(one.entityId)).join(', ')}. Without it an order would count beside what was expected of it.`,
    );
  const eatsNot = [...new Set(patch.eatsNot ?? [])];
  const statesOf = (id: string) =>
    (stagesOfRecord(authored, id)?.states ?? []).map(({ stateId }) => stateId);
  if (!eatsNot.every((id) => eaten.some((one) => statesOf(one).includes(id))))
    return fail(
      'The stages of orders that do not count are stages of the orders the numbers stand for.',
    );
  if (
    orders.some(
      (one) =>
        eaten.includes(one.entityId) &&
        one.flow.itemRelationId === from.relationId,
    ) &&
    patch.pastDay !== neededOnOf(authored)
  )
    return fail(
      'The past is a kind of order the numbers stand for, so it goes by the day the plan itself uses: the one “Orders from the buying list” or the plan for made parts names as the day an order needs its goods. Choose that day, or name it there first. By another day one order would count in two weeks.',
    );
  const named = writable(authored, host.entityId).some(
    (f) => f.fieldId === name && kindOf(f) === 'textFieldType',
  );
  const expected: ExpectedDeclaration = {
    every,
    ahead,
    thing: patch.thing,
    day: patch.day,
    likely: patch.likely,
    ...(patch.low && { low: patch.low }),
    ...(patch.high && { high: patch.high }),
    ...(patch.reason && { reason: patch.reason }),
    ...(patch.until && { until: patch.until }),
    madeBy: patch.madeBy,
    ...(named && { name }),
    past: {
      thing: String(from.relationId),
      amount: patch.pastAmount!,
      day: patch.pastDay!,
      ...(parent && { parent: String(parent.relationId) }),
      ...(stages && { stage: { field: stages.field, not } }),
    },
    eats: eaten.map((entity) => {
      const not = eatsNot.filter((id) => statesOf(entity).includes(id));
      return { entity, ...(not.length && { not }) };
    }),
    ...(patch.standsFor === 'everything' && { everything: true as const }),
    ...(patch.triedIn && { plan: patch.triedIn }),
  };
  // What must be filled and the button would not fill: said now.
  const filled = new Set<unknown>([
    ...Object.values(expected),
    stagesOfRecord(authored, host.entityId)?.field,
  ]);
  for (const id of [patch.reason, patch.until]) filled.delete(id);
  const empty = [
    ...writable(authored, host.entityId)
      .filter((f) => mustBeGiven(f) && !filled.has(String(f.fieldId)))
      .map((f) => String(f.label)),
    ...rows(authored, 'relations')
      .filter(
        (r) =>
          target(r.sourceEntity) === host.entityId &&
          mustBeGiven(r) &&
          !filled.has(String(r.relationId)),
      )
      .map((r) => relationLabels(authored)(String(r.relationId))),
  ];
  if (empty.length)
    return fail(
      `${host.label} cannot be kept by the button: ${empty.map((one) => `“${one}”`).join(', ')} must be filled in and nothing gives it. Make it optional first.`,
    );
  const now = (
    surfaces.find((one) => one.surfaceId === surfaceId)!.list as {
      expected?: unknown;
    }
  ).expected;
  if (JSON.stringify(now) === JSON.stringify(expected))
    return fail(`${host.label} holds expected numbers in this way already.`);
  // Thrown away, a plan is archived with its numbers still naming it.
  if (patch.triedIn) {
    const planId = target(relation(patch.triedIn)?.targetEntity);
    const archive = archiveOperationOf(authored as never, planId);
    if (archive && !keepsAfterArchive(authored, planId, patch.triedIn))
      setKeeps(archive as Json, {
        afterArchive: [
          ...(((archive.effect as Json).keeps as { afterArchive?: string[] })
            ?.afterArchive ?? []),
          patch.triedIn,
        ],
      });
  }
  return write(expected);
}

/** Orders whose lines are promised and that the numbers do not stand for. */
const added = (def: Row, one: ReturnType<typeof expectedNumbersOf>[number]) => {
  const others = orderTypesOf(def, one.thingEntityId).filter(
    ({ entityId }) => !one.eats.some(({ entity }) => entity === entityId),
  );
  return others.length
    ? ` ${others
        .map(
          ({ entityId }) =>
            `“${String(rows(def, 'entities').find((e) => e.entityId === entityId)?.label)}”`,
        )
        .join(
          ', ',
        )} are not among what is expected: their lines are added to it.`
    : '';
};

/** What the approver reads when it is added, changed or taken off. */
export function expectedNeedSentences(from: Row, to: Row): string[] {
  const [before, after] = [expectedNumbersOf(from), expectedNumbersOf(to)];
  const labelIn = (def: Row, id: string) =>
    String(rows(def, 'entities').find((e) => e.entityId === id)?.label);
  const gone = before
    .filter((one) => !after.some((two) => two.entityId === one.entityId))
    .map(
      (one) =>
        `“${labelIn(from, one.entityId)}” no longer holds what is likely to come. Its records stay, and no plan counts them.`,
    );
  const plan = plannedNumbersOf(to);
  return [
    ...gone,
    ...after.flatMap((one) => {
      if (
        before.some((two) => JSON.stringify(two) === JSON.stringify(one)) &&
        plannedNumbersOf(from)?.entityId === plan?.entityId
      )
        return [];
      const field = (id: string) => {
        const found = rows(to, 'fields').find((f) => f.fieldId === id);
        return `“${String(found?.label)}” of ${labelIn(to, target(found?.entity))}`;
      };
      const holder = `“${labelIn(to, one.entityId)}”`;
      const notEaten = one.eats.flatMap(({ entity, not = [] }) =>
        (stagesOfRecord(to, entity)?.states ?? [])
          .filter(({ stateId }) => not.includes(stateId))
          .map(({ label }) => `“${label}” of “${labelIn(to, entity)}”`),
      );
      const unused = one.eats.length
        ? ` Of these, drafts that promise nothing yet and cancelled ones use up nothing${notEaten.length ? `, nor do those in the stage ${notEaten.join(', ')}` : ''}; all others do.${one.eats.length > 1 ? ' Where one of these is made from another, both would: name only one of the two.' : ''}`
        : '';
      const { past } = one;
      const stages = past.stage
        ? [one.pastEntityId, one.pastParentId ?? '']
            .flatMap((id) => stagesOfRecord(to, id)?.states ?? [])
            .filter(({ stateId }) => past.stage!.not.includes(stateId))
            .map(({ label }) => `“${label}”`)
        : [];
      return [
        `${holder} holds what is likely to come of each “${labelIn(to, one.thingEntityId)}”, one number for a ${one.every}. Customize then offers the lists “What is likely to come” with low, likely and high for the next ${String(one.ahead)} ${one.every}s and why, and the button “Keep as expected”: a person ticks rows, reads the numbers and confirms, and they become ordinary records of ${holder}.`,
        `Whoever may see ${holder} sees what the past adds up to, for a number says it: its rights are its own.`,
        `The past is read from ${field(past.amount)} by ${field(past.day)}. ${stages.length ? `Records in the stage ${stages.join(', ')} do not count; all others do.` : 'Records in every stage count, drafts and cancelled ones too where there are any.'} The numbers are taken in the thing’s own unit unless the design knows the unit of those rows.`,
        ...(before.some((two) => two.entityId === one.entityId)
          ? []
          : [
              `Records that stand in ${holder} already count from now on, each as the number of the one ${one.every} its day lies in${one.until ? ', or of every one up to its last day' : ''}. Look through them first if they were made for something else.`,
            ]),
        `A number a person typed or changed stands above a calculated one, and no press changes it. A new calculated number never changes an old record: the newest counts and the old one stays.`,
        ...(one.entityId === plan?.entityId
          ? [
              `“What to order”${madePlanDeclared(to) ? ' and the plan for made parts' : ''} then also count what is expected until goods ordered today can be here. In each ${one.every} the larger of expected and really ordered counts, never both: whole lines of ${one.eats.map(({ entity }) => `“${labelIn(to, entity)}”`).join(', ') || 'no orders'} by ${neededOnOf(to) === undefined ? 'the day they were written' : `${field(neededOnOf(to)!)}, or the day they were written where that is empty`}, open or finished; of a line finished after a part of it went out, that part.${unused} Past use counts only for days without an expected number. ${one.everything ? 'The numbers stand for everything that goes out, so what made parts need is not added; a record that should have begun before uses up only the time it was written in.' : 'What made parts need is added.'}${added(to, one)}`,
              `${madePlanDeclared(to) ? 'Both lists' : 'That list'} then rest on ${holder}${one.eats.length ? ` and on ${one.eats.map(({ entity }) => `“${labelIn(to, entity)}”`).join(', ')}` : ''} as well: whoever may not read all of these loses them, also if they had them before. They say so and show no smaller number. “What is likely to come” rests on “${labelIn(to, one.pastEntityId)}” too.`,
            ]
          : [
              'No plan counts them: orders from the buying list are not made of this kind of thing.',
            ]),
        ...(one.plan
          ? [
              `A number that names a “${labelIn(to, one.planEntityId!)}” is only tried in that plan: it counts beside the real numbers in the list “What if”, orders nothing, and counts nowhere once that plan is archived, which can be done while its numbers still name it. The link is set when a number is made and never changes. “Take it over” makes real numbers of a plan’s, by one yes.`,
            ]
          : []),
        `It needs the right to create ${holder}, which some roles have already. No permission is added, and nothing happens by itself.`,
      ];
    }),
  ];
}
