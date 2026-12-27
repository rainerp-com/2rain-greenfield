import { createHash } from 'node:crypto';
import {
  hasMonthlyBook,
  monthlyBookHosts,
  type MonthlyBookEntry,
} from '../../../canonical-model/src/monthly-books.js';
import { rows, target } from '../../../canonical-model/src/record-fact.js';
import { PopupRevisionSchema } from '../../../canonical-model/src/popup-actions.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { tickedButtonOffers } from '../ticked-button.js';
import { type Json, type Outcome, refusal } from './shared.js';

/** BOOKS-MONTH-1: one entry in `monthlyBooks`, added or taken off. No
 * permission, action, field or stored value is written. */
export function applyMonthlyBooks(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareMonthlyBooks' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_MONTHLY_BOOKS_INVALID', sentence);
  if (patch.part === 'paymentRun')
    return paidFromTheList(authored, patch.entity, patch.show, refuse);
  const { part } = patch;
  const host = monthlyBookHosts(authored).find(
    (h) => h.part === part && h.entityId === patch.entity,
  );
  if (!host)
    return refuse(
      `This part cannot stand beside that record type (${patch.entity}). Choose one of the listed ones.`,
    );
  const has = hasMonthlyBook(authored, part, patch.entity);
  if (patch.show === has)
    return refuse(
      has
        ? `“${host.label}” has this part already.`
        : `“${host.label}” does not have this part, so there is nothing to take off.`,
    );
  const all = (authored.monthlyBooks ?? []) as MonthlyBookEntry[];
  const next = patch.show
    ? [...all, { part, entityId: patch.entity }]
    : all.filter((one) => one.part !== part || one.entityId !== patch.entity);
  if (next.length) authored.monthlyBooks = next;
  else delete authored.monthlyBooks;
  return null;
}

/** TICK-ACT-1: "Pay several bills" was a page of its own; now it is a button over
 * the ticked rows of the list of each type of bill the payment is used on. Its
 * IDs come from the list, so that applying the change again gives the same. */
function paidFromTheList(
  authored: Json,
  paymentEntityId: string,
  show: boolean,
  refuse: (sentence: string) => Outcome,
): Outcome | null {
  const end = (relationId: unknown) =>
    target(
      rows(authored, 'relations').find((r) => r.relationId === relationId)
        ?.targetEntity,
    );
  const used = new Set(
    rows(authored, 'openItemApplications')
      .filter((one) => end(one.sourceRelationId) === paymentEntityId)
      .map((one) => String(one.applyOperationId)),
  );
  let found = 0;
  for (const offer of tickedButtonOffers(authored))
    for (const entry of offer.type.entries) {
      if (entry.kind !== 'settle' || !used.has(entry.operationId)) continue;
      found += 1;
      const hex = createHash('sha256')
        .update(
          `northstar.ticked-button/v1:${offer.surface}:${entry.operationId}`,
        )
        .digest('hex');
      const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
      const actionId = `${offer.surface.split(':')[0]!}:action.custom_${id}`;
      const surface = rows(authored, 'surfaces').find(
        (one) => one.surfaceId === offer.surface,
      )!;
      const rest = rows(surface, 'popupActions').filter(
        (one) => one.actionId !== actionId,
      );
      const next = show
        ? [
            ...rest,
            PopupRevisionSchema.parse({
              schemaVersion: 'v6',
              surface: offer.surface,
              slot: offer.slot,
              actionId,
              revisionId: id,
              predecessor: null,
              status: 'active',
              label: { schemaVersion: 'v6', text: 'Pay' },
              place: 'tickedRows',
              target: {
                schemaVersion: 'v6',
                kind: 'tickedRows',
                operationId: entry.operationId,
                contractVersion: entry.contractVersion,
                together: 'all',
                asks: [],
              },
              inputs: [],
            }),
          ]
        : rest;
      if (next.length) surface.popupActions = next;
      else delete surface.popupActions;
    }
  return found
    ? null
    : refuse(
        `This part cannot stand beside that record type (${paymentEntityId}). Choose one of the listed ones.`,
      );
}
