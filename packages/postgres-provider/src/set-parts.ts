/**
 * SETS-1: a line that stands for a set (`lineStock.host.sets`). The lines that
 * take stock are made by the lines of another table of the same record: each
 * names a parts list, or an item one of them makes, and its parts stand as
 * ordinary stock lines that name it. This file says what those lines have to
 * be; the interpreter writes them in the save of the line itself, by the same
 * steps as any other line. No posting, hold or slip knows a set.
 *
 * `each` is written once, when the line is made, and read from there after
 * that: a later version of the list changes no saved line.
 */
import type { Pool, PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { TrustedRequestContext } from '@north-star/runtime';

import {
  decimalUnits,
  unitsDecimal,
  type LineStockBinding,
} from '../../canonical-model/src/line-stock.js';
import {
  listOf,
  MadePlanRefusal,
  partsOfList,
  type PlanList,
} from '../../canonical-model/src/made-plan.js';
import {
  STRUCTURE_MAXIMUM_DEPTH,
  STRUCTURE_MAXIMUM_ROWS,
  decimalFraction,
  roundedDecimal,
  structureBindings,
  type StructureBinding,
} from '../../canonical-model/src/structure.js';
import {
  frozenLineStockBindings,
  lineStockMachines,
  LineStockStorage,
} from './line-stock-guard.js';
import {
  heldForLines,
  holdColumns,
  readLinesOf,
  slipLinesOf,
  stockedItemOf,
} from './line-stock-hold.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { withRecordRead } from './record-writer-transaction.js';

/** More parts than this for one line are refused by name, never cut off. */
export const SET_PARTS_CAP = 200;
export const SET_PARTS_REFUSED = 'LINE_STOCK_SET_PARTS';

type Sets = NonNullable<LineStockBinding['host']['sets']>;
export interface SetsRule {
  readonly host: LineStockBinding['host'] & { readonly sets: Sets };
  readonly noun: string;
  /** The type of the lines that name a set. */
  readonly from: string;
  /** The link by which those lines take goods of their own, where they do. */
  readonly ownItem: string | null;
  /** Their own Take, where they have one. */
  readonly own: {
    readonly operationId: string;
    readonly binding: LineStockBinding;
  } | null;
}
interface Fraction {
  readonly n: bigint;
  readonly d: bigint;
}

/** Said to the person; nothing is written. */
export class SetPartsRefusal extends Error {
  constructor(
    sentence: string,
    /** The same without a word of a parts list, for a person who may not read
     * those; absent where the sentence names none. */
    readonly unnamed?: string,
    /** What the sentence names: a parts list, or a part. */
    readonly names: 'list' | 'part' = 'list',
  ) {
    super(sentence);
    this.name = 'SetPartsRefusal';
  }
}
const refuse = (sentence: string): never => {
  throw new SetPartsRefusal(sentence);
};
/** `said` with the part, and without it for who may not read the parts. */
const refusePart = (
  said: (part: string) => string,
  sku: string | null,
): never => {
  throw new SetPartsRefusal(said(sku ?? 'a part'), said('a part'), 'part');
};

/** Every rule of this release, with the type of the lines that name a set. */
export function setsRules(
  target: Pick<StorageTargetPayloadV1, 'relations'>,
  catalog: unknown,
): readonly SetsRule[] {
  const bindings = frozenLineStockBindings(catalog);
  return bindings.flatMap(({ binding }) => {
    const { host, noun } = binding;
    if (!host.sets) return [];
    const from = target.relations.find(
      (r) => r.relationId === host.sets!.lines,
    )?.sourceEntityId;
    if (!from) throw new Error('set parts: the lines are not stored');
    const own =
      bindings.find((one) => one.binding.host.lineEntity === from) ?? null;
    return [
      {
        host: { ...host, sets: host.sets },
        noun,
        from,
        ownItem: own?.binding.host.item ?? null,
        own,
      },
    ];
  });
}
/** Whether a write of this type can make, change or take off parts. */
export const makesSetParts = (catalog: unknown, entityId: string): boolean =>
  frozenLineStockBindings(catalog).some(
    ({ binding: { host } }) =>
      host.sets !== undefined &&
      // The parent relation of a line table is named after its type.
      host.sets.lines ===
        `${entityId.replace(':entity.', ':relation.')}_parent`,
  );
/** Whether lines of this type can be the parts of a set. */
export const areSetParts = (catalog: unknown, entityId: string): boolean =>
  frozenLineStockBindings(catalog).some(
    ({ binding: { host } }) =>
      host.sets !== undefined && host.lineEntity === entityId,
  );

const times = (a: Fraction, b: Fraction): Fraction => ({
  n: a.n * b.n,
  d: a.d * b.d,
});
const distance = (a: Fraction, b: Fraction): Fraction => {
  const n = a.n * b.d - b.n * a.d;
  return { n: n < 0n ? -n : n, d: a.d * b.d };
};
const isZero = (text: string) => /^-?0+(?:\.0+)?$/u.test(text);
const numberFieldOf = (lineEntity: string) =>
  `${lineEntity.replace(':entity.', ':field.')}_line_number`;
const HERE = (alias: string) =>
  `${alias}.tenant_id = north_star_internal.trusted_tenant_id()
        AND ${alias}.environment_id = north_star_internal.trusted_environment_id()`;

type Host = Pick<LineStockBinding['host'], 'entity'>;
const itemEntity = (host: Host) => stockedItemOf({ host }).entityId;

interface ItemRow {
  readonly id: string;
  readonly sku: string | null;
  readonly name: string | null;
  readonly stocked: boolean;
}
async function readItems(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  host: Host,
  ids: readonly string[],
): Promise<readonly ItemRow[]> {
  const named = stockedItemOf({ host });
  const item = target.entities.find((e) => e.entityId === named.entityId);
  const column = (fieldId: string) =>
    item?.columns.find((c) => c.canonicalFieldId === fieldId)?.physicalName;
  const policy = column(named.policy);
  const sku = column(named.label);
  const name = column(named.name);
  if (!item || !policy || !sku || !name)
    throw new Error('set parts: no item is stored');
  const { rows } = await client.query<ItemRow>(
    `SELECT i."${item.recordIdentity.column}"::text AS id, i."${sku}"::text AS sku, i."${name}"::text AS name,
            COALESCE(i."${policy}" = $2, false) AS stocked
       FROM north_star_module."${item.physicalTableName}" i
      WHERE ${HERE('i')} AND i."${item.recordIdentity.column}" = ANY($1::uuid[])`,
    [[...ids], named.stocked],
  );
  return rows;
}

export interface Thing {
  readonly entityId: string;
  readonly recordId: string;
}
/** The parts lists some things are made of, and the items on them. */
export interface OpenedLists {
  readonly lists: ReadonlyMap<string, PlanList>;
  readonly items: ReadonlyMap<string, ItemRow>;
}

/**
 * Every list that opening these things can meet, level by level: the lists
 * their lines name and those that make an item not kept in stock. One read of
 * each kind a level, however many things are asked for.
 */
export async function readOpened(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  host: Host,
  things: readonly Thing[],
  company: string,
): Promise<OpenedLists> {
  const structures = structureBindings(catalog).flatMap(({ binding }) =>
    binding.item === undefined ? [] : [{ ...binding, item: binding.item }],
  );
  const storage = new LineStockStorage(target);
  const lists = new Map<string, PlanList>();
  const items = new Map<string, ItemRow>();
  const itemType = itemEntity(host);
  let wantedLists = new Set(
    things.flatMap((t) => (t.entityId === itemType ? [] : [t.recordId])),
  );
  let wantedItems = new Set(
    things.flatMap((t) => (t.entityId === itemType ? [t.recordId] : [])),
  );
  let lines = 0;
  // One level more than may stand inside each other: that one refuses by name.
  for (
    let level = 0;
    level <= STRUCTURE_MAXIMUM_DEPTH + 1 &&
    (wantedLists.size || wantedItems.size);
    level++
  ) {
    const met = wantedItems.size
      ? await readItems(client, target, host, [...wantedItems])
      : [];
    for (const row of met) items.set(row.id, row);
    const opens = met.flatMap(({ id, stocked }) => (stocked ? [] : [id]));
    const nextLists = new Set<string>();
    const nextItems = new Set<string>();
    for (const structure of structures) {
      const found = await readLists(client, storage, structure, company, {
        ids: [...wantedLists].filter((id) => !lists.has(id)),
        makes: structure.makes ? opens : [],
      });
      for (const list of found) {
        if (lists.has(list.listId)) continue;
        lists.set(list.listId, list);
        lines += list.lines.length;
        if (lines > STRUCTURE_MAXIMUM_ROWS)
          refuse(
            `Its parts lists have more than ${String(STRUCTURE_MAXIMUM_ROWS)} lines together.`,
          );
        if (list.makes && !items.has(list.makes)) nextItems.add(list.makes);
        for (const { itemId, childId } of list.lines) {
          if (childId && !lists.has(childId)) nextLists.add(childId);
          if (itemId && !items.has(itemId)) nextItems.add(itemId);
        }
      }
    }
    wantedLists = nextLists;
    wantedItems = nextItems;
  }
  return { lists, items };
}

async function readLists(
  client: PoolClient,
  storage: LineStockStorage,
  structure: StructureBinding & { readonly item: string },
  company: string,
  wanted: {
    readonly ids: readonly string[];
    readonly makes: readonly string[];
  },
): Promise<readonly PlanList[]> {
  if (!wanted.ids.length && !wanted.makes.length) return [];
  const list = storage.entity(structure.entity);
  const line = storage.entity(structure.lineEntity);
  const text = (column: string | undefined) =>
    column === undefined ? 'NULL::text' : `${column}::text`;
  // A list and its lines are those of the record's company, never another's.
  const ofCompany = (alias: string, type: typeof list) =>
    `${alias}.${storage.company(type)} = $1::uuid`;
  const heads = await client.query<{
    id: string;
    name: string | null;
    makes: string | null;
    batch: string | null;
    marked: boolean | null;
  }>(
    `SELECT s.${storage.id(list)}::text AS id, s.${storage.column(list, structure.title)}::text AS name,
            ${text(structure.makes && `s.${storage.relation(list, structure.makes)}`)} AS makes,
            ${text(structure.batch && `s.${storage.column(list, structure.batch)}`)} AS batch,
            ${structure.isDefault ? `COALESCE(s.${storage.column(list, structure.isDefault)}, false)` : 'NULL::boolean'} AS marked
       FROM ${storage.table(list)} s
      WHERE ${HERE('s')} AND ${ofCompany('s', list)}
        AND s.${storage.archived(list)} IS NULL
        AND (s.${storage.id(list)} = ANY($2::uuid[])${structure.makes ? ` OR s.${storage.relation(list, structure.makes)} = ANY($3::uuid[])` : ' OR ($3::uuid[] IS NULL)'})
      ORDER BY 1 LIMIT ${String(STRUCTURE_MAXIMUM_ROWS + 1)}`,
    [company, [...wanted.ids], [...wanted.makes]],
  );
  if (heads.rows.length > STRUCTURE_MAXIMUM_ROWS)
    refuse('There are more parts lists here than can be opened at once.');
  const rows = await client.query<{
    list: string;
    item: string | null;
    child: string | null;
    quantity: string | null;
    inside: boolean | null;
  }>(
    `SELECT l.${storage.relation(line, structure.lines)}::text AS list,
            l.${storage.relation(line, structure.item)}::text AS item,
            l.${storage.relation(line, structure.child)}::text AS child,
            l.${storage.column(line, structure.quantity)}::text AS quantity,
            ${structure.explode ? `l.${storage.column(line, structure.explode)}` : 'NULL::boolean'} AS inside
       FROM ${storage.table(line)} l
      WHERE ${HERE('l')} AND ${ofCompany('l', line)}
        AND l.${storage.archived(line)} IS NULL
        AND l.${storage.relation(line, structure.lines)} = ANY($2::uuid[])
      ORDER BY l.${storage.column(line, numberFieldOf(structure.lineEntity))}, l.${storage.id(line)}
      LIMIT ${String(STRUCTURE_MAXIMUM_ROWS + 1)}`,
    [company, heads.rows.map(({ id }) => id)],
  );
  const byList = Map.groupBy(rows.rows, (l) => l.list);
  return heads.rows.map((s) => ({
    listId: s.id,
    name: s.name?.trim() || 'A parts list',
    makes: s.makes,
    batch: s.batch,
    isDefault: s.marked,
    lines: (byList.get(s.id) ?? []).map((l) => ({
      itemId: l.item,
      childId: l.child,
      quantity: l.quantity,
      // As the parts list itself opens: only a plain "no" keeps it shut.
      inside: l.inside !== false,
    })),
  }));
}

export interface SetPart {
  readonly itemId: string;
  readonly sku: string | null;
  readonly name: string | null;
  /** How many of it one of the thing needs, exactly. */
  readonly each: Fraction;
}

/**
 * What one of a thing is made of, each item once, in the order of its list, by
 * the rule of the plan for made parts (`partsOfList`). Here an item that is not
 * kept in stock is opened too, where a list makes it; one kept in stock is
 * itself, whoever makes it; one that nothing makes is a service, and no part.
 */
export function partsOfThing(
  { lists, items }: OpenedLists,
  thing: Thing,
  host: Host,
): readonly SetPart[] {
  const all = [...lists.values()];
  const nameOf = (itemId: string) => items.get(itemId)?.sku ?? 'An item';
  const opened = (itemId: string): string | null => {
    const item = items.get(itemId);
    if (!item)
      throw new MadePlanRefusal(
        'A parts list names an item that is not available.',
      );
    if (item.stocked) return null;
    const list = listOf(all, itemId);
    if (list && 'names' in list)
      throw new MadePlanRefusal(
        `${nameOf(itemId)} has more than one parts list, and which one counts is not said: ${list.names.join(', ')}. Mark one as the default.`,
      );
    return list?.listId ?? null;
  };
  const make = (): readonly SetPart[] => {
    let listId: string | null = thing.recordId;
    if (thing.entityId === itemEntity(host)) {
      const item = items.get(thing.recordId);
      if (item?.stocked)
        return [
          {
            itemId: item.id,
            sku: item.sku,
            name: item.name,
            each: { n: 1n, d: 1n },
          },
        ];
      listId = opened(thing.recordId);
      if (listId === null) return [];
    }
    if (!lists.has(listId))
      throw new MadePlanRefusal(
        'The parts list is archived or cannot be read.',
      );
    return partsOfList(lists, listId, opened).flatMap(({ itemId, n, d }) => {
      const item = items.get(itemId)!;
      return item.stocked
        ? [{ itemId, sku: item.sku, name: item.name, each: { n, d } }]
        : [];
    });
  };
  try {
    const parts = make();
    if (parts.length > SET_PARTS_CAP)
      refuse(
        `It has more than ${String(SET_PARTS_CAP)} parts, which is more than one line can take.`,
      );
    return parts;
  } catch (error) {
    if (error instanceof MadePlanRefusal)
      throw new SetPartsRefusal(
        error.message,
        'What it names cannot be taken apart as its parts list stands. Ask whoever keeps the parts lists.',
      );
    throw error;
  }
}

/** One thing alone. */
async function openThing(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  host: Host,
  thing: Thing,
  company: string,
): Promise<readonly SetPart[]> {
  return partsOfThing(
    await readOpened(client, target, catalog, host, [thing], company),
    thing,
    host,
  );
}

export interface SetLine {
  readonly id: string;
  readonly number: string;
  readonly hostId: string;
  readonly company: string;
  readonly archivedAt: string | null;
  readonly thing: string | null;
  readonly quantity: string | null;
  /** The goods the line takes itself, where its table does. */
  readonly own: string | null;
}
/** Lines that name a set, as they are stored. */
async function readSetLines(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  { host: { sets }, from, ownItem }: SetsRule,
  company: string | null,
  by: { readonly lineId: string } | { readonly hostId: string },
): Promise<readonly SetLine[]> {
  const storage = new LineStockStorage(target);
  const line = storage.entity(from);
  const number = storage.column(line, numberFieldOf(from));
  const { rows } = await client.query<SetLine>(
    `SELECT l.${storage.id(line)}::text AS id,
            l.${number}::text AS number,
            l.${storage.relation(line, sets.lines)}::text AS "hostId",
            l.${storage.company(line)}::text AS company,
            l.${storage.archived(line)}::text AS "archivedAt",
            l.${storage.relation(line, sets.thing)}::text AS thing,
            trim_scale(l.${storage.column(line, sets.quantity)}::numeric)::text AS quantity,
            ${ownItem === null ? 'NULL::text' : `l.${storage.relation(line, ownItem)}::text`} AS own
       FROM ${storage.table(line)} l
      WHERE ${HERE('l')}
        AND ($1::uuid IS NULL OR l.${storage.company(line)} = $1::uuid)
        AND ${
          'lineId' in by
            ? `l.${storage.id(line)}`
            : `l.${storage.archived(line)} IS NULL AND l.${storage.relation(line, sets.lines)}`
        } = $2::uuid
      ORDER BY l.${number}, l.${storage.id(line)}`,
    [company, 'lineId' in by ? by.lineId : by.hostId],
  );
  return rows;
}

export interface StoredPart {
  readonly id: string;
  readonly number: string;
  readonly of: string;
  readonly revision: number;
  readonly archivedAt: string | null;
  readonly quantity: string | null;
  readonly each: string | null;
  readonly sku: string | null;
}
/** The parts that name one of these lines, live or removed. */
async function readParts(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  { host }: SetsRule,
  company: string,
  lineIds: readonly string[],
): Promise<readonly StoredPart[]> {
  const storage = new LineStockStorage(target);
  const line = storage.entity(host.lineEntity);
  const number = storage.column(line, numberFieldOf(host.lineEntity));
  const { rows } = await client.query<
    Omit<StoredPart, 'revision' | 'sku'> & {
      revision: string;
      item: string | null;
    }
  >(
    `SELECT p.${storage.id(line)}::text AS id,
            p.${number}::text AS number,
            p.${storage.relation(line, host.sets.of)}::text AS "of",
            p.${storage.revision(line)}::text AS revision,
            p.${storage.archived(line)}::text AS "archivedAt",
            p.${storage.relation(line, host.item)}::text AS item,
            trim_scale(p.${storage.column(line, host.quantity)}::numeric)::text AS quantity,
            trim_scale(p.${storage.column(line, host.sets.each)}::numeric)::text AS each
       FROM ${storage.table(line)} p
      WHERE ${HERE('p')} AND p.${storage.company(line)} = $1::uuid
        AND p.${storage.relation(line, host.sets.of)} = ANY($2::uuid[])
      ORDER BY p.${number}, p.${storage.id(line)}`,
    [company, [...lineIds]],
  );
  const items = new Map(
    (
      await readItems(
        client,
        target,
        host,
        rows.flatMap(({ item }) => item ?? []),
      )
    ).map((one) => [one.id, one.sku]),
  );
  return rows.map(({ item, ...row }) => ({
    ...row,
    revision: Number(row.revision),
    sku: item === null ? null : (items.get(item) ?? null),
  }));
}

/** Whether the record has stock lines that name no line: parts somebody wrote
 * by hand before lines stood for sets, or goods beside them. */
async function hasLoose(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  { host }: SetsRule,
  company: string,
  hostId: string,
): Promise<boolean> {
  const storage = new LineStockStorage(target);
  const line = storage.entity(host.lineEntity);
  const { rowCount } = await client.query(
    `SELECT 1 FROM ${storage.table(line)} p
      WHERE ${HERE('p')} AND p.${storage.company(line)} = $1::uuid
        AND p.${storage.relation(line, host.lines)} = $2::uuid
        AND p.${storage.relation(line, host.sets.of)} IS NULL
        AND p.${storage.relation(line, host.item)} IS NOT NULL
        AND p.${storage.archived(line)} IS NULL LIMIT 1`,
    [company, hostId],
  );
  return rowCount === 1;
}

const scaleOf = (
  target: StorageTargetPayloadV1,
  { host }: SetsRule,
  fieldId: string,
): number =>
  target.entities
    .find((e) => e.entityId === host.lineEntity)
    ?.columns.find((c) => c.canonicalFieldId === fieldId)?.fieldContract.bounds
    .scale ?? 0;

/**
 * How many of a part so many sets need, by what the part keeps for one: the one
 * place that says it, for the write and for the question of Take. Rounded to
 * the nearest once. `each` is cut at its last place, so the product may be off
 * by half of that for each set; anything beyond is a figure the quantity cannot
 * hold (2.5 of whole ones) and is none: null.
 */
export function neededOf(
  each: string,
  sets: string,
  places: { readonly quantity: number; readonly each: number },
): string | null {
  const many = decimalFraction(sets);
  const product = times(decimalFraction(each), many);
  const said = roundedDecimal(product.n, product.d, places.quantity);
  const off = distance(decimalFraction(said), product);
  const most: Fraction = {
    n: many.n < 0n ? -many.n : many.n,
    d: many.d * 2n * 10n ** BigInt(places.each),
  };
  return off.n * most.d <= most.n * off.d ? said : null;
}
const placesOf = (target: StorageTargetPayloadV1, rule: SetsRule) => ({
  quantity: scaleOf(target, rule, rule.host.quantity),
  each: scaleOf(target, rule, rule.host.sets.each),
});

/** What has to be written so that the parts say what their line says. */
export type PartDeed =
  | {
      readonly kind: 'createRecordEffect';
      readonly values: Readonly<Record<string, string>>;
      readonly relations: Readonly<Record<string, string>>;
    }
  | {
      readonly kind: 'updateRecordEffect';
      readonly recordId: string;
      readonly revision: number;
      readonly values: Readonly<Record<string, string>>;
    }
  | {
      readonly kind: 'archiveRecordEffect' | 'restoreRecordEffect';
      readonly recordId: string;
      readonly revision: number;
    };
export interface PartDeeds {
  readonly entityId: string;
  readonly company: string;
  /** The number of the line they are parts of. */
  readonly line: string;
  /** The types of the lists they were read from. */
  readonly lists: readonly string[];
  readonly deeds: readonly PartDeed[];
}

/** A refusal with the line it was read for. */
const forLine = async <T>(line: SetLine, run: () => Promise<T>): Promise<T> => {
  try {
    return await run();
  } catch (error) {
    if (error instanceof SetPartsRefusal)
      throw new SetPartsRefusal(
        `Line ${line.number}: ${error.message}`,
        error.unnamed && `Line ${line.number}: ${error.unnamed}`,
        error.names,
      );
    throw error;
  }
};
const thingOf = (
  target: StorageTargetPayloadV1,
  { host: { sets } }: SetsRule,
  recordId: string,
): Thing => ({
  entityId: target.relations.find((r) => r.relationId === sets.thing)!
    .targetEntityId,
  recordId,
});
/** What a line stands for; null where its goods leave from the line itself. */
async function partsOfLine(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  rule: SetsRule,
  line: Pick<SetLine, 'number' | 'thing' | 'own' | 'company'>,
): Promise<readonly SetPart[]> {
  if (line.thing === null) return [];
  if (rule.ownItem !== null && line.own !== null) {
    const [own] = await readItems(client, target, rule.host, [line.own]);
    // Goods from the shelf leave from their own line, never twice.
    if (own?.stocked) {
      if (rule.host.sets.thing === rule.ownItem) return [];
      refuse(
        `It names ${own.sku ?? 'goods'} from the shelf and a set as well, and would take both. Leave one of the two empty.`,
      );
    }
  }
  return openThing(
    client,
    target,
    catalog,
    rule.host,
    thingOf(target, rule, line.thing),
    line.company,
  );
}

/** What a line has of its own: goods that left the stock from the line itself
 * and are not back, on a waiting slip too, and goods held for it. */
interface OwnGoods {
  readonly out: bigint;
  readonly held: bigint;
}
/**
 * The other half of the one answer (`linePartsSql`): the lines whose own goods
 * are out or held. While they are, no parts are written for them, however they
 * are asked for. Read under the lock of the record, which a Take holds too.
 */
async function ownGoods(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  { own }: SetsRule,
  lines: readonly Pick<SetLine, 'id' | 'hostId' | 'company'>[],
): Promise<ReadonlyMap<string, OwnGoods>> {
  const found = new Map<string, OwnGoods>();
  const [first] = lines;
  if (!own || !first) return found;
  const { company } = first;
  const { rows } = await client.query<{ tenant: string; environment: string }>(
    `SELECT north_star_internal.trusted_tenant_id()::text AS tenant,
            north_star_internal.trusted_environment_id()::text AS environment`,
  );
  const scope = {
    tenantId: rows[0]!.tenant,
    environmentId: rows[0]!.environment,
  };
  const slips = await slipLinesOf(
    client,
    target,
    new LineStockStorage(target),
    catalog,
    own.operationId,
    own.binding,
    lineStockMachines(catalog, own.operationId, own.binding),
    [...new Set(lines.map(({ hostId }) => hostId))],
    company,
  );
  const holds = holdColumns(target)
    ? await heldForLines(
        client,
        target,
        scope,
        company,
        lines.map(({ id }) => id),
      )
    : new Map<string, readonly { readonly quantity: string }[]>();
  for (const { id } of lines) {
    const out = slips.reduce(
      (sum, slip) =>
        slip.hostLineId === id && !slip.returned
          ? sum +
            decimalUnits(slip.quantity) -
            decimalUnits(slip.returnedQuantity ?? '0')
          : sum,
      0n,
    );
    const held = (holds.get(id) ?? []).reduce(
      (sum, hold) => sum + decimalUnits(hold.quantity),
      0n,
    );
    if (out > 0n || held > 0n) found.set(id, { out, held });
  }
  return found;
}
const ownGoodsSentence = (
  { number }: Pick<SetLine, 'number'>,
  { out, held }: OwnGoods,
): string =>
  out > 0n
    ? `Line ${number}: ${unitsDecimal(out)} of it left the stock from the line itself, so its parts are not written: both would leave. Put them back and save that line again as it is, or lower it to ${unitsDecimal(out)} and add a line for the rest.`
    : `Line ${number}: ${unitsDecimal(held)} of it are held for the line itself, so its parts are not written: both would be held. Let them go and save that line again as it is.`;

/** Whether a write names the set of a saved line. */
export const namesSet = (
  catalog: unknown,
  entityId: string,
  relationIds: readonly string[],
): boolean =>
  makesSetParts(catalog, entityId) &&
  frozenLineStockBindings(catalog).some(
    ({ binding: { host } }) =>
      host.sets !== undefined && relationIds.includes(host.sets.thing),
  );

/** What was asked of the line in this press. */
export interface SetLineWrite {
  readonly entityId: string;
  readonly recordId: string;
  /** Before it is archived, whose parts go first, since each names it. */
  readonly leaving?: true;
  /** A new line, one brought back, one whose number or thing changed, or one
   * saved again as it is: these get the parts they lack. Another change, such
   * as a price, adds none to an order that stood before sets were turned on. */
  readonly asks: boolean;
  readonly creates: boolean;
  /** Saved again just as it is: the way to ask for its parts, so it is told
   * why it gets none. */
  readonly again?: boolean;
  /** Brought back: the parts that went in the same press as the line. */
  readonly wentWith?: readonly string[];
}

export async function partDeeds(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  write: SetLineWrite,
): Promise<readonly PartDeeds[]> {
  const out: PartDeeds[] = [];
  for (const rule of setsRules(target, catalog)) {
    if (rule.from !== write.entityId) continue;
    const [line] = await readSetLines(client, target, rule, null, {
      lineId: write.recordId,
    });
    if (!line) continue;
    const { host } = rule;
    const { sets } = host;
    const places = placesOf(target, rule);
    const stored = await readParts(client, target, rule, line.company, [
      line.id,
    ]);
    const deeds: PartDeed[] = [];
    const add = () => {
      if (deeds.length)
        out.push({
          entityId: host.lineEntity,
          company: line.company,
          line: line.number,
          lists: structureBindings(catalog).map(
            ({ binding }) => binding.entity,
          ),
          deeds,
        });
    };
    if (write.leaving || line.archivedAt !== null) {
      for (const { id, revision, archivedAt } of stored)
        if (archivedAt === null)
          deeds.push({ kind: 'archiveRecordEffect', recordId: id, revision });
      add();
      continue;
    }
    const howMany = (sku: string | null, each: string) => {
      if (line.quantity === null || line.quantity.startsWith('-'))
        return refuse(
          `Line ${line.number} stands for a set, so say how many: a number that is not below zero.`,
        );
      return (
        neededOf(each, line.quantity, places) ??
        refusePart(
          (part) =>
            `Line ${line.number}: ${line.quantity!} of it need ${part} in a part of its unit that the quantity there cannot say. Order as many as make whole ones, or give that quantity more decimals.`,
          sku,
        )
      );
    };
    for (const part of stored) {
      let { revision } = part;
      if (part.archivedAt !== null) {
        if (!write.wentWith?.includes(part.id)) continue;
        deeds.push({
          kind: 'restoreRecordEffect',
          recordId: part.id,
          revision,
        });
        revision += 1;
      }
      const quantity = howMany(part.sku, part.each ?? '0');
      if (quantity !== part.quantity)
        deeds.push({
          kind: 'updateRecordEffect',
          recordId: part.id,
          revision,
          values: { [host.quantity]: quantity },
        });
    }
    if (
      (write.creates
        ? !stored.some(({ archivedAt }) => archivedAt === null)
        : !stored.length) &&
      write.asks &&
      // What somebody wrote by hand stands for it: never both.
      (write.creates ||
        !(await hasLoose(client, target, rule, line.company, line.hostId)))
    ) {
      let parts = await forLine(line, () =>
        partsOfLine(client, target, catalog, rule, line),
      );
      // One or the other: not on top of goods the line has of its own.
      const goods = parts.length
        ? (await ownGoods(client, target, catalog, rule, [line])).get(line.id)
        : undefined;
      if (goods) {
        if (write.again) refuse(ownGoodsSentence(line, goods));
        parts = [];
      }
      const storage = new LineStockStorage(target);
      const own = storage.entity(host.lineEntity);
      const numberField = numberFieldOf(host.lineEntity);
      const { rows: last } = await client.query<{ last: string }>(
        `SELECT COALESCE(max(p.${storage.column(own, numberField)}), 0)::text AS last
           FROM ${storage.table(own)} p
          WHERE ${HERE('p')} AND p.${storage.relation(own, host.lines)} = $1::uuid
            AND p.${storage.company(own)} = $2::uuid`,
        [line.hostId, line.company],
      );
      const first = Number(last[0]!.last) + 1;
      // What a person would have to type there: the words of the part.
      const words = own.columns.filter(
        (c) =>
          !c.nullable &&
          c.defaultSemantics !== 'declaredDefault' &&
          c.fieldContract.fieldKind === 'textFieldType',
      );
      for (const [at, part] of parts.entries()) {
        const each = roundedDecimal(part.each.n, part.each.d, places.each);
        if (isZero(each))
          refusePart(
            (named) =>
              `Line ${line.number}: one of it needs less of ${named} than can be said.`,
            part.sku,
          );
        deeds.push({
          kind: 'createRecordEffect',
          values: {
            ...Object.fromEntries(
              words.map((c) => [
                c.canonicalFieldId,
                [...(part.name?.trim() || part.sku || 'Part')]
                  .slice(0, c.fieldContract.bounds.maximumLength ?? 240)
                  .join(''),
              ]),
            ),
            [numberField]: String(first + at),
            [host.quantity]: howMany(part.sku, each),
            [sets.each]: each,
          },
          relations: {
            [host.lines]: line.hostId,
            [host.item]: part.itemId,
            [sets.of]: line.id,
          },
        });
      }
    }
    add();
  }
  return out;
}

/** The parts that were removed in the very press that removed their line: they
 * carry its moment (`markWentWith`). Asked before the line comes back. */
export async function wentWith(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  write: { readonly entityId: string; readonly recordId: string },
): Promise<readonly string[]> {
  const out: string[] = [];
  for (const rule of setsRules(target, catalog)) {
    if (rule.from !== write.entityId) continue;
    const [line] = await readSetLines(client, target, rule, null, {
      lineId: write.recordId,
    });
    if (!line?.archivedAt) continue;
    for (const part of await readParts(client, target, rule, line.company, [
      line.id,
    ]))
      if (part.archivedAt === line.archivedAt) out.push(part.id);
  }
  return out;
}
export async function markWentWith(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  write: { readonly entityId: string; readonly recordId: string },
  partIds: readonly string[],
): Promise<void> {
  if (!partIds.length) return;
  const storage = new LineStockStorage(target);
  for (const { from, host } of setsRules(target, catalog)) {
    if (from !== write.entityId) continue;
    const [line, part] = [
      storage.entity(from),
      storage.entity(host.lineEntity),
    ];
    await client.query(
      `UPDATE ${storage.table(part)} p SET ${storage.archived(part)} = l.${storage.archived(line)}
         FROM ${storage.table(line)} l
        WHERE ${HERE('p')} AND ${HERE('l')} AND l.${storage.id(line)} = $1::uuid
          AND p.${storage.relation(part, host.sets.of)} = l.${storage.id(line)}
          AND p.${storage.company(part)} = l.${storage.company(line)}
          AND p.${storage.id(part)} = ANY($2::uuid[])`,
      [write.recordId, [...partIds]],
    );
  }
}

/**
 * The rows a save of such a line, or of one of its parts, writes, in one order
 * for all: the line that names the set, its parts by identity, then the
 * company, and their record once (`lockSetHeader`). `waits: false` where the
 * record is held already: a line of it may then only be asked for.
 */
export async function lockSetLines(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  write: SetRowsWrite,
  waits = true,
): Promise<void> {
  const storage = new LineStockStorage(target);
  const nowait = waits ? '' : ' NOWAIT';
  const lock = (
    entity: ReturnType<LineStockStorage['entity']>,
    column: string,
    id: string,
    strength: string,
  ) =>
    client.query(
      `SELECT 1 FROM ${storage.table(entity)} x WHERE ${HERE('x')} AND x.${column} = $1::uuid
        ORDER BY x.${storage.id(entity)} FOR ${strength}${nowait}`,
      [id],
    );
  for (const { host, from } of setsRules(target, catalog)) {
    const line = storage.entity(from);
    const part = storage.entity(host.lineEntity);
    if (write.entityId === from && write.recordId !== null) {
      await lock(line, storage.id(line), write.recordId, 'UPDATE');
      await lock(
        part,
        storage.relation(part, host.sets.of),
        write.recordId,
        'UPDATE',
      );
    } else if (write.entityId === host.lineEntity) {
      const of =
        write.recordId === null
          ? given(write, host.sets.of)
          : await linkedFrom(
              client,
              storage,
              host.lineEntity,
              host.sets.of,
              write.recordId,
            );
      // A plain stock line has no line above it and keeps the order it has.
      if (of !== null) await lock(line, storage.id(line), of, 'NO KEY UPDATE');
    }
  }
}
/** The record of those lines, after them and the company: held once, in the
 * strongest lock any of it needs, so that nobody asks for more later. */
export async function lockSetHeader(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  write: SetRowsWrite,
): Promise<void> {
  const storage = new LineStockStorage(target);
  for (const { host, from } of setsRules(target, catalog)) {
    const parent =
      write.entityId === from
        ? host.sets.lines
        : write.entityId === host.lineEntity
          ? host.lines
          : null;
    if (parent === null) continue;
    const id =
      write.recordId === null
        ? given(write, parent)
        : await linkedFrom(
            client,
            storage,
            write.entityId,
            parent,
            write.recordId,
          );
    const header = storage.entity(host.entity);
    if (id !== null)
      await client.query(
        `SELECT 1 FROM ${storage.table(header)} x
          WHERE ${HERE('x')} AND x.${storage.id(header)} = $1::uuid
          ORDER BY x.${storage.company(header)} FOR NO KEY UPDATE`,
        [id],
      );
  }
}
interface SetRowsWrite {
  readonly entityId: string;
  /** Null for a new line. */
  readonly recordId: string | null;
  readonly relations: Readonly<Record<string, unknown>>;
}
const given = (write: SetRowsWrite, relationId: string) => {
  const value = write.relations[relationId];
  return typeof value === 'string' ? value : null;
};
async function linkedFrom(
  client: PoolClient,
  storage: LineStockStorage,
  entityId: string,
  relationId: string,
  id: string,
): Promise<string | null> {
  const entity = storage.entity(entityId);
  const { rows } = await client.query<{ id: string | null }>(
    `SELECT x.${storage.relation(entity, relationId)}::text AS id
       FROM ${storage.table(entity)} x
      WHERE ${HERE('x')} AND x.${storage.id(entity)} = $1::uuid
        AND x.${storage.relation(entity, relationId)} IS NOT NULL LIMIT 1`,
    [id],
  );
  return rows[0]?.id ?? null;
}

/**
 * The lines whose stock a save of such a line can hold or free, as writes of
 * their own: asked before any lock, for the one plan of stock keys. A list that
 * cannot be opened is said by the write itself.
 */
export async function partWrites(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  write: {
    readonly effectKind: string;
    readonly entityId: string;
    readonly recordId: string;
    readonly relations?: Readonly<Record<string, unknown>> | undefined;
  },
): Promise<
  readonly {
    readonly operationId: string;
    readonly effectKind: string;
    readonly entityId: string;
    readonly recordId: string;
    readonly relations?: Readonly<Record<string, unknown>>;
  }[]
> {
  const out: Awaited<ReturnType<typeof partWrites>>[number][] = [];
  if (!makesSetParts(catalog, write.entityId)) return out;
  for (const rule of setsRules(target, catalog)) {
    if (rule.from !== write.entityId) continue;
    const { host } = rule;
    const { sets } = host;
    const storage = new LineStockStorage(target);
    const text = (id: string) => {
      const value = write.relations?.[id];
      return typeof value === 'string' ? value : null;
    };
    const saved =
      write.effectKind === 'createRecordEffect'
        ? null
        : ((
            await readSetLines(client, target, rule, null, {
              lineId: write.recordId,
            })
          )[0] ?? null);
    const parts = saved
      ? await readParts(client, target, rule, saved.company, [saved.id])
      : [];
    if (parts.length) {
      for (const { id } of parts)
        out.push({
          operationId: '',
          effectKind: write.effectKind,
          entityId: host.lineEntity,
          recordId: id,
        });
      continue;
    }
    const hostId = saved?.hostId ?? text(sets.lines);
    const thing = text(sets.thing) ?? saved?.thing ?? null;
    if (!hostId || !thing || write.effectKind === 'archiveRecordEffect')
      continue;
    const header = storage.entity(host.entity);
    const { rows } = await client.query<{ company: string }>(
      `SELECT ${storage.company(header)}::text AS company FROM ${storage.table(header)}
        WHERE ${storage.id(header)} = $1::uuid`,
      [hostId],
    );
    for (const { company } of rows) {
      const found = await partsOfLine(client, target, catalog, rule, {
        number: '',
        company,
        thing,
        own: rule.ownItem ? (text(rule.ownItem) ?? saved?.own ?? null) : null,
      }).catch((error: unknown) => {
        if (error instanceof SetPartsRefusal) return [];
        throw error;
      });
      for (const { itemId } of found)
        out.push({
          operationId: '',
          effectKind: 'createRecordEffect',
          entityId: host.lineEntity,
          recordId: write.recordId,
          relations: { [host.lines]: hostId, [host.item]: itemId },
        });
    }
  }
  return out;
}

/**
 * What a person writes on a part of a set. They may take another number of it,
 * take it off, bring it back or add one: how many one set needs is then said by
 * the part itself (`each`), so that the next change of the line keeps it.
 * Returns what is written beside it; refused where the two would not agree.
 */
export async function partByHand(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  write: {
    readonly effectKind: string;
    readonly entityId: string;
    readonly recordId: string;
    readonly patch: Readonly<Record<string, unknown>>;
    readonly relations: Readonly<Record<string, unknown>>;
  },
): Promise<Readonly<Record<string, string>>> {
  const beside: Record<string, string> = {};
  const creates = write.effectKind === 'createRecordEffect';
  const restores = write.effectKind === 'restoreRecordEffect';
  if (!creates && !restores && write.effectKind !== 'updateRecordEffect')
    return beside;
  for (const rule of setsRules(target, catalog)) {
    const { host } = rule;
    const { sets } = host;
    if (host.lineEntity !== write.entityId) continue;
    const storage = new LineStockStorage(target);
    const own = storage.entity(host.lineEntity);
    const { rows } = creates
      ? { rows: [] }
      : await client.query<{
          of: string | null;
          quantity: string | null;
          each: string | null;
        }>(
          `SELECT p.${storage.relation(own, sets.of)}::text AS "of",
                  trim_scale(p.${storage.column(own, host.quantity)}::numeric)::text AS quantity,
                  trim_scale(p.${storage.column(own, sets.each)}::numeric)::text AS each
             FROM ${storage.table(own)} p
            WHERE ${HERE('p')} AND p.${storage.id(own)} = $1::uuid`,
          [write.recordId],
        );
    const stored = rows[0];
    const of = creates ? (write.relations[sets.of] ?? null) : stored?.of;
    /** A figure this write changes, or undefined. */
    const said = (fieldId: string, before: string | null | undefined) => {
      const value = write.patch[fieldId];
      if (value === undefined || value === null || value === '')
        return Object.hasOwn(write.patch, fieldId) && before ? null : undefined;
      const now = decimalFraction(String(value));
      if (before) {
        const was = decimalFraction(before);
        if (now.n * was.d === was.n * now.d) return undefined;
      }
      return String(value);
    };
    const quantity = said(host.quantity, stored?.quantity);
    const each = said(sets.each, stored?.each);
    if (typeof of !== 'string') {
      if (each)
        refuse(
          'This line is a part of no set, so how many one set needs is left empty. Nothing was saved.',
        );
      continue;
    }
    if (quantity === undefined && each === undefined && !creates && !restores)
      continue;
    const [line] = await readSetLines(client, target, rule, null, {
      lineId: of,
    });
    if (creates || restores) {
      // By hand neither: one part would take the place of the line's own goods.
      const goods =
        line &&
        (await ownGoods(client, target, catalog, rule, [line])).get(line.id);
      if (goods) refuse(`${ownGoodsSentence(line!, goods)} Nothing was saved.`);
      if (restores) continue;
    }
    if (!line || line.archivedAt !== null)
      return refuse('The line this is a part of is not there any more.');
    if (creates && (await takesItself(client, target, rule, line)))
      refuse(
        `Line ${line.number} takes goods from the shelf itself, so it has no parts. Leave empty what this is a part of; it then leaves beside it. Nothing was saved.`,
      );
    if (creates && write.relations[host.lines] !== line.hostId)
      refuse('A part belongs to the same record as the line it is a part of.');
    const places = placesOf(target, rule);
    const forOne = `Say how many of it one of line ${line.number} needs; then it follows that line.`;
    if (quantity === null || each === null) return refuse(forOne);
    const sets_ = line.quantity ?? '0';
    if (each !== undefined) {
      const needed = neededOf(each, sets_, places);
      if (
        needed === null ||
        (quantity !== undefined && !sameFigure(quantity, needed))
      )
        return refuse(
          `${each} for one and ${quantity ?? 'what the quantity can say'} in all do not fit the ${sets_} of line ${line.number}. ${forOne}`,
        );
      beside[host.quantity] = needed;
      continue;
    }
    if (quantity === undefined || isZero(sets_)) return refuse(forOne);
    const [all, many] = [decimalFraction(quantity), decimalFraction(sets_)];
    const one = roundedDecimal(all.n * many.d, all.d * many.n, places.each);
    const again = neededOf(one, sets_, places);
    if (again === null || !sameFigure(quantity, again)) return refuse(forOne);
    beside[sets.each] = one;
  }
  return beside;
}
const sameFigure = (a: string, b: string) => {
  const [x, y] = [decimalFraction(a), decimalFraction(b)];
  return x.n * y.d === y.n * x.d;
};

/**
 * Why a line may not go to another record, or be given another thing: it is a
 * part of a set, or it was taken apart. Null when it may.
 */
export async function setStays(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  write: {
    readonly entityId: string;
    readonly recordId: string;
    readonly moves: boolean;
    /** The link this write alone changes. */
    readonly link: { readonly relationId: string } | null;
  },
): Promise<string | null> {
  const storage = new LineStockStorage(target);
  for (const rule of setsRules(target, catalog)) {
    const { host } = rule;
    const { sets } = host;
    const { link, moves } = write;
    if (
      rule.from === write.entityId &&
      (moves ||
        link?.relationId === sets.thing ||
        link?.relationId === rule.ownItem)
    ) {
      const [line] = await readSetLines(client, target, rule, null, {
        lineId: write.recordId,
      });
      if (
        line &&
        (await readParts(client, target, rule, line.company, [line.id])).some(
          ({ archivedAt }) => archivedAt === null,
        )
      )
        return `Line ${line.number} was taken apart into its parts, which stay with it. Remove the line and add it ${moves ? 'on the other record' : 'again'}. Nothing was changed.`;
    }
    if (
      host.lineEntity === write.entityId &&
      (moves || link?.relationId === sets.of)
    ) {
      const own = storage.entity(host.lineEntity);
      const { rows } = await client.query<{ of: string | null }>(
        `SELECT p.${storage.relation(own, sets.of)}::text AS "of" FROM ${storage.table(own)} p
          WHERE ${HERE('p')} AND p.${storage.id(own)} = $1::uuid`,
        [write.recordId],
      );
      if (rows[0]?.of || link)
        return 'This line is a part of a set and stays with the line it is a part of. Nothing was changed.';
    }
  }
  return null;
}

/** Whether goods from the shelf leave from this line itself: its item is kept
 * in stock, and no parts stand for it. */
async function takesItself(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  rule: SetsRule,
  line: SetLine,
): Promise<boolean> {
  if (rule.own === null) return false;
  const [now] = await readLinesOf(
    client,
    target,
    new LineStockStorage(target),
    rule.own.binding,
    line.company,
    { lineIds: [line.id] },
  );
  return now?.stocked === true;
}

/**
 * Asked under the lock of the record by whatever holds or takes its stock: the
 * first line that stands for a set and whose parts do not say what it says.
 * Too few would be held, or leave, without a word. `notes`: the lines nothing
 * is held or taken for here, though they name a set, each with its reason.
 */
export async function setWithoutParts(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  binding: Pick<LineStockBinding, 'host'>,
  hostId: string,
  company: string,
): Promise<{
  readonly refused: string | null;
  readonly notes: readonly string[];
}> {
  const notes: string[] = [];
  const none = { refused: null, notes };
  const rule = setsRules(target, catalog).find(
    ({ host }) => host.lines === binding.host.lines,
  );
  if (!rule) return none;
  const lines = (
    await readSetLines(client, target, rule, company, { hostId })
  ).filter(({ thing, quantity }) => thing !== null && !isZero(quantity ?? '0'));
  if (!lines.length) return none;
  const places = placesOf(target, rule);
  const parts = Map.groupBy(
    await readParts(
      client,
      target,
      rule,
      company,
      lines.map(({ id }) => id),
    ),
    ({ of }) => of,
  );
  const shelf = new Set(
    rule.ownItem === rule.host.sets.thing
      ? (
          await readItems(
            client,
            target,
            rule.host,
            lines.flatMap(({ own }) => own ?? []),
          )
        ).flatMap(({ id, stocked }) => (stocked ? [id] : []))
      : [],
  );
  const goods = await ownGoods(client, target, catalog, rule, lines);
  let loose: boolean | undefined;
  for (const line of lines) {
    const all = parts.get(line.id) ?? [];
    const own = all.filter(({ archivedAt }) => archivedAt === null);
    if (
      own.length &&
      own.every(
        ({ each, quantity }) =>
          each !== null && quantity === neededOf(each, line.quantity!, places),
      )
    )
      continue;
    if (!own.length) {
      // Goods of its own: they leave from the line itself.
      if (line.own !== null && shelf.has(line.own)) continue;
      const out = goods.get(line.id);
      if (out && out.out > 0n) {
        if (out.out < decimalUnits(line.quantity!))
          notes.push(ownGoodsSentence(line, out));
        continue;
      }
    }
    if (!all.length) {
      const needs = await partsOfLine(client, target, catalog, rule, line).then(
        (found) => found.length > 0,
        (error: unknown) => {
          if (error instanceof SetPartsRefusal) return true;
          throw error;
        },
      );
      if (!needs) {
        if (
          thingOf(target, rule, line.thing!).entityId !== itemEntity(rule.host)
        )
          notes.push(
            `Line ${line.number} names a parts list with nothing on it that is kept in stock, so nothing is held or taken for it.`,
          );
        continue;
      }
      loose ??= await hasLoose(client, target, rule, company, hostId);
      if (loose) {
        notes.push(
          `Line ${line.number} stands for a set, and no parts are written for it, because this record has ${rule.noun} that were added by hand: those are taken as they are. If they do not stand for it, remove that line and add it again.`,
        );
        continue;
      }
    }
    return {
      refused: `Line ${line.number} stands for a set, and its ${rule.noun} are not on this record as it says. Save that line again as it is, or remove it and add it again; where this stage lets no line be changed, move the record back first.`,
      notes,
    };
  }
  return none;
}

/** What a move that held says of the sets on its record, as Take says it. */
export async function setNotesOfMove(
  pool: Pool,
  context: TrustedRequestContext,
  catalog: unknown,
  storageOf: (client: PoolClient) => Promise<StorageTargetPayloadV1>,
  move: { readonly operationId: string; readonly recordId: string },
): Promise<readonly string[]> {
  const holds = frozenLineStockBindings(catalog).filter(
    ({ binding: { host } }) =>
      host.sets !== undefined &&
      (host.hold?.placeMoves.includes(move.operationId) ||
        host.hold?.approvedMoves?.includes(move.operationId)),
  );
  if (!holds.length) return [];
  return withRecordRead(pool, context, async (client) => {
    const target = await storageOf(client);
    return withModuleRuntimeRole(client, async () => {
      const storage = new LineStockStorage(target);
      const notes: string[] = [];
      for (const { binding } of holds) {
        const host = storage.entity(binding.host.entity);
        const { rows } = await client.query<{ company: string }>(
          `SELECT h.${storage.company(host)}::text AS company FROM ${storage.table(host)} h
            WHERE ${HERE('h')} AND h.${storage.id(host)} = $1::uuid`,
          [move.recordId],
        );
        for (const { company } of rows)
          notes.push(
            ...(
              await setWithoutParts(
                client,
                target,
                catalog,
                binding,
                move.recordId,
                company,
              )
            ).notes,
          );
      }
      return notes;
    });
  });
}
