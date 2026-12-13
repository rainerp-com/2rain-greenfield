import {
  physicalNameFor,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';
import { InventoryPostingError } from './inventory-posting-error.js';

type Entity = StorageTargetPayloadV1['entities'][number];
const keys = ['item_id', 'quantity', 'unit_id'] as const;
type Slot = (typeof keys)[number];
export type StockLineFields = Readonly<Record<Slot, string>>;
export interface StockLineRoles {
  readonly stockLineFields?: StockLineFields;
}

export interface StockLineColumns {
  readonly stockLineColumns?: Readonly<Record<Slot, string>>;
}

function invalid(): never {
  throw new InventoryPostingError(
    'INVENTORY_POSTING_STORAGE_INVALID',
    'Stock line fields must resolve to three distinct required columns on the selected document line.',
  );
}

/** Resolve only release-owned identities. A command cannot choose fields.
 * Preserve the supplied lookup when there is no field declaration at all. */
export function bindStockLineFields(
  target: StorageTargetPayloadV1,
  line: Entity,
  roles?: StockLineRoles,
): StockLineColumns {
  if (!roles || !Object.hasOwn(roles, 'stockLineFields')) return {};
  const chosen = roles.stockLineFields;
  if (!chosen || Object.keys(chosen).length !== keys.length) invalid();
  const prefix = line.entityId.split(':')[0] + ':field.';
  const resolve = (key: Slot) => {
    const id = chosen[key];
    if (
      !Object.hasOwn(chosen, key) ||
      typeof id !== 'string' ||
      !id.startsWith(prefix) ||
      !/^[a-z][a-z0-9_]*$/u.test(id.slice(prefix.length))
    )
      invalid();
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
      invalid();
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
      invalid();
    return c.physicalName;
  };
  return {
    stockLineColumns: Object.freeze({
      item_id: resolve('item_id'),
      quantity: resolve('quantity'),
      unit_id: resolve('unit_id'),
    }),
  };
}

export function stockLineColumn(binding: StockLineColumns, name: string) {
  const fields = binding.stockLineColumns;
  return fields && Object.hasOwn(fields, name)
    ? fields[name as Slot]
    : undefined;
}
