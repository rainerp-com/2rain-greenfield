/**
 * BUY-FROM-LIST-1 and MADE-PLAN-1: the arithmetic of what must be bought or
 * made, over the figures of the stock lists. What is read beside them, and the
 * one press that makes the drafts, are in `buying-orders.ts`; the lists and
 * the acts over their ticked rows in `buying-needs.ts`.
 */
import {
  exactDecimal,
  exactUnits,
  inSizes,
  levelWords,
  itemFlowFigureIds,
  MadePlanRefusal,
  NO_SIZES,
  partsFor,
  planMade,
  proposedQuantity,
  sizedWords,
  sumLines,
  type BuyingFacts,
  type MadePlanRead,
  type OrderedLine,
  type PastSupplier,
  type PlanItem,
  type PlanNeed,
  type PlanRow,
  type WorkToMake,
} from '../../canonical-model/src/index.js';
import type { SemanticRecordDto } from '../../runtime/src/semantic-query-gateway.js';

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
  /** BUY-ENOUGH-1: the same before it is rounded to what it is sold in. */
  readonly needed: string;
  /** How it came about, where a company says what is enough. */
  readonly enough?: PlanRow;
  /** Being made, on drafts too, where the design plans what is made. */
  readonly making: string;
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

export function buyingRow(
  item: BuyingItem,
  facts: BuyingFacts,
  /** What is missing by what is used and kept spare. */
  enough?: PlanRow,
  /** It stands on the worklist, whose own rule then says what it needs, where
   * no engine looked at it. */
  listed = true,
): BuyingRow {
  // The worklist reads an open line in another unit as if it were in the item's
  // own; here it counts for what it is.
  const more = (figure: string) =>
    exactDecimal(exactUnits(figure) + exactUnits(facts.onOrderMore));
  const onOrder = more(item.onOrder);
  // The engine's "on the way" is what is on order and what is being made, and
  // it counts what is promised in another unit for what it is.
  const making = enough
    ? exactUnits(enough.onTheWay) - exactUnits(onOrder)
    : 0n;
  const promised = enough?.promised ?? item.promised;
  const counted = {
    ...item,
    onOrder,
    promised,
    projected: exactDecimal(
      exactUnits(more(item.projected)) +
        making -
        (exactUnits(promised) - exactUnits(item.promised)),
    ),
  };
  const supplierId =
    facts.preferredSupplierId ?? facts.suppliers[0]?.supplierId ?? null;
  const level = listed
    ? proposedQuantity({ ...counted, drafted: facts.drafted })
    : '0';
  const needed =
    // Beside a line nobody can count, no quantity is known to be missing.
    uncountedOf(facts, enough) !== null
      ? '0'
      : // The engine looked at its minimum too, by these same figures.
        (enough?.missing ?? level);
  return {
    ...counted,
    facts,
    making: exactDecimal(making),
    needed,
    proposed: inSizes(needed, sizesOf(facts, supplierId)),
    ...(enough && { enough }),
    supplierId,
  };
}
/** The line of it that nobody can count in its own unit, or null. */
const uncountedOf = (facts: BuyingFacts, enough?: PlanRow) =>
  facts.uncounted.length
    ? uncountedWords(facts.uncounted)
    : enough?.unclear?.kind === 'unit'
      ? enough.unclear.line
      : null;
/** What an item is bought in from this supplier, or made in. */
export const sizesOf = (facts: BuyingFacts, supplierId: string | null) =>
  facts.enough?.sizesOf(supplierId) ?? NO_SIZES;
/** BUY-ENOUGH-1: the sum in words, a line for each figure; nothing where the
 * company says nothing of what is enough. */
