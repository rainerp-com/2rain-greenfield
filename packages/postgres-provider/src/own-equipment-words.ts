import { wearRefusal } from './wear-words.js';

/** MADE-COST-1: what stops a piece from becoming own equipment, or going back
 * into stock, in words. */
const SENTENCES: Readonly<Record<string, string>> = {
  notInBooks:
    'This company does not keep its stock in the books, so nothing says what this piece cost. Register it as an asset from the bill or the journal entry of its cost.',
  already: 'This is own equipment already.',
  not: 'This is not own equipment.',
  out: 'This piece is out. Take it back first.',
  lost: 'This piece is lost, so it is in no stock and is no equipment.',
  noItem: 'Say first which item in stock this record stands for.',
  noPlace: 'Say first at which place this piece stands.',
  noNumber:
    'Its item is followed by number, and this record has none. Fill it in first.',
  noAccount:
    'Choose the account this equipment goes on: one of the kind “Fixed asset” that is in use.',
  zero: 'This piece stands at 0.00 in the books, so there is no cost to move.',
  unbooked: 'This item has movements that are not in the books yet.',
  laterMoves:
    'Stock of this item is dated later than now. This has to wait until then.',
  months: 'Say how many months it will be used: from 1 to 1200.',
  residual: 'The value at the end must be less than what it cost.',
  wearAhead:
    'Wear is posted for this month or later. Take that back in the asset register first.',
  beforeBooks: 'The books of this company do not start until later.',
  changed:
    'Something changed since you looked. Look again, then confirm. Nothing was changed.',
};
/** The register's own refusals that can stand in the way here. */
const REGISTER: Readonly<Record<string, string>> = {
  accountsNotSet:
    'The accounts for wear are not set for this company. Set them in the asset register first.',
  inServiceClosed: 'The month it is ready in is closed. Name a later day.',
  amountInvalid: 'The value at the end is no amount, for example 150.00.',
  permissionDenied:
    'You need the right to set up fixed assets, or to dispose of them to take this back.',
};

/** What the database refused, in words; undefined for a fault. */
export function ownEquipmentSentence(message: string): string | undefined {
  const [, family, code, detail] =
    /^(ownEquipment|fixedAsset)\.(\w+)(?:: (.*))?$/u.exec(message) ?? [];
  if (!code) return undefined;
  if (family === 'fixedAsset')
    return REGISTER[code] ?? wearRefusal(code, detail);
  if (code === 'closed')
    return `The books are closed through ${detail!}. This can be done from the next day on.`;
  if (code === 'wearDue') return `Post its wear up to ${detail!} first.`;
  if (code === 'ready')
    return `It becomes equipment today, so it is ready on ${detail!} or later.`;
  return SENTENCES[code];
}

/** What the stock itself refuses for a person to put right, by its code;
 * undefined for a fault, which stays one. */
const STOCK: Readonly<Record<string, string>> = {
  INVENTORY_ITEM_INACTIVE:
    'The item this record stands for is archived. Restore it first.',
  INVENTORY_ITEM_MERGED:
    'The item this record stands for was merged into another one. Name that item on this record first.',
  INVENTORY_LOCATION_INACTIVE:
    'The place this record names is archived. Restore it, or name another place on this record first.',
  INVENTORY_LEGAL_ENTITY_INACTIVE: 'This company is not active.',
  INVENTORY_PERIOD_CLOSED:
    'Stock is closed for today in this company. Reopen the stock period first.',
  INVENTORY_ADJUSTMENT_APPROVAL_REQUIRED:
    'This company wants an approval for a stock adjustment of this size, which cannot be asked for from here.',
  INVENTORY_TRACKING_NUMBER_REQUIRED:
    'Its item is followed by number, and this record has none. Fill it in first.',
  INVENTORY_TRACKING_NUMBER_NOT_TRACKED:
    'Its item is no longer followed by number, and this piece left stock with one. Follow the item by number again first.',
  INVENTORY_TRACKING_NUMBER_INVALID:
    'A lot or serial number has 1 to 80 visible characters.',
  INVENTORY_TRACKING_UNIT_DUPLICATE:
    'A piece with this number is in stock already.',
  INVENTORY_TRACKING_SWITCH_OFF:
    'This company does not follow lots and serial numbers. The owner turns that on in the settings first.',
};
export const ownEquipmentStockSentence = (code: string): string | undefined =>
  STOCK[code];
