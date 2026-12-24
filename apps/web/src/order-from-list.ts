import {
  exactDecimal,
  exactUnits,
  itemFlowFigureIds,
  orderLineAmount,
  proposedQuantity,
  type BuyingFacts,
  type BuyingPress,
  type BuyingRead,
  type OrderToMake,
} from '../../../packages/canonical-model/src/index.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { SemanticRecordDto } from '../../../packages/runtime/src/semantic-query-gateway.js';
import { escapeHtml } from './html.js';
import { moneyText } from './list-declaration.js';

/**
 * BUY-FROM-LIST-1, "Order from this list": beside the Buying worklist of a
 * business that added it. A person ticks items and a supplier for each, reads
 * one draft order for each supplier, changes what they like and confirms. This
 * file is the arithmetic, the forms and their words; the reads and the press
 * are `postgres-provider/src/buying-orders.ts`.
 */
export const ORDER_FROM_LIST = 'order';
/** Rows of one list looked at, and lines one press makes. */
export const MOST_ROWS = 200;
export const MOST_PICKS = 50;

export interface BuyingOrdersGateway {
  into(view: RequestRuntimeView): Promise<{
    readonly entityId: string;
    readonly supplierEntityId: string;
    /** Null when the order names no place to deliver to. */
    readonly placeEntityId: string | null;
    readonly priced: boolean;
    readonly currency: boolean;
    readonly expected: boolean;
    readonly createOperationIds: readonly string[];
  } | null>;
  read(
    view: RequestRuntimeView,
    company: string,
    items: BuyingRead['items'],
  ): Promise<BuyingRead['answer']>;
  /** The orders this very form made already, or null. */
  made(
    view: RequestRuntimeView,
    key: string,
    orders: number,
  ): Promise<readonly string[] | null>;
  make(
    view: RequestRuntimeView,
    company: string,
    key: string,
    items: ReadonlyMap<string, string>,
    orders: readonly OrderToMake[],
  ): Promise<BuyingPress>;
}
export type OrdersInto = NonNullable<
  Awaited<ReturnType<BuyingOrdersGateway['into']>>
>;

/** One item of the Buying worklist or of what is short, with its figures. */
export interface BuyingItem {
  readonly itemId: string;
  readonly sku: string;
  readonly name: string;
  readonly unit: string;
  readonly usable: string;
  readonly onOrder: string;
  readonly promised: string;
  readonly projected: string;
  readonly minimum: string | null;
  readonly upTo: string | null;
}
export interface BuyingRow extends BuyingItem {
  readonly facts: BuyingFacts;
  readonly proposed: string;
  /** The supplier it starts with: the preferred one, else the last one. */
  readonly supplierId: string | null;
}
export interface Named {
  readonly recordId: string;
  readonly name: string;
}

const text = (value: unknown) =>
  typeof value === 'string' && value !== '' ? value : null;
const plain = (value: string | null) =>
  value === null ? null : exactDecimal(exactUnits(value));

/** A row of either stock list, by the figures both compute alike; null when
 * a figure is not there, so nothing is worked out from a guess. */
export function buyingItem(
  record: SemanticRecordDto,
  list: 'item_buying_list' | 'item_stock_list',
  namespace: string,
): BuyingItem | null {
  const ids = itemFlowFigureIds(namespace, list);
  const value = (id: string) => text(record.values[id]);
  const field = (local: string) => value(`${namespace}:field.item_${local}`);
  const usable = value(ids.usable);
  const projected = value(ids.projected);
  if (usable === null || projected === null) return null;
  return {
    itemId: record.recordId,
    sku: field('sku') ?? '',
    name: field('name') ?? 'Item without a name',
    unit: field('base_unit') ?? '',
    usable: plain(usable)!,
    onOrder: plain(value(ids.onOrder) ?? value(ids.incoming) ?? '0')!,
    promised: plain(value(ids.committed) ?? value(ids.openDemand) ?? '0')!,
    projected: plain(projected)!,
    minimum: plain(value(`${namespace}:list_figure.${list}_reorder_point`)),
    upTo: plain(field('reorder_up_to')),
  };
}

export function buyingRow(item: BuyingItem, facts: BuyingFacts): BuyingRow {
  return {
    ...item,
    facts,
    proposed: proposedQuantity({ ...item, drafted: facts.drafted }),
    supplierId:
      facts.preferredSupplierId ?? facts.suppliers[0]?.supplierId ?? null,
  };
}
/** What a proposal was worked out from: a press names what was read. */
export const basisOf = (row: BuyingRow) =>
  [
    row.projected,
    row.minimum ?? '',
    row.upTo ?? '',
    row.facts.drafted,
    row.facts.mark,
  ].join('|');

