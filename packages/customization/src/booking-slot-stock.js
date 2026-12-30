import { createHash } from 'node:crypto';
import { canonicalize, CanonicalIdSchema } from '@north-star/canonical-model';
import { z } from 'zod';
import { kindsNameTheirMembers } from '../../canonical-model/src/booking-kind.js';
import { STOCK_TRANSFER_BINDING_VERSION } from '../../canonical-model/src/document-posting-schema.js';
import { INVENTORY_DOCUMENT_POSTING_ENGINE } from '../../canonical-model/src/inventory-document-posting.js';
import { classifyLinkDependents, linkSetMayBeEmitted, } from '../../canonical-model/src/link-set-dependents.js';
import { relationLabels } from './relation-labels.js';
/**
 * UNIT-STOCK-2: a bookable record that is also stock. The owner says, for one
 * tracked booking role, which link of the booked record is its item, where it
 * sits and where it is when it is out; the role's confirmed Hand over and
 * Return then move one of that item between the two places, in the same step.
 *
 * It is a setting of an existing role (`addBookingSlotTasks` with `stock`),
 * never part of the role's own revision: a later member replaces it, and
 * `stock: null` removes it. The stock operation it declares has its own
 * permission (ruling K1, amendment C), as every owner-built stock action has.
 * The compiler (`stockTransferProblem`) stays the authority; this file says the
 * same things in words where the owner chooses.
 */
const id = CanonicalIdSchema;
const link = z.strictObject({
    operationId: id,
    permissionId: id,
    item: id,
    location: id,
    outLocation: id,
    /** LOT-SERIAL-2: the text field that is the booked record's own number. */
    trackingNumber: id.optional(),
    /** MOVE-IN-BOOKS-1: the place it sits at may be put right on a saved record. */
    placeChanges: z.literal(true).optional(),
});
export const slotStockChoices = z.strictObject({ stock: link.nullable() });
export const slotStockDraft = [
    z.strictObject({
        action: z.literal('linkStock'),
        slotId: z.string().max(200),
        /** Listed links of the booked record. */
        item: id,
        location: id,
        outLocation: id,
        /** Listed text field; left out, it is the record's name. */
        trackingNumber: id.optional(),
        /** Whether the place may be changed on a record that is saved already. */
        placeChanges: z.literal(true).optional(),
    }),
    z.strictObject({
        action: z.literal('unlinkStock'),
        slotId: z.string().max(200),
    }),
];
const rows = (source, key) => {
    const value = source?.[key];
    return Array.isArray(value) ? value : [];
};
const active = (row) => row !== undefined && row.lifecycle !== 'retired';
const target = (value) => String(value?.targetId ?? '');
const ns = (value) => value.split(':')[0];
const ref = (kind, targetId) => ({
    kind,
    targetId,
    schemaVersion: 'v6',
});
export function slotStockIds(slotId) {
    const at = (kind) => slotId.replace(':slot.', `:${kind}.`) + '_move_stock';
    return { operationId: at('operation'), permissionId: at('permission') };
}
export function slotStockRevision(slotId, c) {
    return (ns(slotId) +
        ':revision.bk_' +
        createHash('sha256')
            .update(canonicalize(['booking.slotStock/v1', slotId, c]))
            .digest('hex'));
}
const bookingOf = (op) => op.booking;
/** The operations of a role that move stock when it is linked. */
const movers = (role) => [role.start, role.back, role.exchange, role.correction].filter((op) => op !== undefined);
/** Every tracked role of single records: its Hand over and its Return. */
function trackedRoles(source) {
    const ops = rows(source, 'operations').filter((op) => active(op) &&
        bookingOf(op)?.bindingVersion === 'booking.fulfilment/v1' &&
        bookingOf(op).kind === 'unit' &&
        bookingOf(op).fulfilmentMode === 'tracked');
    return ops
        .filter((op) => bookingOf(op).operation === 'start')
        .flatMap((start) => {
        const b = bookingOf(start);
        const back = ops.find((op) => bookingOf(op).slotId === b.slotId &&
            bookingOf(op).operation === 'return');
        const exchange = ops.find((op) => bookingOf(op).slotId === b.slotId &&
            bookingOf(op).operation === 'swap');
        const correction = ops.find((op) => bookingOf(op).slotId === b.slotId &&
            bookingOf(op).operation === 'correctActuals' &&
            bookingOf(op).records === undefined);
        return back
            ? [
                {
                    slotId: String(b.slotId),
                    owner: String(b.ownerEntity),
                    resource: String(b.resourceEntity),
                    start,
                    back,
                    ...(exchange && { exchange }),
                    ...(correction && { correction }),
                },
            ]
            : [];
    });
}
const labelOf = (source, entityId) => String(rows(source, 'entities').find((e) => e.entityId === entityId)?.label ??
    entityId);
