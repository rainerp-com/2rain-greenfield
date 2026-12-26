import {
  decimalUnits,
  unitsDecimal,
} from '../../../packages/canonical-model/src/line-stock.js';
import type {
  CurrencyAmount,
  LeftOutType,
  LinkedFigures,
} from '../../../packages/canonical-model/src/record-linked-figures.js';
import type { RecordInvoiced } from '../../../packages/canonical-model/src/record-invoiced.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { SemanticRecordDto } from '../../../packages/runtime/src/semantic-query-gateway.js';

interface RecordKey {
  readonly entityId: string;
  readonly recordId: string;
}
/** REPAIR-EDGES-1: what was invoiced from a record; null: nothing bills it. */
export type RecordInvoicedGateway = (
  view: RequestRuntimeView,
  company: string,
  record: RecordKey,
) => Promise<RecordInvoiced | null>;
/** One record a bill was raised from; null: this person may not open it. */
export interface RaisedFrom {
  readonly entityId: string;
  readonly record: SemanticRecordDto | null;
}
/** The records listed, and how many more there are. */
export interface RaisedFromRecords {
  readonly records: readonly RaisedFrom[];
  readonly more: number;
}
export type RaisedFromGateway = (
  view: RequestRuntimeView,
  company: string,
  invoice: RecordKey,
) => Promise<RaisedFromRecords>;

/** COST-MANY-1: the figures of the cost-collecting records that link here. */
export type LinkedFiguresGateway = (
  view: RequestRuntimeView,
  company: string,
  record: RecordKey,
) => Promise<LinkedFigures>;

type Posted = SemanticRecordDto['costObjectProfitAndLoss'];

const decimals = (amount: string) => amount.split('.')[1]?.length ?? 0;
/** Exact plus and minus of plain decimals, at the most decimals of any. */
export function combined(
  plus: readonly string[],
  minus: readonly string[] = [],
): string {
  const sum = (amounts: readonly string[]) =>
    amounts.reduce((total, amount) => total + decimalUnits(amount), 0n);
  const scale = Math.max(0, ...[...plus, ...minus].map(decimals));
  const [whole, fraction = ''] = unitsDecimal(sum(plus) - sum(minus)).split(
    '.',
  );
  return scale ? `${whole!}.${fraction.padEnd(scale, '0')}` : whole!;
}
const NOT_SHOWN = 'Not shown';
const TOGETHER = 'Together';
/** The same line where something that belongs here is, or may be, left out. */
const COUNTED_HERE = 'Together, of the records counted here';

/**
 * The words beside a record's costs. A cost the ledger did not answer is said
 * to be not shown; it is 0.00 only when the ledger answered and holds none.
 */
export function invoicedWords(
  invoiced: RecordInvoiced,
  posted: Posted,
): {
  readonly rows: readonly (readonly string[])[];
  readonly notes: readonly string[];
} {
  if (invoiced.status === 'withheld')
    return {
      rows: [],
      notes: [
        'What was invoiced from this record is not shown to you: you may not read all of it, or it could not be read just now.',
      ],
    };
  if (!invoiced.totals.length)
    return { rows: [], notes: ['Nothing is invoiced from this record.'] };
  const available = posted?.status === 'available' ? posted : undefined;
  const cost = (currency: string, like: string) =>
    !available?.totals
      ? 'Not shown'
      : (available.totals.find((total) => total.currency === currency)?.cost ??
        like.replace(/\d/gu, '0').replace(/^0+(?=0)/u, ''));
  // A currency that only has a cost keeps its row, so no cost drops out.
  const costOnly = (available?.totals ?? []).filter(
    (total) =>
      decimalUnits(total.cost) !== 0n &&
      !invoiced.totals.some(({ currency }) => currency === total.currency),
  );
  const rows = [
    ...invoiced.totals.map(({ currency, invoiced: sent, draft }) => [
      currency,
      sent,
      draft,
      cost(currency, sent),
    ]),
    ...costOnly.map((total) => {
      const none = combined([total.cost], [total.cost]);
      return [total.currency, none, none, total.cost];
    }),
  ];
  return {
    rows,
    notes: [
      'Before tax, with any recorded time that was invoiced. Voided invoices are left out; credits given later are not taken off.',
      ...invoiced.totals.flatMap(({ currency, credited }) =>
        credited !== null && decimalUnits(credited) !== 0n
          ? [
              `Credit notes took back ${currency} ${credited} of it; the margin counts that.`,
            ]
          : [],
      ),
    ],
  };
}

