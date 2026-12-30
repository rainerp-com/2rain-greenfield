import { FILES_MEMBER, NOTICES_MEMBER, } from './record-parts.js';
const entry = ([source, show, columns, heading]) => ({
    source: `northstar.${source.replace('/', ':source.')}`,
    show,
    ...(heading && { heading }),
    columns: columns.map((column) => ({
        columnId: `northstar.${source.split('/')[0]}:column.${column}`,
    })),
});
const part = (where, title, ...entries) => ({
    title,
    stands: where.replace(', every page', ''),
    everyPage: where.endsWith('every page'),
    entries: (typeof entries[0] === 'string'
        ? [entries]
        : entries).map(entry),
});
export const DEFAULT_RECORD_PARTS = [
    part('top, every page', 'Billed so far', 'billing/billed_shares', 'sentence', ['line', 'said']),
    part('top, every page', 'Charge so far', 'billing/charge_so_far', 'figures', [
        'billed',
        'unbilled',
        'total',
    ]),
    part('top, every page', 'Billed too much so far', 'billing/over_billed', 'sentence', ['said']),
    part('top, every page', 'Held above the price', 'voids/held_above', 'sentence', ['said']),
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
    part('top, every page', 'Journals still to be reversed', 'journals/to_reverse', 'sentence', ['journal', 'said']),
    part('body', 'Due before this booking ends', 'service/before_booking_ends', 'table', ['due', 'record', 'about', 'status', 'next', 'last_done', 'in_progress']),
    part('body, every page', 'Due', 'service/due', 'table', [
        'due',
        'record',
        'about',
        'status',
        'next',
        'last_done',
        'in_progress',
    ]),
    part('body, every page', 'Codes', ['codes/live', 'table', ['code', 'came', 'part', 'added']], ['codes/taken_off', 'table', ['code', 'added', 'off'], 'Taken off']),
    part('body', 'Raised from', 'origin/raised_from', 'sentence', [
        'type',
        'record',
    ]),
    part('body, every page', 'Returned, credit expected', 'outstanding/credit_expected', 'table', ['return', 'open', 'went_back', 'amount']),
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
    part('body', 'Lines that have no item yet', 'supply/without_item', 'sentence', ['said']),
    part('body', 'Where it is', 'custody/where_it_is', 'sentence', ['place']),
    part('body', 'Who has it now', 'custody/who_has', 'sentence', [
        'holder',
        'said',
    ]),
    part('body', 'What this record has now', 'custody/still_has', 'sentence', [
        'held',
        'said',
    ]),
    part('body', 'More is asked for than there is', 'booking/short_of_kind', 'sentence', ['record', 'said']),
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
    part('body', 'Tax this customer is not charged', 'tax/not_charged', 'sentence', ['tax', 'proof']),
    part('body, every page', 'Held from what came here', 'supply/given', 'sentence', ['what', 'for', 'said']),
    part('body', 'Taken with this slip and still out', 'outstanding/slip_still_out', 'table', ['line', 'unit', 'taken', 'put_back', 'not_again', 'out']),
    part('costs, every page', 'Profit and loss', [
        'costing/posted_by_month',
        'table',
        ['month', 'currency', 'income', 'expense'],
    ], [
        'costing/posted',
        'table',
        ['currency', 'revenue', 'parts', 'other_cost', 'cost', 'margin'],
    ], [
        'costing/by_account',
        'table',
        ['type', 'group', 'account', 'currency', 'amount'],
    ], [
        'costing/postings',
        'table',
        ['entry', 'origin', 'day', 'account', 'currency', 'debit', 'credit'],
    ], ['costing/finished_goods', 'sentence', ['said']], [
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
    ], ['costing/parts_by_month', 'table', ['month', 'currency', 'cost']], ['costing/parts_by_name', 'table', ['name', 'currency', 'cost']], [
        'costing/ordered',
        'table',
        ['currency', 'posted_cost', 'ordered', 'together'],
    ], ['costing/ordered_lines', 'sentence', ['said']], [
        'costing/invoiced',
        'table',
        ['currency', 'invoiced', 'draft', 'posted_cost'],
    ], ['costing/invoices', 'sentence', ['invoice', 'said']], ['costing/labour', 'table', ['currency', 'amount']], [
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
    ], [
        'costing/with_linked_records',
        'table',
        ['from', 'currency', 'invoiced', 'posted_cost', 'left'],
        'With linked records',
    ]),
    part('afterTables', 'Time', [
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
    ], [
        'time/corrected',
        'table',
        ['who', 'what', 'time', 'by', 'when', 'reason'],
    ]),
    part('costs, every page', 'Brought in from a file', 'origin/file', 'sentence', ['said']),
    part('body, every page', 'AI limits', 'ailimits/holding', 'table', [
        'what',
        'deeds',
        'records',
        'when',
        'above',
    ]),
    part('body, every page', 'Changes to many records', 'bulkjobs/running', 'table', ['who', 'records', 'many', 'far', 'state']),
    part('costs, every page', 'Changes', 'history/changes', 'table', [
        'when',
        'who',
        'what',
        'from',
        'to',
    ]),
];
const sourceIn = ({ entries }) => entries[0].source;
/** What a default part is called by, before it has a place of its own. */
export const defaultPartId = (one) => `default/${sourceIn(one)}`;
/** The defaults that speak for a page: none once its company arranged it. */
export function defaultPartsFor({ parts, composed }, offered) {
    if (parts)
        return [];
    return DEFAULT_RECORD_PARTS.flatMap((one) => {
        if (!composed && !one.everyPage)
            return [];
        const entries = one.entries.filter(({ source }) => offered === undefined || offered.has(source));
        return entries.length ? [{ ...one, entries }] : [];
    });
}
/**
 * The members of a page in the order it shows them, where `own` are the
 * page's own (its sections, its progress, its tables). A page nobody arranged
 * is drawn by this, and the first change of a part writes this: one function,
 * so that the change moves nothing but what it says.
 */
export function pageOrder(own, tables, defaults, of) {
    const standing = (where) => defaults.filter(({ stands }) => stands === where).map(of.part);
    const after = standing('afterTables');
    const body = own.flatMap((one) => (one === tables ? [one, ...after] : [one]));
    return [
        ...standing('top'),
        ...body,
        of.handMade(NOTICES_MEMBER),
        ...standing('body'),
        of.handMade(FILES_MEMBER),
        ...standing('costs'),
        ...(tables !== undefined && own.includes(tables) ? [] : after),
    ];
}
