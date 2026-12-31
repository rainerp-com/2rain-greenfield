import { currencyOf } from '../../../../packages/canonical-model/src/engine-source-shape.js';
import {
  COST_SOURCES,
  type CostSource,
} from '../../../../packages/canonical-model/src/cost-object-source.js';
import {
  costPlanWords,
  type ClockedHours,
} from '../../../../packages/canonical-model/src/cost-plan.js';
import type { RecordOrdered } from '../../../../packages/canonical-model/src/ordered-cost.js';
import type { RecordInvoiced } from '../../../../packages/canonical-model/src/record-invoiced.js';
import type { LinkedFigures } from '../../../../packages/canonical-model/src/record-linked-figures.js';
import type {
  PartCell,
  RecordPartAnswer,
} from '../../../../packages/canonical-model/src/record-parts.js';
import { finishStandingWords } from '../../../../packages/canonical-model/src/stock-finish.js';
import type { SemanticRecordDto } from '../../../../packages/runtime/src/semantic-query-gateway.js';
import {
  hasOneMargin,
  invoicedWords,
  linkedFiguresWords,
  marginColumns,
  marginWords,
  partsForWords,
  takenForWords,
} from '../record-invoiced.js';
import { orderedWords } from '../record-ordered.js';

import type { ledgerCostObjectCatalog } from '../../../../packages/canonical-model/src/ledger-cost-object.js';
import {
  registerEngineSourceReader,
  type EngineRecordAt,
} from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import { composed } from './composed.js';
import { notTold, withheldOf } from './rows.js';

/**
 * RECORD-PARTS-1: the margin of a record as entries of the shared catalogue.
 * Every figure and sentence is the ledger's and the engines' own; a part that
 * is not this person's to see is said to be not shown, never 0.00.
 */
type AvailableProfitAndLoss = Extract<
  NonNullable<SemanticRecordDto['costObjectProfitAndLoss']>,
  { status: 'available' }
>;
export interface CostAnswersFrom {
  readonly record: SemanticRecordDto;
  readonly invoiced?: RecordInvoiced | undefined;
  readonly ordered?: RecordOrdered | undefined;
  readonly linkedFigures?: LinkedFigures | undefined;
  readonly clocked?: ClockedHours | undefined;
  /** How the app names a record type and a link. */
  readonly typeLabel: (entityId: string) => string | undefined;
  readonly linkLabel: (relationId: string) => string | undefined;
  readonly ownLabel: string;
}

type Cell = string | PartCell | null;
/** One answer: its cells by the local names of the source's columns. */
function answer(
  of: CostSource,
  rows: readonly Readonly<Record<string, Cell>>[],
  say: readonly string[],
  more: {
    readonly caption?: string;
    /** What a column is called this time, where the engine names it itself. */
    readonly named?: Readonly<Record<string, string>>;
  } = {},
): RecordPartAnswer {
  const { sourceId, columns } = COST_SOURCES[of];
  const local = (columnId: string) => columnId.split(':column.')[1]!;
  return {
    source: sourceId,
    columns: columns.map((column) => ({
      columnId: column.columnId,
      label: more.named?.[local(column.columnId)] ?? column.label,
      ...currencyOf(column),
    })),
    rows: rows.map((row, at) => ({
      rowId: String(at),
      cells: Object.fromEntries(
        columns.flatMap(({ columnId }) => {
          const cell = row[local(columnId)];
          return cell === null || cell === undefined
            ? []
            : [[columnId, typeof cell === 'string' ? { text: cell } : cell]];
        }),
      ),
    })),
    say,
    ...(more.caption && rows.length && { caption: more.caption }),
  };
}
/** Rows the engine words in a fixed order, by the columns they stand in. */
const inOrder = (
  names: readonly string[],
  rows: readonly (readonly string[])[],
): Record<string, string>[] =>
  rows.map((row) =>
    Object.fromEntries(
      names.flatMap((name, k) => {
        const cell = row[k];
        return cell === undefined ? [] : [[name, cell]];
      }),
    ),
  );