const roleLabel = (role) => String(role.start.label ?? role.slotId).replace(/^Hand over /u, '');
/** The booked record's own links to one item, or to one place. */
function stockLinks(source, resource, family) {
    const label = relationLabels(source);
    return rows(source, 'relations')
        .filter((r) => active(r) &&
        r.ownership === 'reference' &&
        r.cardinality === 'manyToOne' &&
        target(r.sourceEntity) === resource &&
        target(r.targetEntity) === `${ns(resource)}:entity.${family}`)
        .map((r) => ({
        id: String(r.relationId),
        label: label(String(r.relationId)),
        ...(r.required === true ? {} : { mayBeEmpty: true }),
    }));
}
/** LOT-SERIAL-2: the booked record's text fields, its name first: one of them
 * is its own number, under which it leaves and comes back. */
function ownNumbers(source, resource) {
    const name = resource.replace(':entity.', ':field.') + '_name';
    return rows(source, 'fields')
        .filter((f) => active(f) &&
        target(f.entity) === resource &&
        f.fieldType?.kind === 'textFieldType')
        .map((f) => ({ id: String(f.fieldId), label: String(f.label) }))
        .sort((a, b) => Number(b.id === name) - Number(a.id === name));
}
export const SLOT_STOCK_SENTENCES = Object.freeze({
    notTracked: (role) => `Stock moves with a hand-over and a return, and “${role}” records neither. Choose a role that tracks them.`,
    company: (resource) => `${resource} is shared by every company, and stock belongs to one. Choose a record type whose records belong to one company.`,
    item: (resource) => `${resource} needs a link to an Item, so each one can say what it is in stock. Add that link first.`,
    places: (resource) => `${resource} needs two links to Locations: where it sits when it is available, and where it is when it is out. Add them first.`,
    samePlace: 'Choose two different links: where it sits when it is available, and where it is when it is out.',
    notItem: (resource, labels) => `Choose the link of ${resource} that says which item it is: ${labels.join(', ')}.`,
    notPlace: (resource, labels) => `Choose links of ${resource} to Locations: ${labels.join(', ')}.`,
    notNumber: (resource, labels) => `Choose the field of ${resource} that is its own number: ${labels.join(', ')}.`,
    set: (role) => `“${role}” is part of a set that is handed over together, and a set does not move stock yet. Take it out of the set first.`,
    reservable: (resource) => `${resource} is also reserved by quantity through a group it belongs to, which would hand it over without its stock. It cannot be linked to stock.`,
    unchanged: (role) => `“${role}” already moves this stock between these places.`,
    notLinked: (role) => `“${role}” moves no stock, so there is nothing to remove.`,
    noEdit: (resource) => `A saved ${resource} cannot be edited, so its place cannot be changed either.`,
    placeRests: (resource, link, eligibility) => `“${link}” of a saved ${resource} cannot be changed later, because ${eligibility ? 'a booking rule chooses by it' : 'another rule of this app reads it'}. Take that rule off first, or leave the place as it is.`,
    engine: 'This app declares stock in a way this change cannot reuse, so a role cannot move it.',
    taken: (id) => `${id} already exists.`,
});
/** Why this role cannot move stock at all, whatever is chosen; or null. The
 * compiler refuses each of these again, for any door. */
