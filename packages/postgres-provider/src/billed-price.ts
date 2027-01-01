/**
 * BILL-TWICE-1: a bill at another price than its goods came in at is no fault,
 * and is said before the yes, with both figures, as `bill-price-words.ts` says
 * it where the difference is booked. Here the goods are not in the books of the
 * company, so nothing of it goes anywhere: it is only told. Every figure is the
 * one this person's own read of the record shows.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import type { OpenItemTypeBinding } from '../../canonical-model/src/open-item.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type {
  SemanticQueryGateway,
  SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { bankDecimal } from './bank-completion-review.js';
import { arrivalOf, ofTenant, readOne } from './billed-arrivals.js';
import { priceText } from './bill-price-words.js';
import { LineStockStorage } from './line-stock-guard.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { readRecordLabels } from './record-labels.js';

const PLAIN = /^\d{1,24}(?:\.\d{1,18})?$/u;
/** An exact decimal in units of 10^-18. */
const exact = (value: string) => {
  const [whole = '0', part = ''] = value.split('.');
  return BigInt(whole + part.padEnd(18, '0'));
};

/** Both prices of one line, and what the difference comes to. */
export function otherPriceSentence(
  line: {
    readonly item: string;
    readonly quantity: string;
    readonly unit: string | null;
    readonly arrivedUnit: string | null;
    readonly cost: string;
    readonly costCurrency: string;
    /** Null where the lines of this type of bill hold no price of their own. */
    readonly price: string | null;
    readonly currency: string;
    /** What the line comes to on the bill. */
    readonly amount: string;
  },
  scale: number,
): string | null {
  const alike =
    line.unit === null ||
    line.arrivedUnit === null ||
    line.unit.trim().toLowerCase() === line.arrivedUnit.trim().toLowerCase();
  const comparable = alike && line.costCurrency === line.currency;
  const step = 10n ** BigInt(36 - scale);
  const minorOf = (value: bigint) => (value + step / 2n) / step;
  const cost = minorOf(exact(line.quantity) * exact(line.cost));
  const billed = minorOf(exact(line.amount) * 10n ** 18n);
  if (
    comparable &&
    (line.price === null || exact(line.cost) === exact(line.price)) &&
    cost === billed
  )
    return null;
  const each = (unit: string | null) =>
    alike || !unit ? ' each' : ` for one ${unit}`;
  const both =
    `${line.item}: ${priceText(line.quantity, 0)}${line.unit ? ` ${line.unit}` : ''}, received at ${line.costCurrency} ${priceText(line.cost, scale)}${each(line.arrivedUnit)}, ` +
    `billed at ${line.price === null ? '' : `${line.currency} ${priceText(line.price, scale)}${alike ? '' : each(line.unit)}, `}` +
    `${line.currency} ${bankDecimal(String(billed), scale)} for the line.`;
  if (!comparable) return both;
  const difference = billed - cost;
  const minor = difference < 0n ? -difference : difference;
  if (!minor) return both;
  return `${both} The difference is ${line.currency} ${bankDecimal(String(minor), scale)} ${difference < 0n ? 'less' : 'more'}.`;
}

/** The lines of a bill as they are stored: which arrival line each one bills. */
export async function pricedLines(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  item: OpenItemTypeBinding,
  company: string,
  recordId: string,
): Promise<readonly { readonly line: string; readonly arrival: string }[]> {
  const stock = item.posting?.counterRole.stockLines;
  if (!stock || !item.lines || item.direction !== 'payable') return [];
  if (!arrivalOf(target, stock.receiptLink)) return [];
  const s = new LineStockStorage(target);
  const lines = s.entity(item.lines.entityId);
  const link = s.relation(lines, stock.receiptLink);
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{ line: string; arrival: string }>(
      `SELECT l.${s.id(lines)}::text AS line, l.${link}::text AS arrival FROM ${s.table(lines)} l
        WHERE ${ofTenant('l')} AND l.${s.relation(lines, item.lines!.relationId)} = $1::uuid AND l.${s.company(lines)} = $2::uuid
          AND l.${s.archived(lines)} IS NULL AND l.${link} IS NOT NULL ORDER BY 1`,
      [recordId, company],
    ),
  );
  return rows;
}

