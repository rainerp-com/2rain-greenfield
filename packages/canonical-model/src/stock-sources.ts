/**
 * BOOKS-REPORT-1: what the stock engine lists, in its own words: each movement,
 * what stood at the end of a day, the lots and numbers that are there now, and
 * what is free at each place. It knows no report and no page.
 */
import { STOCK_PART } from './stock-part-ids.js';
import {
  registerEngineSourceProvider,
  wholeLists,
  type EngineColumnDeclaration,
  type EngineSourceDeclaration,
  type EngineValue,
} from './engine-sources.js';
import type { Condition } from './condition.js';
import { isMovementEntity } from './item-costs.js';
import { active, rows, target, type Json } from './record-fact.js';
import { companyListOf } from './step-deadline.js';
import { structureBindings } from './structure.js';

import {
  STOCK_HOLDS_SOURCE,
  STOCK_PROVIDER,
  STOCK_TRACE_SOURCE,
  STOCK_USED_SOURCE,
} from './stock-source-ids.js';

export {
  STOCK_HOLDS_SOURCE,
  STOCK_PROVIDER,
  STOCK_TRACE_SOURCE,
  STOCK_USED_SOURCE,
};
const S = `${STOCK_PROVIDER}:source.`;
export const STOCK_MOVEMENTS_SOURCE = `${S}movements`;
export const STOCK_AT_DAY_SOURCE = `${S}stock_at_day`;
export const STOCK_LOTS_SOURCE = `${S}lots_now`;
export const STOCK_FREE_SOURCE = `${S}free_now`;
export const STOCK_TO_TAKE_SOURCE = `${S}to_take`;
/** SETS-1: how many whole sets the free stock makes, a list and a place a row. */
export const STOCK_SETS_SOURCE = `${S}whole_sets`;
/** SETS-1: what the parts of a line that stands for a set cost. */
export const STOCK_SET_COSTS_SOURCE = `${S}set_costs`;
/** SCAN-1: what came in with a lot or serial number, one number a row. */
export const STOCK_CAME_IN_SOURCE = `${S}came_in`;
/** Asked beside the days: the records without one stand there too. */
export const UNDATED_TOO = `${STOCK_PROVIDER}:ask.undated`;
const NS = `${STOCK_PROVIDER}:column.`;
export const STOCK_COLUMNS = {
  day: `${NS}day`,
  slip: `${NS}slip`,
  item: `${NS}item`,
  title: `${NS}item_name`,
  code: `${NS}item_code`,
  place: `${NS}place`,
  /** REPORT-TWO-1: the place itself, its name alone and its code. */
  placeItself: `${NS}place_itself`,
  placeName: `${NS}place_name`,
  placeCode: `${NS}place_code`,
  titleAlone: `${NS}item_name_alone`,
  number: `${NS}number`,
  unit: `${NS}unit`,
  quantity: `${NS}quantity`,
  forWhat: `${NS}for_what`,
  reason: `${NS}reason`,
  takesBack: `${NS}takes_back`,
  until: `${NS}good_until`,
  standing: `${NS}standing`,
  currency: `${NS}currency`,
  value: `${NS}value`,
  held: `${NS}held`,
  free: `${NS}free`,
  takes: `${NS}takes`,
  there: `${NS}there`,
  forRecord: `${NS}for_record`,
  forName: `${NS}for_name`,
  needed: `${NS}needed`,
  gets: `${NS}gets`,
  short: `${NS}short`,
  which: `${NS}which`,
  movement: `${NS}movement`,
  arrived: `${NS}arrived`,
  asked: `${NS}asked`,
  way: `${NS}way`,
  step: `${NS}step`,
  happened: `${NS}happened`,
  followed: `${NS}followed`,
  back: `${NS}back`,
  backOn: `${NS}back_on`,
  paper: `${NS}paper`,
  paperName: `${NS}paper_name`,
  partner: `${NS}partner`,
  partnerName: `${NS}partner_name`,
  isHeld: `${NS}is_held`,
  onHold: `${NS}on_hold`,
  neededBy: `${NS}needed_by`,
  what: `${NS}what`,
  whatName: `${NS}what_name`,
  hold: `${NS}hold`,
  since: `${NS}since`,
  heldBy: `${NS}held_by`,
  toSupplier: `${NS}to_supplier`,
  endReason: `${NS}end_reason`,
  endedBy: `${NS}ended_by`,
  ended: `${NS}ended`,
  can: `${NS}can`,
  list: `${NS}parts_list`,
  listName: `${NS}parts_list_name`,
  sets: `${NS}whole_sets`,
  stops: `${NS}stops`,
  line: `${NS}line`,
  lineName: `${NS}line_name`,
  partsCost: `${NS}parts_cost`,
  waits: `${NS}waits`,
  soldFor: `${NS}sold_for`,
  soldIn: `${NS}sold_in`,
  margin: `${NS}sold_margin`,
  /** GOODS-ODD-1. */
  usedHow: `${NS}used_how`,
  booksCost: `${NS}books_cost`,
  recordCost: `${NS}record_cost`,
  oneCounts: `${NS}one_counts`,
  costChanged: `${NS}cost_changed`,
  saidBy: `${NS}said_by`,
} as const;
const C = STOCK_COLUMNS;

