/**
 * CREDIT-LIMIT-2: what counts against one customer's credit limit on a
 * company's own record types, in one currency and over all its legal companies:
 * what is owed (open charges less unused payments and credits) and what is
 * agreed and not billed. The rule on an action (`credit-limit-fact.ts`) and the
 * built-in Confirm (`settlement-capability-executor.ts`) both add it up here.
 *
 * Nothing is converted: an amount in another currency is returned by name.
 * Nothing is guessed: an amount that is not filled in is returned as unknown.
 */
import type { PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  creditAmountText,
  type CompiledCreditLimit,
  type CreditCurrency,
  type CreditElsewhere,
} from '../../canonical-model/src/credit-limit.js';
import { parseExact } from './commercial-amounts.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';

type Work = CompiledCreditLimit['works'][number];
type Query = Pick<PoolClient, 'query'>;

/** More open lines of agreed work than this are not added up in one action. */
export const MAX_AGREED_LINES = 5000;
export const CREDIT_BUSY =
  'Somebody is working on this customer at this moment. Nothing was changed. Try again.';

/** The one lock for a customer's credit: a transaction that decides by the
 * limit holds it to its end, so two never use the same room. */
export const customerCreditKey = (
  scope: readonly string[],
  capabilityId: string,
  customer: string,
) => `${scope[0]!}:${scope[1]!}:${capabilityId}:credit:${customer}`;

/** The rule of the company's own record types for this customer type. */
export function companyCreditLimit(
  view: RequestRuntimeView,
  customerEntityId: string,
): CompiledCreditLimit | null {
  const { operations } = view.projections.operation.payload as unknown as {
    readonly operations?: readonly {
      readonly lifecycle?: string;
      readonly effect?: {
        readonly conditions?: readonly CompiledCreditLimit[];
      };
    }[];
  };
  for (const operation of operations ?? [])
    if (operation.lifecycle !== 'retired')
      for (const condition of operation.effect?.conditions ?? [])
        if (
          condition.kind === 'creditLimit' &&
          condition.customerEntityId === customerEntityId
        )
          return condition;
  return null;
}

/** Amounts are added up exactly, at the scale an amount is stored with. */
const SCALE = 18;
const FACTOR = 10n ** BigInt(SCALE);
export const CREDIT_CENT = FACTOR / 100n;
export function amountUnits(value: string): bigint {
  const parsed = parseExact(value);
  if (!parsed || parsed.scale > SCALE)
    throw new Error('an amount that counts is not an exact decimal');
  return parsed.units * 10n ** BigInt(SCALE - parsed.scale);
}
/** 1,234.50: cents always, and further digits only where there are any. */
export function amountText(units: bigint): string {
  const abs = units < 0n ? -units : units;
  const fraction = String(abs % FACTOR)
    .padStart(SCALE, '0')
    .replace(/0+$/u, '');
  return creditAmountText(
    `${units < 0n ? '-' : ''}${String(abs / FACTOR)}${fraction ? `.${fraction}` : ''}`,
  );
}

/** Empty is no limit; zero is nothing on credit. */
export const limitUnits = (value: unknown): bigint | null =>
  value === null || value === undefined || value === ''
    ? null
    : amountUnits(String(value));
/** Whole cents, never less than the amount. */
export const centsUp = (units: bigint): bigint =>
  units / CREDIT_CENT + (units % CREDIT_CENT > 0n ? 1n : 0n);
export const ownLimitCents = (value: unknown): bigint | null => {
  const units = limitUnits(value);
  // A part of a cent gives no room.
  return units === null ? null : units / CREDIT_CENT;
};

const q = (name: string) => {
  if (!/^[a-z_][a-z0-9_]{0,62}$/u.test(name))
    throw new Error('credit limit storage name is not an identifier');
  return `"${name}"`;
};
function at(storage: StorageTargetPayloadV1, entityId: string) {
  const entity = storage.entities.find((e) => e.entityId === entityId);
  if (!entity) throw new Error(`credit limit ${entityId} has no storage`);
  const column = (id: string) => {
    const name =
      entity.columns.find((c) => c.canonicalFieldId === id)?.physicalName ??
      entity.derivedStateFields.find((c) => c.fieldId === id)?.physicalName ??
      storage.relations.find(
        (r) => r.relationId === id && r.sourceEntityId === entityId,
      )?.relationColumn.physicalName;
    if (!name) throw new Error(`credit limit ${id} has no storage`);
    return `t.${q(name)}`;
  };
  return {
    table: `north_star_module.${q(entity.physicalTableName)}`,
    column,
    id: `t.${q(entity.recordIdentity.column)}`,
    live: `t.${q(entity.archive.archivedAtColumn)} IS NULL`,
    company: entity.legalEntity
      ? `t.${q(entity.legalEntity.column)}::text`
      : 'NULL::text',
    here: `t.tenant_id = north_star_internal.trusted_tenant_id()
          AND t.environment_id = north_star_internal.trusted_environment_id()`,
  };
}
const currencySql = (
  of: ReturnType<typeof at>,
  currency: CreditCurrency,
  next: (value: string) => string,
) =>
  'code' in currency
    ? `${next(currency.code)}::text`
    : `${of.column(currency.fieldId)}::text`;

