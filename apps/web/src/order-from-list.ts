import {
  exactDecimal,
  exactUnits,
  itemFlowFigureIds,
  orderLineAmount,
  proposedQuantity,
  type AnsweredPrice,
  type AskedPrice,
  type BuyingFacts,
  type BuyingPress,
  type BuyingRead,
  type OrderedLine,
  type OrderToMake,
  type MadePlanRead,
  type PastSupplier,
  type WorkToMake,
} from '../../../packages/canonical-model/src/index.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { PlanInto } from './made-plan-page.js';
import type { SemanticRecordDto } from '../../../packages/runtime/src/semantic-query-gateway.js';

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
    /** PRICE-LIST-ANY-1: the line works its amount out, and rounds it. */
    readonly amountByLine?: boolean;
    readonly currency: boolean;
    readonly expected: boolean;
    readonly createOperationIds: readonly string[];
  } | null>;
  read(
    view: RequestRuntimeView,
    company: string,
    items: BuyingRead['items'],
  ): Promise<BuyingRead['answer']>;
  /** PRICE-LIST-ANY-1: what each line would start from; null when the order's
   * price starts from no price, or this person may not see it. */
  asked?(
    view: RequestRuntimeView,
    company: string,
    asks: readonly AskedPrice[],
  ): Promise<readonly AnsweredPrice[] | null>;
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
    works?: readonly WorkToMake[],
  ): Promise<BuyingPress>;
  /** MADE-PLAN-1: what the plan makes; null without one in this release. */
  plans(view: RequestRuntimeView): Promise<PlanInto | null>;
  plan(
    view: RequestRuntimeView,
    company: string,
    units: ReadonlyMap<string, string>,
  ): Promise<MadePlanRead>;
  worked(
    view: RequestRuntimeView,
    key: string,
    works: number,
  ): Promise<readonly string[] | null>;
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
  /** MADE-PLAN-1: what the plan says of it, where the need comes from there. */
  readonly planned?: string;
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
  // The worklist reads an open line in another unit as if it were in the item's
  // own; here it counts for what it is.
  const more = (figure: string) =>
    exactDecimal(exactUnits(figure) + exactUnits(facts.onOrderMore));
  const counted = {
    ...item,
    onOrder: more(item.onOrder),
    projected: more(item.projected),
  };
  return {
    ...counted,
    facts,
    // Beside a line nobody can count, no quantity is known to be missing.
    proposed: facts.uncounted.length
      ? '0'
      : proposedQuantity({ ...counted, drafted: facts.drafted }),
    supplierId:
      facts.preferredSupplierId ?? facts.suppliers[0]?.supplierId ?? null,
  };
}
/** "3 EA", or "6 of 10 EA" when the other four arrived already. */
export const lineCount = (line: OrderedLine, unit: string | null) =>
  `${line.quantity}${line.ordered === undefined ? '' : ` of ${line.ordered}`}${unit ? ` ${unit}` : ''}`;
/** "1 BOX on Order 5": the lines nobody can count in the item's own unit. */
export const uncountedWords = (lines: readonly OrderedLine[]) =>
  lines.map((l) => `${lineCount(l, l.unit)} on ${l.order}`).join(', ');
/** Why an item is not proposed, or null. */
export const notProposed = ({ name, unit, facts }: BuyingRow) =>
  facts.uncounted.length
    ? `${name} is not proposed: ${uncountedWords(facts.uncounted)} cannot be counted in ${unit || 'its own unit'}. Change that line, or add a Unit conversion where your business keeps them.`
    : null;
/** An item that was read before and is not among the rows now. Past the rows
 * this page looks at it can still be short, so that is said then. */
export const goneWords = (cutOff: boolean) =>
  cutOff
    ? `An item you chose is not among the first ${String(MOST_ROWS)} rows any more, which are all this page looks at. It was taken off, and may still have to be ordered.`
    : 'An item you chose is not short any more and was taken off.';
/** Why no price stands beside a line yet. */
export const noPriceWords = (supplier: PastSupplier | undefined) =>
  supplier?.noPrice === 'otherUnit'
    ? 'Bought from this supplier only in another unit: type the price of one'
    : supplier?.noPrice === 'notShown'
      ? 'The last order from this supplier shows you no price'
      : 'No price from this supplier yet';
