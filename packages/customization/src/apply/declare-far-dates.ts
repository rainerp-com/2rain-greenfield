import {
  bringsGoodsIn,
  farDatesIn,
  isCompanyRecord,
  MOST_FAR_DATE_DAYS,
  MOST_STOCK_BACK_DAYS,
  STOCK_BACK_DAYS,
  stockBackIn,
} from '../../../canonical-model/src/far-dates.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, list, refusal } from './shared.js';

/** GOING-OUT-1: one distance in `farDates`, named, changed or taken off. No
 * permission, action, field or stored value is written. */
export function applyFarDates(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareFarDates' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_FAR_DATES_INVALID', sentence);
  const entity = list(authored, 'entities').find(
    (row) => row.entityId === patch.entity,
  );
  if (!entity || entity.lifecycle === 'retired')
    return refuse(`Choose a record type that is in use (${patch.entity}).`);
  const type = String(entity.label);
  if (patch.of === 'stockBack') return applyStockBack(authored, patch, refuse);
  if (patch.days === '0') return refuse(`Name at least 1 day for “${type}”.`);
  const all = farDatesIn(authored);
  const now = all.find((one) => one.entityId === patch.entity)?.days;
  const days = patch.days === undefined ? undefined : Number(patch.days);
  if (days !== undefined && days > MOST_FAR_DATE_DAYS)
    return refuse(
      `Name at most ${String(MOST_FAR_DATE_DAYS)} days for “${type}”.`,
    );
  if (days === now)
    return refuse(
      now === undefined
        ? `“${type}” has no distance of its own; a date is far away after a year.`
        : `“${type}” already says so after ${String(now)} days.`,
    );
  const next = [
    ...all.filter((one) => one.entityId !== patch.entity),
    ...(days === undefined ? [] : [{ entityId: patch.entity, days }]),
  ];
  if (next.length) authored.farDates = next as never;
  else delete authored.farDates;
  return null;
}

/** Every record type whose own button brings goods in, or sends them back. */
export function stockDocuments(definition: Readonly<Json>): readonly string[] {
  return [
    ...new Set(
      list(definition, 'operations').flatMap((operation) => {
        const posting = operation.documentPosting as Json | undefined;
        return operation.lifecycle !== 'retired' && bringsGoodsIn(posting)
          ? [String((posting!.header as Json).entity)]
          : [];
      }),
    ),
  ];
}

/** BILL-FIRST-1: how many days back goods may be dated, of one record type or
 * of all that bring them in or send them back. The closed month and who may press are not touched. */
function applyStockBack(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareFarDates' }>,
  refuse: (sentence: string) => Outcome,
): Outcome | null {
  const every = isCompanyRecord(patch.entity);
  const type = String(
    list(authored, 'entities').find((row) => row.entityId === patch.entity)!
      .label,
  );
  const goods = every ? 'Goods in and back' : `“${type}”`;
  if (!every && !stockDocuments(authored).includes(patch.entity))
    return refuse(
      `“${type}” brings no goods in and sends none back with a button of its own, so it has no such limit.`,
    );
  const all = stockBackIn(authored);
  const now = all.find((one) => one.entityId === patch.entity)?.days;
  const days = patch.days === undefined ? undefined : Number(patch.days);
  if (days !== undefined && days > MOST_STOCK_BACK_DAYS)
    return refuse(`Name at most ${String(MOST_STOCK_BACK_DAYS)} days back.`);
  if (days === now)
    return refuse(
      now === undefined
        ? `${goods} has no limit of its own; ${every ? `it may be dated ${String(STOCK_BACK_DAYS)} days back` : 'the limit of the company counts'}.`
        : `${goods} may be dated ${String(now)} days back already.`,
    );
  const next = [
    ...all.filter((one) => one.entityId !== patch.entity),
    ...(days === undefined ? [] : [{ entityId: patch.entity, days }]),
  ];
  if (next.length) authored.stockBack = next as never;
  else delete authored.stockBack;
  return null;
}
