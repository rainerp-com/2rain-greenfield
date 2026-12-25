import { z } from 'zod';
import type { RecordInquiry } from '../../runtime/src/record-inquiry.js';
import {
  formatMinor,
  lineCells,
  totalCells,
  type BudgetComparison,
} from './ledger-budget.js';

/**
 * JOB-PROFITABILITY-2 (FIN-STATEMENTS): the income statement and the balance
 * sheet, each beside the period before it, as two outputs of the journal
 * inquiry read model. The figures come from `platform.ledger_statement_page`
 * (migration 0187), under the same gate as the trial balance; this module only
 * parses and lays them out. An answer of any other shape is hidden.
 */
export type LedgerStatement = 'income' | 'balance';

const amount = z.string().regex(/^-?\d+$/u);
const pair = z.tuple([amount, amount]);
const day = z.iso.date();
export const statementPage = z.object({
  kind: z.literal('statement'),
  meta: z.object({
    company: z.uuid(),
    statement: z.enum(['income', 'balance']),
    from: day,
    through: day,
    priorFrom: day.nullable(),
    priorThrough: day,
    booksStart: day,
    closedThrough: day.nullable(),
    zone: z.string(),
    boundary: z.string(),
    record: z.uuid().nullable(),
    recordLabel: z.string().nullable(),
    readInstant: z.string(),
  }),
  rows: z
    .array(
      z.object({
        currency_code: z.string(),
        minor_unit: z.int().min(0).max(4),
        class: z.enum(['income', 'expense', 'asset', 'liability', 'equity']),
        group: z.string().nullable(),
        account_id: z.uuid().nullable(),
        code: z.string(),
        label: z.string(),
        current: amount,
        prior: amount,
      }),
    )
    .max(500),
  totals: z.array(
    z.object({
      currency_code: z.string(),
      minor_unit: z.int().min(0).max(4),
      income: pair,
      expense: pair,
      net: pair,
      assets: pair,
      claims: pair,
      difference: pair,
    }),
  ),
});
export type StatementPage = z.infer<typeof statementPage>;

export { formatMinor };

const change = (now: string, before: string) =>
  (BigInt(now) - BigInt(before)).toString();

const CLASS_LABEL: Record<StatementPage['rows'][number]['class'], string> = {
  income: 'Revenue',
  expense: 'Expense',
  asset: 'Asset',
  liability: 'Liability',
  equity: 'Equity',
};

const CLASS_ORDER = ['income', 'expense'];
/** The statement's own order, with the accounts that only have a budget. */
const withBudgeted = (
  rows: StatementPage['rows'],
  budget: BudgetComparison,
): StatementPage['rows'] =>
  budget.added.length
    ? [...rows, ...budget.added].sort((a, b) => {
        const key = (r: StatementPage['rows'][number]) => [
          r.currency_code,
          String(CLASS_ORDER.indexOf(r.class)),
          r.code,
        ];
        const [left, right] = [key(a), key(b)];
        const at = left.findIndex((part, i) => part !== right[i]);
        return at < 0 ? 0 : left[at]! < right[at]! ? -1 : 1;
      })
    : rows;
/** A period with a budget and nothing posted still has its result lines. */
const withBudgetTotals = (
  totals: StatementPage['totals'],
  budget: BudgetComparison,
): StatementPage['totals'] => {
  if (totals.some((t) => t.currency_code === budget.currency)) return totals;
  const zero: [string, string] = ['0', '0'];
  return [
    ...totals,
    {
      currency_code: budget.currency,
      minor_unit: budget.minorUnit,
      income: zero,
      expense: zero,
      net: zero,
      assets: zero,
      claims: zero,
      difference: zero,
    },
  ].sort((a, b) => (a.currency_code < b.currency_code ? -1 : 1));
};

/**
 * Lay out one statement page. `detailQueryId` is the general-ledger detail
 * query beside it, when the release declares one: each account's current
 * figure then opens the postings behind it.
 */
