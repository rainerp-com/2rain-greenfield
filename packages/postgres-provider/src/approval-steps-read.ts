/**
 * APPROVAL-STEPS-1: what the conditions of an approval's steps read, as the
 * record is now, in the transaction that asks, decides or moves, under the
 * record's row lock. The server reads for itself: who may see a value is asked
 * apart, before anybody is told one. What it cannot read it says so, and the
 * step is asked.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import {
  stepsInOrderNow,
  type CompiledKnown,
  type KnownNow,
  type StepNow,
} from '../../canonical-model/src/approval-steps.js';
import type {
  ApprovalAmountNow,
  CompiledApprovalAmount,
} from '../../canonical-model/src/approval-amount.js';
import type { CompiledMoveApproval } from '../../canonical-model/src/move-approval.js';
import { calendarOfMoment } from './day-spans.js';
import { companyDays, type CompanyDay } from './condition-sql.js';
import { storedConditionColumn } from './list-condition-sql.js';
import { approvalCompanyPredicate } from './move-approval.js';

type StorageEntity = StorageTargetPayloadV1['entities'][number];
const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

export async function readStepsInOrder(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  approval: Pick<CompiledMoveApproval, 'inOrder' | 'steps'>,
  entity: StorageEntity,
  recordId: string,
  company: string | null,
  /** A total or an amount of the record itself, as an approval by amount reads it. */
  total: (amount: CompiledApprovalAmount) => Promise<ApprovalAmountNow>,
): Promise<readonly StepNow[]> {
  const { inOrder } = approval;
  if (!inOrder) return [];
  const [day] =
    inOrder.dated && company ? await companyDays(client, [company]) : [];
  const now = new Map<string, KnownNow>();
  const stored = inOrder.known.filter(({ from }) => from.kind !== 'total');
  for (const [key, value] of await storedValues(
    client,
    storage,
    entity,
    stored,
    recordId,
    company,
    day,
  ))
    now.set(key, value);
  for (const { key, from, currency } of inOrder.known) {
    if (from.kind !== 'total') continue;
    const read = await total(from.amount);
    now.set(key, {
      value: read.amount,
      ...(currency && { currency: read.currency }),
    });
  }
  return stepsInOrderNow(approval, now, day?.day ?? null);
}

/** One statement for the record's own values, its links and what they name. */
async function storedValues(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  entity: StorageEntity,
  known: readonly CompiledKnown[],
  recordId: string,
  company: string | null,
  day: CompanyDay | undefined,
): Promise<ReadonlyMap<string, KnownNow>> {
  const failed: KnownNow = { value: null, unread: 'failed' };
  const found = new Map<string, KnownNow>(
    known.map(({ key }) => [key, failed]),
  );
  if (!known.length) return found;
  const values: unknown[] = [recordId];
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
  const selected: string[] = [];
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
          null,
          select(`${id}::text`),
          select(`${alias}.${quoted(target.recordIdentity.column)}::text`),
        ]);
    }
  }
  if (!selected.length) return found;
  const { rows } = await client.query<Record<string, string | null>>(
    `SELECT ${selected.map((sql, index) => `${sql} AS v${String(index)}`).join(', ')}
       FROM north_star_module.${quoted(entity.physicalTableName)} AS r
       ${joins.join('\n')}
      WHERE r.tenant_id = north_star_internal.trusted_tenant_id()
        AND r.environment_id = north_star_internal.trusted_environment_id()
        AND r.${quoted(entity.recordIdentity.column)} = $1${approvalCompanyPredicate(entity, company, values, 'r.')}`,
    values,
  );
  const row = rows[0];
  if (!row || rows.length !== 1) return found;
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
  return found;
}
