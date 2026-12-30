import { ownCompanyBillHosts, ownCompanyBillProblem, ownCompanyBillsOf, } from '../../../canonical-model/src/own-company-bills.js';
import { relationLabels } from '../relation-labels.js';
import { copyEngineButtons } from './engine-buttons.js';
import { refusal } from './shared.js';
const cellOf = (text) => {
    const [from = '', to = ''] = text.split(' ');
    return { from, to };
};
export const ownBillHosts = (def) => ownCompanyBillHosts(def, relationLabels(def));
/** INTERCO-BILL-1: one entry in `ownCompanyBills`, added or taken off, and with
 * it the buttons that were written into the change when it was drafted. No
 * permission, action, field or stored value is written. */
export function applyOwnCompanyBills(authored, patch) {
    const refuse = (sentence) => refusal('CUSTOMIZE_OWN_COMPANY_BILLS_INVALID', sentence);
    const hosts = ownBillHosts(authored);
    const host = hosts.find((h) => h.invoiceEntityId === patch.invoice && h.billEntityId === patch.bill);
    if (!host)
        return refuse(`These two cannot be used together (${patch.invoice}, ${patch.bill}). Choose an invoice type and a bill type you built, both with lines.`);
    const all = ownCompanyBillsOf(authored);
    const has = all.find((one) => one.invoiceEntityId === patch.invoice);
    if (!patch.show) {
        if (has?.billEntityId !== patch.bill)
            return refuse(`“${host.invoiceLabel}” does not become “${host.billLabel}” now, so there is nothing to take off.`);
    }
    else if (has)
        return refuse(`“${host.invoiceLabel}” becomes a bill in your other companies already. Take that off first.`);
    const next = {
        invoiceEntityId: patch.invoice,
        billEntityId: patch.bill,
        copies: patch.cells.map(cellOf),
    };
    const problem = patch.show ? ownCompanyBillProblem(hosts, next) : null;
    if (problem)
        return refuse(problem);
    const left = patch.show
        ? [...all, next]
        : all.filter((one) => one.invoiceEntityId !== patch.invoice);
    if (left.length)
        authored.ownCompanyBills = left;
    else
        delete authored.ownCompanyBills;
    if (patch.show)
        copyEngineButtons(authored, patch.buttons);
    return null;
}
