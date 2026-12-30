export const STOCK_NUMBER_PARAMETER = 'stockNumber';
export const STOCK_NUMBER_ITEM_PARAMETER = 'item';
export const STOCK_NUMBER_TITLE = 'Where did this number go';
/** The page of one item's numbers, from the item's own page. */
export const stockNumberHref = (itemId) => `/?${new URLSearchParams({ [STOCK_NUMBER_PARAMETER]: '', [STOCK_NUMBER_ITEM_PARAMETER]: itemId }).toString()}`;