/** The posting role of goods that go back to whoever delivered them. */
export const BACK_TO_SUPPLIER = 'supplier_return';
/** What a movement was for: by the last word of its posting role, what a person
 * reads, and the role under which a company's own documents do the same. */
const MOVES = {
  receipt: ['Received', 'receive'],
  shipment: ['Taken or shipped', 'issue'],
  adjustment: ['Adjusted'],
  transfer: ['Moved to another place'],
  count: ['Counted'],
  correction: ['Corrected'],
  re_baseline: ['Set again'],
  [BACK_TO_SUPPLIER]: ['Sent back to the supplier', 'send_back'],
  return: ['Brought back into stock'],
  take_back: ['Taken in again from the supplier'],
} as const satisfies Readonly<Record<string, readonly string[]>>;
const moved = Object.entries(MOVES);
export const MOVED_FOR: Readonly<Record<string, string>> = Object.fromEntries(
  moved.map(([why, [label]]) => [why, label]),
);
/** Which of those a posting role says. */
export const MOVED_BY_ROLE: Readonly<Record<string, string>> =
  Object.fromEntries(
    moved.flatMap(([why, [, own]]) =>
      [why, ...(own ? [own] : [])].map((role) => [role, why] as const),
    ),
  );
export const TAKES = {
  goods: 'Goods from stock',
  unit: 'A booked unit',
} as const;
/** Which way a row of a trace leads from the number that was asked for. */
export const TRACE_WAY = {
  asked: 'The number itself',
  forward: 'What it went into, and who got it',
  back: 'What went into it, and who delivered it',
} as const;
export const TRACE_HAPPENED = {
  asked: 'Asked for',
  taken: 'Taken for a record',
  made: 'Made on that record',
  made_before: 'Made on that record before it was taken',
  also_came:
    'Also came in for this record; whether it was made there is not recorded',
  for_partner: 'Taken for a record of a partner',
  went: 'Went to a partner',
  handed: 'Handed over to a partner',
  returned: 'Sent back to the supplier',
  came_back: 'Came back',
  all_back: 'Had it, and all of it came back',
  to_own: 'Went to another company of yours',
  left: 'Left in another way',
  part: 'Went into it',
  part_back: 'Taken for that record, and all of it put back',
  part_after: 'Taken for that record after it was made',
  part_maybe: 'Taken for the same record; whether it is in it is not recorded',
  made_on: 'Was made on a record',
  came: 'Came from a partner',
  entered: 'Came in another way',
} as const;
export const TRACE_FOLLOWED = {
  yes: 'Followed by number',
  no: 'Not followed by number',
} as const;
export const IS_HELD = {
  yes: 'On hold',
  part: 'On hold in part',
  no: 'Not on hold',
} as const;
export const HOLD_STANDS = {
  held: 'Held',
  released: 'Released',
  marked: 'Marked on its place, not held',
} as const;
/** The most steps a trace takes, and the most rows it tells. */
export const TRACE_STEPS = 12;
export const TRACE_ROWS = 2_000;
/** GOODS-ODD-1: where goods used on a record stand. All but the first were not
 * on the list of stock when they were used. */
export const USED_HOW = {
  stock: 'From stock',
  open: 'Used, not on the list',
  received: 'Not on the list then: they came in after all',
  miscounted: 'Not on the list then: it was counted wrong',
  notUsed: 'Not used after all',
} as const;
export const LOT_STANDING = {
  over: 'Expired',
  good: 'Good',
  none: 'No last day',
} as const;

const choice = (of: Readonly<Record<string, string>>): EngineValue => ({
  kind: 'choice',
  options: Object.entries(of).map(([optionId, label]) => ({ optionId, label })),
});
const quantity = (
  columnId: string,
  label: string,
): EngineColumnDeclaration => ({
  columnId,
  label,
  value: { kind: 'quantity', unit: { columnId: C.unit } },
  adds: true,
});

/** The record type that holds goods for somebody. */
export const heldTypes = (definition: unknown): readonly string[] =>
  rows(definition, 'entities').flatMap(({ entityId }) =>
    String(entityId).endsWith(':entity.reservation') ? [String(entityId)] : [],
  );

/**
 * The plain reads of what a company's own arrivals link to: the item, the place
 * and what the goods were bought on. The database tells the cost an arrival came
 * in at only to who may read those too, so an amount rests on them.
 */
function costedBy(definition: unknown): readonly string[] {
  const links = new Set(
    rows(definition, 'operations').flatMap((operation) => {
      const block = operation.documentPosting as
        { effect?: unknown; costing?: unknown; roles?: object } | undefined;
      return active(operation) &&
        block?.effect === 'receive' &&
        block.costing === 'actual'
        ? Object.values(block.roles ?? {})
        : [];
    }),
  );
  const types = new Set(
    rows(definition, 'relations')
      .filter((link) => active(link) && links.has(link.relationId))
      .map((link) => target(link.targetEntity)),
  );
  return rows(definition, 'queries')
    .filter(
      (q) =>
        active(q) &&
        q.queryType === 'get' &&
        q.readModel === undefined &&
        types.has(target(q.sourceEntity)),
    )
    .map((q) => String(q.queryId))
    .sort();
}