function roleProblem(source, role) {
    const resource = labelOf(source, role.resource);
    const name = roleLabel(role);
    if (!rows(source, 'entities').some((e) => e.entityId === role.resource &&
        active(e) &&
        e.companyOwnership === 'entityOwned'))
        return SLOT_STOCK_SENTENCES.company(resource);
    const operations = rows(source, 'operations').filter(active);
    const own = new Set(operations
        .filter((op) => bookingOf(op)?.slotId === role.slotId)
        .map((op) => String(op.operationId)));
    for (const op of operations) {
        const b = bookingOf(op);
        if ((b?.bindingVersion === 'booking.kit/v1' ||
            b?.bindingVersion === 'booking.exactSet/v1') &&
            (b.memberOperations ?? []).some((m) => own.has(m)))
            return SLOT_STOCK_SENTENCES.set(name);
    }
    // KIND-COUNT-1: a kind that books the picked one by name moves its stock.
    if (!kindsNameTheirMembers(operations, role.resource))
        return SLOT_STOCK_SENTENCES.reservable(resource);
    if (!stockLinks(source, role.resource, 'item').length)
        return SLOT_STOCK_SENTENCES.item(resource);
    if (stockLinks(source, role.resource, 'location').length < 2)
        return SLOT_STOCK_SENTENCES.places(resource);
    return null;
}
const stockOf = (source, role) => {
    const operationId = bookingOf(role.start).stock
        ?.operationId;
    return rows(source, 'operations').find((op) => active(op) && op.operationId === operationId);
};
/** MOVE-IN-BOOKS-1: the operation that changes this link on a saved record. */
const placeChangeId = (link) => link.replace(':relation.', ':operation.') + '_change_place';
export const placeChange = (source, link) => rows(source, 'operations').find((op) => active(op) && op.operationId === placeChangeId(link));
/**
 * One operation for the one link that says where the record sits, under the
 * type's own right to edit it; none when the owner did not choose it, or when
 * the link is not that place any more. The engine is LINK-SET-LATER's: always a
 * person's yes, with its line in the history; the writer asks the stock.
 */
