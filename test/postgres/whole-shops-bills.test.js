"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-291 (estimate 110 s)
/**
 * WHOLE-SHOPS-1, the bill of its repair job alone, on PostgreSQL: a quote is
 * billed only at the stages its owner chose, and then with its own amounts.
 * `whole-shop-appliance.test.ts` runs the same job by clicking; it is too long
 * to run twice for a control, so the controls stand on this file.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const time_billing_fixture_js_1 = require("../helpers/time-billing-fixture.js");
const time_billing_world_js_1 = require("../helpers/time-billing-world.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const QUOTE = 'custom_quotes';
const PRESS = `${QUOTE}_customer_bill_generate`;
const entity = (local) => `${agent_world_js_1.NS}:entity.${local}`;
/** Quotes with priced lines, billed once the owner's stage Open is reached. */
const release = () => (0, time_billing_fixture_js_1.releaseOf)((0, time_billing_fixture_js_1.timeBillingAuthored)(time_billing_fixture_js_1.BEFORE_BUTTONS, [
    (now) => (0, index_js_1.draftLinkedDocument)(now, entity('location'), 'Quotes', 'exactDecimal', {
        linesLabel: 'Quote lines',
        valueLabel: 'Quantity',
        columns: [{ label: 'Charge', format: 'money' }],
        headerReference: { label: 'Customer', target: entity('party') },
        reference: { label: 'Product', target: entity('item') },
        stock: 'demandAndTake',
    }),
    (now) => {
        const [target] = (0, index_js_1.lineBillingTargets)(now).filter(({ source, document }) => source === entity(QUOTE) && document === entity(time_billing_fixture_js_1.BILL));
        return (0, index_js_1.draftLineBilling)([target], (0, index_js_1.lineBillingKey)(target), 'Bill lines', {}, undefined, [`${agent_world_js_1.NS}:state.${QUOTE}_open`]).member;
    },
]).authored);
let shared;
const shop = () => (shared ??= open());
async function open() {
    const s = await (0, time_billing_world_js_1.timeBillingWorld)('whole-shops-bills', release());
    const quote = async (name) => {
        const recordId = await s.made(QUOTE, { name, currency: 'CAD' }, { customer: s.customer, location: s.location });
        for (const [at, charge] of ['85', '95', '120', '0'].entries())
            await s.made(`${QUOTE}_lines`, {
                line_number: String(at + 1),
                description: `Line ${String(at + 1)}`,
                quantity: '1',
                charge,
            }, { parent: recordId, product: s.product });
        return recordId;
    };
    return { s, quote };
}
(0, node_test_1.default)('a quote nobody accepted is not billed', async () => {
    const { s, quote } = await shop();
    const recordId = await quote('Quote 1');
    strict_1.default.match(await (0, time_clock_world_js_1.outcome)(s.press(QUOTE, recordId, s.w.ben, PRESS)), /Quote 1 is Draft; bill it once it is Open\./u, 'a quote nobody accepted was billed');
});
(0, node_test_1.default)('the invoice of an accepted quote carries the amounts of its lines', async () => {
    const { s, quote } = await shop();
    const recordId = await quote('Quote 2');
    await s.move(QUOTE, recordId, 'open');
    const pressed = await s.press(QUOTE, recordId, s.w.ben, PRESS);
    strict_1.default.deepEqual((await s.lines(pressed.documentId)).map(([, amount]) => Number(amount)), [85, 95, 120], 'the invoice is not 85.00 + 95.00 + 120.00 + 0.00');
});