/** SETS-1: the lines tables whose priced lines get the cost of their parts: the
 * type of the record, and of the lines that name a set. */
function setsWithCost(definition: unknown) {
  return rows(definition, 'operations').flatMap((operation) => {
    const host = (operation.lineStock as Json | undefined)?.host as
      Json | undefined;
    const sets = host?.sets as Json | undefined;
    if (
      !active(operation) ||
      !sets ||
      (host?.costFor as Json | undefined)?.relation !== sets.of
    )
      return [];
    const lines = rows(definition, 'relations').find(
      (r) => active(r) && r.relationId === sets.lines,
    );
    return lines
      ? [
          {
            record: String(host!.entity),
            line: target(lines.sourceEntity),
            sold: [sets.amount, sets.currency].filter(
              (one): one is string =>
                typeof one === 'string' && one.includes(':'),
            ),
          },
        ]
      : [];
  });
}

export function stockSources(
  definition: unknown,
): readonly EngineSourceDeclaration[] {
  const movement = rows(definition, 'entities').find(
    (e) => active(e) && isMovementEntity(String(e.entityId)),
  );
  if (!movement) return [];
  const [ns, named] = String(movement.entityId).split(':') as [string, string];
  const listOf = (family: string, readModel = false) => {
    const found = rows(definition, 'queries').find(
      (q) =>
        active(q) &&
        q.queryType === 'list' &&
        (q.readModel !== undefined) === readModel &&
        target(q.sourceEntity) === `${ns}:entity.${family}` &&
        String(q.queryId).endsWith(
          readModel ? ':query.inventory_value_list' : `:query.${family}_list`,
        ),
    );
    return found ? [String(found.queryId)] : [];
  };
  const movements = listOf(named.replace('entity.', ''));
  const items = listOf('item');
  const places = listOf('location');
  if (!movements.length || !items.length || !places.length) return [];
  const worth = listOf('item', true);
  const cost = rows(definition, 'fields').find(
    (f) => active(f) && f.fieldId === `${ns}:field.item_standard_cost_cad`,
  );
  /** An amount and its currency are told together, or neither is. */
  const worthRests = {
    ...wholeLists(worth),
    fieldIds: cost ? [String(cost.fieldId)] : [],
    readQueryIds: costedBy(definition),
  };
  // Any list of what is held gives the right to it, whichever module has it.
  const held = heldTypes(definition);
  const holds = rows(definition, 'queries')
    .filter(
      (q) =>
        active(q) &&
        q.queryType === 'list' &&
        held.includes(target(q.sourceEntity)),
    )
    .map((q) => String(q.queryId))
    .sort()
    .slice(0, 1);
  // SETS-1: the parts lists whose lines name an item, with their lines.
  const lists = structureBindings(definition).flatMap(({ binding }) =>
    binding.item ? [binding] : [],
  );
  const listRests = lists.flatMap(({ entity, lineEntity }) =>
    [entity, lineEntity].flatMap((entityId) =>
      rows(definition, 'queries').flatMap((q) =>
        active(q) &&
        q.queryType === 'list' &&
        q.readModel === undefined &&
        target(q.sourceEntity) === entityId &&
        q.queryId === `${entityId.replace(':entity.', ':query.')}_list`
          ? [String(q.queryId)]
          : [],
      ),
    ),
  );
  const sold = setsWithCost(definition);
  const soldFor = [...new Set(sold.flatMap(({ sold: fields }) => fields))];
  const soldRest = { queryIds: [], fieldIds: soldFor };
  const soldRests = sold.flatMap(({ record, line }) =>
    [record, line].map((entityId) => companyListOf(definition, entityId, true)),
  );
  const parts = [
    {
      partId: `${STOCK_PROVIDER}:part.stock`,
      label: 'Stock',
      rests: wholeLists(movements),
    },
  ];
  const item: readonly EngineColumnDeclaration[] = [
    {
      columnId: C.item,
      label: 'Item',
      value: {
        kind: 'record',
        typeIds: [STOCK_PART.thing.in(ns)],
        title: { columnId: C.title },
        name: { columnId: C.titleAlone },
        code: { columnId: C.code },
      },
      rests: wholeLists(items),
    },
    {
      columnId: C.title,
      label: 'Item name',
      value: { kind: 'text' },
      rests: wholeLists(items),
    },
    {
      columnId: C.code,
      label: 'Item code',
      value: { kind: 'text' },
      empty: true,
      rests: wholeLists(items),
    },
    {
      columnId: C.titleAlone,
      label: 'Item name, without its code',
      value: { kind: 'text' },
      empty: true,
      rests: wholeLists(items),
    },
    {
      columnId: C.place,
      label: 'Place',
      value: { kind: 'text' },
      rests: wholeLists(places),
    },
    {
      columnId: C.placeItself,
      label: 'Place, the record',
      value: {
        kind: 'record',
        typeIds: [STOCK_PART.place.in(ns)],
        title: { columnId: C.place },
        name: { columnId: C.placeName },
        code: { columnId: C.placeCode },
      },
      rests: wholeLists(places),
    },
    {
      columnId: C.placeName,
      label: 'Place name, without its code',
      value: { kind: 'text' },
      empty: true,
      rests: wholeLists(places),
    },
    {
      columnId: C.placeCode,
      label: 'Place code',
      value: { kind: 'text' },
      empty: true,
      rests: wholeLists(places),
    },
  ];
  const number: EngineColumnDeclaration = {
    columnId: C.number,
    label: 'Lot or number',
    value: { kind: 'text' },
    empty: true,
  };
  const unit: EngineColumnDeclaration = {
    columnId: C.unit,
    label: 'Unit',
    value: { kind: 'text' },
  };
  const until: readonly EngineColumnDeclaration[] = [
    {
      columnId: C.until,
      label: 'Last good day',
      value: { kind: 'date' },
      empty: true,
    },
    {
      columnId: C.standing,
      label: 'Is it good',
      value: choice(LOT_STANDING),
    },
  ];
  const shared = {
    parts,
    order: [],
    companies: 'one' as const,
    limits: { rows: 1_000_000 },
  };
  return [
    {
      ...shared,
      sourceId: STOCK_MOVEMENTS_SOURCE,
      label: 'Movements of stock',
      row: 'so many of one item that came to a place or left it',
      columns: [
        { columnId: C.day, label: 'Day', value: { kind: 'date' } },
        { columnId: C.slip, label: 'Stock slip', value: { kind: 'text' } },
        ...item,
        number,
        unit,
        quantity(C.quantity, 'Quantity'),
        {
          columnId: C.forWhat,
          label: 'What for',
          value: choice(MOVED_FOR),
        },
        {
          columnId: C.reason,
          label: 'Reason',
          value: { kind: 'text' },
          empty: true,
        },
        {
          columnId: C.takesBack,
          label: 'Takes an earlier one back',
          value: { kind: 'yesNo' },
        },
      ],
      speaksOf: 'period',
      stoodAt: STOCK_AT_DAY_SOURCE,
      together: { columnId: C.slip },
      takesBack: { columnId: C.takesBack },
      order: [{ columnId: C.day, direction: 'ascending' }],
    },
    {
      ...shared,
      sourceId: STOCK_CAME_IN_SOURCE,
      label: 'What came in, by lot or number',
      row: 'so many of one lot or serial number that came to a place. What has no number is not in it',
      columns: [
        {
          columnId: C.movement,
          label: 'Movement',
          value: {
            kind: 'record',
            typeIds: [String(movement.entityId)],
            title: { columnId: C.arrived },
          },
          // It is called by its item.
          rests: wholeLists(items),
        },
        {
          columnId: C.arrived,
          label: 'What came in',
          value: { kind: 'text' },
          rests: wholeLists(items),
        },
        { columnId: C.day, label: 'Day', value: { kind: 'date' } },
        { columnId: C.slip, label: 'Stock slip', value: { kind: 'text' } },
        ...item,
        { columnId: C.number, label: number.label, value: number.value },
        unit,
        quantity(C.quantity, 'Quantity'),
        { columnId: C.forWhat, label: 'What for', value: choice(MOVED_FOR) },
      ],
      standsFor: { columnId: C.movement },
      speaksOf: 'now',
      order: [{ columnId: C.day, direction: 'descending' }],
      ready: [
        {
          label: 'What came in',
          views: [
            {
              label: 'All',
              columns: [C.arrived, C.day, C.quantity, C.unit, C.place, C.slip],
              sort: [{ column: C.day, direction: 'descending' }],
            },
          ],
          // Each only where the design has it: codes for the items, and a label.
          buttons: [
            { label: 'Make their codes', does: 'makeCode', together: 'each' },
            { label: 'Print labels', does: 'openLabels', together: 'each' },
          ],
        },
      ],
    },
    {
      ...shared,
      sourceId: STOCK_AT_DAY_SOURCE,
      label: 'Stock at the end of a day',
      row: 'so many of one item, by place and by lot or number',
      columns: [...item, number, unit, quantity(C.quantity, 'Quantity')],
      speaksOf: 'day',
    },
    {
      ...shared,
      sourceId: STOCK_LOTS_SOURCE,
      label: 'Stock there now, by lot or number',
      row: 'so many of one lot, number or untracked item at one place',
      columns: [
        ...item,
        number,
        ...until,
        {
          columnId: C.isHeld,
          label: 'Is it on hold',
          value: choice(IS_HELD),
        },
        unit,
        quantity(C.quantity, 'There'),
        ...(worth.length
          ? [
              {
                columnId: C.currency,
                label: 'Currency',
                value: { kind: 'text' as const },
                empty: true as const,
                rests: worthRests,
              },
              {
                columnId: C.value,
                label: 'Value',
                value: {
                  kind: 'money' as const,
                  currency: { columnId: C.currency },
                },
                adds: true as const,
                empty: true as const,
                rests: worthRests,
              },
            ]
          : []),
      ],
      speaksOf: 'now',
      ownStep: true,
      order: [{ columnId: C.until, direction: 'ascending' }],
    },
    ...(holds.length
      ? [
          {
            ...shared,
            sourceId: STOCK_FREE_SOURCE,
            label: 'What is free at each place now',
            row: 'one item at one place',
            columns: [
              ...item,
              unit,
              quantity(C.quantity, 'There'),
              // “Held” means reserved here since before there were holds.
              quantity(C.held, 'Held'),
              quantity(C.onHold, 'On hold'),
              quantity(C.free, 'Free'),
            ],
            parts: [
              {
                ...parts[0]!,
                rests: wholeLists([...movements, ...holds]),
              },
            ],
            speaksOf: 'now' as const,
          },
        ]
      : []),
    ...(holds.length && listRests.length === lists.length * 2 && lists.length
      ? [
          {
            ...shared,
            sourceId: STOCK_SETS_SOURCE,
            label: 'Whole sets that can be put together now',
            row: 'one parts list at one place where a part of it is free, if only this set is sold',
            columns: [
              {
                columnId: C.list,
                label: 'Parts list',
                value: {
                  kind: 'record' as const,
                  typeIds: [...new Set(lists.map(({ entity }) => entity))],
                  title: { columnId: C.listName },
                },
              },
              {
                columnId: C.listName,
                label: 'Parts list name',
                value: { kind: 'text' as const },
              },
              // What it makes, where it says so.
              ...item.map((one) => ({ ...one, empty: true as const })),
              {
                columnId: C.sets,
                label: 'Whole sets',
                value: { kind: 'count' as const, unit: 'sets' },
                empty: true as const,
              },
              {
                columnId: C.stops,
                label: 'What stops more',
                value: { kind: 'text' as const },
                empty: true as const,
                rests: wholeLists(items),
              },
            ],
            parts: [
              {
                ...parts[0]!,
                rests: wholeLists([...movements, ...holds, ...listRests]),
              },
            ],
            speaksOf: 'now' as const,
          },
        ]
      : []),
    ...(sold.length && worth.length && !soldRests.includes(undefined)
      ? [
          {
            ...shared,
            sourceId: STOCK_SET_COSTS_SOURCE,
            label: 'What sold sets cost',
            row: 'one line that stands for a set whose parts left stock, with what they cost less what came back',
            columns: [
              {
                columnId: C.line,
                label: 'Line',
                value: {
                  kind: 'record' as const,
                  typeIds: [...new Set(sold.map(({ line }) => line))],
                  title: { columnId: C.lineName },
                },
              },
              {
                columnId: C.lineName,
                label: 'Line, by name',
                value: { kind: 'text' as const },
              },
              {
                columnId: C.forRecord,
                label: 'For',
                value: {
                  kind: 'record' as const,
                  typeIds: [...new Set(sold.map(({ record }) => record))],
                  title: { columnId: C.forName },
                },
              },
              {
                columnId: C.forName,
                label: 'For, by name',
                value: { kind: 'text' as const },
              },
              {
                columnId: C.currency,
                label: 'Currency',
                value: { kind: 'text' as const },
              },
              {
                columnId: C.partsCost,
                label: 'What its parts cost so far',
                value: {
                  kind: 'money' as const,
                  currency: { columnId: C.currency },
                },
                adds: true as const,
              },
              ...(soldFor.length
                ? [
                    {
                      columnId: C.soldFor,
                      label: 'Sold for',
                      value: {
                        kind: 'money' as const,
                        currency: { columnId: C.soldIn },
                      },
                      adds: true as const,
                      empty: true as const,
                      rests: soldRest,
                    },
                    {
                      columnId: C.soldIn,
                      label: 'Sold in',
                      value: { kind: 'text' as const },
                      empty: true as const,
                      rests: soldRest,
                    },
                    {
                      // Only in the currency of the cost: nothing is changed.
                      columnId: C.margin,
                      label: 'Sold for, less what its parts cost so far',
                      value: {
                        kind: 'money' as const,
                        currency: { columnId: C.currency },
                      },
                      adds: true as const,
                      empty: true as const,
                      rests: soldRest,
                    },
                  ]
                : []),
              {
                columnId: C.waits,
                label: 'Some cost of its record is not known yet',
                value: { kind: 'yesNo' as const },
              },
            ],
            parts: [
              {
                ...parts[0]!,
                rests: wholeLists([
                  ...new Set([
                    ...movements,
                    ...worth,
                    ...soldRests.flatMap((one) => one ?? []),
                  ]),
                ]),
              },
            ],
            speaksOf: 'now' as const,
          },
        ]
      : []),
    {
      ...shared,
      sourceId: STOCK_TO_TAKE_SOURCE,
      label: 'What is still to be taken from stock',
      row: 'one line of a record that still needs goods, or one booked unit that is not out yet',
      columns: [
        {
          columnId: C.place,
          label: 'Place',
          value: { kind: 'text' },
          empty: true,
        },
        { columnId: C.takes, label: 'What it is', value: choice(TAKES) },
        { columnId: C.title, label: 'What', value: { kind: 'text' } },
        {
          columnId: C.there,
          label: 'There for them',
          value: { kind: 'text' },
          empty: true,
        },
        {
          columnId: C.forRecord,
          label: 'For',
          value: {
            kind: 'record',
            typeIds: rows(definition, 'entities').flatMap((e) =>
              active(e) ? [String(e.entityId)] : [],
            ),
            title: { columnId: C.forName },
          },
        },
        { columnId: C.forName, label: 'For, by name', value: { kind: 'text' } },
        {
          columnId: C.day,
          label: 'Day',
          value: { kind: 'date' },
          empty: true,
        },
        {
          columnId: C.which,
          label: 'Which, and what to do first',
          value: { kind: 'text' },
          empty: true,
        },
        { ...unit, empty: true },
        quantity(C.needed, 'Needed'),
        { ...quantity(C.gets, 'To take now'), empty: true },
        { ...quantity(C.short, 'Short'), empty: true },
      ],
      parts: [
        {
          ...parts[0]!,
          rests: wholeLists(items),
        },
      ],
      speaksOf: 'period',
      ownStep: true,
      asks: [{ askId: UNDATED_TOO, label: 'Also records without a day' }],
      order: [{ columnId: C.day, direction: 'ascending' }],
      limits: { rows: 2_000 },
    },
    ...usedSource(definition, parts, item.slice(0, 4), unit, worthRests),
    traceSource(definition, ns, parts, unit),
    holdsSource(ns, parts, unit, places, items),
  ];
}

