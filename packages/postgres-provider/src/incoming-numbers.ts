/**
 * NUMBERS-MANY-1: goods that come in with lot or serial numbers, looked at
 * before the person says yes: a line without its number, a piece that is more
 * than one, a number that is here twice, one that is in stock already. The
 * kernel asks the same again under the item's lock (LOT-SERIAL-1); this only
 * says it earlier, and names the number.
 */
import { escapeIdentifier as q, type PoolClient } from 'pg';
import { canonicalStockTrackingNumber } from '../../canonical-model/src/stock-tracking.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  movementNumber,
  type DocumentStockBinding,
  type DocumentStockLine,
} from './document-stock.js';
import { InventoryPostingError } from './inventory-posting-error.js';

const refused = (sentence: string): never => {
  throw new InventoryPostingError(
    'INVENTORY_STOCK_ACCOUNTING_REFUSED',
    sentence,
  );
};
const named = (numbers: readonly string[]) =>
  `${numbers.slice(0, 5).join(', ')}${numbers.length > 5 ? ` and ${String(numbers.length - 5)} more` : ''}`;

/** Under the module role, for a document that brings goods in. */
export async function requireIncomingNumbers(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  binding: DocumentStockBinding,
  company: string,
  lines: readonly DocumentStockLine[],
): Promise<void> {
  if (binding.block.effect !== 'receive') return;
  const { target } = binding.item;
  const mode = target.columns.find((c) =>
    c.canonicalFieldId?.endsWith(':field.item_tracking'),
  )?.physicalName;
  const { movementNumber: kept } = movementNumber(storage);
  if (!mode || !kept) return;
  const { rows: items } = await client.query<{ id: string; mode: string }>(
    `SELECT record_id::text AS id, ${q(mode)}::text AS mode FROM north_star_module.${q(target.physicalTableName)}
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()
        AND record_id = ANY($1::uuid[]) AND ${q(mode)} IS NOT NULL`,
    [[...new Set(lines.map((l) => l.itemId))]],
  );
  const modes = new Map(items.map((row) => [row.id, row.mode]));
  const byUnit = (line: DocumentStockLine) =>
    modes.get(line.itemId)?.endsWith(':option.item_tracking_unit') === true;
  const followed = (line: DocumentStockLine) =>
    byUnit(line) ||
    modes.get(line.itemId)?.endsWith(':option.item_tracking_batch') === true;
  const bare = lines.filter((l) => followed(l) && !l.trackingNumber);
  if (bare.length)
    return refused(
      byUnit(bare[0]!)
        ? `Each piece of this item goes into stock with its own number, one to a line; ${bare.length === 1 ? '1 line has' : `${String(bare.length)} lines have`} none. Reopen the document and give the numbers.`
        : `This item goes into stock with a lot number; ${bare.length === 1 ? '1 line has' : `${String(bare.length)} lines have`} none. Reopen the document and give it.`,
    );
  const several = lines.find((l) => byUnit(l) && l.quantity !== '1');
  if (several)
    return refused(
      `Number ${several.trackingNumber!} stands for one piece, and its line says ${several.quantity}. Give each piece its own number on a line of its own.`,
    );
  const seen = new Map<string, DocumentStockLine>();
  for (const line of lines.filter(byUnit)) {
    const key = `${line.itemId}/${canonicalStockTrackingNumber(line.trackingNumber!)}`;
    if (seen.has(key))
      return refused(`Number ${line.trackingNumber!} is here twice.`);
    seen.set(key, line);
  }
  if (!seen.size) return;
  const column = (local: string) =>
    q(
      kept.movement.columns.find((c) =>
        c.canonicalFieldId?.endsWith(`:field.inventory_movement_${local}`),
      )!.physicalName,
    );
  const { rows } = await client.query<{ key: string }>(
    `SELECT ${column('item_id')}::text || '/' || ${q(kept.number)} AS key
       FROM north_star_module.${q(kept.movement.physicalTableName)}
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()
        AND legal_entity_id = $1 AND archived_at IS NULL
        AND ${column('item_id')} = ANY($2::uuid[]) AND ${q(kept.number)} = ANY($3::text[])
      GROUP BY 1 HAVING sum(${column('quantity_delta')}) > 0`,
    [
      company,
      [...new Set([...seen.values()].map((l) => l.itemId))],
      [...seen.values()].map((l) =>
        canonicalStockTrackingNumber(l.trackingNumber!),
      ),
    ],
  );
  const there = rows.flatMap(({ key }) => {
    const line = seen.get(key);
    return line ? [line.trackingNumber!] : [];
  });
  if (there.length === 1)
    return refused(
      `Number ${there[0]!} is in stock already. Nothing goes into stock until it has another number, or its line is taken off.`,
    );
  if (there.length)
    return refused(
      `Numbers ${named(there.sort())} are in stock already. Nothing goes into stock until they have other numbers, or their lines are taken off.`,
    );
}
