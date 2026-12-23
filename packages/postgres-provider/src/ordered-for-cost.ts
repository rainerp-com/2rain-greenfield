/**
 * PART-FOR-JOB-1: what is ordered for a line of a record costs that record when
 * it is taken from stock. A bill line that names the same record as its cost,
 * for the same order line, would cost it a second time: it is refused, before
 * the yes in words that name the order, and again under the bill's lock. A
 * record whose takes cost nothing (stock is not in the company's books, or the
 * item is not kept in stock) is billed as before: there the bill is its cost.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { LineStockStorage } from './line-stock-guard.js';
import { mayOrderFor, orderedForBounds } from './ordered-for-facts.js';

export interface CostedTwice {
  /** The bill's line, by its place on the bill. */
  readonly billLine: number;
  readonly record: { readonly entityId: string; readonly recordId: string };
  readonly order: { readonly entityId: string; readonly recordId: string };
}

/** The first line of the bill that would cost its record a second time. */
export async function costedTwice(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  view: RequestRuntimeView,
  bill: {
    readonly recordId: string;
    readonly company: string;
    /** The bill's lines, their link to the bill and to the record they cost. */
    readonly parentRelationId: string;
    readonly costRelationId: string;
  },
): Promise<CostedTwice | null> {
  if (!mayOrderFor(view)) return null;
  const relation = (id: string) =>
    target.relations.find((r) => r.relationId === id);
  const cost = relation(bill.costRelationId);
  if (!cost) return null;
  const storage = new LineStockStorage(target);
  const lines = storage.entity(cost.sourceEntityId);
  const numbered = lines.columns.find((c) =>
    c.canonicalFieldId?.endsWith('_line_number'),
  );
  const number = numbered ? `b.${numbered.physicalName}, ` : '';
  const linksTo = (entityId: string) =>
    target.relations.filter(
      (r) =>
        r.sourceEntityId === cost.sourceEntityId &&
        r.targetEntityId === entityId,
    );
  for (const { binding, on, order } of orderedForBounds(view, target)) {
    if (binding.host.entity !== cost.targetEntityId) continue;
    // The bill's line names the order's line, or the arrival's line of it.
    const { receipt } = order;
    const named = [
      ...linksTo(order.lineEntityId).map(
        (r) => `b.${storage.relation(lines, r.relationId)}`,
      ),
      ...(receipt
        ? linksTo(receipt.lineEntityId).map((r) => {
            const received = storage.entity(receipt.lineEntityId);
            return `(SELECT a.${storage.relation(received, receipt.lineOriginRelationId)} FROM ${storage.table(received)} a WHERE a.${storage.id(received)} = b.${storage.relation(lines, r.relationId)} AND a.${storage.company(received)} = b.${storage.company(lines)})`;
          })
        : []),
    ];
    if (!named.length) continue;
    const ordered = storage.entity(order.lineEntityId);
    const host = storage.entity(binding.host.lineEntity);
    const ns = binding.host.entity.split(':')[0]!;
    const item = target.entities.find(
      (e) => e.entityId === `${ns}:entity.item`,
    )!;
    const { rows } = await client.query<{
      n: string;
      record: string;
      order: string;
    }>(
      `SELECT b.n::text AS n, b.cost::text AS record,
              o.${storage.relation(ordered, order.parent)}::text AS "order"
         FROM (SELECT b.*, b.${storage.relation(lines, bill.costRelationId)} AS cost,
                      row_number() OVER (ORDER BY ${number}b.${storage.id(lines)}) AS n
                 FROM ${storage.table(lines)} b
                WHERE b.${storage.relation(lines, bill.parentRelationId)} = $1
                  AND b.${storage.company(lines)} = $2::uuid
                  AND b.${storage.archived(lines)} IS NULL) b
         JOIN ${storage.table(ordered)} o
           ON o.${storage.id(ordered)} IN (${named.join(', ')})
          AND o.${storage.company(ordered)} = $2::uuid
         JOIN ${storage.table(host)} h
           ON h.${storage.id(host)} = o.${storage.relation(ordered, on.relation)}
          AND h.${storage.company(host)} = $2::uuid
          AND h.${storage.relation(host, binding.host.lines)} = b.cost
         JOIN north_star_module.${item.physicalTableName} i
           ON i.${item.recordIdentity.column} = o.${storage.relation(ordered, order.item)}
          AND i.${storage.column(item, `${ns}:field.item_inventory_policy`)} = $3
        ORDER BY b.n LIMIT 1`,
      [
        bill.recordId,
        bill.company,
        `${ns}:option.item_inventory_policy_stocked`,
      ],
    );
    const [found] = rows;
    if (
      found &&
      (await takesAreCosted(
        client,
        view,
        binding.slip.issueOperation,
        bill.company,
      ))
    )
      return {
        billLine: Number(found.n),
        record: { entityId: binding.host.entity, recordId: found.record },
        order: { entityId: order.entityId, recordId: found.order },
      };
  }
  return null;
}

