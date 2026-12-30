import { bookedTimeRoles, BOOKED_TIME_COUNTS, } from '../../canonical-model/src/booked-time.js';
import { TOTAL_PLACES } from './derived-value.js';
import { literal } from './formula-text.js';
/** A role by the words of its Hold, as every other form calls it. */
export function bookedRoleWords(source, slotId) {
    const hold = (source.operations ?? []).find((one) => {
        const { booking } = one;
        return (booking?.slotId === slotId &&
            booking.operation === 'hold');
    });
    const label = String(hold?.label ?? slotId);
    return `“${label.startsWith('Hold ') ? label.slice(5) : label}”`;
}
export function bookedTimeOffers(definition) {
    const source = definition;
    return source.entities.flatMap((entity) => {
        if (entity.lifecycle === 'retired')
            return [];
        const entityId = String(entity.entityId);
        const roles = bookedTimeRoles({ operations: source.operations ?? [], queries: source.queries ?? [] }, entityId).map(({ slotId }) => ({
            slotId,
            label: bookedRoleWords(source, slotId).slice(1, -1),
        }));
        return roles.length
            ? [{ entityId, label: String(entity.label), roles }]
            : [];
    });
}
const NUMBER = /^\d{1,9}(?:\.\d{1,4})?$/u;
/** The change a person's choices make; null when one is not offered. */
export function draftBookedTime(offers, choice) {
    const offer = offers.find(({ entityId }) => entityId === choice.entityId);
    const { allowance } = choice;
    const names = [
        ...BOOKED_TIME_COUNTS.map((count) => choice.labels[count].trim()),
        ...(allowance ? [allowance.label.trim()] : []),
    ];
    if (!offer?.roles.some(({ slotId }) => slotId === choice.slotId) ||
        names.some((name) => !name) ||
        new Set(names.map((name) => name.toLowerCase())).size !== names.length ||
        (allowance &&
            BOOKED_TIME_COUNTS.some((count) => !NUMBER.test(allowance[count]))))
        return null;
    const showOn = [...(choice.showOn ?? TOTAL_PLACES)];
    const member = (value) => ({
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: offer.entityId,
        value: { ...value, showOn },
    });
    const part = (count) => ({
        kind: 'arithmetic',
        operator: 'multiply',
        left: { kind: 'value', label: choice.labels[count].trim() },
        right: { kind: 'decimalLiteral', value: literal(allowance[count], false) },
    });
    const plus = (left, right) => ({
        kind: 'arithmetic',
        operator: 'add',
        left,
        right,
    });
    return {
        kind: 'changeSet',
        patches: [
            ...BOOKED_TIME_COUNTS.map((count) => member({
                kind: 'total',
                label: choice.labels[count].trim(),
                source: { kind: 'booking', slotId: choice.slotId, count },
            })),
            ...(allowance
                ? [
                    member({
                        kind: 'derivedTotal',
                        label: allowance.label.trim(),
                        expression: plus(plus(part('months'), part('weeks')), part('days')),
                        scale: Math.max(...BOOKED_TIME_COUNTS.map((count) => literal(allowance[count], false).split('.')[1]?.length ?? 0)),
                    }),
                ]
                : []),
        ],
    };
}
