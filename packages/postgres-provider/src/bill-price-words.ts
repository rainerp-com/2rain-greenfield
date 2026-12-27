import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { readRecordLabels } from './record-labels.js';
import { bankDecimal } from './bank-completion-review.js';
import { resultMarkNames, type ResultMark } from './result-marks.js';

/**
 * BILL-PRICE-1: the difference of a bill's prices as the ledger planned it
 * (0348, `bill_price_plan`). Only a person who may read what these goods cost
 * ever gets one; the digest of the confirmation covers every figure in it.
 */
export interface PriceDifference {
  readonly lines: readonly {
    readonly item: string;
    readonly quantity: string;
    readonly unit: string;
    readonly receivedPrice: string;
    readonly billPrice: string;
    readonly amount: string;
    readonly stocked: string;
    readonly gone: readonly {
      readonly entity: string | null;
      readonly record: string | null;
      readonly amount: string;
      /** SHOP-RESULT-2: the shop, department or place that take was booked for. */
      readonly dimensions?: readonly ResultMark[];
    }[];
  }[];
}

/** A stored price without closing zeros, with the currency's own decimals. */
export function priceText(value: string, scale: number): string {
  const [whole = '0', part = ''] = value.split('.');
  const kept = part.replace(/0+$/u, '').padEnd(scale, '0');
  return kept ? `${whole}.${kept}` : whole;
}

/** One line: both prices, the difference, and where it goes to the cent. */
export function priceDifferenceSentence(
  line: PriceDifference['lines'][number],
  item: string,
  currency: string,
  scale: number,
  recordName: (record: string) => string,
  markName: (mark: ResultMark) => string = () => '',
): string {
  const money = (minor: bigint) =>
    `${currency} ${bankDecimal(String(minor < 0n ? -minor : minor), scale)}`;
  const amount = BigInt(line.amount);
  const stocked = BigInt(line.stocked);
  const gone = amount - stocked;
  const less = amount < 0n;
  const on = line.gone
    .filter((g) => (g.record !== null || g.dimensions) && g.amount !== '0')
    .map(
      (g) =>
        `${money(BigInt(g.amount))}${g.record === null ? '' : ` on ${recordName(g.record)}`}` +
        (g.dimensions ? ` for ${g.dimensions.map(markName).join(', ')}` : ''),
    );
  const parts = [
    ...(stocked !== 0n || gone === 0n
      ? [
          `${money(stocked)} ${less ? 'comes off' : 'goes to'} the goods still in stock`,
        ]
      : []),
    ...(gone !== 0n
      ? [
          `${money(gone)} ${less ? 'comes off' : 'goes to'} cost of sales, for goods already gone${on.length ? ` (${on.join(', ')})` : ''}`,
        ]
      : []),
  ];
  return (
    `${item}: ${priceText(line.quantity, 0)} ${line.unit}, received at ${currency} ${priceText(line.receivedPrice, scale)} each, ` +
    `billed at ${currency} ${priceText(line.billPrice, scale)}. The difference is ${money(amount)} ${less ? 'less' : 'more'}: ${parts.join(', ')}.`
  );
}

/** Every line with a difference, in the names this person may read. */
export async function priceDifferenceSummary(
  gateway: SemanticQueryGateway,
  view: Parameters<typeof readRecordLabels>[1],
  company: string,
  billEntityId: string,
  { lines }: PriceDifference,
  currency: string,
  scale: number,
): Promise<string> {
  const items = await readRecordLabels(
    gateway,
    view,
    `${billEntityId.split(':')[0]!}:entity.item`,
    lines.map((line) => line.item),
    company,
  );
  const records = new Map<string, string>();
  const wanted = new Map<string, Set<string>>();
  for (const { entity, record } of lines.flatMap((line) => line.gone))
    if (entity !== null && record !== null)
      wanted.set(entity, (wanted.get(entity) ?? new Set()).add(record));
  for (const [entity, ids] of wanted)
    for (const [id, label] of await readRecordLabels(
      gateway,
      view,
      entity,
      [...ids],
      company,
      true,
    ))
      records.set(id, label);
  const markName = await resultMarkNames(
    gateway,
    view,
    company,
    lines.flatMap((line) => line.gone),
  );
  return lines
    .map((line) =>
      priceDifferenceSentence(
        line,
        items.get(line.item)!,
        currency,
        scale,
        (record) => records.get(record)!,
        markName,
      ),
    )
    .join(' ');
}