/** The customer as stored now, whatever its state: an archived one's limit
 * still stands. */
export async function readCustomerLimit(
  client: Query,
  storage: StorageTargetPayloadV1,
  rule: CompiledCreditLimit,
  customer: string,
): Promise<{
  readonly limit: bigint | null;
  readonly currency: string | null;
}> {
  const of = at(storage, rule.customerEntityId);
  const values: string[] = [customer];
  const currency = currencySql(of, rule.limitCurrency, (value) => {
    values.push(value);
    return `$${String(values.length)}`;
  });
  const { rows } = await client.query<{
    limit: string | null;
    currency: string | null;
  }>(
    `SELECT ${of.column(rule.limitFieldId)}::text AS limit, ${currency} AS currency
       FROM ${of.table} t WHERE ${of.here} AND ${of.id} = $1::uuid`,
    values,
  );
  const row = rows[0];
  // The built-in customer keeps its currency as a choice named by its code.
  const code = /(?:^|_)([a-z]{3})$/iu.exec(row?.currency ?? '')?.[1];
  return {
    limit: limitUnits(row?.limit),
    currency: code ? code.toUpperCase() : null,
  };
}

interface AgreedRecord {
  readonly id: string;
  readonly company: string | null;
  readonly customer: string | null;
  readonly currency: string | null;
  readonly parts: { readonly id: string; readonly amount: string | null }[];
}

/** The live records of one type, each with the amounts it consists of. */
async function readRecords(
  client: Query,
  storage: StorageTargetPayloadV1,
  work: Work,
  which:
    | { readonly record: string }
    | { readonly customer: string; readonly except: string | null },
): Promise<AgreedRecord[] | null> {
  const of = at(storage, work.entityId);
  const values: unknown[] = [];
  const next = (value: unknown) => {
    values.push(value);
    return `$${String(values.length)}`;
  };
  const customer = of.column(work.customerRelationId);
  const wanted =
    'record' in which
      ? `${of.id} = ${next(which.record)}::uuid`
      : `${customer} = ${next(which.customer)}::uuid AND ${of.live}
          AND ${of.column(work.stateFieldId)}::text = ANY(${next(work.stateIds)}::text[])
          AND ${of.id} IS DISTINCT FROM ${next(which.except)}::uuid`;
  const { relationId, lineEntityId, fieldId } = work.amount;
  const lines =
    relationId && lineEntityId ? at(storage, lineEntityId) : undefined;
  const line = (column: string) => column.replace(/^t\./u, 'l.');
  const { rows } = await client.query<{
    id: string;
    company: string | null;
    customer: string | null;
    currency: string | null;
    part: string | null;
    amount: string | null;
  }>(
    `SELECT ${of.id}::text AS id, ${of.company} AS company, ${customer}::text AS customer,
            ${currencySql(of, work.currency, next)} AS currency,
            ${lines ? `${line(lines.id)}::text` : `${of.id}::text`} AS part,
            ${lines ? line(lines.column(fieldId)) : of.column(fieldId)}::text AS amount
       FROM ${of.table} t
       ${
         lines
           ? `LEFT JOIN ${lines.table} l ON l.tenant_id = t.tenant_id AND l.environment_id = t.environment_id
            AND ${line(lines.column(relationId!))} = ${of.id} AND ${line(lines.live)}`
           : ''
       }
      WHERE ${of.here} AND ${wanted}
      ORDER BY 1, 5
      LIMIT ${String(MAX_AGREED_LINES + 1)}`,
    values,
  );
  if (rows.length > MAX_AGREED_LINES) return null;
  const records = new Map<string, AgreedRecord>();
  for (const { part, amount, ...row } of rows) {
    const record = records.get(row.id) ?? { ...row, parts: [] };
    if (part !== null) record.parts.push({ id: part, amount });
    records.set(row.id, record);
  }
  return [...records.values()];
}

