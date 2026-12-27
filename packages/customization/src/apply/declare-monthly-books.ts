import {
  hasMonthlyBook,
  monthlyBookHosts,
  type MonthlyBookEntry,
} from '../../../canonical-model/src/monthly-books.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, refusal } from './shared.js';

/** BOOKS-MONTH-1: one entry in `monthlyBooks`, added or taken off. No
 * permission, action, field or stored value is written. */
export function applyMonthlyBooks(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareMonthlyBooks' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_MONTHLY_BOOKS_INVALID', sentence);
  const host = monthlyBookHosts(authored).find(
    (h) => h.part === patch.part && h.entityId === patch.entity,
  );
  if (!host)
    return refuse(
      `This part cannot stand beside that record type (${patch.entity}). Choose one of the listed ones.`,
    );
  const has = hasMonthlyBook(authored, patch.part, patch.entity);
  if (patch.show === has)
    return refuse(
      has
        ? `“${host.label}” has this part already.`
        : `“${host.label}” does not have this part, so there is nothing to take off.`,
    );
  const all = (authored.monthlyBooks ?? []) as MonthlyBookEntry[];
  const next = patch.show
    ? [...all, { part: patch.part, entityId: patch.entity }]
    : all.filter(
        (one) => one.part !== patch.part || one.entityId !== patch.entity,
      );
  if (next.length) authored.monthlyBooks = next;
  else delete authored.monthlyBooks;
  return null;
}
