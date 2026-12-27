import type { ArrangedParts, RecordPartEntry } from './record-parts.js';

/**
 * RECORD-PARTS-1: what a record page shows of the engines while its company
 * has arranged nothing. Data alone: the ID of a source, the title, how it is
 * shown and its columns, in the order of the page. A source that is not named
 * here stands on no page until a company adds it.
 *
 * The first time a company changes a part of a page these are written into its
 * layout as ordinary parts, and this list no longer speaks for them.
 */
export interface DefaultPart {
  readonly title: string;
  /** Where on the page, among what stands there that is no part yet. */
  readonly stands: 'top' | 'early' | 'middle' | 'costs' | 'end' | 'afterTables';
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
  stands: DefaultPart['stands'],
  title: string,
  ...entries: readonly (Said | Said[0] | Said[1] | Said[2])[]
): DefaultPart => ({
  title,
  stands,
  entries: (typeof entries[0] === 'string'
    ? [entries as unknown as Said]
    : (entries as readonly Said[])
  ).map(entry),
});

export const DEFAULT_RECORD_PARTS: readonly DefaultPart[] = [
  part('top', 'Billed so far', 'billing/billed_shares', 'sentence', [
    'line',
    'said',
  ]),
  part('top', 'Charge so far', 'billing/charge_so_far', 'figures', [
    'billed',
    'unbilled',
    'total',
  ]),
  part('top', 'Billed too much so far', 'billing/over_billed', 'sentence', [
    'said',
  ]),
  part('early', 'Due', 'due/due', 'table', [
    'due',
    'record',
    'about',
    'status',
    'next',
    'last_done',
    'in_progress',
  ]),
  part('middle', 'Ordered for this record', 'supply/ordered_for', 'table', [
    'line',
    'order',
    'ordered',
    'expected',
    'received',
    'open',
  ]),
  part('middle', 'Held for this record', 'supply/held_in_part', 'sentence', [
    'said',
  ]),
  part(
    'middle',
    'Lines that have no item yet',
    'supply/without_item',
    'sentence',
    ['said'],
  ),
  part('middle', 'Where it is', 'custody/where_it_is', 'sentence', ['place']),
  part('middle', 'Who has it now', 'custody/who_has', 'sentence', [
    'holder',
    'said',
  ]),
  part('middle', 'What this record has now', 'custody/still_has', 'sentence', [
    'held',
    'said',
  ]),
  part(
    'costs',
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
      ['who', 'day', 'from', 'to', 'hours', 'status', 'marks', 'note'],
    ],
    [
      'time/corrected',
      'table',
      ['who', 'what', 'time', 'by', 'when', 'reason'],
      'Time that was put right',
    ],
  ),
  part('end', 'Changes', 'history/changes', 'table', [
    'when',
    'who',
    'what',
    'from',
    'to',
  ]),
];

const sourceIn = ({ entries }: DefaultPart) => entries[0]!.source;

/** The defaults that still speak for a page: neither placed nor taken off. */
export function defaultPartsFor(
  { parts = [], partsOff = [] }: ArrangedParts,
  offered?: ReadonlySet<string>,
): readonly DefaultPart[] {
  const settled = new Set([
    ...partsOff,
    ...parts.flatMap(({ entries }) => entries.map(({ source }) => source)),
  ]);
  return DEFAULT_RECORD_PARTS.flatMap((one) => {
    const entries = one.entries.filter(
      ({ source }) =>
        !settled.has(source) && (offered === undefined || offered.has(source)),
    );
    return entries.length ? [{ ...one, entries }] : [];
  });
}
/** What a default part is called by, before it has a place of its own. */
export const defaultPartId = (one: DefaultPart) => `default/${sourceIn(one)}`;