function settlePlaceChange(authored, resource, place) {
    const operations = authored.operations;
    for (const { id: link } of stockLinks(authored, resource, 'location')) {
        const held = placeChange(authored, link);
        if (held && link !== place)
            held.lifecycle = 'retired';
    }
    if (!place || placeChange(authored, place))
        return null;
    // The closed list of what may rest on a link (link-set-dependents.ts): what
    // it does not know, or names as never, gets no such operation.
    const resting = classifyLinkDependents(authored, place);
    if (!linkSetMayBeEmitted(resting))
        return SLOT_STOCK_SENTENCES.placeRests(labelOf(authored, resource), relationLabels(authored)(place), resting.references.some(({ path }) => path.includes('.booking.resourceEligibility.')));
    const update = operations.find((op) => active(op) &&
        op.effect?.kind === 'updateRecordEffect' &&
        target(op.effect.entity) === resource);
    if (!update)
        return SLOT_STOCK_SENTENCES.noEdit(labelOf(authored, resource));
    const operationId = placeChangeId(place);
    const retired = operations.findIndex((op) => op.operationId === operationId);
    if (retired >= 0)
        operations.splice(retired, 1);
    operations.push({
        kind: 'operationDefinition',
        schemaVersion: 'v6',
        tier: 'o0',
        operationId,
        label: `Change ${relationLabels(authored)(place)}`,
        module: structuredClone(update.module),
        permission: structuredClone(update.permission),
        readBack: structuredClone(update.readBack),
        confirmation: 'humanRequired',
        effect: {
            kind: 'setRelationEffect',
            schemaVersion: 'v6',
            entity: ref('entityReference', resource),
            relationId: place,
        },
    });
    return null;
}
/** The catalog the Customize form and the AI drafter share. */
export function slotStockTargets(source) {
    const roles = trackedRoles(source);
    const about = (role) => ({
        slotId: role.slotId,
        role: roleLabel(role),
        ownerLabel: labelOf(source, role.owner),
    });
    return roles
        .map((role) => {
        const others = roles.filter((r) => r.resource === role.resource && r.slotId !== role.slotId);
        const roleLinks = stockOf(source, role)?.documentPosting?.roles;
        const linked = roleLinks && {
            ...roleLinks,
            ...(placeChange(source, roleLinks.location) && {
                placeChanges: true,
            }),
        };
        const problem = [role, ...others]
            .map((r) => roleProblem(source, r))
            .find((p) => p !== null);
        return {
            ...about(role),
            resource: role.resource,
            resourceLabel: labelOf(source, role.resource),
            items: stockLinks(source, role.resource, 'item'),
            locations: stockLinks(source, role.resource, 'location'),
            numbers: ownNumbers(source, role.resource),
            together: others.map(about),
            ...(linked ? { linked } : {}),
            ...(problem ? { problem } : {}),
        };
    })
        .sort((a, b) => `${a.ownerLabel} ${a.role}`.localeCompare(`${b.ownerLabel} ${b.role}`));
}
/** UNIT-LINK-LATER-1: what an empty link means, for the form and the reviewer. */
export const emptyStockLinks = (resource, labels, 
/** MOVE-IN-BOOKS-1: the place, where a saved record may change it. */
fillable) => {
    if (!labels.length)
        return '';
    const named = (of) => of.map((l) => `“${l}”`).join(' or ');
    const stays = labels.filter((l) => l !== fillable);
    return ` A ${resource} with an empty ${named(labels)} cannot be handed over until it is filled in.${stays.length === labels.length
        ? ` Records of ${resource} that exist already and have one empty cannot be handed over at all for now: no page can fill it in on them yet.`
        : ` “${fillable}” can be filled in on the page of a record that exists already.${stays.length ? ` No page can fill in ${named(stays)} on it yet.` : ''}`}`;
};
export const PLACE_CHANGES_SENTENCE = 'If you let the place be changed later, whoever may edit the record can put it right, with a yes: only while it is not booked or out, and only after its stock was moved there.';
/** The sentence the form shows: what the owner turns on, in full. */
export function slotStockSentence(t) {
    const also = t.together.length
        ? ` ${t.together.map((r) => `“${r.role}” on ${r.ownerLabel}`).join(' and ')} also ${t.together.length === 1 ? 'hands' : 'hand'} a ${t.resourceLabel} over, so ${t.together.length === 1 ? 'it is' : 'they are'} changed with it.`
        : '';
    return `When a person confirms Hand over for “${t.role}” on a ${t.ownerLabel}, one of the ${t.resourceLabel}'s item moves in stock from where it sits to where it is when it is out; Return moves it back to where it left from. The confirmation shows the item and both places. The person needs the permission to move this stock as well as the one to hand over. The value of stock does not change. An item followed by lot or serial number moves under the ${t.resourceLabel}'s own number, so nobody types it twice. ${PLACE_CHANGES_SENTENCE}${emptyStockLinks(t.resourceLabel, [...t.items, ...t.locations]
        .filter((l) => l.mayBeEmpty)
        .map((l) => l.label))} A ${t.resourceLabel} already handed over when its role is first linked is not moved, and its return moves no stock.${also}`;
}
/** The members for a listed role: it, and every role that hands the same
 * record over. Anything not listed is refused here, before apply. */
