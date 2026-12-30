import { escapeIdentifier } from 'pg';
import { linkableBooking, } from '../../canonical-model/src/linked-step.js';
import { BookingOwnerLiveSchema } from '../../canonical-model/src/booking-binding-schema.js';
import { ownerBookingsQuery } from '../../runtime/src/booking-dates.js';
import { parsePinnedOperationCatalog, } from '../../runtime/src/semantic-operation-gateway.js';
import { CustodyBookingRefused, custodyBinding, readCustodyImage, } from './document-stock-custody.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import { holdLinks, readHolds } from './record-holds.js';
import { uuidV5 } from './linked-step-runner.js';
import { approvedMovement, attestUnitStock, stockTransactionEntity, unitStockKernel, unitStockLeg, unitStockRefusal, unitStockSubject, unitTransferRequest, } from './unit-stock-transfer.js';
/** The stock operation this step's unit moves with, or null: from the pinned
 * release, so a review that says nothing of stock is caught. */
export function stepStockOperation(view, step) {
    const operation = parsePinnedOperationCatalog(view.projections.operation.payload).find(({ operationId }) => operationId === step.operationId);
    return ((operation && linkableBooking(operation)?.stockOperationId) ?? null);
}
/** Whether the hand-overs of this step's booking role, and their stock, can be
 * put right in the pinned release. */
export function stepCorrects(view, step) {
    const catalog = parsePinnedOperationCatalog(view.projections.operation.payload);
    const slotId = catalog.find(({ operationId }) => operationId === step.operationId)?.booking?.slotId;
    return (slotId !== undefined &&
        catalog.some((op) => op.lifecycle === 'active' &&
            'booking' in op &&
            op.booking?.slotId === slotId &&
            op.booking.operation === 'correctActuals' &&
            op.booking.records === undefined));
}
/**
 * What the step moves now: the unit that booking has, its item, both places
 * and its own number. Null: a Return of a unit that left before its role moved
 * stock. Raises the booking's own codes for a unit that says too little
 * (`CustodyBookingRefused`). Under the module role.
 */
export async function readStepStock(client, storage, request, stockOperationId, booked) {
    const transaction = stockTransactionEntity(storage);
    if (!transaction)
        throw new Error('This release stores no stock.');
    const binding = custodyBinding(storage, stockOperationId);
    const { company, unitId, bookingId, revision, phase, at } = booked;
    const last = await unitStockLeg(client, request.context, binding, transaction, company, bookingId, revision);
    // HIRE-CORRECT-1: it went out and came back on this booking, so that
    // hand-over was taken back. This one is a way out of its own, as after an
    // exchange (`#stockOf`); without the choice nothing tells the two apart.
    const again = phase === 'out' && last?.back === true;
    if (again && !booked.corrects)
        throw new CustodyBookingRefused('booking.handedOverBefore');
    const subject = unitStockSubject(binding, transaction, {
        company,
        unitId,
        bookingId,
        phase,
        effectiveAt: at,
        leg: again ? revision + 1 : phase === 'out' ? null : (last?.leg ?? null),
    });
    const image = await readCustodyImage(client, request.context, binding, subject);
    return image && { binding, subject, image };
}
/**
 * HIRE-FAULTS-2: whether stock says of this very unit, on this booking, that it
 * moved after `at`: a hand-over of a later time was taken back. A step moves a
 * unit once, so stock would have it out twice at once and the database refuses
 * the press; the button on the record tells stock each stretch. A unit that
 * took the place of the other one has not moved and goes out. By the person's
 * own read of the bookings; false where they have none, and the database
 * decides. Outside the module role.
 */
export async function movedAfter(client, view, owner, bookingId, at) {
    const queryId = ownerBookingsQuery(view, owner.entityId);
    if (!queryId)
        return false;
    await client.query('SAVEPOINT linked_step_moved');
    let usage;
    try {
        const { rows } = await client.query('SELECT platform.booking_owner_live($1,$2,$3,$4) AS usage', [view.release.releaseId, view.pointer.fence, queryId, owner.recordId]);
        usage = rows[0].usage;
    }
    catch (error) {
        // Any other error keeps its own identity: nothing is released over it.
        if (error.code !== 'P0001')
            throw error;
        await client.query('ROLLBACK TO SAVEPOINT linked_step_moved');
    }
    await client.query('RELEASE SAVEPOINT linked_step_moved');
    if (usage === undefined)
        return false;
    const { stock } = BookingOwnerLiveSchema.parse(usage);
    const steps = stock?.find((s) => s.bookingId === bookingId)?.steps ?? [];
    return steps.some((step) => Date.parse(step.at) > Date.parse(at));
}
/**
 * Why this unit is not to leave: it stands in a stage or a state that stops
 * bookings (in repair, say), and neither the pressed record nor the one whose
 * booking it is has it there. The booking engine refuses such a unit when it is
 * handed over; this says it before the yes, and who has it. Null: it may leave.
 */