/**
 * What issued invoices took from each part (a line, or the whole record): the
 * amount before tax of every line that was made from it and is on an issued
 * invoice that is not void. A draft takes nothing. A supplier's bill made from
 * the same line is no invoice to this customer and is not found among them.
 */
async function billedOf(
  client: Query,
  storage: StorageTargetPayloadV1,
  rule: CompiledCreditLimit,
  work: Work,
  records: readonly AgreedRecord[],
): Promise<ReadonlyMap<string, bigint>> {
  const wanted: { part: string; entityId: string; id: string }[] = [];
  const { lineEntityId } = work.amount;
  if (lineEntityId)
    for (const record of records)
      for (const { id } of record.parts)
        wanted.push({ part: id, entityId: lineEntityId, id });
  else {
    for (const { id } of records)
      wanted.push({ part: id, entityId: work.entityId, id });
    // An amount of the whole record is billed through any of its lines.
    for (const { relationId, entityId } of work.lines) {
      if (!records.length) break;
      const lines = at(storage, entityId);
      const { rows } = await client.query<{ id: string; part: string }>(
        `SELECT ${lines.id}::text AS id, ${lines.column(relationId)}::text AS part
           FROM ${lines.table} t
          WHERE ${lines.here} AND ${lines.column(relationId)} = ANY($1::uuid[])`,
        [records.map(({ id }) => id)],
      );
      for (const row of rows) wanted.push({ ...row, entityId });
    }
  }
  const billed = new Map<string, bigint>();
  if (!wanted.length) return billed;
  // The stored link is read by the runtime's own login, not by the role a
  // record is written in; that role is taken up again before the next read.
  const { rows: roles } = await client.query<{ role: string }>(
    'SELECT current_user AS role',
  );
  await client.query('RESET ROLE');
  const { rows: made } = await client.query<{ part: string; line: string }>(
    `SELECT DISTINCT w.part, s.line_id::text AS line
       FROM unnest($1::text[], $2::text[], $3::uuid[]) w(part, entity, id)
      CROSS JOIN LATERAL platform.open_item_supplied_by_source(w.entity, w.id) s
      WHERE s.issued`,
    [
      wanted.map((one) => one.part),
      wanted.map((one) => one.entityId),
      wanted.map((one) => one.id),
    ],
  );
  if (roles[0]!.role === 'north_star_module_runtime')
    await client.query('SET LOCAL ROLE north_star_module_runtime');
  if (!made.length) return billed;
  const amounts = new Map<string, bigint>();
  for (const { lines, side } of rule.charges) {
    if (!lines || side !== 'debit') continue;
    const of = at(storage, lines.entityId);
    const { rows } = await client.query<{ id: string; amount: string | null }>(
      `SELECT ${of.id}::text AS id, ${of.column(lines.amountFieldId)}::text AS amount
         FROM ${of.table} t
        WHERE ${of.here} AND ${of.live} AND ${of.id} = ANY($1::uuid[])`,
      [[...new Set(made.map((one) => one.line))]],
    );
    for (const row of rows)
      if (row.amount !== null) amounts.set(row.id, amountUnits(row.amount));
  }
  for (const { part, line } of made)
    billed.set(part, (billed.get(part) ?? 0n) + (amounts.get(line) ?? 0n));
  return billed;
}

/** What is left to bill of one part: never past nothing, in either sign. */
const left = (amount: bigint, billed: bigint) => {
  const rest = amount - billed;
  return amount < 0n ? (rest < 0n ? rest : 0n) : rest > 0n ? rest : 0n;
};

export interface UnknownAmount {
  readonly entityId: string;
  readonly recordId: string;
  readonly field: string;
}
export interface OwnCredit {
  readonly open: bigint;
  readonly agreed: bigint;
  readonly elsewhere: readonly CreditElsewhere[];
  /** The legal companies whose records count here. */
  readonly companies: readonly string[];
  readonly unknown: UnknownAmount | null;
  readonly tooMany: boolean;
}

