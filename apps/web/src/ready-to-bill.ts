import { createHash } from 'node:crypto';

import {
  RUNNING_CHARGE_PAGE_LIMIT,
  type SurfaceList,
} from '../../../packages/canonical-model/src/index.js';
import type {
  ChargesSoFar,
  ChargeSoFar,
} from '../../../packages/canonical-model/src/billing-running-charge.js';
import type {
  SemanticQueryGateway,
  SemanticRecordDto,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../../packages/runtime/src/semantic-query-gateway.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import {
  declaredListArguments,
  moneyText,
  readDeclaredListState,
} from './list-declaration.js';
import { escapeHtml } from './html.js';
import type { ReadyLines } from '../../../packages/postgres-provider/src/unbilled-lines-read.js';
import type { PressNotes } from './press-notes.js';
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
/** The records a page before this one had no time left for. */
export const REST = 'rest';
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
  /** Only the records an earlier look at this page had no time left for. */
  readonly rest: boolean;
}
/** The rows this page did not get to: the next look begins with them. */
export const leftOver = (page: ReadyPage): readonly string[] =>
  page.rows.flatMap(({ recordId, charge }) =>
    charge.status === 'refused' && charge.kind === 'later' ? [recordId] : [],
  );

/** What is said to a person who may not see the prices or the invoices: at
 * most the names of the records billed too much so far, never a figure. */
export interface UnseenPage {
  readonly overBilled: readonly {
    readonly recordId: string;
    readonly name: string;
  }[];
}

/** One page of the record list with what is due on each record. */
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
): Promise<ReadyPage | UnseenPage> {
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
  const asked = new Set(input.url.searchParams.get(REST)?.split(','));
  const rest = result.records.filter((r) => asked.has(r.recordId));
  const records = rest.length ? rest : result.records;
  const read = await gateway.read(view, {
    quoteQueryId: input.quoteQueryId,
    records: records.map(({ recordId, revision }) => ({ recordId, revision })),
    company: input.company,
    due: true,
  });
  const title = list.columns.find((column) => column.role === 'title');
  if (read.status !== 'read')
    return {
      overBilled: records
        .filter(({ recordId }) => read.overBilled?.includes(recordId))
        .map((record) => ({
          recordId: record.recordId,
          name: nameOf(record, title?.field),
        })),
    };
  return {
    page,
    from: (page - 1) * list.pageSize,
    total,
    rest: rest.length > 0,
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

export type Due = Extract<ChargeSoFar, { status: 'charge' }>;
export const isDue = (charge: ChargeSoFar): charge is Due =>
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
  /** What the press said, as this person may read it (`pressNotes`). */
  readonly notes?: PressNotes;
}

/** SMALL-GAPS-275: one button's part of the page: what is done and what of it
 * is still to bill. It only shows; each record is billed on its own page. */
export interface ReadyPart {
  readonly operationId: string;
  readonly label: string;
  readonly read: ReadyLines;
}
export const NO_PRICES =
  'This list shows prices and invoices, and you may not see both. Ask an owner of the business.';
export function renderReadyLines(
  label: string,
  parts: readonly ReadyPart[],
  title: string | undefined,
  page: number,
  links: {
    readonly record: (recordId: string) => string;
    readonly at: (page: number) => string;
    readonly list: string;
    readonly day: (zone: string, instant: string) => string;
  },
): string {
  const cell = (name: string, html: string) =>
    `<td data-label="${name}">${html}</td>`;
  const heads = [
    'Record',
    'Customer',
    'Still to bill, before tax',
    'Done since',
  ];
  const part = ({ label: button, read }: ReadyPart) => {
    if (read.status === 'withheld')
      return `<section class="panel" aria-label="${escapeHtml(button)}"><h2>${escapeHtml(button)}</h2><p>${NO_PRICES}</p></section>`;
    const rows = read.rows.map(({ record, customer, since, amount }) => {
      return `<tr>${[
        cell(
          heads[0]!,
          `<a href="${escapeHtml(links.record(record.recordId))}">${escapeHtml(nameOf(record, title))}</a>`,
        ),
        cell(heads[1]!, escapeHtml(customer ?? 'See the record')),
        cell(heads[2]!, escapeHtml(amount)),
        cell(heads[3]!, escapeHtml(links.day(read.zone, since))),
      ].join('')}</tr>`;
    });
    const looked = rows.length
      ? 'Done, and not billed or billed only in part: the one that was done first on top. A draft invoice counts as billed while it stands.'
      : read.more || read.unread
        ? 'Nothing this page looked at is known to be left to bill.'
        : 'Nothing that is done is left to bill.';
    const more = [
      ...(page > 1
        ? [
            `<a class="secondary-action" href="${escapeHtml(links.at(page - 1))}">Look at the ones before these</a>`,
          ]
        : []),
      ...(read.more
        ? [
            `<a class="secondary-action" href="${escapeHtml(links.at(page + 1))}">Look at the next ones</a>`,
          ]
        : []),
    ].join(' ');
    return `<section class="panel" aria-label="${escapeHtml(button)}"><h2>${escapeHtml(button)}</h2><p>${looked}${read.unread ? ` ${String(read.unread)} more ${read.unread === 1 ? 'is' : 'are'} done, but what is left to bill cannot be told to you here.` : ''}</p>${rows.length ? `<table><thead><tr>${heads.map((head) => `<th scope="col">${head}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>` : ''}${more ? `<p>${more}</p>` : ''}</section>`;
  };
  return `<header class="surface-heading"><div><h1>Ready to bill: ${escapeHtml(label)}</h1></div></header>${parts.map(part).join('')}<p><a href="${escapeHtml(links.list)}">Back to ${escapeHtml(label)}</a></p>`;
}
