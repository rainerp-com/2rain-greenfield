/**
 * TICK-ACT-1: BUY-FROM-LIST-1 and MADE-PLAN-1 behind the catalogue. Two sources
 * of rows (what must be ordered, what the open orders need) and the two acts
 * over ticked items: draft orders, one for each supplier and currency, and
 * drafts that make something, each with its parts. The figures are those of the
 * stock lists, read with the person's own rights; the one press is
 * `buying-orders.ts`, which compares every open line again under its locks.
 */
import type { Pool } from 'pg';

import {
  BUYING_ORDER_LIST,
  exactDecimal,
  exactUnits,
  orderLineAmount,
  SHORT_ITEM_LIST,
  type BuyingFacts,
  type CountedLine,
  type OrderToMake,
} from '../../canonical-model/src/buying-orders.js';
import {
  BESIDE,
  BESIDE_SOURCE,
  BUYING_PROVIDER,
  MADE_PLAN_SOURCE,
  MOST_TRIED,
  TO_MAKE,
  TO_MAKE_ACTS,
  TO_ORDER,
  WHAT_IF,
  WHAT_IF_SOURCE,
} from '../../canonical-model/src/buying-needs-source.js';
import {
  besideSizes,
  countsNeed,
  inSizes,
} from '../../canonical-model/src/enough.js';
import {
  roundedUp,
  type MadePlanRead,
  type WorkToMake,
} from '../../canonical-model/src/made-plan.js';
import type { ExpectedOfItem } from '../../canonical-model/src/expected-need.js';
import { moneyText } from '../../canonical-model/src/money-text.js';
import type { SurfaceList } from '../../canonical-model/src/index.js';
import { figuresArgument } from '../../runtime/src/list-figures-argument.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  SemanticOperationPolicyDeniedError,
  type SemanticOperationGateway,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  LIST_PORTION,
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../runtime/src/list-behavior/index.js';
import {
  TickFiguresChanged,
  TickRefusal,
  TickRowsLeft,
  type TickedHalf,
  type TickedRow,
  type TickResult,
  type TickRun,
  type TickStart,
} from '../../runtime/src/tick-engine.js';
import {
  buyingItem,
  buyingRow,
  dueWords,
  enoughRows,
  howLines,
  itemName,
  latestWords,
  lineCount,
  madeHereToo,
  madePage,
  notProposed,
  noPriceWords,
  planBasis,
  plannedRow,
  sizesOf,
  unclearWords,
  uncountedWords,
  type BuyingItem,
  type BuyingRow,
  type MadePage,
  type PlanInto,
} from './buying-figures.js';
import { buyingOrders, type TriedPlan } from './buying-orders.js';
import {
  registerEngineSourceReader,
  type EngineRelation,
} from './engine-source-reads.js';
import { getOf, queryOf } from './line-stock-position-read.js';
import { recordLabelFields } from './record-labels.js';
import { joinOrOpenReadSnapshot } from './request-context.js';
import { tickedOnly, type StepEngine } from './step-engines.js';
import { WHOLE_ID } from '../../canonical-model/src/record-id.js';

type Orders = ReturnType<typeof buyingOrders>;
type Into = NonNullable<Awaited<ReturnType<Orders['into']>>>;
type Rows = Extract<EngineRelation, { readonly kind: 'rows' }>['rows'];

/** Everything one company needs, as this person may read it. */
interface Needs {
  readonly into: Into;
  readonly plans: PlanInto | null;
  readonly today: string;
  /** The record type of the items. */
  readonly itemType: string;
  /** The names of the suppliers a row knows. */
  readonly suppliers: ReadonlyMap<string, string>;
  /** What a proposal is worked out from, by item. */
  readonly rows: ReadonlyMap<string, BuyingRow>;
  readonly made: MadePage | null;
  readonly making: Extract<MadePlanRead, { makes: unknown }>['makes'];
  /** Items nobody looked at, though they may have to be ordered. */
  readonly leftOut: readonly {
    readonly itemId: string;
    readonly item: string;
    readonly why: string;
  }[];
  /** DEMAND-1: the same rows if other numbers were expected: the same stock,
   * orders and parts lists, worked out once more and read once. */
  readonly expecting: (
    expected: ReadonlyMap<string, ExpectedOfItem>,
  ) => ReadonlyMap<string, BuyingRow> | { readonly refused: string };
  /** DEMAND-1: items of which no quantity is known, and why: not counted in
   * their own unit, or expected and not kept in stock. `rows` and `expected`
   * are those of one plan; without `expected`, the real numbers. */
  readonly unknown: (
    rows: ReadonlyMap<string, BuyingRow>,
    expected?: ReadonlyMap<string, ExpectedOfItem>,
  ) => ReadonlyMap<string, { readonly item: Named; readonly why: string }>;
}
type Named = Pick<BuyingItem, 'sku' | 'name' | 'unit'>;
type NeedsRead = Needs | { readonly refused: string } | 'withheld' | null;

type StockItem = BuyingItem & {
  readonly stocked: boolean;
  /** Open orders ask for more than there will be. */
  readonly short: boolean;
};

const QUANTITY = /^\d{1,20}(?:\.\d{1,9})?$/u;
const PRICE = /^\d{1,15}(?:\.\d{1,18})?$/u;
const DAY = /^\d{4}-\d{2}-\d{2}$/u;
/** Drafts of one kind that one press can make: one for each ticked row. */
const MOST_DRAFTS = 50;
const WITHHELD =
  'You may not read all of the orders and records this is worked out from, so it would leave something out. Ask an owner of the business.';
const titleOf = ({ sku, name }: Pick<Named, 'sku' | 'name'>) =>
  sku ? `${sku} · ${name}` : name;
/** DEMAND-1: of what is not kept in stock nothing is ordered, and nothing of
 * what it is made of: somebody who expects it is told so. */
const notKeptWords = (name: string) =>
  `${name} is expected but not kept in stock, so nothing is ordered for it here, nor for what it is made of. Keep it in stock, or say what is expected of its parts.`;
const isExpected = (expected: ExpectedOfItem | undefined) =>
  expected?.times.some((one) => exactUnits(one.likely) > 0n) === true;
const days = (day: string, more: number) =>
  new Date(Date.parse(day) + more * 86_400_000).toISOString().slice(0, 10);
const counted = (row: Pick<BuyingItem, 'unit'>, quantity: string) =>
  `${quantity}${row.unit ? ` ${row.unit}` : ''}`;
/** A line of an order, in its own unit and in the item's. */
const ownCount = (row: BuyingRow, line: CountedLine) =>
  line.unit === null
    ? lineCount(line, row.unit)
    : `${lineCount(line, line.unit)} (${counted(row, line.counted)})`;
/** What is proposed where it is ordered from this supplier. */
const proposedFrom = (row: BuyingRow, supplierId: string | null) =>
  inSizes(row.needed, sizesOf(row.facts, supplierId || null));
/** BUY-ENOUGH-1: that a quantity is less than it is sold or made in: said,
 * never refused. */
const beside = (
  row: BuyingRow,
  quantity: string,
  supplierId: string | null,
): string[] => {
  const said = besideSizes(quantity, sizesOf(row.facts, supplierId), row.unit);
  return said === null
    ? []
    : [`${counted(row, quantity)} is ordered, but ${said}.`];
};
const knownSuppliers = (facts: BuyingFacts) => [
  ...new Set([
    ...(facts.preferredSupplierId ? [facts.preferredSupplierId] : []),
    ...facts.suppliers.map(({ supplierId }) => supplierId),
  ]),
];

