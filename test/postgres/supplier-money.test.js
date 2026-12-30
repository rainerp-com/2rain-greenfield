"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-652 (estimate 110 s)
/**
 * BILL-CONTROL-1, point 3, through the pages: money paid to a supplier before the
 * bill. It stands on the account the company named, is shown beside what is
 * owed, is used on the bill in part, and the rest comes back.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const bill_control_world_js_1 = require("../helpers/bill-control-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const supplier_money_designs_js_1 = require("../helpers/supplier-money-designs.js");
const BILL = `${agent_world_js_1.NS}:entity.custom_office_bill`;
(0, node_test_1.default)('BILL-CONTROL-1: money paid before the bill stands on its own account until it is used or comes back', { timeout: 600_000 }, async (t) => {
    await (0, monthly_books_world_js_1.withMonthlyBooks)('supplier-money', (0, supplier_money_designs_js_1.supplierMoney)(), async (w) => {
        const prepaid = async (company) => {
            await w.asOwner('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [
                company,
                (0, node_crypto_1.randomUUID)(),
                '1300',
                'northstar.ledger:role.prepaid_expense',
                'Paid to suppliers in advance',
            ]);
        };
        const bank = w.accounts.get(`${agent_world_js_1.COMPANY} 1010`);
        const a = await w.supplier('Supplier A');
        const b = await w.supplier('Supplier B');
        const draft = async (type, supplier, amount, company = agent_world_js_1.COMPANY) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const own = (local) => `${agent_world_js_1.NS}:field.${type}_${local}`;
            const done = await w.world.invoke(`${type}_create`, {
                recordId,
                legalEntityId: company,
                values: {
                    [own('name')]: `${type} ${amount}`,
                    [own('currency')]: 'CAD',
                    [own('document_date')]: (0, monthly_books_world_js_1.today)(),
                    [own('amount')]: amount,
                },
                relations: { [`${agent_world_js_1.NS}:relation.${type}_supplier`]: supplier },
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return recordId;
        };
        const pay = async (supplier, amount, company = agent_world_js_1.COMPANY, account = bank) => {
            const id = await draft('custom_office_payment', supplier, amount, company);
            await w.issue('custom_office_payment', id, account, company);
            return id;
        };
        /** Issue pressed on the document's own page: choose the payment, read, yes. */
        const issueFrom = async (type, id, payment, account) => {
            const at = w.recordUrl(type, id);
            const open = await w.visit(at);
            const chosen = await w.visit(at, (0, bill_control_world_js_1.formWith)(open.html, `${type}_action_issue`));
            if (!chosen.html.includes(payment))
                return chosen;
            const read = await w.visit(at, {
                ...(0, bill_control_world_js_1.formWith)(chosen.html, 'targetIssueSource'),
                targetIssueSource: payment,
                ...(account && { cashAccount: account }),
            });
            if (!read.html.includes('confirmationGrant'))
                return read;
            return w.visit(at, (0, bill_control_world_js_1.formWith)(read.html, 'confirmationGrant'));
        };
        const state = async (type, id) => {
            const one = (await w.documents(type)).find((row) => row.id === id);
            return `${one?.balance ?? 'none'} ${one?.state ?? 'gone'}`;
        };
        const owed = async () => w.visit(`${w.app.baseUrl}/?${new URLSearchParams({ openAccounts: 'payable', company: agent_world_js_1.COMPANY }).toString()}`);
        /** The one press that takes money off its account and uses it on a bill. */
        const use = async (payment, target = '', amount = '') => {
            const at = w.recordUrl('custom_office_payment', payment, {
                openBalances: 'held',
            });
            const shown = await w.visit(at);
            return {
                shown,
                read: await w.visit(at, {
                    ...(0, bill_control_world_js_1.formWith)(shown.html, 'heldUseReview'),
                    balanceTarget: target,
                    balanceAmount: amount,
                }),
                at,
            };
        };
        let payment = '';
        let early = '';
        await t.test('without the account the company named nothing is booked; with it 500.00 stands there and not on what is owed', async () => {
            payment = await pay(a, '500');
            await w.bill(a, 'Paper', '80');
            early = await draft('custom_early_money', a, '500');
            const books = await w.books();
            const refused = await issueFrom('custom_early_money', early, payment);
            strict_1.default.equal(await state(supplier_money_designs_js_1.AHEAD, early), 'none draft', refused.text);
            strict_1.default.deepEqual(await w.books(), books, 'BILL-CONTROL-1 ahead: an account was chosen silently');
            await prepaid(agent_world_js_1.COMPANY);
            const done = await issueFrom('custom_early_money', early, payment);
            strict_1.default.ok(done.status < 400, done.text);
            strict_1.default.equal(await state(supplier_money_designs_js_1.AHEAD, early), '0 settled');
            strict_1.default.deepEqual(await w.books(), {
                '1010': '-50000',
                '1300': '50000',
                '2000': '-8000',
                '6000': '8000',
            });
            const page = await owed();
            strict_1.default.match(page.text, /Paid in advance/u);
            strict_1.default.match(page.html, /data-paid-ahead/u);
            strict_1.default.match(page.text, /Supplier A\s*80\.00\s*500\.00/u, 'BILL-CONTROL-1 ahead: not shown beside what is owed');
            strict_1.default.match(page.html, /data-ledger="agrees"/u);
        });
        await t.test('the same money is neither used twice nor paid back while it stands there; nor for another supplier', async () => {
            const twice = await draft('custom_early_money', a, '500');
            await issueFrom('custom_early_money', twice, payment);
            strict_1.default.equal(await state(supplier_money_designs_js_1.AHEAD, twice), 'none draft');
            const back = await draft('custom_returned_money', a, '1');
            await issueFrom('custom_returned_money', back, payment, bank);
            strict_1.default.equal(await state(supplier_money_designs_js_1.BACK, back), 'none draft');
            const theirs = await draft('custom_early_money', b, '10');
            const offered = await issueFrom('custom_early_money', theirs, payment);
            strict_1.default.match(offered.text, /cannot pay this in full now/u);
            strict_1.default.equal(await state(supplier_money_designs_js_1.AHEAD, theirs), 'none draft');
        });
        await t.test('used on a bill in part with one yes: two people at once use it once, and the rest is an unused payment', async () => {
            const bill = await w.bill(a, 'Cloth', '320.5');
            const { shown, read, at } = await use(payment, bill, '320.5');
            strict_1.default.match(shown.text, /paid before the bill/u);
            strict_1.default.match(read.text, /CAD 179\.50/u);
            const yes = (0, bill_control_world_js_1.formWith)(read.html, 'confirmationGrant');
            const both = await Promise.all([w.visit(at, yes), w.visit(at, yes)]);
            strict_1.default.ok(both.some((page) => page.status < 400));
            strict_1.default.equal(await state(BILL, bill), '0 settled');
            strict_1.default.equal(await state(supplier_money_designs_js_1.AHEAD, early), '0 void');
            strict_1.default.equal(await state(monthly_books_world_js_1.PAYMENT_TYPE, payment), '179.5 partially_settled');
            strict_1.default.deepEqual(await w.books(), {
                '1010': '-50000',
                '1300': '0',
                '2000': '9950',
                '6000': '40050',
            }, 'BILL-CONTROL-1 ahead: used twice or left on its account');
            strict_1.default.doesNotMatch((await owed()).html, /data-paid-ahead/u);
        });
        await t.test('the rest stands as paid ahead again, or the supplier pays it back, never more than is left', async () => {
            const again = await draft('custom_early_money', a, '100');
            await issueFrom('custom_early_money', again, payment);
            strict_1.default.equal(await state(supplier_money_designs_js_1.AHEAD, again), '0 settled');
            const much = await draft('custom_returned_money', a, '79.51');
            await issueFrom('custom_returned_money', much, payment, bank);
            strict_1.default.equal(await state(supplier_money_designs_js_1.BACK, much), 'none draft');
            const back = await draft('custom_returned_money', a, '79.5');
            const done = await issueFrom('custom_returned_money', back, payment, bank);
            strict_1.default.equal(await state(supplier_money_designs_js_1.BACK, back), '0 settled', done.text);
            strict_1.default.deepEqual(await w.books(), {
                '1010': '-42050',
                '1300': '10000',
                '2000': '-8000',
                '6000': '40050',
            });
            const page = await owed();
            strict_1.default.match(page.text, /Supplier A\s*80\.00\s*100\.00/u);
            strict_1.default.match(page.html, /data-ledger="agrees"/u);
        });
        await t.test('another company’s payment is not offered and not taken', async () => {
            const other = (0, node_crypto_1.randomUUID)();
            const made = await w.world.invoke('legal_entity_create', {
                recordId: other,
                relations: {},
                values: {
                    [`${agent_world_js_1.NS}:field.legal_entity_code`]: 'SECOND',
                    [`${agent_world_js_1.NS}:field.legal_entity_name`]: 'Second company',
                    [`${agent_world_js_1.NS}:field.legal_entity_is_default`]: false,
                    [`${agent_world_js_1.NS}:field.legal_entity_status`]: `${agent_world_js_1.NS}:option.legal_entity_status_active`,
                },
            });
            strict_1.default.equal(made.outcome, 'succeeded');
            await w.openBooks(other);
            await prepaid(other);
            const theirs = await pay(a, '60', other, w.accounts.get(`${other} 1010`));
            const mine = await draft('custom_early_money', a, '60');
            const at = w.recordUrl('custom_early_money', mine);
            const chosen = await issueFrom('custom_early_money', mine, theirs);
            strict_1.default.ok(!chosen.html.includes(theirs));
            const forced = (0, bill_control_world_js_1.formWith)((await w.visit(at)).html, 'custom_early_money_action_issue');
            await w.visit(at, { ...forced, targetIssueSource: theirs });
            strict_1.default.equal(await state(supplier_money_designs_js_1.AHEAD, mine), 'none draft');
            strict_1.default.equal((await w.books(other))['1300'], undefined);
        });
    });
});