// ---- The forms --------------------------------------------------------------
export const BUY_STEP = 'buyStep';
export const BUY_KEY = 'buyKey';
const PICK = 'pick_';
const SUPPLIER = 'from_';
const LINE = 'line_';
const ORDER = 'order_';
const ID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
export const isRecordId = (value: string) =>
  new RegExp(`^${ID}$`, 'u').test(value);
type Submission = Readonly<Record<string, string>>;

/** What a person typed for one line, and what they had read then. */
export interface TypedLine {
  readonly itemId: string;
  readonly supplierId: string;
  readonly quantity: string;
  readonly price: string;
  readonly basis: string;
}
export interface TypedOrder {
  readonly supplierId: string;
  readonly name: string;
  readonly currency: string;
  readonly placeId: string;
  readonly expected: string;
}

const matching = (submission: Submission, pattern: RegExp) =>
  Object.entries(submission).flatMap(([key, value]) => {
    const match = pattern.exec(key);
    return match ? [[match, value] as const] : [];
  });

/** The ticked items, each with the supplier chosen beside it ('' for none). */
export function pickedItems(submission: Submission) {
  return matching(submission, new RegExp(`^${PICK}(${ID})$`, 'u')).map(
    ([match]) => ({
      itemId: match[1]!,
      supplierId: submission[SUPPLIER + match[1]!] ?? '',
    }),
  );
}

/** What the review form holds; null when it is not one this page made. */
export function typedOrders(submission: Submission) {
  const lines = new Map<string, Record<string, string>>();
  const orders = new Map<string, Record<string, string>>();
  for (const [kind, into] of [
    [LINE, lines],
    [ORDER, orders],
  ] as const)
    for (const [match, value] of matching(
      submission,
      new RegExp(
        `^${kind}(${ID})_(supplier|quantity|price|basis|name|currency|place|expected)$`,
        'u',
      ),
    ))
      into.set(match[1]!, {
        ...into.get(match[1]!),
        [match[2]!]: value.trim(),
      });
  const typed: TypedLine[] = [...lines].map(([itemId, line]) => ({
    itemId,
    supplierId: line.supplier ?? '',
    quantity: line.quantity ?? '',
    price: line.price ?? '',
    basis: line.basis ?? '',
  }));
  const heads: TypedOrder[] = [...orders].map(([supplierId, order]) => ({
    supplierId,
    name: order.name ?? '',
    currency: order.currency ?? '',
    placeId: order.place ?? '',
    expected: order.expected ?? '',
  }));
  return typed.length > 0 &&
    typed.length <= MOST_PICKS &&
    typed.every((l) => heads.some((o) => o.supplierId === l.supplierId))
    ? { lines: typed, orders: heads }
    : null;
}

const QUANTITY = /^\d{1,20}(?:\.\d{1,9})?$/u;
const PRICE = /^\d{1,15}(?:\.\d{1,18})?$/u;
/** A line set to nothing is left out. */
const isNone = (quantity: string) =>
  QUANTITY.test(quantity) && exactUnits(quantity) === 0n;
const DAY = /^\d{4}-\d{2}-\d{2}$/u;

/** One draft order as the review shows it. */
export interface ReviewedOrder {
  readonly supplier: Named;
  readonly head: TypedOrder;
  readonly lines: readonly {
    readonly row: BuyingRow;
    readonly quantity: string;
    readonly price: string;
    /** Where the price comes from, in words. */
    readonly priceNote: string;
  }[];
}

/** What stops the orders from being made as they are typed, in sentences. */
export function orderProblems(
  orders: readonly ReviewedOrder[],
  into: OrdersInto,
): string[] {
  return orders.flatMap(({ supplier, head, lines }) => {
    const say = (sentence: string) => `${supplier.name}: ${sentence}`;
    const kept = lines.filter((l) => !isNone(l.quantity));
    return [
      ...(head.name === '' || head.name.length > 240
        ? [say('give the order a name of at most 240 characters.')]
        : []),
      ...(into.currency && !/^[A-Z]{3}$/u.test(head.currency)
        ? [say('type its currency as three capital letters, for example CAD.')]
        : []),
      ...(into.placeEntityId && !isRecordId(head.placeId)
        ? [say('choose where it is to be delivered.')]
        : []),
      ...(into.expected &&
      head.expected !== '' &&
      (!DAY.test(head.expected) || Number.isNaN(Date.parse(head.expected)))
        ? [say('type the day it is expected as YYYY-MM-DD, or leave it empty.')]
        : []),
      ...lines.flatMap(({ row, quantity, price }) => [
        ...(QUANTITY.test(quantity)
          ? []
          : [
              say(
                `type how many ${row.name}, with a point for a part, or 0 to leave it out.`,
              ),
            ]),
        ...(into.priced && !isNone(quantity) && !PRICE.test(price)
          ? [say(`type the price of one ${row.name}.`)]
          : []),
      ]),
      ...(kept.length ? [] : [say('every line is 0, so there is no order.')]),
    ];
  });
}

