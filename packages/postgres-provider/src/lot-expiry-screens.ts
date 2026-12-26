import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '@north-star/runtime/request-runtime-view';
import type { Pool } from 'pg';

import { legacyInventoryRoute } from '../../canonical-model/src/inventory-document-posting.js';
import {
  legacyOrderActions,
  orderActionCatalog,
} from '../../canonical-model/src/order-action.js';
import { canonicalStockTrackingNumber } from '../../canonical-model/src/stock-tracking.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { getOf } from './line-stock-position-read.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { RECEIVING_CAPABILITY_ID } from './goods-receipt.js';
import { INVENTORY_POSTING_CAPABILITY_ID } from './inventory-posting-service.js';
import { storageOf } from './charge-so-far.js';
import {
  fulfillmentColumn,
  fulfillmentTable,
  quoteFulfillmentIdentifier as q,
} from './fulfillment.js';
import { readRecordLabels } from './record-labels.js';
import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
  type SnapshotOpeningRead,
} from './request-context.js';
import {
  mayReadMovements,
  moduleRead,
  stockNumbersRead,
} from './stock-numbers-read.js';

/**
 * SHOP-STOCK-1: what the pages of daily stock read and write: which part a
 * company added, the dates of lots, and each yes to an expired one. The
 * database (0306) decides every right; a refusal comes back in words.
 */
const SENTENCES: Readonly<Record<string, string>> = {
  'stockLot.notOpen': 'This is not open here yet. Nothing was changed.',
  'stockLot.ownerOnly': 'Only the owner can change this. Nothing was changed.',
  'stockLot.companyUnknown':
    'Choose one of your own active companies. Nothing was changed.',
  'stockLot.itemOff':
    'The lots of this item have no expiry date in this company. Nothing was changed. The owner can turn it on.',
  'stockLot.denied':
    'You may not do this in this company. Nothing was changed. A lot gets its date from a person who may bring stock in there.',
  'stockLot.dateInvalid':
    'That is not a day a lot can expire on. Nothing was changed.',
  'stockLot.reasonRequired':
    'Say why, in 3 to 300 characters. Nothing was changed.',
  'stockLot.quantityInvalid':
    'Enter how many, as a number above zero. Nothing was changed.',
  'stockLot.changed':
    'This lot has another date now, or it is not expired. Nothing was changed. Look at it again.',
};

/**
 * The operations of this release that post a document which can bring stock
 * in: an order's receipt, a stock document, a count, and an owner's own
 * document that receives. Not everything their capabilities hold: whoever may
 * cancel an order or a count moves no stock. The database asks the person's
 * right to each.
 */
function bringStockIn(view: RequestRuntimeView): readonly string[] {
  const catalog = view.projections.operation.payload;
  const released = orderActionCatalog(catalog)?.inbound?.post;
  return parsePinnedOperationCatalog(catalog).flatMap((op) => {
    if (
      op.lifecycle !== 'active' ||
      op.effect.kind !== 'registeredCapabilityEffect'
    )
      return [];
    const posting = 'documentPosting' in op ? op.documentPosting : undefined;
    const family = registeredSemanticQueryFromPinnedView(
      view,
      op.readBackQueryId,
    )?.sourceEntityId;
    if (!family) return [];
    const namespace = `${family.split(':')[0]!}:operation.`;
    const route = legacyInventoryRoute(op, family, () => true);
    const receives =
      posting && 'effect' in posting
        ? posting.effect === 'receive'
        : op.effect.capability.targetId === RECEIVING_CAPABILITY_ID
          ? op.operationId ===
            (released ?? legacyOrderActions('inbound', namespace).post)
          : op.effect.capability.targetId === INVENTORY_POSTING_CAPABILITY_ID &&
            (route === 'document' || route === 'post');
    return receives ? [op.operationId] : [];
  });
}

export interface ExpiringLot {
  readonly itemId: string;
  readonly item: string;
  readonly lot: string;
  readonly place: string;
  readonly quantity: string;
  readonly expires: string | null;
  readonly expired: boolean;
}
export interface LotExpiryPage {
  readonly today: string;
  readonly mayDate: boolean;
  readonly lots: readonly ExpiringLot[];
  /** Only for one asked item. */
  readonly item: {
    readonly id: string;
    readonly label: string;
    readonly mode: 'none' | 'batch' | 'unit';
    /** What its stock is counted in; null when the reader may not see it. */
    readonly unit: string | null;
    readonly on: boolean;
    readonly dates: readonly {
      readonly lot: string;
      readonly expires: string | null;
      readonly by: string | null;
      readonly at: string;
    }[];
    readonly yeses: readonly {
      readonly lot: string;
      readonly expires: string;
      readonly quantity: string;
      readonly reason: string;
      readonly by: string | null;
      readonly at: string;
      readonly taken: string | null;
      readonly takenOn: string | null;
    }[];
  } | null;
}