type Parts = EngineSourceDeclaration['parts'];
const is = (valueId: string, value: string): Condition => ({
  kind: 'comparison',
  schemaVersion: 'v6',
  operator: 'equal',
  left: { kind: 'engine', schemaVersion: 'v6', valueId },
  right: {
    kind: 'literal',
    schemaVersion: 'v6',
    scalar: { kind: 'text', value },
  },
});
const text = (
  columnId: string,
  label: string,
  empty = false,
): EngineColumnDeclaration => ({
  columnId,
  label,
  value: { kind: 'text' },
  ...(empty && { empty: true as const }),
});
const record = (
  columnId: string,
  label: string,
  titleId: string,
  typeIds: readonly string[],
): EngineColumnDeclaration => ({
  columnId,
  label,
  value: { kind: 'record', typeIds, title: { columnId: titleId } },
  empty: true,
});

/** GOODS-ODD-1: the goods used on the records whose lines take stock: what stock
 * gave, less what came back, with its cost in the books and what it counts on the
 * record; and what the list of stock did not have. */
function usedSource(
  definition: unknown,
  parts: Parts,
  item: readonly EngineColumnDeclaration[],
  unit: EngineColumnDeclaration,
  worthRests: EngineSourceDeclaration['parts'][number]['rests'],
): readonly EngineSourceDeclaration[] {
  const types = [
    ...new Set(
      rows(definition, 'operations').flatMap((operation) => {
        const host = (operation.lineStock as Json | undefined)?.host as
          Json | undefined;
        return active(operation) && host ? [String(host.entity)] : [];
      }),
    ),
  ].sort();
  const lists = types.map((type) => companyListOf(definition, type, true));
  if (!types.length || lists.includes(undefined)) return [];
  const money = (
    columnId: string,
    label: string,
    adds = true,
  ): EngineColumnDeclaration => ({
    columnId,
    label,
    value: { kind: 'money', currency: { columnId: C.currency } },
    ...(adds && { adds: true as const }),
    empty: true,
    rests: worthRests,
  });
  const seen = [
    C.forName,
    C.title,
    C.quantity,
    C.unit,
    C.usedHow,
    C.booksCost,
    C.recordCost,
    C.reason,
    C.day,
  ];
  const buttons = [
    { label: 'Settle', does: 'settleBeyond' },
    { label: 'Another cost for this record', does: 'sayWorkCost' },
  ];
  return [
    {
      sourceId: STOCK_USED_SOURCE,
      label: 'Goods used on a record',
      row: 'so many of one item that were used on a record: taken from stock and not put back, or used although the list of stock did not have them',
      explains:
        'The cost in the books is what the goods left stock at. The cost on this record is the same, unless a person who may see and change costs said another one for this record, with a reason: the books and the value of the stock then stay as they are. Goods the list did not have move no stock and are in no books: they count on the record at an estimate until somebody settles them.',
      parts: [
        {
          ...parts[0]!,
          rests: wholeLists([
            ...new Set([
              ...parts[0]!.rests.queryIds,
              ...lists.flatMap((one) => one ?? []),
            ]),
          ]),
        },
      ],
      columns: [
        {
          columnId: C.forRecord,
          label: 'Record',
          value: {
            kind: 'record',
            typeIds: types,
            title: { columnId: C.forName },
          },
        },
        text(C.forName, 'Record, by name'),
        ...item,
        unit,
        quantity(C.quantity, 'Quantity'),
        { columnId: C.usedHow, label: 'How', value: choice(USED_HOW) },
        {
          columnId: C.currency,
          label: 'Currency',
          value: { kind: 'text' },
          empty: true,
          rests: worthRests,
        },
        money(C.booksCost, 'Cost in the books'),
        money(C.recordCost, 'Cost on this record'),
        money(C.oneCounts, 'What one counts, where it was said', false),
        {
          columnId: C.costChanged,
          label: 'Another cost was said',
          value: { kind: 'yesNo' },
          empty: true,
          rests: worthRests,
        },
        text(C.reason, 'Why', true),
        text(C.saidBy, 'Said by', true),
        { columnId: C.day, label: 'Day', value: { kind: 'date' } },
        { columnId: C.can, label: 'Still counts', value: { kind: 'yesNo' } },
      ],
      standsFor: { columnId: C.forRecord },
      // What is settled whole keeps its row and has no button.
      actsWhen: { columnId: C.can },
      narrowedBy: [C.forRecord],
      speaksOf: 'now',
      companies: 'one',
      order: [{ columnId: C.day, direction: 'descending' }],
      limits: { rows: 1_000_000 },
      ready: [
        {
          label: 'Goods used on records',
          views: [
            {
              label: 'To settle',
              columns: seen,
              sort: [{ column: C.day, direction: 'ascending' }],
              conditions: is(C.usedHow, 'open'),
              totals: [C.recordCost],
            },
            {
              label: 'Another cost was said',
              columns: seen,
              sort: [{ column: C.day, direction: 'descending' }],
              conditions: {
                kind: 'comparison',
                schemaVersion: 'v6',
                operator: 'equal',
                left: {
                  kind: 'engine',
                  schemaVersion: 'v6',
                  valueId: C.costChanged,
                },
                right: {
                  kind: 'literal',
                  schemaVersion: 'v6',
                  scalar: { kind: 'boolean', value: true },
                },
              },
              totals: [C.booksCost, C.recordCost],
            },
            {
              label: 'Everything',
              columns: seen,
              sort: [{ column: C.day, direction: 'descending' }],
              totals: [C.booksCost, C.recordCost],
            },
          ],
          buttons,
        },
      ],
    },
  ];
}

