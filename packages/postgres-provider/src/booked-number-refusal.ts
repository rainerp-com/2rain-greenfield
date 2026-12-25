/**
 * BOOKED-NUMBER-1: a refusal because a lot or serial number is booked says which
 * booking keeps it. The posting kernel reads no booking and its refusal names
 * none, so the name is added here, after nothing was moved, through the reads of
 * the person who pressed. Whoever may not read bookings gets the refusal as it
 * was; a record they may not read is said to exist and is not named.
 */
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { bookedNumbersRead } from './booked-stock-read.js';
import {
  BOOKED_STOCK_CODE,
  bookedNumberSentence,
} from './booked-stock-refusal.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import { ModuleRuntimeInterpreterError } from './module-runtime-interpreter.js';

/** The same error, naming the booking when this person may know it. */
export async function namingBookedNumber(
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  error: unknown,
): Promise<unknown> {
  if (
    !(
      error instanceof InventoryPostingError ||
      error instanceof ModuleRuntimeInterpreterError
    ) ||
    error.code !== BOOKED_STOCK_CODE
  )
    return error;
  const { companyId, itemId, locationId, trackingNumber } = error.details;
  if (!companyId || !itemId || !locationId || !trackingNumber) return error;
  const bookings = bookedNumbersRead(queries);
  try {
    const held = (await bookings.at(view, companyId, itemId, locationId)).find(
      ({ number }) => number === trackingNumber,
    );
    if (!held) return error;
    const sentence = bookedNumberSentence(
      error.details,
      await bookings.words(view, companyId, held),
    );
    return error instanceof InventoryPostingError
      ? new InventoryPostingError(BOOKED_STOCK_CODE, sentence, error.details)
      : new ModuleRuntimeInterpreterError(
          error.code,
          sentence,
          error.subjectId,
          error.details,
          error.providerMetadata,
        );
  } catch {
    // The refusal stands whatever the extra read does.
    return error;
  }
}
