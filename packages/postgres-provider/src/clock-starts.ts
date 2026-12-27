/**
 * CLOCKS-1: what a clock that also makes a record reads, in its own
 * transaction. It writes nothing: the gateway makes the record by its type's
 * own create, as the person who presses.
 */
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { PoolClient } from 'pg';

import { docgenLineNumberFieldId } from '../../canonical-model/src/document-generation.js';
import type { OpenedRecordHost } from '../../runtime/src/opened-record-run.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { labelOf } from './opened-records.js';

type Host<K extends 'dayWanted' | 'namedWork'> = (
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  request: Parameters<OpenedRecordHost[K]>[0],
) => ReturnType<OpenedRecordHost[K]>;

const q = (name: string | undefined) => {
  if (!name || !/^[a-z_][a-z0-9_]{0,62}$/u.test(name))
    throw new Error('clock storage name is not an identifier');
  return `"${name}"`;
};
const entityOf = (storage: StorageTargetPayloadV1, entityId: string) => {
  const found = storage.entities.find((one) => one.entityId === entityId);
  if (!found) throw new Error(`clock storage is missing ${entityId}`);
  return found;
};

/** Asked behind the person's lock, which the clock on the job took. */
export const dayWanted: Host<'dayWanted'> = async (
  client,
  storage,
  { view, nameFieldId, entityId },
) => {
  const { rows } = await client.query<{
    wanted: {
      withJob: string;
      company: string;
      day: string;
      name: string;
    } | null;
  }>('SELECT platform.time_day_wanted($1) AS wanted', [view.release.releaseId]);
  const wanted = rows[0]?.wanted;
  if (!wanted) return null;
  const field = entityOf(storage, entityId).columns.find(
    (column) => column.canonicalFieldId === nameFieldId,
  )?.fieldContract as { readonly maximumLength?: number } | undefined;
  // The day is what tells two of them apart, so it is never what is cut.
  const room = (field?.maximumLength ?? 80) - wanted.day.length - 1;
  return {
    withJob: wanted.withJob,
    company: wanted.company,
    label: labelOf(storage, entityId),
    name: `${wanted.name.slice(0, Math.max(0, room)).trim()} ${wanted.day}`.trim(),
  };
};

export const namedWork: Host<'namedWork'> = async (
  client,
  storage,
  { context, entityId, relationId, parentId, createOperationId, createKey },
) => {
  const work = entityOf(storage, entityId);
  const link = storage.relations.find(
    (one) =>
      one.relationId === relationId && one.sourceEntityId === work.entityId,
  );
  if (!link) throw new Error(`clock storage is missing ${relationId}`);
  const parent = entityOf(storage, link.targetEntityId);
  const numberId = docgenLineNumberFieldId(entityId);
  const number = work.columns.find((one) => one.canonicalFieldId === numberId);
  const scope = `tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()`;
  const label = labelOf(storage, entityId);
  // The same request again: its record stands, whatever was added since.
  const { rowCount } = await client.query(
    `SELECT 1 FROM platform.semantic_operation_receipts
      WHERE (tenant_id, environment_id, action_id, idempotency_key) = ($1, $2, $3, $4)`,
    [context.tenantId, context.environmentId, createOperationId, createKey],
  );
  if (rowCount) return { done: true, label, company: '', number: {} };
  // Two people who name work on one record at once wait for each other, before
  // any row is held, so that no line number is given twice.
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
    `named-work:${context.tenantId}:${context.environmentId}:${parentId}`,
  ]);
  return withModuleRuntimeRole(client, async () => {
    const found = await client.query<{ company: string }>(
      `SELECT ${q(parent.legalEntity?.column)}::text AS company
         FROM north_star_module.${q(parent.physicalTableName)}
        WHERE ${scope} AND ${q(parent.recordIdentity.column)} = $1
          AND ${q(parent.archive.archivedAtColumn)} IS NULL`,
      [parentId],
    );
    const company = found.rows[0]?.company;
    if (!company) return null;
    if (!number) return { done: false, label, company, number: {} };
    // A line taken off keeps its number, so none is given twice.
    const { rows } = await client.query<{ next: string }>(
      `SELECT (coalesce(max(${q(number.physicalName)}), 0) + 1)::text AS next
         FROM north_star_module.${q(work.physicalTableName)}
        WHERE ${scope} AND ${q(link.relationColumn.physicalName)} = $1`,
      [parentId],
    );
    return {
      done: false,
      label,
      company,
      number: { [numberId]: rows[0]!.next },
    };
  });
};
