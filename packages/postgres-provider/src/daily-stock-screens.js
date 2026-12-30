import { lotExpiryScreens } from './lot-expiry-screens.js';
import { pickSheetRead } from './pick-sheet-read.js';
/** SHOP-STOCK-1: what the pages of daily stock are served from. */
export const dailyStockScreens = (pool, queries) => Object.freeze({
    ...lotExpiryScreens(pool, queries),
    sheet: pickSheetRead(pool, queries),
});
