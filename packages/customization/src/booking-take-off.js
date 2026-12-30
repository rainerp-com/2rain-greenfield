import { BOOKING_AVAILABILITY_CAPABILITY, BOOKING_CAPABILITY, canonicalize, } from '@north-star/canonical-model';
import { slug } from '../../canonical-model/src/record-field.js';
/**
 * WRITTEN-AT-APPLY-1 (design review, point 1): what taking a booking rule or a
 * reservable class off removes from the design it is given: exactly what the
 * declaration it names put there. The next change starts from the stored,
 * live design, so a removal can no longer count on the whole chain being made
 * again without that declaration.
 *
 * Where the chain IS made again (a platform upgrade), the declaration is made
 * too and taken off here. Only on a base that no longer carries what it names
 * is it passed over (`madeAsRecorded`); then there is nothing to take off.
 */
const target = (value) => String(value?.targetId);
const same = (left, right) => left !== undefined &&
    canonicalize(left) === canonicalize(right);
const bookingOf = (operation) => operation.booking;
const localOf = (id) => id.slice(id.lastIndexOf('.') + 1);
export function takeOffBookingRule(authored, declared, previous) {
    const operations = authored.operations;
    if (declared.kind === 'declareResourceEligibility') {
        const slots = new Set(declared.choices.anchors.map((a) => a.slotId));
        for (const operation of operations) {
            const booking = bookingOf(operation);
            // On the Hold it names, and on the Overbook action copied from it.
            if (booking &&
                slots.has(String(booking.slotId)) &&
                same(booking.resourceEligibility, declared.choices.predicate))
                delete booking.resourceEligibility;
        }
        return;
    }
    const resourceEntity = declared.targetId;
    const { predicate, plan } = declared.choices;
    for (const operation of operations) {
        const booking = bookingOf(operation);
        if (!booking)
            continue;
        for (const [carrier, type] of [
            ['resourceBlocks', booking.resourceEntity],
            ['memberBlocks', booking.memberEntity],
        ])
            if (predicate &&
                type === resourceEntity &&
                same(booking[carrier], predicate))
                delete booking[carrier];
        if (!plan || booking.resourceEntity !== resourceEntity)
            continue;
        if (booking.overbook === undefined)
            delete booking.resourcePlan;
        else if (operation.lifecycle !== 'retired') {
            // The Overbook action is retired, never dropped; its permission stays.
            // It says the plan it was first made for, as when the chain is made.
            operation.lifecycle = 'retired';
            booking.resourcePlan = structuredClone(firstOverbookPlan(previous, resourceEntity) ?? plan);
        }
    }
    if (predicate)
        shrinkAvailability(authored, declared, previous);
}
function firstOverbookPlan(previous, resourceEntity) {
    for (const patch of previous)
        if (patch.kind === 'declareResourceBlock' &&
            patch.targetId === resourceEntity &&
            patch.choices?.plan?.overbook)
            return patch.choices.plan;
    return undefined;
}
/**
 * The rule reads its field through the unit's availability. A field made after
 * the unit was first booked got its place there from the rule; one that was
 * there already keeps it.
 */
function shrinkAvailability(authored, { targetId, choices }, previous) {
    const fieldId = choices.predicate.fieldId;
    const booked = previous.findIndex((patch) => patch.kind === 'declareBookingSlot' &&
        patch.choices.resource.entityId === targetId);
    if (!previous.some((patch, index) => index > booked && makesField(patch, targetId, fieldId)))
        return;
    for (const query of authored.queries)
        if (target(query.sourceEntity) === targetId &&
            target(query.readModel?.capability) ===
                BOOKING_AVAILABILITY_CAPABILITY &&
            Array.isArray(query.selections))
            query.selections = query.selections.filter((selection) => target(selection.field) !== fieldId);
}
/** Whether this recorded change made the field: a choice, or the stage. */
function makesField(patch, entity, fieldId) {
    if (patch.kind === 'declareLifecycle')
        return (patch.entity === entity &&
            fieldId === entity.replace(':entity.', ':derived_state_field.machine.'));
    if (patch.kind !== 'addField' || patch.entity !== entity)
        return false;
    const local = localOf(entity);
    const key = patch.key ?? slug(patch.field.label);
    return [`${local}_${key}`, `custom_${local}_${key}`].some((one) => fieldId === entity.replace(/:entity\..*$/u, `:field.${one}`));
}
/** What the change that made this step said of who has the record after it. */
export function firstWord(answer, operation, previous) {
    const own = previous.findLast((patch) => patch.kind === 'addLinkedStep' &&
        !patch.remove &&
        patch.entity === answer.entity &&
        patch.link === answer.link &&
        patch.operation === operation &&
        slug(patch.action) === slug(answer.action));
    return own?.kind === 'addLinkedStep' ? own.keeps === true : undefined;
}
export function takeOffBookingClass(authored, declared) {
    const made = new Set(Object.values(declared.choices.operationIds));
    const operations = authored.operations.filter((operation) => !made.has(operation.operationId));
    if (operations.length === authored.operations.length)
        return;
    authored.operations = operations;
    // The class asked for the booking engine; a role that is left still does.
    if (!operations.some(({ effect }) => target(effect?.capability) === BOOKING_CAPABILITY))
        authored.capabilityRequirements = authored.capabilityRequirements.filter(({ capabilityId }) => capabilityId !== BOOKING_CAPABILITY);
}
