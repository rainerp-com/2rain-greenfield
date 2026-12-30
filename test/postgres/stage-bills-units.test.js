"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-622 (estimate 200 s)
/**
 * STAGE-BILLS-1 on PostgreSQL, an order with two pumps: 540.00 of rent was
 * drafted, then 200.00 was agreed for the whole hire. Never 740.00: neither the
 * rent beside the total, nor the rent alone, is issued.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const proof_world_js_1 = require("../helpers/proof-world.js");
const several_units_js_1 = require("../helpers/several-units.js");
const stage_bills_units_js_1 = require("../helpers/stage-bills-units.js");
/** The draft holds work that the total stands for (`supplied-line-words.ts`). */
const REFUSED = /openItem\.lineSourceChanged/u;
(0, node_test_1.default)('two units and one agreed total', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('stage-bills-units', stage_bills_units_js_1.UNITS_TOTAL_STEPS, async (w) => {
    const s = await (0, several_units_js_1.openOrders)(w);
    let made = 0;
    /** Two pumps for three days, back again: 540.00 on one draft. */
    const hired = async () => {
        // Stock is not recorded backwards: each order goes out after the last.
        const at = (day) => `2027-06-${String(day + 7 * made).padStart(2, '0')}T09:00`;
        const [out, back] = [at(2), at(5)];
        await w.clock(at(1));
        made += 1;
        const one = await s.ordered([out, back], [out, back]);
        if (made === 1)
            await s.prices(one.units[0].line);
        await w.clock(out);
        for (const unit of one.units)
            await unit.out();
        await w.clock(back);
        for (const unit of one.units)
            await unit.back();
        strict_1.default.equal(await s.generate(one.id), 'succeeded');
        const [draft, ...more] = await s.invoicesOf(...one.units.map(({ line }) => line));
        strict_1.default.equal(more.length, 0);
        return { ...one, draft: draft, day: back.slice(0, 10) };
    };
    const agree = (order) => w.create(stage_bills_units_js_1.EXTRA, {
        line_number: '1',
        what: 'The whole hire',
        kind: stage_bills_units_js_1.TOTAL,
        charge: '200',
    }, { parent: order });
    const issue = (one) => w.issue(several_units_js_1.INVOICE, one.draft, one.day);
    const amounts = async (invoice) => (await s.said(invoice)).map((one) => one.split(' = ').at(-1)).sort();
    await t.test('the rent alone is not issued any more', async () => {
        const one = await hired();
        await agree(one.id);
        strict_1.default.deepEqual(await amounts(one.draft), ['270.00', '270.00']);
        strict_1.default.match(await issue(one), REFUSED);
    });
    await t.test('nor beside the total on one draft', async () => {
        const one = await hired();
        await agree(one.id);
        await w.press(stage_bills_units_js_1.BILL_EXTRAS, await w.onRecord(several_units_js_1.ORDER, one.id));
        const lines = await amounts(one.draft);
        strict_1.default.deepEqual(lines, ['200.00', '270.00', '270.00']);
        strict_1.default.match(await issue(one), REFUSED);
        // The way out that the refusal names: remove the draft; the total is then
        // billed by itself, and Generate brings no rent back.
        for (const { recordId } of await w.linesOf(several_units_js_1.INVOICE, one.draft))
            await w.press(`${several_units_js_1.INVOICE}_lines_archive`, await w.onRecord(`${several_units_js_1.INVOICE}_lines`, recordId));
        await w.press(`${several_units_js_1.INVOICE}_archive`, await w.onRecord(several_units_js_1.INVOICE, one.draft));
        strict_1.default.notEqual(await s.generate(one.id), 'succeeded');
        const done = await w.press(stage_bills_units_js_1.BILL_EXTRAS, await w.onRecord(several_units_js_1.ORDER, one.id));
        const { documentId } = done.capabilityResult;
        strict_1.default.notEqual(documentId, one.draft);
        strict_1.default.deepEqual(await amounts(documentId), ['200.00']);
        strict_1.default.equal(await issue({ ...one, draft: documentId }), 'succeeded');
    });
    await t.test('an order without one is billed as before', async () => {
        const one = await hired();
        strict_1.default.equal(await issue(one), 'succeeded');
        strict_1.default.deepEqual(await amounts(one.draft), ['270.00', '270.00']);
        strict_1.default.equal((await s.cents(one.units[0].line)).length, 1);
    });
}));
