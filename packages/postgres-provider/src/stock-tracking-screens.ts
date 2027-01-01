import { STOCK_PART } from '../../canonical-model/src/stock-part-ids.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '@north-star/runtime/request-runtime-view';
import type { Pool } from 'pg';

import { storageOf } from './charge-so-far.js';
import { MARKED_PLACE_NOTE, usableStatus } from './held-stock.js';
import { itemTrackingStorage } from './inventory-write-invariants.js';
import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';
import { moduleRead } from './stock-numbers-read.js';
import {
  enableStockTracking,
  readStockTrackingState,
  STOCK_TRACKING_SETTING,
  StockTrackingSwitchRefusal,
} from './stock-tracking-switch.js';
import {
  stockReasonSettings,
  type StockReasonChange,
  type StockReasonSettings,
} from './stock-reason-switch.js';

/**
 * LOT-SERIAL-2: what the app shows of lot and serial tracking. The owner's
 * settings page reads and opens the company switch; the database decides who
 * the owner is and whose company it is. The item page says, before a person
 * tries, whether Tracking can still be chosen there.
 */
export interface StockTrackingSettings {
  readonly owner: boolean;
  readonly enabledAt: ReadonlyMap<string, string>;
  readonly refusal: string | null;
  readonly words: typeof STOCK_TRACKING_SETTING;
}

export interface StockTrackingScreens {
  settings(
    view: RequestRuntimeView,
    turnOn?: { readonly company: string; readonly confirmation: string },
  ): Promise<StockTrackingSettings>;
  /** STOCK-REASON-1: beside it, whether a company asks why. */
  reasons(
    view: RequestRuntimeView,
    change?: StockReasonChange,
  ): Promise<StockReasonSettings>;
  itemNote(
    view: RequestRuntimeView,
    record: {
      readonly entityId: string;
      readonly recordId: string;
      readonly values: Readonly<Record<string, unknown>>;
    },
  ): Promise<string | null>;
}

export const ITEM_TRACKING_NOTES = Object.freeze({
  chooseFirst:
    'To follow this item by lot or serial number, choose Tracking before its first stock movement. After that it cannot change.',
  fixedNone:
    'This item already has stock history, so it stays Not tracked. To follow it by lot or serial number, make a new item, choose Tracking there first, and count its stock in under that item.',
  fixedBatch:
    'This item is followed by lot number. It has stock history, so that cannot change.',
  fixedUnit:
    'This item is followed by serial number, one number for each piece. It has stock history, so that cannot change.',
});

export function stockTrackingScreens(pool: Pool): StockTrackingScreens {
  return {
    reasons: (view, change) => stockReasonSettings(pool, view, change),
    async settings(view, turnOn) {
      const context = trustedContextForRequestRuntimeView(view);
      let refusal: string | null = null;
      if (turnOn)
        try {
          await withTrustedRequestTransaction(pool, context, (client) =>
            enableStockTracking(client, turnOn.company, turnOn.confirmation),
          );
        } catch (error) {
          if (!(error instanceof StockTrackingSwitchRefusal)) throw error;
          refusal = error.message;
        }
      return {
        ...(await withTrustedRequestTransaction(
          pool,
          context,
          readStockTrackingState,
        )),
        refusal,
        words: STOCK_TRACKING_SETTING,
      };
    },
    async itemNote(view, record) {
      // LOT-TRACE-1: said beside the status of the place, on its own page.
      if (STOCK_PART.place.is(record.entityId)) {
        const usable = usableStatus(record.entityId);
        const status =
          record.values[
            usable.replace(':option.', ':field.').replace(/_usable$/u, '')
          ];
        return typeof status === 'string' && status !== usable
          ? MARKED_PLACE_NOTE
          : null;
      }
      if (!STOCK_PART.thing.is(record.entityId)) return null;
      const context = trustedContextForRequestRuntimeView(view);
      const { enabledAt } = await withTrustedRequestRead(
        pool,
        context,
        readStockTrackingState,
      );
      if (enabledAt.size === 0) return null;
      const tracking = itemTrackingStorage(await storageOf(pool, view)).find(
        ({ item }) => item.entityId === record.entityId,
      );
      const usedSql = tracking?.usedSql;
      if (!tracking || !usedSql) return null;
      const used = await moduleRead(
        pool,
        view,
        async (client) =>
          (await client.query<{ used: boolean }>(usedSql, [record.recordId]))
            .rows[0]?.used === true,
      );
      const mode = tracking.modeOf(record.values[tracking.fieldId]);
      if (!used)
        return mode === 'none' ? ITEM_TRACKING_NOTES.chooseFirst : null;
      return mode === 'none'
        ? ITEM_TRACKING_NOTES.fixedNone
        : mode === 'batch'
          ? ITEM_TRACKING_NOTES.fixedBatch
          : ITEM_TRACKING_NOTES.fixedUnit;
    },
  };
}
