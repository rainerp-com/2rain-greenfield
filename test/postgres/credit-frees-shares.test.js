"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-595 (estimate 150 s)
/**
 * CREDIT-FREES-1: 40 % of a phase of 10,000.00 with a deposit of 1,000.00 takes
 * 400.00 of the deposit. Credited whole and billed again, the button proposes
 * the 400.00 a second time and says where it was used before.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_credit_lines_js_1 = require("../helpers/staff-credit-lines.js");
const staff_held_money_js_1 = require("../helpers/staff-held-money.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const shares_setup_js_1 = require("../helpers/shares-setup.js");
const NS = 'northstar.app:';
(0, node_test_1.default)('a share with a deposit, credited whole and billed again', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.passkeyPlanningSession)(f);
        const model = await session.active();
        const c = await (0, staff_credit_lines_js_1.creditBench)(f, session, model.permissions);
        const { b, customer } = c;
        const project = await b.create(shares_setup_js_1.PROJECT, { name: 'Hall', currency: 'CAD' }, { customer });
        const phase = await b.create(shares_setup_js_1.PHASE, { line_number: '1', phase: 'Frame', agreed: '10000', deposit: '1000' }, { parent: project });
        const press = async () => {
            const { capabilityResult } = await b.invoke(await b.request(`${shares_setup_js_1.PROJECT}_customer_bill_generate`, {
                recordId: project,
                expectedRevision: 1,
                shares: [{ lineId: phase, upTo: '40' }],
            }));
            const made = capabilityResult;
            await b.invoke(await b.request(`${staff_held_money_js_1.BILL}_update`, {
                recordId: made.documentId,
                expectedRevision: (await b.header(staff_held_money_js_1.BILL, made.documentId)).revision,
                patch: {
                    [`${NS}field.${staff_held_money_js_1.BILL}_document_date`]: b.terms.document_date,
                },
            }));
            return made;
        };
        const lineOf = async (bill) => (await f.pool.query(`SELECT line_id::text AS id, share_deposit_minor::text AS deposit
               FROM platform.open_item_supplied_lines WHERE item_id = $1`, [bill])).rows[0];
        const first = await press();
        strict_1.default.doesNotMatch(JSON.stringify(first.notes ?? []), /belonged to/u);
        await b.issue(staff_held_money_js_1.BILL, first.documentId);
        const receipt = await b.receive(customer, '1000');
        await b.apply(receipt.id, first.documentId, '400');
        strict_1.default.equal((await b.header(staff_held_money_js_1.RECEIPT, receipt.id)).balance, '600');
        const line = await lineOf(first.documentId);
        const credit = await c.credit({ id: first.documentId }, [
            [line.id, '4000'],
        ]);
        const reviewed = await b.entry.run({}, (view) => b.operationGateway.prepareIssueConfirmation(view, `${NS}operation.${staff_held_money_js_1.CREDIT}_action_issue`, credit, f.company, undefined, undefined, true, undefined, 'bill'));
        await c.confirm(reviewed);
        const again = await press();
        strict_1.default.notEqual(again.documentId, first.documentId);
        strict_1.default.equal((await lineOf(again.documentId)).deposit, '40000');
        // Both could take 400.00 of the 1,000.00: so the person is told.
        strict_1.default.match(JSON.stringify(again.notes), /400\.00 of the deposit belonged to .+, which was credited and is billed again here\. If it was taken off that bill, it is the customer’s credit now: use that credit on this bill, and do not take it from the deposit a second time\./u, 'the deposit was proposed twice without a word');
        strict_1.default.equal((await b.header(staff_held_money_js_1.RECEIPT, receipt.id)).balance, '600');
    }, { drafts: true, initial: (0, shares_setup_js_1.sharesInitial)() });
});