/** At most this many lines are compared by name; the rest is counted. */
const TOLD = 20;

export async function otherPrices(
  gateway: SemanticQueryGateway,
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  item: OpenItemTypeBinding,
  company: string,
  bill: { readonly currency: string; readonly scale: number },
  lines: Awaited<ReturnType<typeof pricedLines>>,
): Promise<string> {
  const stock = item.posting?.counterRole.stockLines;
  const arrival = stock && arrivalOf(target, stock.receiptLink);
  if (!arrival || !stock || !item.lines || !lines.length) return '';
  const { roles, header } = arrival.block as {
    readonly roles: Readonly<Record<string, string | undefined>>;
    readonly header: { readonly entity: string };
  };
  if (!roles.unitCost || !roles.currency) return '';
  const billField = (name: string) =>
    `${item.lines!.entityId.replace(':entity.', ':field.')}_${name}`;
  // Lines without a price of their own are told from what they come to.
  const unpriced = !target.entities
    .find(({ entityId }) => entityId === item.lines!.entityId)
    ?.columns.some((one) => one.canonicalFieldId === billField('price'));
  const seen = new Map<string, SemanticRecordDto | undefined>();
  const read = async (
    entityId: string,
    recordId: string,
    relationTargets?: readonly string[],
  ) => {
    if (!seen.has(recordId))
      seen.set(
        recordId,
        await readOne(
          gateway,
          view,
          entityId,
          recordId,
          company,
          relationTargets,
        ),
      );
    return seen.get(recordId);
  };
  const told = (row: SemanticRecordDto | undefined, fieldId: string) => {
    const value = row?.values[fieldId];
    return typeof value === 'string' &&
      !row?.withheldFieldIds?.includes(fieldId)
      ? value
      : null;
  };
  const parent = target.relations.find(
    (one) => one.relationId === arrival.block.lines.relation,
  )!.relationId;
  const said: string[] = [];
  let unseen = 0;
  for (const one of lines.slice(0, TOLD)) {
    const line = await read(item.lines.entityId, one.line, [stock.itemFieldId]);
    const came = await read(arrival.lineEntityId, one.arrival, [parent]);
    const on = came?.relationLabels?.[parent]?.recordId;
    const head = on ? await read(header.entity, on) : undefined;
    const price = told(line, billField('price'));
    const quantity = told(line, stock.quantityFieldId);
    const cost = told(came, roles.unitCost);
    const amount = told(line, item.lines.amountFieldId);
    const costCurrency = told(head, roles.currency);
    if (
      (!price && !unpriced) ||
      !quantity ||
      !cost ||
      !amount ||
      !costCurrency ||
      ![price ?? '0', quantity, cost, amount].every((value) =>
        PLAIN.test(value),
      )
    ) {
      unseen += 1;
      continue;
    }
    const itemId = line?.relationLabels?.[stock.itemFieldId]?.recordId;
    const product = target.relations.find(
      (relation) => relation.relationId === stock.itemFieldId,
    )?.targetEntityId;
    const name =
      itemId && product
        ? (
            await readRecordLabels(gateway, view, product, [itemId], company)
          ).get(itemId)
        : undefined;
    const sentence = otherPriceSentence(
      {
        item: name ?? 'A line',
        quantity,
        unit: told(line, billField('unit')),
        arrivedUnit: roles.unit ? told(came, roles.unit) : null,
        cost,
        costCurrency,
        price,
        amount,
        currency: bill.currency,
      },
      bill.scale,
    );
    if (sentence) said.push(sentence);
  }
  if (unseen)
    said.push(
      `${unseen === 1 ? 'The price of one line' : `The prices of ${String(unseen)} lines`} could not be compared with what the goods came in at, because you may not see both or one is missing.`,
    );
  if (lines.length > TOLD)
    said.push(
      `The prices of ${String(lines.length - TOLD)} more lines were not compared here.`,
    );
  return said.join(' ');
}
