/**
 * MADE-PLAN-1, part 3: the read of a total over what a record's own button
 * made. First the stored links, as the application's own login (the only one
 * they are granted to); then the counted rows, as the module role, in the
 * record's own company. `canonical-model/src/made-totals.ts` says what counts.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  MADE_TOTAL_RECORDS,
  type CompiledMadeSource,
  type UnreadTotal,
} from '../../canonical-model/src/made-totals.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { creditedOnLines } from './billing-credited.js';
import { storedInvoiceLinesSql } from './record-invoiced-read.js';

type StorageEntity = StorageTargetPayloadV1['entities'][number];
const quote = (identifier: string) => {
  if (!/^[a-z_][a-z0-9_]*$/u.test(identifier))
    throw new Error(`made total storage identifier is invalid: ${identifier}`);
  return `"${identifier}"`;
};
const columnOf = (entity: StorageEntity, fieldId: string): string | null =>
  entity.columns.find((c) => c.canonicalFieldId === fieldId)?.physicalName ??
  entity.derivedStateFields.find((d) => d.fieldId === fieldId)?.physicalName ??
  null;

/** One such total, resolved against the pinned storage. */
export interface MadeTotalPlan {
  readonly sourceEntityId: string;
  readonly madeEntityId: string;
  readonly table: string;
  readonly id: string;
  readonly company: string;
  readonly archived: string;
  readonly amount: string | null;
  /** The record's own currency, where the button copies it. */
  readonly ownCurrency: string | null;
  readonly billed: {
    readonly table: string;
    readonly id: string;
    readonly company: string;
    readonly parent: string;
    readonly state: string;
    readonly states: readonly string[];
    readonly currency: string;
    readonly code: string | null;
    /** What issued credit notes took back of lines, in cents. */
    readonly credited: (
      client: PoolClient,
      company: string,
      lineIds: readonly string[],
    ) => Promise<bigint>;
  } | null;
  readonly raised: {
    readonly state: string;
    readonly leftOut: readonly string[];
  } | null;
}

export function madeTotalPlan(
  storage: StorageTargetPayloadV1,
  record: StorageEntity,
  counted: StorageEntity,
  made: CompiledMadeSource,
  spec: { readonly aggregandFieldId?: string; readonly relationId: string },
  view: RequestRuntimeView,
): MadeTotalPlan | null {
  const amount =
    spec.aggregandFieldId === undefined
      ? null
      : columnOf(counted, spec.aggregandFieldId);
  if (
    !counted.legalEntity ||
    !record.legalEntity ||
    (spec.aggregandFieldId !== undefined && amount === null)
  )
    return null;
  const base = {
    sourceEntityId: record.entityId,
    table: `north_star_module.${quote(counted.physicalTableName)}`,
    id: quote(counted.recordIdentity.column),
    company: quote(counted.legalEntity.column),
    archived: quote(counted.archive.archivedAtColumn),
    amount: amount === null ? null : quote(amount),
  };
  if (made.kind === 'raised') {
    const state =
      made.stateFieldId === undefined
        ? null
        : columnOf(counted, made.stateFieldId);
    if (made.stateFieldId !== undefined && state === null) return null;
    return Object.freeze({
      ...base,
      madeEntityId: counted.entityId,
      ownCurrency: null,
      billed: null,
      raised:
        state === null
          ? null
          : { state: quote(state), leftOut: made.leftOut ?? [] },
    });
  }
  const document = storage.entities.find(
    (e) => e.entityId === made.documentEntityId,
  );
  const parent = storage.relations.find(
    (r) =>
      r.relationId === spec.relationId &&
      r.sourceEntityId === counted.entityId &&
      r.targetEntityId === made.documentEntityId,
  );
  const state = document && columnOf(document, made.stateFieldId);
  const currency = document && columnOf(document, made.documentCurrencyFieldId);
  const own =
    'fieldId' in made.currency ? columnOf(record, made.currency.fieldId) : null;
  if (
    !document?.legalEntity ||
    !parent ||
    !state ||
    !currency ||
    ('fieldId' in made.currency && own === null)
  )
    return null;
  return Object.freeze({
    ...base,
    madeEntityId: made.documentEntityId,
    ownCurrency: own === null ? null : quote(own),
    billed: {
      table: `north_star_module.${quote(document.physicalTableName)}`,
      id: quote(document.recordIdentity.column),
      company: quote(document.legalEntity.column),
      parent: quote(parent.relationColumn.physicalName),
      state: quote(state),
      states: made.states,
      currency: quote(currency),
      code: 'code' in made.currency ? made.currency.code : null,
      credited: (
        client: PoolClient,
        company: string,
        lineIds: readonly string[],
      ) =>
        creditedOnLines(
          client,
          storage,
          (view.projections.operation.payload as { operations: unknown })
            .operations,
          {
            tenantId: view.tenantId,
            environmentId: view.environmentId,
            company,
          },
          made.documentEntityId,
          lineIds,
        ),
    },
    raised: null,
  });
}

