import { z } from 'zod';
import type { RecordInquiry } from '../../runtime/src/record-inquiry.js';
import { formatMinor } from './ledger-budget.js';
import { groupLabel, groupLines, groupOf, WITHHELD } from './ledger-groups.js';
import { UNOPENABLE_RECORD } from './record-labels.js';

/**
 * SHOP-RESULT-1B: the income statement with a column for each shop, department
 * or place the company keeps apart. The figures come from
 * `platform.ledger_result_page` (migration 0327), the lines behind one of them
 * from `platform.ledger_result_entries`; this module lays them out. Whatever is
 * in no column of its own has a column that says so, so every row adds up to
 * the whole company, and an answer that does not is not shown.
 */
const amount = z.string().regex(/^-?\d+$/u);
const unit = { currency_code: z.string(), minor_unit: z.int().min(0).max(4) };
const ORIGINS = {
  goods: 'goods sold, used or counted',
  bank: 'bank fees and interest',
  assets: 'machines and other assets',
  rules: 'posting rules',
  companies: 'steps between two companies',
} as const;
export const resultPage = z.object({
  kind: z.literal('result'),
  meta: z.object({
    company: z.uuid(),
    from: z.iso.date(),
    through: z.iso.date(),
    booksStart: z.iso.date(),
    closedThrough: z.iso.date().nullable(),
    zone: z.string(),
    boundary: z.string(),
    markedSince: z.iso.date().nullable(),
    readInstant: z.string(),
  }),
  /** The largest first. */
  marks: z.array(z.uuid()).max(30),
  /** How many more there are, summed as `rest`. */
  rest: z.int().nonnegative(),
  rows: z
    .array(
      z.object({
        ...unit,
        class: z.enum(['income', 'expense']),
        account_id: z.uuid(),
        code: z.string(),
        label: z.string(),
        whole: amount,
        parts: z.record(z.string(), amount),
      }),
    )
    .max(500),
  undivided: z.array(
    z.object({
      ...unit,
      origin: z.enum(
        Object.keys(ORIGINS) as [keyof typeof ORIGINS, ...never[]],
      ),
      income: amount,
      expense: amount,
    }),
  ),
});
type ReadPage = z.infer<typeof resultPage>;
/** The page with the kind of each account, which says its group. */
export type ResultPage = Omit<ReadPage, 'rows'> & {
  readonly rows: readonly (ReadPage['rows'][number] & {
    readonly group: string | null;
  })[];
};
/** Null when the kind of an account is not known: its group is not guessed. */
export function withKinds(
  page: ReadPage,
  kinds: ReadonlyMap<string, string>,
): ResultPage | null {
  return page.rows.every((row) => kinds.has(row.account_id))
    ? {
        ...page,
        rows: page.rows.map((row) => ({
          ...row,
          group: kinds.get(row.account_id)!,
        })),
      }
    : null;
}

export const resultEntries = z.object({
  kind: z.literal('entries'),
  code: z.string(),
  label: z.string(),
  class: z.enum(['income', 'expense']),
  minor_unit: unit.minor_unit,
  readInstant: z.string(),
  total: amount,
  rows: z
    .array(
      z.object({
        entry_id: z.uuid(),
        entry_number: amount,
        line_number: z.int(),
        day: z.iso.date(),
        entry_kind: z.string(),
        has_source: z.boolean(),
        source_type_id: z.string().nullable(),
        record_id: z.uuid().nullable(),
        source_header_revision: amount.nullable(),
        dr: amount,
        cr: amount,
      }),
    )
    .max(51),
});

/** A column: one record, or one of the three that gather what has none. */
export interface ResultColumn {
  /** A record ID, `others`, `hidden` or `none`. */
  readonly key: string;
  readonly label: string;
  /** The parts of a row it adds up. */
  readonly parts: readonly string[];
}
/** With more than this many, the largest but one stand alone. */
export const RESULT_COLUMNS = 12;

const plural = (word: string) =>
  /(?:s|x|ch|sh)$/iu.test(word)
    ? word + 'es'
    : /[^aeiou]y$/iu.test(word)
      ? word.slice(0, -1) + 'ies'
      : word + 's';
const lower = (word: string) => word.charAt(0).toLowerCase() + word.slice(1);

