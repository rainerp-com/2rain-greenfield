/**
 * JOB-RIGHT-1: what a record's slips took from stock and that is still out, or
 * still on no issued invoice, line by line with its value at the line's price.
 * The quantity out is the stock movements' own (`takenUnits`), and what is
 * billed is the claim the billing button left (`supplied_quantity_claims`), so
 * a move that waits for either never counts for itself.
 *
 * A move that refuses holds the record's slips still first: one that is being
 * confirmed at this moment is not missed. A slip that waits to be confirmed
 * counts as not settled.
 */
import { agreedPriceOf, billedLines } from './billed-stands.js';
import {
  MOVE_CONDITION_SENTENCES,
  type CompiledMoveCondition,
} from '../../canonical-model/src/move-condition.js';
import {
  partsReads,
  type FactRead,
} from '../../canonical-model/src/record-fact.js';
import {
  billableCents,
  DOCGEN_CAPABILITY,
} from '../../canonical-model/src/document-generation.js';
import {
  decimalUnits,
  LineStockBinding,
  unitsDecimal,
} from '../../canonical-model/src/line-stock.js';
import {
  centsText,
  plainDecimal,
} from '../../canonical-model/src/taken-billing-words.js';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import { billButtonsOf } from '../../runtime/src/bill-stages.js';
import type { DocumentGenerationBillTarget } from '../../canonical-model/src/document-generation-schema.js';
import { billKeyPrefix } from './docgen-bill.js';
import { takenUnits } from './docgen-taken.js';
import { readTakePosition } from './line-stock-draft.js';
import {
  LineStockStorage,
  lineStockMachines,
  waitingSlipNames,
} from './line-stock-guard.js';
import {
  asRuntime,
  busy,
  factCatalogs,
  hidden,
  tells,
  type Asked,
  type FactAnswer,
  holdsStill,
} from './record-facts.js';

type PartsOut = Extract<
  CompiledMoveCondition,
  { kind: 'partsBack' | 'partsBilled' }
>;

