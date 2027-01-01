import { absentColumns, requireAllowedChange } from './absent-row.js';
/**
 * RETURN-PART-2: what "No, they are no longer owed" closes, stored on the
 * return's own lines ("Not sent again"), so that every reader takes one number.
 *
 * - When a return is confirmed (`closeReturnedLines`, in the posting's own
 *   transaction): only what the order still owes after it, at most what came
 *   back. An order that asked for less than was taken owed nothing, so nothing
 *   is closed.
 * - When a line of the record is changed (`settleEditedLine`, in that write's
 *   transaction): a line that orders less keeps closed only what it still
 *   orders beyond what is out, so a raise after a lowering counts in full.
 *
 * Both hold the record's row lock, so they run one after the other.
 */
import type { PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  closedAfterEdit,
  closedByReturn,
  decimalUnits,
  lineStockPosition,
  unitsDecimal,
  type LineStockBinding,
} from '../../canonical-model/src/line-stock.js';
import {
  frozenLineStockBindings,
  lineStockMachines,
  LineStockStorage,
  type LineStockMachines,
} from './line-stock-guard.js';
import { readLines, slipLinesOf } from './line-stock-hold.js';

interface Asked {
  readonly target: StorageTargetPayloadV1;
  readonly catalog: unknown;
  readonly take: string;
  readonly binding: LineStockBinding;
  readonly machines: LineStockMachines;
  readonly storage: LineStockStorage;
  readonly own: NonNullable<LineStockMachines['back']['lines']>;
  readonly answer: NonNullable<LineStockMachines['back']['sendAgain']>;
  readonly slipLineEntityId: string;
  readonly slipHostLine: string;
}

/** The binding with all its return's own names; it exists only where a return
 * states its lines and answers "Send them again?". */
function asked(
  target: StorageTargetPayloadV1,
  catalog: unknown,
  { operationId, binding }: ReturnType<typeof frozenLineStockBindings>[number],
): Asked {
  const machines = lineStockMachines(catalog, operationId, binding);
  const own = machines.back.lines;
  const answer = machines.back.sendAgain;
  const slipLineEntityId = target.relations.find(
    (r) => r.relationId === own?.originalLineId,
  )?.targetEntityId;
  if (!own || !answer || !slipLineEntityId)
    throw new Error(`line-stock catalog is malformed for ${operationId}`);
  return {
    target,
    catalog,
    take: operationId,
    binding,
    machines,
    storage: new LineStockStorage(target),
    own,
    answer,
    slipLineEntityId,
    slipHostLine: binding.slip.hostLine,
  };
}

/** What each current line orders and has out, of the item it names now. */
async function factsOf(
  client: PoolClient,
  a: Asked,
  company: string,
  hostId: string,
) {
  const { lines } = await readLines(
    client,
    a.target,
    a.storage,
    a.binding,
    hostId,
    company,
  );
  const slips = await slipLinesOf(
    client,
    a.target,
    a.storage,
    a.catalog,
    a.take,
    a.binding,
    a.machines,
    hostId,
    company,
  );
  const position = lineStockPosition(
    lines.map((l) => ({
      lineId: l.id,
      lineNumber: Number(l.number),
      itemId: l.item,
      stocked: l.stocked,
      inParts: l.inParts,
      direct: l.direct,
      quantity: l.quantity,
    })),
    slips.filter((line) => line.slipState === 'taken'),
  );
  return new Map(
    position.lines.map((p) => [
      p.lineId,
      {
        item: p.itemId,
        owed: decimalUnits(p.outstanding),
        out: decimalUnits(p.out),
        ordered: decimalUnits(
          lines.find((l) => l.id === p.lineId)!.quantity ?? '0',
        ),
      },
    ]),
  );
}

interface ReturnedLine {
  readonly id: string;
  readonly revision: string;
  readonly quantity: string;
  readonly closed: string | null;
  readonly host_line: string;
  readonly item: string;
  /** Everything of the row but its revision and what it closed. */
  readonly rest: string;
}

