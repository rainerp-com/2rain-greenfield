import { createHash, randomUUID } from 'node:crypto';

import {
  RUNNING_CHARGE_PAGE_LIMIT,
  type SurfaceList,
} from '../../../packages/canonical-model/src/index.js';
import {
  centsAmount,
  type ChargesSoFar,
  type ChargeSoFar,
} from '../../../packages/canonical-model/src/billing-running-charge.js';
import type {
  SemanticQueryGateway,
  SemanticRecordDto,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../../packages/runtime/src/semantic-query-gateway.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { escapeHtml } from './html.js';
import {
  declaredListArguments,
  moneyText,
  readDeclaredListState,
} from './list-declaration.js';
import { withheldListNames } from './withheld-names.js';

/**
 * BILL-AT-CAP-1, "Ready to bill": beside the list of any record type a price
 * rule bills, the records on which something is due now, why and since when,
 * and one press that makes the invoices of the rows picked. The amounts are
 * the charge so far's own and each invoice is the record's own Generate; this
 * page only picks. It is no design of its own: it exists wherever a price
 * rule drafts charges, for whoever may see the prices and the invoices.
 */
export const READY_TO_BILL = 'ready';
export const PICK = 'bill_';
const MOST = RUNNING_CHARGE_PAGE_LIMIT;

export interface ReadyGateway {
  read(
    view: RequestRuntimeView,
    input: {
      readonly quoteQueryId: string;
      readonly records: readonly {
        readonly recordId: string;
        readonly revision: number;
      }[];
      readonly company: string | null;
      readonly due?: boolean;
    },
  ): Promise<ChargesSoFar>;
}
export interface ReadyRow {
  readonly recordId: string;
  readonly revision: number;
  readonly name: string;
  readonly customer: string;
  readonly charge: ChargeSoFar;
}
export interface ReadyPage {
  readonly rows: readonly ReadyRow[];
  readonly page: number;
  readonly from: number;
  readonly total: number;
}

/** One page of the record list with what is due on each record; null when the
 * person may not see the prices or the invoices. */
export async function readReadyPage(
  view: RequestRuntimeView,
  input: {
    readonly list: SurfaceList;
    readonly queryId: string;
    readonly scopeArguments: Parameters<
      typeof declaredListArguments
    >[2]['scopeArguments'];
    readonly url: URL;
    readonly now: Date;
    readonly company: string;
    readonly quoteQueryId: string;
  },
  queryGateway: SemanticQueryGateway,
  gateway: ReadyGateway,
): Promise<ReadyPage | null> {
  // The records and their names only: no saved view, no figures, no filter,
  // so that no record is left out unsaid.
  const list: SurfaceList = {
    kind: input.list.kind,
    schemaVersion: input.list.schemaVersion,
    pageSize: Math.min(MOST, input.list.pageSize),
    columns: input.list.columns,
    defaultSort: input.list.defaultSort,
    views: [],
    filters: [],
  };
  const state = readDeclaredListState(list, input.url);
  const withoutLabels = await withheldListNames(view, queryGateway, list, [
    input.company,
  ]);
  const readAt = (page: number) =>
    queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: input.queryId,
      arguments: declaredListArguments(
        list,
        { ...state, page, sort: [], includeArchived: false },
        {
          mode: 'page',
          now: input.now,
          pageOffset: (page - 1) * list.pageSize,
          queryId: input.queryId,
          scopeArguments: input.scopeArguments,
          viewId: null,
          withoutLabels,
        },
      ),
    });
  let { page } = state;
  let result = await readAt(page);
  const total = result.listCoverage?.totalCount ?? result.records.length;
  if (!result.records.length && total && page > 1) {
    page = Math.ceil(total / list.pageSize);
    result = await readAt(page);
  }
  const { records } = result;
  const read = await gateway.read(view, {
    quoteQueryId: input.quoteQueryId,
    records: records.map(({ recordId, revision }) => ({ recordId, revision })),
    company: input.company,
    due: true,
  });
  if (read.status !== 'read') return null;
  const title = list.columns.find((column) => column.role === 'title');
  return {
    page,
    from: (page - 1) * list.pageSize,
    total,
    rows: records.flatMap((record) => {
      const charge = read.cells[record.recordId];
      return charge
        ? [
            {
              recordId: record.recordId,
              revision: record.revision,
              name: nameOf(record, title?.field),
              customer: customerOf(record, charge),
              charge,
            },
          ]
        : [];
    }),
  };
}
const nameOf = (record: SemanticRecordDto, field: string | undefined) => {
  const value = field === undefined ? undefined : record.values[field];
  return typeof value === 'string' && value ? value : 'Record without a name';
};
/** The billed customer by the name the list itself shows for it. */
function customerOf(record: SemanticRecordDto, charge: ChargeSoFar): string {
  const id = charge.status === 'charge' ? charge.due?.customerId : undefined;
  const link = Object.values(record.relationLabels ?? {}).find(
    (label) => label.recordId === id,
  );
  return link?.label ?? 'See the record';
}

