import { performance } from 'node:perf_hooks';
import type { Pool } from 'pg';
import { z } from 'zod';
import { REPORT_READER_POLICY } from '../../runtime/src/declared-report.js';
import {
  recordInquiries,
  type RecordInquiry,
} from '../../runtime/src/record-inquiry.js';
import { requestDeadline } from '../../runtime/src/request-deadline.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
} from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  registeredQueryFromPinnedView,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryReadModelExecutor,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  withTrustedRequestTransaction,
  withTrustedRequestRead,
  withReadSnapshot,
  setTransactionDeadline,
} from './request-context.js';
import { formatJournalAmount } from './ledger-report-read-model.js';

/**
 * ACCT-STATEMENTS-1: profit and loss over a date range and the balance sheet as
 * at a date, as two more inquiries on the record-inquiry block of the company
 * record (the general report variant: a read-model source with subtotal and
 * computed rows). One company, one held snapshot, one table per currency,
 * integer minor units throughout. The SQL is platform.ledger_statement_page.
 */
export type StatementShape = 'profitLoss' | 'balanceSheet';

const amount = z.string().regex(/^-?\d+$/u);
export const statementRow = z.strictObject({
  currency_code: z.string().regex(/^[A-Z]{3}$/u),
  minor_unit: z.int().min(0).max(4),
  account_id: z.uuid().nullable(),
  code: z.string(),
  label: z.string(),
  class: z.string(),
  role: z.string(),
  net: amount,
});
export type StatementRow = z.infer<typeof statementRow>;
const page = z.strictObject({
  kind: z.literal('page'),
  meta: z.strictObject({
    company: z.uuid(),
    shape: z.enum(['profitLoss', 'balanceSheet']),
    from: z.iso.date().nullable(),
    asOf: z.iso.date(),
    fiscal: z.iso.date(),
    booksStart: z.iso.date(),
    closedThrough: z.iso.date().nullable(),
    calendar: z.uuid(),
    calendarVersion: z.int(),
    zone: z.string(),
    boundary: z.string(),
    postedThrough: z.string(),
    readInstant: z.string(),
    entryCounter: amount,
    unposted: z.int().min(0),
  }),
  rows: z.array(statementRow).max(REPORT_READER_POLICY.groups),
});
const narrowAnswer = z.object({ kind: z.literal('narrow') });

const inquiryArgs = z.strictObject({
  from: z.iso.date().optional(),
  asOf: z.iso.date().optional(),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/u)
    .optional(),
  compareFrom: z.iso.date().optional(),
  compareAsOf: z.iso.date().optional(),
});

const ROLE = 'northstar.ledger:role.';
interface Section {
  label: string;
  total: string;
  /** Debit-positive stored net times sign gives the presented amount. */
  sign: bigint;
  take: (r: StatementRow) => boolean;
}
type Line =
  | { kind: 'section'; section: Section }
  | {
      kind: 'computed';
      label: string;
      value: (totals: Map<string, bigint>) => bigint;
    };

const PROFIT_LOSS: Line[] = (() => {
  const revenue: Section = {
    label: 'Revenue',
    total: 'Total revenue',
    sign: -1n,
    take: (r) => r.class === 'income' && r.role !== ROLE + 'other_income',
  };
  const costOfSales: Section = {
    label: 'Cost of sales',
    total: 'Total cost of sales',
    sign: 1n,
    take: (r) => r.class === 'expense' && r.role === ROLE + 'cost_of_sales',
  };
  const expenses: Section = {
    label: 'Expenses',
    total: 'Total expenses',
    sign: 1n,
    take: (r) =>
      r.class === 'expense' &&
      r.role !== ROLE + 'cost_of_sales' &&
      r.role !== ROLE + 'other_expense',
  };
  const otherIncome: Section = {
    label: 'Other income',
    total: 'Total other income',
    sign: -1n,
    take: (r) => r.class === 'income' && r.role === ROLE + 'other_income',
  };
  const otherExpense: Section = {
    label: 'Other expenses',
    total: 'Total other expenses',
    sign: 1n,
    take: (r) => r.class === 'expense' && r.role === ROLE + 'other_expense',
  };
  const gross = (s: Map<string, bigint>) =>
    s.get('Revenue')! - s.get('Cost of sales')!;
  return [
    { kind: 'section', section: revenue },
    { kind: 'section', section: costOfSales },
    { kind: 'computed', label: 'Gross profit', value: gross },
    { kind: 'section', section: expenses },
    { kind: 'section', section: otherIncome },
    { kind: 'section', section: otherExpense },
    {
      kind: 'computed',
      label: 'Net income',
      value: (s) =>
        gross(s) -
        s.get('Expenses')! +
        s.get('Other income')! -
        s.get('Other expenses')!,
    },
  ];
})();

