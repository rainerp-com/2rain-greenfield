/**
 * BOOKED-STOCK-1: what the database says when stock a booking holds would be
 * moved or reserved (migrations 0242 and 0259). One sentence each, naming no
 * record; the figures go in the details. `booked-number-refusal.ts` adds which booking
 * keeps a number, for a person who may read it.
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
    // KIND-COUNT-1
    'stock.askedByKind':
      'A booking asks for things of this kind without saying which ones, and without this stock there would not be enough. Nothing was moved. Take less, or cancel or lower that booking first, then try again.',
    'stock.bookingChanging':
      'A booking of a unit of this item is being changed right now. Nothing was moved. Try again.',
  });

const NUMBER_HELD = 'stock.numberHeldByBooking';
/** Every message the database raises about booked stock. */
export const BOOKED_STOCK_MESSAGES: readonly string[] = Object.freeze([
  ...Object.keys(BOOKED_STOCK_REFUSALS),
  NUMBER_HELD,
]);

/**
 * BOOKED-NUMBER-1: the lot or serial number itself is booked. `held` says by
 * what ("is booked for Visit 12 from 2026-12-23 09:00") when that may be told.
 */
export function bookedNumberSentence(
  details: Readonly<Record<string, string>>,
  held = 'is booked, or is out with somebody on a booking',
): string {
  const number = details.trackingNumber ?? '';
  // Beside orders only when bookings alone would still be covered.
  return Number(details.onHandAfter ?? 0) > Number(details.booked ?? 0)
    ? `Number ${number} ${held}, and an order reserves some of it, so this much is not free to take. Nothing was moved. Take less or another number, or release the reservation or cancel the booking first, then try again.`
    : `Number ${number} ${held}, so it is not free to take. Nothing was moved. Take another number, or less of a lot, or return it or cancel its booking first, then try again.`;
}

/** The refusal in words, or null when the error is not one of these. */
export function bookedStockRefusal(
  error: unknown,
): InventoryPostingError | null {
  const { code, message, detail } = (error ?? {}) as Record<string, unknown>;
  if (code !== 'P0001') return null;
  const details =
    typeof detail === 'string' && detail && message !== undefined
      ? () => JSON.parse(detail) as Record<string, string>
      : () => ({});
  const sentence =
    message === NUMBER_HELD
      ? bookedNumberSentence(details())
      : BOOKED_STOCK_REFUSALS[String(message)];
  return sentence
    ? new InventoryPostingError(BOOKED_STOCK_CODE, sentence, details())
    : null;
}
