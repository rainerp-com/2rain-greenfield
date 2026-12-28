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
  if (family === 'fixedAsset') return REGISTER[code];
  if (code === 'closed')
    return `The books are closed through ${detail!}. This can be done from the next day on.`;
  if (code === 'wearDue') return `Post its wear up to ${detail!} first.`;
  if (code === 'ready')
    return `It becomes equipment today, so it is ready on ${detail!} or later.`;
  return SENTENCES[code];
}