export interface StockPartsShown {
  readonly lotExpiry: boolean;
  readonly pickList: boolean;
  readonly owner: boolean;
  readonly added: readonly {
    readonly company: string;
    readonly part: 'lotExpiry' | 'pickList';
    readonly item: string | null;
  }[];
}
/**
 * Every page's menu asks this, so a page's read snapshot carries it in its
 * opening statement (BATCH-272). The database decides every right in it.
 */
export const STOCK_PARTS_SHOWN: SnapshotOpeningRead = Object.freeze({
  sql: `SELECT jsonb_build_object('lotExpiry',lot_expiry,'pickList',pick_list,'owner',owner,'added',added) FROM platform.stock_parts_shown()`,
});

export function lotExpiryScreens(pool: Pool, queries: SemanticQueryGateway) {
  const numbers = stockNumbersRead(pool, queries);
  /** One governed write; the database's refusal comes back in words. */
  const write = async (
    view: RequestRuntimeView,
    sql: string,
    values: readonly unknown[],
  ): Promise<string | null> => {
    try {
      await withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) => client.query(sql, [...values]),
      );
      return null;
    } catch (error) {
      const said = SENTENCES[(error as Error).message];
      if (said) return said;
      throw error;
    }
  };
  /** The unit an item's stock is counted in, as this person's own read says. */
  const unitOf = async (
    view: RequestRuntimeView,
    entityId: string,
    itemId: string,
  ): Promise<string | null> => {
    try {
      const { records } = await queries.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: getOf(entityId),
        arguments: { recordId: itemId, includeArchived: true },
      });
      const unit =
        records[0]?.values[
          `${entityId.replace(':entity.', ':field.')}_base_unit`
        ];
      return typeof unit === 'string' && unit ? unit : null;
    } catch (error) {
      if (error instanceof SemanticQueryPolicyDeniedError) return null;
      throw error;
    }
  };
  const screens = {
    /** What is open here at all, whether the reader is the owner, and what
     * each company they work in added. */
    shown(view: RequestRuntimeView): Promise<StockPartsShown> {
      return withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client, snapshot) =>
          (snapshot?.openingRead(STOCK_PARTS_SHOWN) ??
            (
              await client.query<{ shown: StockPartsShown }>(
                `SELECT (${STOCK_PARTS_SHOWN.sql}) AS shown`,
              )
            ).rows[0]!.shown) as StockPartsShown,
      );
    },
    async parts(view: RequestRuntimeView, company: string) {
      const { rows } = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{ part: string; item: string | null }>(
            'SELECT part,item_id::text AS item FROM platform.stock_parts_on($1::uuid)',
            [company],
          ),
      );
      return {
        pickList: rows.some(({ part }) => part === 'pickList'),
        items: new Set(rows.flatMap(({ item }) => (item ? [item] : []))),
      };
    },
    async setPart(
      view: RequestRuntimeView,
      change: {
        readonly company: string;
        readonly part: 'lotExpiry' | 'pickList';
        readonly itemId: string | null;
        readonly on: boolean;
      },
    ): Promise<string | null> {
      if (
        change.itemId &&
        change.on &&
        (await numbers.modes(view, [change.itemId])).get(change.itemId) !==
          'batch'
      )
        return 'Only an item followed by lot can have expiry dates. Nothing was changed. Choose Tracking: By batch on the item before its first stock movement.';
      return write(view, 'SELECT platform.stock_part_set($1,$2,$3,$4)', [
        change.company,
        change.part,
        change.itemId,
        change.on,
      ]);
    },
    setDate(
      view: RequestRuntimeView,
      change: {
        readonly company: string;
        readonly itemId: string;
        readonly lot: string;
        readonly expires: string | null;
      },
    ): Promise<string | null> {
      return write(view, 'SELECT platform.stock_lot_date_set($1,$2,$3,$4,$5)', [
        change.company,
        change.itemId,
        canonicalStockTrackingNumber(change.lot),
        change.expires,
        bringStockIn(view),
      ]);
    },
    allow(
      view: RequestRuntimeView,
      yes: {
        readonly company: string;
        readonly itemId: string;
        readonly lot: string;
        /** The date the person read beside the lot. */
        readonly expires: string;
        readonly quantity: string;
        readonly reason: string;
      },
    ): Promise<string | null> {
      return write(
        view,
        'SELECT platform.stock_expired_allow($1,$2,$3,$4,$5,$6)',
        [
          yes.company,
          yes.itemId,
          canonicalStockTrackingNumber(yes.lot),
          yes.expires,
          yes.quantity,
          yes.reason,
        ],
      );
    },
    /** Lots on hand that are over or end within `days`, or one item's lots. */
    async page(
      view: RequestRuntimeView,
      company: string,
      asked: { readonly days: number; readonly itemId: string | null },
    ): Promise<LotExpiryPage | 'withheld'> {
      const storage = await storageOf(pool, view);
      if (!(await mayReadMovements(queries, view, storage, company)))
        return 'withheld';
      const movement = storage.entities.find((e) =>
        e.entityId.endsWith(':entity.inventory_movement'),
      )!;
      const ns = movement.entityId.split(':')[0]!;
      const m = (name: string) =>
        q(fulfillmentColumn(movement, `inventory_movement_${name}`));
      const { items } = await screens.parts(view, company);
      const wanted = asked.itemId ? [asked.itemId] : [...items];
      const { today, held } = await moduleRead(pool, view, async (client) => {
        const day = await client.query<{ today: string }>(
          `SELECT north_star_internal.inventory_business_period(
             north_star_internal.trusted_tenant_id(),clock_timestamp())::text AS today`,
        );
        const { rows } = await client.query<{
          item: string;
          lot: string;
          place: string;
          quantity: string;
          expires: string | null;
          expired: boolean;
        }>(
          `SELECT h.item::text AS item,h.lot,h.place::text AS place,trim_scale(h.quantity)::text AS quantity,
                  d.expires_on::text AS expires,coalesce(d.expired,false) AS expired
             FROM (SELECT ${m('item_id')} AS item,${m('tracking_number')} AS lot,${m('location_id')} AS place,
                          sum(${m('quantity_delta')}) AS quantity
                     FROM ${fulfillmentTable(movement)}
                    WHERE tenant_id=north_star_internal.trusted_tenant_id()
                      AND environment_id=north_star_internal.trusted_environment_id()
                      AND ${q(movement.legalEntity!.column)}=$1::uuid AND ${m('item_id')}::text=ANY($2::text[])
                      AND ${m('tracking_number')} IS NOT NULL AND archived_at IS NULL
                    GROUP BY 1,2,3 HAVING sum(${m('quantity_delta')})>0) h
             LEFT JOIN north_star_internal.stock_lot_dates_of($1::uuid,$2::uuid[],NULL) d
               ON (d.item_id::text,d.lot)=(h.item::text,h.lot)
            WHERE $3 OR d.expires_on<=$4::date+$5::int
            ORDER BY d.expires_on NULLS LAST,h.lot,h.item,h.place`,
          [
            company,
            wanted,
            asked.itemId !== null,
            day.rows[0]!.today,
            asked.days,
          ],
        );
        return { today: day.rows[0]!.today, held: rows };
      });
      const names = (entity: string, ids: readonly string[]) =>
        readRecordLabels(
          queries,
          view,
          `${ns}:entity.${entity}`,
          [...new Set(ids)],
          company,
          true,
        );
      const itemNames = await names('item', [
        ...held.map(({ item }) => item),
        ...(asked.itemId ? [asked.itemId] : []),
      ]);
      const places = await names(
        'location',
        held.map(({ place }) => place),
      );
      const { mayDate, dates, yeses } = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) => ({
          mayDate: (
            await client.query<{ may: boolean }>(
              'SELECT platform.stock_lot_date_allowed($1::uuid,$2) AS may',
              [company, bringStockIn(view)],
            )
          ).rows[0]!.may,
          dates: asked.itemId
            ? (
                await client.query<{
                  lot: string;
                  expires: string | null;
                  by: string | null;
                  at: Date;
                }>(
                  `SELECT lot,expires_on::text AS expires,said_by AS by,changed_at AS at
                     FROM platform.stock_lot_date_changes($1,$2)`,
                  [company, asked.itemId],
                )
              ).rows
            : [],
          yeses: asked.itemId
            ? (
                await client.query<{
                  lot: string;
                  expires: string;
                  quantity: string;
                  reason: string;
                  by: string | null;
                  at: Date;
                  taken: string | null;
                  takenOn: string | null;
                }>(
                  `SELECT lot,expires_on::text AS expires,quantity,reason,said_by AS by,given_at AS at,
                          taken,taken_on::text AS "takenOn" FROM platform.stock_expired_yeses($1,$2)`,
                  [company, asked.itemId],
                )
              ).rows
            : [],
        }),
      );
      return {
        today,
        mayDate,
        lots: held.map((row) => ({
          itemId: row.item,
          item: itemNames.get(row.item)!,
          lot: row.lot,
          place: places.get(row.place)!,
          quantity: row.quantity,
          expires: row.expires,
          expired: row.expired,
        })),
        item: asked.itemId
          ? {
              id: asked.itemId,
              label: itemNames.get(asked.itemId)!,
              mode:
                (await numbers.modes(view, [asked.itemId])).get(asked.itemId) ??
                'none',
              unit: await unitOf(view, `${ns}:entity.item`, asked.itemId),
              on: items.has(asked.itemId),
              dates: dates.map((d) => ({ ...d, at: d.at.toISOString() })),
              yeses: yeses.map((y) => ({ ...y, at: y.at.toISOString() })),
            }
          : null,
      };
    },
  };
  return screens;
}
