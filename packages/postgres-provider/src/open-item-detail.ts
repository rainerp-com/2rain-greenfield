import { escapeIdentifier, type PoolClient } from 'pg';
import type {
  StorageTargetPayloadV1,
  StorageEntityTarget,
} from '../../compiler/src/storage.js';
import {
  combinePayments,
  openItemPaymentSources,
  type OpenItemDetailBinding,
  type OpenItemDetailRow,
  type OpenItemPaymentRow,
  type OpenItemPaymentsResult,
  type OpenItemPeriod,
} from '../../canonical-model/src/open-item-detail.js';
import {
  REPORT_READER_POLICY,
  type ReportLimits,
} from '../../runtime/src/declared-report.js';

export async function companyAccountHorizon(
  client: PoolClient,
  company: string,
) {
  const { rows } = await client.query<{
    instant: Date;
    businessDate: string;
    zone: string;
    boundary: string;
    calendarId: string;
    calendarVersion: number;
  }>(
    `SELECT transaction_timestamp() AS instant, business_day::text AS "businessDate",
       time_zone AS zone, business_day_boundary::text AS boundary, calendar_id AS "calendarId", version AS "calendarVersion"
       FROM platform.business_calendar_read($1)`,
    [company],
  );
  if (rows.length !== 1) throw new Error('Company calendar unavailable');
  const { instant, ...calendar } = rows[0]!;
  return { ...calendar, readInstant: instant.toISOString() };
}

const tableName = (e: StorageEntityTarget) =>
  'north_star_module.' + escapeIdentifier(e.physicalTableName);
function column(e: StorageEntityTarget, id: string) {
  const name =
    e.columns.find((c) => c.canonicalFieldId === id)?.physicalName ??
    e.derivedStateFields.find((c) => c.fieldId === id)?.physicalName;
  if (!name) throw new Error('Open-item column unavailable');
  return escapeIdentifier(name);
}

/** Read on the caller's governed, read-only repeatable snapshot after checking
 * each collection and operand. No application or invoice-line join can multiply
 * an issued item. Check the combined scoped candidate budget before totals. */
