import { canonicalize } from '@north-star/canonical-model';
import { orderStockLinksMatch, resolveStockLineColumns, } from '@north-star/compiler';
import { InventoryPostingError } from './inventory-posting-error.js';
function invalid() {
    throw new InventoryPostingError('INVENTORY_POSTING_STORAGE_INVALID', 'Stock line fields must resolve to distinct columns of the declared types on the selected document line.');
}
/** Resolve only release-owned identities. A command cannot choose fields.
 * Preserve the supplied lookup when there is no field declaration at all. */
export function bindStockLineFields(target, line, roles) {
    const explicit = roles && Object.hasOwn(roles, 'stockLineFields');
    if (!orderStockLinksMatch(target))
        invalid();
    const released = target.orderStockLines;
    const declared = released && Object.hasOwn(released, line.entityId);
    if (!declared && !explicit)
        return {};
    const chosen = declared ? released[line.entityId] : roles?.stockLineFields;
    if (declared &&
        explicit &&
        (!roles.stockLineFields ||
            canonicalize(roles.stockLineFields) !== canonicalize(chosen)))
        invalid();
    const stockLineColumns = resolveStockLineColumns(target, line, chosen);
    if (!stockLineColumns)
        invalid();
    return { stockLineColumns };
}
export function stockLineColumn(binding, name) {
    const fields = binding.stockLineColumns;
    return fields && Object.hasOwn(fields, name)
        ? fields[name]
        : undefined;
}
