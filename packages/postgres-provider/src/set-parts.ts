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
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import type { LineStockBinding } from '../../canonical-model/src/line-stock.js';
import {
  STRUCTURE_MAXIMUM_DEPTH,
  StructureRefusal,
  decimalFraction,
  roundedDecimal,
  structureBindings,
  type StructureBinding,
  type StructureRow,
} from '../../canonical-model/src/structure.js';
import {
  frozenLineStockBindings,
  LineStockStorage,
} from './line-stock-guard.js';
import { explodeStructure } from './structure-read.js';

/** More parts than this for one line are refused by name, never cut off. */
export const SET_PARTS_CAP = 200;
export const SET_PARTS_REFUSED = 'LINE_STOCK_SET_PARTS';

type Sets = NonNullable<LineStockBinding['host']['sets']>;
export interface SetsRule {
  readonly host: LineStockBinding['host'] & { readonly sets: Sets };
  readonly noun: string;
  /** The type of the lines that name a set. */
  readonly from: string;
}
interface Fraction {
  readonly n: bigint;
  readonly d: bigint;
}

/** Said to the person; nothing is written. */
export class SetPartsRefusal extends Error {
  constructor(sentence: string) {
    super(sentence);
    this.name = 'SetPartsRefusal';
  }
}
const refuse = (sentence: string): never => {
  throw new SetPartsRefusal(sentence);
};