/** What the record's own statement states for it. */
export const madeTotalInputSql = (
  plan: MadeTotalPlan,
  own: (column: string) => string,
  recordId: string,
  company: string,
) =>
  `json_build_object('record', ${recordId}, 'company', ${company}, 'currency', ${plan.ownCurrency === null ? 'NULL' : own(plan.ownCurrency.replaceAll('"', ''))})`;

interface Stated {
  readonly record: string;
  readonly company: string | null;
  readonly currency: string | null;
}
const statedOf = (value: unknown): Stated =>
  (typeof value === 'string' ? JSON.parse(value) : value) as Stated;

export interface MadeLinks {
  readonly ids: readonly string[];
  /** Taken back of them by issued credit notes, in cents. */
  readonly credited: bigint;
}
/** The lines the record was billed on, or the records it raised. */
export async function madeLinks(
  client: PoolClient,
  plan: MadeTotalPlan,
  value: unknown,
  count: boolean,
): Promise<MadeLinks> {
  const { record, company } = statedOf(value);
  if (company === null) return { ids: [], credited: 0n };
  if (plan.billed) {
    const { text, values } = storedInvoiceLinesSql(company, {
      entityId: plan.sourceEntityId,
      recordId: record,
    });
    const { rows } = await client.query<{ lineId: string }>(text, values);
    const ids = rows.map((r) => r.lineId);
    return {
      ids,
      credited: count ? 0n : await plan.billed.credited(client, company, ids),
    };
  }
  const { rows } = await client.query<{ id: string }>(
    `SELECT DISTINCT target_record_id::text AS id
       FROM platform.docgen_raised_for($1::uuid, $2::uuid)
      WHERE target_entity_id = $3 ORDER BY 1`,
    [company, record, plan.madeEntityId],
  );
  return { ids: rows.map((r) => r.id), credited: 0n };
}

/** A value; not shown to this person; or why there is none (`UnreadTotal`). */
export type MadeTotal = { readonly value: string } | 'withheld' | UnreadTotal;

export async function madeTotal(
  client: PoolClient,
  plan: MadeTotalPlan,
  value: unknown,
  { ids, credited }: MadeLinks,
  { count, scale }: { readonly count: boolean; readonly scale: number },
): Promise<MadeTotal> {
  const { company, currency } = statedOf(value);
  // A record of every company has no one company to read in.
  if (company === null) return 'withheld';
  if (ids.length > MADE_TOTAL_RECORDS) return 'tooMany';
  const { billed, raised } = plan;
  const values: unknown[] = [company, ids];
  const amount = plan.amount === null ? 'NULL::numeric' : `c.${plan.amount}`;
  const parameter = (v: unknown) => `$${String(values.push(v))}`;
  const from = billed
    ? `JOIN ${billed.table} d ON d.${billed.id} = c.${billed.parent}
        AND d.tenant_id = c.tenant_id AND d.environment_id = c.environment_id
        AND d.${billed.company} = c.${plan.company}`
    : '';
  // An issued invoice stays billed when somebody archives it; a stage that
  // is not on the list, draft and void, never counts.
  const where = billed
    ? `d.${billed.state}::text = ANY(${parameter(billed.states)}::text[])`
    : `c.${plan.archived} IS NULL${raised ? ` AND c.${raised.state}::text <> ALL(${parameter(raised.leftOut)}::text[])` : ''}`;
  const { rows } = await client.query<{
    records: string;
    missing: string;
    total: string;
    others: string;
  }>(
    `SELECT count(DISTINCT ${billed ? `d.${billed.id}` : `c.${plan.id}`})::text AS records,
            count(*) FILTER (WHERE ${amount} IS NULL)::text AS missing,
            round(coalesce(sum(${amount}), 0) - ${parameter(String(credited))}::numeric / 100, ${parameter(scale)}::integer)::text AS total,
            ${billed ? `count(*) FILTER (WHERE d.${billed.currency}::text IS DISTINCT FROM ${parameter(billed.code ?? currency)}::text)` : '0'}::text AS others
       FROM ${plan.table} c ${from}
      WHERE c.tenant_id = north_star_internal.trusted_tenant_id()
        AND c.environment_id = north_star_internal.trusted_environment_id()
        AND c.${plan.company} = $1::uuid AND c.${plan.id} = ANY($2::uuid[]) AND ${where}`,
    values,
  );
  const [read] = rows;
  if (count) return { value: read!.records };
  // An amount nobody filled, or one in another currency, is no part of a sum.
  if (read!.others !== '0') return 'otherCurrency';
  if (read!.missing !== '0') return 'noAmount';
  return { value: read!.total };
}
