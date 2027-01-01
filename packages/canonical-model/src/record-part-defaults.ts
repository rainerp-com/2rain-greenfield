import {
  FILES_MEMBER,
  NOTICES_MEMBER,
  sourcesOf,
  type ArrangedParts,
  type RecordPartEntry,
} from './record-parts.js';

/**
 * RECORD-PARTS-1: what a record page shows of the engines while its company
 * has arranged no part of it. Data alone: the ID of a source, the title, how
 * it is shown and its columns, in the order of the page. A source that is not
 * named here stands on no page until a company adds it.
 *
 * The first time a company changes a part of a page, exactly what that page
 * showed is written into its layout as ordinary parts, and this list never
 * speaks for that page again.
 */
export interface DefaultPart {
  readonly title: string;
  /** `notices`: at the head of the body, above what the engines list. */
  readonly stands: 'top' | 'notices' | 'body' | 'costs' | 'afterTables';
  /** Shown on a page of fields alone too, one without lists and actions. */
  readonly everyPage: boolean;
  /** It was drawn by hand, as every one of the notices, when companies arranged
   * their pages already. */
  readonly wasByHand?: true;
  readonly entries: readonly RecordPartEntry[];
}
type Said = readonly [
  /** `<engine>/<source>` */
  source: string,
  show: RecordPartEntry['show'],
  columns: readonly string[],
  heading?: string,
];
const entry = ([source, show, columns, heading]: Said): RecordPartEntry => ({
  source: `northstar.${source.replace('/', ':source.')}`,
  show,
  ...(heading && { heading }),
  columns: columns.map((column) => ({
    columnId: `northstar.${source.split('/')[0]!}:column.${column}`,
  })),
});
const part = (
  where: DefaultPart['stands'] | `${DefaultPart['stands']}, every page`,
  title: string,
  ...entries: readonly (Said | Said[0] | Said[1] | Said[2])[]
): DefaultPart => ({
  title,
  stands: where.replace(', every page', '') as DefaultPart['stands'],
  everyPage: where.endsWith('every page'),
  entries: (typeof entries[0] === 'string'
    ? [entries as unknown as Said]
    : (entries as readonly Said[])
  ).map(entry),
});

