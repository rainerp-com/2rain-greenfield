/**
 * INTERCO-STOCK-1: why goods do not go from one company to the other, in
 * words. The database and the posting kernel decide; here it is only said.
 */
export interface CompanyMoveNames {
  /** The company the goods leave, and the one they come to. */
  readonly from: string;
  readonly to: string;
  /** What stands on a line, by its number: "Oil filter" or "Pump P-7". */
  readonly line: (line: string) => string;
}

export const NOTHING_MOVED = 'This press moved nothing in either company.';
/** The one answer for a company that is not yours and one that is not there. */
export const COMPANY_MOVE_UNAVAILABLE =
  'Goods cannot be moved between these companies here. You need the right to post stock and the right to book between companies in both of them.';

/** While no record type of the design takes or brings in stock, the release does
 * not say how much a movement moves, and no move can be worked out. */
export const COMPANY_MOVE_NO_ACTION =
  'Goods cannot be moved between your companies yet: no record type of your design takes stock or brings it in. In Customize, let the lines of a record type take or bring in stock first.';

const listed = (names: readonly string[]) => [...new Set(names)].join(', ');
/** What follows from the yes, for whatever shows it before the yes. */
export function companyMoveTold(shown: {
  readonly from: string;
  readonly to: string;
  readonly books: boolean;
  readonly undo: boolean;
  /** Null where nothing is booked, or the person sees no costs. */
  readonly total: string | null;
  readonly lately: boolean;
  /** Goods with a number that arrive without one; and those of them whose last
   * good day is over. */
  readonly without: readonly string[];
  readonly past: readonly string[];
}): readonly string[] {
  const { from, to, books, undo, total, lately, without, past } = shown;
  return [
    undo
      ? `This takes a move back: the goods leave ${from} and are in ${to} again.`
      : `These goods leave ${from} and come to ${to}.`,
    ...(lately
      ? [
          'Some of the same goods went the same way a few minutes ago. This moves more of them.',
        ]
      : []),
    ...(without.length
      ? [
          `${to} only counts these goods, so there they stand without a number: ${listed(without)}.`,
        ]
      : []),
    ...(past.length
      ? [
          `Past the last good day in ${from}: ${listed(past)}. In ${to} nothing will say so.`,
        ]
      : []),
    !books
      ? `Neither company keeps its stock in the books, so only the pieces move and nothing is booked. The goods come to ${to} without a known cost.`
      : total === null
        ? 'It is booked in both companies at what the goods cost. The amounts are not shown to you.'
        : `Cost: ${total}, the same in both companies.`,
    ...(books && !undo
      ? [
          `If a supplier's bill or freight for these goods comes in later at another cost, the difference stays in ${from} and is a cost there.`,
          'Make no invoice between the two companies for these goods as well: they would be owed twice.',
        ]
      : []),
  ];
}
/** What a stock document is half of; the other company only for who holds it. */
export const companyMoveHalfSaid = (
  side: 'from' | 'to',
  undo: boolean,
  other: string | null,
): string => {
  const move = `move ${other === null ? 'between companies' : `${side === 'from' ? 'to' : 'from'} ${other}`}`;
  return undo
    ? `With this ${move} an earlier one was taken back.`
    : `These goods ${side === 'from' ? 'left' : 'came'} in a ${move}.`;
};

/** The press went through, and then nothing could be read. */
export const COMPANY_MOVE_WENT =
  'The goods were moved in both companies. What was moved cannot be shown at this moment.';

const day = (date: string) =>
  !date
    ? 'that day'
    : new Intl.DateTimeFormat('en-GB', {
        dateStyle: 'long',
        timeZone: 'UTC',
      }).format(new Date(`${date}T00:00:00Z`));

/** One of the two follows it in another way now than when it was moved. */
const followedSince = (company: string, thing: string) =>
  `${company} has begun to follow ${thing} by lot or serial number, or has stopped, since these goods were moved, so the move cannot be taken back. Send it back as a new move.`;

