import type { Pool } from 'pg';

import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { lotExpiryScreens } from './lot-expiry-screens.js';
import { pickListRead } from './pick-list-read.js';
import { pickSheetRead } from './pick-sheet-read.js';

/** SHOP-STOCK-1: what the pages of daily stock are served from. */
export const dailyStockScreens = (pool: Pool, queries: SemanticQueryGateway) =>
  Object.freeze({
    ...lotExpiryScreens(pool, queries),
    pick: pickListRead(pool, queries),
    sheet: pickSheetRead(pool, queries),
  });