/** Once for one page: its rows, its boxes and what they start with. */
const kept = new WeakMap<RequestRuntimeView, Map<string, Promise<NeedsRead>>>();

/**
 * The one reader of whole lists: every row a stock list's view keeps, or of
 * these items those it keeps, with that list's own figures. LIST-SPEED-1: which
 * rows a view keeps is the dear part of a read, so a list comes in portions of
 * `LIST_PORTION`, never page by page, and a company of any size is read whole.
 * BATCH-291: all portions see one snapshot. A row that comes, goes or moves
 * between two of them would else be missing, or stand twice, without a word.
 */
export async function listRows(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  local: string,
  viewLocal: string,
  company: string,
  {
    itemIds,
    portion = LIST_PORTION,
  }: { readonly itemIds?: readonly string[]; readonly portion?: number } = {},
): Promise<
  | {
      readonly namespace: string;
      readonly rows: readonly SemanticRecordDto[];
      readonly total: number;
    }
  | undefined
> {
  const surface = (
    view.projections.surface.payload as unknown as {
      readonly surfaces: readonly {
        readonly surfaceId: string;
        readonly dataSourceQueryId?: string;
        readonly list?: SurfaceList;
      }[];
    }
  ).surfaces.find(({ surfaceId }) => surfaceId.endsWith(`:surface.${local}`));
  const kept = surface?.list?.views.find(({ viewId }) =>
    viewId.endsWith(viewLocal),
  );
  const query =
    surface?.dataSourceQueryId === undefined
      ? undefined
      : registeredSemanticQueryFromPinnedView(view, surface.dataSourceQueryId);
  if (!surface?.list || !kept || !query) return undefined;
  const figures = figuresArgument(surface.list, kept.band);
  const scope = query.legalEntityScope;
  const ask = async (cursor: string | null, recordIds?: readonly string[]) =>
    requireSharedListResult<SemanticRecordDto>(
      await queries.invoke(
        view,
        {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: query.queryId,
          arguments: {
            includeArchived: false,
            list: {
              cursor,
              ...(figures && { figures }),
              ...(recordIds && { recordIds }),
              matchMode: 'substring',
              pageSize: portion,
              relationLabels: [],
              schemaVersion: SHARED_LIST_QUERY_VERSION,
              search: '',
              sort: [],
            },
            ...(scope && { [scope.operand.parameterId]: company }),
          } as never,
        },
        { listPortions: true },
      ),
    );
  // Without items named, the whole list is one part.
  const parts: (readonly string[] | undefined)[] = itemIds
    ? Array.from({ length: Math.ceil(itemIds.length / portion) }, (_, at) =>
        itemIds.slice(at * portion, (at + 1) * portion),
      )
    : [undefined];
  return joinOrOpenReadSnapshot(pool, async () => {
    const rows: SemanticRecordDto[] = [];
    let total = 0;
    for (const recordIds of parts) {
      for (let cursor: string | null = null, first = true; ; first = false) {
        const read: Awaited<ReturnType<typeof ask>> = await ask(
          cursor,
          recordIds,
        );
        rows.push(...read.records);
        if (first) total += read.listCoverage.totalCount;
        cursor = read.listCoverage.nextCursor;
        if (!cursor || !read.records.length) break;
      }
    }
    return { namespace: surface.surfaceId.split(':')[0]!, rows, total };
  });
}

