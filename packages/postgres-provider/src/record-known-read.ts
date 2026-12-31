/**
 * What a condition reads of a record, as it is now, in the caller's transaction
 * and under the lock it holds: for the steps of an approval (APPROVAL-STEPS-1)
 * and for what an action asks only of some records (OUTSIDE-1-A1). The server
 * reads for itself: who may see a value is asked apart, before anybody is told
 * one. What it cannot read it says so. What is read is worked out by
 * `record-known.ts`; there is no second reader.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type {
  ApprovalAmountNow,
  CompiledApprovalAmount,
} from '../../canonical-model/src/approval-amount.js';
import type { CompiledKnown } from '../../canonical-model/src/approval-steps-schema.js';
import type { CompiledLineKnown } from '../../canonical-model/src/asked-when-schema.js';
import type {
  KnownNow,
  RowNow,
} from '../../canonical-model/src/record-known.js';
import type { CompanyDay } from './condition-sql.js';
import { calendarOfMoment } from './day-spans.js';
import { storedConditionColumn } from './list-condition-sql.js';
import { approvalCompanyPredicate } from './move-approval.js';

type StorageEntity = StorageTargetPayloadV1['entities'][number];
const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** A total or an amount of a record, as an approval by amount reads it. */
export type ReadTotal = (
  amount: CompiledApprovalAmount,
  recordId: string,
) => Promise<ApprovalAmountNow>;

/** What these records hold of `known`, each by its ID. */
export async function readKnown(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  entity: StorageEntity,
  known: readonly CompiledKnown[],
  recordIds: readonly string[],
  company: string | null,
  day: CompanyDay | undefined,
  total: ReadTotal,
): Promise<ReadonlyMap<string, RowNow>> {
  const stored = known.filter(({ from }) => from.kind !== 'total');
  const found = new Map(
    (stored.length
      ? await readKnownRows(client, storage, {
          entity,
          known: stored,
          recordIds,
          company,
          day,
        })
      : []
    ).map(({ of, now }) => [of, now]),
  );
  // What is not there cannot be read, and the condition says so.
  const rows = new Map(
    recordIds.map((id) => [
      id,
      new Map<string, KnownNow>(
        found.get(id.toLowerCase()) ??
          stored.map(({ key }) => [key, { value: null, unread: 'failed' }]),
      ),
    ]),
  );
  for (const { key, from, currency } of known) {
    if (from.kind !== 'total') continue;
    for (const [recordId, now] of rows) {
      const read = await total(from.amount, recordId);
      now.set(key, {
        value: read.amount,
        ...(currency && { currency: read.currency }),
      });
    }
  }
  return rows;
}

