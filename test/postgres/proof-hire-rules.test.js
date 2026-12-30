"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-87 (estimate 580 s)
/**
 * PROOF-1, SCENARIOS-HIRE.md S14, S28, S29 and S43 with the rules an owner
 * adds in Customize: a hire ends after it starts, a damaged pump has a note,
 * a check and a closing have their readings, a customer on hold gets no hire.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const proof_hire_stock_js_1 = require("../helpers/proof-hire-stock.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const d = (n) => `2027-06-${String(n).padStart(2, '0')}T09:00`;
const HOLD = `${proof_world_js_1.N}field.custom_party_on_hold`;
(0, node_test_1.default)("hires with the owner's own rules", { timeout: 900_000 }, async (t) => {
    await (0, proof_world_js_1.withProofWorld)('proof-hire-rules', proof_hire_stock_js_1.RULE_STEPS, async (w) => {
        await w.books();
        const alder = await w.party('Alder');
        const cedar = await w.party('Cedar');
        await w.clock('2027-05-20T09:00');
        const y = await (0, proof_hire_stock_js_1.stocked)(w);
        /** The customer's "On hold" box, answered. */
        const onHold = async (party, held) => w.press('party_update', {
            ...(await w.onRecord('party', party)),
            patch: { [HOLD]: held },
        });
        const checks = () => w.world.list(`${proof_world_js_1.N}query.${proof_hire_stock_js_1.CHECK}_list`);
        await t.test('S43 a customer whose box was never answered is not on hold', async () => {
            const hire = await y.hire(alder, d(1), d(4));
            await hire.move('agree');
            // Nothing was written for them: the box is still not answered.
            const { values } = await w.world.read('party', alder);
            strict_1.default.equal(values[HOLD] ?? null, null);
        });
        await t.test('S43 a customer on hold, and off hold again', async () => {
            await onHold(cedar, true);
            const hire = await y.hire(cedar, d(1), d(4));
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(hire.move('agree')), /This customer is on hold\./u);
            strict_1.default.equal(await w.state(proof_hire_stock_js_1.HIRE, hire.id), 'draft');
            await onHold(cedar, false);
            await hire.move('agree');
        });
        await t.test('S14 a hire does not end before it starts', async () => {
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(y.hire(alder, d(5), d(4))), /A hire ends after it starts\./u);
        });
        await t.test('S28 and S29 a note and the readings are asked', async () => {
            const hire = await y.booked(alder, y.p1, d(6), d(8));
            await w.clock(d(6));
            await hire.out();
            await w.clock(d(8));
            await hire.back();
            const [check, ...more] = await checks();
            strict_1.default.ok(check && !more.length);
            const damaged = () => w.move(proof_hire_stock_js_1.CHECK, check.recordId, 'damaged');
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(damaged()), /Write down what is damaged, and the hours on the meter or why there are none\./u);
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(w.move(proof_hire_stock_js_1.CHECK, check.recordId, 'in_order')), /Type the hours on the meter, or why there are none\./u);
            strict_1.default.equal(await w.state(proof_hire_stock_js_1.PUMP, y.p1), 'in_check');
            await w.edit(proof_hire_stock_js_1.CHECK, check.recordId, {
                note: 'Seal torn',
                why_no_meter_reading: 'Broken display',
            });
            await damaged();
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(hire.move('close')), /Type the meter reading and the fuel level before closing\./u);
            await w.edit(proof_hire_stock_js_1.HIRE, hire.id, { meter_reading: '512', fuel_level: '60' });
            await hire.move('close');
            strict_1.default.equal(await w.state(proof_hire_stock_js_1.HIRE, hire.id), 'closed');
        });
    });
});
