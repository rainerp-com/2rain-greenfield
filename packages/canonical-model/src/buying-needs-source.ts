/**
 * TICK-ACT-1: what must be ordered (BUY-FROM-LIST-1) and what the open orders
 * still need (MADE-PLAN-1), as rows a company lists: one item a row, with how
 * the figure came about. The row stands for the item, so "Order" and "Make the
 * drafts" are buttons over its ticked rows like any other.
 */
import { STOCK_PART } from './stock-part-ids.js';
import { needTypes } from './buying-needs-types.js';
import { BUYING_ORDER_LIST, SHORT_ITEM_LIST } from './buying-orders.js';
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
  type EngineRests,
  type EngineSourceDeclaration,
} from './engine-sources.js';
import { countsNeed, neededOnOf } from './enough.js';
import { eatenFieldsOf, plannedNumbersOf } from './expected-design.js';
import { itemFlowsOf } from './item-flow.js';
import { makingLists } from './made-plan.js';
import { active, rows, target } from './record-fact.js';
import { startsOf } from './role-reads.js';
import { offerFields } from './starting-value-schema.js';

const P = 'northstar.buying';
export const BUYING_PROVIDER = P;
export const TO_ORDER_SOURCE = `${P}:source.to_order`;
export const MADE_PLAN_SOURCE = `${P}:source.made_plan`;
/** BUY-ENOUGH-1: open lines below what an item is sold or made in. */
export const BESIDE_SOURCE = `${P}:source.beside_sizes`;
/** No wall: what is read is read in portions, and the list pages it. */
export const BUYING_ROWS_LIMIT = 1_000_000;
const column = (local: string) => `${P}:column.${local}`;
export const TO_ORDER = {
  item: column('item'),
  title: column('name'),
  unit: column('unit'),
  need: column('to_order'),
  there: column('will_be_there'),
  usable: column('usable'),
  onOrder: column('on_order'),
  promised: column('promised'),
  minimum: column('minimum'),
  upTo: column('up_to'),
  used: column('needed_until_here'),
  spare: column('spare'),
  how: column('how'),
  drafted: column('on_drafts'),
  supplier: column('supplier'),
  why: column('why'),
  can: column('can_be_ordered'),
} as const;
export const TO_MAKE = {
  item: column('plan_item'),
  title: column('plan_name'),
  unit: column('plan_unit'),
  act: column('plan_act'),
  missing: column('plan_missing'),
  needed: column('plan_needed'),
  onHand: column('plan_on_hand'),
  promised: column('plan_promised'),
  onTheWay: column('plan_on_the_way'),
  making: column('plan_making'),
  drafted: column('plan_on_drafts'),
  by: column('plan_by'),
  day: column('plan_day'),
  proposed: column('plan_proposed'),
  used: column('plan_needed_until_here'),
  spare: column('plan_spare'),
  how: column('plan_how'),
  why: column('plan_why'),
  can: column('plan_can'),
} as const;
/** DEMAND-1: the real plan beside one that is only tried. */
export const WHAT_IF_SOURCE = `${P}:source.what_if`;
export const WHAT_IF = {
  plan: column('what_if_plan'),
  name: column('what_if_plan_name'),
  title: column('what_if_name'),
  unit: column('what_if_unit'),
  act: column('what_if_act'),
  now: column('what_if_now'),
  nowBy: column('what_if_now_by'),
  nowAmount: column('what_if_now_amount'),
  then: column('what_if_then'),
  thenBy: column('what_if_then_by'),
  thenAmount: column('what_if_then_amount'),
  more: column('what_if_more'),
  moreAmount: column('what_if_more_amount'),
  currency: column('what_if_currency'),
  how: column('what_if_how'),
  why: column('what_if_why'),
} as const;
/** Plans that are looked at side by side at once. */
export const MOST_TRIED = 20;
export const BESIDE = {
  record: column('beside_record'),
  title: column('beside_name'),
  item: column('beside_item'),
  unit: column('beside_unit'),
  quantity: column('beside_quantity'),
  smallest: column('beside_smallest'),
  pack: column('beside_pack'),
  said: column('beside_said'),
} as const;
export const TO_MAKE_ACTS = {
  make: `${P}:act.make`,
  buy: `${P}:act.buy`,
} as const;

