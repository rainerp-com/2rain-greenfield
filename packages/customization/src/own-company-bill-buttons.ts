import type { PopupRevision } from '../../canonical-model/src/popup-actions.js';
import { buttonOffers } from '../../canonical-model/src/step-catalog.js';
import { ownCompanyBillsOf } from '../../canonical-model/src/own-company-bills.js';
import { placeEngineButtons } from './apply/engine-buttons.js';
import { type Json, list } from './apply/shared.js';

interface Turned {
  readonly invoice: string;
  readonly bill: string;
  readonly show: boolean;
  readonly buttons?: readonly PopupRevision[] | undefined;
}
const buttonsIn = (surface: Json) =>
  (surface.popupActions ?? []) as readonly PopupRevision[];

/**
 * INTERCO-BILL-1: the buttons of its two acts, as today's catalogue words them,
 * written ONCE into the change, when it is drafted. Whatever the catalogue says
 * later, the change keeps these bytes; the company changes them like any button
 * of its own. A page that has the button gets no second one, and a type that is
 * made in the same change has no page here yet: Customize offers it afterwards.
 */
export function recordOwnBillButtons<T extends Turned>(
  member: T,
  definition: unknown,
): T {
  if (!member.show || member.buttons) return member;
  const before = structuredClone(definition) as Json;
  before.ownCompanyBills = [
    ...ownCompanyBillsOf(before).filter(
      (one) => one.invoiceEntityId !== member.invoice,
    ),
    { invoiceEntityId: member.invoice, billEntityId: member.bill, copies: [] },
  ];
  const had = new Set(
    list(before, 'surfaces').flatMap((s) =>
      buttonsIn(s).map(({ revisionId }) => revisionId),
    ),
  );
  placeEngineButtons(before, member.invoice, [{ action: 'makeBillThere' }]);
  for (const [entityId, offers] of buttonOffers(before))
    if (offers.some(({ entry }) => entry.kind === 'nameOwnCompany'))
      placeEngineButtons(before, entityId, [{ action: 'nameOwnCompany' }]);
  return {
    ...member,
    buttons: list(before, 'surfaces')
      .flatMap(buttonsIn)
      .filter(({ revisionId }) => !had.has(revisionId)),
  };
}

/** Puts the stored buttons on their pages, as they are: nothing is asked of the
 * catalogue. One whose page went, or that is there already, is left out. */
export function placeStoredButtons(
  authored: Json,
  buttons: readonly PopupRevision[] = [],
): void {
  for (const button of buttons) {
    const surface = list(authored, 'surfaces').find(
      (one) => one.surfaceId === button.surface && one.lifecycle !== 'retired',
    );
    if (
      !surface ||
      buttonsIn(surface).some(({ actionId }) => actionId === button.actionId)
    )
      continue;
    surface.popupActions = [...buttonsIn(surface), button];
  }
}
