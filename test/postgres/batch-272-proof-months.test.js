"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-240 (estimate 80 s)
/**
 * BATCH-272: a customer's proof (SALES-TAX-T5) on an invoice whose income runs
 * over months (JOB-MARK-1). By hand, 1,200.00 over twelve months, tax A 10 %
 * and tax B 4 %, both invented, a proof for tax B: owed 1,320.00, tax A 120.00,
 * waiting 1,200.00; the months take 1,200.00 and never a cent of tax.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const job_months_world_js_1 = require("../helpers/job-months-world.js");
const supplier_tax_world_js_1 = require("../helpers/supplier-tax-world.js");
(0, node_test_1.default)('BATCH-272: a proof on an invoice with income over months', { timeout: 1_200_000 }, async (t) => {
    await (0, job_months_world_js_1.withJobMonths)('batch-272-proof-months', 'invoice', async (w) => {
        const owner = await w.company();
        const [tenant, environment] = w.scope;
        const taxes = await (0, supplier_tax_world_js_1.supplierTaxes)(w.pool, [tenant, environment, owner]);
        await taxes.account('2100', [supplier_tax_world_js_1.TAX_A], 'tax_payable');
        await taxes.account('2110', [supplier_tax_world_js_1.TAX_B], 'tax_payable');
        const J = await w.job(owner, 'Installation 9');
        const yearly = () => w.document('fee_note', owner, '2025-01-01', [
            {
                amount: '1200',
                from: '2025-01-01',
                months: 12,
                job: J,
                code: 'BOTH',
            },
        ]);
        await t.test('without a proof: 1,368.00, both taxes', async () => {
            const invoice = await yearly();
            strict_1.default.match((await invoice.review()).summary, /Total CAD 1,?368\.00/u);
        });
        await t.test('with one: 1,320.00 owed, tax A 120.00, and all 1,200.00 waits for its months', async () => {
            const receipt = (0, node_crypto_1.randomUUID)();
            await w.pool.query(`INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
               VALUES ($1,$2,$3,$4,'putProof',repeat('c',64),'{}')`, [tenant, environment, receipt, w.principal]);
            const { rowCount } = await w.pool.query(`INSERT INTO platform.tax_customer_proofs(tenant_id,environment_id,proof_id,company_id,customer_entity_id,
                 customer_id,component_id,proof,effective_from,receipt_id)
               SELECT $1,$2,gen_random_uuid(),$3,'northstar.app:entity.custom_account',$4,$5,'Paper 31','2020-01-01',$6`, [tenant, environment, owner, w.party, supplier_tax_world_js_1.TAX_B, receipt]);
            strict_1.default.equal(rowCount, 1);
            const invoice = await yearly();
            strict_1.default.match((await invoice.review()).summary, /Total CAD 1,?320\.00.*Tax B is not charged: “Paper 31”\./u);
            strict_1.default.notEqual(await w.said(invoice.issue('1368')), 'admitted', 'the tax of the proof was charged');
            strict_1.default.equal(await w.said(invoice.issue('1320')), 'admitted');
            strict_1.default.deepEqual(await w.books(owner, { J }), {
                '1100 -': 132_000,
                '2100 -': -12_000,
                '2400 -': -120_000,
            }, 'the proof changed what waits for its months');
            await w.runAll(owner, 12);
            strict_1.default.deepEqual(await w.books(owner, { J }), {
                '1100 -': 132_000,
                '2100 -': -12_000,
                '4000 J': -120_000,
            });
        });
    }, 0);
});