export const DEFAULT_RECORD_PARTS: readonly DefaultPart[] = [
  part(
    'top, every page',
    'Billed so far',
    'billing/billed_shares',
    'sentence',
    ['line', 'said'],
  ),
  part('top, every page', 'Charge so far', 'billing/charge_so_far', 'figures', [
    'billed',
    'unbilled',
    'total',
  ]),
  part(
    'top, every page',
    'Billed too much so far',
    'billing/over_billed',
    'sentence',
    ['said'],
  ),
  part(
    'top, every page',
    'Held above the price',
    'voids/held_above',
    'sentence',
    ['said'],
  ),
  part('top, every page', 'Billed again', 'voids/billed_again', 'sentence', [
    'said',
  ]),
  part('top, every page', 'Not to be billed', 'voids/not_billed', 'sentence', [
    'amount',
    'document',
    'said',
  ]),
  part('top, every page', 'Linked steps', 'presses/linked_steps', 'sentence', [
    'said',
  ]),
  part('top, every page', 'How to undo it', 'presses/how_to_undo', 'sentence', [
    'said',
  ]),
  part(
    'top, every page',
    'Journals still to be reversed',
    'journals/to_reverse',
    'sentence',
    ['journal', 'said'],
  ),
  part(
    'notices, every page',
    'Kept and on hold',
    'numbers/kept_on_hold',
    'sentence',
    ['said'],
  ),
  part('notices', 'Not marked as usable', 'numbers/marked_place', 'sentence', [
    'said',
  ]),
  part('notices', 'How it is followed', 'numbers/how_followed', 'sentence', [
    'said',
  ]),
  part('notices', 'Where did a number go', 'numbers/moves', 'table', [
    'day',
    'company',
    'what',
    'quantity',
    'place',
    'document',
    'for',
    'party',
  ]),
  part('notices', 'Lots on hand', 'numbers/lots', 'table', [
    'company',
    'lot',
    'on_hand',
    'expires',
    'state',
  ]),
  part(
    'notices',
    'Expired lots that were allowed',
    'numbers/expired_allowed',
    'table',
    ['company', 'lot', 'expired', 'allowed', 'by', 'when', 'why', 'taken'],
  ),
  part(
    'notices',
    'What is to be taken from stock',
    'numbers/takes_from_stock',
    'table',
    ['kind', 'stages', 'by', 'units'],
  ),
  part('notices', 'Who entered the expiry dates', 'numbers/lot_days', 'table', [
    'company',
    'lot',
    'expires',
    'by',
    'when',
    'why',
  ]),
  part(
    'notices, every page',
    'Reversal of this journal',
    'journals/reversal',
    'sentence',
    ['said'],
  ),
  part(
    'notices',
    'Choose the account first',
    'journals/accounts_to_choose',
    'sentence',
    ['said'],
  ),
  part(
    'notices',
    'Credit for what came back',
    'outstanding/credit_to_give',
    'sentence',
    ['said', 'record'],
  ),
  part(
    'notices',
    'Credit for time not used',
    'outstanding/unused_time',
    'sentence',
    ['said'],
  ),
  part('notices', 'Compare saved prices', 'origin/saved_prices', 'table', [
    'source',
    'quantity',
    'price',
  ]),
  part(
    'body',
    'Due before this booking ends',
    'service/before_booking_ends',
    'table',
    ['due', 'record', 'about', 'status', 'next', 'last_done', 'in_progress'],
  ),
  part('body, every page', 'Due', 'service/due', 'table', [
    'due',
    'record',
    'about',
    'status',
    'next',
    'last_done',
    'in_progress',
  ]),
  part(
    'body, every page',
    'Codes',
    ['codes/live', 'table', ['code', 'came', 'part', 'added']],
    ['codes/taken_off', 'table', ['code', 'added', 'off'], 'Taken off'],
  ),
  part('body, every page', 'Other names', 'names/other', 'table', ['name']),
  part('body', 'Raised from', 'origin/raised_from', 'sentence', [
    'type',
    'record',
  ]),
  part(
    'body, every page',
    'Returned, credit expected',
    'outstanding/credit_expected',
    'table',
    ['return', 'open', 'went_back', 'amount'],
  ),
  part(
    'body',
    'More is billed than is here',
    'outstanding/billed_beyond',
    'table',
    ['line', 'came', 'billed', 'bills'],
  ),
  part('body', 'Held by bookings', 'outstanding/held_by_bookings', 'table', [
    'item',
    'place',
    'on_hand',
    'booked',
    'reserved',
    'free',
    'units',
  ]),
  part('body', 'Taken and still owed', 'outstanding/taken_and_owed', 'table', [
    'line',
    'unit',
    'ordered',
    'taken',
    'put_back',
    'not_again',
    'owed',
    'billed',
    'to_bill',
  ]),
  part('body', 'Ordered for this record', 'supply/ordered_for', 'table', [
    'line',
    'order',
    'ordered',
    'expected',
    'received',
    'open',
  ]),
  part('body', 'Held for this record', 'supply/held_in_part', 'sentence', [
    'said',
  ]),
  part(
    'body',
    'Lines that have no item yet',
    'supply/without_item',
    'sentence',
    ['said'],
  ),
  part('body', 'Where it is', 'custody/where_it_is', 'sentence', ['place']),
  part('body', 'Who has it now', 'custody/who_has', 'sentence', [
    'holder',
    'said',
  ]),
  part('body', 'What this record has now', 'custody/still_has', 'sentence', [
    'held',
    'said',
  ]),
  part(
    'body',
    'More is asked for than there is',
    'booking/short_of_kind',
    'sentence',
    ['record', 'said'],
  ),
  part('body', 'What these lines are for', 'supply/purposes', 'sentence', [
    'line',
    'for',
    'said',
  ]),
  part('body', 'Tax code of each line', 'tax/codes', 'table', [
    'line',
    'code',
    'why',
  ]),
  part(
    'body',
    'Tax this customer is not charged',
    'tax/not_charged',
    'sentence',
    ['tax', 'proof'],
  ),
  part(
    'body, every page',
    'Held from what came here',
    'supply/given',
    'sentence',
    ['what', 'for', 'said'],
  ),
  part(
    'body',
    'Taken with this slip and still out',
    'outstanding/slip_still_out',
    'table',
    ['line', 'unit', 'taken', 'put_back', 'not_again', 'out'],
  ),
  part(
    'costs, every page',
    'Profit and loss',
    [
      'costing/posted_by_month',
      'table',
      ['month', 'currency', 'income', 'expense'],
    ],
    [
      'costing/posted',
      'table',
      ['currency', 'revenue', 'parts', 'other_cost', 'cost', 'margin'],
    ],
    [
      'costing/by_account',
      'table',
      ['type', 'group', 'account', 'currency', 'amount'],
    ],
    [
      'costing/postings',
      'table',
      ['entry', 'origin', 'day', 'account', 'currency', 'debit', 'credit'],
    ],
    ['costing/finished_goods', 'sentence', ['said']],
    [
      'costing/planned_and_actual',
      'table',
      [
        'what',
        'planned_quantity',
        'planned_cost',
        'used',
        'cost_so_far',
        'difference',
      ],
      'Planned and actual cost',
    ],
    ['costing/parts_by_month', 'table', ['month', 'currency', 'cost']],
    ['costing/parts_by_name', 'table', ['name', 'currency', 'cost']],
    [
      'costing/ordered',
      'table',
      ['currency', 'posted_cost', 'ordered', 'together'],
    ],
    ['costing/ordered_lines', 'sentence', ['said']],
    [
      'costing/invoiced',
      'table',
      ['currency', 'invoiced', 'draft', 'posted_cost'],
    ],
    ['costing/invoices', 'sentence', ['invoice', 'said']],
    ['costing/labour', 'table', ['currency', 'amount']],
    [
      'costing/result',
      'table',
      [
        'currency',
        'billed',
        'posted_cost',
        'parts',
        'labour',
        'all_cost',
        'margin',
      ],
    ],
    [
      'costing/with_linked_records',
      'table',
      ['from', 'currency', 'invoiced', 'posted_cost', 'left'],
      'With linked records',
    ],
  ),
  part(
    'afterTables',
    'Time',
    [
      'time/entries',
      'table',
      [
        'who',
        'day',
        'from',
        'to',
        'hours',
        'status',
        'marks',
        'note',
        // TIME-RULES-1: declared only where the clock of the type asks.
        'break',
        'answers',
        'owed',
        'approved',
      ],
    ],
    [
      'time/corrected',
      'table',
      ['who', 'what', 'time', 'by', 'when', 'reason'],
    ],
  ),
  {
    ...part('afterTables', 'Pay rates', 'time/pay_rates', 'table', [
      'person',
      'for',
      'starts',
      'rate',
      'currency',
      'added_by',
      'today',
    ]),
    wasByHand: true,
  },
  part(
    'costs, every page',
    'Brought in from a file',
    'origin/file',
    'sentence',
    ['said'],
  ),
  part('body, every page', 'AI limits', 'ailimits/holding', 'table', [
    'what',
    'deeds',
    'records',
    'when',
    'above',
    'by',
  ]),
  part(
    'body, every page',
    'Changes to many records',
    'bulkjobs/running',
    'table',
    ['who', 'records', 'many', 'far', 'state'],
  ),
  part('costs, every page', 'Changes', 'history/changes', 'table', [
    'when',
    'who',
    'what',
    'from',
    'to',
  ]),
];

