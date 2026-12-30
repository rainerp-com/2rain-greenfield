"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-363 (estimate 150 s)
/**
 * CUSTOMER-TERMS-1 on PostgreSQL: a job in sections. The days agreed on the
 * job reach the bill that stands for its sections, and a section with days of
 * its own is billed on a draft of its own.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const proof2_make_contract_js_1 = require("../helpers/proof2-make-contract.js");
const proof2_make_deal_js_1 = require("../helpers/proof2-make-deal.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const terms = (orders) => ({
    name: 'When a bill is due',
    draft: () => ({
        kind: 'declareDueTerms',
        entity: (0, proof_names_js_1.entity)(proof2_make_contract_js_1.BILL),
        companyDays: '30',
        ...(orders && { orders }),
    }),
});
const TERMS = terms([
    `${(0, proof_names_js_1.entity)(proof2_make_contract_js_1.SECTION)} new`,
    `${(0, proof_names_js_1.relation)(`${proof2_make_contract_js_1.SECTION}_project`)} new`,
]);
(0, node_test_1.default)('with nothing ticked, three sections stay one draft', { timeout: 1_200_000 }, () => (0, proof2_make_open_js_1.withMakeWorld)('customer-terms-plain', [...proof2_make_contract_js_1.CONTRACT_STEPS, terms()], async (w) => {
    await w.books();
    const customer = await w.party('Mills');
    const days = await w.world.invoke('party_update', {
        recordId: customer,
        expectedRevision: await w.revision('party', customer),
        patch: { [`${proof_names_js_1.N}field.custom_party_days_to_pay`]: '14' },
    });
    strict_1.default.equal(days.outcome, 'succeeded');
    const o = (0, proof2_make_deal_js_1.office)(w, customer);
    const deal = await o.deal('Plain', [
        { name: 'A', agreed: '2400' },
        { name: 'B', agreed: '1500' },
        { name: 'C', agreed: '700' },
    ]);
    await w.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
    for (const { id } of deal.sections)
        await o.startByHand(deal.id, id);
    const [one, two, three] = deal.sections;
    const first = await o.billUpTo(one, '100');
    const second = await o.billUpTo(two, '100');
    strict_1.default.equal(second.documentId, first.documentId);
    strict_1.default.doesNotMatch(String(second.notes), /draft of its own/u);
    // A date typed on it holds for what joins it too.
    await w.edit(proof2_make_contract_js_1.BILL, first.documentId, { due_date: '2030-01-31' });
    const third = await o.billUpTo(three, '100');
    strict_1.default.equal(third.documentId, first.documentId);
    strict_1.default.equal(await o.drafted(first.documentId), '4600.00');
    await w.edit(proof2_make_contract_js_1.BILL, first.documentId, { due_date: null });
    await o.issue(first.documentId);
    const [from, to] = [
        await o.shown(proof2_make_contract_js_1.BILL, first.documentId, 'document_date'),
        await o.shown(proof2_make_contract_js_1.BILL, first.documentId, 'due_date'),
    ];
    strict_1.default.equal((Date.parse(to) - Date.parse(from)) / 86_400_000, 14);
}));
(0, node_test_1.default)('the days of a job reach its sections', { timeout: 1_200_000 }, () => (0, proof2_make_open_js_1.withMakeWorld)('customer-terms-sections', [...proof2_make_contract_js_1.CONTRACT_STEPS, TERMS], async (w) => {
    await w.books();
    const o = (0, proof2_make_deal_js_1.office)(w, await w.party('Customer A'));
    const due = async (bill) => {
        // What is billed up to a percent is earned the day it is pressed.
        await o.issue(bill);
        const [from, to] = [
            await o.shown(proof2_make_contract_js_1.BILL, bill, 'document_date'),
            await o.shown(proof2_make_contract_js_1.BILL, bill, 'due_date'),
        ];
        return (Date.parse(to) - Date.parse(from)) / 86_400_000;
    };
    const working = async (name, own) => {
        const deal = await o.deal(name, [
            { name: 'A', agreed: '2400' },
            { name: 'B', agreed: '1500' },
            { name: 'C', agreed: '700' },
        ]);
        await w.edit(proof2_make_contract_js_1.DEAL, deal.id, { days_to_pay: '45' });
        if (own)
            await w.edit(proof2_make_contract_js_1.SECTION, deal.sections[1].id, { days_to_pay: own });
        await w.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
        for (const { id } of deal.sections)
            await o.startByHand(deal.id, id);
        const bills = [];
        for (const section of deal.sections)
            bills.push(await o.billUpTo(section, '100'));
        return bills;
    };
    const one = await working('One');
    strict_1.default.equal(new Set(one.map(({ documentId }) => documentId)).size, 1);
    strict_1.default.equal(await due(one[0].documentId), 45);
    const [a, b, c] = await working('Two', '14');
    strict_1.default.equal(c.documentId, a.documentId);
    strict_1.default.notEqual(b.documentId, a.documentId);
    strict_1.default.match(String(b.notes), /has a draft of its own: what belongs together with it has other days to pay/u);
    strict_1.default.equal(await due(a.documentId), 45);
    strict_1.default.equal(await due(b.documentId), 14);
}));