/** The sentence for a refusal of the database (`companyMove.*`), or null. */
export function companyMoveSentence(
  message: string,
  names: CompanyMoveNames,
): string | null {
  const [, code, rest = ''] =
    /^companyMove\.(\w+)(?:: (.*))?$/u.exec(message) ?? [];
  if (code === undefined) return null;
  const [side = '', first = '', second = ''] = rest.split(' ');
  const at = side === 'to' ? names.to : names.from;
  const both = `${names.from} and ${names.to}`;
  const said = (() => {
    switch (code) {
      case 'unavailable':
        return COMPANY_MOVE_UNAVAILABLE;
      case 'notOpen':
        return 'Moving goods between your own companies is not open here yet. The owner can ask whoever set this system up to open it.';
      case 'reviewed':
        return 'In this design stock posted by hand has a review of its own, which goods between companies cannot pass.';
      case 'sameCompany':
        return 'Choose two different companies. Inside one company, use a stock transfer.';
      case 'noStockAction':
        return COMPANY_MOVE_NO_ACTION;
      case 'invalid':
        return 'Choose both companies and both places, and give every line a product and a quantity above zero.';
      case 'tax':
        return `${rest.includes(' ') ? `${both} have` : `${at} has`} sales tax set up. Goods between two companies may carry sales tax, and how is not decided yet, so they cannot be moved this way.`;
      case 'oneInBooks':
        return `${at} keeps its stock in the books and ${side === 'to' ? names.from : names.to} does not. Goods can only be moved when both do, or neither.`;
      case 'booksSince':
        return 'One of these companies has started to keep its stock in the books since the goods were moved, so the move cannot be taken back. Move the goods back as a new move.';
      case 'noAccounts':
        return `The accounts for what ${both} owe each other are not set, or one of them is switched off. Set the intercompany accounts in each of the two first.`;
      case 'beforeBooks':
        return `The books of ${at} have not started yet.`;
      case 'closed':
        return `The books of ${at} are closed through ${day(second)}, and this would be booked on ${day(first)}. Reopen the month there first.`;
      case 'days':
        return `At this moment it is ${day(side)} in ${names.from} and ${day(first)} in ${names.to}, and both have to book it on one day. Try again when it is the same day in both.`;
      case 'costSince':
        return `${names.line(first)} has had a cost added in ${at} since: freight, or a supplier's bill at another price. The move cannot be taken back while it stands. Take that cost back first, or move the goods back as a new move.`;
      case 'costUnknown':
        return `What these goods cost ${names.from} is not known: there are fewer of them than you want to move, an earlier movement still waits for the books, or they were bought in two currencies.`;
      case 'later':
        return `${names.from} or ${names.to} has a stock movement of one of these products that is dated later than now. Try again after that moment.`;
      case 'currency':
        return `${names.to} keeps these goods, or its books, in another currency than ${names.from}. Nothing is converted.`;
      case 'lotDate':
        return `${names.line(rest)} has one expiry date in ${names.from} and another in ${names.to}. Correct one of them first.`;
      case 'lotDates':
        return `${names.line(rest)} would become one number in ${names.to} with goods that have another expiry date. Give them two numbers there.`;
      case 'number':
        return first === 'needed'
          ? side === 'to'
            ? `${names.to} follows ${names.line(second)} by lot or serial number. Enter the number it arrives under there.`
            : `${names.from} follows ${names.line(second)} by lot or serial number. Enter the number it leaves under.`
          : first === 'none'
            ? side === 'to'
              ? `${names.to} only counts ${names.line(second)}. Leave the number it arrives under empty.`
              : `${names.from} only counts ${names.line(second)}. Leave the number it leaves under empty.`
            : `${names.line(second)} keeps its number, because ${both} follow it in the same way. Leave the number it arrives under empty.`;
      case 'followedSince':
        return followedSince(at, names.line(first));
      case 'undone':
        return 'This move was taken back already.';
      case 'leftSince':
        return `Some of ${names.line(rest)} has left ${names.from} since these goods came, and took its share of what they cost with it. The move can no longer be taken back. Move what is left as a new move.`;
      default:
        return 'Something changed since you read this. Read it again before you say yes.';
    }
  })();
  // A right that is missing says nothing about what an earlier press did.
  return ['unavailable', 'notOpen'].includes(code)
    ? said
    : `${said} ${NOTHING_MOVED}`;
}
/** For whoever has only the refusal and none of the names. */
export const NO_NAMES: CompanyMoveNames = {
  from: 'the company the goods leave',
  to: 'the company they come to',
  line: () => 'one of these products',
};