/** Every rule of this release, with the type of the lines that name a set. */
export function setsRules(
  target: Pick<StorageTargetPayloadV1, 'relations'>,
  catalog: unknown,
): readonly SetsRule[] {
  return frozenLineStockBindings(catalog).flatMap(({ binding }) => {
    const { host, noun } = binding;
    if (!host.sets) return [];
    const from = target.relations.find(
      (r) => r.relationId === host.sets!.lines,
    )?.sourceEntityId;
    if (!from) throw new Error('set parts: the lines are not stored');
    return [{ host: { ...host, sets: host.sets }, noun, from }];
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

const times = (a: Fraction, b: Fraction): Fraction => ({
  n: a.n * b.n,
  d: a.d * b.d,
});
const plus = (a: Fraction, b: Fraction): Fraction => ({
  n: a.n * b.d + b.n * a.d,
  d: a.d * b.d,
});
const ONE: Fraction = { n: 1n, d: 1n };
const isZero = (text: string) => /^-?0+(?:\.0+)?$/u.test(text);

const namespaceOf = (host: Pick<LineStockBinding['host'], 'entity'>) =>
  host.entity.split(':')[0]!;
const itemEntity = (host: Pick<LineStockBinding['host'], 'entity'>) =>
  `${namespaceOf(host)}:entity.item`;

interface ItemRow {
  readonly id: string;
  readonly sku: string | null;
  readonly stocked: boolean;
}
async function readItems(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  host: Pick<LineStockBinding['host'], 'entity'>,
  ids: readonly string[],
): Promise<ReadonlyMap<string, ItemRow>> {
  const item = target.entities.find((e) => e.entityId === itemEntity(host));
  const column = (suffix: string) =>
    item?.columns.find(
      (c) => c.canonicalFieldId === `${namespaceOf(host)}:field.item_${suffix}`,
    )?.physicalName;
  const policy = column('inventory_policy');
  const sku = column('sku');
  if (!item || !policy || !sku) throw new Error('set parts: no item is stored');
  const { rows } = await client.query<ItemRow>(
    `SELECT i."${item.recordIdentity.column}"::text AS id, i."${sku}"::text AS sku,
            COALESCE(i."${policy}" = $2, false) AS stocked
       FROM north_star_module."${item.physicalTableName}" i
      WHERE i.tenant_id = north_star_internal.trusted_tenant_id()
        AND i.environment_id = north_star_internal.trusted_environment_id()
        AND i."${item.recordIdentity.column}" = ANY($1::uuid[])`,
    [
      [...new Set(ids)],
      `${namespaceOf(host)}:option.item_inventory_policy_stocked`,
    ],
  );
  return new Map(rows.map((row) => [row.id, row]));
}

interface MakingList {
  readonly structure: StructureBinding;
  readonly recordId: string;
}
/** The one live list of this company that makes an item, or null. Several:
 * the one marked as the default; without exactly one it is asked for. */
async function listThatMakes(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  structures: readonly StructureBinding[],
  company: string,
  item: ItemRow,
): Promise<MakingList | null> {
  const storage = new LineStockStorage(target);
  const found: (MakingList & { readonly marked: boolean })[] = [];
  for (const structure of structures) {
    if (!structure.makes) continue;
    const list = storage.entity(structure.entity);
    const { rows } = await client.query<{ id: string; marked: boolean }>(
      `SELECT s.${storage.id(list)}::text AS id,
              ${structure.isDefault ? `COALESCE(s.${storage.column(list, structure.isDefault)}, false)` : 'false'} AS marked
         FROM ${storage.table(list)} s
        WHERE s.tenant_id = north_star_internal.trusted_tenant_id()
          AND s.environment_id = north_star_internal.trusted_environment_id()
          AND s.${storage.company(list)} = $1::uuid
          AND s.${storage.relation(list, structure.makes)} = $2::uuid
          AND s.${storage.archived(list)} IS NULL
        ORDER BY 1 LIMIT 100`,
      [company, item.id],
    );
    found.push(
      ...rows.map(({ id, marked }) => ({ structure, recordId: id, marked })),
    );
  }
  if (found.length <= 1) return found[0] ?? null;
  const marked = found.filter((one) => one.marked);
  if (marked.length === 1) return marked[0]!;
  return refuse(
    marked.length
      ? `${item.sku ?? 'This item'} has more than one parts list marked as the default. Mark one.`
      : `${item.sku ?? 'This item'} has more than one parts list and none is marked as the default. Mark one.`,
  );
}

/** The opened rows as a person numbered them, each list under the line that
 * names it; the read itself orders by identity. */
async function inListOrder(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  structure: StructureBinding,
  company: string,
  rows: readonly StructureRow[],
): Promise<readonly StructureRow[]> {
  const storage = new LineStockStorage(target);
  const line = storage.entity(structure.lineEntity);
  const number = line.columns.find(
    (c) =>
      c.canonicalFieldId ===
      `${structure.lineEntity.replace(':entity.', ':field.')}_line_number`,
  )?.physicalName;
  if (!number || rows.length < 2) return rows;
  const found = await client.query<{ id: string; number: string }>(
    `SELECT l.${storage.id(line)}::text AS id, l."${number}"::text AS number
       FROM ${storage.table(line)} l
      WHERE l.tenant_id = north_star_internal.trusted_tenant_id()
        AND l.environment_id = north_star_internal.trusted_environment_id()
        AND l.${storage.company(line)} = $1::uuid
        AND l.${storage.id(line)} = ANY($2::uuid[])`,
    [company, [...new Set(rows.map(({ lineId }) => lineId))]],
  );
  const at = new Map(found.rows.map((row) => [row.id, Number(row.number)]));
  const before = (a: string, b: string) =>
    (at.get(a) ?? 0) - (at.get(b) ?? 0) || (a < b ? -1 : a > b ? 1 : 0);
  return [...rows].sort((a, b) => {
    for (const [i, one] of a.linePath.entries()) {
      const other = b.linePath[i];
      if (other === undefined) return 1;
      const said = before(one, other);
      if (said) return said;
    }
    return a.linePath.length - b.linePath.length;
  });
}

export interface SetPart {
  readonly itemId: string;
  readonly sku: string | null;
  readonly stocked: boolean;
  /** How many of it one of the thing needs, exactly. */
  readonly each: Fraction;
}

/**
 * What one of a thing is made of, each item once, in the order of its list.
 * An item kept in stock is itself, whoever makes it; one that is not is
 * opened where a list makes it, and is a service where none does.
 */
export async function partsOfThing(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  host: Pick<LineStockBinding['host'], 'entity'>,
  thing: { readonly entityId: string; readonly recordId: string },
  company: string,
): Promise<readonly SetPart[]> {
  const structures = structureBindings(catalog)
    .map(({ binding }) => binding)
    .filter((one) => one.item !== undefined);
  const parts = new Map<string, SetPart>();
  const add = (row: ItemRow, each: Fraction) => {
    const old = parts.get(row.id);
    parts.set(row.id, {
      itemId: row.id,
      sku: row.sku,
      stocked: row.stocked,
      each: old ? plus(old.each, each) : each,
    });
    if (parts.size > SET_PARTS_CAP)
      refuse(
        `It has more than ${String(SET_PARTS_CAP)} parts, which is more than one line can take.`,
      );
  };
  const open = async (
    list: MakingList,
    many: Fraction,
    depth: number,
  ): Promise<void> => {
    const { structure } = list;
    if (depth >= STRUCTURE_MAXIMUM_DEPTH)
      refuse(
        `Its parts are made of parts more than ${String(STRUCTURE_MAXIMUM_DEPTH)} levels deep.`,
      );
    const rows = await inListOrder(
      client,
      target,
      structure,
      company,
      await explodeStructure(client, target, structure, {
        recordId: list.recordId,
        company,
      }),
    );
    // A list named by a line that is not built inside stays shut: the item it
    // makes is the part, and nothing under that line is taken.
    const shut = new Set<string>();
    const leaves: { itemId: string; each: Fraction }[] = [];
    const made = new Map<string, Fraction[]>();
    for (const row of rows) {
      if (row.linePath.slice(0, -1).some((line) => shut.has(line))) continue;
      const each = times(many, {
        n: BigInt(row.exact.numerator),
        d: BigInt(row.exact.denominator),
      });
      if (row.childId !== null && row.explode !== false) continue;
      if (row.childId !== null) shut.add(row.lineId);
      if (row.itemId !== null) leaves.push({ itemId: row.itemId, each });
      else if (row.childId !== null && structure.makes)
        made.set(row.childId, [...(made.get(row.childId) ?? []), each]);
      else
        refuse(
          'A line of its parts list names no item, so nothing could be taken for it. Choose one there.',
        );
    }
    if (made.size) {
      const storage = new LineStockStorage(target);
      const type = storage.entity(structure.entity);
      const { rows: makes } = await client.query<{
        id: string;
        item: string | null;
      }>(
        `SELECT s.${storage.id(type)}::text AS id, s.${storage.relation(type, structure.makes!)}::text AS item
           FROM ${storage.table(type)} s
          WHERE s.tenant_id = north_star_internal.trusted_tenant_id()
            AND s.environment_id = north_star_internal.trusted_environment_id()
            AND s.${storage.company(type)} = $1::uuid
            AND s.${storage.id(type)} = ANY($2::uuid[])`,
        [company, [...made.keys()]],
      );
      for (const [childId, many_] of made) {
        const item = makes.find(({ id }) => id === childId)?.item;
        if (!item)
          return refuse(
            'A list inside its parts list is not built inside and makes no item, so nothing could be taken for it.',
          );
        for (const each of many_) leaves.push({ itemId: item, each });
      }
    }
    await take(leaves, depth + 1);
  };
  const take = async (
    wanted: readonly { readonly itemId: string; readonly each: Fraction }[],
    depth: number,
  ): Promise<void> => {
    const items = await readItems(
      client,
      target,
      host,
      wanted.map(({ itemId }) => itemId),
    );
    for (const { itemId, each } of wanted) {
      const item = items.get(itemId);
      if (!item) return refuse('One of its parts is not available.');
      const list = item.stocked
        ? null
        : await listThatMakes(client, target, structures, company, item);
      if (list) await open(list, each, depth);
      // A service among the parts of a set is no part to take.
      else if (item.stocked) add(item, each);
    }
  };
  if (thing.entityId === itemEntity(host))
    await take([{ itemId: thing.recordId, each: ONE }], 0);
  else {
    const structure = structures.find((s) => s.entity === thing.entityId);
    if (!structure) throw new Error('set parts: the list is not declared');
    await open({ structure, recordId: thing.recordId }, ONE, 0);
  }
  return [...parts.values()];
}

export interface SetLine {
  readonly id: string;
  readonly number: string;
  readonly hostId: string;
  readonly company: string;
  readonly archived: boolean;
  readonly thing: string | null;
  readonly quantity: string | null;
}
/** Lines that name a set, as they are stored. */
async function readSetLines(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  { host: { sets }, from }: SetsRule,
  company: string | null,
  by: { readonly lineId: string } | { readonly hostId: string },
): Promise<readonly SetLine[]> {
  const storage = new LineStockStorage(target);
  const line = storage.entity(from);
  const { rows } = await client.query<SetLine>(
    `SELECT l.${storage.id(line)}::text AS id,
            l.${storage.column(line, `${from.replace(':entity.', ':field.')}_line_number`)}::text AS number,
            l.${storage.relation(line, sets.lines)}::text AS "hostId",
            l.${storage.company(line)}::text AS company,
            l.${storage.archived(line)} IS NOT NULL AS archived,
            l.${storage.relation(line, sets.thing)}::text AS thing,
            trim_scale(l.${storage.column(line, sets.quantity)}::numeric)::text AS quantity
       FROM ${storage.table(line)} l
      WHERE l.tenant_id = north_star_internal.trusted_tenant_id()
        AND l.environment_id = north_star_internal.trusted_environment_id()
        AND ($1::uuid IS NULL OR l.${storage.company(line)} = $1::uuid)
        AND ${
          'lineId' in by
            ? `l.${storage.id(line)}`
            : `l.${storage.archived(line)} IS NULL AND l.${storage.relation(line, sets.lines)}`
        } = $2::uuid
      ORDER BY 2`,
    [company, 'lineId' in by ? by.lineId : by.hostId],
  );
  return rows;
}

export interface StoredPart {
  readonly id: string;
  readonly number: string;
  readonly of: string;
  readonly revision: number;
  readonly archived: boolean;
  readonly item: string | null;
  readonly quantity: string | null;
  readonly each: string | null;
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
  const { rows } = await client.query<
    Omit<StoredPart, 'revision'> & { revision: string }
  >(
    `SELECT p.${storage.id(line)}::text AS id,
            p.${storage.column(line, `${host.lineEntity.replace(':entity.', ':field.')}_line_number`)}::text AS number,
            p.${storage.relation(line, host.sets.of)}::text AS "of",
            p.${storage.revision(line)}::text AS revision,
            p.${storage.archived(line)} IS NOT NULL AS archived,
            p.${storage.relation(line, host.item)}::text AS item,
            trim_scale(p.${storage.column(line, host.quantity)}::numeric)::text AS quantity,
            trim_scale(p.${storage.column(line, host.sets.each)}::numeric)::text AS each
       FROM ${storage.table(line)} p
      WHERE p.tenant_id = north_star_internal.trusted_tenant_id()
        AND p.environment_id = north_star_internal.trusted_environment_id()
        AND p.${storage.company(line)} = $1::uuid
        AND p.${storage.relation(line, host.sets.of)} = ANY($2::uuid[])
      ORDER BY p.${storage.column(line, `${host.lineEntity.replace(':entity.', ':field.')}_line_number`)}, 1`,
    [company, [...lineIds]],
  );
  return rows.map((row) => ({ ...row, revision: Number(row.revision) }));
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

/** How many of a part so many of the thing need, by what the part keeps. */
function wantedOf(
  target: StorageTargetPayloadV1,
  rule: SetsRule,
  each: string,
  quantity: string,
): string {
  const product = times(decimalFraction(each), decimalFraction(quantity));
  return roundedDecimal(
    product.n,
    product.d,
    scaleOf(target, rule, rule.host.quantity),
  );
}
function neededOf(
  target: StorageTargetPayloadV1,
  rule: SetsRule,
  line: SetLine,
  each: string,
  sku: string | null,
): string {
  const quantity = line.quantity ?? '0';
  const wanted = wantedOf(target, rule, each, quantity);
  if (isZero(wanted) && !isZero(quantity))
    refuse(
      `Line ${line.number} needs less of ${sku ?? 'one of its parts'} than a line can say. Give its quantity more decimals, or order more at once.`,
    );
  return wanted;
}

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
  readonly deeds: readonly PartDeed[];
}

/** A refusal of the list, or of its parts, with the line it was read for. */
const forLine = async <T>(line: SetLine, run: () => Promise<T>): Promise<T> => {
  try {
    return await run();
  } catch (error) {
    if (error instanceof StructureRefusal || error instanceof SetPartsRefusal) {
      const said = error.message;
      throw new SetPartsRefusal(
        said.startsWith('Line ') ? said : `Line ${line.number}: ${said}`,
      );
    }
    throw error;
  }
};

/**
 * What a saved, removed or restored line asks of its parts. `leaving`: before
 * the line is archived, whose parts go first, since each names it.
 */
export async function partDeeds(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  write: { readonly entityId: string; readonly recordId: string },
  leaving: boolean,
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
    const stored = await readParts(client, target, rule, line.company, [
      line.id,
    ]);
    const deeds: PartDeed[] = [];
    if (leaving || line.archived)
      for (const { id, revision, archived } of stored) {
        if (!archived)
          deeds.push({ kind: 'archiveRecordEffect', recordId: id, revision });
      }
    else if (stored.length)
      // Parts leave only with their line, so all of them come back with it.
      for (const part of stored) {
        let { revision } = part;
        if (part.archived) {
          deeds.push({
            kind: 'restoreRecordEffect',
            recordId: part.id,
            revision,
          });
          revision += 1;
        }
        const quantity = neededOf(target, rule, line, part.each ?? '0', null);
        if (quantity !== part.quantity)
          deeds.push({
            kind: 'updateRecordEffect',
            recordId: part.id,
            revision,
            values: { [host.quantity]: quantity },
          });
      }
    else if (line.thing !== null) {
      const parts = await forLine(line, () =>
        partsOfThing(
          client,
          target,
          catalog,
          host,
          {
            entityId: target.relations.find((r) => r.relationId === sets.thing)!
              .targetEntityId,
            recordId: line.thing!,
          },
          line.company,
        ),
      );
      const storage = new LineStockStorage(target);
      const own = storage.entity(host.lineEntity);
      const numberField = `${host.lineEntity.replace(':entity.', ':field.')}_line_number`;
      const { rows: last } = await client.query<{ last: string }>(
        `SELECT COALESCE(max(p.${storage.column(own, numberField)}), 0)::text AS last
           FROM ${storage.table(own)} p
          WHERE p.${storage.relation(own, host.lines)} = $1::uuid
            AND p.${storage.company(own)} = $2::uuid`,
        [line.hostId, line.company],
      );
      const first = Number(last[0]!.last) + 1;
      for (const [at, part] of parts.entries()) {
        const each = roundedDecimal(
          part.each.n,
          part.each.d,
          scaleOf(target, rule, sets.each),
        );
        if (isZero(each) && part.each.n !== 0n)
          refuse(
            `Line ${line.number}: one of it needs less of ${part.sku ?? 'a part'} than a line can say.`,
          );
        deeds.push({
          kind: 'createRecordEffect',
          values: {
            [numberField]: String(first + at),
            [host.quantity]: neededOf(target, rule, line, each, part.sku),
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
    if (deeds.length)
      out.push({ entityId: host.lineEntity, company: line.company, deeds });
  }
  return out;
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
      const found = await partsOfThing(
        client,
        target,
        catalog,
        host,
        {
          entityId: target.relations.find((r) => r.relationId === sets.thing)!
            .targetEntityId,
          recordId: thing,
        },
        company,
      ).catch((error: unknown) => {
        if (
          error instanceof StructureRefusal ||
          error instanceof SetPartsRefusal
        )
          return [];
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
 * Why a person may not write this line: it is a part of a set and follows the
 * line it names, or it names a set and would leave its parts behind. Null when
 * they may. What the platform writes itself is not asked.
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
    /** The line goes to another record. */
    readonly moves: boolean;
    /** The link this write alone changes. */
    readonly link: string | null;
  },
): Promise<string | null> {
  const storage = new LineStockStorage(target);
  for (const rule of setsRules(target, catalog)) {
    const { host } = rule;
    const { sets } = host;
    if (
      rule.from === write.entityId &&
      write.effectKind !== 'createRecordEffect'
    ) {
      const thing =
        write.link === sets.thing || Object.hasOwn(write.relations, sets.thing);
      if (!write.moves && !thing) continue;
      const [line] = await readSetLines(client, target, rule, null, {
        lineId: write.recordId,
      });
      if (
        line &&
        (write.moves || (write.relations[sets.thing] ?? null) !== line.thing) &&
        (await readParts(client, target, rule, line.company, [line.id])).length
      )
        return `Line ${line.number} was taken apart into its parts, which belong to this record and to what it names. Remove the line and add it ${write.moves ? 'there' : 'again'}. Nothing was changed.`;
      continue;
    }
    if (host.lineEntity !== write.entityId) continue;
    if (write.effectKind === 'createRecordEffect') {
      if (write.relations[sets.of] != null)
        return 'The parts of a set are written with the line that names it. Add that line, or leave this line’s link to it empty. Nothing was saved.';
      continue;
    }
    const own = storage.entity(host.lineEntity);
    const above = storage.entity(rule.from);
    const { rows } = await client.query<{
      number: string;
      of: string | null;
      quantity: string | null;
      each: string | null;
    }>(
      `SELECT p.${storage.column(own, `${host.lineEntity.replace(':entity.', ':field.')}_line_number`)}::text AS number,
              l.${storage.column(above, `${rule.from.replace(':entity.', ':field.')}_line_number`)}::text AS "of",
              trim_scale(p.${storage.column(own, host.quantity)}::numeric)::text AS quantity,
              trim_scale(p.${storage.column(own, sets.each)}::numeric)::text AS each
         FROM ${storage.table(own)} p
         LEFT JOIN ${storage.table(above)} l
           ON l.${storage.id(above)} = p.${storage.relation(own, sets.of)}
          AND l.${storage.company(above)} = p.${storage.company(own)}
        WHERE p.${storage.id(own)} = $1::uuid`,
      [write.recordId],
    );
    const part = rows[0];
    if (!part) continue;
    const same = (fieldId: string, stored: string | null) => {
      if (!Object.hasOwn(write.patch, fieldId)) return true;
      const said = write.patch[fieldId];
      if (said === null || stored === null) return said === stored;
      const [a, b] = [decimalFraction(String(said)), decimalFraction(stored)];
      return a.n * b.d === b.n * a.d;
    };
    const changes =
      write.effectKind !== 'updateRecordEffect' ||
      write.moves ||
      Object.keys(write.relations).length > 0 ||
      !same(host.quantity, part.quantity) ||
      !same(sets.each, part.each);
    if (part.of !== null) {
      // Its own stage, where lines have stages, is not what the set says.
      if (changes && write.effectKind !== 'transitionStateEffect')
        return `Line ${part.number} is a part of line ${part.of} and follows it. Change that line instead. Nothing was changed.`;
    } else if (write.link === sets.of || write.relations[sets.of] != null)
      return 'The parts of a set are written with the line that names it. Nothing was changed.';
  }
  return null;
}

/**
 * Asked by Take under the lock of the record: the first line that names a set
 * whose parts do not say what it says. Too few would leave without a word.
 */
export async function setWithoutParts(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  binding: LineStockBinding,
  hostId: string,
  company: string,
): Promise<string | null> {
  const rule = setsRules(target, catalog).find(
    ({ host }) => host.lines === binding.host.lines,
  );
  if (!rule) return null;
  const { host } = rule;
  const lines = (
    await readSetLines(client, target, rule, company, { hostId })
  ).filter(({ thing, quantity }) => thing !== null && !isZero(quantity ?? '0'));
  if (!lines.length) return null;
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
  for (const line of lines) {
    const own = parts.get(line.id);
    const fits = own
      ? own.every(
          (part) =>
            !part.archived &&
            part.each !== null &&
            part.quantity === wantedOf(target, rule, part.each, line.quantity!),
        )
      : (
          await forLine(line, () =>
            partsOfThing(
              client,
              target,
              catalog,
              host,
              {
                entityId: target.relations.find(
                  (r) => r.relationId === host.sets.thing,
                )!.targetEntityId,
                recordId: line.thing!,
              },
              company,
            ),
          )
        ).length === 0;
    if (!fits)
      return `Line ${line.number} stands for ${rule.noun} that are not on this record as it says. Open the line, save it again, and then take them.`;
  }
  return null;
}