/** What is read of a row: its own values, its links and what they name. */
interface RowsAsked {
  /** The type of the rows. */
  readonly entity: StorageEntity;
  readonly known: readonly CompiledLineKnown[];
  readonly recordIds: readonly string[];
  /** The rows are lines of these records: the link to them. */
  readonly parent?: string;
  readonly company: string | null;
  readonly day: CompanyDay | undefined;
}
/** Each row with the record it is, or belongs to. One statement. */
export async function readKnownRows(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  { entity, known, recordIds, parent, company, day }: RowsAsked,
): Promise<readonly { readonly of: string; readonly now: RowNow }[]> {
  if (!recordIds.length) return [];
  const failed: KnownNow = { value: null, unread: 'failed' };
  const values: unknown[] = [[...recordIds]];
  const bind = (value: unknown) => `$${String(values.push(value))}`;
  const joins: string[] = [];
  const aliases = new Map<string, string>();
  const relationOf = (relationId: string) =>
    storage.relations.find(
      (one) =>
        one.relationId === relationId && one.sourceEntityId === entity.entityId,
    );
  const link = (relationId: string) => {
    const relation = relationOf(relationId);
    return relation && `r.${quoted(relation.relationColumn.physicalName)}`;
  };
  /** The row a link names: live, and of the record's company or shared. */
  const linked = (relationId: string, target: StorageEntity) => {
    const alias = aliases.get(relationId) ?? `l${String(aliases.size)}`;
    if (!aliases.has(relationId)) {
      aliases.set(relationId, alias);
      joins.push(
        `LEFT JOIN north_star_module.${quoted(target.physicalTableName)} AS ${alias}
           ON ${alias}.tenant_id = r.tenant_id AND ${alias}.environment_id = r.environment_id
          AND ${alias}.${quoted(target.recordIdentity.column)} = ${link(relationId)!}
          AND ${alias}.${quoted(target.archive.archivedAtColumn)} IS NULL${approvalCompanyPredicate(target, company, values, `${alias}.`)}`,
      );
    }
    return alias;
  };
  /** The day it was by the calendar of that moment (CALENDAR-SET-1). */
  const momentDay = (moment: string, of: CompanyDay) => {
    const its = calendarOfMoment(
      moment,
      of.spans,
      `${bind(of.zone)}::text`,
      `${bind(of.boundary)}::time`,
    );
    return `to_char((${moment} AT TIME ZONE ${its.zone} - ${its.boundary})::date, 'YYYY-MM-DD')`;
  };
  const text = (
    of: StorageEntity,
    alias: string,
    fieldId: string,
  ): string | null => {
    const column = of.columns.find((one) => one.canonicalFieldId === fieldId);
    if (!column) return null;
    const { sql, as } = storedConditionColumn(
      of,
      column,
      (name) => `${alias}.${quoted(name)}`,
    );
    if (as === 'day') return `to_char(${sql}, 'YYYY-MM-DD')`;
    if (as === 'moment') return (day && momentDay(sql, day)) ?? null;
    return `(${sql})::text`;
  };
  const above = parent === undefined ? undefined : relationOf(parent);
  if (parent !== undefined && !above)
    throw new Error(`the lines behind ${parent} are not stored`);
  const of = above
    ? `r.${quoted(above.relationColumn.physicalName)}`
    : `r.${quoted(entity.recordIdentity.column)}`;
  /** A value of the record a line belongs to: the currency of its amounts. */
  const ofParent = (fieldId: string) => {
    const header = storage.entities.find(
      ({ entityId }) => entityId === above?.targetEntityId,
    );
    if (!header) return null;
    if (!aliases.has('')) {
      aliases.set('', 'h');
      joins.push(
        `LEFT JOIN north_star_module.${quoted(header.physicalTableName)} AS h
           ON h.tenant_id = r.tenant_id AND h.environment_id = r.environment_id
          AND h.${quoted(header.recordIdentity.column)} = ${of}`,
      );
    }
    return text(header, 'h', fieldId);
  };
  const selected: string[] = [`${of}::text`];
  const at = new Map<string, readonly (number | null)[]>();
  const select = (sql: string | null | undefined) =>
    sql ? selected.push(sql) - 1 : null;
  for (const { key, from, currency } of known) {
    if (from.kind === 'own') {
      const value = text(entity, 'r', from.fieldId);
      if (value)
        at.set(key, [
          select(value),
          currency && 'fieldId' in currency
            ? select(text(entity, 'r', currency.fieldId))
            : currency && 'parentFieldId' in currency
              ? select(ofParent(currency.parentFieldId))
              : null,
          null,
          null,
        ]);
    } else if (from.kind === 'link') {
      const id = select(link(from.relationId)?.concat('::text'));
      if (id !== null) at.set(key, [id, null, id, null]);
    } else if (from.kind === 'linked') {
      const target = storage.entities.find(
        ({ entityId }) => entityId === from.entityId,
      );
      const id = link(from.relationId);
      if (!target || !id) continue;
      const alias = linked(from.relationId, target);
      const value = text(target, alias, from.fieldId);
      if (value)
        at.set(key, [
          select(value),
          currency && 'fieldId' in currency
            ? select(text(target, alias, currency.fieldId))
            : null,
          select(`${id}::text`),
          select(`${alias}.${quoted(target.recordIdentity.column)}::text`),
        ]);
    }
  }
  const { rows } = await client.query<Record<string, string | null>>(
    `SELECT ${selected.map((sql, index) => `${sql} AS v${String(index)}`).join(', ')}
       FROM north_star_module.${quoted(entity.physicalTableName)} AS r
       ${joins.join('\n')}
      WHERE r.tenant_id = north_star_internal.trusted_tenant_id()
        AND r.environment_id = north_star_internal.trusted_environment_id()
        AND ${of} = ANY($1::uuid[])${
          // A line that was taken off is no line of the record any more.
          above
            ? ` AND r.${quoted(entity.archive.archivedAtColumn)} IS NULL`
            : ''
        }${approvalCompanyPredicate(entity, company, values, 'r.')}`,
    values,
  );
  return rows.map((row) => {
    const found = new Map<string, KnownNow>(
      known.map(({ key }) => [key, failed]),
    );
    for (const { key, from, currency } of known) {
      const where = at.get(key);
      if (!where) continue;
      const [value, code, id, there] = where.map((index) =>
        index === null ? null : (row[`v${String(index)}`] ?? null),
      );
      // A link that names nobody has no country; one that names a record that is
      // archived or away has one nobody can tell.
      const gone = from.kind === 'linked' && id !== null && there === null;
      found.set(key, {
        value: gone ? null : (value ?? null),
        ...(currency && {
          currency: 'code' in currency ? currency.code : (code ?? null),
        }),
        ...(from.kind !== 'own' && { record: id ?? null }),
        ...(gone && { unread: 'gone' as const }),
      });
    }
    return { of: row.v0!, now: found };
  });
}