const BALANCE_SHEET: Line[] = [
  {
    kind: 'section',
    section: {
      label: 'Assets',
      total: 'Total assets',
      sign: 1n,
      take: (r) => r.class === 'asset',
    },
  },
  {
    kind: 'section',
    section: {
      label: 'Liabilities',
      total: 'Total liabilities',
      sign: -1n,
      take: (r) => r.class === 'liability',
    },
  },
  {
    kind: 'section',
    section: {
      label: 'Equity',
      total: 'Total equity',
      sign: -1n,
      take: (r) => r.class === 'equity',
    },
  },
  {
    kind: 'computed',
    label: 'Total liabilities and equity',
    value: (s) => s.get('Liabilities')! + s.get('Equity')!,
  },
];
const EARNINGS = [
  ['priorEarnings', 'Prior years’ earnings'],
  ['currentEarnings', 'Current-year earnings'],
] as const;

export interface StatementFigures {
  currency: string;
  minorUnit: number;
  totals: Map<string, bigint>;
  compare: Map<string, bigint> | null;
}

/**
 * Lay out one statement. Returns null when a row cannot be placed (an unknown
 * class or a flow row on the balance sheet): a figure is withheld, never dropped.
 */
export function statementTables(
  shape: StatementShape,
  current: readonly StatementRow[],
  compare: readonly StatementRow[] | null,
  drill?: (
    row: StatementRow,
  ) => RecordInquiry['tables'][number]['rows'][number]['drill'],
): { tables: RecordInquiry['tables']; figures: StatementFigures[] } | null {
  const lines = shape === 'profitLoss' ? PROFIT_LOSS : BALANCE_SHEET;
  const sections = lines.flatMap((l) =>
    l.kind === 'section' ? [l.section] : [],
  );
  const all = [...current, ...(compare ?? [])];
  if (all.some((r) => sections.filter((s) => s.take(r)).length !== 1))
    return null;
  const units = new Map<string, number>();
  for (const r of all) {
    if ((units.get(r.currency_code) ?? r.minor_unit) !== r.minor_unit)
      return null;
    units.set(r.currency_code, r.minor_unit);
  }
  const rank = (r: StatementRow) =>
    r.account_id ? 0 : r.role === 'priorEarnings' ? 1 : 2;
  const key = (r: StatementRow) => JSON.stringify([r.account_id, r.role]);
  const title = shape === 'profitLoss' ? 'Profit and loss' : 'Balance sheet';
  const tables: RecordInquiry['tables'] = [];
  const figures: StatementFigures[] = [];
  for (const currency of [...units.keys()].sort()) {
    const minor = units.get(currency)!;
    const money = (v: bigint) => formatJournalAmount(v.toString(), minor);
    const mine = (rows: readonly StatementRow[]) =>
      rows.filter((r) => r.currency_code === currency);
    const now = mine(current);
    const before = compare ? mine(compare) : null;
    const totals = new Map<string, bigint>();
    const priorTotals = new Map<string, bigint>();
    const rows: RecordInquiry['tables'][number]['rows'] = [];
    const cmpCell = (v: bigint | undefined) => (before ? [money(v ?? 0n)] : []);
    for (const line of lines) {
      if (line.kind === 'computed') {
        const v = line.value(totals);
        rows.push({
          cells: [
            '',
            '',
            line.label,
            money(v),
            ...cmpCell(line.value(priorTotals)),
          ],
          kind: 'computed',
        });
        continue;
      }
      const s = line.section;
      const byKey = new Map<
        string,
        { row: StatementRow; now: bigint; before: bigint }
      >();
      for (const [list, slot] of [
        [now, 'now'],
        [before ?? [], 'before'],
      ] as const)
        for (const r of list.filter(s.take)) {
          const k = key(r);
          const entry = byKey.get(k) ?? { row: r, now: 0n, before: 0n };
          entry[slot] += BigInt(r.net) * s.sign;
          byKey.set(k, entry);
        }
      if (shape === 'balanceSheet' && s.label === 'Equity')
        for (const [role, label] of EARNINGS) {
          const k = JSON.stringify([null, role]);
          if (!byKey.has(k))
            byKey.set(k, {
              row: {
                currency_code: currency,
                minor_unit: minor,
                account_id: null,
                code: '',
                label,
                class: 'equity',
                role,
                net: '0',
              },
              now: 0n,
              before: 0n,
            });
        }
      const entries = [...byKey.values()]
        .filter(
          (e) => e.row.account_id === null || e.now !== 0n || e.before !== 0n,
        )
        .sort(
          (a, b) =>
            rank(a.row) - rank(b.row) ||
            (a.row.code < b.row.code ? -1 : a.row.code > b.row.code ? 1 : 0) ||
            (a.row.role < b.row.role ? -1 : a.row.role > b.row.role ? 1 : 0),
        );
      let sum = 0n,
        priorSum = 0n;
      for (const e of entries) {
        sum += e.now;
        priorSum += e.before;
        const link = e.row.account_id ? drill?.(e.row) : undefined;
        rows.push({
          cells: [
            s.label,
            e.row.code,
            e.row.label,
            money(e.now),
            ...cmpCell(e.before),
          ],
          ...(link ? { drill: link } : {}),
        });
      }
      totals.set(s.label, sum);
      priorTotals.set(s.label, priorSum);
      rows.push({
        cells: [s.label, '', s.total, money(sum), ...cmpCell(priorSum)],
        kind: 'subtotal',
      });
    }
    tables.push({
      label: title + ' · ' + currency,
      columns: [
        'Section',
        'Account code',
        'Account name',
        'Amount',
        ...(before ? ['Comparative'] : []),
      ],
      rows,
    });
    figures.push({
      currency,
      minorUnit: minor,
      totals,
      compare: before ? priorTotals : null,
    });
  }
  if (shape === 'balanceSheet')
    tables.push({
      label: 'Balance check',
      columns: [
        'Currency',
        'Total assets',
        'Total liabilities and equity',
        'Difference',
        'Check',
      ],
      rows: figures.map((f) => {
        const assets = f.totals.get('Assets')!;
        const claims = f.totals.get('Liabilities')! + f.totals.get('Equity')!;
        const money = (v: bigint) =>
          formatJournalAmount(v.toString(), f.minorUnit);
        return {
          cells: [
            f.currency,
            money(assets),
            money(claims),
            money(assets - claims),
            assets === claims ? 'Balanced' : 'Out of balance',
          ],
          kind: 'computed' as const,
        };
      }),
    });
  return { tables, figures };
}