/** What one record still brings to the limit. */
export async function ownAmount(
  client: Query,
  storage: StorageTargetPayloadV1,
  rule: CompiledCreditLimit,
  entityId: string,
  recordId: string,
): Promise<{
  readonly customer: string | null;
  readonly currency: string | null;
  /** Null when an amount is not filled in, or there are too many. */
  readonly amount: bigint | null;
  readonly field: string;
  readonly tooMany: boolean;
}> {
  const work = rule.works.find((one) => one.entityId === entityId);
  if (!work) throw new Error('credit limit asked of another record type');
  const records = await readRecords(client, storage, work, {
    record: recordId,
  });
  const record = records?.[0];
  let amount: bigint | null = null;
  if (record && !record.parts.some((part) => part.amount === null)) {
    const billed = await billedOf(client, storage, rule, work, [record]);
    amount = record.parts.reduce(
      (sum, part) =>
        sum + left(amountUnits(part.amount!), billed.get(part.id) ?? 0n),
      0n,
    );
  }
  return {
    customer: record?.customer ?? null,
    currency: record?.currency || null,
    amount,
    field: work.amount.label,
    tooMany: records === null,
  };
}

/** What counts for this customer besides `record`. */
export async function ownCredit(
  client: Query,
  storage: StorageTargetPayloadV1,
  rule: CompiledCreditLimit,
  of: {
    readonly customer: string;
    readonly currency: string;
    /** The record that asks: it is not among its own agreed work. */
    readonly record: string | null;
  },
): Promise<OwnCredit> {
  let open = 0n;
  let agreed = 0n;
  let unknown: UnknownAmount | null = null;
  const elsewhere: CreditElsewhere[] = [];
  const companies = new Set<string>();
  const abroad = (name: string, currency: string | null, units: bigint) =>
    elsewhere.push({
      name,
      amount: `${currency ?? 'no currency'} ${amountText(units)}`,
    });
  for (const charge of rule.charges) {
    const item = at(storage, charge.entityId);
    const { rows } = await client.query<{
      company: string | null;
      number: string | null;
      currency: string | null;
      balance: string;
    }>(
      `SELECT ${item.company} AS company, ${item.column(charge.numberFieldId)}::text AS number,
              ${item.column(charge.currencyFieldId)}::text AS currency,
              ${item.column(charge.balanceFieldId)}::text AS balance
         FROM ${item.table} t
        WHERE ${item.here} AND ${item.live}
          AND ${item.column(charge.customerRelationId)} = $1::uuid
          AND ${item.column(charge.stateFieldId)}::text <> ALL($2::text[])
          AND ${item.column(charge.balanceFieldId)} <> 0
        ORDER BY 2`,
      [of.customer, [charge.draft, charge.void]],
    );
    for (const row of rows) {
      const units =
        amountUnits(row.balance) * (charge.side === 'credit' ? -1n : 1n);
      if (row.company) companies.add(row.company);
      if (row.currency === of.currency) open += units;
      else
        abroad(
          `${charge.label} ${row.number ?? 'without a number'}`,
          row.currency,
          units,
        );
    }
  }
  for (const work of rule.works) {
    const records = await readRecords(client, storage, work, {
      customer: of.customer,
      except: of.record,
    });
    if (!records)
      return {
        open,
        agreed,
        elsewhere,
        companies: [...companies],
        unknown,
        tooMany: true,
      };
    const billed = await billedOf(client, storage, rule, work, records);
    const foreign = new Map<string | null, bigint>();
    for (const record of records) {
      if (record.company) companies.add(record.company);
      for (const { id, amount } of record.parts) {
        if (amount === null) {
          unknown ??= {
            entityId: work.entityId,
            recordId: record.id,
            field: work.amount.label,
          };
          continue;
        }
        const rest = left(amountUnits(amount), billed.get(id) ?? 0n);
        if (record.currency === of.currency) agreed += rest;
        else if (rest !== 0n)
          foreign.set(
            record.currency,
            (foreign.get(record.currency) ?? 0n) + rest,
          );
      }
    }
    for (const [currency, units] of foreign)
      abroad(`agreed ${work.label}`, currency, units);
  }
  return {
    open,
    agreed,
    elsewhere,
    companies: [...companies].sort(),
    unknown,
    tooMany: false,
  };
}

/**
 * Reads until two answers in a row are the same. The figures come from several
 * reads; an invoice issued between them would leave its amount in neither (or
 * a void in neither), and that would look like room.
 */
export async function settled<T>(
  read: () => Promise<T>,
  key: (value: T) => string,
  busy: () => Error,
): Promise<T> {
  let before = await read();
  for (let turn = 0; turn < 4; turn += 1) {
    const now = await read();
    if (key(now) === key(before)) return now;
    before = now;
  }
  throw busy();
}
