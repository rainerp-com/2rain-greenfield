"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-325 (estimate 350 s)
/**
 * BATCH-273, joined tests on PostgreSQL: "Do not bill it again" (MONEY-ASKS-1)
 * on a bill with sales tax (BATCH-272). Invented: tax A 10 %, tax B 4 %. The
 * work is 1,000.00, so A is 100.00, B is 40.00 and the bill 1,140.00. A void
 * takes the tax back once, whichever answer is given, and what waits for the
 * tax on it is never compared with a deposit. Income over months stops with a
 * void that gives its reason, as with one that gives none.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const batch_273_steps_js_1 = require("../helpers/batch-273-steps.js");
const billed_stands_fixture_js_1 = require("../helpers/billed-stands-fixture.js");
const billed_stands_world_js_1 = require("../helpers/billed-stands-world.js");
const let_go_js_1 = require("../helpers/let-go.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const job_months_world_js_1 = require("../helpers/job-months-world.js");
const proof2_make_contract_js_1 = require("../helpers/proof2-make-contract.js");
const proof2_make_deal_js_1 = require("../helpers/proof2-make-deal.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
const sales_tax_world_js_1 = require("../helpers/sales-tax-world.js");
const supplier_tax_world_js_1 = require("../helpers/supplier-tax-world.js");
const tax_rules_world_js_1 = require("../helpers/tax-rules-world.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const TAXED_STEPS = [
    ...billed_stands_fixture_js_1.STANDS_STEPS,
    ...batch_273_steps_js_1.HELD_STEPS,
    {
        name: 'A section says where it is made',
        draft: () => ({
            kind: 'addField',
            entity: (0, proof_names_js_1.entity)(proof2_make_contract_js_1.SECTION),
            field: { label: 'Made at', type: 'text' },
        }),
    },
    {
        name: 'Tax on bills and their credits',
        draft: () => (0, three_in_one_setup_js_1.set)([proof2_make_contract_js_1.BILL, billed_stands_fixture_js_1.CREDIT].map((type) => ({
            kind: 'declareDocumentTax',
            schemaVersion: 'v6',
            entity: (0, proof_names_js_1.entity)(type),
        }))),
    },
    {
        name: 'The rules name the code of a section',
        draft: () => ({
            kind: 'declareDocumentTax',
            schemaVersion: 'v6',
            entity: (0, proof_names_js_1.entity)(proof2_make_contract_js_1.BILL),
            rules: {
                places: [
                    { entity: (0, proof_names_js_1.entity)(proof2_make_contract_js_1.SECTION), field: (0, proof_names_js_1.field)(`${proof2_make_contract_js_1.SECTION}_made_at`) },
                ],
            },
            lineCodes: [
                {
                    maker: JSON.stringify([`${proof_names_js_1.N}operation.${proof2_make_contract_js_1.SECTION}_bill_generate`]),
                    kind: 'Work',
                },
            ],
        }),
    },
];
(0, node_test_1.default)('BATCH-273: a bill with tax whose work is not billed again', { timeout: 1_200_000 }, (t) => (0, proof2_make_open_js_1.withMakeWorld)('batch-273-taxed', TAXED_STEPS, async (w) => {
    const o = await (0, billed_stands_world_js_1.standsWorld)(w);
    const { tenantId, environmentId } = w.app.runtime.identity;
    await (0, sales_tax_world_js_1.taxCatalog)(w.pool, [tenantId, environmentId, agent_world_js_1.COMPANY], ['2190', '2191']);
    await (0, tax_rules_world_js_1.taxRules)(w).enter('Work', 'BOTH');
    const collected = () => w.app.runtime.entry.run(MANAGER, async (view) => {
        const answer = await w.app.runtime.taxReport.read(view, {
            company: agent_world_js_1.COMPANY,
            from: '2025-01-01',
            through: '2099-12-31',
        });
        strict_1.default.ok(answer.kind === 'report', JSON.stringify(answer));
        strict_1.default.equal(answer.ties, true, JSON.stringify(answer.broken));
        return answer.taxes.map((r) => [
            Number(r.taxed).toFixed(2),
            Number(r.collected).toFixed(2),
        ]);
    });
    const ONCE = [
        ['1000.00', '100.00'],
        ['1000.00', '40.00'],
    ];
    const deal = await o.deal('Taxed', [{ name: 'All', agreed: '1000' }]);
    const [one] = deal.sections;
    await o.edit(proof2_make_contract_js_1.SECTION, one.id, { made_at: 'Place 1' });
    await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
    await o.startByHand(deal.id, one.id);
    await t.test('the void takes 140.00 of tax back once, and billed again it is charged once', async () => {
        const books = await o.since();
        const bill = await o.issue((await o.billUpTo(one, '100')).documentId);
        strict_1.default.equal(await o.total(bill), '1140.00');
        strict_1.default.deepEqual(await collected(), ONCE);
        await (0, let_go_js_1.letGo)(w.world, proof2_make_contract_js_1.BILL, bill);
        strict_1.default.deepEqual((await collected()).map(([, tax]) => tax), ['0.00', '0.00'], 'the tax of a voided bill stands, or was taken back twice');
        strict_1.default.deepEqual(await books(), {}, 'the void left something posted');
        strict_1.default.notEqual(await (0, proof2_make_deal_js_1.refused)(o.billUpTo(one, '100')), 'done');
        await (0, let_go_js_1.billAgain)(w.world, proof2_make_contract_js_1.BILL, bill);
        strict_1.default.deepEqual((await collected()).map(([, tax]) => tax), ['0.00', '0.00'], '“Bill it again” posted tax');
        const again = await o.issue((await o.billUpTo(one, '100')).documentId);
        strict_1.default.equal(await o.total(again), '1140.00');
        strict_1.default.deepEqual((await collected()).map(([, tax]) => tax), ONCE.map(([, tax]) => tax));
    });
    await t.test('a deposit is not compared where tax comes on top, and the review says why', async () => {
        const payment = await o.receive('5000');
        const hold = await w.create(proof2_make_contract_js_1.HELD, {
            name: 'Held',
            currency: 'CAD',
            document_date: (0, proof2_make_deal_js_1.day)(),
            amount: '5000',
        }, { customer: o.customer, held_for: deal.id });
        const { review } = await w.app.runtime.entry.run(MANAGER, (view) => w.app.runtime.operationGateway.prepareIssueConfirmation(view, `${proof_names_js_1.N}operation.${proof2_make_contract_js_1.HELD}_action_issue`, hold, agent_world_js_1.COMPANY, { source: payment, applicationId: (0, node_crypto_1.randomUUID)() }));
        const words = JSON.stringify(review);
        strict_1.default.match(words, /its invoices add sales tax/u);
        strict_1.default.doesNotMatch(words, /more than it bills/u);
    });
}));
(0, node_test_1.default)('BATCH-273: income over months ends with a void that says why', { timeout: 1_200_000 }, () => (0, job_months_world_js_1.withJobMonths)('batch-273-months', 'invoice', async (w) => {
    const owner = await w.company();
    const [tenant, environment] = w.scope;
    const taxes = await (0, supplier_tax_world_js_1.supplierTaxes)(w.pool, [tenant, environment, owner]);
    await taxes.account('2100', [supplier_tax_world_js_1.TAX_A], 'tax_payable');
    await taxes.account('2110', [supplier_tax_world_js_1.TAX_B], 'tax_payable');
    const J = await w.job(owner, 'Hire 12');
    const invoice = await w.document('fee_note', owner, '2025-01-01', [
        {
            amount: '900',
            from: '2025-01-01',
            months: 3,
            job: J,
            code: 'BOTH',
        },
    ]);
    // 900.00, tax A 90.00 and tax B 36.00.
    await invoice.issue('1026');
    await w.runAll(owner, 1);
    // Typed by hand: no button would bring this line back.
    strict_1.default.match(await w.said(invoice.void({ reason: 'Agreed', again: 'notBilled' })), /^Nothing on this document would be billed again by itself/u);
    await invoice.void({ reason: 'Wrong customer', again: 'bill' });
    await w.runAll(owner, 1).catch(() => undefined);
    strict_1.default.deepEqual(await w.books(owner, { J }), {}, 'a void with a reason left months or money in the books');
}, 0));
