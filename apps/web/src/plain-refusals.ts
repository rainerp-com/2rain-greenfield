import { VOID_REFUSALS } from '../../../packages/canonical-model/src/open-item-void.js';
import { lineAccountSentence } from '../../../packages/canonical-model/src/said-account.js';
import { costSpreadSentence } from '../../../packages/canonical-model/src/recognition.js';
import { stockCostSentence } from '../../../packages/canonical-model/src/stock-cost.js';
import { stockFinishSentence } from '../../../packages/canonical-model/src/stock-finish.js';
import {
  lateStockSentence,
  ruleReadSentence,
  supplyRefusalSentence,
} from '../../../packages/runtime/src/refusal-sentences.js';
import { followsRefusalSentence } from '../../../packages/runtime/src/record-follows.js';
import { ledgerRefusalSentence } from './ledger-refusals.js';
import { documentTaxRefusal } from './document-tax-refusals.js';
import { refusalWords } from './refusal-words.js';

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
 *   not a `family.name` key). Those engines name the record the person
 *   pressed the Task on, the Task's label and fixed limits. Bill and collect
 *   also name lines, records and amounts, only to a person who may read
 *   those record types (press-notes.ts of the runtime); anybody else gets a
 *   sentence without them.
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
 * - SERVICE-DUE-1: a meter reading lower than the one before it
 *   (`MODULE_METER_READING_REFUSED`). meter-readings.ts writes it from fixed
 *   sentences: the meter's name, the labels of the fields the person is
 *   filling, and a figure only of the record type they are writing.
 *
 * - HELD-SESSION-2: a save stopped because one of its own checks would have
 *   waited for it (`STAFF_SESSION_HELD`). One fixed sentence, naming nothing.
 *
 * - INVOICE-WORDS-1: an invoice line that is no longer what was billed. The
 *   open-item core keeps its key as the message and words the refusal beside
 *   it (`sentence`, supplied-line-words.ts): it names the line only to a
 *   person who may read the lines of that invoice.
 * - MERGE-RECORDS-1: a write that names a record merged into another one, or
 *   the restore of one whose stock moved with it. Two fixed sentences.
 *
 * - BILLED-CHARGE-1: a record or line that is on an invoice
 *   (`DOCGEN_LINE_INVOICED`). docgen-invoiced-guard.ts writes it from fixed
 *   sentences: a field's label of the record the person is writing, and the
 *   invoice's number only to a person who may open such invoices.
 *
 * - APPROVE-BY-AMOUNT-1: an approval asked for where the amount needs none, or
 *   cannot be worked out. Two fixed sentences.
 *
 * Anything else -- a refusal named only by a key, a database message, a
 * failure with no refusal identity -- returns null, so no other message text
 * reaches the page. Where the page then has nothing better to say it asks
 * `refusalSentence` below, which knows every key (refusal-words.ts).
 */
export const PLAIN_STOCK_REFUSAL_CODES: ReadonlySet<string> = new Set([
  'INVENTORY_STOCK_ACCOUNTING_REFUSED',
  'INVENTORY_STOCK_ACCOUNTING_INCOMPLETE',
  // OWNER-DISTRIBUTION-1: a receipt or slip dated before stock of the item
  // that already moved at a cost. One fixed sentence, naming no record.
  'INVENTORY_DOCUMENT_COST_ORDER',
  // DROP-SHIP-1: why a delivery to the customer cannot be recorded or taken
  // back. It names the customer's record only to who may do both halves.
  'INVENTORY_DELIVERY_REFUSED',
  'INVENTORY_STOCK_ACTION_NOT_ENABLED',
  // RETURN-PART-1: more put back than is out. The two quantities it names are
  // the one the person typed and what is out on the slip they are putting back.
  'INVENTORY_DOCUMENT_RETURN_PLACE',
  'INVENTORY_DOCUMENT_RETURN_QUANTITY',
  // MERGE-RECORDS-1: an item that was merged away. One fixed sentence.
  'INVENTORY_ITEM_MERGED',
  'INVENTORY_RETURN_NOT_CARRIED',
  // SHOP-STOCK-1: a lot past its date. The lot is the one the person took.
  'INVENTORY_LOT_EXPIRED',
  // LOT-TRACE-1: held stock, with the day and the reason of the hold.
  'INVENTORY_STOCK_HELD',
  // BOOKED-STOCK-1: a booked unit's stock. Three fixed sentences, no record.
  'INVENTORY_STOCK_BOOKED',
  // BOOKED-STOCK-1: a unit's Hand over or Return that a reservation stops. It
  // names an order only as that person's own reads showed it.
  'INVENTORY_UNIT_RESERVED',
]);