/** The sentence for a refusal of the posting kernel, by its code. */
export function companyMoveStockSentence(
  code: string,
  names: CompanyMoveNames,
  /** Whose half refused, and what it named. */
  at: {
    readonly company: string;
    readonly thing: string;
    readonly place: string;
  },
  undo: boolean,
): string {
  const { company, thing, place } = at;
  const said = (() => {
    if (
      undo &&
      [
        'INVENTORY_TRACKING_NUMBER_REQUIRED',
        'INVENTORY_TRACKING_NUMBER_NOT_TRACKED',
      ].includes(code)
    )
      return followedSince(company, thing);
    switch (code) {
      case 'INVENTORY_STOCK_NEGATIVE':
        return undo
          ? `${thing} is no longer at ${place} in ${company}: it has moved on since. Bring it back there first, or move the goods back as a new move.`
          : `${company} does not have that much of ${thing} at ${place}.`;
      case 'FULFILLMENT_RESERVATION_SHORTAGE':
        return `${thing} at ${place} in ${company} is held for somebody. Take less, or release it first.`;
      // LOT-TRACE-1: told apart from what is kept for somebody.
      case 'INVENTORY_STOCK_HELD':
        return `${thing} at ${place} in ${company} was stopped with “Hold stock” and is held, so it cannot leave until somebody releases it.`;
      case 'INVENTORY_TRACKING_NUMBER_REQUIRED':
        return `${thing} is followed by lot or serial number. Enter the number on its line.`;
      case 'INVENTORY_TRACKING_NUMBER_NOT_TRACKED':
        return `${thing} is not followed by lot or serial number. Leave the number empty.`;
      case 'INVENTORY_TRACKING_NUMBER_INVALID':
        return 'A lot or serial number has 1 to 80 visible characters.';
      case 'INVENTORY_TRACKING_UNIT_QUANTITY':
        return `${thing} is followed by serial number: one piece on each line, with its own number.`;
      case 'INVENTORY_TRACKING_UNIT_DUPLICATE':
        return `${names.to} has a piece of ${thing} with this serial number already.`;
      case 'INVENTORY_FOLLOWED_LATER':
        return `${company} follows ${thing} in another way since a day after this one. Move it with a later day.`;
      case 'INVENTORY_TRACKING_SWITCH_OFF':
        return `${company} does not follow lots and serial numbers yet. The owner turns that on in the settings first.`;
      case 'INVENTORY_ITEM_INACTIVE':
      case 'INVENTORY_ITEM_MERGED':
        return 'One of these products is archived or no longer kept in stock.';
      case 'INVENTORY_LOCATION_INACTIVE':
        return 'One of the two places is archived.';
      case 'INVENTORY_LEGAL_ENTITY_INACTIVE':
        return COMPANY_MOVE_UNAVAILABLE;
      case 'INVENTORY_PERIOD_CLOSED':
        return `Stock is closed for today in ${company}. Reopen the stock period there first.`;
      case 'INVENTORY_ADJUSTMENT_APPROVAL_REQUIRED':
        return `${company} wants an approval for this much stock, which cannot be asked for from here. Move less at once.`;
      default:
        return `${company} does not accept this stock movement (${code}).`;
    }
  })();
  return `${said} ${NOTHING_MOVED}`;
}
