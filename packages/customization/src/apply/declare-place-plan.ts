import {
  isPlaceField,
  MOST_PLAN_SPEED,
  MOST_TRIP_COSTS,
  placePlanProblem,
  placePlansOf,
  type PlacePlan,
} from '../../../canonical-model/src/place-plan.js';
import { canonicalize } from '../../../canonical-model/src/canonicalize.js';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  refusal,
  version,
} from './shared.js';

/** Whether an action of the design waits for the plan of this type. */
const waitedFor = (authored: Json, entityId: string) =>
  list(authored, 'stateMachines').some((machine) =>
    ((machine.transitions ?? []) as Json[]).some((move) =>
      ((move.conditions ?? []) as Json[]).some(
        (one) => one.kind === 'planHolds' && one.planEntityId === entityId,
      ),
    ),
  );

/**
 * ROUTES-3A: how the work of one record type is gone to, or that taken off. No
 * permission, action, stored value or booking is written.
 */
export function applyPlacePlan(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declarePlacePlan' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_PLACE_PLAN_INVALID', sentence);
  const entity = list(authored, 'entities').find(
    (one) => one.entityId === patch.entity && one.lifecycle !== 'retired',
  );
  if (!entity || !isTenantId(patch.entity))
    return refuse(`Choose a record type you built (${patch.entity}).`);
  const type = String(entity.label);
  const all = placePlansOf(authored);
  const before = all.find((one) => one.entityId === patch.entity);
  const others = all.filter((one) => one !== before);
  const { order, place, leaves, start, speed } = patch;
  if (patch.remove) {
    if (!before || before.tripRelationId !== patch.trip)
      return refuse(`“${type}” has no such plan to take off.`);
    if (waitedFor(authored, patch.entity))
      return refuse(
        `An action waits until the plan of “${type}” holds. Take that rule off first.`,
      );
    if (others.length) authored.placePlans = others as never;
    else delete authored.placePlans;
    return null;
  }
  if (!order || !place || !leaves || !start || !speed)
    return refuse(
      'Choose the number that gives the order, where it is, when it may leave, where it starts, and type a speed.',
    );
  if (Number(speed) > MOST_PLAN_SPEED)
    return refuse(`Type ${String(MOST_PLAN_SPEED)} km an hour at most.`);
  if (before && before.tripRelationId !== patch.trip)
    return refuse(
      `“${type}” already has a plan, by another link. Take that one off first.`,
    );
  for (const [fieldId, of] of [
    [place, 'it'],
    [start, 'what goes out'],
  ] as const)
    if (!isPlaceField(authored, fieldId))
      return refuse(`Choose an address of ${of} (${fieldId}).`);
  if (Number(patch.tripCosts ?? 0) > MOST_TRIP_COSTS)
    return refuse(
      `One trip less is worth ${String(MOST_TRIP_COSTS)} minutes at most.`,
    );
  const day = {
    ...(patch.urgent && { urgentFieldId: patch.urgent }),
    ...(patch.keep && { keepFieldId: patch.keep }),
    ...(patch.tripCosts && { tripCosts: Number(patch.tripCosts) }),
    ...(patch.waitCosts && { waitCosts: patch.waitCosts }),
    ...(patch.unevenCosts && { unevenCosts: patch.unevenCosts }),
  };
  const next: PlacePlan = {
    schemaVersion: version,
    entityId: patch.entity,
    tripRelationId: patch.trip,
    orderFieldId: order,
    placeFieldId: place,
    ...(patch.from && { fromFieldId: patch.from }),
    ...(patch.until && { untilFieldId: patch.until }),
    within: patch.within ?? 'finish',
    ...(patch.minutes && { minutesFieldId: patch.minutes }),
    leftOut: [...new Set(patch.leftOut ?? [])].sort(),
    leavesFieldId: leaves,
    ...(patch.back && { backFieldId: patch.back }),
    startFieldId: start,
    ends: patch.ends ?? 'start',
    speed: Number(speed),
    ...(before?.does && { does: before.does }),
    carriers: before?.carriers ?? [],
    limits: before?.limits ?? [],
    ...(patch.books?.length && {
      books: [...new Set(patch.books)].sort().map((one) => {
        const [relationId = '', slotId = ''] = one.split(' ');
        return { relationId, slotId };
      }),
    }),
    ...(Object.keys(day).length && { day }),
  };
  if (before && canonicalize(before) === canonicalize(next))
    return refuse(`“${type}” is planned exactly like that already.`);
  authored.placePlans = [...others, next] as never;
  const problem = placePlanProblem(authored);
  return problem ? refuse(problem.message) : null;
}