type Due = Extract<ChargeSoFar, { status: 'charge' }>;
const isDue = (charge: ChargeSoFar): charge is Due =>
  charge.status === 'charge' && !/^0+\.0+$/u.test(charge.unbilled);

/** What one record's press may do with the amount the person saw: bill it, or
 * the sentence to show instead. Generate asks all of it again, under a lock. */
export function pressRefusal(
  charge: ChargeSoFar | undefined,
  shown: string,
  again: boolean,
): string | null {
  if (!charge)
    return 'It cannot be read in this company now. Open the list again.';
  if (charge.status === 'refused') return charge.reason;
  if (charge.due?.touched) return charge.due.touched;
  if (!isDue(charge))
    return 'Nothing is due on it any more: it was billed already.';
  if (charge.due?.hold && !again) return charge.due.hold;
  if (charge.unbilled !== shown)
    return `The amount is ${charge.currency} ${moneyText(charge.unbilled)} now. Look at it again.`;
  return null;
}

/** The same press of the same page for the same record is one request. */
export function pressKey(page: string, recordId: string): string {
  const hex = createHash('sha256')
    .update(`ready-to-bill ${page} ${recordId}`)
    .digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export interface PressOutcome {
  readonly name: string;
  /** The amount billed, or null when it was refused. */
  readonly billed: string | null;
  readonly reason: string;
}

const at = (instant: string | null) =>
  instant === null ? '' : `${instant.slice(0, 16).replace('T', ' ')} UTC`;
const table = (heads: readonly string[], rows: readonly string[]) =>
  `<table><thead><tr>${heads.map((head) => `<th scope="col">${head}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
/** A cell with its column's name, which a phone shows beside the value. */
const cell = (label: string, html: string) =>
  `<td data-label="${label}">${html}</td>`;

export function renderReadyPage(
  label: string,
  page: ReadyPage,
  links: {
    readonly record: (recordId: string) => string;
    readonly at: (page: number) => string;
    readonly list: string;
  },
  mayBill: boolean,
  outcomes: readonly PressOutcome[] = [],
): string {
  const due = page.rows.filter((row) => isDue(row.charge));
  const amount = (charge: Due) =>
    escapeHtml(`${charge.currency} ${moneyText(charge.unbilled)}`);
  const cells = (row: ReadyRow, charge: Due, last: string) =>
    cell(
      'Record',
      `<a href="${escapeHtml(links.record(row.recordId))}">${escapeHtml(row.name)}</a>`,
    ) +
    cell('Customer', escapeHtml(row.customer)) +
    cell('Amount before tax', amount(charge)) +
    cell('Why', escapeHtml(last)) +
    cell('Due since', escapeHtml(at(charge.due?.since ?? null)));
  const heads = ['Record', 'Customer', 'Amount before tax', 'Why', 'Due since'];
  const ready: string[] = [],
    held: string[] = [],
    left: string[] = [];
  const key = randomUUID();
  let cents = 0n;
  for (const row of due) {
    const charge = row.charge as Due;
    const why = charge.due?.why.join(' ') || 'A billing period is due.';
    if (charge.due?.touched)
      left.push(`<tr>${cells(row, charge, charge.due.touched)}</tr>`);
    else if (charge.due?.hold)
      held.push(
        `<tr>${cells(row, charge, charge.due.hold)}${mayBill ? cell('Bill again', `<form method="post"><input type="hidden" name="billPress" value="again"><input type="hidden" name="billKey" value="${key}"><button type="submit" class="secondary-action" name="${PICK}${row.recordId}" value="${charge.unbilled}">Bill this again</button></form>`) : ''}</tr>`,
      );
    else {
      cents += BigInt(charge.unbilled.replace('.', ''));
      ready.push(
        `<tr>${mayBill ? cell('Pick', `<input type="checkbox" name="${PICK}${row.recordId}" value="${charge.unbilled}" aria-label="Bill ${escapeHtml(row.name)}" checked>`) : ''}${cells(row, charge, why)}</tr>`,
      );
    }
  }
  for (const row of page.rows)
    if (row.charge.status === 'refused')
      left.push(
        `<tr>${cell('Record', `<a href="${escapeHtml(links.record(row.recordId))}">${escapeHtml(row.name)}</a>`)}${cell('Customer', escapeHtml(row.customer))}${cell('Amount before tax', 'No figure')}${cell('Why', escapeHtml(row.charge.reason))}${cell('Due since', '')}</tr>`,
      );
  const to = page.from + page.rows.length;
  const currencies = new Set(due.map((row) => (row.charge as Due).currency));
  const looked = page.rows.length
    ? `This page looked at records ${String(page.from + 1)} to ${String(to)} of ${String(page.total)}. Something is due now on ${String(ready.length + held.length + left.length)} of them.`
    : 'There is no record to look at.';
  const more = [
    ...(page.page > 1
      ? [
          `<a class="secondary-action" href="${escapeHtml(links.at(page.page - 1))}">Look at the records before these</a>`,
        ]
      : []),
    ...(to < page.total
      ? [
          `<a class="secondary-action" href="${escapeHtml(links.at(page.page + 1))}">Look at the next records: ${String(page.total - to)} not looked at yet</a>`,
        ]
      : []),
  ].join(' ');
  const section = (title: string, html: string) =>
    `<section class="panel" aria-label="${title}"><h2>${title}</h2>${html}</section>`;
  return (
    `<header class="surface-heading"><div><h1>Ready to bill: ${escapeHtml(label)}</h1></div></header>` +
    (outcomes.length
      ? `<section class="panel" role="status" aria-label="What was billed"><h2>What was billed</h2><ul>${outcomes
          .map(
            (o) =>
              `<li><strong>${escapeHtml(o.name)}</strong>: ${o.billed === null ? 'not billed. ' : `draft invoice of ${escapeHtml(o.billed)} made. `}${escapeHtml(o.reason)}</li>`,
          )
          .join('')}</ul></section>`
      : '') +
    `<p>${looked}${left.length ? ' A record named under “Not billed from here” is one of them.' : ''}</p><p>${more}</p>` +
    (ready.length
      ? section(
          'Due now',
          mayBill
            ? `<form method="post"><input type="hidden" name="billPress" value="pick"><input type="hidden" name="billKey" value="${key}">${table(['Pick', ...heads], ready)}<p>Each picked record gets a draft of its own with everything due on it. Nothing is issued or sent.${currencies.size === 1 ? ` All rows here: ${escapeHtml(`${[...currencies][0]!} ${moneyText(centsAmount(cents))}`)}.` : ''}</p><button type="submit">Make the draft invoices of the picked records</button></form>`
            : table(heads, ready) +
                '<p>You may see these charges but not generate them.</p>',
        )
      : section('Due now', '<p>Nothing to bill on these records.</p>')) +
    (held.length
      ? section(
          'Held',
          '<p>These are never billed with the others. Bill one again only when that is meant.</p>' +
            table([...heads, ...(mayBill ? ['Bill again'] : [])], held),
        )
      : '') +
    (left.length ? section('Not billed from here', table(heads, left)) : '') +
    `<p><a href="${escapeHtml(links.list)}">Back to ${escapeHtml(label)}</a></p>`
  );
}
