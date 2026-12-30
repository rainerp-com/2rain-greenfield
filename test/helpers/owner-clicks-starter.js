"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ownList = exports.STARTER_STEPS = void 0;
exports.starterStates = starterStates;
exports.installStarterStep = installStarterStep;
exports.assertStates = assertStates;
const strict_1 = __importDefault(require("node:assert/strict"));
const owner_clicks_designs_js_1 = require("./owner-clicks-designs.js");
exports.STARTER_STEPS = [
    {
        name: 'Purchase orders',
        title: 'Purchase orders: new record type and 6 more changes',
    },
    {
        name: 'Goods receipts',
        title: 'Goods receipts: new record type and 9 more changes',
    },
    {
        name: 'Supplier bills',
        title: 'Supplier bills: new record type and 8 more changes',
    },
    {
        name: 'Supplier payments',
        title: 'Supplier payments and Supplier payment uses: new record types and 7 more changes',
    },
    {
        name: 'Sales orders',
        title: 'Sales orders and Customer invoices: new record types and 13 more changes',
    },
    {
        // The last step under the owner's own names.
        name: 'Money received',
        title: 'Money received and Customer payment uses: new record types and 7 more changes',
        rename: { 'Record type name': 'Money received', 'Number prefix': 'MR' },
    },
];
/** The panel's steps as shown: each name with its state. */
async function starterStates(page) {
    const steps = await page
        .locator('main [data-starter-step]')
        .evaluateAll((lines) => lines.map((line) => [
        line.querySelector('strong')?.textContent ?? '',
        line.getAttribute('data-starter-state') ?? '',
    ]));
    return steps;
}
/** One step: previewed as offered (or renamed), saved, sent, approved, live. */
async function installStarterStep(o, page, step, onSent) {
    await (0, owner_clicks_designs_js_1.openBuilder)(o);
    const form = () => o.form('Preview step');
    for (const [label, value] of Object.entries(step.rename ?? {}))
        await o.fill(label, value, form());
    await o.press('Preview step');
    await (0, owner_clicks_designs_js_1.saveAndSend)(o, step.name, step.title);
    await onSent?.();
    await (0, owner_clicks_designs_js_1.openDecisionsFromCustomize)(o, step.title);
    await (0, owner_clicks_designs_js_1.approveOnDecisions)(page, step.title, true);
    await (0, owner_clicks_designs_js_1.waitUntilLive)(o, step.title, step.name);
}
/** The step's own list in the menu, beside a built-in one of that name. */
const ownList = (o, name) => o.sidebar(name, 'custom_' + name.toLowerCase().replaceAll(' ', '_'));
exports.ownList = ownList;
function assertStates(shown, live, next) {
    strict_1.default.deepEqual(shown.map(([, state]) => state).slice(0, live + 1), [...Array.from({ length: live }, () => 'live'), next], 'the panel shows ' + JSON.stringify(shown));
}
