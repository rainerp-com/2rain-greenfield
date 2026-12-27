import {
  BOOKING_AVAILABILITY_CAPABILITY,
  BOOKING_CAPABILITY,
  canonicalize,
} from '@north-star/canonical-model';

import { slug } from '../../canonical-model/src/record-field.js';
import type { SingleCustomizationPatch } from './patch.js';

type Row = Record<string, unknown>;

/**
 * WRITTEN-AT-APPLY-1 (design review, point 1): what taking a booking rule or a
 * reservable class off removes from the design it is given: exactly what the
 * declaration it names put there. The next change starts from the stored,
 * live design, so a removal can no longer count on the whole chain being made
 * again without that declaration.
 *
 * Where the chain IS made again (a platform upgrade), the declaration was
 * never written, and nothing here finds anything to take off: a design made
 * so keeps its bytes.
 */
const target = (value: unknown) => String((value as Row | undefined)?.targetId);
const same = (left: unknown, right: unknown) =>
  left !== undefined &&
  canonicalize(left as never) === canonicalize(right as never);
const bookingOf = (operation: Row) => operation.booking as Row | undefined;
const localOf = (id: string) => id.slice(id.lastIndexOf('.') + 1);

type Declared<K extends SingleCustomizationPatch['kind']> = Extract<
  SingleCustomizationPatch,
  { kind: K }
> & { readonly choices: object };

export function takeOffBookingRule(
  authored: Row,
  declared:
    Declared<'declareResourceBlock'> | Declared<'declareResourceEligibility'>,
  previous: readonly SingleCustomizationPatch[],
): void {
  const operations = authored.operations as Row[];
  if (declared.kind === 'declareResourceEligibility') {
    const slots = new Set(declared.choices.anchors.map((a) => a.slotId));
    for (const operation of operations) {
      const booking = bookingOf(operation);
      // On the Hold it names, and on the Overbook action copied from it.
      if (
        booking &&
        slots.has(String(booking.slotId)) &&
        same(booking.resourceEligibility, declared.choices.predicate)
      )
        delete booking.resourceEligibility;
    }
    return;
  }
  const resourceEntity = declared.targetId;
  const { predicate, plan, steps } = declared.choices;
  for (const operation of operations) {
    const booking = bookingOf(operation);
    if (!booking) continue;
    for (const [carrier, type] of [
      ['resourceBlocks', booking.resourceEntity],
      ['memberBlocks', booking.memberEntity],
    ] as const)
      if (
        predicate &&
        type === resourceEntity &&
        same(booking[carrier], predicate)
      )
        delete booking[carrier];
    if (!plan || booking.resourceEntity !== resourceEntity) continue;
    if (booking.overbook === undefined) delete booking.resourcePlan;
    else if (operation.lifecycle !== 'retired') {
      // The Overbook action is retired, never dropped; its permission stays.
      // It says the plan it was first made for, as when the chain is made.
      operation.lifecycle = 'retired';
      booking.resourcePlan = structuredClone(
        firstOverbookPlan(previous, resourceEntity) ?? plan,
      );
    }
  }
  if (predicate) shrinkAvailability(authored, declared, previous);
  for (const answer of steps ?? []) unsayStep(authored, answer, previous);
}

function firstOverbookPlan(
  previous: readonly SingleCustomizationPatch[],
  resourceEntity: string,
) {
  for (const patch of previous)
    if (
      patch.kind === 'declareResourceBlock' &&
      patch.targetId === resourceEntity &&
      patch.choices?.plan?.overbook
    )
      return patch.choices.plan;
  return undefined;
}

/**
 * The rule reads its field through the unit's availability. A field made after
 * the unit was first booked got its place there from the rule; one that was
 * there already keeps it.
 */
function shrinkAvailability(
  authored: Row,
  { targetId, choices }: Declared<'declareResourceBlock'>,
  previous: readonly SingleCustomizationPatch[],
): void {
  const fieldId = choices.predicate!.fieldId;
  const booked = previous.findIndex(
    (patch) =>
      patch.kind === 'declareBookingSlot' &&
      patch.choices.resource.entityId === targetId,
  );
  if (
    !previous.some(
      (patch, index) => index > booked && makesField(patch, targetId, fieldId),
    )
  )
    return;
  for (const query of authored.queries as Row[])
    if (
      target(query.sourceEntity) === targetId &&
      target((query.readModel as Row | undefined)?.capability) ===
        BOOKING_AVAILABILITY_CAPABILITY &&
      Array.isArray(query.selections)
    )
      query.selections = (query.selections as Row[]).filter(
        (selection) => target(selection.field) !== fieldId,
      );
}

/** Whether this recorded change made the field: a choice, or the stage. */
function makesField(
  patch: SingleCustomizationPatch,
  entity: string,
  fieldId: string,
): boolean {
  if (patch.kind === 'declareLifecycle')
    return (
      patch.entity === entity &&
      fieldId === entity.replace(':entity.', ':derived_state_field.machine.')
    );
  if (patch.kind !== 'addField' || patch.entity !== entity) return false;
  const local = localOf(entity);
  const key = patch.key ?? slug(patch.field.label);
  return [`${local}_${key}`, `custom_${local}_${key}`].some(
    (one) => fieldId === entity.replace(/:entity\..*$/u, `:field.${one}`),
  );
}

/** A step says again what its own change said of who has the record. */
function unsayStep(
  authored: Row,
  answer: { entity: string; action: string; link: string },
  previous: readonly SingleCustomizationPatch[],
): void {
  const action = slug(answer.action);
  for (const machine of authored.stateMachines as Row[]) {
    if (machine.lifecycle === 'retired') continue;
    if (target(machine.entity) !== answer.entity) continue;
    for (const move of machine.transitions as Row[]) {
      if (slug(String(move.label)) !== action) continue;
      for (const step of (move.linkedSteps ?? []) as Row[]) {
        if (step.operationKind !== 'move' || step.relationId !== answer.link)
          continue;
        const own = previous.findLast(
          (patch) =>
            patch.kind === 'addLinkedStep' &&
            !patch.remove &&
            patch.entity === answer.entity &&
            patch.link === answer.link &&
            patch.operation === step.operationId &&
            slug(patch.action) === action,
        );
        if (own?.kind !== 'addLinkedStep') continue;
        delete step.keeps;
        if (own.keeps) step.keeps = true;
      }
    }
  }
}

export function takeOffBookingClass(
  authored: Row,
  declared: Declared<'declareBookingClass'>,
): void {
  const made = new Set<unknown>(Object.values(declared.choices.operationIds));
  const operations = (authored.operations as Row[]).filter(
    (operation) => !made.has(operation.operationId),
  );
  if (operations.length === (authored.operations as Row[]).length) return;
  authored.operations = operations;
  // The class asked for the booking engine; a role that is left still does.
  if (
    !operations.some(
      ({ effect }) =>
        target((effect as Row | undefined)?.capability) === BOOKING_CAPABILITY,
    )
  )
    authored.capabilityRequirements = (
      authored.capabilityRequirements as Row[]
    ).filter(({ capabilityId }) => capabilityId !== BOOKING_CAPABILITY);
}