export const PROGRESS_EXCEEDED =
  'A line has a larger quantity than its source line still has left. Nothing was changed. Lower the quantity to what is left, or raise it on a new source record.';

/** PART-FOR-JOB-1: the posting would take stock that is held. It names nobody:
 * the person may not be allowed to know for whom. */
export const STOCK_HELD =
  'There is not enough free stock for this: what is left is held for other records. Nothing was changed. Take less, wait for more to arrive, or have the record it is held for let it go.';
const STOCK_HELD_MESSAGE =
  'Stock-reducing posting would consume inventory held by live reservations';

/** LOST-UNIT-2: to somebody who may take goods and may not see what they cost.
 * It says that costs are the reason, and nothing of them. */
export const COSTS_NOT_SEEN =
  'Goods that move are also booked at what they cost, and you may not see costs, so you cannot confirm this. Nothing was changed.';
const stockClosedSentence = (through: unknown) =>
  `Stock is closed${typeof through === 'string' ? ` through ${through}` : ' for that day'}, and this would move goods in the closed time. Nothing was changed. Give a later day where one is asked, or ask whoever closes stock periods to open it.`;

const KEY = /^[a-z][A-Za-z]*(?:\.[A-Za-z]+)+$/u;
const MAXIMUM_SENTENCE = 600;

/** The words of an owner's own rule, as the page of that record says them. */
const ruleWords = (error: unknown): string | null => {
  const { code, details, message } = (error ?? {}) as {
    readonly code?: unknown;
    readonly details?: { readonly message?: unknown };
    readonly message?: unknown;
  };
  if (typeof details?.message === 'string') return details.message;
  return code === 'MODULE_VALIDATION_REFUSED' && typeof message === 'string'
    ? message
    : null;
};

