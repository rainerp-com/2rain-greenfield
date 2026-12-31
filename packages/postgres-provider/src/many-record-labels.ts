/**
 * LOT-TRACE-1: the names of many records of one type, as this person may read
 * them. Who may read the whole list, and every field the name is made of, gets
 * them in one question; anybody else record by record, as `readRecordLabels`
 * does, so nothing is told here that it would not tell.
 */
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { Pool } from 'pg';

import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import {
  mayReadWholeList,
  readableLabelFields,
  readRecordLabels,
  recordLabelFields,
  typeReadQuery,
} from './record-labels.js';
import { recordNameSql } from './record-name-sql.js';
import { moduleRead } from './stock-numbers-read.js';

/** From so many on, asking what may be read is cheaper than reading each. */
const MANY = 20;

export async function readManyRecordLabels(
  pool: Pool,
  gateway: SemanticQueryGateway,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  entityId: string,
  ids: readonly string[],
  company: string,
): Promise<ReadonlyMap<string, string>> {
  const each = [...new Set(ids)];
  const oneByOne = () =>
    readRecordLabels(gateway, view, entityId, each, company, true);
  const query = typeReadQuery(view, entityId);
  const name = recordNameSql(view, storage, entityId, 'n');
  if (
    each.length < MANY ||
    !query ||
    !name ||
    !(await mayReadWholeList(gateway, view, query, company))
  )
    return oneByOne();
  const { rows } = await moduleRead(pool, view, (client) =>
    client.query<{ id: string; name: string; live: boolean }>(
      `SELECT ${name.id} AS id,${name.sql} AS name,n.archived_at IS NULL AS live
         FROM unnest($1::text[]) w(id) ${name.on('w.id', '$2')}
        WHERE ${name.id} IS NOT NULL AND $2::uuid IS NOT NULL`,
      [each, company],
    ),
  );
  // Which fields of a name this person may read is asked through one record.
  const sample = rows.find(({ live }) => live);
  if (!sample) return oneByOne();
  const [declared, may] = [
    recordLabelFields(view, entityId),
    await readableLabelFields(gateway, view, entityId, sample.id, company),
  ];
  if (
    declared.title !== may.title ||
    declared.code !== may.code ||
    declared.name !== may.name
  )
    return oneByOne();
  return new Map(rows.map((row) => [row.id, row.name]));
}
