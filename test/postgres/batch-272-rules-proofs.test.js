"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-354 (estimate 150 s)
/**
 * BATCH-272: tax rules (SALES-TAX-T4A), a customer's proof (T5) and the tax
 * report (T8) on one invoice. The rule names the code, the proof takes its tax
 * away, and the report counts what was issued. Invented: tax A 10 %, tax B 4 %.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const sales_tax_world_js_1 = require("../helpers/sales-tax-world.js");
const tax_proofs_world_js_1 = require("../helpers/tax-proofs-world.js");
const tax_rules_world_js_1 = require("../helpers/tax-rules-world.js");
const DATE = '2026-01-15';
const NS = 'northstar.app:';
(0, node_test_1.default)('BATCH-272: a rule names the code and a proof takes one of its taxes away', { timeout: 900_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('batch-272-rules-proofs', [tax_rules_world_js_1.RULED_HIRES], false, async (hires) => {
        const { app, pool, world, change, customer } = hires;
        const books = await (0, hire_invoices_js_1.hireInvoices)({ app, pool, world });
        const tax = await (0, sales_tax_world_js_1.salesTax)(hires, books);
        const rules = (0, tax_rules_world_js_1.taxRules)(hires);
        const proofs = (0, tax_proofs_world_js_1.taxProofs)(hires);
        // The invoice and its credit together, then the rules on the invoice.
        await change(sales_tax_world_js_1.TAX_ON);
        await change([tax_rules_world_js_1.RULES_ON]);
        await rules.enter('Rent', 'BOTH');
        await rules.enter('Fee', 'ONLY-A');
        const party = await customer('Harbour Works');
        const proof = await proofs.enter(party);
        const draft = async (to) => {
            const bill = await tax.byHand(to, DATE, [
                { amount: '1000' },
                { amount: '100' },
            ]);
            for (const [k, kind] of ['Rent', 'Fee'].entries())
                await rules.change(`${sales_tax_world_js_1.INVOICE}_lines`, bill.lines[k], {
                    [(0, tax_rules_world_js_1.lineField)('kind_of_line')]: kind,
                });
            await rules.change(sales_tax_world_js_1.INVOICE, bill.invoice, { [tax_rules_world_js_1.PLACE]: 'Place 1' });
            return bill;
        };
        const issue = async (type, id) => {
            const { said, confirm } = await tax.press(type, id);
            const { status, html } = await confirm();
            strict_1.default.ok(status < 400, `${said}\n${(0, rate_hires_js_1.words)(html).slice(0, 600)}`);
            return said;
        };
        const evidence = async (id) => (await pool.query(`SELECT concat_ws(' ', c.component_id, c.taxable_base::numeric(12,2), c.exempt_base::numeric(12,2), c.tax::numeric(12,2)) AS shown
                 FROM platform.document_tax_assessments a JOIN platform.document_tax_component_totals c USING (tenant_id,environment_id,assessment_id)
                WHERE a.record_id=$1 ORDER BY 1`, [id])).rows.map((row) => row.shown);
        const plain = await draft(await customer('Plain Works'));
        const held = await draft(party);
        await t.test('the draft names the proof although no line has a code typed on it', async () => {
            const shown = await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => app.runtime.draftProofs(view, {
                entityId: `${NS}entity.${sales_tax_world_js_1.INVOICE}`,
                recordId: held.invoice,
            }, `${NS}query.${sales_tax_world_js_1.INVOICE}_get`));
            strict_1.default.deepEqual(shown.map((one) => [one.taxName, one.proof]), [['Tax B', 'Paper 4471']]);
        });
        await t.test('the codes come from the rules, tax B from no line: 1,210.00, not 1,250.00', async () => {
            const said = await issue(sales_tax_world_js_1.INVOICE, held.invoice);
            strict_1.default.match(said, /Tax B is not charged: “Paper 4471”\./u, 'the proof was not looked for under the code of the rule');
            strict_1.default.match(said, /Total CAD 1,?210\.00/u);
            strict_1.default.deepEqual((await tax.figure(sales_tax_world_js_1.INVOICE, held.invoice)).slice(0, 3), ['1100.00', '110.00', '1210.00']);
            strict_1.default.deepEqual(await evidence(held.invoice), [
                'tax-a 1100.00 0.00 110.00',
                'tax-b 0.00 1000.00 0.00',
            ]);
            strict_1.default.deepEqual(await tax.entries(held.invoice), [
                [
                    'openItem.issue',
                    '1100 D 121000',
                    '2100 C 11000',
                    '4000 C 110000',
                ],
            ]);
            const kept = (await rules.reasons(held.invoice));
            strict_1.default.equal(kept.issued, true);
            strict_1.default.deepEqual(kept.lines.map((line) => [line.kind, line.code]).sort(), [
                ['Fee', 'ONLY-A'],
                ['Rent', 'BOTH'],
            ]);
        });
        await t.test('the paper says why tax B is missing, and the page keeps the reason of the rule beside it', async () => {
            const text = (await tax.printed(sales_tax_world_js_1.INVOICE, held.invoice)).replace(/\s+/gu, ' ');
            strict_1.default.match(text, /Tax B: not charged on 1,?000\.00\. Paper 4471/u);
            strict_1.default.match(text, /Tax A 10 % 1,?100\.00 110\.00/u);
            const page = (0, rate_hires_js_1.words)(await tax.page(sales_tax_world_js_1.INVOICE, held.invoice));
            strict_1.default.match(page, /As it was when the invoice was issued/u);
            strict_1.default.match(page, /BOTH Tax A 10 %, Tax B 4 % \(not charged: Paper 4471\)\. Rent, Place 1, rule from 2020-01-01/u, 'the page says that a tax was charged that was not');
            strict_1.default.match(page, /ONLY-A Tax A 10 %\. Fee, Place 1/u);
        });
        await t.test('without a proof the same lines come to 1,250.00', async () => {
            await issue(sales_tax_world_js_1.INVOICE, plain.invoice);
            strict_1.default.deepEqual((await tax.figure(sales_tax_world_js_1.INVOICE, plain.invoice)).slice(0, 3), ['1100.00', '150.00', '1250.00']);
        });
        await t.test('rule and proof are changed afterwards: the credit still follows its invoice', async () => {
            await proofs.end(proof, '2020-01-01');
            await rules.enter('Rent', 'ONLY-A');
            const credit = await tax.creditOf(held, '2026-02-20', [
                [held.lines[0], '1000'],
                [held.lines[1], '100'],
            ]);
            await issue(sales_tax_world_js_1.CREDIT, credit);
            strict_1.default.deepEqual((await tax.figure(sales_tax_world_js_1.CREDIT, credit)).slice(0, 3), ['1100.00', '110.00', '1210.00'], 'the credit gave back a tax its invoice never charged');
        });
        await t.test('the report: the proven sale stands under "without this tax", and it ties', async () => {
            const read = async (from, through) => {
                const answer = await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => app.runtime.taxReport.read(view, {
                    company: agent_world_js_1.COMPANY,
                    from,
                    through,
                }));
                strict_1.default.ok(answer.kind === 'report', JSON.stringify(answer));
                strict_1.default.equal(answer.ties, true, JSON.stringify(answer.broken));
                return answer.taxes.map((r) => [
                    r.label,
                    r.taxed,
                    r.untaxed,
                    r.collected,
                ]);
            };
            strict_1.default.deepEqual(await read('2026-01-01', '2026-01-31'), [
                ['Tax A', '2200.00', '0.00', '220.00'],
                ['Tax B', '1000.00', '1200.00', '40.00'],
            ]);
            strict_1.default.deepEqual(await read('2026-01-01', '2026-02-28'), [
                ['Tax A', '1100.00', '0.00', '110.00'],
                ['Tax B', '1000.00', '100.00', '40.00'],
            ]);
        });
    }, { credits: true, more: [(0, sales_tax_world_js_1.paper)(sales_tax_world_js_1.INVOICE, 'Hire invoice'), tax_rules_world_js_1.PLACE_FIELD] });
});
