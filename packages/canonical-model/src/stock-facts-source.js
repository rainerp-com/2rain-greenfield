import { sourceOfOneRecord, toldColumns } from './engine-source-shape.js';
import { registerEngineSourceProvider } from './engine-sources.js';
import { active, rows, stockOfType, target } from './record-fact.js';
/** LINE-OWED-1, RETURN-PART-2, BOOKED-STOCK-1 and SUPPLIER-CREDIT-1 as others
 * may list them: what stock a record took, still has and waits to be credited
 * for, and what bookings hold of an item. */
const N = 'northstar.outstanding';
export const TAKEN_SOURCE = `${N}:source.taken_and_owed`;
export const SLIP_SOURCE = `${N}:source.slip_still_out`;
export const BOOKED_SOURCE = `${N}:source.held_by_bookings`;
export const CREDIT_EXPECTED_SOURCE = `${N}:source.credit_expected`;
export const TAKEN_COLUMNS = toldColumns(N, [
    ['line', 'Line'],
    ['unit', 'Unit'],
    ['ordered', 'Ordered'],
    ['taken', 'Taken'],
    ['put_back', 'Put back'],
    ['not_again', 'Not sent again'],
    ['owed', 'Still owed'],
    ['billed', 'Billed by button'],
    ['to_bill', 'Still to bill by button'],
]);
export const SLIP_COLUMNS = toldColumns(N, [
    ['line', 'Line'],
    ['unit', 'Unit'],
    ['taken', 'Taken'],
    ['put_back', 'Put back'],
    ['not_again', 'Not sent again'],
    ['out', 'Still out'],
]);
export const BOOKED_COLUMNS = toldColumns(N, [
    ['item', 'Item'],
    ['place', 'Place'],
    ['on_hand', 'On hand'],
    ['booked', 'Booked'],
    ['reserved', 'Reserved for orders'],
    ['free', 'Free to take'],
    ['units', 'Units'],
]);
export const CREDIT_EXPECTED_COLUMNS = toldColumns(N, [
    ['return', 'Return'],
    ['open', 'Not credited yet'],
    ['went_back', 'Went back'],
    ['amount', 'Credit expected'],
]);
registerEngineSourceProvider({
    provider: N,
    sources: (revision) => {
        const operations = rows(revision, 'operations').filter(active);
        const taking = operations.flatMap((one) => {
            const line = one.lineStock;
            return line ? [line] : [];
        });
        /** The record type an operation acts on. */
        const actsOn = (operationId) => operations.flatMap((one) => one.operationId === operationId
            ? [target(one.effect?.entity)]
            : []);
        const items = rows(revision, 'entities').flatMap((one) => {
            const entityId = String(one.entityId);
            return entityId.endsWith(':entity.item') ? [entityId] : [];
        });
        const bookedStock = operations.some((one) => {
            const booking = one.booking;
            return (booking &&
                stockOfType(operations, String(booking.memberEntity ?? booking.resourceEntity)) !== null);
        });
        const back = operations.flatMap((one) => {
            const block = one.documentPosting;
            return block?.effect === 'sendBack'
                ? [String(block.header?.entity)]
                : [];
        });
        // Told on the return, and on the supplier that owes the credit.
        const sentBack = back.length
            ? [
                ...back,
                ...rows(revision, 'entities').flatMap((one) => String(one.entityId).endsWith(':entity.party')
                    ? [String(one.entityId)]
                    : []),
            ]
            : [];
        return [
            ...sourceOfOneRecord(revision, {
                sourceId: TAKEN_SOURCE,
                label: 'Taken and still owed',
                row: 'One line of this record that takes from stock.',
                columns: TAKEN_COLUMNS,
                typeIds: taking.map((one) => String(one.host.entity)),
            }),
            ...sourceOfOneRecord(revision, {
                sourceId: SLIP_SOURCE,
                label: 'Taken with this slip and still out',
                row: 'One line of this slip.',
                columns: SLIP_COLUMNS,
                typeIds: taking
                    .flatMap((one) => actsOn(one.slip.issueOperation))
                    .filter(Boolean),
            }),
            ...sourceOfOneRecord(revision, {
                sourceId: BOOKED_SOURCE,
                label: 'Held by bookings',
                row: 'One item at one place, with what bookings hold of it.',
                columns: BOOKED_COLUMNS,
                typeIds: bookedStock ? items : [],
            }),
            ...sourceOfOneRecord(revision, {
                sourceId: CREDIT_EXPECTED_SOURCE,
                label: 'Returned, credit expected',
                row: 'One return of billed goods the supplier has not credited yet.',
                columns: CREDIT_EXPECTED_COLUMNS,
                typeIds: sentBack,
            }),
        ];
    },
});
