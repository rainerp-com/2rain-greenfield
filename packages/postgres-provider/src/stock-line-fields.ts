import { canonicalize } from '@north-star/canonical-model';
import {
  orderStockLinksMatch,
  resolveStockLineColumns,
  type StorageTargetPayloadV1,
  type StockLineFields,
} from '@north-star/compiler';
import { InventoryPostingError } from './inventory-posting-error.js';
export type { StockLineFields } from '@north-star/compiler';
type Slot = keyof StockLineFields;

type Entity = StorageTargetPayloadV1['entities'][number];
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
  const explicit = roles && Object.hasOwn(roles, 'stockLineFields');
  if (!orderStockLinksMatch(target)) invalid();
  const released = target.orderStockLines;
  const declared = released && Object.hasOwn(released, line.entityId);
  if (!declared && !explicit) return {};
  const chosen = declared ? released[line.entityId] : roles?.stockLineFields;
  if (
    declared &&
    explicit &&
    (!roles.stockLineFields ||
      canonicalize(roles.stockLineFields) !== canonicalize(chosen))
  )
    invalid();
  const stockLineColumns = resolveStockLineColumns(target, line, chosen);
  if (!stockLineColumns) invalid();
  return { stockLineColumns };
}

export function stockLineColumn(binding: StockLineColumns, name: string) {
  const fields = binding.stockLineColumns;
  return fields && Object.hasOwn(fields, name)
    ? fields[name as Slot]
    : undefined;
}