/** What the one margin is worked out from; undefined is "there is none". */
export interface MarginParts {
  readonly posted: Posted;
  readonly labour: SemanticRecordDto['labourCost'];
  readonly invoiced: RecordInvoiced | undefined;
  /** PARTS-BY-SECTION-1: only on a record that lines name. */
  readonly partsFor?: SemanticRecordDto['partsFor'];
}
/** The parts that count for this record though they are posted elsewhere. */
const ownParts = (partsFor: MarginParts['partsFor']) =>
  partsFor?.status === 'available' && partsFor.own ? partsFor : undefined;
/**
 * SECTIONS-ONE-BILL-1: a record that is billed, or whose time has pay rates,
 * has one margin (`marginWords`) and its posted figures stand without one of
 * their own. Any other record shows the posted margin, which is all there is.
 */
export const hasOneMargin = ({
  labour,
  invoiced,
  partsFor,
}: Pick<MarginParts, 'labour' | 'invoiced' | 'partsFor'>): boolean =>
  labour !== undefined ||
  invoiced !== undefined ||
  ownParts(partsFor) !== undefined;

/**
 * What was billed: the invoices of the record less what credit notes took back
 * of their lines, and what the books hold on the record beside them. What the
 * books hold of those very lines (`booked`) is in both, and is counted once.
 */
function billedIn(
  currency: string,
  posted: Extract<NonNullable<Posted>, { status: 'available' }>,
  invoiced: Extract<RecordInvoiced, { status: 'ready' }> | undefined,
): string {
  const revenue =
    posted.totals?.find((one) => one.currency === currency)?.revenue ?? '0';
  if (!invoiced) return revenue;
  const one = invoiced.totals.find((total) => total.currency === currency);
  if (!one) return revenue;
  const other = combined([revenue], [one.booked]);
  // Lines that name the record but are not income in its books (issued before
  // they were kept, or not earned yet) take nothing off the rest. Where they
  // are, less than nothing beside them is real: a journal took it away.
  const income = new Set(
    (posted.accounts ?? []).flatMap((account) =>
      account.class === 'income' && account.currency === currency
        ? [account.accountCode]
        : [],
    ),
  );
  const inBooks =
    posted.postings?.some(
      (line) =>
        line.source === 'document' &&
        line.side === 'credit' &&
        line.currency === currency &&
        income.has(line.accountCode),
    ) === true ||
    (posted.postingsTruncated === true &&
      posted.sources?.includes('document') === true);
  const beside =
    decimalUnits(one.booked) > 0n && !inBooks && decimalUnits(other) < 0n
      ? '0'
      : other;
  return combined([one.invoiced, beside], [one.credited ?? '0']);
}

/**
 * SECTIONS-ONE-BILL-1: billed less all cost, in one figure for each currency.
 * A part the person may not see, or an hour without a rate, leaves no margin
 * at all: a figure without it would be wrong, and would tell the part.
 */
