import {
  ownCompanyBillHosts,
  ownCompanyBillProblem,
  ownCompanyBillsOf,
  type OwnCompanyBill,
  type OwnCompanyBillHost,
} from '../../../canonical-model/src/own-company-bills.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { relationLabels } from '../relation-labels.js';
import { buttonOffers } from '../../../canonical-model/src/step-catalog.js';
import { placeEngineButtons } from './engine-buttons.js';
import { type Json, type Outcome, refusal } from './shared.js';

type Patch = Extract<
  SingleCustomizationPatch,
  { kind: 'declareOwnCompanyBills' }
>;
const cellOf = (text: string) => {
  const [from = '', to = ''] = text.split(' ');
  return { from, to };
};
export const ownBillHosts = (def: Readonly<Json>): OwnCompanyBillHost[] =>
  ownCompanyBillHosts(def, relationLabels(def));

/** INTERCO-BILL-1: one entry in `ownCompanyBills`, added or taken off, and with
 * it the buttons of its two acts, as Customize writes a company's own. No
 * permission, action, field or stored value is written. */
export function applyOwnCompanyBills(
  authored: Json,
  patch: Patch,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_OWN_COMPANY_BILLS_INVALID', sentence);
  const hosts = ownBillHosts(authored);
  const host = hosts.find(
    (h) => h.invoiceEntityId === patch.invoice && h.billEntityId === patch.bill,
  );
  if (!host)
    return refuse(
      `These two cannot be used together (${patch.invoice}, ${patch.bill}). Choose an invoice type and a bill type you built, both with lines.`,
    );
  const all = ownCompanyBillsOf(authored);
  const has = all.find((one) => one.invoiceEntityId === patch.invoice);
  if (!patch.show) {
    if (has?.billEntityId !== patch.bill)
      return refuse(
        `“${host.invoiceLabel}” does not become “${host.billLabel}” now, so there is nothing to take off.`,
      );
  } else if (has)
    return refuse(
      `“${host.invoiceLabel}” becomes a bill in your other companies already. Take that off first.`,
    );
  const next: OwnCompanyBill = {
    invoiceEntityId: patch.invoice,
    billEntityId: patch.bill,
    copies: patch.cells.map(cellOf),
  };
  const problem = patch.show ? ownCompanyBillProblem(hosts, next) : null;
  if (problem) return refuse(problem);
  const left = patch.show
    ? [...all, next]
    : all.filter((one) => one.invoiceEntityId !== patch.invoice);
  if (left.length) authored.ownCompanyBills = left;
  else delete authored.ownCompanyBills;
  if (patch.show) {
    placeEngineButtons(authored, patch.invoice, [{ action: 'makeBillThere' }]);
    for (const [entityId, offers] of buttonOffers(authored))
      if (offers.some(({ entry }) => entry.kind === 'nameOwnCompany'))
        placeEngineButtons(authored, entityId, [{ action: 'nameOwnCompany' }]);
  }
  return null;
}
