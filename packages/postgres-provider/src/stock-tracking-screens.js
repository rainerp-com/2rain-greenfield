import { trustedContextForRequestRuntimeView, } from '@north-star/runtime/request-runtime-view';
import { storageOf } from './charge-so-far.js';
import { itemTrackingStorage } from './inventory-write-invariants.js';
import { withTrustedRequestRead, withTrustedRequestTransaction, } from './request-context.js';
import { moduleRead } from './stock-numbers-read.js';
import { enableStockTracking, readStockTrackingState, STOCK_TRACKING_SETTING, StockTrackingSwitchRefusal, } from './stock-tracking-switch.js';
export const ITEM_TRACKING_NOTES = Object.freeze({
    chooseFirst: 'To follow this item by lot or serial number, choose Tracking before its first stock movement. After that it cannot change.',
    fixedNone: 'This item already has stock history, so it stays Not tracked. To follow it by lot or serial number, make a new item, choose Tracking there first, and count its stock in under that item.',
    fixedBatch: 'This item is followed by lot number. It has stock history, so that cannot change.',
    fixedUnit: 'This item is followed by serial number, one number for each piece. It has stock history, so that cannot change.',
});
export function stockTrackingScreens(pool) {
    return {
        async settings(view, turnOn) {
            const context = trustedContextForRequestRuntimeView(view);
            let refusal = null;
            if (turnOn)
                try {
                    await withTrustedRequestTransaction(pool, context, (client) => enableStockTracking(client, turnOn.company, turnOn.confirmation));
                }
                catch (error) {
                    if (!(error instanceof StockTrackingSwitchRefusal))
                        throw error;
                    refusal = error.message;
                }
            return {
                ...(await withTrustedRequestTransaction(pool, context, readStockTrackingState)),
                refusal,
                words: STOCK_TRACKING_SETTING,
            };
        },
        async itemNote(view, record) {
            if (!record.entityId.endsWith(':entity.item'))
                return null;
            const context = trustedContextForRequestRuntimeView(view);
            const { enabledAt } = await withTrustedRequestRead(pool, context, readStockTrackingState);
            if (enabledAt.size === 0)
                return null;
            const tracking = itemTrackingStorage(await storageOf(pool, view)).find(({ item }) => item.entityId === record.entityId);
            const usedSql = tracking?.usedSql;
            if (!tracking || !usedSql)
                return null;
            const used = await moduleRead(pool, view, async (client) => (await client.query(usedSql, [record.recordId]))
                .rows[0]?.used === true);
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