/** The lines a person set to 0 are left out. */
export const ordersToMake = (
  orders: readonly ReviewedOrder[],
  into: OrdersInto,
): OrderToMake[] =>
  orders.map(({ head, lines }) => ({
    supplierId: head.supplierId,
    name: head.name,
    currency: into.currency ? head.currency : null,
    placeId: into.placeEntityId ? head.placeId : null,
    expected: into.expected && head.expected !== '' ? head.expected : null,
    lines: lines
      .filter((l) => exactUnits(l.quantity) > 0n)
      .map(({ row, quantity, price }) => ({
        itemId: row.itemId,
        item: row.name.slice(0, 240),
        unit: row.unit,
        quantity: exactDecimal(exactUnits(quantity)),
        price: into.priced ? exactDecimal(exactUnits(price)) : null,
      })),
  }));

const cell = (label: string, html: string) =>
  `<td data-label="${escapeHtml(label)}">${html}</td>`;
const table = (heads: readonly string[], rows: readonly string[]) =>
  `<table><thead><tr>${heads.map((head) => `<th scope="col">${escapeHtml(head)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
const hidden = (name: string, value: string) =>
  `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`;
const count = (row: Pick<BuyingItem, 'unit'>, quantity: string) =>
  `${quantity}${row.unit ? ` ${row.unit}` : ''}`;
const options = (choices: readonly Named[], chosen: string | null) =>
  `<option value="">Choose…</option>${choices
    .map(
      ({ recordId, name }) =>
        `<option value="${recordId}"${recordId === chosen ? ' selected' : ''}>${escapeHtml(name)}</option>`,
    )
    .join('')}`;
const itemCell = (row: BuyingItem) =>
  escapeHtml(row.sku ? `${row.sku} · ${row.name}` : row.name);
/** How what will be there is made up, so the proposal can be followed. */
const thereWords = (row: BuyingItem) =>
  escapeHtml(
    `${count(row, row.projected)} (${row.usable} usable, ${row.onOrder} on order, ${row.promised} promised)`,
  );

export interface BuyingLinks {
  readonly list: string;
  readonly order: (recordId: string) => string | null;
}
const orderLink = (links: BuyingLinks, id: string, name: string) => {
  const href = links.order(id);
  return href === null
    ? escapeHtml(name)
    : `<a href="${escapeHtml(href)}">${escapeHtml(name)}</a>`;
};
const draftsCell = (links: BuyingLinks, row: BuyingRow) =>
  row.facts.drafts.length
    ? row.facts.drafts
        .map(
          (d) =>
            `${escapeHtml(count(row, d.quantity))} on ${orderLink(links, d.orderId, d.order)}`,
        )
        .join('<br>')
    : 'None';
const notes = (sentences: readonly string[], title: string) =>
  sentences.length
    ? `<section class="panel" role="alert" aria-label="${title}"><h2>${title}</h2><ul>${sentences.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul></section>`
    : '';
const heading = (title: string) =>
  `<header class="surface-heading"><div><h1>${escapeHtml(title)}</h1></div></header>`;

/** Step 1: what must be bought, a tick and a supplier for each. */
export function renderPicks(
  rows: readonly BuyingRow[],
  suppliers: readonly Named[],
  names: ReadonlyMap<string, string>,
  words: {
    readonly orderLabel: string;
    readonly mayMake: boolean;
    /** Not every row, or not every name, could be listed. */
    readonly cut: readonly string[];
    readonly links: BuyingLinks;
    readonly problems?: readonly string[];
    /** Ticks and suppliers as they were sent. */
    readonly chosen?: ReadonlyMap<string, string>;
  },
): string {
  const { links, chosen } = words;
  const open = rows.filter((r) => r.proposed !== '0');
  const covered = rows.filter((r) => r.proposed === '0');
  const heads = [
    'Item',
    'Will be there',
    'Minimum',
    'Up to',
    'On drafts already',
  ];
  const figures = (row: BuyingRow) =>
    cell('Item', itemCell(row)) +
    cell('Will be there', thereWords(row)) +
    cell('Minimum', escapeHtml(row.minimum ?? '—')) +
    cell('Up to', escapeHtml(row.upTo ?? '—')) +
    cell('On drafts already', draftsCell(links, row));
  const supplierCell = (row: BuyingRow) => {
    const first = [
      ...(row.facts.preferredSupplierId ? [row.facts.preferredSupplierId] : []),
      ...row.facts.suppliers.map((s) => s.supplierId),
    ];
    const known = [...new Set(first)].flatMap((recordId) => {
      const name = names.get(recordId);
      return name === undefined ? [] : [{ recordId, name }];
    });
    const others = suppliers.filter(
      (s) => !known.some((k) => k.recordId === s.recordId),
    );
    return `<select name="${SUPPLIER}${row.itemId}" aria-label="Supplier of ${escapeHtml(row.name)}">${options([...known, ...others], chosen?.get(row.itemId) ?? row.supplierId)}</select>`;
  };
  const body = open.length
    ? words.mayMake
      ? `<form method="post">${hidden(BUY_STEP, 'review')}${table(
          ['Order', ...heads, 'To order', 'Supplier'],
          open.map(
            (row) =>
              `<tr>${cell('Order', `<input type="checkbox" name="${PICK}${row.itemId}" value="yes" aria-label="Order ${escapeHtml(row.name)}"${chosen?.has(row.itemId) ? ' checked' : ''}>`)}${figures(row)}${cell('To order', escapeHtml(count(row, row.proposed)))}${cell('Supplier', supplierCell(row))}</tr>`,
          ),
        )}<p>Tick up to ${String(MOST_PICKS)} items. Next you read one draft for each supplier and can change it. Nothing is made yet.</p><button type="submit">Read the orders</button></form>`
      : `${table(
          [...heads, 'To order'],
          open.map(
            (row) =>
              `<tr>${figures(row)}${cell('To order', escapeHtml(count(row, row.proposed)))}</tr>`,
          ),
        )}<p>You may read this list but not make “${escapeHtml(words.orderLabel)}”.</p>`
    : '<p>Nothing has to be ordered now.</p>';
  return `${heading('Order from this list')}${notes(words.problems ?? [], 'Not yet')}<p>What is below its minimum or short for open orders. “To order” brings it up to its level, or to its minimum without one, less what will be there and what stands on a draft already.</p>${words.cut.map((s) => `<p>${escapeHtml(s)}</p>`).join('')}<section class="panel" aria-label="To order"><h2>To order</h2>${body}</section>${
    covered.length
      ? `<section class="panel" aria-label="Nothing more to order"><h2>Nothing more to order</h2><p>These are at their minimum, or a draft covers them. Open the draft to order more.</p>${table(
          heads,
          covered.map((row) => `<tr>${figures(row)}</tr>`),
        )}</section>`
      : ''
  }<p><a href="${escapeHtml(links.list)}">Back to the list</a></p>`;
}

/** The currency total of an order, or null when a line cannot be read. */
export function orderTotal(order: ReviewedOrder): string | null {
  let cents = 0n;
  for (const { quantity, price } of order.lines) {
    if (!QUANTITY.test(quantity)) return null;
    if (exactUnits(quantity) === 0n) continue;
    if (!PRICE.test(price)) return null;
    cents += BigInt(orderLineAmount(quantity, price).replace('.', ''));
  }
  const digits = String(cents).padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

/** Step 2: one draft for each supplier, every figure a person may change. */
export function renderReview(
  orders: readonly ReviewedOrder[],
  into: OrdersInto,
  places: readonly Named[],
  key: string,
  words: {
    readonly orderLabel: string;
    readonly back: string;
    readonly problems?: readonly string[];
    readonly title?: string;
  },
): string {
  const input = (name: string, value: string, label: string, more = '') =>
    `<input name="${name}" value="${escapeHtml(value)}" aria-label="${escapeHtml(label)}"${more}>`;
  const decimal = ' inputmode="decimal" autocomplete="off"';
  return `${heading('Read the orders')}${notes(words.problems ?? [], words.title ?? 'Not yet')}<form method="post">${hidden(BUY_KEY, key)}${orders
    .map((order) => {
      const { supplier, head, lines } = order;
      const at = `${ORDER}${supplier.recordId}`;
      const total = into.priced ? orderTotal(order) : null;
      const labelled = (label: string, html: string) =>
        `<p><label>${escapeHtml(label)} ${html}</label></p>`;
      return `<section class="panel" aria-label="${escapeHtml(`Order for ${supplier.name}`)}"><h2>${escapeHtml(supplier.name)}</h2>${labelled('Name', input(`${at}_name`, head.name, `Name of the order for ${supplier.name}`, ' maxlength="240"'))}${
        into.currency
          ? labelled(
              'Currency',
              input(
                `${at}_currency`,
                head.currency,
                `Currency of the order for ${supplier.name}`,
                ' maxlength="3" size="4"',
              ),
            )
          : ''
      }${
        into.placeEntityId
          ? labelled(
              'Deliver to',
              `<select name="${at}_place" aria-label="${escapeHtml(`Where the order for ${supplier.name} is delivered`)}">${options(places, head.placeId)}</select>`,
            )
          : ''
      }${
        into.expected
          ? labelled(
              'Expected on',
              input(
                `${at}_expected`,
                head.expected,
                `Day the order for ${supplier.name} is expected`,
                ' type="date"',
              ),
            )
          : ''
      }${table(
        [
          'Item',
          'Quantity',
          'Unit',
          ...(into.priced ? ['Price of one', 'Where from', 'Amount'] : []),
        ],
        lines.map(({ row, quantity, price, priceNote }) => {
          const own = `${LINE}${row.itemId}`;
          const readable = QUANTITY.test(quantity) && PRICE.test(price);
          return `<tr>${cell('Item', `${hidden(`${own}_supplier`, supplier.recordId)}${hidden(`${own}_basis`, basisOf(row))}${itemCell(row)}`)}${cell('Quantity', input(`${own}_quantity`, quantity, `Quantity of ${row.name}`, decimal))}${cell('Unit', escapeHtml(row.unit))}${
            into.priced
              ? cell(
                  'Price of one',
                  input(
                    `${own}_price`,
                    price,
                    `Price of one ${row.name}`,
                    decimal,
                  ),
                ) +
                cell('Where from', escapeHtml(priceNote)) +
                cell(
                  'Amount',
                  readable
                    ? escapeHtml(moneyText(orderLineAmount(quantity, price)))
                    : '—',
                )
              : ''
          }</tr>`;
        }),
      )}${total === null ? '' : `<p>Total before tax: <strong>${escapeHtml(`${head.currency} ${moneyText(total)}`.trim())}</strong></p>`}</section>`;
    })
    .join(
      '',
    )}<p>Confirm makes ${orders.length === 1 ? 'one draft' : `${String(orders.length)} drafts, all of them or none`} of “${escapeHtml(words.orderLabel)}”. Nothing is sent to a supplier, received or posted. A quantity of 0 leaves the line out.</p><p><button type="submit" name="${BUY_STEP}" value="make">Confirm: make the drafts</button> <button type="submit" class="secondary-action" name="${BUY_STEP}" value="again">Work out the amounts again</button></p></form><p><a href="${escapeHtml(words.back)}">Choose other items</a></p>`;
}

/** Step 3: what was made, each a link. */
export function renderMade(
  orders: Extract<BuyingPress, { status: 'made' }>['orders'],
  names: ReadonlyMap<string, string>,
  links: BuyingLinks & { readonly again: string },
): string {
  return `${heading('Drafts made')}<section class="panel" role="status" aria-label="Drafts made"><ul>${orders
    .map(
      (o) =>
        `<li>${orderLink(links, o.orderId, o.name)} for ${escapeHtml(names.get(o.supplierId) ?? 'its supplier')}: ${String(o.lines)} ${o.lines === 1 ? 'line' : 'lines'}</li>`,
    )
    .join(
      '',
    )}</ul><p>They are drafts. Nothing was sent. Open one to check it and move it on.</p></section><p><a href="${escapeHtml(links.again)}">Order more from this list</a></p>`;
}

/** The same form sent once more: nothing new was made of it. */
export function renderMadeBefore(
  orders: readonly Named[],
  links: BuyingLinks & { readonly again: string },
): string {
  return `${heading('Made before')}<section class="panel" role="status" aria-label="Made before"><p>This form was sent before and made these drafts then. Nothing new was made now; what you changed since is not taken over. Change it on the draft itself.</p><ul>${orders
    .map((o) => `<li>${orderLink(links, o.recordId, o.name)}</li>`)
    .join(
      '',
    )}</ul></section><p><a href="${escapeHtml(links.again)}">Order more from this list</a></p>`;
}
