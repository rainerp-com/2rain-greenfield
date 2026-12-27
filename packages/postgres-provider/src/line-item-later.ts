/**
 * LINES-FOLLOW-1: a line written in words alone (`lineStock.host.itemLater`).
 * It names no item, so nothing is held or taken for it and it has no cost.
 * Everybody who would act on such lines asks here which they are, and names
 * them in the same words: the bill buttons, "Ready to bill", the record's page.
 */
import type { PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import type { LineStockBinding } from '../../canonical-model/src/line-stock.js';
import {
  frozenLineStockBindings,
  LineStockStorage,
} from './line-stock-guard.js';

export interface LineWithoutItem {
  readonly id: string;
  readonly number: string;
  readonly words: string | null;
}

/** The lines of this table whose item may be chosen later, if it may. */
export const itemLaterOf = (
  catalog: unknown,
  lineEntityId: string,
): LineStockBinding['host'] | undefined =>
  frozenLineStockBindings(catalog).find(
    ({ binding: { host } }) =>
      host.lineEntity === lineEntityId && host.itemLater !== undefined,
  )?.binding.host;

/** The live lines of one record that name no item yet, in their order. Read
 * with the module's own rights: the caller asks who may be told. */
export async function linesWithoutItem(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  lineEntityId: string,
  company: string,
  hostId: string,
): Promise<readonly LineWithoutItem[]> {
  const host = itemLaterOf(catalog, lineEntityId);
  if (!host) return [];
  const storage = new LineStockStorage(target);
  const line = storage.entity(host.lineEntity);
  const number = storage.column(
    line,
    `${host.lineEntity.replace(':entity.', ':field.')}_line_number`,
  );
  const { rows } = await client.query<LineWithoutItem>(
    `SELECT ${storage.id(line)}::text AS id, ${number}::text AS number,
            ${storage.column(line, host.itemLater!.words)}::text AS words
       FROM ${storage.table(line)}
      WHERE ${storage.relation(line, host.lines)} = $1::uuid
        AND ${storage.company(line)} = $2::uuid
        AND ${storage.archived(line)} IS NULL
        AND ${storage.relation(line, host.item)} IS NULL
      ORDER BY ${number}, 1`,
    [hostId, company],
  );
  return rows;
}

/** `Line 2 'seal, about 40 mm'` */
export const lineWithoutItemName = ({
  number,
  words,
}: Pick<LineWithoutItem, 'number' | 'words'>): string =>
  `Line ${number}${words?.trim() ? ` '${words.trim()}'` : ''}`;

export const chooseItemFirst = (line: LineWithoutItem): string =>
  `${lineWithoutItemName(line)}: choose its item first.`;
