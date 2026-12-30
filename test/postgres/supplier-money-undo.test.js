"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-660 (estimate 110 s)
/**
 * BILL-CONTROL-1, point 3: money set aside before the bill on the ledger's own
 * account for it, then used and paid back, and all of it taken back in every
 * order; and a day the books are closed through. The books return to nothing.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const bill_control_world_js_1 = require("../helpers/bill-control-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const supplier_money_designs_js_1 = require("../helpers/supplier-money-designs.js");
const BILL = `${agent_world_js_1.NS}:entity.custom_office_bill`;
const local = (type) => type.split(':entity.')[1];
(0, node_test_1.default)('BILL-CONTROL-1: money paid before the bill is taken back in every order, and not in a closed period', { timeout: 600_000 }, async (t) => {
    await (0, monthly_books_world_js_1.withMonthlyBooks)('supplier-money-undo', (0, supplier_money_designs_js_1.supplierMoney)('northstar.ledger:role.supplier_prepayments'), async (w) => {
        const bank = w.accounts.get(`${agent_world_js_1.COMPANY} 1010`);
        await w.asOwner("SELECT north_star_internal.ledger_put_account($1,gen_random_uuid(),'1600','northstar.ledger:role.supplier_prepayments','Prepayments to suppliers',true)", [agent_world_js_1.COMPANY]);
        const a = await w.supplier('Supplier A');
        const draft = async (entity, amount) => {
            const type = local(entity);
            const recordId = (0, node_crypto_1.randomUUID)();
            const own = (name) => `${agent_world_js_1.NS}:field.${type}_${name}`;
            const done = await w.world.invoke(`${type}_create`, {
                recordId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [own('name')]: `${type} ${amount}`,
                    [own('currency')]: 'CAD',
                    [own('document_date')]: (0, monthly_books_world_js_1.today)(),
                    [own('amount')]: amount,
                },
                relations: { [`${agent_world_js_1.NS}:relation.${type}_supplier`]: a },
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return recordId;
        };
        const pay = async (amount) => {
            const id = await draft(monthly_books_world_js_1.PAYMENT_TYPE, amount);
            await w.issue(local(monthly_books_world_js_1.PAYMENT_TYPE), id, bank);
            return id;
        };
        /** Issue on the document's own page, with the payment it comes from. */
        const from = async (entity, amount, payment) => {
            const id = await draft(entity, amount);
            const at = w.recordUrl(local(entity), id);
            const chosen = await w.visit(at, (0, bill_control_world_js_1.formWith)((await w.visit(at)).html, `${local(entity)}_action_issue`));
            const read = await w.visit(at, {
                ...(0, bill_control_world_js_1.formWith)(chosen.html, 'targetIssueSource'),
                targetIssueSource: payment,
                ...(entity === supplier_money_designs_js_1.BACK && { cashAccount: bank }),
            });
            const said = read.html.includes('confirmationGrant')
                ? await w.visit(at, (0, bill_control_world_js_1.formWith)(read.html, 'confirmationGrant'))
                : read;
            return { id, said };
        };
        const use = async (payment, bill, amount) => {
            const at = w.recordUrl(local(monthly_books_world_js_1.PAYMENT_TYPE), payment, {
                openBalances: 'held',
            });
            const read = await w.visit(at, {
                ...(0, bill_control_world_js_1.formWith)((await w.visit(at)).html, 'heldUseReview'),
                balanceTarget: bill,
                balanceAmount: amount,
            });
            return read.html.includes('confirmationGrant')
                ? w.visit(at, (0, bill_control_world_js_1.formWith)(read.html, 'confirmationGrant'))
                : read;
        };
        const state = async (entity, id) => {
            const one = (await w.documents(entity)).find((row) => row.id === id);
            return `${one?.balance ?? 'none'} ${one?.state ?? 'gone'}`;
        };
        /** Void, as the record's own button sends it; what it answers. */
        const undo = async (entity, id) => {
            const { revision } = await w.world.read(local(entity), id);
            return w.world
                .invoke(`${local(entity)}_action_void`, {
                recordId: id,
                expectedRevision: revision,
                arguments: {},
            })
                .then((done) => String(done.outcome), (error) => String(error));
        };
        /** What was used of a payment on a bill is taken off again. */
        const takeOff = async (payment, bill, type = 'custom_office_allocation') => {
            const use = w.table(`${agent_world_js_1.NS}:entity.${type}`);
            const { rows } = await w.pool.query(`SELECT record_id AS id FROM ${use.name} WHERE archived_at IS NULL
               AND $1::uuid = ANY(ARRAY(SELECT v::uuid FROM jsonb_each_text(to_jsonb(${use.name}.*)) AS f(k,v) WHERE v ~ '^[0-9a-f-]{36}$'))
               AND $2::uuid = ANY(ARRAY(SELECT v::uuid FROM jsonb_each_text(to_jsonb(${use.name}.*)) AS f(k,v) WHERE v ~ '^[0-9a-f-]{36}$'))`, [payment, bill]);
            strict_1.default.equal(rows.length, 1, 'the use is not one record');
            const done = await w.world.invoke(`${type}_archive`, {
                recordId: payment,
                expectedRevision: (await w.world.read(local(monthly_books_world_js_1.PAYMENT_TYPE), payment))
                    .revision,
                arguments: { applicationIds: [rows[0].id] },
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        const books = async () => Object.fromEntries(Object.entries(await w.books()).filter(([, net]) => net !== '0'));
        await t.test('set aside on the ledger’s own account: the payment cannot go first, then both go', async () => {
            const payment = await pay('500');
            const early = await from(supplier_money_designs_js_1.AHEAD, '500', payment);
            strict_1.default.equal(await state(supplier_money_designs_js_1.AHEAD, early.id), '0 settled', early.said.text);
            strict_1.default.deepEqual(await books(), {
                '1010': '-50000',
                '1600': '50000',
            });
            strict_1.default.notEqual(await undo(monthly_books_world_js_1.PAYMENT_TYPE, payment), 'succeeded');
            strict_1.default.notEqual(await undo(supplier_money_designs_js_1.AHEAD, early.id), 'succeeded');
            // One press takes it off its account; nothing is chosen to pay.
            await use(payment, '', '');
            strict_1.default.equal(await state(supplier_money_designs_js_1.AHEAD, early.id), '0 void');
            strict_1.default.equal(await state(monthly_books_world_js_1.PAYMENT_TYPE, payment), '500 open');
            strict_1.default.deepEqual(await books(), {
                '1010': '-50000',
                '2000': '50000',
            });
            strict_1.default.equal(await undo(monthly_books_world_js_1.PAYMENT_TYPE, payment), 'succeeded');
            strict_1.default.deepEqual(await books(), {});
        });
        for (const order of ['bill', 'money'])
            await t.test(`set aside, used 200.00, 300.00 paid back: taken back from the ${order} first`, async () => {
                const payment = await pay('500');
                const early = await from(supplier_money_designs_js_1.AHEAD, '500', payment);
                const bill = await w.bill(a, `Cloth ${order}`, '200');
                const used = await use(payment, bill, '200');
                strict_1.default.equal(await state(BILL, bill), '0 settled', used.text);
                strict_1.default.equal(await state(supplier_money_designs_js_1.AHEAD, early.id), '0 void');
                const back = await from(supplier_money_designs_js_1.BACK, '300', payment);
                strict_1.default.equal(await state(monthly_books_world_js_1.PAYMENT_TYPE, payment), '0 settled');
                strict_1.default.deepEqual(await books(), {
                    '1010': '-20000',
                    '6000': '20000',
                });
                // Nothing goes while something stands on it.
                strict_1.default.notEqual(await undo(BILL, bill), 'succeeded');
                strict_1.default.notEqual(await undo(monthly_books_world_js_1.PAYMENT_TYPE, payment), 'succeeded');
                const steps = {
                    bill: async () => {
                        await takeOff(payment, bill);
                        strict_1.default.equal(await undo(BILL, bill), 'succeeded');
                    },
                    money: async () => {
                        await takeOff(payment, back.id, 'custom_returned_use');
                        strict_1.default.equal(await undo(supplier_money_designs_js_1.BACK, back.id), 'succeeded');
                    },
                };
                await steps[order]();
                strict_1.default.notEqual(await undo(monthly_books_world_js_1.PAYMENT_TYPE, payment), 'succeeded', 'BILL-CONTROL-1 undo: the payment went before what stands on it');
                await steps[order === 'bill' ? 'money' : 'bill']();
                strict_1.default.equal(await state(monthly_books_world_js_1.PAYMENT_TYPE, payment), '500 open');
                strict_1.default.equal(await undo(monthly_books_world_js_1.PAYMENT_TYPE, payment), 'succeeded');
                strict_1.default.deepEqual(await books(), {}, 'not all of it came back');
            });
        await t.test('a closed period takes neither a setting aside, a use, a return nor an undo', async () => {
            const payment = await pay('500');
            const early = await from(supplier_money_designs_js_1.AHEAD, '400', payment);
            const bill = await w.bill(a, 'Late cloth', '50');
            const before = await books();
            await w.closeThrough((0, monthly_books_world_js_1.today)());
            const more = await from(supplier_money_designs_js_1.AHEAD, '100', payment);
            strict_1.default.equal(await state(supplier_money_designs_js_1.AHEAD, more.id), 'none draft');
            strict_1.default.match(more.said.text, /closed/u);
            const back = await from(supplier_money_designs_js_1.BACK, '100', payment);
            strict_1.default.equal(await state(supplier_money_designs_js_1.BACK, back.id), 'none draft');
            const used = await use(payment, bill, '50');
            strict_1.default.equal(await state(supplier_money_designs_js_1.AHEAD, early.id), '0 settled', used.text);
            strict_1.default.equal(await state(BILL, bill), '50 open');
            await use(payment, '', '');
            strict_1.default.equal(await state(supplier_money_designs_js_1.AHEAD, early.id), '0 settled');
            strict_1.default.deepEqual(await books(), before, 'BILL-CONTROL-1 closed: something was booked in a closed period');
            await w.closeThrough(null);
            await use(payment, bill, '50');
            strict_1.default.equal(await state(BILL, bill), '0 settled');
            strict_1.default.deepEqual(await books(), {
                '1010': '-50000',
                '2000': '45000',
                '6000': '5000',
            });
        });
    });
});