export function marginWords({
  posted,
  labour,
  invoiced,
  partsFor,
}: MarginParts): {
  readonly rows: readonly (readonly string[])[];
  readonly notes: readonly string[];
} {
  const none = (why: string) => ({
    rows: [],
    notes: [`The margin is not shown, because ${why}.`],
  });
  if (posted?.status !== 'available' || !posted.totals)
    return none('the cost is not shown to you');
  if (labour?.status === 'withheld')
    return none('the cost of the recorded time is not shown to you');
  if (invoiced?.status === 'withheld')
    return none('what was invoiced is not shown to you');
  if (invoiced?.totals.some(({ credited }) => credited === null))
    return none('what was credited is not shown to you');
  if (partsFor?.status === 'withheld')
    return none('the cost of the parts is not shown to you');
  const parts = ownParts(partsFor);
  if (parts?.waiting)
    return none(
      `the cost of ${parts.waiting === 1 ? '1 part' : `${String(parts.waiting)} parts`} for this record waits to be posted`,
    );
  if (posted.partsNotIncluded)
    return none(
      `${posted.partsNotIncluded === 1 ? '1 part line' : `${String(posted.partsNotIncluded)} part lines`} taken from stock for this record ${posted.partsNotIncluded === 1 ? 'has' : 'have'} no cost here`,
    );
  if (labour?.missing)
    return none(
      `${labour.missing === 1 ? '1 time entry has' : `${String(labour.missing)} time entries have`} no pay rate on ${labour.missing === 1 ? 'its' : 'their'} work day`,
    );
  const { totals } = posted;
  const currencies = [
    ...new Set(
      [
        totals,
        labour?.totals ?? [],
        invoiced?.totals ?? [],
        parts?.totals ?? [],
      ].flatMap((part) => part.map(({ currency }) => currency)),
    ),
  ].sort();
  const rows = currencies.map((currency) => {
    const spent = totals.find((one) => one.currency === currency)?.cost ?? '0';
    const time =
      labour?.totals.find((one) => one.currency === currency)?.amount ?? '0';
    const taken =
      parts?.totals.find((one) => one.currency === currency)?.amount ?? '0';
    const billed = billedIn(currency, posted, invoiced);
    // Every cell at the decimals of the currency, as its known figures have.
    const zero = combined(
      [billed, spent, time, taken],
      [billed, spent, time, taken],
    );
    return [
      currency,
      combined([billed, zero]),
      combined([spent, zero]),
      ...(parts ? [combined([taken, zero])] : []),
      ...(labour ? [combined([time, zero])] : []),
      combined([spent, taken, time, zero]),
      combined([billed, zero], [spent, taken, time]),
    ];
  });
  return {
    rows,
    notes: rows.length
      ? [
          'The margin is what was billed less all cost. Billed: what was invoiced from this record less what credit notes took back of its lines, and other revenue posted to it, before tax. Drafts are not in it, and neither is a credit that names no line of an invoice.',
          ...(posted.putBacksWaiting
            ? [
                'Parts that were put back wait to be posted: their cost is still in it.',
              ]
            : []),
          ...(rows.length > 1
            ? [
                'Each currency stands on its own: currencies are not added together or converted.',
              ]
            : []),
        ]
      : [],
  };
}
export const marginColumns = ({
  labour,
  partsFor,
}: Pick<MarginParts, 'labour' | 'partsFor'>) => [
  'Currency',
  'Billed',
  'Posted cost',
  ...(ownParts(partsFor) ? ['Parts of its lines'] : []),
  ...(labour ? ['Labour (not posted)'] : []),
  'All cost',
  'Margin',
];

const LEFT_OUT: Readonly<Record<LeftOutType['reason'], string>> = {
  noCost: 'they link to this record but do not collect cost',
  itself: 'a record that names another of its own type is not added to it',
  chain: 'reached only through a linked record',
  booksOnly: 'they book this record but have no link that names it',
};

/** Which records count, said beside every table: never a guess in silence. */
function countedWords(
  { types, leftOut }: LinkedFigures,
  label: (entityId: string) => string,
  linkLabel: (relationId: string) => string,
  ownLabel: string,
): string[] {
  const reasons = [...new Set(leftOut.map(({ reason }) => reason))].sort();
  return [
    ...types.map((type) => {
      const known = type.unlinkedBookings?.known ?? 0;
      return (
        `${label(type.entityId)}: counts only records whose ${type.relationIds.map(linkLabel).join(' or ')} names this record` +
        (known
          ? `; ${type.unlinkedBookings!.certain ? '' : 'at least '}${String(known)} ${known === 1 ? 'booking' : 'bookings'} of this record ${known === 1 ? 'names' : 'name'} no such link`
          : '') +
        (type.status === 'ready' && type.unlinkedBookings?.certain === false
          ? '; some bookings could not be checked'
          : '') +
        '.'
      );
    }),
    'A record that only books this one, names it on a line, or links to one of these records or to a line of one is not counted.',
    `Records that name another record of ${ownLabel} are counted there.`,
    ...reasons.map(
      (reason) =>
        `Left out: ${[
          ...new Set(
            leftOut
              .filter((type) => type.reason === reason)
              .map((type) => label(type.entityId)),
          ),
        ].join(', ')} (${LEFT_OUT[reason]}).`,
    ),
  ];
}