const sourceIn = ({ entries }: DefaultPart) => entries[0]!.source;
/** What a default part is called by, before it has a place of its own. */
export const defaultPartId = (one: DefaultPart) => `default/${sourceIn(one)}`;

export interface PageKind extends ArrangedParts {
  /** The page has lists or actions, not fields alone. */
  readonly composed: boolean;
  /** Its company arranged it while some of its parts were still drawn by hand:
   * the layout says so by the member `page/notices`. */
  readonly arrangedBefore?: boolean;
}
/** Whether what a part shows stands on the page again by itself without it: its
 * company arranged the page while that was still drawn by hand. */
export const comesBack = (
  { order, parts = [] }: ArrangedParts & { readonly order: readonly string[] },
  id: string,
): boolean => {
  const off = parts.filter((one) => one.id === id);
  const shown = sourcesOf(off);
  return (
    order.includes(NOTICES_MEMBER) &&
    defaultPartsFor({
      parts: parts.filter((one) => one.id !== id),
      composed: true,
      arrangedBefore: true,
    }).some(({ entries }) => entries.some(({ source }) => shown.has(source)))
  );
};
export const COMES_BACK =
  'This page was arranged when what stands here could not be taken off yet: without this part it would come back by itself. To hide it, keep the part and say when it shows.';
/** The defaults that speak for a page: none once its company arranged it, but for
 * what was drawn by hand then and has no place of its own there yet. */
export function defaultPartsFor(
  { parts, composed, arrangedBefore }: PageKind,
  offered?: ReadonlySet<string>,
): readonly DefaultPart[] {
  if (parts) {
    if (!arrangedBefore) return [];
    const placed = sourcesOf(parts);
    return DEFAULT_RECORD_PARTS.filter(
      (one) =>
        (one.stands === 'notices' || one.wasByHand) &&
        (composed || one.everyPage) &&
        !one.entries.some(({ source }) => placed.has(source)),
    );
  }
  return DEFAULT_RECORD_PARTS.flatMap((one) => {
    if (!composed && !one.everyPage) return [];
    const entries = one.entries.filter(
      ({ source }) => offered === undefined || offered.has(source),
    );
    return entries.length ? [{ ...one, entries }] : [];
  });
}

/**
 * The members of a page in the order it shows them, where `own` are the
 * page's own (its sections, its progress, its tables). A page nobody arranged
 * is drawn by this, and the first change of a part writes this: one function,
 * so that the change moves nothing but what it says.
 */
export function pageOrder<Member>(
  own: readonly Member[],
  tables: Member | undefined,
  defaults: readonly DefaultPart[],
  of: { part: (one: DefaultPart) => Member; handMade: (id: string) => Member },
): readonly Member[] {
  const standing = (where: DefaultPart['stands']) =>
    defaults.filter(({ stands }) => stands === where).map(of.part);
  const after = standing('afterTables');
  const body = own.flatMap((one) => (one === tables ? [one, ...after] : [one]));
  return [
    ...standing('top'),
    ...body,
    ...standing('notices'),
    ...standing('body'),
    of.handMade(FILES_MEMBER),
    ...standing('costs'),
    ...(tables !== undefined && own.includes(tables) ? [] : after),
  ];
}
