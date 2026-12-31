import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  billableCents,
  type DocumentGenerationTakenLines,
} from '../../canonical-model/src/document-generation.js';
import {
  plainDecimal,
  type ComparedAmounts,
} from '../../canonical-model/src/taken-billing-words.js';
import { lineStockBindings } from '../../canonical-model/src/line-stock.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import type { RegisteredCapabilityOperationExecutionRequest } from '../../runtime/src/semantic-operation-gateway.js';
import type { PostgresCapabilityOperationExecutorContext } from './capability-operation-executor-factory.js';
import {
  linePartsSql,
  LineStockStorage,
  lineStockMachines,
} from './line-stock-guard.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';

/**
 * BILL-TAKEN-1 (design BILL-SHIPPED-1, slice 1): what a source record's lines
 * took from stock, one unit per line of a confirmed (Taken) slip, with what
 * is still out of it by the stock movements themselves
 * (`north_star_internal.stock_line_out`, supplied_quantity_claims), never by the slip's own
 * number. `docgen-bill.ts` reviews, withdraws and drafts them; the database
 * enforces the same rules again when the rows are written and issued.
 */
type Entity = StorageTargetPayloadV1['entities'][number];

export interface TakenUnit {
  /** The slip line: what one bill line claims. */
  readonly id: string;
  readonly revision: string;
  /** The source line it was taken for. */
  readonly lineId: string;
  readonly slipName: string;
  readonly unit: string;
  /** Taken less put back, as the movements say. */
  readonly out: string;
  /** Just after the instant it was taken: the exclusive end of that day. */
  readonly earnedPeriodEnd: string;
  readonly itemId: string | null;
}

export interface TakenSource {
  readonly slipLineEntityId: string;
  /** The source line cells a taken bill reads beside its own. */
  readonly lineCells: readonly (readonly [string, string])[];
  readonly read: (
    client: PoolClient,
    company: string,
    sourceId: string,
  ) => Promise<readonly TakenUnit[]>;
  /** Of these lines, those whose own goods come from stock, by the Take
   * step's own rule. */
  readonly stocked: (
    client: PoolClient,
    company: string,
    lineIds: readonly string[],
  ) => Promise<ReadonlySet<string>>;
}

