"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.alternateStockColumns = alternateStockColumns;
const index_js_1 = require("../../packages/compiler/src/index.js");
// Keep every original column alongside a second, independently named choice.
function alternateStockColumns(entity, original, tag) {
    const add = (key, alias) => {
        const previous = entity.columns.find((col) => col.canonicalFieldId === 'northstar.app:field.' + original + '_' + key);
        const id = 'northstar.app:field.' + tag + '_' + alias;
        const field = structuredClone(previous);
        field.canonicalFieldId = id;
        field.fieldContract.fieldId = id;
        field.physicalName = (0, index_js_1.physicalNameFor)('column', id);
        return field;
    };
    const item = add('item_id', 'resource'), unit = add('unit_id', 'measure'), quantity = add('quantity', 'amount');
    entity.columns = [...entity.columns, quantity, unit, item];
    return {
        item,
        unit,
        quantity,
        fields: {
            item_id: item.canonicalFieldId,
            quantity: quantity.canonicalFieldId,
            unit_id: unit.canonicalFieldId,
        },
    };
}
