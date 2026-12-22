import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '@north-star/runtime/request-runtime-view';
import type { Pool } from 'pg';

import { itemTrackingStorage } from './inventory-write-invariants.js';
import {
  MODULE_RUNTIME_READ_ROLE,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';
import {
  enableStockTracking,
  readStockTrackingState,
  STOCK_TRACKING_SETTING,
  StockTrackingSwitchRefusal,
} from './stock-tracking-switch.js';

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
  // One storage target per release: a release never changes.
  const targets = new Map<string, ReturnType<typeof itemTrackingStorage>>();
  return {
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
      if (!record.entityId.endsWith(':entity.item')) return null;
      const context = trustedContextForRequestRuntimeView(view);
      const releaseId = view.release.releaseId;
      let known = targets.get(releaseId);
      const enabled = await withTrustedRequestRead(
        pool,
        context,
        async (client) => {
          const { enabledAt } = await readStockTrackingState(client);
          if (enabledAt.size > 0 && !known) {
            const { rows } = await client.query<{
              storage: StorageTargetPayloadV1 | null;
            }>(
              `SELECT north_star_internal.ledger_release_projection($1,
                 'northstar.compiler:projection-family.storage-target') AS storage`,
              [releaseId],
            );
            known = rows[0]?.storage
              ? itemTrackingStorage(rows[0].storage)
              : [];
            targets.clear();
            targets.set(releaseId, known);
          }
          return enabledAt.size > 0;
        },
      );
      const tracking = known?.find(
        ({ item }) => item.entityId === record.entityId,
      );
      const usedSql = tracking?.usedSql;
      if (!enabled || !tracking || !usedSql) return null;
      const used = await withTrustedRequestRead(
        pool,
        context,
        async (client, snapshot) => {
          const read = async () =>
            (await client.query<{ used: boolean }>(usedSql, [record.recordId]))
              .rows[0]?.used === true;
          return snapshot ? read() : withModuleRuntimeRole(client, read);
        },
        MODULE_RUNTIME_READ_ROLE,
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
