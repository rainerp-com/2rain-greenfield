import { trustedContextForRequestRuntimeView, } from '@north-star/runtime/request-runtime-view';
import { InventoryPostingError } from './inventory-posting-error.js';
import { withTrustedRequestRead } from './request-context.js';
/** The dates of one item's lots, by canonical number; for the module role. */
export async function lotDatesOf(client, company, itemId) {
    const { rows } = await client.query(`SELECT lot,expires_on::text AS expires,expired
       FROM north_star_internal.stock_lot_dates_of($1::uuid,ARRAY[$2::uuid],NULL)`, [company, itemId]);
    return new Map(rows.map(({ lot, expires, expired }) => [lot, { expires, expired }]));
}
/** The items whose lots a company gives a date. */
export async function datedItems(pool, view, company) {
    const { rows } = await withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), (client) => client.query(`SELECT item_id::text AS item FROM platform.stock_parts_on($1::uuid)
          WHERE part='lotExpiry'`, [company]));
    return new Set(rows.map(({ item }) => item));
}
/** What is used up first: dated lots by date, then lots without one, then the
 * expired. Lots alike in that keep the order they came in. */
export function firstToExpireFirst(lots, dates) {
    const rank = ({ number }) => {
        const date = dates.get(number);
        return !date ? '1' : date.expired ? `2${date.expires}` : `0${date.expires}`;
    };
    return dates.size
        ? lots.toSorted((a, b) => (rank(a) < rank(b) ? -1 : +(rank(a) > rank(b))))
        : [...lots];
}
/** Asked by the posting, under the item rows' locks: what a shipment or a slip
 * takes of expired lots needs this person's own yes, which it uses up. */
export async function takeExpiredLots(client, company, source, businessDay, movements) {
    const taken = movements.flatMap((movement) => movement.trackingNumber !== null && movement.quantityDelta.startsWith('-')
        ? [
            {
                item: movement.itemId,
                lot: movement.trackingNumber,
                quantity: movement.quantityDelta.slice(1),
            },
        ]
        : []);
    if (taken.length)
        await client.query('SELECT north_star_internal.stock_expired_take($1::uuid,$2,$3,$4::date,$5::jsonb)', [company, source.type, source.id, businessDay, JSON.stringify(taken)]);
}
export function expiredLotRefusal(error) {
    const { code, message, detail } = (error ?? {});
    if (code !== 'P0001' ||
        (message !== 'stockLot.expired' && message !== 'stockLot.refused'))
        return null;
    const details = JSON.parse(String(detail));
    // LOT-EXPIRY-1: the company chose that no yes opens it.
    if (message === 'stockLot.refused')
        return new InventoryPostingError('INVENTORY_LOT_EXPIRED', `Lot ${details.lot} expired on ${details.expiresOn}, and this company does not let an expired lot go out, so nothing was taken. Take another lot. If the day itself is wrong, correct it on the page of the item, with "Date of a lot".`, details);
    return new InventoryPostingError('INVENTORY_LOT_EXPIRED', `Lot ${details.lot} expired on ${details.expiresOn}, so nothing was taken. Take another lot. Or, to take ${details.quantity} of it all the same, open the item and give your yes and the reason with "Take an expired lot". Then confirm this again.`, details);
}
