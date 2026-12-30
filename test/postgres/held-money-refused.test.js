"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-428 (estimate 300 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_held_money_js_1 = require("../helpers/staff-held-money.js");
const staff_credit_lines_js_1 = require("../helpers/staff-credit-lines.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
// CREDIT-PART-1: a press on held money that cannot finish leaves nothing behind,
// and of two people pressing on the same held money only one uses it.
// Two confirmations at once need one server: the usual switch between the two
// is turned off for them.
let together = false;
(0, node_test_1.default)('one press uses held money: all of its steps, or none, and never twice', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.passkeyPlanningSession)(f);
        const model = await (0, staff_held_money_js_1.publishCreditUse)(session, {
            label: 'Held money',
            application: 'Hold allocation',
            prefix: 'HM',
            heldFor: staff_held_money_js_1.ORDER,
        });
        const b = await (0, staff_held_money_js_1.heldMoneyBench)(f, session, model.permissions);
        const ns = 'northstar.app:';
        const customer = await b.create('party', { number: 'C-01', name: 'A' });
        const { hold, state, everything } = await (0, staff_held_money_js_1.heldPresses)(b, customer, f.locationId);
        const receipt = await b.receive(customer, '300');
        // ---- given back to the customer's credit: two steps, no invoice
        const second = await hold('100', receipt.id);
        const back = await b.reviewHeldUse(receipt.id, second.line);
        strict_1.default.equal((await back.confirm()).status, 303);
        strict_1.default.equal(await b.agree(), 0);
        strict_1.default.equal(await state(staff_held_money_js_1.HOLD, second.held.id), 'void');
        strict_1.default.equal((await b.header(staff_held_money_js_1.RECEIPT, receipt.id)).balance, '300');
        // ---- the last step cannot be done: nothing of it happens
        const third = await hold('200', receipt.id);
        const late = await b.bill(customer, '40');
        const doomed = await b.reviewHeldUse(receipt.id, third.line, {
            target: late.id,
            amount: '40',
        });
        const elsewhere = await b.receive(customer, '40');
        await b.apply(elsewhere.id, late.id, '40');
        const still = [
            [staff_held_money_js_1.RECEIPT, receipt.id],
            [staff_held_money_js_1.HOLD, third.held.id],
            [staff_held_money_js_1.BILL, late.id],
        ];
        const held = await everything(...still);
        const refused = await doomed.confirm();
        strict_1.default.notEqual(refused.status, 303, 'a paid invoice was paid again');
        strict_1.default.deepEqual(await everything(...still), held, 'a refused press left part of its steps behind');
        strict_1.default.equal(await b.agree(), 20000);
        const { rows: failures } = await f.pool.query(`SELECT outcome, action_id FROM platform.trust_action_invocations
          WHERE tenant_id=$1 AND environment_id=$2 AND outcome <> 'SUCCEEDED'
            AND action_id=$3`, [
            f.realm.tenantId,
            f.realm.environmentId,
            ns + 'operation.' + staff_held_money_js_1.PAYMENT_LINE + '_create',
        ]);
        strict_1.default.equal(failures.length, 1, 'the refused press left no audit row');
        // ---- a hold released elsewhere after the review is stale
        const stale = await b.reviewHeldUse(receipt.id, third.line);
        await b.invoke(await b.request(staff_held_money_js_1.HOLD_LINE + '_archive', {
            recordId: receipt.id,
            expectedRevision: (await b.header(staff_held_money_js_1.RECEIPT, receipt.id)).revision,
            arguments: { applicationIds: [third.line] },
        }));
        const released = await everything(...still);
        strict_1.default.notEqual((await stale.confirm()).status, 303);
        strict_1.default.deepEqual(await everything(...still), released);
        // ---- two people press on the same held money at the same moment
        await b.voidHold(third.held.id);
        const fourth = await hold('60', receipt.id);
        const shared = await b.bill(customer, '60');
        together = true;
        const two = [
            await b.reviewHeldUse(receipt.id, fourth.line, {
                target: shared.id,
                amount: '60',
            }),
            await b.reviewHeldUse(receipt.id, fourth.line, {
                target: shared.id,
                amount: '60',
            }),
        ];
        const uses = (await b.applied(staff_held_money_js_1.PAYMENT_LINE)).length;
        const { balance } = await b.header(staff_held_money_js_1.RECEIPT, receipt.id);
        const answers = await Promise.all(two.map((one) => one.press()));
        strict_1.default.equal(answers.filter((one) => one.status === 303).length, 1, 'two people used the same held money');
        const loser = answers.find((one) => one.status !== 303);
        strict_1.default.equal(loser.status, 422, 'the second press was not refused');
        strict_1.default.match(loser.html, /changed since this was reviewed[^<]*Nothing was done\./u, 'the second press was not refused in words');
        strict_1.default.equal((await b.applied(staff_held_money_js_1.PAYMENT_LINE)).length, uses + 1);
        strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, shared.id)).balance, '0');
        strict_1.default.equal(await state(staff_held_money_js_1.HOLD, fourth.held.id), 'void');
        strict_1.default.equal((await b.header(staff_held_money_js_1.RECEIPT, receipt.id)).balance, balance);
        await b.agree();
    }, { drafts: true, initial: (0, staff_credit_lines_js_1.billInitial)('payment'), sticky: () => together });
});