export async function unitKept(client, storage, view, step, unitId, 
/** The records of this press, which may have the unit themselves. */
own, withModuleRole) {
    const catalog = parsePinnedOperationCatalog(view.projections.operation.payload);
    const operation = catalog.find(({ operationId }) => operationId === step.operationId);
    const unitEntity = operation && linkableBooking(operation)?.resourceEntity;
    const entity = storage.entities.find((e) => e.entityId === unitEntity);
    if (!entity)
        return null;
    const blocks = new Map();
    for (const { lifecycle, booking } of catalog) {
        const block = booking?.resourceBlocks;
        if (lifecycle === 'retired' || !block)
            continue;
        if (booking.resourceEntity !== unitEntity)
            continue;
        const values = blocks.get(block.fieldId) ?? new Set();
        for (const value of block.values)
            values.add(value);
        blocks.set(block.fieldId, values);
    }
    for (const [fieldId, values] of blocks) {
        const column = entity.columns.find(({ canonicalFieldId }) => canonicalFieldId === fieldId)?.physicalName;
        if (!column)
            continue;
        const { rows } = await withModuleRole(() => client.query(`SELECT ${escapeIdentifier(column)}::text AS value FROM north_star_module.${escapeIdentifier(entity.physicalTableName)}
          WHERE tenant_id=north_star_internal.trusted_tenant_id() AND environment_id=north_star_internal.trusted_environment_id()
            AND ${escapeIdentifier(entity.recordIdentity.column)}=$1`, [unitId]));
        const value = rows[0]?.value;
        if (!value || !values.has(value))
            continue;
        const { holders } = await readHolds(client, view.release.releaseId, holdLinks(catalog).filter((link) => link.heldEntityId === unitEntity && link.heldStateFieldId === fieldId), unitId, null);
        if (holders.some(({ recordId }) => own.includes(recordId)))
            continue;
        return { fieldId, value, heldBy: holders };
    }
    return null;
}
/** What the reviewed token binds of it. */
export const reviewedStock = ({ subject, image, }) => ({
    unitId: subject.unitId,
    itemId: image.line.itemId,
    fromLocationId: image.line.fromLocationId,
    toLocationId: image.line.toLocationId,
    ...(image.line.trackingNumber !== undefined
        ? { number: image.line.trackingNumber }
        : {}),
});
/** Is what moves now what the person read? */
export const stockAsReviewed = (now, read) => {
    if (!now || !read)
        return !now && !read;
    const mine = reviewedStock(now);
    return (mine.unitId === read.unitId &&
        mine.itemId === read.itemId &&
        mine.fromLocationId === read.fromLocationId &&
        mine.toLocationId === read.toLocationId &&
        mine.number === read.number);
};
/** What the page names, each under the person's own read of it. */
export function stockToShow(storage, { binding, image: { line } }) {
    const reads = storage.documentStock?.operations.find(({ operationId }) => operationId === binding.operationId)?.reads;
    const named = (entityId, recordId) => {
        const queryId = reads?.find((read) => read.entityId === entityId)?.queryId;
        return queryId ? { entityId, queryId, recordId } : null;
    };
    const item = named(binding.item.entity.entityId, line.itemId);
    const from = named(binding.location.entity.entityId, line.fromLocationId);
    const to = named(binding.outLocation.entity.entityId, line.toLocationId);
    return item && from && to
        ? {
            operationId: binding.operationId,
            quantity: line.quantity,
            unit: line.unitId,
            item,
            from,
            to,
            ...(line.trackingNumber !== undefined
                ? { number: line.trackingNumber }
                : {}),
        }
        : null;
}
/**
 * The stock of every unit the list moves, for the one sorted lock plan the
 * press takes before any row (ruling K1; `#lockListStock`). By what the person
 * reviewed: a step whose stock differs by then is refused before it posts.
 */
