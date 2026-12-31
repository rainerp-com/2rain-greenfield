/** The names of the stock engine's sources on whose rows an act stands: the
 * catalogue of acts and the engine both need them, and neither the other. */
export const STOCK_PROVIDER = 'northstar.stock';
/** LOT-TRACE-1: a number both ways through what was made of it, and what is
 * held now or was. */
export const STOCK_TRACE_SOURCE = `${STOCK_PROVIDER}:source.trace`;
export const STOCK_HOLDS_SOURCE = `${STOCK_PROVIDER}:source.holds`;
/** GOODS-ODD-1: the goods used on a record, with their cost there and in the
 * books, and those the list of stock does not have. */
export const STOCK_USED_SOURCE = `${STOCK_PROVIDER}:source.used`;
