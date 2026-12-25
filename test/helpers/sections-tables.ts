/** SECTIONS-ONE-BILL-1: the stored table of a record type, for a state that no
 * page can make any more. */
import type { Pool } from 'pg';

import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';

import { entity, field, relation } from './proof-names.js';

export async function recordTables(pool: Pool) {
  const { rows } = await pool.query<{ storage: StorageTargetPayloadV1 }>(
    'SELECT platform.document_storage(tenant_id, environment_id) AS storage FROM platform.active_release_pointers LIMIT 1',
  );
  const { entities, relations } = rows[0]!.storage;
  return (type: string) => {
    const found = entities.find((e) => e.entityId === entity(type))!;
    return {
      name: `north_star_module."${found.physicalTableName}"`,
      field: (local: string) =>
        `"${found.columns.find((c) => c.canonicalFieldId === field(`${type}_${local}`))!.physicalName}"`,
      link: (local: string) =>
        `"${relations.find((r) => r.relationId === relation(`${type}_${local}`))!.relationColumn.physicalName}"`,
    };
  };
}