/** LOT-TRACE-1: what a number went into and who got it, and what went into it
 * and who delivered it. Every name is read as the person who asks. */
function traceSource(
  definition: unknown,
  ns: string,
  parts: Parts,
  unit: EngineColumnDeclaration,
): EngineSourceDeclaration {
  const every = rows(definition, 'entities').flatMap((e) =>
    active(e) ? [String(e.entityId)] : [],
  );
  const seen = [
    C.way,
    C.step,
    C.happened,
    C.title,
    C.number,
    C.followed,
    C.quantity,
    C.unit,
    C.day,
    C.back,
    C.backOn,
    C.paperName,
    C.forName,
    C.partnerName,
    C.there,
    C.isHeld,
  ];
  const only = (label: string, ...happened: readonly string[]) => ({
    label,
    columns: seen,
    sort: [{ column: C.step, direction: 'ascending' as const }],
    conditions: {
      kind: 'any' as const,
      schemaVersion: 'v6' as const,
      terms: happened.map((one) => is(C.happened, one)),
    },
  });
  return {
    sourceId: STOCK_TRACE_SOURCE,
    label: 'Follow a number',
    row: 'one thing that happened with the number, or with something it went into or was made of',
    explains:
      'It starts at the lot or serial number you type and goes both ways, step by step: what it was taken for, what was finished on that record and who got it; and what went into it and who delivered it. Nobody records which lot went into which piece, so every number taken for a record counts as in everything that was finished on it. Goods that only came in for the same record are listed too, and it is not recorded whether they were made there: the way ends with them. Whoever had some of it and gave it back is listed too, after the others of that step, with how much came back. A finish that was undone is left out. Goods without a number end a way as well. A number that is on two items is followed for each by itself. Goods that went to another company of yours are followed there, on that company’s own list.',
    parts,
    columns: [
      text(C.asked, 'Followed from'),
      { columnId: C.way, label: 'Way', value: choice(TRACE_WAY) },
      {
        columnId: C.step,
        label: 'Step',
        value: { kind: 'count', unit: 'steps' },
      },
      {
        columnId: C.happened,
        label: 'What happened',
        value: choice(TRACE_HAPPENED),
      },
      record(C.item, 'Item', C.title, [STOCK_PART.thing.in(ns)]),
      text(C.title, 'Item name'),
      text(C.number, 'Lot or number', true),
      {
        columnId: C.followed,
        label: 'Can it be followed',
        value: choice(TRACE_FOLLOWED),
      },
      unit,
      { ...quantity(C.quantity, 'Quantity'), empty: true },
      {
        columnId: C.day,
        label: 'Day',
        value: { kind: 'date' },
        empty: true,
      },
      { ...quantity(C.back, 'Came back'), empty: true },
      {
        columnId: C.backOn,
        label: 'Came back, last on',
        value: { kind: 'date' },
        empty: true,
      },
      record(C.paper, 'Paper', C.paperName, every),
      text(C.paperName, 'Paper, by name', true),
      record(C.forRecord, 'For', C.forName, every),
      text(C.forName, 'For, by name', true),
      record(C.partner, 'Partner', C.partnerName, [STOCK_PART.partner.in(ns)]),
      text(C.partnerName, 'Partner, by name', true),
      { ...quantity(C.there, 'Still there'), empty: true },
      {
        columnId: C.isHeld,
        label: 'Is it on hold',
        value: choice(IS_HELD),
      },
    ],
    standsFor: { columnId: C.item },
    answersText: true,
    ownWords: true,
    ownStep: true,
    judged: true,
    speaksOf: 'now',
    companies: 'one',
    order: [
      { columnId: C.asked, direction: 'ascending' },
      { columnId: C.way, direction: 'ascending' },
      { columnId: C.step, direction: 'ascending' },
    ],
    limits: { rows: TRACE_ROWS },
    ready: [
      {
        label: 'Follow a number',
        views: [
          {
            label: 'Everything',
            columns: seen,
            sort: [
              { column: C.way, direction: 'ascending' },
              { column: C.step, direction: 'ascending' },
            ],
          },
          only(
            'Went to',
            'went',
            'for_partner',
            'handed',
            'returned',
            'to_own',
            'all_back',
          ),
          only('Came from', 'came', 'entered'),
        ],
        buttons: [{ label: 'Hold', does: 'holdTraced' }],
      },
    ],
  };
}

