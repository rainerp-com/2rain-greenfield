import {
  BOOKING_USAGE_BINDING,
  BOOKING_USAGE_QUERY_READER,
} from '@north-star/canonical-model';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
} from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryReadModelExecutor } from '../../runtime/src/semantic-query-gateway.js';
import { pageBatchedRead } from './charge-page.js';
import { withRecordRead } from './record-writer-transaction.js';
import { withTrustedRequestRead } from './request-context.js';
import {
  SERVICE_USE_EARLIEST,
  SERVICE_USE_LATEST,
} from '../../canonical-model/src/service-evidence.js';
import {
  StaleUseError,
  registerServiceUseFence,
  registerServiceUseSameThings,
} from './service-use-fence.js';

const cursor = z.string().regex(/^(0|[1-9][0-9]{0,18})$/u);
const window = z.strictObject({
  from: z.iso.datetime({ offset: true }),
  until: z.iso.datetime({ offset: true }),
  afterCursor: cursor.optional(),
  highWater: cursor.optional(),
  pageSize: z.int().min(1).max(128).optional(),
});
/** BOOKING-SLOT-UI §3.2.2 (round 3 ruling): the live answer, selected by
 * `usage: {live: true}`. A strict branch beside the window, so a window
 * keeps every refusal it had and neither shape accepts the other's keys. */
const live = z.strictObject({ live: z.literal(true) });
/** Any other argument parses as the window exactly as before, so a missing
 * or empty window refuses with the same error. */
const usageArgument = (value: unknown) =>
  value !== null &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  'live' in value
    ? live.parse(value)
    : window.parse(value);

interface OwnerAnswer {
  readonly answer: ImmutableJsonValue;
  /** Why this record, and no other of the page, has no answer. */
  readonly refused: string | null;
}
/** The refusal the one-record read raises, as the database words it. */
const answered = ({ answer, refused }: OwnerAnswer): ImmutableJsonValue => {
  if (refused !== null)
    throw Object.assign(new Error(refused), { code: 'P0001' });
  return answer;
};
/** `platform.booking_owner_page`: the use (or, without a period, the live
 * answer) of a page's records. The release is checked once; that a record is
 * there, its company and both rights are asked of each. */
export async function readOwnerPage(
  pool: Pool,
  view: Parameters<SemanticQueryReadModelExecutor>[0]['view'],
  queryId: string,
  recordIds: readonly string[],
  period: { readonly from: string; readonly until: string } | null,
): Promise<ReadonlyMap<string, OwnerAnswer>> {
  return withTrustedRequestRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    async (client) => {
      const { rows } = await client.query<OwnerAnswer & { record: string }>(
        'SELECT record::text, answer, refused FROM platform.booking_owner_page($1,$2,$3,$4,$5,$6)',
        [
          view.release.releaseId,
          view.pointer.fence,
          queryId,
          recordIds,
          period?.from ?? null,
          period?.until ?? null,
        ],
      );
      return new Map(rows.map(({ record, ...one }) => [record, one]));
    },
  );
}

export function bookingOwnerUsageReadModel(
  pool: Pool,
): SemanticQueryReadModelExecutor {
  return async ({ view, definition, result, arguments: args }) => {
    if (result.outcome !== 'exact') return result;
    const row = result.records[0];
    const binding = definition.readModel;
    if (
      !row ||
      result.records.length !== 1 ||
      binding?.binding !== BOOKING_USAGE_BINDING ||
      !binding.resultFields.usage ||
      definition.queryType !== 'get' ||
      // The floor is the highest catalog feature, so it may sit above usage.
      (view.projections.query.requiredRuntimeCapability?.minimumVersion ?? 0) <
        BOOKING_USAGE_QUERY_READER ||
      !args ||
      Array.isArray(args) ||
      typeof args !== 'object' ||
      !('usage' in args)
    )
      throw new Error('booking.invalidUsageBinding');
    const selected = usageArgument(args.usage);
    // OPEN-FOUR-1: inside a press that writes it reads on that connection, as
    // the record itself is read. One of its own would wait for the session of a
    // signed-in person, which the press holds.
    const alone = () =>
      withRecordRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) => {
          if ('live' in selected) {
            const { rows } = await client.query<{ usage: ImmutableJsonValue }>(
              'SELECT platform.booking_owner_live($1,$2,$3,$4) AS usage',
              [
                view.release.releaseId,
                view.pointer.fence,
                definition.queryId,
                row.recordId,
              ],
            );
            return rows[0]!.usage;
          }
          const page = selected;
          const { rows } = await client.query<{ usage: ImmutableJsonValue }>(
            'SELECT platform.booking_owner_usage($1,$2,$3,$4,$5,$6,$7,$8,$9) AS usage',
            [
              view.release.releaseId,
              view.pointer.fence,
              definition.queryId,
              row.recordId,
              page.from,
              page.until,
              page.afterCursor ?? null,
              page.highWater ?? null,
              page.pageSize ?? 64,
            ],
          );
          return rows[0]!.usage;
        },
      );
    const period = 'live' in selected ? null : selected;
    // CHARGE-FAST-1: the rows of one page of charges ask together. A read of
    // what changed since a cursor is one record's own and never asked there.
    const usage =
      period &&
      (period.afterCursor ?? period.highWater ?? period.pageSize) !== undefined
        ? await alone()
        : answered(
            await pageBatchedRead<OwnerAnswer>(
              `booking-use:${JSON.stringify([
                view.requestId,
                view.release.releaseId,
                view.pointer.fence,
                definition.queryId,
                period && [period.from, period.until],
              ])}`,
              row.recordId,
              (recordIds) =>
                readOwnerPage(
                  pool,
                  view,
                  definition.queryId,
                  recordIds,
                  period,
                ),
              async () => ({ answer: await alone(), refused: null }),
            ),
          );
    return {
      ...result,
      records: [
        {
          ...row,
          values: { ...row.values, [binding.resultFields.usage]: usage },
        },
      ],
    };
  };
}

