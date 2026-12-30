"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-591 (estimate 90 s)
/**
 * SALES-TAX-T7A on PostgreSQL: a journal typed by hand on the account of a tax
 * names that tax and says claimed back or payment. An account nobody chose for
 * a tax works as before.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const ledger_refusals_js_1 = require("../../apps/web/src/ledger-refusals.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const supplier_credit_world_js_1 = require("../helpers/supplier-credit-world.js");
const supplier_tax_design_js_1 = require("../helpers/supplier-tax-design.js");
const supplier_tax_world_js_1 = require("../helpers/supplier-tax-world.js");
const NS = 'northstar.app:';
const HEAD = 'bookkeeping_draft';
const LINE = 'bookkeeping_draft_line';
(0, node_test_1.default)('SALES-TAX-T7A: a journal by hand on the account of a tax', { timeout: 900_000 }, async (t) => {
    await (0, supplier_credit_world_js_1.withSupplierCredit)('supplier-tax-journal', async (w) => {
        const taxes = await (0, supplier_tax_world_js_1.supplierTaxes)(w.pool, w.keys);
        await taxes.account('1300', [supplier_tax_world_js_1.TAX_A]);
        await taxes.account('2300', [supplier_tax_world_js_1.TAX_A, supplier_tax_world_js_1.TAX_B], 'tax_payable');
        // A tax account by kind that nobody chose for a tax.
        await taxes.account('2390', [], 'tax_payable');
        await w.account('1000', 'cash');
        const tax = `${NS}field.custom_${LINE}_tax`;
        const journal = async (lines, reverseOn) => {
            const id = (0, node_crypto_1.randomUUID)();
            const made = await w.world.invoke(HEAD + '_create', {
                recordId: id,
                legalEntityId: agent_world_js_1.COMPANY,
                relations: {},
                values: {
                    [`${NS}field.${HEAD}_kind`]: `${NS}option.${HEAD}_kind_manual`,
                    [`${NS}field.${HEAD}_currency`]: 'CAD',
                    [`${NS}field.${HEAD}_date`]: '2026-03-20',
                    ...(reverseOn && {
                        [`${NS}field.${HEAD}_reverse_on`]: reverseOn,
                    }),
                },
            });
            strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
            for (const [i, line] of lines.entries()) {
                const added = await w.world.invoke(LINE + '_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    relations: { [`${NS}relation.${LINE}_draft`]: id },
                    values: {
                        [`${NS}field.${LINE}_number`]: String(i + 1),
                        [`${NS}field.${LINE}_account_code`]: line.account,
                        [`${NS}field.${LINE}_side`]: `${NS}option.${LINE}_side_${line.side}`,
                        [`${NS}field.${LINE}_amount`]: line.amount,
                        ...(line.tax && { [tax]: line.tax }),
                        ...(line.use && {
                            [`${tax}_use`]: `${NS}option.custom_${LINE}_tax_use_${line.use}`,
                        }),
                    },
                });
                strict_1.default.equal(added.outcome, 'succeeded', JSON.stringify(added));
            }
            const ready = await w.world.invoke(HEAD + '_ready', {
                recordId: id,
                expectedRevision: 1,
            });
            strict_1.default.equal(ready.outcome, 'succeeded', JSON.stringify(ready));
            const post = () => w.world.invoke(HEAD + '_post', {
                recordId: id,
                expectedRevision: 2,
            });
            return { id, post };
        };
        const uses = async (id) => (await w.pool.query(`SELECT concat_ws(' ',h.line_number,h.component_id,h.tax_use) AS row FROM platform.ledger_hand_tax_lines h
                 JOIN platform.ledger_entries x USING (tenant_id,environment_id,company_id,entry_id)
                WHERE x.record_id=$1 ORDER BY h.line_number`, [id])).rows.map(({ row }) => row);
        const refused = async (lines) => {
            const { id, post } = await journal(lines);
            const said = await post().then((result) => strict_1.default.fail(JSON.stringify(result)), ledger_refusals_js_1.ledgerRefusalSentence);
            strict_1.default.deepEqual(await taxes.entries(id), []);
            return said;
        };
        const cash = { account: '1000', side: 'credit', amount: '2' };
        await t.test('2.00 paid on tax A, and 3.00 claimed back', async () => {
            const paid = await journal([
                {
                    account: '2300',
                    side: 'debit',
                    amount: '2',
                    tax: ' tax  a',
                    use: 'payment',
                },
                cash,
            ]);
            strict_1.default.equal((await paid.post()).outcome, 'succeeded');
            strict_1.default.deepEqual(await taxes.entries(paid.id), [['hand', '1000 C 200', '2300 tax-a D 200']], 'the line does not say which tax it is about');
            strict_1.default.deepEqual(await uses(paid.id), ['1 tax-a payment']);
            const claimed = await journal([
                { account: '1000', side: 'debit', amount: '3' },
                {
                    account: '1300',
                    side: 'credit',
                    amount: '3',
                    tax: 'Tax A',
                    use: 'claimed_back',
                },
            ]);
            strict_1.default.equal((await claimed.post()).outcome, 'succeeded');
            strict_1.default.deepEqual(await uses(claimed.id), ['2 tax-a claimedBack']);
            await strict_1.default.rejects(w.pool.query('DELETE FROM platform.ledger_hand_tax_lines'), /ledger\./u);
        });
        await t.test('what is missing is said in words', async () => {
            const line = { account: '2300', side: 'debit', amount: '2' };
            for (const lines of [
                [line, cash],
                [{ ...line, tax: 'Tax A' }, cash],
                [{ ...line, use: 'payment' }, cash],
            ])
                strict_1.default.match(String(await refused(lines)), /is the account of a sales tax.*fill in Tax and Tax is/u);
            strict_1.default.match(String(await refused([
                { ...line, account: '1300', tax: 'Tax B', use: 'payment' },
                cash,
            ])), /not chosen for the tax this line names/u);
            strict_1.default.match(String(await refused([
                { ...line, account: '2390', tax: 'Tax A', use: 'payment' },
                cash,
            ])), /no tax account/u);
        });
        await t.test('the balance of a tax moved to its new account keeps the total of the tax', async () => {
            const total = async () => (await w.pool.query(`SELECT sum(CASE side WHEN 'D' THEN amount ELSE -amount END)::text AS cents FROM platform.ledger_lines
                    WHERE qualifier=$1 AND role_id LIKE '%tax_recoverable'`, [supplier_tax_world_js_1.TAX_A])).rows[0].cents;
            // 5.00 of tax A stand on 1300 before the change.
            const booked = await journal([
                {
                    account: '1300',
                    side: 'debit',
                    amount: '5',
                    tax: 'Tax A',
                    use: 'claimed_back',
                },
                { account: '1000', side: 'credit', amount: '5' },
            ]);
            strict_1.default.equal((await booked.post()).outcome, 'succeeded');
            const before = await total();
            await taxes.move(supplier_tax_world_js_1.TAX_A, '1310');
            const named = { tax: 'Tax A', use: 'payment' };
            const to = { account: '1310', side: 'debit', amount: '5' };
            const from = {
                account: '1300',
                side: 'credit',
                amount: '5',
            };
            strict_1.default.match(String(await refused([{ ...to, ...named }, from])), /fill in Tax and Tax is/u, 'an account that was a tax account took a line without its tax');
            const moved = await journal([
                { ...to, ...named },
                { ...from, ...named },
            ]);
            strict_1.default.equal((await moved.post()).outcome, 'succeeded');
            strict_1.default.deepEqual(await taxes.entries(moved.id), [
                ['hand', '1300 tax-a C 500', '1310 tax-a D 500'],
            ]);
            strict_1.default.equal(await total(), before);
        });
        await t.test('an account once chosen for a tax that holds nothing yet still asks for the tax', async () => {
            // Put account wrote its receipt; since then the tax moved on.
            await taxes.account('1320', []);
            const chosen = await w.pool.query(`INSERT INTO platform.ledger_account_map_receipts
               SELECT m.tenant_id,m.environment_id,m.company_id,900,
                 (SELECT g.grant_id FROM platform.ledger_approval_grants g WHERE (g.tenant_id,g.environment_id)=(m.tenant_id,m.environment_id) LIMIT 1),
                 'northstar.ledger:role.tax_recoverable',$2,NULL,NULL,a.account_id
                 FROM platform.ledger_account_maps m JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id)
                WHERE m.company_id=$1 AND a.account_code='1320'`, [agent_world_js_1.COMPANY, supplier_tax_world_js_1.TAX_A]);
            strict_1.default.equal(chosen.rowCount, 1);
            const line = {
                account: '1320',
                side: 'debit',
                amount: '2',
            };
            strict_1.default.match(String(await refused([line, cash])), /fill in Tax and Tax is/u);
        });
        await t.test('any other account works as before', async () => {
            const { id, post } = await journal([
                { account: '2390', side: 'debit', amount: '2' },
                cash,
            ]);
            strict_1.default.equal((await post()).outcome, 'succeeded');
            strict_1.default.deepEqual(await taxes.entries(id), [
                ['hand', '1000 C 200', '2390 D 200'],
            ]);
            strict_1.default.deepEqual(await uses(id), []);
        });
    }, true, (0, supplier_tax_design_js_1.supplierTaxApplication)());
});
