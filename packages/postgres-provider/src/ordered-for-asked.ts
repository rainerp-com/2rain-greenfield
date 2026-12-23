/**
 * PART-FOR-JOB-1: nothing is bought twice for one line without a word. When an
 * order line is saved for a record's line that something covers already, the
 * write is refused once, in words, and goes through when it is sent again as
 * it was: the person read it and wants it. The order's form asks before it
 * writes anything and says yes here with the same key.
 *
 * What covers the line is read under that line's row lock, after the order
 * line is written and in its transaction, so of two people who save at one
 * moment the second reads the first one's line.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { unitsDecimal } from '../../canonical-model/src/line-stock.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  comingBeside,
  mayOrderFor,
  orderedForBounds,
  storedBeyond,
  supplyFacts,
  type OrderedForBound,
} from './ordered-for-facts.js';
import { LineStockStorage } from './line-stock-guard.js';

export const ORDERED_FOR_EXTRA = 'ORDERED_FOR_EXTRA';
/** It tells no figure: the write does not know what the person may read. It
 * speaks of its own line only: a form saves the order and its lines one after
 * the other, and says itself what of them is saved. */
export const ORDERED_FOR_EXTRA_SENTENCE =
  'What this line is for is covered already, all of it or a part: by what is here for it or by another order. This would order more than it still needs. This line was not saved. To order it all the same, save it again.';

/** How long a yes stands: long enough to press Save, not for the next day. */
const STANDS = 15 * 60 * 1000;
const MOST = 10_000;

/** Who was asked what. Lost with the process: then it is asked once more. */
export class ExtraAsked {
  readonly #asked = new Map<string, number>();
  constructor(private readonly clock: () => number = () => performance.now()) {}
  remember(key: string): void {
    const now = this.clock();
    this.#asked.delete(key);
    for (const [old, at] of this.#asked)
      if (now - at > STANDS || this.#asked.size >= MOST)
        this.#asked.delete(old);
      else break;
    this.#asked.set(key, now);
  }
  was(key: string): boolean {
    const at = this.#asked.get(key);
    return at !== undefined && this.clock() - at <= STANDS;
  }
}
export const extraAsked = new ExtraAsked();

/** One question: another person, line, need, cover or quantity is another. */
export const extraKey = (
  principalId: string,
  company: string,
  lineId: string,
  needs: bigint,
  others: bigint,
  quantity: string,
): string =>
  JSON.stringify([
    principalId,
    company,
    lineId,
    unitsDecimal(needs),
    unitsDecimal(others),
    quantity,
  ]);

interface OrderLineWrite {
  readonly view: RequestRuntimeView;
  readonly entityId: string;
  readonly recordId: string;
  readonly creating: boolean;
  readonly patch: Readonly<Record<string, unknown>>;
  readonly relations: Readonly<Record<string, unknown>>;
  readonly company: () => Promise<string | null>;
}
export interface OrderedForLock {
  readonly bound: OrderedForBound;
  readonly bounds: readonly OrderedForBound[];
  readonly company: string;
  readonly lineId: string;
}

/**
 * Before an order line is written: the row of the record's line it is for,
 * locked, so that the next one who saves for that line waits. Null when it is
 * for none, or the change orders no more than before.
 */
export async function lockOrderedForLine(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  write: OrderLineWrite,
): Promise<OrderedForLock | null> {
  if (!mayOrderFor(write.view)) return null;
  const bounds = orderedForBounds(write.view, target).filter(
    (b) => b.order.lineEntityId === write.entityId,
  );
  if (!bounds.length) return null;
  const { quantity } = bounds[0]!.order;
  if (!write.creating && !Object.hasOwn(write.patch, quantity)) return null;
  const company = await write.company();
  if (company === null) return null;
  const storage = new LineStockStorage(target);
  const line = storage.entity(write.entityId);
  let named: { bound: OrderedForBound; lineId: string }[] = [];
  if (write.creating)
    named = bounds.flatMap((bound) => {
      const lineId = write.relations[bound.on.relation];
      return typeof lineId === 'string' ? [{ bound, lineId }] : [];
    });
  else {
    const { rows } = await client.query<Record<string, string | null>>(
      `SELECT ${bounds.map((b, k) => `${storage.relation(line, b.on.relation)}::text AS l${String(k)}`).join(', ')}
         FROM ${storage.table(line)}
        WHERE ${storage.id(line)} = $1 AND ${storage.company(line)} = $2::uuid
          AND ${storage.column(line, quantity)} < $3::numeric`,
      [write.recordId, company, write.patch[quantity]],
    );
    named = bounds.flatMap((bound, k) => {
      const lineId = rows[0]?.[`l${String(k)}`];
      return lineId ? [{ bound, lineId }] : [];
    });
  }
  // A line that names two records is held for neither, and says so.
  if (named.length !== 1) return null;
  const { bound, lineId } = named[0]!;
  const host = storage.entity(bound.binding.host.lineEntity);
  await client.query(
    `SELECT 1 FROM ${storage.table(host)}
      WHERE ${storage.id(host)} = $1 AND ${storage.company(host)} = $2::uuid
      FOR NO KEY UPDATE`,
    [lineId, company],
  );
  return { bound, bounds, company, lineId };
}

/** After the write, in its transaction: whether the person must be asked. */
export async function asksOrderedBeyond(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  write: OrderLineWrite,
  locked: OrderedForLock,
  context: {
    readonly tenantId: string;
    readonly environmentId: string;
    readonly principalId: string;
  },
  asked: ExtraAsked = extraAsked,
): Promise<boolean> {
  const { bound, bounds, company, lineId } = locked;
  const [fact] = await supplyFacts(
    client,
    target,
    write.view.projections.operation.payload,
    bound,
    bounds,
    context,
    company,
    { lineIds: [lineId] },
    true,
  );
  const beyond = fact && storedBeyond(fact, write.recordId);
  if (!beyond) return false;
  const key = extraKey(
    context.principalId,
    company,
    lineId,
    beyond.needs,
    comingBeside(fact, write.recordId),
    fact.orders.find((o) => o.orderLineId === write.recordId)!.ordered,
  );
  if (asked.was(key)) return false;
  asked.remember(key);
  return true;
}