type Read = Parameters<SemanticQueryReadModelExecutor>[0];
type Answer = Awaited<ReturnType<SemanticQueryReadModelExecutor>>;

export function statementReadModel(pool: Pool): (req: Read) => Promise<Answer> {
  return async (req) => {
    const { view, definition, arguments: args, result } = req;
    const model = definition.readModel;
    const scope = definition.legalEntityScope;
    const hidden = {
      ...result,
      outcome: 'not-found' as const,
      records: [],
      unsupportedReason: null,
    };
    const shape: StatementShape | null = model?.resultFields.profitLoss
      ? 'profitLoss'
      : model?.resultFields.balanceSheet
        ? 'balanceSheet'
        : null;
    if (
      !model ||
      !shape ||
      Object.keys(model.resultFields).length !== 1 ||
      !scope ||
      scope.cardinality !== 'exactlyOne' ||
      !args ||
      typeof args !== 'object' ||
      Array.isArray(args) ||
      !('recordId' in args)
    )
      return hidden;
    const field = model.resultFields[shape]!;
    const owner = model.queries.inquiryOwner?.targetId;
    const company = args.recordId;
    if (
      !owner ||
      typeof company !== 'string' ||
      args[scope.operand.parameterId] !== company ||
      result.outcome !== 'exact' ||
      result.records.length !== 1 ||
      result.records[0]?.recordId !== company ||
      result.records[0].archived
    )
      return hidden;
    const parsedAsk = inquiryArgs.safeParse(args.inquiry ?? {});
    if (!parsedAsk.success) return hidden;
    const ask = parsedAsk.data;
    if (
      shape === 'profitLoss'
        ? !!ask.compareAsOf !== !!ask.compareFrom ||
          (ask.from && ask.asOf && ask.from > ask.asOf) ||
          (ask.compareFrom &&
            ask.compareAsOf &&
            ask.compareFrom > ask.compareAsOf)
        : !!(ask.from || ask.compareFrom)
    )
      return hidden;
    const ctx = trustedContextForRequestRuntimeView(view);
    const access = [
      company,
      view.release.releaseId,
      view.pointer.fence,
      view.entryPolicyVersion,
    ];
    const end = performance.now() + REPORT_READER_POLICY.deadlineMs;
    const ingress = requestDeadline.getStore();
    const remaining = () => {
      const ms = Math.ceil(
        Math.min(end - performance.now(), ingress?.() ?? Infinity),
      );
      if (ms <= 0) throw new Error('Report deadline exceeded');
      return Math.min(REPORT_READER_POLICY.statementMs, ms);
    };
    const output: RecordInquiry = {
      title: shape === 'profitLoss' ? 'Profit and loss' : 'Balance sheet',
      inputs: [],
      tables: [],
      notes: [],
      next: null,
    };
    let facts: ImmutableJsonValue | undefined;
    const emit = () => ({
      ...result,
      records: [
        {
          ...result.records[0]!,
          values: {
            [field]: { ...output, ...(facts === undefined ? {} : { facts }) },
          },
        },
      ],
    });
    const form = (name: string, label: string, value: string) =>
      output.inputs.push({ name, label, type: 'date', value });
    if (shape === 'profitLoss') {
      form('from', 'From', ask.from ?? '');
      form('asOf', 'Through', ask.asOf ?? '');
      form('compareFrom', 'Compare from', ask.compareFrom ?? '');
      form('compareAsOf', 'Compare through', ask.compareAsOf ?? '');
    } else {
      form('asOf', 'As of', ask.asOf ?? '');
      form('compareAsOf', 'Compare as of', ask.compareAsOf ?? '');
    }
    output.inputs.push({
      name: 'currency',
      label: 'Currency',
      type: 'text',
      value: ask.currency ?? '',
    });
    const narrow = () => {
      facts = undefined;
      output.notes = ['Narrow the filter'];
      output.tables = [];
      return emit();
    };
    const heldSnapshot = () =>
      withTrustedRequestRead(pool, ctx, async (_client, held) => held);
    const build = async (): Promise<Answer> => {
      const anchor = registeredQueryFromPinnedView(view, owner);
      if (
        !anchor ||
        anchor.queryType !== 'get' ||
        anchor.readModel ||
        anchor.legalEntityScope ||
        anchor.sourceEntityId !== definition.sourceEntityId
      )
        return hidden;
      try {
        const base = await req.gateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: anchor.queryId,
          arguments: { recordId: company, legalEntityId: company },
        });
        if (
          base.outcome !== 'exact' ||
          base.records.length !== 1 ||
          base.records[0]?.recordId !== company ||
          base.records[0].archived
        )
          return hidden;
      } catch (error) {
        if (error instanceof SemanticQueryPolicyDeniedError) return hidden;
        throw error;
      }
      if (args.describe === true) return emit();
      const windows: [string | null, string | null][] = [
        [shape === 'profitLoss' ? (ask.from ?? null) : null, ask.asOf ?? null],
      ];
      if (ask.compareAsOf)
        windows.push([
          shape === 'profitLoss' ? ask.compareFrom! : null,
          ask.compareAsOf,
        ]);
      const answers = await withTrustedRequestRead(
        pool,
        ctx,
        async (client) => {
          const out: unknown[] = [];
          for (const [from, asOf] of windows) {
            await setTransactionDeadline(client, remaining);
            out.push(
              (
                await client.query<{ answer: unknown }>(
                  'SELECT platform.ledger_statement_page($1,$2,$3,$4,$5,$6,$7,$8) AS answer',
                  [...access, shape, from, asOf, ask.currency ?? null],
                )
              ).rows[0]?.answer,
            );
          }
          return out;
        },
      );
      if (answers.some((a) => !a)) return hidden;
      if (answers.some((a) => narrowAnswer.safeParse(a).success))
        return narrow();
      const pages = answers.map((a) => page.safeParse(a));
      if (!pages.every((p) => p.success)) return hidden;
      const [main, comparative] = pages.map((p) => p.data!);
      const meta = main!.meta;
      // Both windows must come from the same journal position.
      if (comparative && comparative.meta.entryCounter !== meta.entryCounter)
        return hidden;
      output.inputs.find((i) => i.name === 'asOf')!.value = meta.asOf;
      if (shape === 'profitLoss')
        output.inputs.find((i) => i.name === 'from')!.value = meta.from!;
      const target = recordInquiries(view, owner).find(
        (q) =>
          q.readModel?.binding === model.binding &&
          q.readModel.resultFields.generalLedger,
      );
      const laid = statementTables(
        shape,
        main!.rows,
        comparative?.rows ?? null,
        target
          ? (r) => ({
              column: 2,
              queryId: target.queryId,
              parameters: {
                account: r.account_id!,
                currency: r.currency_code,
                asOf: meta.asOf,
                from:
                  shape === 'profitLoss'
                    ? meta.from!
                    : meta.booksStart <= meta.asOf
                      ? meta.booksStart
                      : '0001-01-01',
                basis: 'ordinary',
              },
            })
          : undefined,
      );
      if (!laid) return hidden;
      output.tables = laid.tables;
      const window =
        shape === 'profitLoss'
          ? meta.from + ' to ' + meta.asOf
          : 'as of ' + meta.asOf;
      output.notes.push(
        'Company ' + company,
        (shape === 'profitLoss' ? 'Period ' : 'Position ') +
          window +
          (comparative
            ? ' · compared with ' +
              (shape === 'profitLoss'
                ? comparative.meta.from + ' to ' + comparative.meta.asOf
                : 'as of ' + comparative.meta.asOf)
            : ''),
        'Fiscal year starts ' + meta.fiscal,
        'Books start ' + meta.booksStart,
        'Accounting closed through ' + (meta.closedThrough ?? 'open'),
        'Posted through ' + meta.postedThrough,
        'Issued documents in this period with no journal entry (type declares no posting): ' +
          meta.unposted +
          (comparative
            ? ' · comparative period: ' + comparative.meta.unposted
            : ''),
        'Not counted: documents whose type records no posting outcome',
        'Read ' +
          meta.readInstant +
          ' · ' +
          meta.zone +
          ' · day starts ' +
          meta.boundary,
      );
      if (!laid.figures.length) output.notes.push('No posted activity');
      facts = {
        coverage: { ...meta, comparative: comparative?.meta ?? null },
        rows: main!.rows,
        comparativeRows: comparative?.rows ?? null,
        totals: laid.figures.map((f) => ({
          currency_code: f.currency,
          minor_unit: f.minorUnit,
          ...Object.fromEntries(
            [...f.totals].map(([k, v]) => [k, v.toString()]),
          ),
        })),
      };
      if (
        Buffer.byteLength(JSON.stringify({ output, facts })) >
        REPORT_READER_POLICY.bytes
      )
        return narrow();
      return emit();
    };
    try {
      return await requestDeadline.run(remaining, async () => {
        const answer = await withReadSnapshot(
          pool,
          async () => {
            const first = await heldSnapshot();
            const response = await build();
            return first && (await heldSnapshot()) === first
              ? response
              : hidden;
          },
          {
            retry: false,
            joinExisting: true,
            deadline: {
              signal: AbortSignal.timeout(
                Math.max(1, Math.ceil(end - performance.now())),
              ),
              remainingMilliseconds: remaining,
            },
          },
        );
        if (answer.outcome !== 'exact') return hidden;
        const live = await withTrustedRequestTransaction(
          pool,
          ctx,
          async (client) =>
            (
              await client.query<{ ok: boolean }>(
                'SELECT platform.ledger_report_access($1,$2,$3,$4) AS ok',
                access,
              )
            ).rows[0]?.ok,
          remaining,
        );
        return live ? answer : hidden;
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (('code' in error && error.code === '57014') ||
          error.message === 'Report deadline exceeded' ||
          error.name === 'TimeoutError')
      ) {
        return {
          ...hidden,
          outcome: 'unsupported',
          unsupportedReason: 'query-budget-exceeded',
        };
      }
      throw error;
    }
  };
}