/** What one line of the linked table knows; null: may not be read. */
interface LinkedLine {
  readonly from: string;
  readonly invoiced: readonly CurrencyAmount[] | null;
  readonly cost: readonly CurrencyAmount[] | null;
}

/**
 * COST-MANY-1: this record and the records that link to it, one line each per
 * currency, and one line together. A cost is posted to one record only and
 * each record stands in one line only, so the last line counts nothing twice.
 * A figure somebody may not read is "Not shown", there and in every sum. The
 * last line is a plain "Together" only when nothing is known to be left out.
 */
export function linkedFiguresWords(
  own: {
    readonly invoiced: RecordInvoiced | undefined;
    readonly posted: Posted;
  },
  figures: LinkedFigures,
  label: (entityId: string) => string,
  linkLabel: (relationId: string) => string,
  /** What this record's own type is called. */
  ownLabel: string,
): {
  readonly rows: readonly (readonly string[])[];
  readonly notes: readonly string[];
} {
  const linked = figures.types;
  const complete =
    !figures.leftOut.length &&
    linked.every(
      ({ unlinkedBookings: booked }) =>
        !booked || (booked.certain && !booked.known),
    );
  const ready = linked.filter((type) => type.status === 'ready');
  const lines: LinkedLine[] = [
    {
      from: 'This record',
      // Undefined: nothing bills this record type.
      invoiced:
        own.invoiced === undefined
          ? []
          : own.invoiced.status === 'ready'
            ? own.invoiced.totals.map(({ currency, invoiced }) => ({
                currency,
                amount: invoiced,
              }))
            : null,
      cost:
        own.posted?.status === 'available' && own.posted.totals
          ? own.posted.totals.map(({ currency, cost }) => ({
              currency,
              amount: cost,
            }))
          : null,
    },
    ...ready.map((type) => ({
      from: `${label(type.entityId)} (${String(type.records)})`,
      invoiced: type.invoiced,
      cost: type.cost,
    })),
  ];
  const whole = ready.length === linked.length;
  const known = lines.flatMap((line) => [
    ...(line.invoiced ?? []),
    ...(line.cost ?? []),
  ]);
  const zero = (currency: string) => {
    const like = known.find((part) => part.currency === currency)!.amount;
    return combined([like], [like]);
  };
  const amount = (
    parts: readonly CurrencyAmount[] | null,
    currency: string,
  ): string | null =>
    parts &&
    (parts.find((part) => part.currency === currency)?.amount ??
      zero(currency));
  const row = (
    from: string,
    currency: string,
    invoiced: string | null,
    cost: string | null,
  ) => [
    from,
    currency,
    invoiced ?? NOT_SHOWN,
    cost ?? NOT_SHOWN,
    invoiced === null || cost === null
      ? NOT_SHOWN
      : combined([invoiced], [cost]),
  ];
  const together = (key: 'invoiced' | 'cost', currency: string) => {
    if (!whole) return null;
    const parts: string[] = [];
    for (const line of lines) {
      const part = amount(line[key], currency);
      if (part === null) return null;
      parts.push(part);
    }
    return combined(parts);
  };
  const count = (key: 'partsNotIncluded' | 'putBacksWaiting') =>
    ready.reduce((total, type) => total + type[key], 0);
  const missing = count('partsNotIncluded');
  const waiting = count('putBacksWaiting');
  const tooMany = linked.filter((type) => type.status === 'tooMany');
  const unread =
    linked.some((type) => type.status === 'withheld') ||
    lines.some((line) => !line.invoiced || !line.cost);
  return {
    rows: [...new Set(known.map((part) => part.currency))]
      .sort()
      .flatMap((currency) => [
        ...lines.map((line) =>
          row(
            line.from,
            currency,
            amount(line.invoiced, currency),
            amount(line.cost, currency),
          ),
        ),
        row(
          complete ? TOGETHER : COUNTED_HERE,
          currency,
          together('invoiced', currency),
          together('cost', currency),
        ),
      ]),
    notes: [
      ...(known.length
        ? [
            'Each cost is posted to one record only. The cost of a linked record is shown here and stays on that record: it is not in the margin above.',
            'Issued invoices before tax, with any recorded time that was invoiced. Drafts, credits given later and the cost of recorded time, which is not posted, are not in these figures, and an invoice typed by hand is not counted. A linked record counts whole, also when it links to other records too.',
          ]
        : unread || tooMany.length
          ? []
          : [
              'Nothing is invoiced or posted on this record or on the linked records counted here.',
            ]),
      ...countedWords(figures, label, linkLabel, ownLabel),
      ...(unread
        ? [
            'Some figures of this record or of records that can link to it are not shown to you: you may not read all of them, or they could not be read just now.',
          ]
        : []),
      ...tooMany.map(
        (type) =>
          `More ${label(type.entityId)} link here than this page adds up, so their figures are left out and nothing is added together.`,
      ),
      ...(missing
        ? [
            `${String(missing)} stock ${missing === 1 ? 'line' : 'lines'} taken for linked records ${missing === 1 ? 'has' : 'have'} no cost here; open those records to see why.`,
          ]
        : []),
      ...(waiting
        ? [
            `${String(waiting)} put ${waiting === 1 ? 'back' : 'backs'} of stock taken for linked records ${waiting === 1 ? 'is' : 'are'} waiting to be posted. The cost here still includes that stock until ${waiting === 1 ? 'it posts' : 'they post'}.`,
          ]
        : []),
    ],
  };
}

