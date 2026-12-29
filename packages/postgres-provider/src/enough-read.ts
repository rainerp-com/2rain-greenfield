/**
 * BUY-ENOUGH-1: what is read of an item to say what is enough: how much of it
 * left stock in the days a company counts, and the smallest order, the pack size
 * and the spare amount where the company says they stand. The arithmetic is
 * `canonical-model/src/enough.ts`.
 *
 * It reads with the signed-in person's own rights: a kind of record they may
 * not read, or only their own of, and there is no answer, for a number would be
 * missing without a word.
 */
import type { Pool } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  exactDecimal,
  exactUnits,
} from '../../canonical-model/src/buying-orders.js';
import {
  NO_SIZES,
  type EnoughDeclaration,
  type ItemEnough,
  type Sizes,
} from '../../canonical-model/src/enough.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { readCompanyCivilDays } from './company-civil-days.js';
import {
  fulfillmentColumn,
  fulfillmentTable,
  quoteFulfillmentIdentifier as q,
} from './fulfillment.js';
import { queryOf } from './line-stock-position-read.js';
import { moduleRead } from './stock-numbers-read.js';

/** What is known of every item of a company at once. */
export interface EnoughRead {
  /** Items something of which is used or kept spare. */
  readonly itemIds: readonly string[];
  readonly of: (itemId: string) => ItemEnough;
}
/** What was taken or shipped, and what of it was put back. Counts, corrections,
 * moves between places and returns to a supplier are not use. */
const USED = ['shipment', 'issue', 'return'] as const;

interface NumberRow {
  readonly item: string;
  readonly supplier: string | null;
  readonly smallest: string | null;
  readonly pack: string | null;
}