/**
 * Whether taking stock costs its record in this company: its books keep stock
 * and the take is one of them. Asked as the database asks it for the take's own
 * review. Not known to a person who may not read what a cost is made of: then
 * it is taken to cost, and the refusal says who can go on.
 */
async function takesAreCosted(
  client: PoolClient,
  view: RequestRuntimeView,
  issueOperation: string,
  company: string,
): Promise<boolean> {
  const { operations } = view.projections.operation.payload as unknown as {
    readonly operations?: readonly {
      readonly operationId: string;
      readonly documentPosting?: { readonly costObjectLink?: string };
    }[];
  };
  const take = operations?.find((o) => o.operationId === issueOperation);
  if (!take?.documentPosting?.costObjectLink) return false;
  const values = [issueOperation, company, view.release.releaseId];
  const { rows } = await client.query<{ journal: boolean | null }>(
    `SELECT (book->>'stockJournal')::boolean AS journal
       FROM north_star_internal.inventory_book_history($1,$2,$3) book
      WHERE book IS NOT NULL`,
    values,
  );
  if (rows[0]) return rows[0].journal === true;
  const { rows: off } = await client.query<{ off: boolean }>(
    'SELECT north_star_internal.stock_action_not_enabled($1,$2,$3) AS off',
    values,
  );
  return off[0]?.off !== true;
}

/**
 * The refusal. `named` are the names this person may read; none under a lock.
 * FREIGHT-COST-1: a bill whose costs can be added to stock has one more way:
 * the record then gets its share once, with the goods it takes.
 */
export function costedTwiceWords(
  { billLine }: CostedTwice,
  named?: { readonly record: string; readonly order: string },
  addsToStock = false,
): string {
  const record = named?.record ?? 'the record it names';
  return `Line ${String(billLine)} of this bill would cost ${record} a second time. Its goods were ordered for ${record}${named ? ` on ${named.order}` : ''} and cost it when they are taken from stock. Take ${record} off this line, or, when the line is another cost of ${record}, such as freight, take the order line off it instead.${addsToStock ? ` For freight or another extra cost: take ${record} off this line instead and, once the bill is issued, add the cost to stock; ${record} then gets its share with the goods it takes.` : ''} Then issue the bill again.`;
}

/** FREIGHT-COST-1: whether the costs of this type of bill can be added to stock. */
export function addsCostsToStock(
  view: RequestRuntimeView,
  billEntityId: string,
): boolean {
  const { operations } = view.projections.operation.payload as unknown as {
    readonly operations?: readonly {
      readonly stockCost?: { readonly entityId: string; readonly act: string };
    }[];
  };
  return !!operations?.some(
    ({ stockCost }) =>
      stockCost?.act === 'add' && stockCost.entityId === billEntityId,
  );
}