export function buyingNeeds(
  pool: Pool,
  orders: Orders,
  queries: SemanticQueryGateway,
  operations: Pick<SemanticOperationGateway, 'previewTaskEligibility'>,
) {
  /** Of a stock list's view, all that it keeps or those of these items. */
  const itemsOf = async (
    view: RequestRuntimeView,
    local: Parameters<typeof buyingItem>[1],
    viewLocal: string,
    company: string,
    itemIds?: readonly string[],
  ): Promise<readonly StockItem[]> => {
    const found = await listRows(
      pool,
      queries,
      view,
      local,
      viewLocal,
      company,
      { ...(itemIds && { itemIds }) },
    );
    return (found?.rows ?? []).flatMap((record) => {
      const { namespace } = found!;
      const item = record.archived
        ? null
        : buyingItem(record, local, namespace);
      const status = record.values[`${namespace}:list_figure.${local}_status`];
      const is = (band: string) =>
        status === `${namespace}:list_band.${local}_${band}`;
      return item
        ? [{ ...item, stocked: !is('not_stocked'), short: is('shortage') }]
        : [];
    });
  };

  const read = async (
    view: RequestRuntimeView,
    company: string,
    planning: boolean,
    /** Items looked at as well, though nothing calls for them yet. */
    also: readonly string[] = [],
  ): Promise<NeedsRead> => {
    const into = await orders.into(view);
    if (!into) return null;
    const counts = countsNeed(into.enough) || into.expects;
    // Where the design plans what is made and says what is enough, what must be
    // ordered is read off the same plan: jobs count as on the way, their parts
    // as needed, and the two lists say one number of one item.
    const plans = planning || counts ? await orders.plans(view) : null;
    if (planning && !plans) return null;
    const items = new Map<string, StockItem>();
    const add = (found: readonly StockItem[]) => {
      for (const item of found)
        if (!items.has(item.itemId)) items.set(item.itemId, item);
    };
    if (!planning)
      add(await itemsOf(view, BUYING_ORDER_LIST, '_to_buy', company));
    const listed = new Set(items.keys());
    const stock = await itemsOf(
      view,
      SHORT_ITEM_LIST,
      plans ? '_all' : '_shortage',
      company,
    );
    add(stock);
    for (const { itemId, short } of stock) if (short) listed.add(itemId);
    // BUY-ENOUGH-1: an item that is used or kept spare can be short though no
    // list says so; its own figures are read as well.
    const enough =
      into.enough || into.expects ? await orders.enough(view, company) : null;
    if (enough === 'withheld') return 'withheld';
    const notKept: StockItem[] = [];
    if (enough && !plans && counts) {
      const more = await itemsOf(
        view,
        SHORT_ITEM_LIST,
        '_all',
        company,
        [...new Set([...enough.itemIds, ...also])].filter(
          (id) => !items.has(id),
        ),
      );
      add(more.filter(({ stocked }) => stocked));
      notKept.push(...more.filter(({ stocked }) => !stocked));
    }
    const units = new Map(
      [...items.values()].map((one) => [one.itemId, one.unit]),
    );
    const facts = await orders.read(
      view,
      company,
      [...units].map(([itemId, unit]) => ({ itemId, unit })),
      enough,
    );
    if (facts === 'withheld') return 'withheld';
    const uncounted = planning
      ? []
      : facts.leftOut.map(({ itemId, item, lines }) => ({
          itemId,
          item,
          why: `Not looked at here, though it may have to be ordered: ${uncountedWords(lines)} cannot be counted in its own unit.`,
        }));
    const leftOut = [
      ...uncounted,
      ...(planning || !enough
        ? []
        : [
            ...notKept,
            ...[...items.values()].filter(
              ({ itemId, stocked }) => !stocked && !listed.has(itemId),
            ),
          ].flatMap((one) =>
            isExpected(enough.of(one.itemId).expected) &&
            !uncounted.some(({ itemId }) => itemId === one.itemId)
              ? [
                  {
                    itemId: one.itemId,
                    item: titleOf(one),
                    why: notKeptWords(one.name),
                  },
                ]
              : [],
          )),
    ];
    const unknown: Needs['unknown'] = (rows, expected) => {
      const found = new Map<string, { item: Named; why: string }>();
      for (const item of [...items.values(), ...notKept]) {
        const { itemId } = item;
        const row = rows.get(itemId);
        const one = facts.facts.get(itemId);
        const { unclear = null, missing = '0' } = row?.enough ?? {};
        const why = !item.stocked
          ? isExpected(
              expected ? expected.get(itemId) : enough?.of(itemId).expected,
            )
            ? notKeptWords(item.name)
            : null
          : ((row ?? one) && notProposed(row ?? buyingRow(item, one!))) ||
            (unclear?.kind === 'lists' && missing !== '0'
              ? unclearWords({ plan: row!.enough!, item })
              : null);
        if (why) found.set(itemId, { item, why });
      }
      for (const { itemId, item, why } of uncounted)
        found.set(itemId, { item: { sku: '', name: item, unit: '' }, why });
      return found;
    };
    const expectingIn = (
      expected: ReadonlyMap<string, ExpectedOfItem>,
    ): typeof facts.facts =>
      new Map(
        [...facts.facts].map(([itemId, one]) => [
          itemId,
          one.enough
            ? {
                ...one,
                enough: { ...one.enough, expected: expected.get(itemId) },
              }
            : one,
        ]),
      );
    const about = (
      rows: ReadonlyMap<string, BuyingRow>,
      expecting: Needs['expecting'],
    ) =>
      namesOf(
        view,
        into.supplierEntityId,
        [...rows.values()].flatMap((one) => knownSuppliers(one.facts)),
        company,
      ).then((suppliers) => ({
        into,
        plans: planning ? plans : null,
        today: facts.today,
        itemType: into.itemEntityId,
        suppliers,
        rows,
        leftOut,
        expecting,
        unknown,
      }));
    let made: MadePage | null = null;
    let making: Needs['making'] = [];
    if (plans) {
      const plan = await orders.plan(view, company, units);
      if (plan === 'withheld') return 'withheld';
      const real = await orders.real(view, company, units);
      const pageOf = (known: typeof facts.facts) =>
        madePage(items, known, plan, plans, counts, real);
      const page = pageOf(facts.facts);
      if ('refused' in page) return page;
      made = page;
      if ('makes' in plan) making = plan.makes;
      const plannedRows = (one: MadePage) =>
        new Map(
          [...one.rows].map(([itemId, row]) => [itemId, plannedRow(row, one)]),
        );
      if (planning)
        return {
          ...(await about(plannedRows(page), (expected) => {
            const other = pageOf(expectingIn(expected));
            return 'refused' in other ? other : plannedRows(other);
          })),
          made,
          making,
        };
    }
    const needs =
      counts && !made ? await orders.promised(view, company, units) : null;
    if (needs === 'withheld') return 'withheld';
    if (needs && 'refused' in needs) return needs;
    const real = needs && (await orders.real(view, company, units));
    const missingIn = (known: typeof facts.facts) =>
      needs && enoughRows(items, known, needs, real);
    const rowsOf = (known: typeof facts.facts) => {
      const missing = missingIn(known);
      return new Map(
        [...items.values()].flatMap((item) => {
          const { itemId } = item;
          const row = buyingRow(
            item,
            known.get(itemId)!,
            made ? made.rows.get(itemId)?.plan : missing?.get(itemId),
            !counts && listed.has(itemId),
          );
          // Enough of it is there: it is on no list, and not on this one.
          return listed.has(itemId) ||
            (item.stocked && (row.needed !== '0' || notProposed(row) !== null))
            ? [[itemId, row] as const]
            : [];
        }),
      );
    };
    return {
      ...(await about(rowsOf(facts.facts), (expected) =>
        rowsOf(expectingIn(expected)),
      )),
      made: null,
      making: [],
    };
  };
  /** The same rows, with the last price of the supplier each is bought from:
   * what they need, and the mark of what was read, stay those of the rows. */
  const withPrices = async (
    view: RequestRuntimeView,
    company: string,
    { rows }: Needs,
    priceOf: ReadonlyMap<string, string>,
  ): Promise<ReadonlyMap<string, BuyingRow>> => {
    const asked = [...priceOf].flatMap(([itemId, supplierId]) => {
      const row = rows.get(itemId);
      return row ? [{ itemId, unit: row.unit, priceOf: supplierId }] : [];
    });
    if (!asked.length) return rows;
    const known = await orders.read(view, company, asked);
    if (known === 'withheld') throw new TickRefusal(WITHHELD);
    return new Map(
      [...rows].map(([itemId, row]) => {
        const facts = known.facts.get(itemId);
        return [
          itemId,
          facts
            ? { ...row, facts: { ...row.facts, suppliers: facts.suppliers } }
            : row,
        ];
      }),
    );
  };
  const readOnce = (
    view: RequestRuntimeView,
    company: string,
    planning: boolean,
  ) => {
    const own = kept.get(view) ?? new Map<string, Promise<NeedsRead>>();
    kept.set(view, own);
    const key = `${company} ${String(planning)}`;
    const found = own.get(key) ?? read(view, company, planning);
    own.set(key, found);
    return found;
  };

  /** The names a person may choose from: one page of them, by name. */
  const choicesOf = async (
    view: RequestRuntimeView,
    entityId: string,
    company: string,
  ): Promise<{
    readonly list: readonly { readonly id: string; readonly label: string }[];
    readonly more: boolean;
  }> => {
    const query = registeredSemanticQueryFromPinnedView(
      view,
      queryOf(entityId),
    );
    const title = recordLabelFields(view as never, entityId).title;
    if (query?.queryType !== 'list' || !title) return { list: [], more: false };
    const scope = query.legalEntityScope;
    return queries
      .invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: {
          includeArchived: false,
          list: {
            cursor: null,
            matchMode: 'substring',
            pageSize: query.maximumResultCount,
            relationLabels: [],
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            search: '',
            sort: [],
          },
          ...(scope && {
            [scope.operand.parameterId]:
              scope.cardinality === 'exactlyOne' ? company : [company],
          }),
        } as never,
      })
      .then(
        (result) => {
          const { records, listCoverage } =
            requireSharedListResult<SemanticRecordDto>(result);
          return {
            more: listCoverage.hasMore,
            list: records
              .flatMap((record) => {
                const label =
                  record.displayValues?.[title] ?? record.values[title];
                return typeof label === 'string' &&
                  label.trim() &&
                  !record.withheldFieldIds?.includes(title)
                  ? [{ id: record.recordId, label: label.trim() }]
                  : [];
              })
              .sort((a, b) => a.label.localeCompare(b.label)),
          };
        },
        // Not for this person is the same as none.
        () => ({ list: [], more: false }),
      );
  };
  /** What records are called, as this person may read them. */
  const namesOf = async (
    view: RequestRuntimeView,
    entityId: string,
    ids: readonly string[],
    company: string,
  ): Promise<ReadonlyMap<string, string>> => {
    const query = registeredSemanticQueryFromPinnedView(view, getOf(entityId));
    const title = recordLabelFields(view as never, entityId).title;
    const found = new Map<string, string>();
    if (!query || !title) return found;
    const scope = query.legalEntityScope;
    for (const recordId of new Set(ids)) {
      const record = await queries
        .invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: query.queryId,
          arguments: {
            recordId,
            ...(scope && {
              [scope.operand.parameterId]:
                scope.cardinality === 'exactlyOne' ? company : [company],
            }),
          },
        })
        .then(
          ({ records }) => records[0],
          () => undefined,
        );
      const label = record?.displayValues?.[title] ?? record?.values[title];
      if (
        typeof label === 'string' &&
        label.trim() &&
        !record!.archived &&
        !record!.withheldFieldIds?.includes(title)
      )
        found.set(recordId, label.trim());
    }
    return found;
  };

  const pastOf = (row: BuyingRow, supplierId: string) =>
    row.facts.suppliers.find((one) => one.supplierId === supplierId);

  /** What each line starts with: the price the supplier asks for so many, where
   * the order's price starts from that; else that of the last order. */
  const pricesOf = async (
    view: RequestRuntimeView,
    company: string,
    asks: readonly {
      readonly row: BuyingRow;
      readonly supplierId: string;
      readonly currency: string;
      readonly quantity: string;
    }[],
  ): Promise<
    readonly {
      readonly price: string;
      readonly note: string;
      readonly currency: string;
    }[]
  > => {
    const found =
      asks.length && asks.every(({ quantity }) => QUANTITY.test(quantity))
        ? await orders.asked(
            view,
            company,
            asks.map(({ row, supplierId, currency, quantity }) => ({
              itemId: row.itemId,
              supplierId,
              currency,
              quantity,
            })),
          )
        : null;
    return asks.map(({ row, supplierId, currency }, index) => {
      const one = found?.[index];
      if (one)
        return {
          price: one.price ?? '',
          note: one.note,
          currency: one.currency,
        };
      const past = pastOf(row, supplierId);
      if (!past?.last) return { price: '', note: noPriceWords(past), currency };
      const { last } = past;
      const said = `${last.currency ? `${last.currency} ` : ''}${moneyText(last.price)}${last.madeOn ? ` on ${last.madeOn}` : ''}, ${last.order}`;
      return last.currency !== null && last.currency !== currency
        ? { price: '', note: `Last ${said}: another currency`, currency }
        : { price: last.price, note: `Last ${said}`, currency };
    });
  };
  /** One order has one currency: what the supplier was last ordered from in. */
  const usualOf = (
    lines: readonly { readonly row: BuyingRow; readonly supplierId: string }[],
  ) => {
    const usual = new Map<string, string>();
    for (const { row, supplierId } of lines) {
      const currency = pastOf(row, supplierId)?.currency;
      if (currency && !usual.has(supplierId)) usual.set(supplierId, currency);
    }
    return usual;
  };
  /** The price each line would start from, in their order, with its last price
   * read. */
  const startPrices = async (
    view: RequestRuntimeView,
    company: string,
    needs: Needs,
    lines: readonly { readonly row: BuyingRow; readonly supplierId: string }[],
  ) => {
    if (!lines.length || !(needs.into.priced || needs.into.currency)) return [];
    const known = await withPrices(
      view,
      company,
      needs,
      new Map(lines.map(({ row, supplierId }) => [row.itemId, supplierId])),
    );
    const usual = usualOf(lines);
    return pricesOf(
      view,
      company,
      lines.map(({ row, supplierId }) => ({
        row: known.get(row.itemId) ?? row,
        supplierId,
        currency: usual.get(supplierId) ?? '',
        quantity: row.proposed,
      })),
    );
  };

  const isMade = (needs: Needs, itemId: string) =>
    needs.made?.rows.get(itemId)?.plan.act === 'make';
  /** Why nothing is drafted for an item, or null. */
  const nothing = (needs: Needs, itemId: string): string | null => {
    const row = needs.rows.get(itemId);
    const planned = needs.made?.rows.get(itemId);
    if (planned?.plan.unclear) return unclearWords(planned);
    // One that cannot be counted may well be short: that is never denied.
    if (!row)
      return (
        needs.leftOut.find((one) => one.itemId === itemId)?.why ??
        'Nothing more has to be ordered or made of it.'
      );
    return (
      (planned ? null : notProposed(row)) ??
      (row.proposed === '0'
        ? 'Nothing more has to be ordered or made of it.'
        : null)
    );
  };
  const eligible = async (
    view: RequestRuntimeView,
    company: string,
    operationIds: readonly string[],
  ) =>
    (await operations.previewTaskEligibility(
      view as Parameters<typeof operations.previewTaskEligibility>[0],
      operationIds,
      company,
    )) === 'eligible';

  // ---- The two lists ---------------------------------------------------------
  const listOf = (needs: Needs): Rows =>
    needs.made
      ? [...needs.made.rows.entries()].map(([itemId, row]) => {
          const { plan, item } = row;
          const making = needs.making.filter((one) => one.itemId === itemId);
          return {
            rowId: itemId,
            values: {
              [TO_MAKE.item]: `${needs.itemType} ${itemId}`,
              [TO_MAKE.title]: itemName(row),
              [TO_MAKE.unit]: item.unit || null,
              [TO_MAKE.act]: TO_MAKE_ACTS[plan.act],
              [TO_MAKE.missing]: plan.unclear ? null : plan.missing,
              [TO_MAKE.needed]: plan.needed,
              [TO_MAKE.onHand]: plan.onHand,
              [TO_MAKE.promised]: plan.promised,
              [TO_MAKE.onTheWay]: plan.onTheWay,
              [TO_MAKE.making]:
                making
                  .map(
                    (one) =>
                      `${one.left} on ${one.name}${one.draft ? ' (draft)' : ''}`,
                  )
                  .join('; ') || null,
              [TO_MAKE.drafted]: plan.drafted,
              [TO_MAKE.by]: latestWords(row, needs.today),
              [TO_MAKE.day]: plan.latest,
              [TO_MAKE.proposed]: plan.unclear ? null : plan.proposed,
              [TO_MAKE.used]: plan.sum?.used ?? null,
              [TO_MAKE.spare]: plan.sum?.spare ?? null,
              [TO_MAKE.how]:
                howLines(needs.rows.get(itemId)!, plan.act === 'make').join(
                  ' ',
                ) || null,
              [TO_MAKE.why]: unclearWords(row) || null,
              [TO_MAKE.can]: String(nothing(needs, itemId) === null),
            },
          };
        })
      : [
          ...[...needs.rows.values()].map((row) => ({
            rowId: row.itemId,
            values: {
              [TO_ORDER.item]: `${needs.itemType} ${row.itemId}`,
              [TO_ORDER.title]: titleOf(row),
              [TO_ORDER.unit]: row.unit || null,
              [TO_ORDER.need]: notProposed(row) ? null : row.proposed,
              [TO_ORDER.there]: row.projected,
              [TO_ORDER.usable]: row.usable,
              [TO_ORDER.onOrder]: row.onOrder,
              [TO_ORDER.promised]: row.promised,
              [TO_ORDER.minimum]: row.minimum,
              [TO_ORDER.upTo]: row.upTo,
              [TO_ORDER.used]: row.enough?.sum?.used ?? null,
              [TO_ORDER.spare]: row.enough?.sum?.spare ?? null,
              [TO_ORDER.how]: howLines(row).join(' ') || null,
              [TO_ORDER.drafted]:
                row.facts.drafts
                  .map((one) => `${ownCount(row, one)} on ${one.order}`)
                  .join('; ') || null,
              [TO_ORDER.supplier]:
                (row.supplierId && needs.suppliers.get(row.supplierId)) || null,
              [TO_ORDER.why]:
                [
                  notProposed(row),
                  madeHereToo(row),
                  row.facts.openInOther.length
                    ? `On order: ${row.facts.openInOther
                        .map((one) => `${ownCount(row, one)} on ${one.order}`)
                        .join(', ')}`
                    : null,
                  row.proposed === '0' && !notProposed(row)
                    ? 'At its minimum, or a draft covers it'
                    : null,
                ]
                  .filter(Boolean)
                  .join('. ') || null,
              [TO_ORDER.can]: String(nothing(needs, row.itemId) === null),
            },
          })),
          ...needs.leftOut.map(({ itemId, item, why }) => ({
            rowId: itemId,
            values: {
              [TO_ORDER.item]: `${needs.itemType} ${itemId}`,
              [TO_ORDER.title]: item,
              [TO_ORDER.why]: why,
              [TO_ORDER.can]: 'false',
            },
          })),
        ];
  // ---- What a row starts with ------------------------------------------------
  const oneOf = async (
    view: RequestRuntimeView,
    company: string | null,
    planning: boolean,
  ): Promise<Needs> => {
    const needs = company ? await readOnce(view, company, planning) : null;
    return usable(needs);
  };
  const usable = (needs: NeedsRead): Needs => {
    if (needs === null)
      throw new TickRefusal('This kind of draft cannot be made any more.');
    if (needs === 'withheld') throw new TickRefusal(WITHHELD);
    if ('refused' in needs) throw new TickRefusal(needs.refused);
    return needs;
  };
  const placesOf = async (
    view: RequestRuntimeView,
    company: string,
    entityId: string | null,
  ) => (entityId ? (await choicesOf(view, entityId, company)).list : []);
  const only = (places: readonly { readonly id: string }[]) =>
    places.length === 1 ? places[0]!.id : '';

  const half = (planning: boolean): TickedHalf => {
    type Asked = Pick<TickRun, 'view' | 'company' | 'action'>;
    type Asking = readonly Pick<TickedRow, 'entityId' | 'recordId'>[];
    const starts = async (
      { view, company }: Asked,
      rows: Asking,
    ): Promise<ReadonlyMap<string, TickStart | TickRefusal>> => {
      let needs: Needs;
      try {
        needs = await oneOf(view, company, planning);
      } catch (error) {
        if (!(error instanceof TickRefusal)) throw error;
        return new Map(rows.map(({ recordId }) => [recordId, error]));
      }
      const { into, plans } = needs;
      const bought = rows.flatMap(({ recordId }) => {
        const row = needs.rows.get(recordId);
        const supplierId = row?.supplierId;
        return row &&
          supplierId &&
          needs.suppliers.has(supplierId) &&
          !isMade(needs, recordId) &&
          nothing(needs, recordId) === null
          ? [{ row, supplierId }]
          : [];
      });
      const startsAt = await startPrices(view, company!, needs, bought);
      const prices = new Map(
        startsAt.map((one, at) => [bought[at]!.row.itemId, one] as const),
      );
      const suppliers = await choicesOf(view, into.supplierEntityId, company!);
      const places = await placesOf(view, company!, into.placeEntityId);
      const workPlaces = plans
        ? plans.placeEntityId === into.placeEntityId
          ? places
          : await placesOf(view, company!, plans.placeEntityId)
        : [];
      const buys = rows.some(({ recordId }) => !isMade(needs, recordId));
      const makes = rows.some(({ recordId }) => isMade(needs, recordId));
      // What no row of this press asks for is asked nowhere.
      const general = [
        ...(into.placeEntityId && buys ? [] : ['place']),
        ...(into.expected && buys ? [] : ['expected']),
        ...(plans?.placeEntityId && makes ? [] : ['madeAt']),
      ];
      const found = new Map<string, TickStart | TickRefusal>();
      for (const { recordId } of rows) {
        const why = nothing(needs, recordId);
        const row = needs.rows.get(recordId);
        if (why !== null || !row) {
          found.set(recordId, new TickRefusal(why ?? 'It is not here now.'));
          continue;
        }
        if (isMade(needs, recordId)) {
          const planned = needs.made!.rows.get(recordId)!;
          found.set(recordId, {
            starts: {
              quantity: roundedUp(planned.plan.proposed, plans!.quantityPlaces),
              madeAt: only(workPlaces),
            },
            choices: { madeAt: workPlaces },
            hides: [...general, 'supplier', 'price', 'currency'],
            facts: [
              `Made here: ${counted(row, planned.plan.missing)} missing.`,
              ...howLines(row, true),
              ...(planned.plan.neededBy
                ? [`Needed by ${planned.plan.neededBy}.`]
                : []),
              ...(plans!.due ? dueWords(planned) : []),
            ],
          });
          continue;
        }
        const known = knownSuppliers(row.facts).flatMap((id) => {
          const label = needs.suppliers.get(id);
          return label === undefined ? [] : [{ id, label }];
        });
        const supplier = known.some(({ id }) => id === row.supplierId)
          ? row.supplierId!
          : '';
        const past = supplier ? pastOf(row, supplier) : undefined;
        const price = prices.get(recordId);
        found.set(recordId, {
          starts: {
            supplier,
            quantity: row.proposed,
            // Both follow the supplier and the quantity, and are worked out again
            // for the review, unless a person types over them.
            price: price?.price ?? '',
            currency: price?.currency ?? '',
            place:
              past?.placeId && places.some(({ id }) => id === past.placeId)
                ? past.placeId
                : only(places),
          },
          choices: {
            supplier: [
              ...known,
              ...suppliers.list.filter(
                ({ id }) => !known.some((one) => one.id === id),
              ),
            ],
            place: places,
          },
          hides: [
            ...general,
            ...(into.priced ? [] : ['price']),
            ...(into.currency ? [] : ['currency']),
          ],
          facts: [
            `${counted(row, row.projected)} will be there (${row.usable} usable, ${row.onOrder} on order, ${row.making === '0' ? '' : `${row.making} being made, `}${row.promised} promised).`,
            ...howLines(row),
            ...[madeHereToo(row)].flatMap((one) => (one ? [`${one}.`] : [])),
            ...(into.priced && supplier && price ? [`${price.note}.`] : []),
            ...(suppliers.more
              ? [
                  `Only the first ${String(suppliers.list.length)} names can be chosen as a supplier. For another one, make it the preferred supplier of the item.`,
                ]
              : []),
          ],
        });
      }
      return found;
    };

    /** The drafts of a press, worked out from what stands now. */
    interface Drafts {
      readonly company: string;
      readonly marks: ReadonlyMap<string, string>;
      readonly orders: readonly OrderToMake[];
      readonly works: readonly WorkToMake[];
      readonly results: readonly TickResult[];
      readonly orderEntityId: string;
      readonly workEntityId: string | null;
    }
    const prepare = async (run: TickRun): Promise<Drafts> => {
      const { view, company, action, rows, answers } = run;
      if (!company)
        throw new SemanticOperationPolicyDeniedError(
          action.operationId,
          view as never,
        );
      const own = (row: TickedRow | null, id: string): string => {
        const ask = action.asks.find((one) => one.own?.id === id);
        const value =
          ask &&
          (ask.per === 'row' ? row?.answers : answers.once)?.[ask.fieldId];
        return typeof value === 'string' ? value.trim() : '';
      };
      const chosen = new Map(
        rows.flatMap((row) => {
          const id = own(row, 'supplier');
          return id ? [[row.recordId, id] as const] : [];
        }),
      );
      // The price of the supplier each row is ordered from, which is known only
      // once its facts are.
      const first = usable(await read(view, company, planning));
      const left = rows.filter(({ recordId }) => nothing(first, recordId));
      if (left.length) throw new TickRowsLeft(left.map((row) => row.recordId));
      const priceOf = new Map(
        rows.flatMap(({ recordId }) => {
          const id =
            chosen.get(recordId) ?? first.rows.get(recordId)?.supplierId;
          return id ? [[recordId, id] as const] : [];
        }),
      );
      const needs: Needs = {
        ...first,
        rows: await withPrices(view, company, first, priceOf),
      };
      const { into, plans } = needs;
      const refuse = (row: BuyingRow, sentence: string): never => {
        throw new TickRefusal(`${row.name}: ${sentence}`);
      };
      const results: TickResult[] = [];

      // ---- What is made here
      const works: WorkToMake[] = [];
      const made = rows.filter(({ recordId }) => isMade(needs, recordId));
      const workPlaces = made.length
        ? await placesOf(view, company, plans!.placeEntityId)
        : [];
      for (const ticked of made) {
        const row = needs.rows.get(ticked.recordId)!;
        const planned = needs.made!.rows.get(ticked.recordId)!;
        const quantity =
          own(ticked, 'quantity') ||
          roundedUp(planned.plan.proposed, plans!.quantityPlaces);
        const [, fraction = ''] = quantity.split('.');
        if (
          !QUANTITY.test(quantity) ||
          exactUnits(quantity) === 0n ||
          fraction.replace(/0+$/u, '').length > plans!.quantityPlaces
        )
          refuse(
            row,
            `type how many to make, ${plans!.quantityPlaces ? `with at most ${String(plans!.quantityPlaces)} places after the point` : 'as a whole number'}, or take it off.`,
          );
        const placeId = own(ticked, 'madeAt') || only(workPlaces);
        if (
          plans!.placeEntityId &&
          !workPlaces.some(({ id }) => id === placeId)
        )
          refuse(row, 'choose the place where it is made.');
        const work: WorkToMake = {
          itemId: row.itemId,
          name: `${row.name.slice(0, 200)} ${needs.today}`,
          quantity: exactDecimal(exactUnits(quantity)),
          due: plans!.due ? planned.plan.due : null,
          placeId: plans!.placeEntityId ? placeId : null,
          listId: planned.plan.listId!,
          parts: needs.made!.parts(planned.plan.listId!, quantity),
        };
        works.push(work);
        results.push({
          recordIds: [row.itemId],
          summary: `Make ${counted(row, work.quantity)}: a draft “${work.name}”${work.due ? `, needed by ${work.due}` : ''}.`,
          columns: ['Part', 'Quantity'],
          rows: work.parts.map((part) => [
            part.item,
            `${part.quantity}${part.unit ? ` ${part.unit}` : ''}`,
          ]),
          said: [
            ...(work.parts.length
              ? []
              : ['Its parts list has no lines, so the draft gets none.']),
            ...(plans!.due ? dueWords(planned) : []),
            ...beside(row, work.quantity, null),
            ...(exactUnits(work.quantity) > exactUnits(planned.plan.proposed) &&
            own(ticked, 'quantity')
              ? [`Only ${counted(row, planned.plan.missing)} is missing now.`]
              : []),
          ],
          read: `${planBasis(planned, needs.made!)}|${row.facts.mark}`,
        });
      }

      // ---- What is bought
      const bought = rows
        .filter(({ recordId }) => !isMade(needs, recordId))
        .map((ticked) => {
          const row = needs.rows.get(ticked.recordId)!;
          const supplierId =
            chosen.get(ticked.recordId) ?? row.supplierId ?? '';
          const quantity =
            own(ticked, 'quantity') || proposedFrom(row, supplierId);
          if (!QUANTITY.test(quantity) || exactUnits(quantity) === 0n)
            refuse(
              row,
              'type how many, with a point for a part, or take it off.',
            );
          if (!WHOLE_ID.test(supplierId)) refuse(row, 'choose a supplier.');
          const currency = own(ticked, 'currency').toUpperCase();
          if (into.currency && currency && !/^[A-Z]{3}$/u.test(currency))
            refuse(
              row,
              'type its currency as three capital letters, for example CAD.',
            );
          return {
            row,
            ticked,
            supplierId,
            quantity,
            typedPrice: own(ticked, 'price'),
            typedCurrency: currency,
          };
        });
      const names = await namesOf(
        view,
        into.supplierEntityId,
        bought.map((one) => one.supplierId),
        company,
      );
      for (const { row, supplierId } of bought)
        if (!names.has(supplierId)) refuse(row, 'choose another supplier.');
      const usual = usualOf(bought);
      const prices = await pricesOf(
        view,
        company,
        bought.map(({ row, supplierId, quantity, typedCurrency }) => ({
          row,
          supplierId,
          quantity,
          currency: typedCurrency || (usual.get(supplierId) ?? ''),
        })),
      );
      const lines = bought.map((one, index) => {
        const asked = prices[index]!;
        const currency =
          one.typedCurrency || usual.get(one.supplierId) || asked.currency;
        const price = one.typedPrice || asked.price;
        if (into.currency && !/^[A-Z]{3}$/u.test(currency))
          refuse(
            one.row,
            'type its currency: none is known from an earlier order of this supplier.',
          );
        if (into.priced && !PRICE.test(price))
          refuse(one.row, `type the price of one. ${asked.note}.`);
        return {
          ...one,
          currency: into.currency ? currency : '',
          price,
          note: one.typedPrice ? 'Typed by you' : asked.note,
        };
      });
      const places = bought.length
        ? await placesOf(view, company, into.placeEntityId)
        : [];
      const expectedOnce = own(null, 'expected');
      if (
        expectedOnce &&
        (!DAY.test(expectedOnce) || Number.isNaN(Date.parse(expectedOnce)))
      )
        throw new TickRefusal(
          'Type the day it is expected as YYYY-MM-DD, or leave it empty.',
        );
      const toMake: OrderToMake[] = [];
      // What comes later than an item takes does not count as there for it. So
      // each has its own day: on its line, or on an order for each day. Nobody's
      // slower item then makes the next list order it again.
      const apart =
        into.expected &&
        !expectedOnce &&
        (countsNeed(into.enough) || into.expects);
      const ownDay = ({ row }: Pick<(typeof lines)[number], 'row'>) =>
        row.facts.leadTimeDays === null
          ? null
          : days(needs.today, row.facts.leadTimeDays);
      const buyer = (one: (typeof lines)[number]) =>
        `${one.supplierId} ${one.currency}`;
      const byBuyer = Map.groupBy(lines, buyer);
      const byDay = Map.groupBy(
        lines,
        (one) =>
          `${buyer(one)} ${apart && !into.expectedOnLine ? (ownDay(one) ?? '-') : ''}`,
      );
      for (const group of [...byDay.entries()]
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([, all]) => all)) {
        const { supplierId, currency } = group[0]!;
        const supplier = names.get(supplierId)!;
        const lead = group.map(({ row }) => row.facts.leadTimeDays);
        const several = byBuyer.get(buyer(group[0]!))!.length > group.length;
        const expected = !into.expected
          ? null
          : expectedOnce ||
            // Known only when it is known of every line: the slowest counts.
            (lead.every((one) => one !== null)
              ? days(needs.today, Math.max(...lead))
              : null);
        const placed = group
          .map(({ row }) => pastOf(row, supplierId)?.placeId)
          .find((id) => id && places.some((one) => one.id === id));
        const placeId = own(null, 'place') || placed || only(places);
        if (into.placeEntityId && !places.some(({ id }) => id === placeId))
          throw new TickRefusal(
            `${supplier}: choose where it is to be delivered.`,
          );
        const order: OrderToMake = {
          supplierId,
          // Two of one day would be called the same.
          name: `${supplier.slice(0, 190)} ${needs.today}${several ? `, ${expected === null ? 'no day known' : `for ${expected}`}` : ''}`,
          currency: into.currency ? currency : null,
          placeId: into.placeEntityId ? placeId : null,
          expected,
          lines: group.map(({ row, quantity, price }) => ({
            itemId: row.itemId,
            item: row.name.slice(0, 240),
            unit: row.unit,
            quantity: exactDecimal(exactUnits(quantity)),
            price: into.priced ? exactDecimal(exactUnits(price)) : null,
            expected: apart ? ownDay({ row }) : expected,
          })),
        };
        toMake.push(order);
        const amounts = order.lines.map((line) =>
          line.price === null
            ? null
            : orderLineAmount(line.quantity, line.price, into.amountByLine),
        );
        const cents = (amount: string) => BigInt(amount.replace('.', ''));
        const total = amounts.every((one) => one !== null)
          ? amounts.reduce((sum, one) => sum + cents(one), 0n)
          : null;
        const place = places.find(({ id }) => id === order.placeId)?.label;
        // Its lines may come on several days, each its own.
        const eachDay =
          apart && order.lines.some((line) => line.expected !== expected);
        results.push({
          recordIds: order.lines.map(({ itemId }) => itemId),
          of: { entityId: into.supplierEntityId, recordId: supplierId },
          summary: `A draft “${order.name}”${place ? `, to ${place}` : ''}${expected && !eachDay ? `, expected on ${expected}` : ''}.`,
          columns: [
            'Item',
            'Quantity',
            ...(eachDay ? ['Expected on'] : []),
            ...(into.priced ? ['Price of one', 'Where from', 'Amount'] : []),
          ],
          rows: order.lines.map((line, at) => [
            line.item,
            `${line.quantity}${line.unit ? ` ${line.unit}` : ''}`,
            ...(eachDay ? [line.expected ?? 'Not known'] : []),
            ...(into.priced
              ? [
                  moneyText(line.price!),
                  group[at]!.note,
                  `${currency ? `${currency} ` : ''}${moneyText(amounts[at]!)}`,
                ]
              : []),
          ]),
          said: [
            ...(several
              ? [
                  `${supplier} gets a draft for each day goods can be here, so that nothing is taken for late because of a slower item.`,
                ]
              : []),
            ...group.flatMap(({ row, ticked, quantity }) => [
              ...[madeHereToo(row)].flatMap((one) => (one ? [`${one}.`] : [])),
              ...beside(row, quantity, supplierId).map(
                (one) => `${row.name}: ${one}`,
              ),
              ...(own(ticked, 'quantity') &&
              exactUnits(own(ticked, 'quantity')) >
                exactUnits(proposedFrom(row, supplierId))
                ? [
                    `${row.name}: ${counted(row, proposedFrom(row, supplierId))} has to be ordered now.`,
                  ]
                : []),
            ]),
          ],
          ...(total !== null &&
            currency && {
              money: {
                currency,
                amount: `${String(total / 100n)}.${String(total % 100n).padStart(2, '0')}`,
              },
              parts: Object.fromEntries(
                order.lines.map((line, at) => [line.itemId, amounts[at]!]),
              ),
            }),
          read: group
            .map(
              ({ row }) =>
                `${row.itemId} ${row.proposed} ${howLines(row).join(' ')} ${row.facts.mark}`,
            )
            .join('|'),
        });
      }
      return {
        company,
        marks: new Map(
          rows.map(({ recordId }) => [
            recordId,
            needs.rows.get(recordId)!.facts.mark,
          ]),
        ),
        orders: toMake,
        works,
        results,
        orderEntityId: into.entityId,
        workEntityId: plans?.entityId ?? null,
      };
    };
    const partOf = (kind: 'order' | 'work', at: number) =>
      `${kind}-${String(at)}`;

    return {
      async operationIds(view, action, entityId) {
        const { operationIds = [] } =
          action.on.find((one) => one.entityId === entityId) ?? {};
        if (!operationIds.length || !(await orders.into(view))) return null;
        return operationIds.slice(0, 2);
      },
      // Whoever may make one of the two kinds of draft: each with its own right.
      async may({ view, company, action }) {
        const ids = action.on[0]?.operationIds ?? [];
        for (let at = 0; at < ids.length; at += 2)
          if (company && (await eligible(view, company, ids.slice(at, at + 2))))
            return true;
        return false;
      },
      async mine({ view, company, action }, rows) {
        const ids =
          action.on.find(({ entityId }) => entityId === rows[0]?.entityId)
            ?.operationIds ?? [];
        if (!company || !ids.length) return new Set();
        const orderRight = await eligible(view, company, ids.slice(-2));
        if (!planning)
          return new Set(orderRight ? rows.map((row) => row.recordId) : []);
        const workRight = await eligible(view, company, ids.slice(0, 2));
        if (orderRight && workRight)
          return new Set(rows.map((row) => row.recordId));
        const needs = await readOnce(view, company, planning);
        return new Set(
          needs === null || needs === 'withheld' || 'refused' in needs
            ? []
            : rows
                .filter(({ recordId }) =>
                  isMade(needs, recordId) ? workRight : orderRight,
                )
                .map((row) => row.recordId),
        );
      },
      starts,
      prepare,
      async before({ view, key }, standing) {
        const keys = (['work', 'order'] as const).flatMap((kind) =>
          Array.from({ length: MOST_DRAFTS }, (_, at) => ({
            kind,
            at,
            id: openedRecordKey(key, partOf(kind, at)),
          })),
        );
        const found = await standing(keys.map(({ id }) => id));
        if (!found.size) return null;
        const into = await orders.into(view);
        const plans = await orders.plans(view);
        return keys.flatMap(({ kind, at, id }) =>
          found.has(id)
            ? [
                {
                  entityId:
                    (kind === 'work' ? plans?.entityId : into?.entityId) ?? '',
                  recordId: openedRecordKey(key, `${partOf(kind, at)}-record`),
                },
              ]
            : [],
        );
      },
      async run({ view, key }, prepared) {
        const { company, marks, results, ...drafts } = prepared as Drafts;
        const press = await orders.make(
          view,
          company,
          key,
          marks,
          drafts.orders,
          drafts.works,
        );
        if (press.status === 'withheld') throw new TickRefusal(WITHHELD);
        if (press.status === 'changed') throw new TickFiguresChanged();
        const { works } = drafts;
        return results.map((result, at) => ({
          ...result,
          made:
            at < works.length
              ? {
                  entityId: drafts.workEntityId!,
                  recordId: press.works![at]!.recordId,
                }
              : {
                  entityId: drafts.orderEntityId,
                  recordId: press.orders[at - works.length]!.orderId,
                },
        }));
      },
    };
  };

  /** DEMAND-1: the real plan and each one that is only tried, side by side, by
   * the same arithmetic over the same reads. Nothing is ordered from it. */
  const whatIf = async (
    view: RequestRuntimeView,
    company: string,
    only: ReadonlySet<string> | null,
  ): Promise<EngineRelation> => {
    const plans = await orders.tried(view, company, only, MOST_TRIED);
    if (!plans) return { kind: 'rows', rows: [] };
    if (plans === 'tooMany') return { kind: 'tooMany' };
    const planning = (await orders.plans(view)) !== null;
    const needs = await read(
      view,
      company,
      planning,
      plans.flatMap(({ expected }) => [...expected.keys()]),
    );
    if (needs === null) return { kind: 'rows', rows: [] };
    if (needs === 'withheld') return { kind: 'rows', rows: [], partly: true };
    if ('refused' in needs) return { kind: 'refused', why: needs.refused };
    const asks = (row: BuyingRow) => row.proposed !== '0' && !notProposed(row);
    const askedIn = (rows: ReadonlyMap<string, BuyingRow>) =>
      new Map(
        [...rows].flatMap(([itemId, row]) =>
          asks(row) ? [[itemId, row] as const] : [],
        ),
      );
    const real = askedIn(needs.rows);
    const each: (readonly [TriedPlan, ReadonlyMap<string, BuyingRow>])[] = [];
    /** What the list has no quantity of, by plan, as “What to order” names it. */
    const unknown: ReturnType<Needs['unknown']>[] = [];
    for (const plan of plans) {
      const other = needs.expecting(plan.expected);
      if ('refused' in other)
        return { kind: 'refused', why: String(other.refused) };
      const tried = askedIn(other);
      each.push([plan, tried]);
      unknown.push(
        new Map(
          [
            ...needs.unknown(needs.rows),
            ...needs.unknown(other, plan.expected),
          ].filter(([itemId]) => !real.has(itemId) && !tried.has(itemId)),
        ),
      );
    }
    /** What rows would cost where they are bought: the price each starts with,
     * asked once for each quantity, whichever plans order it. */
    const costKey = ({ itemId, supplierId, proposed }: BuyingRow) =>
      `${itemId} ${String(supplierId)} ${proposed}`;
    const bought = new Map<string, { row: BuyingRow; supplierId: string }>();
    for (const rows of [real, ...each.map(([, tried]) => tried)])
      for (const row of rows.values())
        if (row.supplierId && row.enough?.act !== 'make')
          bought.set(costKey(row), { row, supplierId: row.supplierId });
    const lines = [...bought.values()];
    const prices = (await orders.pricesHidden(view, company))
      ? []
      : await startPrices(
          view,
          company,
          {
            ...needs,
            rows: new Map(lines.map(({ row }) => [row.itemId, row])),
          },
          lines,
        );
    const costs = new Map(
      lines.flatMap(({ row }, index) => {
        const price = prices[index];
        return price?.price && price.currency
          ? [
              [
                costKey(row),
                {
                  currency: price.currency,
                  amount: orderLineAmount(
                    row.proposed,
                    price.price,
                    needs.into.amountByLine,
                  ),
                },
              ] as const,
            ]
          : [];
      }),
    );
    const costOf = (row: BuyingRow | undefined) =>
      row && costs.get(costKey(row));
    const found: { rowId: string; values: Record<string, string | null> }[] =
      [];
    for (const [index, [plan, tried]] of each.entries()) {
      for (const [itemId, { item, why }] of unknown[index]!)
        found.push({
          rowId: `${plan.planId}.${itemId}`,
          values: {
            [WHAT_IF.plan]: `${plan.entityId} ${plan.planId}`,
            [WHAT_IF.name]: plan.name,
            [WHAT_IF.title]: titleOf(item),
            [WHAT_IF.unit]: item.unit || null,
            [WHAT_IF.why]: why,
          },
        });
      for (const itemId of new Set([...real.keys(), ...tried.keys()])) {
        const [now, then] = [real.get(itemId), tried.get(itemId)];
        const row = (then ?? now)!;
        const [cost, triedCost] = [costOf(now), costOf(then)];
        const cents = (amount: string | undefined) =>
          BigInt((amount ?? '0.00').replace('.', ''));
        // An amount is told only where it is known for all that is ordered, and
        // never over two currencies.
        const known =
          (!now || cost) &&
          (!then || triedCost) &&
          (!cost || !triedCost || cost.currency === triedCost.currency);
        const more = cents(triedCost?.amount) - cents(cost?.amount);
        const size = more < 0n ? -more : more;
        found.push({
          rowId: `${plan.planId}.${itemId}`,
          values: {
            [WHAT_IF.plan]: `${plan.entityId} ${plan.planId}`,
            [WHAT_IF.name]: plan.name,
            [WHAT_IF.title]: titleOf(row),
            [WHAT_IF.unit]: row.unit || null,
            [WHAT_IF.act]:
              TO_MAKE_ACTS[
                row.enough?.act === 'make' && planning ? 'make' : 'buy'
              ],
            [WHAT_IF.now]: now?.proposed ?? '0',
            [WHAT_IF.nowBy]: now?.enough?.latest ?? null,
            [WHAT_IF.nowAmount]: cost?.amount ?? null,
            [WHAT_IF.then]: then?.proposed ?? '0',
            [WHAT_IF.thenBy]: then?.enough?.latest ?? null,
            [WHAT_IF.thenAmount]: triedCost?.amount ?? null,
            [WHAT_IF.more]: exactDecimal(
              exactUnits(then?.proposed ?? '0') -
                exactUnits(now?.proposed ?? '0'),
            ),
            [WHAT_IF.moreAmount]:
              known && (cost ?? triedCost)
                ? `${more < 0n ? '-' : ''}${String(size / 100n)}.${String(size % 100n).padStart(2, '0')}`
                : null,
            [WHAT_IF.currency]: (triedCost ?? cost)?.currency ?? null,
            [WHAT_IF.how]:
              (then && howLines(then, then.enough?.act === 'make').join(' ')) ||
              null,
          },
        });
      }
    }
    return { kind: 'rows', rows: found, ownTime: true };
  };

  return {
    whatIf,
    /** BUY-ENOUGH-1: open lines below what the item is sold or made in. */
    async beside(
      view: RequestRuntimeView,
      company: string,
      recordIds: ReadonlySet<string> | null,
    ): Promise<EngineRelation> {
      const found = await orders.beside(view, company);
      if (found === 'tooMany') return { kind: 'tooMany' };
      if (found === 'withheld') return { kind: 'rows', rows: [], partly: true };
      return {
        kind: 'rows',
        rows: found
          .filter((one) => !recordIds || recordIds.has(one.recordId))
          .map((one) => ({
            rowId: one.rowId,
            values: {
              [BESIDE.record]: `${one.entityId} ${one.recordId}`,
              [BESIDE.title]: one.record,
              [BESIDE.item]: one.item,
              [BESIDE.unit]: one.unit || null,
              [BESIDE.quantity]: one.quantity,
              [BESIDE.smallest]: one.smallest,
              [BESIDE.pack]: one.pack,
              [BESIDE.said]: one.said,
            },
          })),
      };
    },
    /** The rows of one of the two lists. What refuses it refuses it whole: a row
     * that said so would be gone as soon as somebody searches. */
    async list(
      view: RequestRuntimeView,
      company: string,
      planning: boolean,
    ): Promise<EngineRelation> {
      const needs = await readOnce(view, company, planning);
      if (needs === null) return { kind: 'rows', rows: [] };
      if (needs === 'withheld') return { kind: 'rows', rows: [], partly: true };
      if ('refused' in needs) return { kind: 'refused', why: needs.refused };
      return { kind: 'rows', rows: listOf(needs), ownTime: true };
    },
    engines: (): readonly StepEngine[] => [
      tickedOnly('orderItems', half(false)),
      tickedOnly('draftNeeds', half(true)),
    ],
  };
}

registerEngineSourceReader({
  provider: BUYING_PROVIDER,
  prepare: ({ view, company, pool, queryGateway, sourceId, only }) => {
    const needs = buyingNeeds(
      pool,
      // Reading only: neither half of a write is ever reached from a list.
      buyingOrders(pool, queryGateway, undefined as never, undefined as never),
      queryGateway,
      undefined as never,
    );
    if (sourceId === WHAT_IF_SOURCE)
      return needs.whatIf(
        view,
        company,
        only?.by?.columnId === WHAT_IF.plan
          ? new Set(only.by.values.map((one) => one.split(' ').at(-1)!))
          : null,
      );
    return sourceId === BESIDE_SOURCE
      ? needs.beside(
          view,
          company,
          only?.by?.columnId === BESIDE.record
            ? new Set(only.by.values.map((one) => one.split(' ').at(-1)!))
            : null,
        )
      : needs.list(view, company, sourceId === MADE_PLAN_SOURCE);
  },
});
