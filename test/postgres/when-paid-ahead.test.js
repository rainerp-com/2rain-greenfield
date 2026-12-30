"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-847 (estimate 152 s)
/**
 * CASH-BASIS-1: money that comes before its paper, by the real presses. A deposit
 * of a customer and money paid ahead to a supplier stand under their own name
 * until a paper takes them, whatever account the company keeps them on; then they
 * leave it and go to the lines of that paper. What is paid back leaves too.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const bill_control_world_js_1 = require("../helpers/bill-control-world.js");
const money_asks_design_js_1 = require("../helpers/money-asks-design.js");
const money_asks_world_js_1 = require("../helpers/money-asks-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const supplier_money_designs_js_1 = require("../helpers/supplier-money-designs.js");
const when_paid_world_js_1 = require("../helpers/when-paid-world.js");
async function reading(pool, runtime) {
    const { tenantId, environmentId } = runtime.identity;
    const principalId = await runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => Promise.resolve((0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view).principalId));
    const { rows } = await pool.query('SELECT release_id AS id FROM platform.active_release_pointers WHERE tenant_id=$1', [tenantId]);
    const on = {
        pool,
        tenantId,
        environmentId,
        releaseId: rows[0].id,
        principalId,
        company: agent_world_js_1.COMPANY,
        accounts: new Map(),
        table: () => {
            throw new Error('it is only read');
        },
    };
    /** All there is so far, by what it is; the proof ends at the same profit. */
    return async () => {
        const found = await (0, when_paid_world_js_1.whenPaid)(on, 'paid', '2020-01-01', '2100-01-01');
        const why = (0, when_paid_world_js_1.sums)(await (0, when_paid_world_js_1.steps)(on, 'paid', '2020-01-01', '2100-01-01'), ({ reason }) => reason);
        for (const left of ['not_explained', 'tie_money', 'tie_owed'])
            strict_1.default.equal(why[left], undefined, JSON.stringify(why));
        strict_1.default.equal(Object.values(why).reduce((sum, one) => sum + one, 0), found.reduce((sum, one) => sum + (one.counts === 'yes' ? one.amount : 0), 0));
        return Object.fromEntries(Object.entries((0, when_paid_world_js_1.sums)(found, ({ what }) => what)).map(([what, cents]) => [
            what,
            cents / 100,
        ]));
    };
}
(0, node_test_1.default)('a deposit of a customer', { timeout: 600_000 }, () => (0, money_asks_world_js_1.withMoneyWorld)('when-paid-deposit', async (w) => {
    const read = await reading(w.pool, w.runtime);
    const job = await w.priced(money_asks_design_js_1.JOB, 'Gate', [['North', '500']]);
    const money = await w.receive('200');
    strict_1.default.deepEqual(await read(), { unmatched: 200 });
    const held = await w.hold(money, job.id, '200');
    strict_1.default.deepEqual(await read(), { held: 200 }, 'a deposit is told as something else');
    // Given free and held again: the deposit is there once.
    await w.freeHeld(money, held.id);
    strict_1.default.deepEqual(await read(), { unmatched: 200 });
    await w.hold(money, job.id, '200');
    const bill = await w.billAndIssue(money_asks_design_js_1.JOB, job.id);
    strict_1.default.deepEqual(await read(), { held: 200 });
    await w.useHeld(money, bill, '200');
    strict_1.default.deepEqual(await read(), { income: 200 }, 'a deposit that was used is still held');
}));
(0, node_test_1.default)('money paid ahead to a supplier', { timeout: 600_000 }, () => 
// On an account of prepaid costs: it is the paper that says what it is.
(0, monthly_books_world_js_1.withMonthlyBooks)('when-paid-ahead', (0, supplier_money_designs_js_1.supplierMoney)('northstar.ledger:role.prepaid_expense'), async (w) => {
    const read = await reading(w.pool, w.app.runtime);
    const local = (type) => type.split(':entity.')[1];
    const bank = w.accounts.get(`${agent_world_js_1.COMPANY} 1010`);
    await w.asOwner("SELECT north_star_internal.ledger_put_account($1,gen_random_uuid(),'1400','northstar.ledger:role.prepaid_expense','Prepaid costs',true)", [agent_world_js_1.COMPANY]);
    const supplier = await w.supplier('Supplier A');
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
            relations: { [`${agent_world_js_1.NS}:relation.${type}_supplier`]: supplier },
        });
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return recordId;
    };
    const payment = await draft(monthly_books_world_js_1.PAYMENT_TYPE, '100');
    await w.issue(local(monthly_books_world_js_1.PAYMENT_TYPE), payment, bank);
    strict_1.default.deepEqual(await read(), { unmatched: -100 });
    /** Issued on its own page, with the payment it comes from. */
    const from = async (entity, amount) => {
        const at = w.recordUrl(local(entity), await draft(entity, amount));
        const chosen = await w.visit(at, (0, bill_control_world_js_1.formWith)((await w.visit(at)).html, `${local(entity)}_action_issue`));
        const asked = await w.visit(at, {
            ...(0, bill_control_world_js_1.formWith)(chosen.html, 'targetIssueSource'),
            targetIssueSource: payment,
            ...(entity === supplier_money_designs_js_1.BACK && { cashAccount: bank }),
        });
        await w.visit(at, (0, bill_control_world_js_1.formWith)(asked.html, 'confirmationGrant'));
    };
    await from(supplier_money_designs_js_1.AHEAD, '70');
    strict_1.default.deepEqual(await read(), { held: -70, unmatched: -30 }, 'money paid ahead is told as a cost');
    // The supplier gives the other 30.00 back.
    await from(supplier_money_designs_js_1.BACK, '30');
    strict_1.default.deepEqual(await read(), { held: -70 });
    const bill = await w.bill(supplier, 'Rope', '90');
    const at = w.recordUrl(local(monthly_books_world_js_1.PAYMENT_TYPE), payment, {
        openBalances: 'held',
    });
    const asked = await w.visit(at, {
        ...(0, bill_control_world_js_1.formWith)((await w.visit(at)).html, 'heldUseReview'),
        balanceTarget: bill,
        balanceAmount: '70',
    });
    await w.visit(at, (0, bill_control_world_js_1.formWith)(asked.html, 'confirmationGrant'));
    strict_1.default.deepEqual(await read(), { cost: -70 });
}));
