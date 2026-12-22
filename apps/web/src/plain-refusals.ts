import { ledgerRefusalSentence } from './ledger-refusals.js';

/**
 * UI-GAPS-1: the one place the page turns a provider refusal that already
 * carries a plain sentence into that sentence, instead of "Save unavailable"
 * or "cannot yet present in plain language".
 *
 * Three kinds of refusal carry a sentence today:
 * - a ledger refusal named in LEDGER_REFUSAL_SENTENCES (the page's own words);
 * - a stock posting refusal whose code is listed below: the provider writes
 *   its message from a fixed table of sentences (inventory-posting-service's
 *   stock books refusals, `ledger.costObjectUnavailable` among them) and
 *   never puts a record, an id or an amount in it;
 * - a Task engine's refusal in words (raise, bill lines, collect, generate
 *   charges: `SEMANTIC_OPERATION_INPUT_INVALID` whose message is a sentence,
 *   not a `family.name` key). Those engines name only the record the person
 *   pressed the Task on, its own lines, the Task's label and fixed limits:
 *   things the person was already shown.
 *
 * - POSTED-FREEZE-1: the freeze of an issued or posted value
 *   (`MODULE_POSTED_VALUE_FROZEN`). The interpreter writes it from one
 *   template: the field's label (of the record the person pressed on), the
 *   word issued or posted, and the fixed way to correct it. No value, no ID.
 *
 * - POSTING-RULES-3 (review M-1): an owner's posting rule refused the step
 *   or the write (`MODULE_POSTING_RULE_REFUSED`). posting-rule-step.ts
 *   writes it from a fixed table (`postingRuleRefusalMessage`): it names
 *   the record's own field labels, the rule's line or role, a closed
 *   period's end and the fixed way to correct it, never a deposit, an asset
 *   or another record.
 *
 * - HELD-SESSION-2: a save stopped because one of its own checks would have
 *   waited for it (`STAFF_SESSION_HELD`). One fixed sentence, naming nothing.
 *
 * Anything else -- a refusal named only by a key, a database message, a
 * failure with no refusal identity -- returns null and keeps the page's
 * ordinary diagnostic, so no other message text reaches the page.
 */
export const PLAIN_STOCK_REFUSAL_CODES: ReadonlySet<string> = new Set([
  'INVENTORY_STOCK_ACCOUNTING_REFUSED',
  'INVENTORY_STOCK_ACCOUNTING_INCOMPLETE',
  // OWNER-DISTRIBUTION-1: a receipt or slip dated before stock of the item
  // that already moved at a cost. One fixed sentence, naming no record.
  'INVENTORY_DOCUMENT_COST_ORDER',
  'INVENTORY_STOCK_ACTION_NOT_ENABLED',
  // BOOKED-STOCK-1: a booked unit's stock. Three fixed sentences, no record.
  'INVENTORY_STOCK_BOOKED',
  // BOOKED-STOCK-1: a unit's Hand over or Return that a reservation stops. It
  // names an order only as that person's own reads showed it.
  'INVENTORY_UNIT_RESERVED',
]);

const KEY = /^[a-z][A-Za-z]*(?:\.[A-Za-z]+)+$/u;
const MAXIMUM_SENTENCE = 600;

export function plainRefusalSentence(error: unknown): string | null {
  const ledger = ledgerRefusalSentence(error);
  if (ledger) return ledger;
  if (
    !(error instanceof Error) ||
    !('code' in error) ||
    typeof error.code !== 'string'
  )
    return null;
  // A stock posting refusal's message is "CODE: sentence".
  const code = error.code;
  const message = (
    error.name === 'InventoryPostingError' &&
    error.message.startsWith(code + ': ')
      ? error.message.slice(code.length + 2)
      : error.message
  ).trim();
  if (
    message === '' ||
    message.length > MAXIMUM_SENTENCE ||
    KEY.test(message) ||
    !/[.!?]\)?$/u.test(message)
  )
    return null;
  if (
    error.name === 'InventoryPostingError' &&
    PLAIN_STOCK_REFUSAL_CODES.has(code)
  )
    return message;
  if (error.name === 'StaffSessionHeldError' && code === 'STAFF_SESSION_HELD')
    return message;
  if (error.name === 'Error' && code === 'SEMANTIC_OPERATION_INPUT_INVALID')
    return message;
  if (
    error.name === 'ModuleRuntimeInterpreterError' &&
    code === 'MODULE_POSTED_VALUE_FROZEN'
  )
    return message;
  if (
    error.name === 'ModuleRuntimeInterpreterError' &&
    code === 'MODULE_POSTING_RULE_REFUSED'
  )
    return message;
  // BOOKED-STOCK-1: the same fixed sentences, when a record's move holds stock.
  if (
    error.name === 'ModuleRuntimeInterpreterError' &&
    code === 'INVENTORY_STOCK_BOOKED'
  )
    return message;
  return null;
}