export function draftSlotStock(targets, choice) {
    const t = targets.find((x) => x.slotId === choice.slotId);
    if (!t)
        throw new Error(targets.length
            ? `Choose a listed booking role that tracks hand-over and return: ${targets.map((x) => `${x.role} on ${x.ownerLabel}`).join(', ')}.`
            : 'No booking role tracks hand-over and return yet. Add one first.');
    if (choice.action === 'unlinkStock') {
        if (!t.linked)
            throw new Error(SLOT_STOCK_SENTENCES.notLinked(t.role));
    }
    else {
        if (t.problem)
            throw new Error(t.problem);
        if (!t.items.some((l) => l.id === choice.item))
            throw new Error(SLOT_STOCK_SENTENCES.notItem(t.resourceLabel, t.items.map((l) => l.label)));
        if (![choice.location, choice.outLocation].every((c) => t.locations.some((l) => l.id === c)))
            throw new Error(SLOT_STOCK_SENTENCES.notPlace(t.resourceLabel, t.locations.map((l) => l.label)));
        if (choice.location === choice.outLocation)
            throw new Error(SLOT_STOCK_SENTENCES.samePlace);
        if (choice.trackingNumber !== undefined &&
            !t.numbers.some((f) => f.id === choice.trackingNumber))
            throw new Error(SLOT_STOCK_SENTENCES.notNumber(t.resourceLabel, t.numbers.map((f) => f.label)));
    }
    // MOVE-IN-BOOKS-1: the place belongs to the record, so a choice about it alone
    // is one member, not one for each role that hands the record over.
    const movesAlready = (slotId) => {
        const linked = targets.find((x) => x.slotId === slotId)?.linked;
        return (choice.action === 'linkStock' &&
            linked?.item === choice.item &&
            linked.location === choice.location &&
            linked.outLocation === choice.outLocation &&
            linked.trackingNumber === (choice.trackingNumber ?? t.numbers[0]?.id));
    };
    const slots = [t, ...t.together].filter(({ slotId }) => choice.action === 'linkStock'
        ? slotId === t.slotId || !movesAlready(slotId)
        : targets.find((x) => x.slotId === slotId)?.linked);
    return slots.map(({ slotId }) => {
        const choices = slotStockChoices.parse({
            stock: choice.action === 'unlinkStock'
                ? null
                : {
                    ...slotStockIds(slotId),
                    item: choice.item,
                    location: choice.location,
                    outLocation: choice.outLocation,
                    ...((choice.trackingNumber ?? t.numbers[0]?.id) && {
                        trackingNumber: choice.trackingNumber ?? t.numbers[0].id,
                    }),
                    ...(choice.placeChanges && { placeChanges: true }),
                },
        });
        return {
            kind: 'addBookingSlotTasks',
            slotId,
            revision: slotStockRevision(slotId, choices),
            choices,
        };
    });
}
/** Writes, replaces or removes one role's stock setting. Returns the plain
 * sentence of a refusal, with the ID it is about. */