export async function readEnough(
  pool: Pool,
  queries: Pick<
    SemanticQueryGateway,
    'previewEligibility' | 'previewOwnRecordsOnly' | 'previewWithheldFields'
  >,
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  company: string,
  declared: EnoughDeclaration,
  itemType: string,
  instant: Date,
): Promise<EnoughRead | 'withheld'> {
  const entityOf = (id: string) => {
    const found = target.entities.find((e) => e.entityId === id);
    if (!found) throw new Error(`what is enough is missing ${id}`);
    return found;
  };
  const holder = (fieldId: string) => {
    const found = target.entities.find((e) =>
      e.columns.some((c) => c.canonicalFieldId === fieldId),
    );
    if (!found) throw new Error(`what is enough is missing ${fieldId}`);
    return found;
  };
  const movement = target.entities.find((e) =>
    e.entityId.endsWith(':entity.inventory_movement'),
  );
  const { sizes = [], spare, usedDays } = declared;
  const places = [
    ...sizes.map((one) => holder((one.smallest ?? one.pack)!).entityId),
    ...(spare ? [holder(spare.field).entityId] : []),
  ];
  for (const type of new Set([
    ...places,
    ...(usedDays && movement ? [movement.entityId] : []),
  ])) {
    const shared = !entityOf(type).legalEntity;
    const queryId = queryOf(type);
    if (
      (await queries.previewEligibility(
        view,
        queryId,
        shared ? null : company,
      )) !== 'eligible' ||
      (await queries.previewOwnRecordsOnly(view, queryId, [company]))
    )
      return 'withheld';
  }
  // A number that is kept from them on the record is not told by a sum either.
  const numbered = new Set([
    ...sizes.flatMap(({ smallest, pack }) => [smallest, pack]),
    spare?.field,
  ]);
  for (const type of new Set(places))
    for (const fieldId of await queries.previewWithheldFields(
      view as never,
      queryOf(type),
      [company],
    ))
      if (numbered.has(fieldId)) return 'withheld';

  const read = await moduleRead(pool, view, async (client) => {
    /** The numbers of one place, by item and supplier; empty ones are none. */
    const numbers = async (
      from: {
        readonly item?: string | undefined;
        readonly supplier?: string | undefined;
      },
      fields: {
        readonly smallest?: string | undefined;
        readonly pack?: string | undefined;
      },
    ): Promise<readonly NumberRow[]> => {
      const entity = holder((fields.smallest ?? fields.pack)!);
      const link = (id: string) =>
        `r.${q(target.relations.find((one) => one.relationId === id)!.relationColumn.physicalName)}`;
      const number = (id: string | undefined) =>
        id === undefined
          ? 'NULL::text'
          : `trim_scale(nullif(greatest(r.${q(
              entity.columns.find((c) => c.canonicalFieldId === id)!
                .physicalName,
            )}::numeric, 0), 0))::text`;
      const { rows } = await client.query<NumberRow>(
        `SELECT DISTINCT * FROM (
           SELECT ${from.item ? link(from.item) : `r.${q(entity.recordIdentity.column)}`}::text AS item,
                  ${from.supplier ? link(from.supplier) : 'NULL'}::text AS supplier,
                  ${number(fields.smallest)} AS smallest, ${number(fields.pack)} AS pack
             FROM ${fulfillmentTable(entity)} r
            WHERE r.tenant_id = north_star_internal.trusted_tenant_id()
              AND r.environment_id = north_star_internal.trusted_environment_id()
              AND ${entity.legalEntity ? `r.${q(entity.legalEntity.column)} = $1::uuid` : '$1::uuid IS NOT NULL'}
              AND r.${q(entity.archive.archivedAtColumn)} IS NULL) n
          WHERE item IS NOT NULL AND (smallest IS NOT NULL OR pack IS NOT NULL)`,
        [company],
      );
      return rows;
    };
    const days = await readCompanyCivilDays(client, company, instant, [
      0,
      -1,
      ...(usedDays ? [-usedDays, 1 - usedDays] : []),
    ]);
    const today = days.get(0);
    if (!today) throw new Error('This company has no calendar');
    let used: readonly {
      readonly item: string;
      readonly quantity: string;
      readonly known: boolean;
    }[] = [];
    if (usedDays && movement) {
      const m = (name: string) =>
        `m.${q(fulfillmentColumn(movement, `inventory_movement_${name}`))}`;
      const roles = movement.columns
        .find((c) =>
          c.canonicalFieldId?.endsWith(
            ':field.inventory_movement_posting_role',
          ),
        )!
        .fieldContract.enumOptionIds.filter((id) =>
          USED.some((role) =>
            id.endsWith(`:option.inventory_posting_role_${role}`),
          ),
        );
      used = (
        await client.query<{ item: string; quantity: string; known: boolean }>(
          `SELECT ${m('item_id')}::text AS item,
                  trim_scale(greatest(-coalesce(sum(${m('quantity_delta')}) FILTER (
                    WHERE ${m('posting_role')}::text = ANY($2::text[])
                      AND ${m('effective_at')} >= $3::timestamptz), 0), 0))::text AS quantity,
                  min(${m('effective_at')}) < $4::timestamptz AS known
             FROM ${fulfillmentTable(movement)} m
            WHERE m.tenant_id = north_star_internal.trusted_tenant_id()
              AND m.environment_id = north_star_internal.trusted_environment_id()
              AND m.${q(movement.legalEntity!.column)} = $1::uuid
              AND m.archived_at IS NULL
              AND ${m('effective_at')} < $5::timestamptz
            GROUP BY 1`,
          [
            company,
            roles,
            days.get(-usedDays)!.start,
            days.get(1 - usedDays)!.start,
            today.start,
          ],
        )
      ).rows;
    }
    return {
      today: today.day,
      from: usedDays ? days.get(-usedDays)!.day : today.day,
      to: days.get(-1)!.day,
      used: new Map(used.map((one) => [one.item, one])),
      sizes: await inTurn(sizes, (one) => numbers(one, one)),
      spare: spare ? await numbers(spare, { pack: spare.field }) : [],
    };
  });

  const byItem = read.sizes.map((rows) => Map.groupBy(rows, (r) => r.item));
  const spares = Map.groupBy(read.spare, (r) => r.item);
  /** One number of rows that agree; what several say otherwise, in words. */
  const agreed = (values: readonly (string | null)[]) => {
    const said = [...new Set(values.filter((one) => one !== null))];
    return {
      value: said.length === 1 ? said[0]! : null,
      several: said.length > 1 ? said : null,
    };
  };
  const sizesOf = (itemId: string, supplierId: string | null): Sizes => {
    const answer: { -readonly [K in keyof Sizes]: Sizes[K] } = { ...NO_SIZES };
    for (const [key, words] of [
      ['smallest', 'smallest order'],
      ['pack', 'pack size'],
    ] as const)
      // A supplier's own number first, then what is said for no supplier.
      for (const [index, of] of [
        ...byItem.map((_, at) => [at, supplierId] as const),
        ...byItem.map((_, at) => [at, null] as const),
      ]) {
        const { value, several } = agreed(
          (byItem[index]!.get(itemId) ?? [])
            .filter((row) => row.supplier === of)
            .map((row) => row[key]),
        );
        if (several) {
          answer.unclear = [
            answer.unclear,
            `More than one ${words} is given: ${several.join(' and ')}`,
          ]
            .filter(Boolean)
            .join('. ');
          break;
        }
        if (value !== null) {
          answer[key] = value;
          break;
        }
      }
    return answer.unclear ? { ...NO_SIZES, unclear: answer.unclear } : answer;
  };
  /** Of a spare amount that is given twice the larger one is kept. */
  const spareOf = (itemId: string) =>
    (spares.get(itemId) ?? []).reduce<string | null>(
      (most, { pack }) =>
        most === null || exactUnits(pack!) > exactUnits(most)
          ? exactDecimal(exactUnits(pack!))
          : most,
      null,
    );
  const usedOf = (itemId: string): ItemEnough['used'] => {
    if (!usedDays) return null;
    const found = read.used.get(itemId);
    return found?.known
      ? { quantity: found.quantity, days: usedDays, to: read.to }
      : {
          short: true,
          days: usedDays,
          from: read.from,
          left: found?.quantity ?? '0',
        };
  };
  return {
    itemIds: [
      ...new Set([
        ...spares.keys(),
        ...[...read.used.values()]
          .filter((one) => one.known && one.quantity !== '0')
          .map((one) => one.item),
      ]),
    ],
    of: (itemId) => ({
      spare: spare ? (spareOf(itemId) ?? '0') : null,
      used: usedOf(itemId),
      today: read.today,
      sizesOf: (supplierId) => sizesOf(itemId, supplierId),
    }),
  };
}

/** One client answers one question at a time. */
async function inTurn<T, R>(
  all: readonly T[],
  ask: (one: T) => Promise<R>,
): Promise<R[]> {
  const found: R[] = [];
  for (const one of all) found.push(await ask(one));
  return found;
}
