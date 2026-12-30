import { fulfillmentDecimal, fulfillmentQuantity } from './fulfillment.js';
export class ReservationCapacityError extends Error {
    reason;
    figures;
    name = 'ReservationCapacityError';
    code = 'RESERVATION_CAPACITY_REFUSED';
    constructor(reason, message, figures = {}) {
        super(message);
        this.reason = reason;
        this.figures = figures;
    }
}
const refuse = (reason, message, figures) => {
    throw new ReservationCapacityError(reason, message, figures);
};
/** One supplied quantity, exactly as fulfillment parses it, or refuse. */
function exact(value, what) {
    if (value === undefined || value === null)
        refuse('missing', `The ${what} is not known.`);
    if (typeof value !== 'string')
        refuse('quantity', `The ${what} is not an exact decimal.`);
    try {
        return fulfillmentQuantity(value);
    }
    catch {
        return refuse('quantity', `The ${what} is not an exact decimal.`);
    }
}
export function reservationCapacity(input) {
    const { line, place, lineFigures } = input;
    if (!place)
        refuse('missing', 'The stock at the place is not known.');
    if (!lineFigures)
        refuse('missing', "The line's shipments and holds are not known.");
    // ---- the figures must be about this line, as it was read
    if (place.releaseId !== line.releaseId ||
        lineFigures.releaseId !== line.releaseId)
        refuse('stale', 'The figures belong to another release.');
    if (place.legalEntityId !== line.legalEntityId ||
        lineFigures.legalEntityId !== line.legalEntityId ||
        lineFigures.orderId !== line.orderId ||
        lineFigures.lineId !== line.lineId ||
        place.itemId !== line.itemId ||
        lineFigures.itemId !== line.itemId ||
        place.locationId !== line.locationId)
        refuse('identity', 'The figures are for another line, item or place.');
    if (lineFigures.orderRevision !== line.orderRevision ||
        lineFigures.lineRevision !== line.lineRevision)
        refuse('stale', 'The order changed since the figures were read.');
    if (place.unit !== line.unit || lineFigures.unit !== line.unit)
        refuse('unit', `The figures are not stated in ${line.unit}.`);
    if (typeof place.usable !== 'boolean')
        refuse('missing', 'Whether the place is usable is not known.');
    // ---- exact quantities; none is assumed
    const ordered = exact(line.quantity, 'ordered quantity');
    const onHand = exact(place.onHand, 'stock on hand');
    const heldAtPlace = exact(place.held, 'quantity held at the place');
    const shipped = exact(lineFigures.shipped, 'shipped quantity');
    const heldOnLine = exact(lineFigures.held, 'quantity held for the line');
    if (ordered <= 0n ||
        shipped < 0n ||
        shipped > ordered ||
        heldOnLine < 0n ||
        heldAtPlace < 0n)
        refuse('inconsistent', 'The fulfillment figures need reconciliation.');
    const free = place.usable ? onHand - heldAtPlace : 0n;
    const open = ordered - shipped - heldOnLine;
    const smaller = free < open ? free : open;
    const reservable = smaller > 0n ? smaller : 0n;
    let requested = null;
    if (input.requested !== undefined) {
        requested = exact(input.requested, 'requested quantity');
        if (requested <= 0n)
            refuse('quantity', 'Reserve a quantity greater than zero.');
        if (free < requested)
            refuse('shortage', 'The requested quantity is not fully available at this location', {
                available: fulfillmentDecimal(free),
                requested: fulfillmentDecimal(requested),
            });
        if (open < requested)
            refuse('open', 'The requested quantity exceeds the order line open-to-ship quantity across locations', {
                openToReserve: fulfillmentDecimal(open),
                requested: fulfillmentDecimal(requested),
            });
    }
    return Object.freeze({
        releaseId: line.releaseId,
        orderId: line.orderId,
        lineId: line.lineId,
        itemId: line.itemId,
        locationId: line.locationId,
        unit: line.unit,
        onHand: fulfillmentDecimal(onHand),
        heldAtPlace: fulfillmentDecimal(heldAtPlace),
        free: fulfillmentDecimal(free),
        ordered: fulfillmentDecimal(ordered),
        shipped: fulfillmentDecimal(shipped),
        heldOnLine: fulfillmentDecimal(heldOnLine),
        open: fulfillmentDecimal(open),
        reservable: fulfillmentDecimal(reservable),
        requested: requested === null ? null : fulfillmentDecimal(requested),
        basis: 'suppliedFigures',
    });
}