export async function readOpenItemDetail(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  binding: OpenItemDetailBinding,
  scope: {
    tenantId: string;
    environmentId: string;
    company: string;
    partyId: string | null;
    partyCompanyIds: readonly string[] | null;
  },
  limits: ReportLimits = REPORT_READER_POLICY,
) {
  const rows: OpenItemDetailRow[] = [];
  const party = storage.entities.find(
    (e) => e.entityId === binding.population.counterpartyEntityId,
  );
  if (!party) return { kind: 'unavailable' } as const;
  let selectedParty;
  if (scope.partyId !== null) {
    const id = escapeIdentifier(party.recordIdentity.column);
    const selected = await client.query<{ id: string; title: string }>(
      `SELECT ${id}::text AS id, ${column(party, binding.population.titleFieldId)} AS title
         FROM ${tableName(party)}
        WHERE tenant_id=$1 AND environment_id=$2 AND ${id}=$3::uuid
          AND ($4::uuid[] IS NULL OR ${id}=ANY($4::uuid[]))
          ${party.legalEntity ? 'AND legal_entity_id=$5::uuid' : ''}
          AND archived_at IS NULL`,
      [
        scope.tenantId,
        scope.environmentId,
        scope.partyId,
        scope.partyCompanyIds,
        ...(party.legalEntity ? [scope.company] : []),
      ],
    );
    selectedParty = selected.rows[0];
    if (!selectedParty || selectedParty.title === null)
      return { kind: 'unavailable' } as const;
  }
  let remaining = limits.facts;
  for (const { item, stateFieldId, scale, label } of binding.sources) {
    const entity = storage.entities.find((e) => e.entityId === item.entityId);
    const relation = storage.relations.find(
      (r) =>
        r.relationId === item.counterpartyRelationId &&
        r.sourceEntityId === item.entityId &&
        r.targetEntityId === party.entityId,
    );
    if (!entity?.legalEntity || !relation)
      return { kind: 'unavailable' } as const;
    const values = [
      scope.tenantId,
      scope.environmentId,
      scope.company,
      remaining + 1,
      scope.partyId,
    ];
    const candidates = `SELECT * FROM ${tableName(entity)}
        WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3::uuid
        AND ($5::uuid IS NULL OR ${escapeIdentifier(relation.relationColumn.physicalName)}=$5::uuid)
        ORDER BY ${escapeIdentifier(entity.recordIdentity.column)} LIMIT $4`;
    const result = await client.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM (${candidates}) candidates`,
      values,
    );
    remaining -= result.rows[0]!.n;
    if (remaining < 0) return { kind: 'narrow' } as const;
    const date = (id: string | undefined) =>
      id ? `to_char(i.${column(entity, id)},'YYYY-MM-DD')` : 'NULL::text';
    const { rows: sourceRows } = await client.query<
      Omit<OpenItemDetailRow, 'label' | 'scale' | 'entityId' | 'side'>
    >(
      `SELECT i.${escapeIdentifier(entity.recordIdentity.column)}::text AS "recordId", i.revision::text AS revision,
        i.${escapeIdentifier(relation.relationColumn.physicalName)}::text AS "partyId",
        p.${column(party, binding.population.titleFieldId)} AS "partyTitle",
        i.${column(entity, item.numberFieldId)} AS number, i.${column(entity, item.currencyFieldId)} AS currency,
        ${date(item.documentDateFieldId)} AS "documentDate", ${date(item.dueDateFieldId)} AS "dueDate",
        i.${column(entity, item.totalFieldId)}::text AS total, i.${column(entity, item.appliedFieldId)}::text AS applied,
        i.${column(entity, item.balanceFieldId)}::text AS residual
       FROM (${candidates}) i LEFT JOIN ${tableName(party)} p
         ON p.tenant_id=i.tenant_id AND p.environment_id=i.environment_id
        ${party.legalEntity ? 'AND p.legal_entity_id=i.legal_entity_id' : ''}
        AND p.${escapeIdentifier(party.recordIdentity.column)}=i.${escapeIdentifier(relation.relationColumn.physicalName)}
        AND ($7::uuid[] IS NULL OR p.${escapeIdentifier(party.recordIdentity.column)}=ANY($7::uuid[]))
        AND p.archived_at IS NULL
       WHERE i.archived_at IS NULL AND i.${column(entity, stateFieldId)}=ANY($6::text[])`,
      [
        ...values,
        [item.states.open, item.states.partiallySettled],
        scope.partyCompanyIds,
      ],
    );
    for (const row of sourceRows) {
      if (row.partyTitle === null || !row.number)
        return { kind: 'unavailable' } as const;
      rows.push({
        ...row,
        entityId: item.entityId,
        side: item.side,
        label,
        scale,
      });
    }
  }
  return { kind: 'detail', rows, selectedParty } as const;
}

/** ACCT-AP-AGING-1: what was paid to (or received from) each counterparty in
 * a period: issued, unvoided payments (open, partially settled or settled;
 * never a draft or a void) by their document date, in the caller's company
 * and snapshot. An unapplied payment is still a payment. Every payment source
 * must declare a document date, or the total is withheld; an issued,
 * unvoided payment stored without one cannot be placed in any period, so the
 * table is withheld and those payments are counted (`undated`), never
 * silently left out. */
export async function readOpenItemPayments(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  binding: OpenItemDetailBinding,
  scope: {
    tenantId: string;
    environmentId: string;
    company: string;
    partyId: string | null;
    partyCompanyIds: readonly string[] | null;
  },
  period: OpenItemPeriod,
): Promise<OpenItemPaymentsResult> {
  const unavailable = { kind: 'unavailable' } as const;
  const party = storage.entities.find(
    (e) => e.entityId === binding.population.counterpartyEntityId,
  );
  if (!party) return unavailable;
  const rows: (OpenItemPaymentRow & { scale: number })[] = [];
  let undated = 0;
  for (const { item, stateFieldId, scale } of openItemPaymentSources(binding)) {
    const entity = storage.entities.find((e) => e.entityId === item.entityId);
    const relation = storage.relations.find(
      (r) =>
        r.relationId === item.counterpartyRelationId &&
        r.sourceEntityId === item.entityId &&
        r.targetEntityId === party.entityId,
    );
    if (!entity?.legalEntity || !relation || !item.documentDateFieldId)
      return unavailable;
    const rel = 'i.' + escapeIdentifier(relation.relationColumn.physicalName);
    const id = escapeIdentifier(party.recordIdentity.column);
    const states = [
      item.states.open,
      item.states.partiallySettled,
      item.states.settled,
    ];
    const { rows: missing } = await client.query<{ documents: number }>(
      `SELECT count(*)::int AS documents FROM ${tableName(entity)} i
        WHERE i.legal_entity_id=$3::uuid AND i.tenant_id=$1 AND i.environment_id=$2
          AND i.archived_at IS NULL AND i.${column(entity, stateFieldId)}=ANY($4::text[])
          AND i.${column(entity, item.documentDateFieldId)} IS NULL
          AND ($5::uuid IS NULL OR ${rel}=$5::uuid)`,
      [
        scope.tenantId,
        scope.environmentId,
        scope.company,
        states,
        scope.partyId,
      ],
    );
    undated += missing[0]?.documents ?? 0;
    const { rows: sums } = await client.query<
      Omit<OpenItemPaymentRow, 'partyTitle'> & { partyTitle: string | null }
    >(
      `SELECT ${rel}::text AS "partyId", p.${column(party, binding.population.titleFieldId)} AS "partyTitle",
          i.${column(entity, item.currencyFieldId)} AS currency,
          sum(i.${column(entity, item.totalFieldId)})::text AS paid, count(*)::int AS documents
         FROM ${tableName(entity)} i LEFT JOIN ${tableName(party)} p
           ON p.tenant_id=i.tenant_id AND p.environment_id=i.environment_id
          ${party.legalEntity ? 'AND p.legal_entity_id=i.legal_entity_id' : ''}
          AND p.${id}=${rel}
          AND ($8::uuid[] IS NULL OR p.${id}=ANY($8::uuid[]))
          AND p.archived_at IS NULL
        WHERE i.tenant_id=$1 AND i.environment_id=$2 AND i.legal_entity_id=$3::uuid
          AND i.archived_at IS NULL AND i.${column(entity, stateFieldId)}=ANY($4::text[])
          AND i.${column(entity, item.documentDateFieldId)}>=$5::date
          AND i.${column(entity, item.documentDateFieldId)}<$6::date
          AND ($7::uuid IS NULL OR ${rel}=$7::uuid)
        GROUP BY 1,2,3`,
      [
        scope.tenantId,
        scope.environmentId,
        scope.company,
        states,
        period.from,
        period.until,
        scope.partyId,
        scope.partyCompanyIds,
      ],
    );
    for (const sum of sums) {
      if (sum.partyTitle === null || sum.paid === null) return unavailable;
      rows.push({ ...sum, partyTitle: sum.partyTitle, scale });
    }
  }
  if (undated > 0) return { kind: 'undated', documents: undated };
  return { kind: 'payments', ...period, rows: combinePayments(rows) };
}