/** What one Take's slips hold for a record, whoever asks and at what price. */
export function takenUnits(
  operationPayload: unknown,
  storage: StorageTargetPayloadV1,
  takeOperationId: string,
  unbound: () => Error = () => new Error('The release has no such slips'),
): {
  readonly binding: ReturnType<typeof lineStockBindings>[number]['binding'];
  readonly at: LineStockStorage;
  readonly slip: Entity;
  readonly slipLineEntityId: string;
  readonly read: TakenSource['read'];
} {
  const binding = lineStockBindings(operationPayload).find(
    (b) => b.operationId === takeOperationId,
  )?.binding;
  if (!binding) throw unbound();
  const at = new LineStockStorage(storage);
  const machines = lineStockMachines(
    operationPayload,
    takeOperationId,
    binding,
  );
  const issue = (
    (operationPayload as { operations?: readonly Record<string, unknown>[] })
      .operations ?? []
  ).find((o) => o.operationId === binding.slip.issueOperation)
    ?.documentPosting as
    { lines: { relation: string }; roles: Record<string, string> } | undefined;
  const slipLineEntityId = storage.relations.find(
    (r) => r.relationId === issue?.lines.relation,
  )?.sourceEntityId;
  if (!issue || !slipLineEntityId) throw unbound();
  const slip: Entity = at.entity(machines.slip.entityId);
  const slipLine: Entity = at.entity(slipLineEntityId);
  return {
    binding,
    at,
    slip,
    slipLineEntityId,
    async read(
      client: PoolClient,
      company: string,
      sourceId: string,
    ): Promise<readonly TakenUnit[]> {
      const found = await withModuleRuntimeRole(client, () =>
        client.query<{
          id: string;
          revision: string;
          line: string;
          slip: string | null;
          unit: string | null;
          item: string | null;
          earned: string;
        }>(
          `SELECT sl.${at.id(slipLine)}::text AS id,
                  sl.${at.revision(slipLine)}::text AS revision,
                  sl.${at.relation(slipLine, binding.slip.hostLine)}::text AS line,
                  s.${at.column(slip, machines.slip.nameFieldId)}::text AS slip,
                  sl.${at.column(slipLine, issue.roles.unit!)}::text AS unit,
                  sl.${at.relation(slipLine, issue.roles.item!)}::text AS item,
                  to_char((s.${at.column(slip, machines.slip.takenAtFieldId)} + interval '1 microsecond')
                    AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS earned
             FROM ${at.table(slip)} s
             JOIN ${at.table(slipLine)} sl
               ON sl.${at.relation(slipLine, issue.lines.relation)} = s.${at.id(slip)}
              AND sl.${at.company(slipLine)} = s.${at.company(slip)}
              AND sl.tenant_id = s.tenant_id AND sl.environment_id = s.environment_id
            WHERE s.${at.relation(slip, binding.slip.host)} = $1
              AND s.${at.company(slip)} = $2::uuid
              AND s.${at.column(slip, machines.slip.stateFieldId)} = $3
            ORDER BY s.${at.column(slip, machines.slip.takenAtFieldId)}, s.${at.id(slip)},
                     sl.${at.column(slipLine, `${slipLineEntityId.replace(':entity.', ':field.')}_line_number`)}, 1`,
          [sourceId, company, machines.slip.taken],
        ),
      );
      if (!found.rows.length) return [];
      const out = new Map(
        (
          await client.query<{ line_id: string; quantity: string }>(
            `SELECT line_id::text, trim_scale(quantity_out)::text AS quantity
               FROM north_star_internal.stock_line_out($1,$2::uuid[])`,
            [company, found.rows.map((row) => row.id)],
          )
        ).rows.map((row) => [row.line_id, row.quantity]),
      );
      return found.rows.map((row) => ({
        id: row.id,
        revision: row.revision,
        lineId: row.line,
        slipName: row.slip ?? 'its slip',
        unit: row.unit ?? '',
        itemId: row.item,
        out: out.get(row.id) ?? '0',
        earnedPeriodEnd: row.earned,
      }));
    },
  };
}

export function takenSource(
  operationPayload: unknown,
  storage: StorageTargetPayloadV1,
  lines: DocumentGenerationTakenLines,
  /** The line's other amounts, compared with what is billed. */
  compared: ComparedAmounts['amounts'],
  unbound: () => Error,
): TakenSource & { readonly slipEntityId: string } {
  const { binding, at, slip, slipLineEntityId, read } = takenUnits(
    operationPayload,
    storage,
    lines.takeOperationId,
    unbound,
  );
  if (binding.host.lines !== lines.relationId) throw unbound();
  const host: Entity = at.entity(binding.host.lineEntity);
  const namespace = binding.host.entity.split(':')[0]!;
  // An item may belong to no one company, so it is not read through `at`.
  const item = storage.entities.find(
    (e) => e.entityId === `${namespace}:entity.item`,
  );
  const policy = item?.columns.find(
    (c) => c.canonicalFieldId === `${namespace}:field.item_inventory_policy`,
  );
  if (!item || !policy) throw unbound();
  return {
    slipEntityId: slip.entityId,
    slipLineEntityId,
    lineCells: [
      ['price', at.column(host, lines.priceFieldId)],
      ['item', at.relation(host, binding.host.item)],
      ['ordered', at.column(host, binding.host.quantity)],
      ...(binding.host.unit
        ? [['unit', at.column(host, binding.host.unit)] as const]
        : []),
      ...compared.flatMap(({ fieldId, currency }, k) => [
        [`total${String(k)}`, at.column(host, fieldId)] as const,
        ...(currency && 'fieldId' in currency && currency.on === 'line'
          ? [[`own${String(k)}`, at.column(host, currency.fieldId)] as const]
          : []),
      ]),
    ],
    async stocked(client, company, lineIds) {
      if (!lineIds.length) return new Set();
      const found = await withModuleRuntimeRole(client, () =>
        client.query<{ id: string }>(
          `SELECT l.${at.id(host)}::text AS id
             FROM ${at.table(host)} l
             JOIN ${at.table(item)} i
               ON i.${at.id(item)} = l.${at.relation(host, binding.host.item)}
              AND i.tenant_id = l.tenant_id AND i.environment_id = l.environment_id
            WHERE l.${at.id(host)} = ANY($1::uuid[]) AND l.${at.company(host)} = $3::uuid
              AND i."${policy.physicalName}" = $2
              AND NOT ${linePartsSql(at, binding.host.lineEntity, 'l')}`,
          [
            lineIds,
            `${namespace}:option.item_inventory_policy_stocked`,
            company,
          ],
        ),
      );
      return new Set(found.rows.map((row) => row.id));
    },
    read,
  };
}

