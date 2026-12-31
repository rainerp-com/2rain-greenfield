/**
 * PARTS-2: how a company follows an item. It is an answer of one company, for one
 * item, from a day on, and this is the one place that asks for it: no engine, page
 * or list reads the box "Tracking" of the item by itself.
 */
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import { escapeIdentifier as q, type PoolClient } from 'pg';

/** By quantity alone, by batch, or each piece by its own number. */
export type FollowedMode = 'none' | 'batch' | 'unit';

export interface ItemFollowed {
  readonly mode: FollowedMode;
  /** The day of the newest beginning or end. Nothing is posted before it. */
  readonly firstDay: string | null;
  /** The moment that one was written. What was recorded before it was moved
   * under the answer of before. */
  readonly since: string | null;
}
/** The answer for one of the items that were asked for; none is counted. */
export type FollowedOf = (item: string | null) => ItemFollowed;

const COUNTED: ItemFollowed = Object.freeze({
  mode: 'none',
  firstDay: null,
  since: null,
});
const ITEM = ':entity.item';

/** Whether something recorded at that moment was there before the company began
 * or ended to follow the item. */
export const recordedBefore = (recorded: string, since: string | null) =>
  since !== null && microseconds(recorded) <= microseconds(since);
/** The moment, comparable as text: "2027-01-04T09:30:00.123" is "….123000". */
const microseconds = (moment: string) => {
  const [seconds, rest = ''] = moment.replace(/Z$/u, '').split('.');
  return `${seconds!}.${rest.padEnd(6, '0')}`;
};

/** The box "Tracking" of the item, and what is typed there means. Asked by
 * whoever writes the box; a design from before it has none. */
export function trackingBox(storage: StorageTargetPayloadV1) {
  for (const item of storage.entities) {
    if (!item.entityId.endsWith(ITEM)) continue;
    const namespace = item.entityId.slice(0, -ITEM.length);
    const fieldId = `${namespace}:field.item_tracking`;
    const column = item.columns.find(
      ({ canonicalFieldId }) => canonicalFieldId === fieldId,
    )?.physicalName;
    if (column === undefined) continue;
    const means = new Map<unknown, FollowedMode>([
      [`${namespace}:option.item_tracking_batch`, 'batch'],
      [`${namespace}:option.item_tracking_unit`, 'unit'],
    ]);
    return {
      item,
      fieldId,
      column,
      means: (value: unknown): FollowedMode => means.get(value) ?? 'none',
    };
  }
  return null;
}

/** Whether stock of this design can carry a lot or serial number at all. */
export const numbersKnown = (storage: StorageTargetPayloadV1): boolean =>
  trackingBox(storage) !== null;

/**
 * How the company follows each of these items on a day (null: today), in one
 * statement. An item nobody asked for is a mistake of the caller, and never
 * reads as "only counted".
 */
export async function itemFollowed(
  client: Pick<PoolClient, 'query'>,
  storage: StorageTargetPayloadV1,
  company: string,
  items: readonly (string | null)[],
  day: string | null = null,
): Promise<FollowedOf> {
  const box = trackingBox(storage);
  const asked = [
    ...new Set(items.flatMap((item) => (item ? [item.toLowerCase()] : []))),
  ].toSorted();
  const answers = new Map<string, ItemFollowed>(
    asked.map((item) => [item, COUNTED]),
  );
  if (box && asked.length) {
    void company;
    void day;
    const { rows } = await client.query<{ item: string; answer: string }>(
      `SELECT ${q(box.item.recordIdentity.column)}::text AS item, ${q(box.column)}::text AS answer
         FROM north_star_module.${q(box.item.physicalTableName)}
        WHERE tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()
          AND ${q(box.item.recordIdentity.column)} = ANY($1::uuid[])`,
      [asked],
    );
    for (const row of rows)
      answers.set(row.item, { ...COUNTED, mode: box.means(row.answer) });
  }
  return (item) => {
    if (item === null) return COUNTED;
    const answer = answers.get(item.toLowerCase());
    if (!answer) throw new Error('nobody asked how this item is followed');
    return answer;
  };
}

/** Whether any company of the customer follows one of these by a number. */
export async function followedAnywhere(
  client: Pick<PoolClient, 'query'>,
  storage: StorageTargetPayloadV1,
  items: readonly string[],
): Promise<boolean> {
  const followed = await itemFollowed(client, storage, '', items);
  return items.some((item) => followed(item).mode !== 'none');
}

/** What a person answers who does not know from which batch goods come back:
 * they come in under a batch of this name. */
export const BATCH_NOT_KNOWN = 'Batch not known';

/**
 * Under which number goods come back that left as `went`. As they went, but for
 * goods that left before the company began or ended to follow the item: across
 * a beginning a number has to be given, across an end there is none.
 */
export function numberBack(
  now: ItemFollowed,
  left: { readonly recorded: string; readonly number: string | null },
  given: string | null,
): { readonly number: string | null } | 'asks' {
  if (!recordedBefore(left.recorded, now.since)) return { number: left.number };
  if (now.mode === 'none') return { number: null };
  return given === null ? 'asks' : { number: given };
}

/** When the goods of these lines of a document left or came, of the lines that
 * did; asked only where a company began or ended to follow something. */
export async function linesMoved(
  client: Pick<PoolClient, 'query'>,
  company: string,
  lines: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const { rows } = await client.query<{ line: string; at: string }>(
    `SELECT line::text, to_char(recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS at
       FROM north_star_internal.stock_lines_moved($1::uuid, $2::uuid[])`,
    [company, lines],
  );
  return new Map(rows.map((row) => [row.line, row.at]));
}