const text = (columnId: string, label: string): EngineColumnDeclaration => ({
  columnId,
  label,
  value: { kind: 'text' },
  empty: true,
});

registerEngineSourceProvider({
  provider: P,
  sources: (revision) => {
    const types = needTypes(revision);
    if (!types) return [];
    const quantity = (
      columnId: string,
      label: string,
      unit: string,
    ): EngineColumnDeclaration => ({
      columnId,
      label,
      value: { kind: 'quantity', unit: { columnId: unit } },
      empty: true,
    });
    const list = (entityId: string) =>
      `${entityId.replace(':entity.', ':query.')}_list`;
    const live = new Map(
      rows(revision, 'queries')
        .filter(active)
        .map((query) => [String(query.queryId), query]),
    );
    /** Every record of these lists counts: one that is not seen would make the
     * figure another one. A list of a type all companies share has no company.
     * The first is the one a list over the source stands on: the orders. */
    const whole = (
      queryIds: readonly string[],
      fieldIds: readonly string[] = [],
      links: NonNullable<EngineRests['links']> = [],
    ): EngineRests => {
      const all = [...new Set(queryIds)].filter((id) => live.has(id));
      const own = all.filter((id) => live.get(id)!.legalEntityScope);
      const shared = all.filter((id) => !own.includes(id));
      return {
        queryIds: own,
        wholeQueryIds: own,
        ...(shared.length && { readQueryIds: shared }),
        fieldIds,
        ...(links.length && { links }),
      };
    };
    /** The lists the figures of an item are added up from. */
    const figured = (...locals: readonly string[]): string[] => {
      const found = new Set<string>();
      const walk = (value: unknown): void => {
        if (typeof value === 'string') {
          if (live.has(value)) found.add(value);
        } else if (value !== null && typeof value === 'object')
          Object.values(value).forEach(walk);
      };
      for (const surface of rows(revision, 'surfaces'))
        if (
          active(surface) &&
          locals.some((one) =>
            String(surface.surfaceId).endsWith(`:surface.${one}`),
          )
        ) {
          walk(surface.dataSource);
          walk((surface.list as { figures?: unknown } | undefined)?.figures);
        }
      return [...found];
    };
    const own = [types.orderEntityId, types.orderLineEntityId].map(list);
    const works = [types.workEntityId, types.workLineEntityId].flatMap((id) =>
      id ? [list(id)] : [],
    );
    const promised = itemFlowsOf(revision).flatMap((flow) => [
      flow.lineQueryId,
      flow.recordQueryId,
    ]);
    const partsLists = makingLists(revision).flatMap(({ binding }) => [
      list(binding.entity),
      list(binding.lineEntity),
    ]);
    const item = (columnId: string, title: string) => ({
      columnId,
      label: 'Opens',
      value: {
        kind: 'record' as const,
        typeIds: [types.itemEntityId],
        title: { columnId: title },
      },
      empty: true as const,
    });
    const yes = (columnId: string, label: string): EngineColumnDeclaration => ({
      columnId,
      label,
      value: { kind: 'yesNo' },
    });
    // BUY-ENOUGH-1: whoever may not see what is used, or a pack size, is given
    // no smaller number without a word.
    const { enough } = types.orders;
    const sizeFields = [
      ...(enough?.sizes ?? []).flatMap((one) => [
        ...(one.smallest ? [one.smallest] : []),
        ...(one.pack ? [one.pack] : []),
      ]),
    ];
    const listOf = (fieldIds: readonly string[]) =>
      rows(revision, 'fields')
        .filter((field) => fieldIds.includes(String(field.fieldId)))
        .map((field) => list(target(field.entity)));
    // DEMAND-1: whoever may not see what is expected, or the orders that use it
    // up, is given no smaller number either.
    const expected = plannedNumbersOf(revision);
    const expectedLists = expected
      ? [
          list(expected.entityId),
          ...itemFlowsOf(revision)
            .filter(
              (flow) =>
                flow.direction === 'demand' &&
                (expected.everything ||
                  expected.eats.some(
                    ({ entity }) => list(entity) === flow.recordQueryId,
                  )),
            )
            .flatMap((flow) => [flow.lineQueryId, flow.recordQueryId]),
        ]
      : [];
    const expectedFields = expected
      ? [
          expected.day,
          expected.likely,
          expected.madeBy,
          ...[expected.until, expected.reason].flatMap((id) => id ?? []),
          ...eatenFieldsOf(revision, expected),
        ]
      : [];
    const counts = countsNeed(enough ?? null) || expected !== null;
    const enoughFields = [
      ...sizeFields,
      ...(enough?.spare ? [enough.spare.field] : []),
    ];
    const sums = enough !== undefined || expected !== null;
    /** What is made is planned too, and what is enough counts: one sum. */
    const joined = counts && types.plan !== null;
    const movements = [...live.keys()].filter((id) =>
      STOCK_PART.move.listed(id),
    );
    /** What the two stock lists that say what is missing read. */
    const everyList = figured(BUYING_ORDER_LIST, SHORT_ITEM_LIST);
    const part = (partId: string, queryIds: readonly string[]) => ({
      partId,
      label: 'What must be ordered',
      rests: whole(
        [
          ...queryIds,
          ...listOf(enoughFields),
          ...(enough?.usedDays ? movements : []),
          ...(enough?.neededOn && counts ? promised : []),
          ...expectedLists,
        ],
        [...enoughFields, ...expectedFields],
        expected?.plan
          ? [{ queryId: list(expected.entityId), relationId: expected.plan }]
          : [],
      ),
    });
    /** Words and columns only where a company said what is enough. */
    const sum = (
      used: string,
      spare: string,
      how: string,
      unit: string,
    ): readonly EngineColumnDeclaration[] =>
      sums
        ? [
            ...(enough?.usedDays
              ? [quantity(used, 'Used until it can be here', unit)]
              : []),
            ...(enough?.spare ? [quantity(spare, 'Spare', unit)] : []),
            text(how, 'How it came about'),
          ]
        : [];
    const enoughWords = `${!enough ? '' : `${enough.sizes ? ' It is rounded up to the smallest order and to whole packs, where one is given.' : ''}${counts ? ' What is used until goods can be here counts where it is more than what is promised by then, never both; the spare amount is added, and what is on the way but comes too late for that does not count for it.' : ''}`}${expected ? ` What is expected until goods can be here counts too: in each ${expected.every} the larger of expected and really ordered, never both, and past use only for days without an expected number.` : ''}`;
    const both = {
      speaksOf: 'now' as const,
      companies: 'one' as const,
      ownStep: true as const,
      limits: { rows: BUYING_ROWS_LIMIT },
    };
    const listLabel = (entityId: string | null) =>
      rows(revision, 'surfaces').find(
        (surface) =>
          active(surface) &&
          surface.surfaceId ===
            `${String(entityId).replace(':entity.', ':surface.')}_list`,
      )?.label;
    const orderLabel = String(listLabel(types.orderEntityId) ?? 'orders');
    const workLabel = String(listLabel(types.workEntityId) ?? 'open work');
    const sources: EngineSourceDeclaration[] = [
      {
        ...both,
        sourceId: TO_ORDER_SOURCE,
        label: 'What must be ordered',
        row: `One item that is below its minimum${counts ? ', short for open orders, or not enough until goods can be here' : ' or short for open orders'}.`,
        explains: `“To order” brings an item up to its level, or to its minimum without one, less what will be there and what stands on a draft already. Only drafts of “${orderLabel}” are looked at: what stands on a draft of any other kind of order is not seen here.${joined ? ` “${workLabel}” that make an item count as on the way, and what they and the parts lists need counts as needed, as in the plan for made parts.` : ''} The Buying worklist itself counts a line in another unit as if it were the item’s own, so its figures can differ from these.${enoughWords}`,
        columns: [
          item(TO_ORDER.item, TO_ORDER.title),
          text(TO_ORDER.title, 'Item'),
          text(TO_ORDER.unit, 'Unit'),
          quantity(TO_ORDER.need, 'To order', TO_ORDER.unit),
          quantity(TO_ORDER.there, 'Will be there', TO_ORDER.unit),
          quantity(TO_ORDER.usable, 'Usable', TO_ORDER.unit),
          quantity(TO_ORDER.onOrder, 'On order', TO_ORDER.unit),
          quantity(TO_ORDER.promised, 'Promised', TO_ORDER.unit),
          quantity(TO_ORDER.minimum, 'Minimum', TO_ORDER.unit),
          quantity(TO_ORDER.upTo, 'Up to', TO_ORDER.unit),
          ...sum(TO_ORDER.used, TO_ORDER.spare, TO_ORDER.how, TO_ORDER.unit),
          text(TO_ORDER.drafted, 'On drafts already'),
          {
            ...text(TO_ORDER.supplier, 'Supplier'),
            rests: whole([list(types.supplierEntityId)]),
          },
          text(TO_ORDER.why, 'Remarks'),
          yes(TO_ORDER.can, 'Something to order'),
        ],
        standsFor: { columnId: TO_ORDER.item },
        actsWhen: { columnId: TO_ORDER.can },
        parts: [
          part(`${P}:part.to_order`, [
            ...own,
            ...(joined ? [...works, ...promised, ...partsLists] : []),
            ...everyList,
          ]),
        ],
        order: [
          { columnId: TO_ORDER.can, direction: 'descending' },
          { columnId: TO_ORDER.title, direction: 'ascending' },
        ],
        ready: [
          {
            label: 'What to order',
            views: [
              {
                label: 'All',
                columns: [
                  TO_ORDER.title,
                  TO_ORDER.need,
                  TO_ORDER.there,
                  TO_ORDER.usable,
                  TO_ORDER.onOrder,
                  TO_ORDER.promised,
                  TO_ORDER.minimum,
                  TO_ORDER.upTo,
                  TO_ORDER.drafted,
                  TO_ORDER.supplier,
                  ...(sums ? [TO_ORDER.how] : []),
                  TO_ORDER.why,
                ],
              },
            ],
            // One draft for each supplier and currency, and one yes.
            buttons: [
              {
                label: 'Order',
                does: 'orderItems',
                together: 'all',
                asksOnce: ['ask.place', 'ask.expected'],
                asksInRow: [
                  'ask.supplier',
                  'ask.quantity',
                  'ask.price',
                  'ask.currency',
                ],
              },
            ],
          },
        ],
      },
    ];
    if (types.plan)
      sources.push({
        ...both,
        sourceId: MADE_PLAN_SOURCE,
        label: 'What open orders need, made and bought',
        row: 'One item that open orders or open work need, through every level of the parts lists.',
        explains: `Missing = needed for made parts + promised − on hand − on the way − on drafts, for each item, through every level of the parts lists. “Promised” is what open orders and open work take themselves. What is on the way counts whatever day it comes${counts ? ', but for what is needed until goods can be here' : ''}; “${workLabel}” count there in the stage a new one starts in and in the stages whose lines are promised, in no other. ${counts ? 'A minimum counts as in the list of what must be ordered; hours are not planned.' : 'A minimum is not looked at here, and hours are not planned.'}${neededOnOf(revision) ? '' : ' No day of the orders is named in Customize, so no latest day is known.'}${enoughWords}`,
        columns: [
          item(TO_MAKE.item, TO_MAKE.title),
          text(TO_MAKE.title, 'Item'),
          text(TO_MAKE.unit, 'Unit'),
          {
            columnId: TO_MAKE.act,
            label: 'How',
            value: {
              kind: 'choice',
              options: [
                { optionId: TO_MAKE_ACTS.make, label: 'Make' },
                { optionId: TO_MAKE_ACTS.buy, label: 'Buy' },
              ],
            },
            empty: true,
          },
          quantity(TO_MAKE.missing, 'Missing', TO_MAKE.unit),
          quantity(TO_MAKE.needed, 'Needed for made parts', TO_MAKE.unit),
          quantity(TO_MAKE.onHand, 'On hand', TO_MAKE.unit),
          quantity(TO_MAKE.promised, 'Promised', TO_MAKE.unit),
          quantity(TO_MAKE.onTheWay, 'On the way', TO_MAKE.unit),
          text(TO_MAKE.making, 'Being made on'),
          quantity(TO_MAKE.drafted, 'On drafts', TO_MAKE.unit),
          ...(enough
            ? [quantity(TO_MAKE.proposed, 'Proposed', TO_MAKE.unit)]
            : []),
          ...sum(TO_MAKE.used, TO_MAKE.spare, TO_MAKE.how, TO_MAKE.unit),
          text(TO_MAKE.by, 'Order or start by'),
          {
            columnId: TO_MAKE.day,
            label: 'Latest day',
            value: { kind: 'date' },
            empty: true,
          },
          text(TO_MAKE.why, 'Remarks'),
          yes(TO_MAKE.can, 'Something is missing'),
        ],
        standsFor: { columnId: TO_MAKE.item },
        actsWhen: { columnId: TO_MAKE.can },
        parts: [
          part(`${P}:part.made_plan`, [
            ...own,
            ...works,
            ...promised,
            ...partsLists,
            ...figured(SHORT_ITEM_LIST),
          ]),
        ],
        order: [
          { columnId: TO_MAKE.can, direction: 'descending' },
          { columnId: TO_MAKE.title, direction: 'ascending' },
        ],
        ready: [
          {
            label: 'Plan for made parts',
            views: [
              {
                label: 'All',
                columns: [
                  TO_MAKE.title,
                  TO_MAKE.act,
                  TO_MAKE.missing,
                  ...(enough ? [TO_MAKE.proposed] : []),
                  TO_MAKE.needed,
                  TO_MAKE.onHand,
                  TO_MAKE.promised,
                  TO_MAKE.onTheWay,
                  TO_MAKE.making,
                  TO_MAKE.drafted,
                  TO_MAKE.by,
                  ...(sums ? [TO_MAKE.how] : []),
                  TO_MAKE.why,
                ],
              },
            ],
            buttons: [
              {
                label: 'Make the drafts',
                does: 'draftNeeds',
                together: 'all',
                asksOnce: ['ask.place', 'ask.madeAt', 'ask.expected'],
                asksInRow: [
                  'ask.quantity',
                  'ask.supplier',
                  'ask.price',
                  'ask.currency',
                ],
              },
            ],
          },
        ],
      });
    if (expected?.planEntityId) {
      const date = (columnId: string, label: string) => ({
        columnId,
        label,
        value: { kind: 'date' as const },
        empty: true as const,
      });
      // An amount is told to whoever may see the price an order starts with, and
      // what that price is found by.
      const { price } = types.orders;
      const starts = startsOf(revision).find((one) => one.fieldId === price);
      const offers = starts?.prices?.source;
      const priced = whole(
        rows(revision, 'relations')
          .filter(
            (one) =>
              offers?.kind === 'offers' &&
              one.relationId === offers.itemRelationId,
          )
          .map((one) => list(target(one.sourceEntity))),
        [...(price ? [price] : []), ...(starts ? offerFields(starts) : [])],
      );
      const money = (columnId: string, label: string) => ({
        columnId,
        label,
        value: {
          kind: 'money' as const,
          currency: { columnId: WHAT_IF.currency },
        },
        empty: true as const,
        adds: true as const,
        rests: priced,
      });
      const shown = [
        WHAT_IF.name,
        WHAT_IF.title,
        WHAT_IF.act,
        WHAT_IF.now,
        WHAT_IF.nowBy,
        WHAT_IF.nowAmount,
        WHAT_IF.then,
        WHAT_IF.thenBy,
        WHAT_IF.thenAmount,
        WHAT_IF.more,
        WHAT_IF.moreAmount,
        WHAT_IF.why,
      ];
      sources.push({
        ...both,
        sourceId: WHAT_IF_SOURCE,
        label: 'What if: a plan beside the real one',
        row: 'One item that has to be ordered or made now, in earnest or if one plan comes true, or of which that is not known.',
        explains: `Each “${String(rows(revision, 'entities').find((one) => one.entityId === expected.planEntityId)?.label)}” is worked out like the real plan, with its own expected numbers in place of the real ones for the same time. Nothing is ordered from this list, and it changes nothing. Amounts are those of what is bought, at the price an order would start with; none is told where no price is known. What cannot be counted, and what is expected but not kept in stock, is named under “Remarks”, without a quantity. At most ${String(MOST_TRIED)} plans stand side by side: with more, nothing is shown here, and one plan still opens by itself, where this list stands on the page of the plan.`,
        columns: [
          {
            columnId: WHAT_IF.plan,
            label: 'Opens',
            value: {
              kind: 'record',
              typeIds: [expected.planEntityId],
              title: { columnId: WHAT_IF.name },
            },
          },
          text(WHAT_IF.name, 'Plan'),
          text(WHAT_IF.title, 'Item'),
          text(WHAT_IF.unit, 'Unit'),
          {
            columnId: WHAT_IF.act,
            label: 'How',
            value: {
              kind: 'choice',
              options: [
                { optionId: TO_MAKE_ACTS.make, label: 'Make' },
                { optionId: TO_MAKE_ACTS.buy, label: 'Buy' },
              ],
            },
            empty: true,
          },
          quantity(WHAT_IF.now, 'Now', WHAT_IF.unit),
          date(WHAT_IF.nowBy, 'Now by'),
          money(WHAT_IF.nowAmount, 'Now costs'),
          quantity(WHAT_IF.then, 'With the plan', WHAT_IF.unit),
          date(WHAT_IF.thenBy, 'With the plan by'),
          money(WHAT_IF.thenAmount, 'With the plan costs'),
          quantity(WHAT_IF.more, 'More', WHAT_IF.unit),
          money(WHAT_IF.moreAmount, 'Costs more'),
          text(WHAT_IF.currency, 'Currency'),
          text(WHAT_IF.how, 'How it came about'),
          text(WHAT_IF.why, 'Remarks'),
        ],
        // The plan, never the item: an order is made from the real list alone.
        standsFor: { columnId: WHAT_IF.plan },
        narrowedBy: [WHAT_IF.plan],
        parts: [
          part(`${P}:part.what_if`, [
            ...own,
            ...(joined ? [...works, ...promised, ...partsLists] : []),
            list(expected.planEntityId),
            ...everyList,
          ]),
        ],
        order: [
          { columnId: WHAT_IF.name, direction: 'ascending' },
          { columnId: WHAT_IF.title, direction: 'ascending' },
        ],
        ready: [
          {
            label: 'What if',
            views: [
              {
                label: 'All',
                columns: shown,
                totals: [
                  WHAT_IF.nowAmount,
                  WHAT_IF.thenAmount,
                  WHAT_IF.moreAmount,
                ],
              },
            ],
          },
        ],
      });
    }
    if (enough?.sizes)
      sources.push({
        ...both,
        sourceId: BESIDE_SOURCE,
        label: 'Order lines below what is sold',
        row: 'One line on a draft or an open order whose quantity is below the smallest order, or no whole number of packs.',
        explains: `Nobody is stopped by it. “${orderLabel}”${types.workEntityId ? ` and “${workLabel}”` : ''} are looked at while they are drafts or open, each quantity counted in the item’s own unit. A line in a unit nobody can count is not here.`,
        columns: [
          {
            columnId: BESIDE.record,
            label: 'Opens',
            value: {
              kind: 'record',
              typeIds: [
                types.orderEntityId,
                ...(types.workEntityId ? [types.workEntityId] : []),
              ],
              title: { columnId: BESIDE.title },
            },
          },
          text(BESIDE.title, 'Order'),
          text(BESIDE.item, 'Item'),
          text(BESIDE.unit, 'Unit'),
          quantity(BESIDE.quantity, 'Ordered', BESIDE.unit),
          quantity(BESIDE.smallest, 'Smallest order', BESIDE.unit),
          quantity(BESIDE.pack, 'Pack size', BESIDE.unit),
          text(BESIDE.said, 'What to look at'),
        ],
        standsFor: { columnId: BESIDE.record },
        narrowedBy: [BESIDE.record],
        parts: [
          {
            partId: `${P}:part.beside_sizes`,
            label: 'Order lines',
            rests: whole([...own, ...works, ...listOf(sizeFields)], sizeFields),
          },
        ],
        order: [
          { columnId: BESIDE.title, direction: 'ascending' },
          { columnId: BESIDE.item, direction: 'ascending' },
        ],
        ready: [
          {
            label: 'Order lines below what is sold',
            views: [
              {
                label: 'All',
                columns: [
                  BESIDE.title,
                  BESIDE.item,
                  BESIDE.quantity,
                  BESIDE.smallest,
                  BESIDE.pack,
                  BESIDE.said,
                ],
              },
            ],
          },
        ],
      });
    return sources;
  },
});
