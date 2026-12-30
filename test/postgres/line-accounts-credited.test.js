"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-651 (estimate 170 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const line_account_world_js_1 = require("../helpers/line-account-world.js");
const said_account_design_js_1 = require("../helpers/said-account-design.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_credit_lines_js_1 = require("../helpers/staff-credit-lines.js");
const staff_held_money_js_1 = require("../helpers/staff-held-money.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const supplier_tax_world_js_1 = require("../helpers/supplier-tax-world.js");
const NS = 'northstar.app:';
// BILL-ACCOUNT-1: a customer's invoice with 4000 Work and 4010 Hire, both of the
// kind Revenue, and a supplier's bill with 6000 and 6050 Rent. Invented rates:
// tax A 10 %, tax B 4 %, tax H 10 % of which half is claimed back.
(0, node_test_1.default)('a credit goes back to the account its line said, with tax and after a new number', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.passkeyPlanningSession)(f);
        const model = await session.active();
        const c = await (0, staff_credit_lines_js_1.creditBench)(f, session, model.permissions);
        const { b, accounts, credit, customer, scope } = c;
        const w = await (0, line_account_world_js_1.lineAccountBench)(f, model.permissions, c);
        const taxes = await (0, supplier_tax_world_js_1.supplierTaxes)(f.pool, scope);
        await taxes.account('2100', [supplier_tax_world_js_1.TAX_A], 'tax_payable');
        await taxes.account('2110', [supplier_tax_world_js_1.TAX_B], 'tax_payable');
        await taxes.account('1300', [supplier_tax_world_js_1.TAX_A, supplier_tax_world_js_1.TAX_H]);
        await w.account('4010', line_account_world_js_1.REVENUE, 'Hire');
        await w.account('6050', line_account_world_js_1.EXPENSE, 'Rent');
        const draft = async (type, party, rows) => {
            const id = await b.create(type, { name: 'Said', ...b.terms }, { [party]: customer });
            const lines = [];
            for (const [at, [amount, role, code, account]] of rows.entries())
                lines.push(await c.line(type, id, amount, {}, at + 1, {
                    ...(role && { posting_role: role }),
                    ...(code && { tax_code: code }),
                    ...(account && { account_number: account }),
                }));
            return { id, lines };
        };
        const renumber = (from, to) => f.pool.query('UPDATE platform.ledger_accounts SET account_code=$5 WHERE (tenant_id,environment_id,company_id,account_code)=($1,$2,$3,$4)', [...scope, from, to]);
        const swap = async () => {
            await renumber('4000', 'x');
            await renumber('4010', '4000');
            await renumber('x', '4010');
        };
        // ---- an invoice of three accounts, one of them the only one of its kind
        const bill = await draft(staff_held_money_js_1.BILL, 'customer', [
            ['30', line_account_world_js_1.REVENUE, 'BOTH', '4000'],
            ['15', line_account_world_js_1.REVENUE, 'ONLY-A', '4010'],
            ['20', line_account_world_js_1.OTHER_INCOME, 'ONLY-A'],
        ]);
        await b.issue(staff_held_money_js_1.BILL, bill.id);
        strict_1.default.deepEqual(await accounts(bill.id), [
            '1100 D 7270',
            '2100 C 650',
            '2110 C 120',
            '4000 C 3000',
            '4010 C 1500',
            '4500 C 2000',
        ]);
        const [work, hire, hall] = bill.lines;
        // ---- the two accounts swap their numbers: the account stays the same
        await swap();
        const part = await credit(bill, [[hire, '5']]);
        await b.issue(staff_held_money_js_1.CREDIT, part);
        strict_1.default.deepEqual(await accounts(part), ['1100 C 550', '2100 D 50', '4000 D 500'], 'a credit followed the number and not the account');
        await swap();
        // ---- switched off since: only what goes back there waits, by its name
        const active = (code, to) => f.pool.query('UPDATE platform.ledger_accounts SET active=$5 WHERE (tenant_id,environment_id,company_id,account_code)=($1,$2,$3,$4)', [...scope, code, to]);
        await active('4010', false);
        await c.refusedAs(await credit(bill, [[hire, '1']]), /booked on account 4010 Hire, which is no longer in use/u, 'a credit went to an account that is switched off');
        const half = await credit(bill, [[work, '10']]);
        await b.issue(staff_held_money_js_1.CREDIT, half);
        strict_1.default.deepEqual(await accounts(half), [
            '1100 C 1140',
            '2100 D 100',
            '2110 D 40',
            '4000 D 1000',
        ]);
        await active('4010', true);
        const rest = await credit(bill, [
            [work, '20'],
            [hire, '10'],
            [hall, '20'],
        ]);
        await b.issue(staff_held_money_js_1.CREDIT, rest);
        strict_1.default.deepEqual(await accounts(rest), [
            '1100 C 5580',
            '2100 D 500',
            '2110 D 80',
            '4000 D 2000',
            '4010 D 1000',
            '4500 D 2000',
        ]);
        strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, bill.id)).balance, '0');
        strict_1.default.deepEqual(await b.net(), {}, 'the books are not as before');
        // ---- SMALL-CURES-1: lines that said only their account, no kind: booked
        // as the kind of that account, and credited there.
        const unkind = await draft(staff_held_money_js_1.BILL, 'customer', [
            ['30', '', 'ONLY-A', '4010'],
            ['20', '', 'ONLY-A', '4500'],
        ]);
        await b.issue(staff_held_money_js_1.BILL, unkind.id);
        strict_1.default.deepEqual(await accounts(unkind.id), [
            '1100 D 5500',
            '2100 C 500',
            '4010 C 3000',
            '4500 C 2000',
        ]);
        const partly = await credit(unkind, [[unkind.lines[0], '10']]);
        await b.issue(staff_held_money_js_1.CREDIT, partly);
        strict_1.default.deepEqual(await accounts(partly), ['1100 C 1100', '2100 D 100', '4010 D 1000'], 'a line without a kind was credited elsewhere than it was booked');
        const others = await credit(unkind, [
            [unkind.lines[0], '20'],
            [unkind.lines[1], '20'],
        ]);
        await b.issue(staff_held_money_js_1.CREDIT, others);
        strict_1.default.deepEqual(await b.net(), {}, 'the books are not as before');
        // ---- a typed credit says its account too
        const typed = await b.create(staff_held_money_js_1.TYPED, { name: 'Goodwill', ...b.terms }, { customer });
        await c.line(staff_held_money_js_1.TYPED, typed, '4', {}, 1, { account_number: '4010' });
        await b.issue(staff_held_money_js_1.TYPED, typed);
        strict_1.default.deepEqual(await accounts(typed), ['1100 C 400', '4010 D 400']);
        // ---- a supplier's bill: tax nobody claims back stays with its line
        const cost = await draft(line_account_world_js_1.SUPPLIER_BILL, 'supplier', [
            ['850', line_account_world_js_1.EXPENSE, 'ONLY-H', '6050'],
            ['120', line_account_world_js_1.EXPENSE, 'ONLY-A', '6000'],
        ]);
        await b.issue(line_account_world_js_1.SUPPLIER_BILL, cost.id);
        strict_1.default.deepEqual(await accounts(cost.id), [
            '1300 D 1200',
            '1300 D 4250',
            '2000 C 106700',
            '6000 D 12000',
            '6050 D 89250',
        ], 'tax nobody claims back did not go with its line');
        const clean = await draft(line_account_world_js_1.SUPPLIER_BILL, 'supplier', [
            ['850', line_account_world_js_1.EXPENSE, 'ONLY-A', '6050'],
            ['120', line_account_world_js_1.EXPENSE, 'ONLY-A', '6000'],
        ]);
        await b.issue(line_account_world_js_1.SUPPLIER_BILL, clean.id);
        const less = await w.supplierCredit(clean, [[clean.lines[0], '50']]);
        await b.issue(line_account_world_js_1.SUPPLIER_CREDIT, less);
        strict_1.default.deepEqual(await accounts(less), [
            '1300 C 500',
            '2000 D 5500',
            '6050 C 5000',
        ]);
        // TAX-IN-COST-1: of a tax claimed by half the credit gives back the
        // claimed half on its account and the other half on the line's own.
        const both = await w.supplierCredit(cost, [
            [cost.lines[0], '50'],
            [cost.lines[1], '20'],
        ]);
        await b.issue(line_account_world_js_1.SUPPLIER_CREDIT, both);
        strict_1.default.deepEqual(await accounts(both), [
            '1300 C 200',
            '1300 C 250',
            '2000 D 7700',
            '6000 C 2000',
            '6050 C 5250',
        ], 'a credit gave back another tax than was claimed');
        // ---- the usual account of a supplier fills the line in
        await f.pool.query(`UPDATE north_star_module.${said_account_design_js_1.USUAL.table} SET ${said_account_design_js_1.USUAL.column}='6050' WHERE record_id=$1`, [customer]);
        const usual = await draft(line_account_world_js_1.SUPPLIER_BILL, 'supplier', [
            ['850', line_account_world_js_1.EXPENSE, 'ONLY-A'],
            ['120', line_account_world_js_1.EXPENSE, 'ONLY-A', '6000'],
        ]);
        await b.issue(line_account_world_js_1.SUPPLIER_BILL, usual.id);
        strict_1.default.deepEqual(await accounts(usual.id), ['1300 D 9700', '2000 C 106700', '6000 D 12000', '6050 D 85000'], 'the usual account of the supplier was not filled in');
        // ---- the page asks at the line, before Issue, and Issue says it too
        const open = await draft(staff_held_money_js_1.BILL, 'customer', [
            ['30', line_account_world_js_1.REVENUE, 'ONLY-A'],
            ['15', line_account_world_js_1.REVENUE, 'ONLY-A', '4010'],
        ]);
        const path = '/?' +
            new URLSearchParams({
                surface: `${NS}surface.${staff_held_money_js_1.BILL}_detail`,
                record: open.id,
                [`${NS}parameter.${staff_held_money_js_1.BILL}_get_legal_entity_scope`]: f.company,
            });
        const SAID = 'Line 1 says no account, and this company has more than one of the kind “Revenue”: 4000 Sales, 4010 Hire. Choose one in “Account number” on that line; until then it is not issued.';
        const page = await session.visit(path);
        strict_1.default.equal(page.status, 200);
        strict_1.default.ok(page.html.includes(`data-line-accounts-asked><h2>Choose the account first</h2><p>${SAID}</p>`), 'the draft did not ask for the account before Issue');
        const form = await session.visit(path.replace(`${staff_held_money_js_1.BILL}_detail`, `${staff_held_money_js_1.BILL}_form`));
        strict_1.default.equal(form.status, 200);
        strict_1.default.deepEqual([...form.html.matchAll(/data-line-account-asked>([^<]*)</gu)].map(([, words]) => words), ['Choose the account. This line can go to 4000 Sales, 4010 Hire.'], 'the form did not ask for the account at its line');
        for (const offered of ['4000 Sales (Revenue)', '4010 Hire (Revenue)'])
            strict_1.default.match(form.html, new RegExp(`<option value="${offered.slice(0, 4)}"[^>]*>${offered.replace(/[()]/gu, String.raw `\$&`)}<`, 'u'));
        const pressed = await session.visit(path, new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(session.handle),
            operationId: `${NS}operation.${staff_held_money_js_1.BILL}_action_issue`,
            recordId: open.id,
            expectedRevision: String((await b.header(staff_held_money_js_1.BILL, open.id)).revision),
        }));
        strict_1.default.ok(pressed.html.includes(SAID), 'Issue did not name the line');
    }, { drafts: true, initial: (0, said_account_design_js_1.saidInitial)() });
});
