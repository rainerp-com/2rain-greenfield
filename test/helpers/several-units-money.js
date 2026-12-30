"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.unitMoney = unitMoney;
/**
 * SEVERAL-UNITS-1, S40 on PostgreSQL: the money of one order with two units.
 * One press on the order drafts every unit that is due, and names the rest.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const several_units_js_1 = require("./several-units.js");
async function unitMoney(t, w) {
    const s = await (0, several_units_js_1.severalUnits)(w, '3', undefined, '-M');
    const [p1, p2, p3] = s.pumps;
    const one = await s.order(await w.party('Alder'));
    const a = await one.unit('2027-06-01T09:00', '2027-06-04T09:00');
    const b = await one.unit('2027-06-01T09:00', '2027-06-06T09:00');
    await w.publish(several_units_js_1.UNIT, a.line, several_units_js_1.RULE, {
        day: '90',
        week: '500',
        fourWeek: '1500',
    });
    // Agreed by nobody yet: in no stage that is billed.
    const c = await one.unit('2027-06-01T09:00', '2027-06-06T09:00');
    const billed = async (line) => (await w.charges(line, several_units_js_1.INVOICE)).map((c) => [c.cents, c.invoice]);
    const cents = async (line) => (await billed(line)).map(([amount]) => amount);
    await w.clock('2027-05-31T09:00');
    await one.move('agree');
    for (const [unit, pump] of [
        [a, p1],
        [b, p2],
    ]) {
        await unit.move('agree');
        await unit.hold(pump);
        await unit.confirm();
    }
    await w.clock('2027-06-01T09:00');
    await a.out();
    await b.out();
    await t.test('A is back after 3 days: 270.00, B stays out', async () => {
        await w.clock('2027-06-04T09:00');
        await a.back();
        strict_1.default.equal(await s.pieces(), '2/1');
        for (const press of ['once', 'twice']) {
            strict_1.default.equal(await w.generate(several_units_js_1.ORDER, one.id), 'succeeded', press);
            strict_1.default.deepEqual(await cents(a.line), ['27000'], press);
        }
        strict_1.default.deepEqual(await billed(b.line), []);
    });
    await t.test('B, exchanged on the way, after 5 days: 450.00', async () => {
        await b.exchange(p3);
        await w.clock('2027-06-06T09:00');
        await b.back();
        strict_1.default.equal(await s.pieces(), '3/0');
        strict_1.default.match(await s.closing(one.id), /^Not billed yet: CAD 450\.00 before tax \(Unit 2, P-2, then P-3\)\. Generate charges first, or after this\./u);
        const asked = await s.closingPage(one.id);
        strict_1.default.equal(asked.match(/Not billed yet/gu)?.length, 1, asked);
        strict_1.default.match(await s.preview(one.id), /Left out: Unit 3\. .*(?:Agreed|agreed)/u);
        strict_1.default.equal(await w.generate(several_units_js_1.ORDER, one.id), 'succeeded');
        strict_1.default.deepEqual(await cents(b.line), ['45000']);
        strict_1.default.deepEqual(await cents(c.line), []);
    });
    await t.test('both stand on one draft of 720.00', async () => {
        const lines = [...(await billed(a.line)), ...(await billed(b.line))];
        strict_1.default.equal(lines.reduce((sum, [amount]) => sum + Number(amount), 0), 72000);
        strict_1.default.equal(new Set(lines.map(([, invoice]) => invoice)).size, 1, 'the units of one order stand on more than one draft');
    });
    await t.test('issued, voided and billed again: once each', async () => {
        const [[, invoice]] = (await billed(a.line));
        strict_1.default.equal(await w.issue(several_units_js_1.INVOICE, invoice, '2027-06-06'), 'succeeded');
        strict_1.default.equal(await w.voided(several_units_js_1.INVOICE, invoice), 'succeeded');
        for (const [line, amount] of [
            [a.line, '27000'],
            [b.line, '45000'],
        ]) {
            strict_1.default.equal(await w.generate(several_units_js_1.ORDER, one.id), 'succeeded');
            strict_1.default.deepEqual(await cents(line), [amount]);
        }
        // Issued again, the order closes: nothing is asked twice, or for nothing.
        const [[, again]] = (await billed(a.line));
        strict_1.default.equal(await w.issue(several_units_js_1.INVOICE, again, '2027-06-06'), 'succeeded');
        const asked = await s.closingPage(one.id);
        strict_1.default.doesNotMatch(asked, /Not billed yet/u);
        strict_1.default.ok((asked.match(/stays? billed/gu)?.length ?? 0) <= 1, asked);
        await one.move('close');
        strict_1.default.equal(await w.state(several_units_js_1.ORDER, one.id), 'closed');
    });
}
