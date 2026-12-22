import {
  physicalNameFor,
  type StorageTargetPayloadV1,
} from '../../packages/compiler/src/index.js';

// Keep every original column alongside a second, independently named choice.
export function alternateStockColumns(
  entity: StorageTargetPayloadV1['entities'][number],
  original: string,
  tag: string,
) {
  const add = (key: string, alias: string) => {
    const previous = entity.columns.find(
      (col) =>
        col.canonicalFieldId === 'northstar.app:field.' + original + '_' + key,
    )!;
    const id = 'northstar.app:field.' + tag + '_' + alias;
    const field = structuredClone(previous);
    field.canonicalFieldId = id;
    field.fieldContract.fieldId = id;
    field.physicalName = physicalNameFor('column', id);
    return field;
  };
  const item = add('item_id', 'resource'),
    unit = add('unit_id', 'measure'),
    quantity = add('quantity', 'amount');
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