/** `names` holds each mark's name as this person may read it. */
export function resultColumns(
  page: Pick<ResultPage, 'marks' | 'rest'>,
  names: ReadonlyMap<string, string>,
  kind: string,
): readonly ResultColumn[] {
  const named = (id: string) => {
    const name = names.get(id);
    return name === undefined || name === UNOPENABLE_RECORD ? null : name;
  };
  const seen = page.marks.filter((id) => named(id) !== null);
  const hidden = page.marks.filter((id) => named(id) === null);
  const alone =
    seen.length + page.rest > RESULT_COLUMNS
      ? seen.slice(0, RESULT_COLUMNS - 1)
      : seen;
  const others = seen.length + page.rest - alone.length;
  const used = new Map<string, number>();
  return [
    ...alone.map((id) => {
      const name = named(id)!;
      const times = (used.get(name) ?? 0) + 1;
      used.set(name, times);
      return {
        key: id,
        label: times === 1 ? name : `${name} (${String(times)})`,
        parts: [id],
      };
    }),
    ...(others
      ? [
          {
            key: 'others',
            label: `Others (${String(others)})`,
            parts: [
              ...seen.slice(alone.length),
              ...(page.rest ? ['rest'] : []),
            ],
          },
        ]
      : []),
    ...(hidden.length
      ? [
          {
            key: 'hidden',
            label: `${plural(kind)} you may not see`,
            parts: hidden,
          },
        ]
      : []),
    { key: 'none', label: 'Not marked', parts: ['none'] },
  ];
}

/** Which records the lines of one column name; null for one it is not. */
export function columnRecords(
  columns: readonly ResultColumn[],
  key: string,
): { readonly including?: string[]; readonly excluding?: string[] } | null {
  const column = columns.find((one) => one.key === key);
  if (!column) return null;
  if (key === 'none') return {};
  return key === 'others'
    ? {
        excluding: columns
          .filter((one) => one.key !== 'others' && one.key !== 'none')
          .flatMap(({ parts }) => parts),
      }
    : { including: [...column.parts] };
}

const total = (values: readonly string[]) =>
  values.reduce((sum, value) => sum + BigInt(value), 0n);

/** The groups of one currency: a sum for each column, and one for the whole. */
export const resultGroups = (
  rows: ResultPage['rows'],
  columns: readonly ResultColumn[],
) =>
  groupLines(
    'income',
    rows.map((row) => ({
      ...row,
      amounts: [
        ...columns.map(({ parts }) =>
          total(parts.map((part) => row.parts[part] ?? '0')).toString(),
        ),
        row.whole,
      ],
    })),
    columns.length + 1,
  );