export function howLines(
  { facts, needed, proposed, unit, enough, supplierId }: BuyingRow,
  made = false,
): readonly string[] {
  // How many are missing is known, whichever of its parts lists would make it.
  const unknown = enough?.unclear && (made || enough.unclear.kind !== 'lists');
  if (!facts.enough || facts.uncounted.length || unknown) return [];
  const sizes = sizesOf(facts, made ? null : supplierId);
  const sum = enough?.sum;
  if (!sum)
    return [
      ...(enough && enough.level !== null
        ? [levelWords(enough.level, unit)]
        : []),
      ...(needed === proposed
        ? []
        : [sizedWords(needed, proposed, sizes, unit, made)]),
      ...(sizes.unclear
        ? [`${sizes.unclear}, so nothing is rounded by them.`]
        : []),
    ];
  return sumLines(sum, facts.enough, sizes, {
    unit,
    proposed,
    made,
    ...(enough.level !== null && { level: enough.level }),
  });
}
/** "3 EA", or "6 of 10 EA" when the other four arrived already. */
export const lineCount = (line: OrderedLine, unit: string | null) =>
  `${line.quantity}${line.ordered === undefined ? '' : ` of ${line.ordered}`}${unit ? ` ${unit}` : ''}`;
/** "1 BOX on Order 5": the lines nobody can count in the item's own unit. */
export const uncountedWords = (lines: readonly OrderedLine[]) =>
  lines.map((l) => `${lineCount(l, l.unit)} on ${l.order}`).join(', ');
/** Why an item is not proposed, or null. */
export const notProposed = ({ name, unit, facts, enough }: BuyingRow) => {
  const line = uncountedOf(facts, enough);
  return line === null
    ? null
    : `${name} is not proposed: ${line} cannot be counted in ${unit || 'its own unit'}. Change that line, or add a Unit conversion where your business keeps them.`;
};

/** BUY-ENOUGH-1: an item that is made here can be bought too; what its parts
 * need then stands on the same list, so a person is told not to order both. */
export const madeHereToo = ({
  name,
  needed,
  enough,
  planned,
}: BuyingRow): string | null =>
  planned === undefined && enough?.act === 'make' && needed !== '0'
    ? `${name} is made here too, and what its parts need counts on this list. Order it or make it, not both`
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

type Stocked = BuyingItem & { readonly stocked: boolean };
/** DEMAND-1: whole real orders, which eat up what was expected; and items with a
 * line of them nobody can count. */
export interface RealOrders {
  readonly real: readonly PlanNeed[];
  readonly uncounted: ReadonlyMap<string, string>;
  /** The first day of the week or month in which records that make something,
   * and their lines, were written: those of the ones that are looked at. */
  readonly written: ReadonlyMap<string, string>;
}
/** The records that make something, each with when it and its lines were
 * written: a draft uses up what was expected as it will once it is open. */
const withWritten = (
  makes: Extract<MadePlanRead, { makes: unknown }>['makes'],
  { written }: RealOrders,
) =>
  makes.map((make) => {
    const own = written.get(make.recordId) ?? null;
    return {
      ...make,
      written: own,
      parts:
        typeof make.parts === 'string'
          ? make.parts
          : make.parts.map((part) => ({
              ...part,
              written: written.get(part.line ?? '') ?? own,
            })),
    };
  });
/** An item as the plan counts it. */
function planItem(
  item: Stocked,
  fact: BuyingFacts,
  more: {
    readonly made: boolean;
    /** The company says what is enough: a minimum is a part of that. */
    readonly minimum: boolean;
    /** The design expects numbers: every item then goes by its own day, also a
     * part that has none, or what it is needed for further ahead is lost. */
    readonly expects: boolean;
    readonly promisedMore?: string | undefined;
    readonly uncounted?: string | undefined;
  },
): PlanItem {
  const row = buyingRow(item, fact);
  const counts =
    fact.enough &&
    (fact.enough.spare !== null || fact.enough.used !== null || more.expects);
  const promisedMore = exactUnits(more.promisedMore ?? '0');
  return {
    itemId: item.itemId,
    name: item.name,
    usable: item.usable,
    onOrder: row.onOrder,
    promised: exactDecimal(exactUnits(item.promised) + promisedMore),
    drafted: fact.drafted,
    leadDays: fact.leadTimeDays,
    uncounted:
      more.uncounted ??
      (fact.uncounted.length ? uncountedWords(fact.uncounted) : null),
    stocked: item.stocked,
    ...(more.minimum && {
      level: {
        minimum: item.minimum,
        upTo: item.upTo,
        projected: exactDecimal(exactUnits(row.projected) - promisedMore),
      },
    }),
    ...(counts && { enough: fact.enough, comes: fact.comes ?? [] }),
    ...(fact.enough && {
      sizes: sizesOf(fact, more.made ? null : row.supplierId),
    }),
  };
}
/** BUY-ENOUGH-1: what is missing of each item where the design plans nothing
 * that is made: for the list of what must be ordered. Where it does, that list
 * takes the rows of the plan itself (`madePage`), so the two never differ. */