/** `northstar.ledger:role.cost_of_sales` reads as "Cost of sales". */
function accountGroupLabel(roleId: string): string {
  const words = (roleId.split('.').at(-1) ?? roleId).replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// JOB-PROFITABILITY-2: an owner must never read a journals-only margin as the
// job's whole margin. Stock issued and time recorded never carry the link yet.
export function profitabilityCoverage(
  sources: AvailableProfitAndLoss['sources'],
  partsNotIncluded?: number,
  putBacksWaiting = 0,
  /** What the words are about: these figures' own margin, or the figures. */
  subject: 'Margin' | 'What is posted here' = 'Margin',
): string {
  // COST-OBJECT-SOURCES-1: say what the margin counts, and what it does not.
  const counted = [
    'journals',
    ...(sources?.includes('document')
      ? ['the invoice or bill lines that name this record']
      : []),
    ...(sources?.includes('stock')
      ? ['the cost of parts taken from stock for it']
      : []),
  ];
  const missing = [
    ...(sources?.includes('document') ? [] : ['invoices', 'bills']),
    // COST-OBJECT-SOURCES-2 (review L2): a server that counts parts not
    // included says so exactly; a zero-value take, or a link with nothing
    // taken yet, leaves nothing out. An older server keeps the old wording.
    ...((
      partsNotIncluded === undefined
        ? !sources?.includes('stock')
        : partsNotIncluded > 0
    )
      ? ['parts taken from stock']
      : []),
    'time recorded',
  ];
  const list = (items: string[]) =>
    items.length > 1
      ? items.slice(0, -1).join(', ') + ' and ' + items.at(-1)
      : items[0]!;
  const parts =
    partsNotIncluded !== undefined && partsNotIncluded > 0
      ? ' ' +
        String(partsNotIncluded) +
        (partsNotIncluded === 1 ? ' part line' : ' part lines') +
        ' taken from stock for this record ' +
        (partsNotIncluded === 1 ? 'has' : 'have') +
        ' no cost here: stock accounting is off, the take does not record its cost on this record, or its journal is held.'
      : '';
  // COST-OBJECT-SOURCES-2 (review L1): a held put back has its own words.
  const waiting =
    putBacksWaiting > 0
      ? ' ' +
        (putBacksWaiting === 1
          ? 'A put back is'
          : String(putBacksWaiting) + ' put backs are') +
        " waiting to post; the parts' cost still counts here until " +
        (putBacksWaiting === 1 ? 'it posts.' : 'they post.')
      : '';
  return (
    (counted.length === 1
      ? subject + ' counts manual journals only. '
      : subject + ' counts ' + list(counted) + '. ') +
    'Not in it: ' +
    list(missing) +
    ' for this record (time is not posted to the ledger).' +
    parts +
    waiting
  );
}

/** JOB-MARK-1: a month of an invoice or bill line counts that line. */
function countedSources(
  report: AvailableProfitAndLoss,
): AvailableProfitAndLoss['sources'] {
  const { sources, postings } = report;
  return sources &&
    !sources.includes('document') &&
    postings?.some((line) => line.kind === 'recognition')
    ? [...sources, 'document']
    : sources;
}

/** COST-OBJECT-1: what the ledger holds of the record. */
function postedAnswers(
  report: NonNullable<SemanticRecordDto['costObjectProfitAndLoss']>,
  /** The page has one margin of its own (`marginWords`): none is said here. */
  one: boolean,
): RecordPartAnswer[] {
  // The figures do not tie or are not all of them: no part of them is told,
  // and a part that shows another of them than the months says so too.
  if (report.status === 'withheld')
    return [
      answer('months', [], ['Breakdown unavailable.']),
      ...(['posted', 'accounts', 'postings'] as const).map((of) =>
        notTold(COST_SOURCES[of].sourceId, 'withheld'),
      ),
    ];
  const { totals, accounts, postings } = report;
  const coverage = profitabilityCoverage(
    countedSources(report),
    report.partsNotIncluded,
    report.putBacksWaiting,
    one ? 'What is posted here' : 'Margin',
  );
  const months = answer(
    'months',
    report.months.map((m) => ({
      month: m.month.slice(0, 7),
      currency: m.currency,
      income: m.income,
      expense: m.expense,
    })),
    [
      `Cost-object reporting since ${report.cutover.slice(0, 10)}.`,
      ...(report.months.length ? [] : ['No attributed journal lines.']),
    ],
  );
  // Nothing posted, but parts were taken without a cost here: said, so that
  // an empty part never reads as "it cost nothing".
  if (!totals?.length && (report.partsNotIncluded ?? 0) > 0)
    return [months, answer('posted', [], [coverage])];
  if (!totals?.length || !accounts || !postings) return [months];
  const split = totals.every(
    (t) => t.parts !== undefined && t.otherCost !== undefined,
  );
  const sourced = postings.every((p) => p.source !== undefined);
  return [
    months,
    answer(
      'posted',
      totals.map((t) => ({
        currency: t.currency,
        revenue: t.revenue,
        parts: split ? t.parts! : null,
        other_cost: split ? t.otherCost! : null,
        cost: t.cost,
        margin: one ? null : t.margin,
      })),
      [coverage],
      { caption: one ? 'Posted to this record' : 'Margin' },
    ),
    answer(
      'accounts',
      accounts.map((a) => ({
        type: a.class === 'income' ? 'Revenue' : 'Cost',
        group: accountGroupLabel(a.group),
        account: `${a.accountCode} ${a.accountLabel}`,
        currency: a.currency,
        amount: a.amount,
      })),
      [],
      { caption: 'Revenue and cost by account' },
    ),
    answer(
      'postings',
      postings.map((p) => ({
        entry: `${p.entryNumber} line ${String(p.line)}`,
        origin: !sourced
          ? null
          : p.source === 'stock'
            ? 'Stock taken'
            : p.source === 'document'
              ? 'Invoice or bill'
              : 'Journal',
        day: p.day,
        account: p.accountCode,
        currency: p.currency,
        debit: p.side === 'debit' ? p.amount : '',
        credit: p.side === 'credit' ? p.amount : '',
      })),
      report.postingsTruncated
        ? [
            `Showing the first ${String(postings.length)} postings. The totals include every posting.`,
          ]
        : [],
      { caption: 'Postings' },
    ),
  ];
}

const bookedHours = (seconds: number) => (seconds / 3600).toFixed(2);
/** LABOUR-COST-2: figures only where the server sent them, which it does only
 * for who may read the rate of every entry on the record. */
function labourAnswer(
  labour: NonNullable<SemanticRecordDto['labourCost']>,
): RecordPartAnswer {
  if (labour.status !== 'shown')
    return answer('labour', [], ['Labour cost is not shown to you.']);
  return answer(
    'labour',
    [...labour.totals]
      .sort((a, b) => (a.currency < b.currency ? -1 : 1))
      .map((one) => ({ currency: one.currency, amount: one.amount })),
    [
      ...(!labour.totals.length && labour.entries === 0
        ? ['Labour (not posted): no ended time entries.']
        : []),
      ...(labour.booked?.waiting
        ? [
            `${bookedHours(labour.booked.waiting)} hours wait on an account in the books with the rest of its cost: they are not counted here again.`,
          ]
        : []),
      ...(labour.booked?.goods
        ? [
            `${bookedHours(labour.booked.goods)} hours are in finished goods: they are not counted here again.`,
          ]
        : []),
      ...(labour.own
        ? [
            `${labour.own === 1 ? '1 time entry counts' : `${String(labour.own)} time entries count`} at a person’s own rate. What is made here takes only rates of work, so its cost can differ.`,
          ]
        : []),
      ...(labour.missing === 0
        ? []
        : [
            labour.missing === 1
              ? '1 time entry on this record has no pay rate on its work day: labour leaves it out, and the margin is not shown.'
              : `${String(labour.missing)} time entries on this record have no pay rate on their work day: labour leaves them out, and the margin is not shown.`,
          ]),
      ...(labour.running
        ? [
            labour.running === 1
              ? '1 clock is still running on this record: its time is not in labour or in the margin yet.'
              : `${String(labour.running)} clocks are still running on this record: their time is not in labour or in the margin yet.`,
          ]
        : []),
    ],
    { caption: 'Labour' },
  );
}

/** Every source of the record's costs that has something to say. */
export function costAnswers(from: CostAnswersFrom): RecordPartAnswer[] {
  const { record, invoiced, ordered, linkedFigures, typeLabel } = from;
  const report = record.costObjectProfitAndLoss;
  if (!report) return [];
  // SECTIONS-ONE-BILL-1: one margin on the page, never one for each source.
  const parts = {
    posted: report,
    labour: record.labourCost,
    invoiced,
    partsFor: record.partsFor,
  };
  const one = hasOneMargin(parts);
  const found = postedAnswers(report, one);
  if (record.finishedGoods)
    found.push(
      answer(
        'finished',
        finishStandingWords(record.finishedGoods).map((said) => ({ said })),
        [],
      ),
    );
  if (record.costPlan) {
    const { rows, notes } = costPlanWords(record.costPlan, from.clocked);
    found.push(
      answer(
        'plan',
        inOrder(
          [
            'what',
            'planned_quantity',
            'planned_cost',
            'used',
            'cost_so_far',
            'difference',
          ],
          rows,
        ),
        notes,
      ),
    );
  }
  const { partsFor } = record;
  const own = partsFor?.status === 'available' && partsFor.own;
  const byName = own ? takenForWords(partsFor) : partsForWords(partsFor);
  if (own) {
    const words = partsForWords(partsFor)!;
    found.push(
      answer(
        'ownParts',
        inOrder(['month', 'currency', 'cost'], words.rows),
        words.notes,
        { caption: 'Parts by what their lines name' },
      ),
    );
  }
  if (byName)
    found.push(
      answer(
        'takenParts',
        inOrder(['name', 'currency', 'cost'], byName.rows),
        byName.notes,
        {
          caption: own
            ? 'Parts taken on this record or below it, by what their lines name'
            : 'Parts by what their lines name',
          ...(byName.heads[0] && { named: { name: byName.heads[0] } }),
        },
      ),
    );
  if (ordered) {
    const words = orderedWords(ordered, report);
    found.push(
      answer(
        'ordered',
        inOrder(['currency', 'posted_cost', 'ordered', 'together'], words.rows),
        words.notes,
        { caption: 'Ordered and not billed yet' },
      ),
    );
    if (words.open.length)
      found.push(
        answer(
          'orderedLines',
          words.open.map(({ line, words: text }) => ({
            said: {
              text,
              record: { entityId: line.orderEntityId, recordId: line.orderId },
            },
          })),
          [],
        ),
      );
  }
  if (invoiced) {
    const words = invoicedWords(invoiced, report);
    found.push(
      answer(
        'invoiced',
        inOrder(['currency', 'invoiced', 'draft', 'posted_cost'], words.rows),
        words.notes,
        { caption: 'Invoiced from this record' },
      ),
    );
    const invoices = invoiced.status === 'ready' ? invoiced.invoices : [];
    if (invoices.length)
      found.push(
        answer(
          'invoices',
          invoices.map((invoice) => {
            const type = typeLabel(invoice.entityId);
            return {
              invoice: {
                text:
                  invoice.number ??
                  (type ? `Draft ${type.toLowerCase()}` : 'Draft'),
                record: {
                  entityId: invoice.entityId,
                  recordId: invoice.recordId,
                },
              },
              currency: invoice.currency,
              amount: invoice.amount,
              said: `· ${invoice.currency} ${invoice.amount}${invoice.issued ? '' : ' · not issued yet'}`,
            };
          }),
          [],
        ),
      );
  }
  if (record.labourCost) found.push(labourAnswer(record.labourCost));
  if (one) {
    const { rows, notes } = marginWords(parts);
    const names: Readonly<Record<string, string>> = Object.fromEntries(
      COST_SOURCES.margin.columns.map(({ columnId, label }) => [
        label,
        columnId.split(':column.')[1]!,
      ]),
    );
    found.push(
      answer(
        'margin',
        inOrder(
          marginColumns(parts).map((label) => names[label]!),
          rows,
        ),
        notes,
        { caption: 'Margin' },
      ),
    );
  }
  if (linkedFigures?.types.length) {
    const { rows, notes } = linkedFiguresWords(
      { invoiced, posted: report },
      linkedFigures,
      (entityId) => typeLabel(entityId) ?? 'Linked records',
      (relationId) => from.linkLabel(relationId) ?? 'link',
      from.ownLabel,
    );
    found.push(
      answer(
        'linked',
        inOrder(['from', 'currency', 'invoiced', 'posted_cost', 'left'], rows),
        notes,
        { caption: 'This record and the records linked to it' },
      ),
    );
  }
  return found;
}

/** Whether this page's read answers for the costs of such a record: where it
 * does and none came, the person may not read the ledger. Of an archived
 * record it answers nobody. */
const costsAreRead = ({ view, record, beside }: EngineRecordAt): boolean =>
  !record.archived &&
  (
    view.projections.query.payload as {
      readonly ledgerCostObjects?: ReturnType<typeof ledgerCostObjectCatalog>;
    }
  ).ledgerCostObjects?.types.some(
    ({ entityId, read }) =>
      entityId === record.entityId && read?.queryId === beside.queryId,
  ) === true;

registerEngineSourceReader({
  provider: 'northstar.costing',
  recordSources: Object.values(COST_SOURCES).map(({ sourceId }) => sourceId),
  record: async (at, wants) => {
    const { view, record, company, names } = at;
    if (!record.costObjectProfitAndLoss)
      return company !== null && costsAreRead(at)
        ? withheldOf(
            Object.values(COST_SOURCES).map(({ sourceId }) => sourceId),
            wants,
          )
        : [];
    const wanted = (...of: CostSource[]) =>
      company !== null && wants(...of.map((one) => COST_SOURCES[one].sourceId));
    const engines = composed(at);
    // Whether anything bills it decides which margin the page has, so every
    // figure that depends on it asks.
    const invoiced = wanted(
      'invoiced',
      'invoices',
      'posted',
      'margin',
      'linked',
    )
      ? await engines
          .recordInvoiced?.(view, company!, record)
          .catch(() => ({ status: 'withheld' }) as const)
      : undefined;
    const ordered = wanted('ordered', 'orderedLines')
      ? await engines
          .recordOrdered?.(view, company!, record)
          .catch(() => ({ status: 'withheld' }) as const)
      : undefined;
    const linkedFigures = wanted('linked')
      ? await engines.linkedFigures?.(view, company!, record)
      : undefined;
    return costAnswers({
      record,
      invoiced: invoiced ?? undefined,
      ordered: ordered ?? undefined,
      linkedFigures,
      clocked: at.beside.clocked as ClockedHours | undefined,
      typeLabel: names.type,
      linkLabel: names.link,
      ownLabel: names.own,
    });
  },
});