/** The report, or null when its columns are not the whole of its rows. */
export function resultTables(
  page: ResultPage,
  columns: readonly ResultColumn[],
  kind: { readonly id: string; readonly label: string },
  queryId: string,
  detailQueryId?: string,
): Pick<RecordInquiry, 'tables' | 'notes'> | null {
  const { meta } = page;
  const known = new Set(columns.flatMap(({ parts }) => parts));
  const rows = page.rows.map((row) => ({
    ...row,
    amounts: columns.map(({ parts }) =>
      total(parts.map((part) => row.parts[part] ?? '0')),
    ),
  }));
  if (
    rows.some(
      (row) =>
        Object.keys(row.parts).some((part) => !known.has(part)) ||
        row.amounts.reduce((a, b) => a + b, 0n) !== BigInt(row.whole),
    )
  )
    return null;
  const currencies = [...new Set(rows.map((row) => row.currency_code))];
  const period = { asOf: meta.through, from: meta.from };
  const table = currencies.flatMap((currency) => {
    const own = rows.filter((row) => row.currency_code === currency);
    const money = (value: bigint) =>
      formatMinor(value.toString(), own[0]!.minor_unit);
    const told = (value: string | null | undefined) =>
      value == null ? WITHHELD : money(BigInt(value));
    const groups = resultGroups(own, columns);
    const net = groups.at(-1)!.amounts;
    const line = (
      type: string,
      label: string,
      cells: readonly string[],
      whole: string,
    ) => ({ cells: [currency, type, '', label, ...cells, whole] });
    const accounts = (key: string) =>
      own
        .filter((row) => groupOf(row) === key)
        .map((row) => ({
          cells: [
            currency,
            groupLabel(row),
            row.code,
            row.label,
            ...row.amounts.map(money),
            money(BigInt(row.whole)),
          ],
          drills: [
            ...columns.flatMap(({ key, parts }, i) =>
              parts.some((part) => part in row.parts)
                ? [
                    {
                      column: 4 + i,
                      queryId,
                      parameters: {
                        by: kind.id,
                        mark: key,
                        account: row.account_id,
                        currency,
                        ...period,
                      },
                    },
                  ]
                : [],
            ),
            ...(detailQueryId
              ? [
                  {
                    column: 4 + columns.length,
                    queryId: detailQueryId,
                    parameters: {
                      account: row.account_id,
                      currency,
                      ...period,
                    },
                  },
                ]
              : []),
          ],
        }));
    return [
      ...groups.slice(0, -1).flatMap(({ key, label, minus, amounts }) =>
        minus.length
          ? // Goods are not divided yet: no column has a gross result.
            [
              line(
                '',
                label,
                columns.map(() => ''),
                told(amounts.at(-1)),
              ),
            ]
          : [
              ...accounts(key),
              line(
                label,
                'Total',
                amounts.slice(0, -1).map(told),
                told(amounts.at(-1)),
              ),
            ],
      ),
      // Goods and more are not divided yet: no column is a result but the whole.
      ...(columns.length > 1
        ? [
            line(
              '',
              'Marked so far',
              columns.map(({ key }, i) => (key === 'none' ? '' : told(net[i]))),
              '',
            ),
          ]
        : []),
      line(
        '',
        'Not marked',
        columns.map(({ key }, i) => (key === 'none' ? told(net[i]) : '')),
        '',
      ),
      line(
        '',
        'Result',
        columns.map(() => ''),
        told(net.at(-1)),
      ),
    ];
  });
  /** “revenue 50.00, expenses 12.00”; a side that is zero is left out. */
  const both = (exponent: number, income: string, expense: string) =>
    [
      ['revenue', income],
      ['expenses', expense],
    ]
      .filter(([, value]) => value !== '0')
      .map(([label, value]) => `${label!} ${formatMinor(value!, exponent)}`)
      .join(', ');
  const word = lower(kind.label);
  const article = /^[aeiou]/iu.test(word) ? 'an' : 'a';
  return {
    notes: [
      'Company ' + meta.company,
      'Books start ' + meta.booksStart,
      'Books closed through ' + (meta.closedThrough ?? 'open'),
      meta.markedSince === null
        ? `No amount names ${article} ${word} in this period or before it.`
        : `Amounts name ${article} ${word} since ${meta.markedSince}. Nothing booked before that day is marked.`,
      ...currencies.map((currency) => {
        const own = page.rows.filter((row) => row.currency_code === currency);
        const none = (type: string) =>
          total(
            own
              .filter((row) => row.class === type)
              .map(({ parts }) => parts.none ?? '0'),
          ).toString();
        return `Not marked, ${currency}: ${both(own[0]!.minor_unit, none('income'), none('expense')) || 'nothing'}.`;
      }),
      ...[...new Set(page.undivided.map((one) => one.currency_code))].map(
        (currency) =>
          `Not divided yet, and part of what is not marked, ${currency}: ${page.undivided
            .filter((one) => one.currency_code === currency)
            .map(
              (one) =>
                `${ORIGINS[one.origin]}, ${both(one.minor_unit, one.income, one.expense)}`,
            )
            .join('; ')}. So a column is not yet the result of its ${word}.`,
      ),
      'Read ' +
        meta.readInstant +
        ' · ' +
        meta.zone +
        ' · day starts ' +
        meta.boundary,
    ],
    tables: [
      {
        pairs: true,
        label: `Income statement by ${kind.label}, ${meta.from} to ${meta.through}`,
        figures: {
          columns: [...columns, 'whole'].map((_, at) => 4 + at),
          currency: 0,
        },
        columns: [
          'Currency',
          'Type',
          'Account code',
          'Account name',
          ...columns.map(({ label }) => label),
          'Whole company',
        ],
        rows: table,
      },
    ],
  };
}

/** The lines behind one column of one account. */
export function resultEntryTables(
  entries: z.infer<typeof resultEntries>,
  rows: readonly (z.infer<typeof resultEntries>['rows'][number] & {
    readonly source: string;
  })[],
  column: string,
  period: { readonly from: string; readonly through: string },
  currency: string,
): Pick<RecordInquiry, 'tables' | 'notes'> {
  const money = (value: string) => formatMinor(value, entries.minor_unit);
  return {
    notes: [
      `${column}: ${entries.code} ${entries.label}, ${period.from} to ${period.through}: ${currency} ${money(entries.total)}`,
      'Read ' + entries.readInstant,
    ],
    tables: [
      {
        pairs: true,
        paged: true,
        label: `Entries of “${column}”`,
        figures: { columns: [5, 6], currency, record: 4 },
        columns: [
          'Accounting date',
          'Entry number',
          'Line number',
          'Kind',
          'Source reference',
          'Debit',
          'Credit',
          'Entry ID',
        ],
        rows: rows.map((row) => ({
          cells: [
            row.day,
            row.entry_number,
            String(row.line_number),
            row.entry_kind,
            row.source,
            money(row.dr),
            money(row.cr),
            row.entry_id,
          ],
        })),
      },
    ],
  };
}