export const stepStockIdentities = (scope, company, steps) => steps.flatMap(({ reviewed }) => {
    const stock = reviewed.stock;
    return stock
        ? [stock.fromLocationId, stock.toLocationId].map((locationId) => ({
            tenantId: scope.tenantId.toLowerCase(),
            environmentId: scope.environmentId.toLowerCase(),
            legalEntityId: company.toLowerCase(),
            itemId: stock.itemId.toLowerCase(),
            locationId: locationId.toLowerCase(),
        }))
        : [];
});
/** A refusal of the stock half: its code, or its own sentence. */
export class StepStockRefused extends Error {
    reason;
    sentence;
    name = 'StepStockRefused';
    constructor(reason, 
    /** Set where the booking's codes have no words for it. */
    sentence, cause) {
        super(reason ?? sentence ?? 'stock', { cause });
        this.reason = reason;
        this.sentence = sentence;
    }
}
const NOT_THERE = {
    out: 'This unit is not in stock at the place it should leave from, so nothing was done. Move its stock there, or correct where the unit is kept, then try again.',
    back: 'This unit is not in stock at the place it is out at, so nothing was done. Move its stock back there first, then try again.',
};
/**
 * Before the press's transaction, so nothing waits for the issuer's login while
 * it holds a lock: the stock approval of one reviewed step, for the movement as
 * it stands. A unit that no longer moves as reviewed is not attested: the
 * press refuses it.
 */
export async function attestStepStock(release, now, read, press) {
    if (!now || !stockAsReviewed(now, read))
        return undefined;
    const { digest } = now.image;
    const grantId = uuidV5(press.grantId, `stock\u0000${digest}`);
    await attestUnitStock(release, now.binding, now, { ...press, grantId });
    return { grantId, digest };
}
/** Posts one step's transfer with its booking, on the press's connection. */
export async function postStepStock(release, now, request, press) {
    const { client } = press.host;
    const { binding, subject, image } = now;
    const { rows } = await client.query(`SELECT current_setting('lock_timeout') AS wait,
            coalesce(current_setting('north_star.creation_action',true),'') AS action`);
    const by = {
        context: request.context,
        view: request.view,
        channel: request.channel,
        human: press.human,
        grantId: uuidV5(press.grantId, `stock\u0000${image.digest}`),
        requestKey: press.requestKey,
    };
    const trial = (movement) => client.query("SELECT set_config('north_star.tried_unit_stock',$1,true)", [
        movement,
    ]);
    if (press.attested === 'trial')
        await trial(approvedMovement(binding, now, press.requestKey));
    // Only where a step before it, of this very press, wrote on the unit: the
    // same movement of the unit's next revision. The issuer's login holds
    // nothing anybody waits for, so this ends.
    else if (press.attested?.digest !== image.digest)
        await attestUnitStock(release, binding, now, by);
    try {
        await unitStockKernel(release, binding).postUnitTransfer(request.context, press.actor, unitTransferRequest(now, {
            ...by,
            booking: {
                operationId: press.operationId,
                command: press.command,
                actor: press.bookingActor,
            },
            authorization: {
                decision: 'ALLOW',
                evaluatorVersion: press.evaluatorVersion,
                policyVersion: press.policyVersion,
            },
        }), press.host);
    }
    catch (error) {
        // The whole press goes back with it, so nothing is put right here.
        const reason = unitStockRefusal(error, subject.effectiveAt !== null);
        if (reason)
            throw new StepStockRefused(reason, null, error);
        if (error instanceof InventoryPostingError)
            switch (error.code) {
                case 'INVENTORY_STOCK_NEGATIVE':
                    throw new StepStockRefused(null, NOT_THERE[subject.phase], error);
                case 'FULFILLMENT_RESERVATION_SHORTAGE':
                    throw new StepStockRefused(null, `This unit cannot be ${subject.phase === 'out' ? 'handed over' : 'returned'} yet: its stock there is reserved for an order. Nothing was moved. Release that reservation first, then try again.`, error);
                case 'INVENTORY_FORWARD_DATE_REFUSED':
                    throw new StepStockRefused('booking.tryAgain', null, error);
                default:
                    if (error.details.reason === 'beforeBooks')
                        throw new StepStockRefused('booking.beforeBooksStart', null, error);
            }
        throw error;
    }
    if (press.attested === 'trial')
        await trial('');
    // What the press writes after this is its own again.
    await client.query(`SELECT set_config('lock_timeout',$1,true),
            set_config('north_star.creation_action',$2,true),
            set_config('north_star.request_id',$3,true)`, [rows[0].wait, rows[0].action, request.context.requestId]);
}
/**
 * LEDGER-ENTRIES-1: the places a unit moves between, which the posting locks
 * after the plan of a list with several journal entries, and so are locked
 * before it; and the units' items, which the plan itself takes.
 */
export function plannedUnitStock(storage, steps) {
    const place = storage.entities.find((e) => e.entityId.endsWith(':entity.location'))?.entityId;
    const moved = steps.flatMap(({ reviewed }) => {
        const { stock } = reviewed;
        return stock ? [stock] : [];
    });
    return {
        items: moved.map(({ itemId }) => itemId),
        places: place
            ? moved.flatMap(({ fromLocationId, toLocationId }) => [fromLocationId, toLocationId].map((recordId) => ({
                entityId: place,
                recordId,
            })))
            : [],
    };
}
