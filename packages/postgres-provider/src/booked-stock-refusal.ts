/**
 * BOOKED-STOCK-1: what the database says when stock a booking holds would be
 * moved or reserved (migration 0231). One fixed sentence each, naming no
 * record; the figures go in the details.
 */
import {
  InventoryPostingError,
  type InventoryPostingErrorCode,
} from './inventory-posting-error.js';

export const BOOKED_STOCK_CODE =
  'INVENTORY_STOCK_BOOKED' satisfies InventoryPostingErrorCode;

export const BOOKED_STOCK_REFUSALS: Readonly<Record<string, string>> =
  Object.freeze({
    'stock.heldByBooking':
      'This stock is booked, or is out with somebody on a booking, so it is not free to take. Nothing was moved. Return it or cancel its booking first, then try again.',
    'stock.heldByBookingAndOrders':
      'What would be left of this stock is booked or reserved for an order, so this much is not free to take. Nothing was moved. Take less, or release a reservation or cancel a booking first, then try again.',
    'stock.bookingChanging':
      'A booking of a unit of this item is being changed right now. Nothing was moved. Try again.',
  });

/** The refusal in words, or null when the error is not one of these. */
export function bookedStockRefusal(
  error: unknown,
): InventoryPostingError | null {
  const { code, message, detail } = (error ?? {}) as Record<string, unknown>;
  const sentence =
    code === 'P0001' ? BOOKED_STOCK_REFUSALS[String(message)] : undefined;
  if (!sentence) return null;
  return new InventoryPostingError(
    BOOKED_STOCK_CODE,
    sentence,
    typeof detail === 'string' && detail
      ? (JSON.parse(detail) as Record<string, string>)
      : {},
  );
}