/**
 * The person must be able to read the slips a bill is built from. Without it
 * the press refuses the same way whether or not slips exist: only the
 * permission is asked, nothing is read. Asked before the press opens its
 * transaction (a press never holds two connections).
 */
export async function requireSlipRead(
  ctx: PostgresCapabilityOperationExecutorContext,
  r: RegisteredCapabilityOperationExecutionRequest,
  slipEntityId: string,
  company: string,
  refuse: (reason: string) => never,
): Promise<void> {
  // READ-RIGHT-1: the query that reads a slip, never another one of its type.
  const read = pinnedRecordReadQuery(r.view, slipEntityId);
  const allowed =
    read &&
    (await ctx.queryGateway.previewEligibility(r.view, read.queryId, company));
  if (allowed !== 'eligible')
    refuse(
      'Billing what was taken needs permission to read its stock slips. Ask whoever manages roles.',
    );
}

/** Two stored decimals as integers of one scale. */
function aligned(a: string, b: string) {
  const parts = (value: string) => {
    const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value.trim());
    if (!match) throw new RangeError(`not a decimal: ${value}`);
    const fraction = match[3] ?? '';
    const digits = BigInt(match[2]! + fraction);
    return { units: match[1] ? -digits : digits, scale: fraction.length };
  };
  const x = parts(a),
    y = parts(b);
  const scale = Math.max(x.scale, y.scale);
  return {
    left: x.units * 10n ** BigInt(scale - x.scale),
    right: y.units * 10n ** BigInt(scale - y.scale),
    scale,
  };
}
/** Compared as numbers, whatever their scale. */
export function compareDecimal(a: string, b: string): number {
  const { left, right } = aligned(a, b);
  return left < right ? -1 : left > right ? 1 : 0;
}
export const sameDecimal = (a: string, b: string) => compareDecimal(a, b) === 0;
export const addDecimal = (a: string, b: string) => combined(a, b, 1n);
export const subtractDecimal = (a: string, b: string) => combined(a, b, -1n);
function combined(a: string, b: string, sign: bigint): string {
  const { left, right, scale } = aligned(a, b);
  const rest = left + sign * right;
  const digits = (rest < 0n ? -rest : rest).toString().padStart(scale + 1, '0');
  const whole = digits.slice(0, digits.length - scale);
  return `${rest < 0n ? '-' : ''}${whole}${scale ? `.${digits.slice(-scale)}` : ''}`;
}

/**
 * The amount one unit is billed at, or why it cannot be: the quantity out
 * times the source line's price as read by this press.
 */
export function takenCents(
  unit: TakenUnit,
  price: string | null,
): bigint | 'noPrice' | 'invalid' {
  if (price === null || price.trim() === '') return 'noPrice';
  return billableCents(unit.out, price) ?? 'invalid';
}

/** What the bill line says: "7 EA · Order 1/1", inside the field's length. */
export function takenDescription(
  unit: TakenUnit,
  maximumLength: number,
): string {
  const quantity = [plainDecimal(unit.out), unit.unit]
    .filter(Boolean)
    .join(' ');
  return [...`${quantity} · ${unit.slipName}`].slice(0, maximumLength).join('');
}