/** Runs on the consuming writer's transaction so its comparison holds until commit. */
export async function bookingOwnerCursorFence(
  client: PoolClient,
  releaseId: string,
  fence: number,
  owners: readonly { readonly queryId: string; readonly recordId: string }[],
) {
  const { rows } = await client.query<{
    result: {
      schemaVersion: 'booking.ownerCursorFence/v1';
      owners: {
        ownerRef: { entityId: string; recordId: string };
        cursor: string;
      }[];
    };
  }>('SELECT platform.booking_owner_cursor_fence($1,$2,$3) AS result', [
    releaseId,
    fence,
    JSON.stringify(owners),
  ]);
  return rows[0]!.result;
}

/** Booking's half of the service-use protocol fence. A consolidated writer
 * takes all endpoint record locks first; Booking locks the whole set of
 * cursors in its canonical order in this single call. */
registerServiceUseFence(
  BOOKING_USAGE_BINDING,
  async (client, releaseId, fence, owners) => {
    const key = (entity: string, id: string) => JSON.stringify([entity, id]);
    const expected = new Map(
      owners.map((o) => [key(o.entityId, o.recordId), o.cursor]),
    );
    if (expected.size !== owners.length)
      throw new Error('Duplicate service-use owner');
    const current = await bookingOwnerCursorFence(
      client,
      releaseId,
      fence,
      owners.map(({ queryId, recordId }) => ({ queryId, recordId })),
    );
    if (
      current.schemaVersion !== 'booking.ownerCursorFence/v1' ||
      current.owners.length !== expected.size
    )
      throw new Error('Stale service-use cursor');
    const stale = current.owners.filter((row) => {
      const id = key(row.ownerRef.entityId, row.ownerRef.recordId);
      return expected.get(id) !== row.cursor || !expected.delete(id);
    });
    if (stale.length)
      throw new StaleUseError(
        'Stale service-use cursor',
        stale.map(({ ownerRef }) => ownerRef.recordId),
      );
  },
);

interface UsageTerms {
  readonly assignedUnitKey: string | null;
  readonly requestedTarget: { readonly key: string | null };
}
/** INVOICE-WORDS-1: the bookings' own history since a cursor. A change of
 * times, a return or a pause leaves the unit; an exchange, another booking or
 * more history than one page does not (or cannot be told). */
registerServiceUseSameThings(
  BOOKING_USAGE_BINDING,
  async (client, releaseId, fence, owner, since) => {
    const { rows } = await client.query<{
      usage: {
        readonly hasMore: boolean;
        readonly changes: readonly {
          readonly before: UsageTerms | null;
          readonly after: UsageTerms;
        }[];
      };
    }>(
      'SELECT platform.booking_owner_usage($1,$2,$3,$4,$5,$6,$7,NULL,128) AS usage',
      [
        releaseId,
        fence,
        owner.queryId,
        owner.recordId,
        SERVICE_USE_EARLIEST,
        SERVICE_USE_LATEST,
        since,
      ],
    );
    const { hasMore, changes } = rows[0]!.usage;
    const unit = (terms: UsageTerms) =>
      terms.assignedUnitKey ?? terms.requestedTarget.key;
    return (
      !hasMore &&
      changes.every(
        ({ before, after }) => before !== null && unit(before) === unit(after),
      )
    );
  },
);