/** LOT-TRACE-1: every hold of a company with its reason, also when it ended,
 * and the places that are marked on their own page but hold nothing back. */
function holdsSource(
  ns: string,
  parts: Parts,
  unit: EngineColumnDeclaration,
  places: readonly string[],
  items: readonly string[],
): EngineSourceDeclaration {
  const seen = [
    C.hold,
    C.whatName,
    C.number,
    C.there,
    C.unit,
    C.reason,
    C.heldBy,
    C.since,
    C.neededBy,
    C.endReason,
    C.endedBy,
    C.ended,
  ];
  return {
    sourceId: STOCK_HOLDS_SOURCE,
    label: 'Held stock',
    row: 'one hold on a lot, a number or a place, or one place that is marked as not usable',
    explains:
      'What is held cannot leave by any way until it is released. A hold on a lot or number holds it wherever it lies. A hold on a place holds everything in it and in the places inside it. A place that is only marked, for example as quarantine, holds nothing back: its stock is not offered, but it can still leave. Hold the place to stop it.',
    parts: parts.map((part) => ({
      ...part,
      rests: wholeLists([...part.rests.queryIds, ...items, ...places]),
    })),
    columns: [
      { columnId: C.hold, label: 'How it stands', value: choice(HOLD_STANDS) },
      record(C.what, 'What', C.whatName, [
        STOCK_PART.thing.in(ns),
        STOCK_PART.place.in(ns),
      ]),
      text(C.whatName, 'What, by name'),
      text(C.number, 'Lot or number', true),
      { ...unit, empty: true },
      { ...quantity(C.there, 'There'), empty: true },
      text(C.reason, 'Why', true),
      text(C.heldBy, 'Held by', true),
      {
        columnId: C.neededBy,
        label: 'Who still counts on it',
        value: { kind: 'text' },
        empty: true,
        known: 'shown',
      },
      {
        columnId: C.since,
        label: 'Held since',
        value: { kind: 'instant' },
        empty: true,
      },
      {
        columnId: C.toSupplier,
        label: 'May go back to the supplier',
        value: choice({ yes: 'Yes', no: 'No' }),
        empty: true,
      },
      text(C.endReason, 'Why released', true),
      text(C.endedBy, 'Released by', true),
      {
        columnId: C.ended,
        label: 'Released on',
        value: { kind: 'instant' },
        empty: true,
      },
      { columnId: C.can, label: 'Can be released', value: { kind: 'yesNo' } },
    ],
    standsFor: { columnId: C.what },
    actsWhen: { columnId: C.can },
    speaksOf: 'now',
    companies: 'one',
    narrowedBy: [C.what],
    order: [{ columnId: C.since, direction: 'descending' }],
    limits: { rows: 20_000 },
    ready: [
      {
        label: 'Held stock',
        views: [
          {
            label: 'Held now',
            columns: seen.slice(0, 9),
            sort: [{ column: C.since, direction: 'descending' }],
            conditions: is(C.hold, 'held'),
          },
          {
            label: 'All, with those released',
            columns: seen,
            sort: [{ column: C.since, direction: 'descending' }],
          },
        ],
        buttons: [{ label: 'Release', does: 'releaseStock' }],
      },
    ],
  };
}

registerEngineSourceProvider({
  provider: STOCK_PROVIDER,
  sources: stockSources,
});