export async function partsOutFact(
  asked: Asked<PartsOut>,
): Promise<FactAnswer | null> {
  const { client, storage, given, condition, names } = asked;
  const { view, company, recordId } = given;
  if (company === null)
    throw new Error('a record with stock lines has a company');
  const { takeOperationId, price } = condition;
  const catalog = view.projections.operation.payload as {
    readonly operations?: readonly {
      readonly operationId: string;
      readonly lineStock?: unknown;
    }[];
  };
  const binding = LineStockBinding.parse(
    catalog.operations?.find((o) => o.operationId === takeOperationId)
      ?.lineStock,
  );
  const target = storage as unknown as StorageTargetPayloadV1;
  const at = new LineStockStorage(target);
  const machines = lineStockMachines(catalog, takeOperationId, binding);
  if (holdsStill(asked)) {
    const slip = at.entity(machines.slip.entityId);
    try {
      await client.query(
        `SELECT 1 FROM ${at.table(slip)} s
          WHERE s.${at.relation(slip, binding.slip.host)} = $1
            AND s.${at.company(slip)} = $2::uuid
          ORDER BY s.${at.id(slip)}
          FOR SHARE NOWAIT`,
        [recordId, company],
      );
    } catch (error) {
      if ((error as { code?: unknown }).code === '55P03')
        throw busy(given.subject);
      throw error;
    }
  }
  const units = await asRuntime(client, () =>
    takenUnits(catalog, target, takeOperationId).read(
      client,
      company,
      recordId,
    ),
  );
  const billed = new Map<string, bigint>();
  if (condition.kind === 'partsBilled') {
    const prefixes = new Set(
      billButtonsOf(view, given.entityId).flatMap((button) => {
        const bill = button.target as DocumentGenerationBillTarget;
        return bill.lines.kind === 'taken'
          ? [billKeyPrefix(button, bill, recordId)]
          : [];
      }),
    );
    for (const prefix of prefixes) {
      const { rows } = await asRuntime(client, () =>
        client.query<{ unit: string; quantity: string }>(
          `SELECT s.quantity_line_id::text AS unit,
                  trim_scale(s.quantity - coalesce(s.credited, 0))::text AS quantity
             FROM platform.open_item_supplied_by_key_prefix($1,$2,$3) s
            WHERE s.issued AND NOT s.released AND s.quantity_line_id IS NOT NULL`,
          [DOCGEN_CAPABILITY, company, prefix],
        ),
      );
      for (const { unit, quantity } of rows)
        billed.set(unit, (billed.get(unit) ?? 0n) + decimalUnits(quantity));
    }
  }
  const byLine = new Map<string, { units: bigint; unit: string }>();
  for (const one of units) {
    const left = decimalUnits(one.out) - (billed.get(one.id) ?? 0n);
    if (left <= 0n) continue;
    const had = byLine.get(one.lineId);
    byLine.set(one.lineId, {
      units: (had?.units ?? 0n) + left,
      unit: one.unit,
    });
  }
  const waiting = await waitingSlipNames(
    client,
    at,
    machines,
    binding,
    recordId,
    company,
  );
  // BILLED-STANDS-1: an agreed price covers them, and no button bills them
  // beside it, but only once a part of that price is issued: the rest of it is
  // asked for by the move itself. Until then it is what is not billed yet. A
  // share that was credited, or voided for good, keeps its claim: its button
  // bills it no more, so it is billed. What waits on a slip is still asked.
  const scope = { client, storage: target, view, company };
  const agreed =
    condition.kind === 'partsBilled' && byLine.size
      ? await agreedPriceOf(scope, { entityId: given.entityId, recordId }, null)
      : null;
  const covered =
    agreed !== null &&
    // STAGE-BILLS-1: 0.00 agreed is on no bill, ever, and covers all the same.
    (agreed.nothing ||
      (
        await billedLines(scope, [
          { entityId: agreed.entityId, ids: agreed.lineIds },
        ])
      ).some((line) => line.share ?? (agreed.total && line.stands)));
  if (covered) byLine.clear();
  if (!byLine.size && !waiting.length) return null;
  const { figure, item } = partsReads(takeOperationId, factCatalogs(view));
  const held = (reads: readonly FactRead[]) =>
    reads.length > 0 && reads.every(({ queryId }) => names.mayRead(queryId));
  const billing = condition.kind === 'partsBilled';
  if (
    !figure ||
    !held(figure) ||
    (billing && !condition.billReadQueryIds.every(names.mayRead))
  )
    return hidden(
      MOVE_CONDITION_SENTENCES.partsOutHidden(given.subject, billing),
    );
  if (agreed && !covered)
    return tells(
      [
        MOVE_CONDITION_SENTENCES.agreedUnbilled(given.subject, agreed.button),
        ...(waiting.length
          ? [
              MOVE_CONDITION_SENTENCES.partsOut(
                given.subject,
                [],
                null,
                waiting,
                true,
              ),
            ]
          : []),
      ].join(' '),
      binding.host.lineEntity,
      byLine.size,
    );
  const mayName = held(item);
  const { lines } = await readTakePosition(client, {
    view,
    target,
    storage: at,
    binding,
    machines,
    company,
    hostId: recordId,
  });
  const host = at.entity(binding.host.entity);
  const line = at.entity(binding.host.lineEntity);
  const prices = price
    ? new Map(
        (
          await client.query<{ id: string; price: string | null }>(
            `SELECT l.${at.id(line)}::text AS id, l.${at.column(line, price.priceFieldId)}::text AS price
               FROM ${at.table(line)} l
              WHERE l.${at.company(line)} = $1::uuid AND l.${at.id(line)} = ANY($2::uuid[])`,
            [company, [...byLine.keys()]],
          )
        ).rows.map((row) => [row.id, row.price]),
      )
    : new Map<string, string | null>();
  const currency = !price
    ? null
    : 'code' in price.currency
      ? price.currency.code
      : ((
          await client.query<{ currency: string | null }>(
            `SELECT h.${at.column(host, price.currency.fieldId)}::text AS currency
               FROM ${at.table(host)} h
              WHERE h.${at.id(host)} = $1 AND h.${at.company(host)} = $2::uuid`,
            [recordId, company],
          )
        ).rows[0]?.currency ?? null);
  let total: bigint | null = 0n;
  const open = [...byLine]
    .map(([lineId, { units: left, unit }]) => {
      const row = lines.rows.find((one) => one.id === lineId);
      const quantity = unitsDecimal(left);
      const each = prices.get(lineId)?.trim();
      const cents =
        currency && each ? (billableCents(quantity, each) ?? null) : null;
      total = total === null || cents === null ? null : total + cents;
      return {
        order: Number(row?.number ?? Number.MAX_SAFE_INTEGER),
        number: row?.number ?? null,
        item: mayName ? (row?.sku ?? null) : null,
        quantity: [plainDecimal(quantity), unit].filter(Boolean).join(' '),
        value: cents === null ? null : `${currency!} ${centsText(cents)}`,
      };
    })
    .sort((a, b) => a.order - b.order);
  return tells(
    MOVE_CONDITION_SENTENCES.partsOut(
      given.subject,
      open,
      total === null || !open.length
        ? null
        : `${currency!} ${centsText(total)}`,
      waiting,
      billing,
    ),
    binding.host.lineEntity,
    open.length,
  );
}
