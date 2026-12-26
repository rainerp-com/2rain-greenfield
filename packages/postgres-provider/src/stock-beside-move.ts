/** SELL-HOME-1: the note of `stock-beside-move.ts` for one record, read now. */
import type { PoolClient } from 'pg';

import {
  stockBesideMove,
  stockBesideMoveWords,
} from '../../canonical-model/src/stock-beside-move.js';
import type { ConditionNames, Storage } from './record-facts.js';

const q = (name: string) => {
  if (!/^[a-z_][a-z0-9_]{0,62}$/u.test(name))
    throw new Error('stock note storage name is not an identifier');
  return `"${name}"`;
};

/** Null for a move that takes nothing away, for a type that is no stock and
 * for a record that names no item: that one never was stock. */
export async function stockBesideNote(
  client: PoolClient,
  storage: Storage,
  operations: readonly unknown[],
  move: { readonly effect: unknown; readonly label?: string | undefined },
  record: { readonly entityId: string; readonly recordId: string },
  subject: string,
  names: ConditionNames,
): Promise<string | null> {
  const beside = stockBesideMove(operations, move.effect);
  const own = storage.entities.find((e) => e.entityId === record.entityId);
  const link = (relationId: string) =>
    storage.relations.find(
      (r) =>
        r.relationId === relationId && r.sourceEntityId === record.entityId,
    );
  const item = beside && link(beside.item);
  const place = beside && link(beside.location);
  if (!beside || !own || !item || !place) return null;
  const { rows } = await client.query<{
    item: string | null;
    place: string | null;
  }>(
    `SELECT s.${q(item.relationColumn.physicalName)}::text AS item,
            s.${q(place.relationColumn.physicalName)}::text AS place
       FROM north_star_module.${q(own.physicalTableName)} s
      WHERE s.tenant_id = north_star_internal.trusted_tenant_id()
        AND s.environment_id = north_star_internal.trusted_environment_id()
        AND s.${q(own.recordIdentity.column)} = $1`,
    [record.recordId],
  );
  const at = rows[0];
  if (!at?.item) return null;
  return stockBesideMoveWords(
    beside,
    subject,
    move.label ?? 'This move',
    await names.title(item.targetEntityId, at.item),
    at.place ? await names.title(place.targetEntityId, at.place) : null,
  );
}