export function applySlotStock(authored, slotId, choices, name) {
    const refuse = (sentence, subject = slotId) => ({
        sentence,
        subject,
    });
    const role = trackedRoles(authored).find((r) => r.slotId === slotId);
    if (!role)
        return refuse(SLOT_STOCK_SENTENCES.notTracked(name));
    const operations = authored.operations;
    const permissions = authored.permissions;
    const { stock } = choices;
    const held = stockOf(authored, role);
    if (!stock) {
        if (!held)
            return refuse(SLOT_STOCK_SENTENCES.notLinked(name));
        held.lifecycle = 'retired';
        for (const op of movers(role))
            delete bookingOf(op).stock;
        settlePlaceChange(authored, role.resource, null);
        return null;
    }
    const ids = slotStockIds(slotId);
    if (stock.operationId !== ids.operationId ||
        stock.permissionId !== ids.permissionId)
        return refuse(SLOT_STOCK_SENTENCES.notTracked(name), stock.operationId);
    const problem = roleProblem(authored, role);
    if (problem)
        return refuse(problem);
    const resource = labelOf(authored, role.resource);
    const items = stockLinks(authored, role.resource, 'item');
    const places = stockLinks(authored, role.resource, 'location');
    if (!items.some((l) => l.id === stock.item))
        return refuse(SLOT_STOCK_SENTENCES.notItem(resource, items.map((l) => l.label)), stock.item);
    for (const place of [stock.location, stock.outLocation])
        if (!places.some((l) => l.id === place))
            return refuse(SLOT_STOCK_SENTENCES.notPlace(resource, places.map((l) => l.label)), place);
    if (stock.location === stock.outLocation)
        return refuse(SLOT_STOCK_SENTENCES.samePlace, stock.location);
    const numbers = ownNumbers(authored, role.resource);
    if (stock.trackingNumber !== undefined &&
        !numbers.some((f) => f.id === stock.trackingNumber))
        return refuse(SLOT_STOCK_SENTENCES.notNumber(resource, numbers.map((f) => f.label)), stock.trackingNumber);
    const engine = INVENTORY_DOCUMENT_POSTING_ENGINE.capabilityId;
    if (!rows(authored, 'capabilityRequirements').some((r) => r.capabilityId === engine && active(r)))
        return refuse(SLOT_STOCK_SENTENCES.engine, engine);
    const linked = {
        item: stock.item,
        location: stock.location,
        outLocation: stock.outLocation,
        ...(stock.trackingNumber !== undefined && {
            trackingNumber: stock.trackingNumber,
        }),
    };
    const changed = (placeChange(authored, stock.location) !== undefined) !==
        (stock.placeChanges === true);
    /** Once what the role moves is written: the closed list reads the design. */
    const settled = () => {
        const unsettled = settlePlaceChange(authored, role.resource, stock.placeChanges ? stock.location : null);
        return unsettled ? refuse(unsettled, stock.location) : null;
    };
    if (held) {
        const block = held.documentPosting;
        if (canonicalize(block.roles) === canonicalize(linked) && !changed)
            return refuse(SLOT_STOCK_SENTENCES.unchanged(name));
        held.documentPosting = { ...block, roles: linked };
        return settled();
    }
    // The same link made again after it was removed: its operation and
    // permission come back under the same IDs.
    const retired = operations.findIndex((op) => op.operationId === ids.operationId);
    if (retired >= 0) {
        if (active(operations[retired]) ||
            operations[retired].documentPosting
                ?.bindingVersion !== STOCK_TRANSFER_BINDING_VERSION)
            return refuse(SLOT_STOCK_SENTENCES.taken(ids.operationId));
        operations.splice(retired, 1);
    }
    else if (permissions.some((p) => p.permissionId === ids.permissionId))
        return refuse(SLOT_STOCK_SENTENCES.taken(ids.permissionId));
    else
        permissions.push({
            kind: 'permissionDefinition',
            schemaVersion: 'v6',
            permissionId: ids.permissionId,
            action: 'transition',
            label: `Move ${resource} stock with ${name}`,
            resource: ref('entityReference', role.resource),
        });
    // The booked record is read back by the get its role already reads it by.
    const read = rows(authored, 'queries').find((q) => active(q) &&
        q.queryType === 'get' &&
        q.tier === 'q0' &&
        !q.readModel &&
        target(q.sourceEntity) === role.resource &&
        target(q.permission) === bookingOf(role.start).resourceReadPermission);
    operations.push({
        kind: 'operationDefinition',
        schemaVersion: 'v6',
        tier: 'o1',
        operationId: ids.operationId,
        label: `Move ${resource} stock with ${name}`,
        module: structuredClone(role.start.module),
        permission: ref('permissionReference', ids.permissionId),
        readBack: ref('queryReference', String(read.queryId)),
        confirmation: 'humanRequired',
        effect: {
            kind: 'registeredCapabilityEffect',
            schemaVersion: 'v6',
            capability: ref('capabilityReference', engine),
        },
        documentPosting: {
            bindingVersion: STOCK_TRANSFER_BINDING_VERSION,
            engine,
            effect: 'transfer',
            costing: 'quantityOnly',
            header: { entity: role.resource },
            roles: linked,
            options: {},
            custody: {
                slotId,
                out: String(role.start.operationId),
                back: String(role.back.operationId),
            },
        },
    });
    for (const op of movers(role))
        bookingOf(op).stock = { operationId: ids.operationId };
    return settled();
}