export function enoughRows(
  items: ReadonlyMap<string, Stocked>,
  facts: ReadonlyMap<string, BuyingFacts>,
  needs: readonly PlanNeed[],
  ordered: RealOrders | null = null,
): ReadonlyMap<string, PlanRow> {
  return new Map(
    planMade({
      items: [...items.values()].map((item) =>
        planItem(item, facts.get(item.itemId)!, {
          made: false,
          minimum: true,
          expects: ordered !== null,
          uncounted: ordered?.uncounted.get(item.itemId),
        }),
      ),
      needs,
      real: ordered?.real ?? [],
      makes: [],
      lists: [],
    }).map((row) => [row.itemId, row]),
  );
}

const UNSAID =
  'A parts list, or a draft that makes something, has to be corrected first. Not all of it is shown to you: ask somebody who may see it.';
/** The plan over the worklist's figures, or the sentence that stands instead. */
export function madePage(
  items: ReadonlyMap<string, Stocked>,
  facts: ReadonlyMap<string, BuyingFacts>,
  read: Exclude<MadePlanRead, 'withheld'>,
  into: PlanInto,
  minimum: boolean,
  ordered: RealOrders | null = null,
): MadePage | { readonly refused: string } {
  if ('refused' in read) return read;
  const makes = new Set(read.lists.map((one) => one.makes));
  const own: PlanItem[] = [...items.values()].map((item) =>
    planItem(item, facts.get(item.itemId)!, {
      made: makes.has(item.itemId),
      minimum,
      expects: ordered !== null,
      promisedMore: read.promisedMore.get(item.itemId),
      uncounted:
        read.uncounted.get(item.itemId) ?? ordered?.uncounted.get(item.itemId),
    }),
  );
  try {
    const planned = planMade({
      ...read,
      ...(ordered && { makes: withWritten(read.makes, ordered) }),
      real: ordered?.real ?? [],
      items: own,
    });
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
    if (error instanceof MadePlanRefusal)
      return { refused: read.unsaid ? UNSAID : error.message };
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
export const unclearWords = ({
  plan,
  item,
}: Pick<MadeRow, 'plan' | 'item'>): string =>
  plan.unclear === null
    ? ''
    : plan.unclear.kind === 'lists'
      ? `${item.name} has more than one parts list: ${plan.unclear.names.map((n) => `“${n}”`).join(', ')}. Mark one as the default, or archive the others.`
      : plan.unclear.kind === 'unit'
        ? `${plan.unclear.line} cannot be counted in ${item.unit || 'its own unit'}. Change that line, or add a Unit conversion where your business keeps them.`
        : `${item.name} is not kept in stock, so it is not planned.`;

/** That a draft is due before the day the plan names, and why; or nothing. */
export const dueWords = ({ plan, item }: MadeRow): string[] =>
  plan.due === null || plan.due === plan.neededBy
    ? []
    : [
        `${plan.undated}${item.unit ? ` ${item.unit}` : ''} of it has no day, so all of it is due on ${plan.due}, the first day it can be ready.`,
      ];

/** What a person read of one row: anything else, and nothing is made of it. */
export const planBasis = ({ plan }: MadeRow, page: MadePage) =>
  [
    plan.act,
    plan.missing,
    plan.proposed,
    plan.sum ? JSON.stringify(plan.sum) : '',
    plan.neededBy ?? '',
    plan.due ?? '',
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
  proposed: made.plan.unclear ? '0' : made.plan.proposed,
  needed: made.plan.unclear ? '0' : made.plan.missing,
  enough: made.plan,
  planned: planBasis(made, page),
});
