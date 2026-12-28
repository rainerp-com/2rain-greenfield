import { COST_PLAN_HEADS } from './cost-plan.js';
import { sourceOfOneRecord, toldColumns } from './engine-source-shape.js';
import { registerEngineSourceProvider } from './engine-sources.js';
import { rows } from './record-fact.js';

/**
 * COST-OBJECT as others may list it: what a record that collects cost has
 * posted, planned, ordered, invoiced and earned. Each source is one table the
 * engine works out; a company puts together the ones it reads by.
 */
const NAMESPACE = 'northstar.costing';
const source = <
  const C extends readonly (readonly [string, string, 'money'?])[],
>(
  local: string,
  label: string,
  row: string,
  columns: C,
) => ({
  sourceId: `${NAMESPACE}:source.${local}`,
  label,
  row,
  columns: toldColumns(NAMESPACE, columns),
});
const CURRENCY = ['currency', 'Currency'] as const;

export const COST_SOURCES = {
  months: source(
    'posted_by_month',
    'Income and expense by month',
    'One month in one currency.',
    [
      ['month', 'Month'],
      CURRENCY,
      ['income', 'Income', 'money'],
      ['expense', 'Expense', 'money'],
    ],
  ),
  posted: source(
    'posted',
    'Posted to this record',
    'What the books hold of it in one currency.',
    [
      CURRENCY,
      ['revenue', 'Revenue', 'money'],
      ['parts', 'Parts', 'money'],
      ['other_cost', 'Other cost', 'money'],
      ['cost', 'Cost', 'money'],
      ['margin', 'Margin', 'money'],
    ],
  ),
  accounts: source(
    'by_account',
    'Revenue and cost by account',
    'One account in one currency.',
    [
      ['type', 'Type'],
      ['group', 'Account group'],
      ['account', 'Account'],
      CURRENCY,
      ['amount', 'Amount', 'money'],
    ],
  ),
  postings: source('postings', 'Postings', 'One posted line.', [
    ['entry', 'Entry'],
    ['origin', 'From'],
    ['day', 'Date'],
    ['account', 'Account'],
    CURRENCY,
    ['debit', 'Debit', 'money'],
    ['credit', 'Credit', 'money'],
  ]),
  finished: source(
    'finished_goods',
    'Finished goods',
    'One thing said of the goods it makes.',
    [['said', 'In words']],
  ),
  plan: source(
    'planned_and_actual',
    'Planned and actual cost',
    'One item of the plan, or all of them together.',
    [
      ['what', COST_PLAN_HEADS[0]],
      ['planned_quantity', COST_PLAN_HEADS[1]],
      ['planned_cost', COST_PLAN_HEADS[2]],
      ['used', COST_PLAN_HEADS[3]],
      ['cost_so_far', COST_PLAN_HEADS[4]],
      ['difference', COST_PLAN_HEADS[5]],
    ],
  ),
  ownParts: source(
    'parts_by_month',
    'Parts whose lines name this record',
    'One month in one currency.',
    [['month', 'Month'], CURRENCY, ['cost', 'Parts', 'money']],
  ),
  takenParts: source(
    'parts_by_name',
    'Parts by what their lines name',
    'What the lines name, in one currency.',
    [['name', 'For'], CURRENCY, ['cost', 'Cost', 'money']],
  ),
  ordered: source(
    'ordered',
    'Ordered and not billed yet',
    'Posted and ordered in one currency.',
    [
      CURRENCY,
      ['posted_cost', 'Posted cost', 'money'],
      ['ordered', 'Ordered, not billed', 'money'],
      ['together', 'Posted and ordered together', 'money'],
    ],
  ),
  orderedLines: source(
    'ordered_lines',
    'Order lines not billed yet',
    'One order line, with what is left of it.',
    [['said', 'Order line']],
  ),
  invoiced: source(
    'invoiced',
    'Invoiced from this record',
    'What is invoiced in one currency.',
    [
      CURRENCY,
      ['invoiced', 'Invoiced', 'money'],
      ['draft', 'In draft', 'money'],
      ['posted_cost', 'Posted cost', 'money'],
    ],
  ),
  invoices: source(
    'invoices',
    'Invoices of this record',
    'One invoice made from it.',
    [
      ['invoice', 'Invoice'],
      CURRENCY,
      ['amount', 'Amount', 'money'],
      ['said', 'In words'],
    ],
  ),
  labour: source(
    'labour',
    'Labour',
    'The cost of its recorded time in one currency.',
    [CURRENCY, ['amount', 'Labour (not posted)', 'money']],
  ),
  margin: source('result', 'Margin', 'Billed less all cost, in one currency.', [
    CURRENCY,
    ['billed', 'Billed', 'money'],
    ['posted_cost', 'Posted cost', 'money'],
    ['parts', 'Parts of its lines', 'money'],
    ['labour', 'Labour (not posted)', 'money'],
    ['all_cost', 'All cost', 'money'],
    ['margin', 'Margin', 'money'],
  ]),
  linked: source(
    'with_linked_records',
    'With linked records',
    'This record, or the linked records of one type, in one currency.',
    [
      ['from', 'From'],
      CURRENCY,
      ['invoiced', 'Invoiced', 'money'],
      ['posted_cost', 'Posted cost', 'money'],
      ['left', 'Invoiced less posted cost', 'money'],
    ],
  ),
} as const;
export type CostSource = keyof typeof COST_SOURCES;

registerEngineSourceProvider({
  provider: NAMESPACE,
  sources: (revision) => {
    const typeIds = rows(revision, 'costObjects').map((one) =>
      String(one.entityId),
    );
    return Object.values(COST_SOURCES).flatMap((one) =>
      sourceOfOneRecord(revision, { ...one, typeIds }),
    );
  },
});