export function plainRefusalSentence(error: unknown): string | null {
  const ledger = ledgerRefusalSentence(error);
  if (ledger) return ledger;
  const tax = documentTaxRefusal(error);
  if (tax) return tax;
  // BILL-TAKEN-1: a billed quantity the database refused, by its fixed words.
  const supply = supplyRefusalSentence(error);
  if (supply) return supply;
  // ROLE-LINE-1: what a rule needed and this person may not see. It names the
  // field and the link of the record they are writing, never a value.
  const kept = ruleReadSentence(error);
  if (kept) return kept;
  // SHOP-STOCK-1: stock typed in later than the company allows: days only.
  // RECORD-FOLLOWS-1: a record that follows. Its sentences name only records
  // the person may read; what the follower itself refused is told as ever.
  const follows = followsRefusalSentence(error);
  if (follows) {
    const { cause } = error as { readonly cause?: unknown };
    const why = cause
      ? (plainRefusalSentence(cause) ?? ruleWords(cause))
      : null;
    return why ? `${follows} ${why}` : follows;
  }
  const late = lateStockSentence(error);
  if (late) return late;
  // MONEY-ASKS-1: what a void may not say, by its fixed words.
  if (error instanceof Error && Object.hasOwn(VOID_REFUSALS, error.message))
    return VOID_REFUSALS[error.message]!;
  if (
    error instanceof Error &&
    (error as { code?: unknown }).code === 'FULFILLMENT_RESERVATION_SHORTAGE' &&
    error.message.endsWith(STOCK_HELD_MESSAGE)
  )
    return STOCK_HELD;
  // OWNER-PURCHASE-2: the database's own guard on quantities counted against
  // a source line (an arrival against its order). It names no record.
  if (error instanceof Error && error.message === 'PROGRESS_QUANTITY_EXCEEDED')
    return PROGRESS_EXCEEDED;
  // PREPAID-SPREAD-1: a cost over several months, by the database's own names.
  // BILL-ACCOUNT-1: an account a line said, refused after its review.
  const account = error instanceof Error && lineAccountSentence(error.message);
  if (account) return account;
  const spread = error instanceof Error && costSpreadSentence(error.message);
  if (spread) return spread;
  // ROLE-SHARED-1: a match a role's tick does not let its holder take back.
  const other =
    error instanceof Error &&
    /^bank\.notYourMatch: (\d+)$/u.exec(error.message)?.[1];
  if (other)
    return `Statement line ${other} was matched by somebody else, or its fee or interest is in the books. Your role takes back only its own matches. Nothing was changed.`;
  // FREIGHT-COST-1: a bill whose cost is in stock is not voided first.
  if (error instanceof Error && error.message === 'stockCost.sourceInUse')
    return stockCostSentence(error.message);
  // MAKE-STOCK-1: a cost that finished goods took is not taken back first.
  if (error instanceof Error && error.message === 'stockFinish.costInStock')
    return stockFinishSentence(error.message);
  if (
    !(error instanceof Error) ||
    !('code' in error) ||
    typeof error.code !== 'string'
  )
    return null;
  // HIRE-RIGHT-1: `openItem.notOpen` too, where a void is refused for what is
  // applied: this record's own amount and the way out, no other record.
  if (
    [
      'openItem.lineSourceChanged',
      'openItem.notOpen',
      // SALES-TAX-T3A: the lines of this very document that have no tax code.
      'openItem.lineTaxCodeMissing',
      // MONEY-ASKS-1: a deposit above what its record is worth.
      'openItem.holdAboveWorth',
      // PAY-FILE-1: a rule on Issue, with what it found.
      'openItem.waits',
      // SALES-TAX-T4A: those the company's tax rules have no answer for.
      'openItem.lineTaxAnswer',
    ].includes(error.message) &&
    error.code === 'SEMANTIC_OPERATION_INPUT_INVALID' &&
    'sentence' in error &&
    typeof error.sentence === 'string'
  )
    return error.sentence;
  // LOST-UNIT-2: these two are raised without words of their own.
  const { details } = error as {
    readonly details?: Readonly<Record<string, unknown>>;
  };
  if (error.name === 'InventoryPostingError') {
    if (details?.missing === 'stockCost') return COSTS_NOT_SEEN;
    if (error.code === 'INVENTORY_PERIOD_CLOSED')
      return stockClosedSentence(details?.closedThroughWords);
  }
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
  if (error.name === 'NoSpareConnectionError' && code === 'NO_SPARE_CONNECTION')
    return message;
  if (error.name === 'Error' && code === 'SEMANTIC_OPERATION_INPUT_INVALID')
    return message;
  if (
    error.name === 'ModuleRuntimeInterpreterError' &&
    (code === 'MODULE_POSTED_VALUE_FROZEN' ||
      // SMALL-CURES-1: why this one stays as it is, where the engine says it.
      code === 'MODULE_OPERATION_PRECONDITION_REFUSED' ||
      // APPROVED-AMOUNT-1: the approver, the way back, and the figure only
      // where this person's own read of the record shows it.
      code === 'MODULE_APPROVED_AMOUNT_KEPT')
  )
    return message;
  if (
    error.name === 'ModuleRuntimeInterpreterError' &&
    code === 'DOCGEN_LINE_INVOICED'
  )
    return message;
  // TAKEN-LINE-1: a line whose parts are out. It names the line the person is
  // changing, its item, how many are out, and the record's own slip.
  if (
    error.name === 'ModuleRuntimeInterpreterError' &&
    (code === 'LINE_STOCK_PARTS_OUT' ||
      // SETS-1: names the set, and a list only to a person who may read it.
      code === 'LINE_STOCK_SET_PARTS' ||
      // PARTS-BY-SECTION-1: names the line and two kinds of record, no figure.
      code === 'LINE_COST_OTHER_RECORD' ||
      // LINES-FOLLOW-1: fixed sentences of an item that is chosen later, and
      // of a line another person made.
      code === 'MODULE_LINK_SET_LINE' ||
      code === 'MODULE_LINK_SET_STATE' ||
      code === 'MODULE_LINK_SET_TARGET_UNAVAILABLE' ||
      code === 'MODULE_NOT_OWN_LINE')
  )
    return message;
  // PART-FOR-JOB-1: asked once, in one fixed sentence that tells no figure.
  if (
    error.name === 'ModuleRuntimeInterpreterError' &&
    (code === 'ORDERED_FOR_EXTRA' ||
      // DROP-SHIP-1: one address on an order; two fixed sentences.
      code === 'MODULE_DIRECT_ORDER_REFUSED')
  )
    return message;
  if (
    error.name === 'ModuleRuntimeInterpreterError' &&
    code === 'MODULE_POSTING_RULE_REFUSED'
  )
    return message;
  // APPROVE-BY-AMOUNT-1: no approval can be asked for at this amount.
  if (
    error.name === 'ModuleRuntimeInterpreterError' &&
    (code === 'MODULE_MOVE_APPROVAL_NOT_NEEDED' ||
      code === 'MODULE_MOVE_APPROVAL_AMOUNT_UNKNOWN' ||
      code === 'MODULE_MOVE_APPROVAL_ASKED_BY_GIVER' ||
      code === 'MODULE_MOVE_APPROVAL_REASON_REQUIRED')
  )
    return message;
  // HIRE-RIGHT-1: a date that is also a booking's, and an archive of what is
  // booked. Fixed sentences: the record's own field and role labels only.
  if (
    error.name === 'ModuleRuntimeInterpreterError' &&
    (code === 'MODULE_BOOKED_DATE_KEPT' ||
      code === 'MODULE_ARCHIVE_BOOKED' ||
      // MADE-UNIT-1: what stands on a finished piece, as this person may read.
      code === 'MODULE_PIECE_STAYS')
  )
    return message;
  // JOB-RIGHT-1: a record that stays as it was agreed; the sentence names the
  // rule and no record.
  if (
    error.name === 'ModuleRuntimeInterpreterError' &&
    code === 'MODULE_RECORD_KEPT'
  )
    return message;
  // LOOKUP-KEEP-1: nothing, or two answers, where a field starts from another
  // record. It names types and fields, never an amount or a record.
  if (
    error.name === 'ModuleRuntimeInterpreterError' &&
    code === 'MODULE_STARTING_VALUE_REFUSED'
  )
    return message;
  // MUST-FILL-1: what left a field empty that must be filled; labels only.
  if (
    error.name === 'ModuleRuntimeInterpreterError' &&
    code === 'MODULE_REQUIRED_FIELD_EMPTIED'
  )
    return message;
  // SERVICE-DUE-1: a lower meter reading; see the list above.
  if (
    error.name === 'ModuleRuntimeInterpreterError' &&
    code === 'MODULE_METER_READING_REFUSED'
  )
    return message;
  // PARTNER-CODES-1: one fixed sentence with the code the person wrote.
  if (
    error.name === 'ModuleRuntimeInterpreterError' &&
    (code === 'MODULE_PARTNER_CODE_TAKEN' ||
      code === 'MODULE_RECORD_TREE_REFUSED')
  )
    return message;
  if (
    error.name === 'ModuleRuntimeInterpreterError' &&
    (code === 'MODULE_NAMED_RECORD_MERGED' ||
      // COMPANY-2: one of two fixed sentences.
      code === 'MODULE_COMPANY_NOT_SET_UP' ||
      code === 'MODULE_MERGE_STOCK_MOVED')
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

/**
 * CLOSED-WORDS-1: the same, and for a refusal named only by a key the sentence
 * of that key. Only for a place that would otherwise say nothing of the reason:
 * a page that has words of its own for a missing right asks for those first.
 */
export const refusalSentence = (error: unknown): string | null =>
  plainRefusalSentence(error) ?? refusalWords(error)?.sentence ?? null;

const dependentOf = (error: unknown) =>
  error instanceof Error &&
  (error as { code?: unknown }).code === 'MODULE_ARCHIVE_RESTRICTED'
    ? ((error as { details?: Readonly<Record<string, string>> }).details ?? {})
    : {};
/** The record type that still names a record whose archive is refused. */
export const dependentEntity = (error: unknown): string | null =>
  dependentOf(error).dependentEntityId ?? null;

export interface BlockingLink {
  readonly entityId: string;
  readonly relationId: string;
  /** Lines of the record itself, not records of their own. */
  readonly line: boolean;
}
/** CLOSED-WORDS-1: every link by which something still names the record. */
export function blockingLinks(error: unknown): readonly BlockingLink[] {
  const { dependents } = dependentOf(error);
  return dependents === undefined
    ? []
    : (JSON.parse(dependents) as readonly BlockingLink[]);
}

const { compare: byName } = new Intl.Collator('en', { numeric: true });

/**
 * CLOSED-WORDS-1: the kinds of record that stand in the way of an archive, and
 * the first three of each. `found` is null for a kind the person may not read:
 * it is not named, only that something is there. Null when none may be read.
 */
export function blockedBySentence(
  inTheWay: readonly {
    readonly label: string;
    readonly line: boolean;
    readonly found: {
      readonly names: readonly string[];
      readonly more: boolean;
      readonly unnamed: boolean;
    } | null;
  }[],
): string | null {
  const seen = inTheWay.filter(
    ({ found, label }) => found !== null && label !== 'unit',
  );
  if (!seen.length) return null;
  const kinds = new Map<
    string,
    { names: string[]; more: boolean; unnamed: boolean }
  >();
  for (const { label, found } of seen) {
    const kind = kinds.get(label) ?? {
      names: [],
      more: false,
      unnamed: false,
    };
    const fresh = found!.names.filter((name) => !kind.names.includes(name));
    kinds.set(label, {
      // The read gives them in no order; the same record says the same twice.
      names: [...kind.names, ...fresh].sort(byName).slice(0, 3),
      more: kind.more || found!.more || kind.names.length + fresh.length > 3,
      unnamed: kind.unnamed || found!.unnamed,
    });
  }
  const said = [...kinds]
    .map(
      ([label, { names, more, unnamed }]) =>
        label +
        [
          names.length ? ` ${names.join(', ')}` : '',
          unnamed
            ? `${names.length ? ' and one' : ''} without a number yet`
            : '',
          more ? ' and more' : '',
        ].join(''),
    )
    .join('; ');
  const hidden =
    seen.length < inTheWay.length
      ? ' Something that you may not see is in the way too.'
      : '';
  return seen.every(({ line }) => line)
    ? `This record still has lines: ${said}.${hidden} Archive its lines first, then the record. Nothing was changed.`
    : `This record is still used by: ${said}.${hidden} Archive those first. If one of them has to stay, because it was issued, posted or finished, this record stays too: close or void it instead. Nothing was changed.`;
}

/**
 * HIRE-RIGHT-1: a record that is still named by another one, in words: the
 * type that names it (never which record) and what to do. `label` is null for
 * a person who may not read that type; the page then keeps its general words.
 */
export function dependentsSentence(
  error: unknown,
  label: string | null,
): string | null {
  const { dependentEntityId, dependentKind } = dependentOf(error);
  if (!dependentEntityId || !label) return null;
  return dependentKind === 'line'
    ? `This record still has lines (${label}). Archive its lines first, then the record. Nothing was changed.`
    : `Another record still names this one: ${label}. Archive that one first. If it has to stay, because it was issued, posted or finished, this record stays too: close or void it instead. Nothing was changed.`;
}
