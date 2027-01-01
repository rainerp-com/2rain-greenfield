/**
 * PARTS-2: how a company follows an item. It is an answer of one company, for one
 * item, from a day on, and this is the one place that asks for it: no engine, page
 * or list reads the box "Tracking" of the item by itself.
 */
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import { escapeIdentifier as q, escapeLiteral, type PoolClient } from 'pg';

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
export function trackingBox(storage: StorageTargetPayloadV1): {
  readonly item: StorageTargetPayloadV1['entities'][number];
  readonly fieldId: string;
  readonly column: string;
  readonly means: (value: unknown) => FollowedMode;
} | null {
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

/** The words of the database (0512): what a part that is asked "how is it
 * followed?" answers. Another word is a mistake, never "only counted". */
const SAID: Readonly<Record<string, FollowedMode>> = {
  none: 'none',
  batch: 'batch',
  number: 'unit',
};
export const followedWord = (mode: FollowedMode): string =>
  mode === 'unit' ? 'number' : mode;
/** The question all of this answers, in the catalogue of the parts. */
export const FOLLOWED_QUESTION = 'stock.followed';

/**
 * How each of these companies follows each of these items on a day, in one
 * statement. Null is now: nobody begins or ends for a day to come. Where nothing was carried over yet (0515) and no
 * row was written, the box of the item says it, as it always did.
 */
async function answersOf(
  client: Pick<PoolClient, 'query'>,
  storage: StorageTargetPayloadV1,
  companies: readonly string[],
  items: readonly string[],
  day: string | null,
): Promise<readonly (ItemFollowed & { readonly item: string })[]> {
  const box = trackingBox(storage);
  if (!box || !items.length || !companies.length) return [];
  const { rows } = await client.query<{
    item: string;
    answer: string | null;
    carried: boolean;
    stood: string | null;
    first: string | null;
    since: string | null;
  }>(
    `SELECT f.item::text AS item, f.answer, f.carried, i.${q(box.column)}::text AS stood,
            CASE WHEN isfinite(f.first_day) THEN f.first_day::text END AS first,
            CASE WHEN isfinite(f.since) THEN to_char(f.since AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') END AS since
       FROM unnest($1::uuid[]) c(id)
       CROSS JOIN LATERAL north_star_internal.item_followed(c.id, $2::uuid[], coalesce($3::date, 'infinity')) f
       LEFT JOIN north_star_module.${q(box.item.physicalTableName)} i
         ON i.tenant_id = north_star_internal.trusted_tenant_id()
        AND i.environment_id = north_star_internal.trusted_environment_id()
        AND i.${q(box.item.recordIdentity.column)} = f.item`,
    [companies, items, day],
  );
  return rows.map((row) => {
    const mode =
      row.answer === null
        ? row.carried
          ? 'none'
          : box.means(row.stood)
        : SAID[row.answer];
    if (!mode)
      throw new Error(
        `an item is followed by “${row.answer!}”, which is unknown`,
      );
    return { item: row.item, mode, firstDay: row.first, since: row.since };
  });
}

/** One company. An item that nobody asked for is a mistake of the caller, and
 * never reads as "only counted". */
export async function itemFollowed(
  client: Pick<PoolClient, 'query'>,
  storage: StorageTargetPayloadV1,
  company: string,
  items: readonly (string | null)[],
  day: string | null = null,
): Promise<FollowedOf> {
  const asked = [
    ...new Set(items.flatMap((item) => (item ? [item.toLowerCase()] : []))),
  ].toSorted();
  const known = numbersKnown(storage);
  const answers = new Map<string, ItemFollowed>(
    known
      ? (await answersOf(client, storage, [company], asked, day)).map(
          ({ item, ...answer }) => [item, answer],
        )
      : asked.map((item) => [item, COUNTED]),
  );
  return (item) => {
    if (item === null) return COUNTED;
    const answer = answers.get(item.toLowerCase());
    if (!answer) throw new Error('nobody said how this item is followed');
    return answer;
  };
}

/** What each company says of these items; `mine`: only those in which the
 * person who asks has a role. For the module role. */
export async function followedByCompanies(
  client: Pick<PoolClient, 'query'>,
  storage: StorageTargetPayloadV1,
  items: readonly string[],
  mine = false,
): Promise<readonly ItemFollowed[]> {
  const master = storage.entities.find((entity) => entity.legalEntityMaster);
  if (!master || !numbersKnown(storage)) return [];
  const id = q(master.recordIdentity.column);
  const { rows } = await client.query<{ id: string }>(
    `SELECT ${mine ? `north_star_internal.stock_companies_mine(array_agg(${id}))` : id}::text AS id
       FROM north_star_module.${q(master.physicalTableName)}
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()`,
  );
  return answersOf(
    client,
    storage,
    rows.map((row) => row.id),
    items,
    null,
  );
}

/** Whether any company of the customer follows one of these by a number. */
export const followedAnywhere = async (
  client: Pick<PoolClient, 'query'>,
  storage: StorageTargetPayloadV1,
  items: readonly string[],
): Promise<boolean> =>
  (await followedByCompanies(client, storage, items)).some(
    ({ mode }) => mode !== 'none',
  );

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

/** What moved first of these lines of documents: when, and of which item; asked
 * only where a company began or ended to follow something, or for a form. */
export async function linesMoved(
  client: Pick<PoolClient, 'query'>,
  company: string,
  slip: { readonly entityId: string; readonly recordId: string },
  lines: readonly string[],
): Promise<
  ReadonlyMap<string, { readonly at: string; readonly item: string }>
> {
  const { rows } = await client.query<{
    line: string;
    item: string;
    at: string;
  }>(
    `SELECT line::text, item::text, to_char(recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS at
       FROM north_star_internal.stock_lines_moved($1::uuid, $2::text, $3::uuid, $4::uuid[])`,
    [company, slip.entityId, slip.recordId, lines],
  );
  return new Map(rows.map(({ line, ...moved }) => [line, moved]));
}

type ItemBox = NonNullable<ReturnType<typeof trackingBox>>;
type Entity = StorageTargetPayloadV1['entities'][number];

/** Tracking is a choice of the company, although the item is shared. Until the
 * carry, the stored choice still answers. A list with no company names the mode
 * only when all of this person's companies agree. No company gives no answer. */
function trackingAnswer(
  box: ItemBox,
  alias: string,
  companies: string,
): string {
  const option = escapeLiteral(
    box.fieldId.replace(':field.', ':option.') + '_',
  );
  const item = `${alias}.${q(box.item.recordIdentity.column)}`;
  const stored = `${alias}.${q(box.column)}`;
  // A report can reach the item through an optional link. No such item is
  // different from a present item whose pieces this company counts.
  return `CASE WHEN ${item} IS NULL THEN NULL ELSE
    (SELECT CASE WHEN count(DISTINCT answer)=1 THEN min(answer) END FROM (
      SELECT CASE WHEN f.answer IS NULL AND NOT f.carried THEN ${stored}::text
                  ELSE ${option} || CASE coalesce(f.answer,'none')
                    WHEN 'batch' THEN 'batch' WHEN 'number' THEN 'unit' WHEN 'none' THEN 'none' END
             END AS answer
        FROM unnest(${companies}) c(id)
        CROSS JOIN LATERAL north_star_internal.item_followed(c.id,ARRAY[${item}],'infinity') f
    ) stated) END`;
}

/** A declared report source has already authorized its company. It reads this
 * value before grouping, comparing or adding up, including across a link. */
export function trackingInSource(
  storage: StorageTargetPayloadV1,
  fieldId: string,
  alias: string,
): string | undefined {
  const box = trackingBox(storage);
  return box?.fieldId === fieldId
    ? trackingAnswer(box, alias, 'ARRAY[$1::uuid]')
    : undefined;
}

/** Only a storage copy for a read is marked. No writer can inherit this table
 * or alter the storage target pinned to the release. */
const readFrom = new WeakMap<Entity, string>();
export const itemReadTable = (entity: Entity): string | undefined =>
  readFrom.get(entity);

/** Every list operand and every selected value must refer to the same column.
 * A program or a delegated act brings its one company from the issued context.
 * A person's selection can narrow their own companies, never add to them. */
export function withItemReads(
  storage: StorageTargetPayloadV1,
  actorCompany: string | null,
  selected?: string,
): StorageTargetPayloadV1 {
  const box = trackingBox(storage);
  if (!box) return storage;
  const master = storage.entities.find((one) => one.legalEntityMaster);
  if (!master) return storage;
  const asked =
    selected === undefined
      ? `ARRAY(SELECT h.${q(master.recordIdentity.column)} FROM north_star_module.${q(master.physicalTableName)} h
      WHERE h.tenant_id=north_star_internal.trusted_tenant_id()
        AND h.environment_id=north_star_internal.trusted_environment_id())`
      : `ARRAY[${escapeLiteral(selected)}::uuid]`;
  const companies =
    actorCompany === null
      ? `ARRAY(SELECT north_star_internal.stock_companies_mine(${asked}))`
      : `ARRAY[${escapeLiteral(actorCompany)}::uuid]`;
  const answer = trackingAnswer(box, 'i', companies);
  const read =
    actorCompany === null
      ? `CASE WHEN (SELECT north_star_internal.stock_followed_by_company()) THEN ${answer} ELSE i.${q(box.column)}::text END`
      : answer;
  const visible = 'tracking_as_read';
  const item = {
    ...box.item,
    columns: box.item.columns.map((column) =>
      column.physicalName === box.column
        ? { ...column, physicalName: visible }
        : column,
    ),
  };
  readFrom.set(
    item,
    `(SELECT i.*, ${read} AS ${q(visible)} FROM north_star_module.${q(item.physicalTableName)} i)`,
  );
  return {
    ...storage,
    entities: storage.entities.map((one) => (one === box.item ? item : one)),
  };
}
