import { canonicalize } from '@north-star/canonical-model';
import { orderStockLines } from '../../canonical-model/src/order-action.js';
import { physicalNameFor, type StorageTargetPayloadV1 } from './storage.js';
type Entity = StorageTargetPayloadV1['entities'][number];
const keys = ['item_id', 'quantity', 'unit_id'] as const;
type Slot = (typeof keys)[number];
export type StockLineFields = Readonly<Record<Slot, string>>;

/** Compile, activate and bind against one definition of a usable column. */
export function resolveStockLineColumns(
  target: StorageTargetPayloadV1,
  line: Entity,
  chosen: StockLineFields | undefined,
) {
  if (!chosen || Object.keys(chosen).length !== keys.length) return null;
  const prefix = line.entityId.split(':')[0] + ':field.';
  const resolve = (key: Slot) => {
    const id = chosen[key];
    if (
      !Object.hasOwn(chosen, key) ||
      typeof id !== 'string' ||
      !id.startsWith(prefix) ||
      !/^[a-z][a-z0-9_]*$/u.test(id.slice(prefix.length))
    )
      return null;
    const original = prefix + line.entityId.split(':entity.')[1] + '_' + key;
    if (
      target.orderStockLines &&
      original !== id &&
      line.columns.some((col) => col.canonicalFieldId === original)
    )
      return null;
    const selected = line.columns.filter((c) => c.canonicalFieldId === id);
    const c = selected[0];
    if (
      !c ||
      selected.length !== 1 ||
      target.entities.some(
        (other) =>
          other !== line &&
          other.columns.some((col) => col.canonicalFieldId === id),
      )
    )
      return null;
    const contract = c.fieldContract;
    const length = key === 'item_id' ? 80 : key === 'unit_id' ? 32 : null;
    if (
      contract?.fieldId !== id ||
      contract.required !== true ||
      contract.writable !== true ||
      c.nullable !== false ||
      contract.normalization !== 'none' ||
      c.collation !== 'binary' ||
      contract.fieldKind !==
        (length === null ? 'exactDecimalFieldType' : 'textFieldType') ||
      contract.bounds?.maximumLength !== length ||
      contract.bounds.precision !== (length === null ? 38 : null) ||
      contract.bounds.scale !== (length === null ? 18 : null) ||
      c.postgresqlType !==
        (length === null ? 'numeric(38,18)' : 'varchar(' + length + ')') ||
      c.physicalName !== physicalNameFor('column', id) ||
      line.columns.some(
        (other) => other !== c && other.physicalName === c.physicalName,
      ) ||
      target.relations.some(
        (edge) =>
          edge.sourceEntityId === line.entityId &&
          edge.relationColumn.physicalName === c.physicalName,
      )
    )
      return null;
    return c.physicalName;
  };

  const item_id = resolve('item_id');
  const unit_id = resolve('unit_id');
  const quantity = resolve('quantity');
  return item_id && unit_id && quantity
    ? Object.freeze({ item_id, unit_id, quantity })
    : null;
}

export function orderStockLinesMatch(declarations: unknown, storage: unknown) {
  const expected = orderStockLines(declarations);
  if (
    !storage ||
    typeof storage !== 'object' ||
    !Object.hasOwn(storage, 'orderStockLines')
  )
    return !expected;
  if (!expected) return false;
  // The projection may be untrusted at activation. Malformed storage is a
  // contract failure, never permission to fall back to inferred fields.
  try {
    const target = storage as StorageTargetPayloadV1;
    if (canonicalize(expected) !== canonicalize(target.orderStockLines))
      return false;
    return Object.entries(expected).every(([id, fields]) => {
      const lines = target.entities.filter((e) => e.entityId === id);
      const line = lines[0];
      if (!line || lines.length !== 1 || !line.legalEntity) return false;
      const parent = id.slice(0, -'_line'.length);
      const links = target.relations.filter(
        (r) => r.sourceEntityId === id && r.ownership === 'parentScopedChild',
      );
      return (
        links.length === 1 &&
        links[0]?.targetEntityId === parent &&
        !!resolveStockLineColumns(target, line, fields)
      );
    });
  } catch {
    return false;
  }
}
