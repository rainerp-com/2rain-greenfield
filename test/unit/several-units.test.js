"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SEVERAL-UNITS-1: what an order with a unit on each line needs and does not
 * have. The first two were red before slice 1, in the words of the refusal;
 * the third says what waits for slice 3.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const several_units_steps_js_1 = require("../helpers/several-units-steps.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const compose = (steps) => (0, three_in_one_setup_js_1.tryStepsOn)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')), steps);
/** Every step goes through; otherwise the words of the refusal. */
const accepted = (steps) => {
    const made = compose(steps);
    strict_1.default.deepEqual(made.failed, []);
    return made.authored;
};
(0, node_test_1.default)('the price form prices a line; customer and currency are its record’s', () => {
    const authored = accepted([...several_units_steps_js_1.UNIT_STEPS, several_units_steps_js_1.price]);
    const plans = authored.billingPlans;
    const interval = plans.find((p) => p.bindings).bindings
        .agreedInterval;
    strict_1.default.deepEqual([
        interval.customerFieldId,
        interval.currencyFieldId,
        interval.startFieldId,
        interval.endFieldId,
    ], [
        (0, proof_names_js_1.relation)(`${several_units_steps_js_1.ORDER}_customer`),
        (0, proof_names_js_1.field)(`${several_units_steps_js_1.ORDER}_currency`),
        (0, proof_names_js_1.field)(`${several_units_steps_js_1.UNIT}_starts_at`),
        (0, proof_names_js_1.field)(`${several_units_steps_js_1.UNIT}_ends_at`),
    ]);
});
(0, node_test_1.default)('a rate plan bills the time a line’s unit was out', () => {
    accepted([...several_units_steps_js_1.UNIT_STEPS, several_units_steps_js_1.plan, several_units_steps_js_1.bound]);
});
// Slice 3 waits for the work on lost units (ruling 6 of the independent read).
(0, node_test_1.default)('until slice 3: units that are stock are not asked for by kind too', () => {
    const stock = several_units_steps_js_1.UNIT_STEPS.find((s) => !several_units_steps_js_1.NO_STOCK_STEPS.includes(s));
    const { failed } = compose([...several_units_steps_js_1.NO_STOCK_STEPS, ...several_units_steps_js_1.kinds, stock]);
    strict_1.default.deepEqual(failed.map(({ name }) => name), [stock.name]);
});
(0, node_test_1.default)('units that are no stock are asked for by kind and by name', () => {
    (0, three_in_one_setup_js_1.threeInOneInitial)([...several_units_steps_js_1.NO_STOCK_STEPS, ...several_units_steps_js_1.kinds]);
});
(0, node_test_1.default)('a line books, hands over, exchanges and moves stock as its record does', () => {
    const operations = accepted(several_units_steps_js_1.UNIT_STEPS).operations;
    const verbs = operations.flatMap((o) => {
        const b = o.booking;
        return b?.slotId === several_units_steps_js_1.SLOT ? [String(b.operation)] : [];
    });
    for (const verb of ['hold', 'confirm', 'cancel', 'start', 'return', 'swap'])
        strict_1.default.ok(verbs.includes(verb), `${verb}: ${verbs.join(', ')}`);
});
