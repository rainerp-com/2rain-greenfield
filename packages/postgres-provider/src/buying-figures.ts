/**
 * BUY-FROM-LIST-1 and MADE-PLAN-1: the arithmetic of what must be bought or
 * made, over the figures of the stock lists. What is read beside them, and the
 * one press that makes the drafts, are in `buying-orders.ts`; the lists and
 * the acts over their ticked rows in `buying-needs.ts`.
 */
import {
  exactDecimal,
  exactUnits,
  itemFlowFigureIds,
  MadePlanRefusal,
  partsFor,
  planMade,
  proposedQuantity,
  type BuyingFacts,
  type MadePlanRead,
  type OrderedLine,
  type PastSupplier,
  type PlanItem,
  type PlanRow,
  type WorkToMake,
} from '../../canonical-model/src/index.js';
import type { SemanticRecordDto } from '../../runtime/src/semantic-query-gateway.js';

/** Items of one company looked at. More are never left out in silence. */
export const MOST_ITEMS = 2000;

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

/** Why no price stands beside a line yet. */
export const noPriceWords = (supplier: PastSupplier | undefined) =>
  supplier?.noPrice === 'otherUnit'
    ? 'Bought from this supplier only in another unit: type the price of one'
    : supplier?.noPrice === 'notShown'
      ? 'The last order from this supplier shows you no price'
      : 'No price from this supplier yet';

/** What the plan makes, as the gateway says it. */
export interface PlanInto {
  readonly entityId: string;
  readonly placeEntityId: string | null;
  readonly due: boolean;
  readonly neededOn: boolean;
  readonly quantityPlaces: number;
  readonly partPlaces: number;
  readonly createOperationIds: readonly string[];
}
export interface MadeRow {
  readonly item: BuyingItem;
  readonly plan: PlanRow;
  readonly facts: BuyingFacts;
}
export interface MadePage {
  readonly rows: ReadonlyMap<string, MadeRow>;
  /** What one of each item takes, and the names a draft's lines get. */
  readonly parts: (listId: string, quantity: string) => WorkToMake['parts'];
}

/** The plan over the worklist's figures, or the sentence that stands instead. */
export function madePage(
  items: ReadonlyMap<string, BuyingItem & { readonly stocked: boolean }>,
  facts: ReadonlyMap<string, BuyingFacts>,
  read: Exclude<MadePlanRead, 'withheld'>,
  into: PlanInto,
): MadePage | { readonly refused: string } {
  if ('refused' in read) return read;
  const own: PlanItem[] = [...items.values()].map((item) => {
    const fact = facts.get(item.itemId)!;
    const row = buyingRow(item, fact);
    return {
      itemId: item.itemId,
      name: item.name,
      usable: item.usable,
      onOrder: row.onOrder,
      promised: exactDecimal(
        exactUnits(item.promised) +
          exactUnits(read.promisedMore.get(item.itemId) ?? '0'),
      ),
      drafted: fact.drafted,
      leadDays: fact.leadTimeDays,
      uncounted:
        read.uncounted.get(item.itemId) ??
        (fact.uncounted.length ? uncountedWords(fact.uncounted) : null),
      stocked: item.stocked,
    };
  });
  try {
    const planned = planMade({ ...read, items: own });
    return {
      rows: new Map(
        planned.map((plan) => [
          plan.itemId,
          {
            plan,
            item: items.get(plan.itemId)!,
            facts: facts.get(plan.itemId)!,
          },
        ]),
      ),
      parts: (listId, quantity) =>
        partsFor(read.lists, listId, quantity, into.partPlaces).map((p) => {
          const item = items.get(p.itemId);
          return {
            itemId: p.itemId,
            item: (item?.name ?? 'An item').slice(0, 240),
            unit: item?.unit ?? '',
            quantity: p.quantity,
          };
        }),
    };
  } catch (error) {
    if (error instanceof MadePlanRefusal) return { refused: error.message };
    throw error;
  }
}

export const itemName = ({ item }: MadeRow) =>
  item.sku ? `${item.sku} · ${item.name}` : item.name;

/** The latest day, or why there is none; a day that is gone is said to be. */
export function latestWords({ plan, item }: MadeRow, today: string): string {
  if (plan.missing === '0') return '—';
  const part =
    plan.undated !== '0' && plan.undated !== plan.missing
      ? `; ${plan.undated} of it has no day`
      : '';
  if (plan.latest !== null)
    return `${plan.latest}${plan.latest < today ? ' (late)' : ''}${part}`;
  return plan.noDay === 'noLead'
    ? `Not known: ${item.name} has no lead time. Needed by ${plan.neededBy!}${part}`
    : 'Not known: no day is given';
}
export const unclearWords = ({ plan, item }: MadeRow): string =>
  plan.unclear === null
    ? ''
    : plan.unclear.kind === 'lists'
      ? `${item.name} has more than one parts list: ${plan.unclear.names.map((n) => `“${n}”`).join(', ')}. Mark one as the default, or archive the others.`
      : plan.unclear.kind === 'unit'
        ? `${plan.unclear.line} cannot be counted in ${item.unit || 'its own unit'}. Change that line, or add a Unit conversion where your business keeps them.`
        : `${item.name} is not kept in stock, so it is not planned.`;

/** What a person read of one row: anything else, and nothing is made of it. */
export const planBasis = ({ plan }: MadeRow, page: MadePage) =>
  [
    plan.act,
    plan.missing,
    plan.neededBy ?? '',
    plan.latest ?? '',
    plan.unclear?.kind ?? '',
    plan.listId === null
      ? ''
      : page
          .parts(plan.listId, '1')
          .map((p) => `${p.itemId}:${p.quantity}`)
          .join(','),
  ].join('/');
/** A row of the plan as "Order from this list" reads one. */
export const plannedRow = (made: MadeRow, page: MadePage): BuyingRow => ({
  ...buyingRow(made.item, made.facts),
  proposed: made.plan.unclear ? '0' : made.plan.missing,
  planned: planBasis(made, page),
});
