import { COMPANY_ACCESS_INDEX } from '@north-star/canonical-model';
import { applyCustomizationPatches } from './apply.js';
import { recordTypeEntityId, slug } from './apply/shared.js';
import { slotExchangeMember } from './booking-slot-exchange.js';
import { draftSlotStock, slotStockTargets } from './booking-slot-stock.js';
import { bookableResourceTargets, bookingOwnerTargets, draftBookableResource, draftBookingSlot, } from './booking-slot.js';
export const STOCKED_BOOKING_LINKS = Object.freeze({
    itemLink: 'Stock item',
    homeLink: 'Kept at',
    outLink: 'Out at',
});
/** The booked record type's three required links: its item and two places. */
export function stockLinkMembers(booked, names) {
    const link = (label, target) => ({
        kind: 'addLink',
        entity: booked,
        label,
        target: `${booked.split(':')[0]}:entity.${target}`,
        required: true,
    });
    return [
        link(names.itemLink, 'item'),
        link(names.homeLink, 'location'),
        link(names.outLink, 'location'),
    ];
}
/** What Hand over and Return of `slotId` move, over the design as applied so
 * far; null when a named link is not one the stock form lists. */
export function slotStockMembers(applied, slotId, names) {
    const targets = slotStockTargets(applied);
    const target = targets.find((t) => t.slotId === slotId);
    const [item, home, out] = [names.itemLink, names.homeLink, names.outLink].map((name) => [...(target?.items ?? []), ...(target?.locations ?? [])].find((l) => l.label === name));
    if (!item || !home || !out)
        return null;
    return draftSlotStock(targets, {
        action: 'linkStock',
        slotId,
        item: item.id,
        location: home.id,
        outLocation: out.id,
    });
}
export function draftStockedBooking(authored, label, choice) {
    const names = [
        label,
        choice.record,
        choice.itemLink,
        choice.homeLink,
        choice.outLink,
    ];
    if (!names.every((name) => typeof name === 'string' &&
        name === name.trim() &&
        name.length > 0 &&
        name.length <= 80))
        return null;
    const base = authored;
    const ns = base.package.namespace;
    const owner = recordTypeEntityId(ns, label);
    const booked = recordTypeEntityId(ns, choice.record);
    if (owner === booked ||
        base.entities.some((e) => e.entityId === owner || e.entityId === booked))
        return null;
    const type = (name) => ({
        kind: 'addRecordType',
        label: name,
        companyOwnership: 'entityOwned',
        companyAccessIndex: COMPANY_ACCESS_INDEX,
        fields: [{ label: 'Name', type: 'text', required: true }],
    });
    const patches = [
        type(choice.record),
        ...stockLinkMembers(booked, choice),
        type(label),
    ];
    const applied = () => {
        const result = applyCustomizationPatches(authored, patches, undefined, true);
        return result.status === 'applied' ? result.authored : null;
    };
    try {
        const types = applied();
        if (!types)
            return null;
        const resources = bookableResourceTargets(types);
        const resource = draftBookableResource(resources, {
            kind: 'declareBookableResource',
            bookableResource: { action: 'declare', entityId: booked },
        });
        const slot = draftBookingSlot(resources, bookingOwnerTargets(types), {
            kind: 'declareBookingSlot',
            bookingSlot: {
                action: 'declare',
                ownerEntityId: owner,
                resourceEntityId: booked,
                role: slug(choice.record).slice(0, 40),
                roleLabel: choice.record,
                fulfilment: 'tracked',
                ...(choice.lateDays && { maxBackdateDays: choice.lateDays }),
            },
        }, [resource]);
        patches.push(resource, slot);
        const roles = applied();
        if (!roles)
            return null;
        const stock = slotStockMembers(roles, slot.slotId, choice);
        if (!stock)
            return null;
        patches.push(...stock);
        if (choice.exchange)
            patches.push(slotExchangeMember(slot.slotId, true));
    }
    catch {
        // Two links of one name, or a name the forms refuse: not a design.
        return null;
    }
    return { kind: 'changeSet', patches };
}
/** Whether a member lets a booked record be exchanged. */
export const allowsExchange = (member) => member?.kind === 'addBookingSlotTasks' &&
    !!member.choices?.exchange;
/** The named choices of such a change, to rebuild it from (never its IDs). */
export function stockedBookingTerms(patches) {
    const exchange = allowsExchange(patches[8]);
    const [record, item, home, out, owner] = patches;
    if (patches.length !== (exchange ? 9 : 8) ||
        record?.kind !== 'addRecordType' ||
        owner?.kind !== 'addRecordType' ||
        ![item, home, out].every((l) => l?.kind === 'addLink') ||
        patches[6].kind !== 'declareBookingSlot')
        return null;
    const lateDays = Number(patches[6].choices
        ?.maxBackdateDays ?? 0);
    return {
        label: String(owner.label),
        choice: {
            record: String(record.label),
            itemLink: String(item.label),
            homeLink: String(home.label),
            outLink: String(out.label),
            ...(lateDays && { lateDays }),
            ...(exchange && { exchange }),
        },
    };
}
