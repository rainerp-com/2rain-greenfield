"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-388 (estimate 149 s)
/**
 * RETURN-CREDIT-1: a price entered with its discount beside it, as a person
 * types it: 7 at 40.00 less 10 %. The line works out 252.00, "Bill lines"
 * bills that, and what comes back is credited after the discount:
 * 2 are 72.00, 1 more is 36.00. Never 80.00 and 40.00.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const return_credit_world_js_1 = require("../helpers/return-credit-world.js");
const staff_held_money_js_1 = require("../helpers/staff-held-money.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const at = (name) => `northstar.app:field.${return_credit_world_js_1.LINES}_${name}`;
const initial = () => (0, return_credit_world_js_1.returnCreditInitial)({
    columns: [{ label: 'Unit price', format: 'money' }],
}, true, [
    {
        name: 'A charge that no person types',
        draft: () => ({
            kind: 'addField',
            entity: `northstar.app:entity.${return_credit_world_js_1.LINES}`,
            field: {
                label: 'Charge',
                type: 'money',
                currency: { kind: 'stored', fieldLabel: 'Currency' },
            },
        }),
    },
    {
        name: 'A currency that stays as it was made',
        draft: () => ({
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: `northstar.app:entity.${staff_held_money_js_1.ORDER}`,
            value: {
                kind: 'createOnly',
                fieldId: `northstar.app:field.${staff_held_money_js_1.ORDER}_currency`,
            },
        }),
    },
    {
        name: 'A discount beside the price',
        draft: () => ({
            kind: 'addField',
            entity: `northstar.app:entity.${return_credit_world_js_1.LINES}`,
            field: { label: 'Percent off', type: 'decimal', scale: 2 },
        }),
    },
    {
        name: 'The charge is the price less its discount',
        draft: () => ({
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: `northstar.app:entity.${return_credit_world_js_1.LINES}`,
            value: {
                kind: 'derived',
                fieldId: at('charge'),
                expression: {
                    kind: 'arithmetic',
                    operator: 'multiply',
                    left: { kind: 'field', fieldId: at('requested') },
                    right: { kind: 'field', fieldId: at('unit_price') },
                },
                pricing: { percentOffFieldId: at('percent_off') },
            },
        }),
    },
]);
(0, node_test_1.default)('a discount entered as a discount is credited with the goods', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.passkeyPlanningSession)(f);
        const w = await (0, return_credit_world_js_1.returnCreditBench)(f, session);
        const { b } = w;
        const kit = await w.item('KIT-6', '100');
        const order = await w.order('Discounted', [
            kit,
            '7',
            { unit_price: '40', percent_off: '10' },
        ]);
        const [line] = order.lines;
        const slip = await w.ship(order.id);
        const invoice = await w.billed(order.id);
        strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, invoice.id)).balance, '252');
        for (const [back, amount, owed] of [
            ['2', '72', '180'],
            ['1', '36', '144'],
        ]) {
            await w.back(order.id, slip, [[line, back]]);
            await w.done(w.draftCredit(order.id));
            const [draft] = (await w.credits()).filter((c) => c.state === 'draft');
            strict_1.default.deepEqual(draft.lines.map((l) => [l.quantity, l.amount]), [[back, amount]], 'the credit forgot the discount');
            await b.issue(staff_held_money_js_1.CREDIT, draft.id);
            strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, invoice.id)).balance, owed);
        }
    }, { drafts: true, initial: initial() });
});
