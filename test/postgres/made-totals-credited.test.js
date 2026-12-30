"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-396 (estimate 170 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_credit_lines_js_1 = require("../helpers/staff-credit-lines.js");
const staff_held_money_js_1 = require("../helpers/staff-held-money.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const shares_setup_js_1 = require("../helpers/shares-setup.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
/** The amount agreed, what was billed of it so far, and what is left. */
const agreed = {
    name: 'Projects say what was agreed',
    draft: () => (0, three_in_one_setup_js_1.set)([
        {
            kind: 'addField',
            entity: (0, three_in_one_setup_js_1.entity)(shares_setup_js_1.PROJECT),
            field: {
                label: 'Agreed in all',
                type: 'money',
                currency: { kind: 'stored', fieldLabel: 'Currency' },
            },
        },
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: (0, three_in_one_setup_js_1.entity)(shares_setup_js_1.PROJECT),
            value: { kind: 'createOnly', fieldId: (0, three_in_one_setup_js_1.field)(`${shares_setup_js_1.PROJECT}_currency`) },
        },
    ]),
};
const totals = {
    name: 'Projects show what was billed so far',
    draft: (authored) => {
        const change = (0, index_js_2.draftMadeTotal)((0, index_js_2.madeTotalOffers)((0, index_js_1.normalizeApplicationPackage)(authored)), {
            entityId: (0, three_in_one_setup_js_1.entity)(shares_setup_js_1.PROJECT),
            madeEntityId: (0, three_in_one_setup_js_1.entity)(staff_held_money_js_1.BILL),
            measure: 'amount',
            label: 'Invoiced up to now',
            leftOf: 'Agreed in all',
            leftLabel: 'Open of it',
        });
        strict_1.default.ok(change, 'the total of what its button billed is not offered');
        return change;
    },
};
// MADE-PLAN-1, part 3: 1,000.00 agreed, 60 % of it billed and issued. A credit
// note of 100.00 takes its part off once it is issued, and gives it back when
// it is voided; what is left follows each time.
(0, node_test_1.default)('what was billed so far less what issued credit notes took back', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.passkeyPlanningSession)(f);
        const model = await session.active();
        const c = await (0, staff_credit_lines_js_1.creditBench)(f, session, model.permissions);
        const { b, customer } = c;
        const project = await b.create(shares_setup_js_1.PROJECT, { name: 'Hall', currency: 'CAD', agreed_in_all: '1000' }, { customer });
        const phase = await b.create(shares_setup_js_1.PHASE, { line_number: '1', phase: 'Frame', agreed: '1000', deposit: '0' }, { parent: project });
        const said = async () => {
            const text = (0, visible_text_js_1.visibleText)(await b.page(shares_setup_js_1.PROJECT, project));
            return ['Invoiced up to now', 'Open of it'].map((label) => {
                const at = text.indexOf(label);
                const near = at < 0 ? text.slice(-1500) : text.slice(at, at + 200);
                const amount = /^\s*(?:CAD\s*(-?[\d,]+\.\d\d)|(-?[\d,]+\.\d\d)\s*CAD)/u.exec(at < 0 ? '' : near.slice(label.length));
                return amount === null
                    ? `no ${label} in: ${near}`
                    : `${amount[1] ?? amount[2]} CAD`;
            });
        };
        strict_1.default.deepEqual(await said(), ['0.00 CAD', '1,000.00 CAD']);
        const { capabilityResult } = await b.invoke(await b.request(`${shares_setup_js_1.PROJECT}_customer_bill_generate`, {
            recordId: project,
            expectedRevision: 1,
            shares: [{ lineId: phase, upTo: '60' }],
        }));
        const { documentId: bill } = capabilityResult;
        await b.invoke(await b.request(`${staff_held_money_js_1.BILL}_update`, {
            recordId: bill,
            expectedRevision: (await b.header(staff_held_money_js_1.BILL, bill)).revision,
            patch: {
                [`northstar.app:field.${staff_held_money_js_1.BILL}_document_date`]: b.terms.document_date,
            },
        }));
        strict_1.default.deepEqual(await said(), ['0.00 CAD', '1,000.00 CAD'], 'a draft bill counts as billed');
        await b.issue(staff_held_money_js_1.BILL, bill);
        strict_1.default.deepEqual(await said(), ['600.00 CAD', '400.00 CAD']);
        const { rows } = await f.pool.query('SELECT line_id::text AS id FROM platform.open_item_supplied_lines WHERE item_id = $1 AND released_at IS NULL', [bill]);
        const note = await c.credit({ id: bill }, [[rows[0].id, '100']]);
        strict_1.default.deepEqual(await said(), ['600.00 CAD', '400.00 CAD'], 'a draft credit note takes something off');
        await b.issue(staff_held_money_js_1.CREDIT, note);
        strict_1.default.deepEqual(await said(), ['500.00 CAD', '500.00 CAD'], 'an issued credit note takes nothing off');
        // It is used on its bill by itself; what is used cannot be voided.
        await c.release(note);
        strict_1.default.deepEqual(await said(), ['500.00 CAD', '500.00 CAD']);
        await c.voided(staff_held_money_js_1.CREDIT, note);
        strict_1.default.deepEqual(await said(), ['600.00 CAD', '400.00 CAD'], 'a voided credit note still takes something off');
        await c.voided(staff_held_money_js_1.BILL, bill);
        strict_1.default.deepEqual(await said(), ['0.00 CAD', '1,000.00 CAD'], 'a voided bill still counts as billed');
    }, { drafts: true, initial: (0, shares_setup_js_1.sharesInitial)([agreed, totals]) });
});