export interface PartsForWords {
  readonly heads: readonly string[];
  readonly rows: readonly (readonly string[])[];
  readonly notes: readonly string[];
}
/**
 * PARTS-BY-SECTION-1: what parts cost by what their lines name. On the record
 * they were taken on the rows add up to its cost in the books; on a record that
 * lines name, its own parts by month, and when a line came or went.
 */
export function partsForWords(
  partsFor: SemanticRecordDto['partsFor'],
): PartsForWords | null {
  if (!partsFor) return null;
  if (partsFor.status === 'withheld')
    return {
      heads: [],
      rows: [],
      notes: ['The cost of the parts is not shown to you.'],
    };
  if (partsFor.own)
    return {
      heads: ['Month', 'Currency', 'Parts'],
      rows: partsFor.months.length
        ? [
            ...partsFor.months.map((one) => [
              one.month,
              one.currency,
              one.amount,
            ]),
            ...partsFor.totals.map((one) => [
              TOGETHER,
              one.currency,
              one.amount,
            ]),
          ]
        : [],
      notes: [
        partsFor.months.length
          ? 'Parts whose lines name this record. Their cost is posted where they were taken, so it is not posted here a second time.'
          : 'No parts were taken for this record yet.',
        ...partsFor.moves.map(({ day, currency, amount }) =>
          amount.startsWith('-')
            ? `On ${day} a line went to another record and took ${currency} ${amount.slice(1)} along. What was billed before does not change.`
            : `On ${day} a line came from another record with ${currency} ${amount}. What was billed before does not change.`,
        ),
        'Time clocked on lines that name this record has no cost here, so it is not in it.',
        ...waitsWords(partsFor.waiting),
      ],
    };
  return takenForWords(partsFor);
}
const waitsWords = (waiting: number) =>
  waiting
    ? [
        `${waiting === 1 ? '1 movement is' : `${String(waiting)} movements are`} not posted yet and not in it.`,
      ]
    : [];

/** What lines took on a record or below it, by what they name; beside its own
 * parts where the record is named by lines too. */
export function takenForWords(
  partsFor: SemanticRecordDto['partsFor'],
): PartsForWords | null {
  if (partsFor?.status !== 'available') return null;
  const rows = [
    ...partsFor.parts.map((one) => [
      one.record === null
        ? `No ${partsFor.kind} named`
        : (one.name ?? NOT_SHOWN),
      one.currency,
      one.amount,
    ]),
    ...partsFor.beside.map((one) => [
      one.what === 'finished'
        ? 'Gone into finished goods'
        : 'Not from a line: bills, journals and the rest',
      one.currency,
      one.amount,
    ]),
  ];
  if (!rows.length && !partsFor.partsWaiting) return null;
  const currencies = [...new Set(rows.map((row) => row[1]!))].sort();
  return {
    heads: [partsFor.kind, 'Currency', 'Cost'],
    rows: [
      ...rows,
      ...currencies.map((currency) => [
        TOGETHER,
        currency,
        combined(rows.filter((row) => row[1] === currency).map((r) => r[2]!)),
      ]),
    ],
    notes: waitsWords(partsFor.partsWaiting),
  };
}