/** Lines of confirmed returns, locked, the newest return first. */
async function returnedLines(
  client: PoolClient,
  a: Asked,
  company: string,
  by: { readonly returnId: string } | { readonly hostLineId: string },
): Promise<readonly ReturnedLine[]> {
  const { storage: s, own, machines } = a;
  const line = s.entity(own.entityId);
  const back = s.entity(machines.back.entityId);
  const slipLine = s.entity(a.slipLineEntityId);
  const item = a.target.relations.find(
    (r) =>
      r.sourceEntityId === a.slipLineEntityId &&
      r.targetEntityId ===
        `${a.binding.host.entity.split(':')[0]!}:entity.item`,
  );
  if (!item) throw new Error('line-stock storage is missing the slip item');
  const closed = s.column(line, a.answer.closed);
  const found = await client.query<ReturnedLine>(
    `SELECT rl.${s.id(line)}::text AS id, rl.${s.revision(line)}::text AS revision,
            trim_scale(rl.${s.column(line, own.quantityFieldId)})::text AS quantity,
            trim_scale(rl.${closed})::text AS closed,
            sl.${s.relation(slipLine, a.slipHostLine)}::text AS host_line,
            sl.${s.relation(slipLine, item.relationId)}::text AS item,
            ${restOf('rl', '$4', '$5')} AS rest
       FROM ${s.table(line)} rl
       JOIN ${s.table(back)} r ON r.${s.id(back)} = rl.${s.relation(line, own.relationId)}
        AND r.${s.company(back)} = rl.${s.company(line)}
       JOIN ${s.table(slipLine)} sl ON sl.${s.id(slipLine)} = rl.${s.relation(line, own.originalLineId)}
        AND sl.${s.company(slipLine)} = rl.${s.company(line)}
      WHERE rl.${s.company(line)} = $1::uuid AND rl.${s.archived(line)} IS NULL
        AND r.${s.column(back, machines.back.stateFieldId)} = $3
        AND ${
          'returnId' in by
            ? `r.${s.id(back)} = $2::uuid`
            : `sl.${s.relation(slipLine, a.slipHostLine)} = $2::uuid AND rl.${closed} > 0`
        }
      ORDER BY r.${s.column(back, `${machines.back.entityId.replace(':entity.', ':field.')}_returned_at`)} DESC, rl.${s.id(line)} DESC
        FOR UPDATE OF rl`,
    [
      company,
      'returnId' in by ? by.returnId : by.hostLineId,
      machines.back.returned,
      columnName(s.revision(line)),
      columnName(closed),
    ],
  );
  return found.rows;
}
const columnName = (quoted: string) => quoted.replaceAll('"', '');
const restOf = (alias: string, revision: string, closed: string) =>
  `(to_jsonb(${alias}) - ${revision}::text - ${closed}::text)::text`;

/** Write one line's closed quantity and read the whole row back; answers with
 * the relation PostgreSQL wrote. Nothing else of the row may differ. */
async function writeClosed(
  client: PoolClient,
  a: Asked,
  company: string,
  row: ReturnedLine,
  closed: bigint,
): Promise<string> {
  const { storage: s } = a;
  const line = s.entity(a.own.entityId);
  const column = s.column(line, a.answer.closed);
  const revision = s.revision(line);
  const key = [row.id, company];
  requireAllowedChange(absentColumns(a.target, a.catalog, line.entityId), [
    [column, unitsDecimal(closed)],
  ]);
  await client.query(
    `UPDATE ${s.table(line)} SET ${column} = $3::numeric, ${revision} = ${revision} + 1
      WHERE ${s.id(line)} = $1 AND ${s.company(line)} = $2::uuid AND ${revision} = $4`,
    [...key, unitsDecimal(closed), row.revision],
  );
  const read = await client.query<{ relation: string }>(
    `SELECT (SELECT relname FROM pg_class WHERE oid = l.tableoid) AS relation
       FROM ${s.table(line)} l
      WHERE l.${s.id(line)} = $1 AND l.${s.company(line)} = $2::uuid
        AND l.${column} = $3::numeric AND l.${revision} = $4::bigint + 1
        AND ${restOf('l', '$5', '$6')} = $7`,
    [
      ...key,
      unitsDecimal(closed),
      row.revision,
      columnName(revision),
      columnName(column),
      row.rest,
    ],
  );
  const written = read.rows[0]?.relation;
  if (written === undefined)
    throw new Error('what a return closed was not stored as written');
  return written;
}

export interface ReturnClosing {
  readonly asked: Asked;
  readonly company: string;
  readonly hostId: string;
  readonly returnId: string;
}

/**
 * Inside the posting kernel's transaction, after its stock identity locks:
 * lock the record this return belongs to. Null for a return that asks nothing.
 */
