/**
 * BOOKS-REPORT-1: what the stock engine lists, in its own words: each movement,
 * what stood at the end of a day, the lots and numbers that are there now, and
 * what is free at each place. It knows no report and no page.
 */
import {
  registerEngineSourceProvider,
  wholeLists,
  type EngineColumnDeclaration,
  type EngineSourceDeclaration,
  type EngineValue,
} from './engine-sources.js';
import { isMovementEntity } from './item-costs.js';
import { active, rows, target, type Json } from './record-fact.js';
import { companyListOf } from './step-deadline.js';
import { structureBindings } from './structure.js';

export const STOCK_PROVIDER = 'northstar.stock';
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
  itemName: `${NS}item_name`,
  code: `${NS}item_code`,
  place: `${NS}place`,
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
} as const;
const C = STOCK_COLUMNS;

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
  supplier_return: ['Sent back to the supplier', 'send_back'],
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
        typeIds: [`${ns}:entity.item`],
        title: { columnId: C.itemName },
      },
      rests: wholeLists(items),
    },
    {
      columnId: C.itemName,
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
      columnId: C.place,
      label: 'Place',
      value: { kind: 'text' },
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
              quantity(C.held, 'Held'),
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
                rests: wholeLists([
                  ...movements,
                  ...holds,
                  ...listRests,
                ]),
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
        { columnId: C.itemName, label: 'What', value: { kind: 'text' } },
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
  ];
}

registerEngineSourceProvider({
  provider: STOCK_PROVIDER,
  sources: stockSources,
});