export function statementTables(
  page: StatementPage,
  detailQueryId?: string,
  /** BUDGET-CHARTS-1: the company's budget of this period, when it has one. */
  budget?: BudgetComparison,
): Pick<RecordInquiry, 'tables' | 'notes'> {
  const { meta, totals } = page;
  const rows = budget ? withBudgeted(page.rows, budget) : page.rows;
  const income = meta.statement === 'income';
  const compared = budget ? ['Budget', 'Difference'] : [];
  /** The two cells of a line; `cells` only where there is a budget. */
  const beside = <P>(
    currency: string,
    planned: P | undefined,
    cells: (planned: P) => [string, string],
  ): string[] =>
    !budget
      ? []
      : currency !== budget.currency || planned === undefined
        ? ['No budget', '']
        : cells(planned);
  const nowLabel = income
    ? meta.from + ' to ' + meta.through
    : 'As at ' + meta.through;
  const beforeLabel = income
    ? meta.priorFrom + ' to ' + meta.priorThrough
    : 'As at ' + meta.priorThrough;
  const notes = [
    'Company ' + meta.company,
    'Books start ' + meta.booksStart,
    'Books closed through ' + (meta.closedThrough ?? 'open'),
    income
      ? 'Compared with the ' +
        String(
          (Date.parse(meta.through) - Date.parse(meta.from)) / 86400000 + 1,
        ) +
        ' days before'
      : 'Compared with the day before ' + meta.from,
    ...(meta.record
      ? [
          'Only postings that name ' +
            (meta.recordLabel ?? meta.record) +
            ' are counted',
        ]
      : []),
    ...(budget?.notes ?? []),
    'Read ' +
      meta.readInstant +
      ' · ' +
      meta.zone +
      ' · day starts ' +
      meta.boundary,
  ];
  const money = (v: string, unit: number) => formatMinor(v, unit);
  const accounts: RecordInquiry['tables'][number] = {
    label: income ? 'Income statement' : 'Balance sheet',
    columns: [
      'Currency',
      'Type',
      'Account code',
      'Account name',
      nowLabel,
      ...compared,
      beforeLabel,
      'Change',
    ],
    rows: rows.map((r) => ({
      cells: [
        r.currency_code,
        CLASS_LABEL[r.class],
        r.code,
        r.label,
        money(r.current, r.minor_unit),
        ...beside(r.currency_code, budget?.byCode.get(r.code), (planned) =>
          lineCells(
            r.class === 'income' ? 'income' : 'expense',
            r.current,
            planned,
            budget!,
          ),
        ),
        money(r.prior, r.minor_unit),
        money(change(r.current, r.prior), r.minor_unit),
      ],
      ...(detailQueryId && r.account_id
        ? {
            drill: {
              column: 4,
              queryId: detailQueryId,
              parameters: {
                account: r.account_id,
                currency: r.currency_code,
                asOf: meta.through,
                from: income
                  ? meta.from
                  : meta.booksStart <= meta.through
                    ? meta.booksStart
                    : '0001-01-01',
              },
            },
          }
        : {}),
    })),
  };
  const line = (
    label: string,
    unit: number,
    [now, before]: readonly [string, string],
  ) => ({
    label,
    now: money(now, unit),
    before: money(before, unit),
    change: money(change(now, before), unit),
  });
  const summary: RecordInquiry['tables'][number] = income
    ? {
        label: 'Result',
        columns: [
          'Currency',
          'Line',
          nowLabel,
          ...compared,
          beforeLabel,
          'Change',
        ],
        rows: (budget ? withBudgetTotals(totals, budget) : totals).flatMap(
          (t) =>
            (
              [
                ['Revenue', 'income'],
                ['Expenses', 'expense'],
                ['Net result', 'net'],
              ] as const
            ).map(([label, kind]) => {
              const l = line(label, t.minor_unit, t[kind]);
              return {
                cells: [
                  t.currency_code,
                  l.label,
                  l.now,
                  ...beside(t.currency_code, budget?.totals[kind], (planned) =>
                    totalCells(kind, t[kind][0], planned, t.minor_unit),
                  ),
                  l.before,
                  l.change,
                ],
              };
            }),
        ),
      }
    : {
        label: 'Check',
        columns: ['Currency', 'Line', nowLabel, beforeLabel, 'Check'],
        rows: totals.flatMap((t) => {
          const balanced = t.difference.every((d) => BigInt(d) === 0n);
          return [
            line('Assets', t.minor_unit, t.assets),
            line('Liabilities and equity', t.minor_unit, t.claims),
            line('Difference', t.minor_unit, t.difference),
          ].map((l, i) => ({
            cells: [
              t.currency_code,
              l.label,
              l.now,
              l.before,
              i === 2 ? (balanced ? 'Balanced' : 'Out of balance') : '',
            ],
          }));
        }),
      };
  return {
    notes,
    tables: budget
      ? [
          { ...accounts, pairs: true },
          { ...summary, pairs: true },
        ]
      : [accounts, summary],
  };
}