export async function planReturnClosing(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  operationId: string,
  company: string,
  returnId: string,
): Promise<ReturnClosing | null> {
  const found = frozenLineStockBindings(catalog).find(
    ({ binding }) => binding.return.returnOperation === operationId,
  );
  if (!found?.binding.return.sendAgain) return null;
  const a = asked(target, catalog, found);
  const { storage: s, binding } = a;
  const host = s.entity(binding.host.entity);
  const back = s.entity(a.machines.back.entityId);
  const locked = await client.query<{ id: string }>(
    `SELECT h.${s.id(host)}::text AS id FROM ${s.table(host)} h
      WHERE h.${s.company(host)} = $2::uuid AND h.${s.id(host)} =
        (SELECT r.${s.relation(back, binding.return.host)} FROM ${s.table(back)} r
          WHERE r.${s.id(back)} = $1 AND r.${s.company(back)} = $2::uuid)
        FOR UPDATE`,
    [returnId, company],
  );
  const hostId = locked.rows[0]?.id;
  if (hostId === undefined)
    throw new Error('the record of a return could not be locked');
  return { asked: a, company, hostId, returnId };
}

/**
 * After the return moved to Returned: store what its "No" closed. Answers with
 * the relations it wrote, for the kernel's own list of what a posting writes.
 */
export async function closeReturnedLines(
  client: PoolClient,
  { asked: a, company, hostId, returnId }: ReturnClosing,
): Promise<readonly string[]> {
  const { storage: s, machines, answer } = a;
  const back = s.entity(machines.back.entityId);
  const said = await client.query<{ answer: string | null }>(
    `SELECT ${s.column(back, answer.field)}::text AS answer FROM ${s.table(back)}
      WHERE ${s.id(back)} = $1 AND ${s.company(back)} = $2::uuid`,
    [returnId, company],
  );
  if (said.rows[0]?.answer !== answer.no) return [];
  const facts = await factsOf(client, a, company, hostId);
  const written: string[] = [];
  const owed = new Map([...facts].map(([line, fact]) => [line, fact.owed]));
  for (const row of await returnedLines(client, a, company, { returnId })) {
    // A line that is gone or names another item now owes none of these.
    if (facts.get(row.host_line)?.item !== row.item) continue;
    const open = owed.get(row.host_line)!;
    const closed = closedByReturn(decimalUnits(row.quantity), open);
    if (closed <= 0n) continue;
    owed.set(row.host_line, open - closed);
    written.push(await writeClosed(client, a, company, row, closed));
  }
  return written;
}

/** Whether a change of this record can touch what a return closed. */
export const closesLinesOf = (catalog: unknown, entityId: string): boolean =>
  frozenLineStockBindings(catalog).some(
    ({ binding }) =>
      binding.host.lineEntity === entityId &&
      binding.return.sendAgain !== undefined,
  );

/**
 * After a line of a record was changed, in the same transaction: keep closed
 * only what the line, as it is stored now, still orders beyond what is out;
 * the newest return gives up first. Another item starts afresh.
 */
export async function settleEditedLine(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  entityId: string,
  lineId: string,
  company: string,
): Promise<void> {
  for (const found of frozenLineStockBindings(catalog)) {
    const { binding } = found;
    if (binding.host.lineEntity !== entityId || !binding.return.sendAgain)
      continue;
    const a = asked(target, catalog, found);
    const { storage: s } = a;
    const host = s.entity(binding.host.entity);
    const line = s.entity(entityId);
    // The record's lock first: a return being confirmed holds it.
    const locked = await client.query<{ id: string }>(
      `SELECT h.${s.id(host)}::text AS id FROM ${s.table(host)} h
        WHERE h.${s.company(host)} = $2::uuid AND h.${s.id(host)} =
          (SELECT l.${s.relation(line, binding.host.lines)} FROM ${s.table(line)} l
            WHERE l.${s.id(line)} = $1 AND l.${s.company(line)} = $2::uuid)
          FOR SHARE`,
      [lineId, company],
    );
    const hostId = locked.rows[0]?.id;
    if (hostId === undefined) continue;
    const rows = await returnedLines(client, a, company, {
      hostLineId: lineId,
    });
    if (!rows.length) continue;
    const fact = (await factsOf(client, a, company, hostId)).get(lineId);
    if (!fact) continue;
    const of = (row: ReturnedLine) => decimalUnits(row.closed ?? '0');
    const mine = rows.filter((row) => row.item === fact.item);
    const closed = mine.reduce((sum, row) => sum + of(row), 0n);
    let surplus = closed - closedAfterEdit(closed, fact.ordered, fact.out);
    for (const row of rows) {
      const had = of(row);
      const less = row.item !== fact.item ? had : surplus < had ? surplus : had;
      if (row.item === fact.item) surplus -= less;
      if (less > 0n) await writeClosed(client, a, company, row, had - less);
    }
  }
}