/** What a proposal was worked out from: a press names what was read. */
export const basisOf = (row: BuyingRow) =>
  [
    row.projected,
    row.minimum ?? '',
    row.upTo ?? '',
    row.facts.drafted,
    String(row.facts.uncounted.length),
    ...(row.planned === undefined ? [] : [row.planned]),
    row.facts.mark,
  ].join('|');

// ---- The forms --------------------------------------------------------------
export const BUY_STEP = 'buyStep';
export const BUY_KEY = 'buyKey';
export const PICK_ITEM = 'pick_';
export const PICK_SUPPLIER = 'from_';
export const LINE_FIELD = 'line_';
export const ORDER_FIELD = 'order_';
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
  /** The quantity, the price proposed for it and its currency: "50 2.5 CAD". */
  readonly asked: string;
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
  return matching(submission, new RegExp(`^${PICK_ITEM}(${ID})$`, 'u')).map(
    ([match]) => ({
      itemId: match[1]!,
      supplierId: submission[PICK_SUPPLIER + match[1]!] ?? '',
    }),
  );
}

/** What the review form holds; null when it is not one this page made. */
export function typedOrders(submission: Submission) {
  const lines = new Map<string, Record<string, string>>();
  const orders = new Map<string, Record<string, string>>();
  for (const [kind, into] of [
    [LINE_FIELD, lines],
    [ORDER_FIELD, orders],
  ] as const)
    for (const [match, value] of matching(
      submission,
      new RegExp(
        `^${kind}(${ID})_(supplier|quantity|price|basis|asked|name|currency|place|expected)$`,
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
    asked: line.asked ?? '',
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

/** PRICE-LIST-ANY-1: what was proposed for a quantity in a currency, kept on
 * the form. */
export const askedFor = (quantity: string, price: string, currency: string) =>
  `${quantity} ${price} ${currency}`;
/** Whether the proposed price still stands beside another quantity, or on an
 * order in another currency: nobody typed over it, so it is asked for those
 * before anything is made. An amount in one currency is none in another. */
export const priceToAsk = (
  { asked, quantity, price }: TypedLine,
  currency: string,
): boolean => {
  const [before = '', proposed = '', inCurrency = ''] = asked.split(' ');
  return (
    QUANTITY.test(before) &&
    QUANTITY.test(quantity) &&
    exactUnits(quantity) !== 0n &&
    (exactUnits(before) !== exactUnits(quantity) || inCurrency !== currency) &&
    (proposed === ''
      ? price === ''
      : PRICE.test(price) && exactUnits(price) === exactUnits(proposed))
  );
};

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
    /** For which quantity it was proposed, and what. */
    readonly asked?: string;
  }[];
}

/** The orders that have something on them: one whose every line is 0 is left
 * out and does not stop the others. */
export const keptOrders = (orders: readonly ReviewedOrder[]) =>
  orders.filter(({ lines }) => lines.some((l) => !isNone(l.quantity)));

/** What stops the orders from being made as they are typed, in sentences. */
export function orderProblems(
  orders: readonly ReviewedOrder[],
  into: OrdersInto,
): string[] {
  const kept = keptOrders(orders);
  if (!kept.length) return ['Every line is 0, so there is no order to make.'];
  return kept.flatMap(({ supplier, head, lines }) => {
    const say = (sentence: string) => `${supplier.name}: ${sentence}`;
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
    ];
  });
}

/** The lines a person set to 0 are left out, and an order of only such lines. */
export const ordersToMake = (
  orders: readonly ReviewedOrder[],
  into: OrdersInto,
): OrderToMake[] =>
  keptOrders(orders).map(({ head, lines }) => ({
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

/** The currency total of an order, or null when a line cannot be read. */
export function orderTotal(
  order: ReviewedOrder,
  byTheLine = false,
): string | null {
  let cents = 0n;
  for (const { quantity, price } of order.lines) {
    if (!QUANTITY.test(quantity)) return null;
    if (exactUnits(quantity) === 0n) continue;
    if (!PRICE.test(price)) return null;
    cents += BigInt(
      orderLineAmount(quantity, price, byTheLine).replace('.', ''),
    );
  }
  const digits = String(cents).padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

/** The amount of a line as it is typed, or null when it cannot be read. */
export const typedAmount = (
  quantity: string,
  price: string,
  byTheLine = false,
): string | null =>
  QUANTITY.test(quantity) && PRICE.test(price)
    ? orderLineAmount(quantity, price, byTheLine)
    : null;
