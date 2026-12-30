"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.rentAgain = rentAgain;
exports.creditedWhole = creditedWhole;
exports.creditedInPart = creditedInPart;
exports.creditVoided = creditVoided;
exports.atOnce = atOnce;
exports.paidBefore = paidBefore;
exports.twoCredits = twoCredits;
/**
 * CREDIT-FREES-1, PROOF-2 HIRE S38 and beside it: rent of 270.00 for three days
 * is billed, issued, credited and billed again, in the company of
 * `proof2-hire-money.ts`.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const credit_frees_world_js_1 = require("./credit-frees-world.js");
const proof2_hire_parts_js_1 = require("./proof2-hire-parts.js");
const JUNE = '2027-06-01T09:00';
const said = (run) => run.then(() => 'done', (error) => error.sentence ?? error.message);
function rentAgain(m) {
    const { w, h, alder } = m;
    const { issued } = (0, credit_frees_world_js_1.answering)(w.app.runtime, proof2_hire_parts_js_1.CREDIT);
    /** Three days out and back, billed 270.00 and issued. */
    const rented = async () => {
        const one = await m.kinded(alder, 'Small', JUNE, 3);
        await one.book();
        await one.out();
        await one.back((0, proof2_hire_parts_js_1.later)(JUNE, 3));
        await h.billed(one, ['270.00']);
        await w.clock('2027-06-04T20:00');
        const invoice = await one.issue('2027-06-04');
        return { one, invoice };
    };
    const credit = async (invoice, amount, answer, day = '2027-06-05') => {
        await w.clock(`${day}T20:00`);
        const [line] = await w.linesOf(proof2_hire_parts_js_1.INVOICE, invoice);
        const id = await w.create(proof2_hire_parts_js_1.CREDIT, { name: 'Wrong', currency: 'CAD', document_date: day }, { customer: alder, invoice });
        await w.create(`${proof2_hire_parts_js_1.CREDIT}_lines`, { line_number: '1', amount: String(Number(amount)) }, { parent: id, invoice_line: line.recordId });
        return { id, words: await issued(id, answer) };
    };
    const use = (id, invoice, amount) => m.use('custom_credit_uses', proof2_hire_parts_js_1.CREDIT, id, invoice, amount);
    const voidCredit = async (id) => said(w.press(`${proof2_hire_parts_js_1.CREDIT}_action_void`, await w.onRecord(proof2_hire_parts_js_1.CREDIT, id, {})));
    return { m, w, h, rented, credit, use, voidCredit };
}
/** S38: 270.00 credited whole; one press drafts 270.00 again, once. */
async function creditedWhole({ m, w, h, rented, credit, use }) {
    const { one, invoice } = await rented();
    const { id } = await credit(invoice, '270.00', 'bill');
    strict_1.default.equal(await use(id, invoice, '270.00'), 'succeeded');
    strict_1.default.equal(await m.balance(proof2_hire_parts_js_1.INVOICE, invoice), '0.00');
    strict_1.default.deepEqual(await one.amounts(), [], 'the days still count as billed');
    await h.billed(one, ['270.00']);
    const again = await (w.clock('2027-06-06T20:00'), one.issue('2027-06-06'));
    strict_1.default.notEqual(again, invoice);
    strict_1.default.equal(await m.balance(proof2_hire_parts_js_1.INVOICE, again), '270.00');
    // Nothing more is billed, and the credit cannot be voided any more.
    await h.billed(one, ['270.00']);
}
/** 60.00 of 270.00: a price too high frees nothing. */
async function creditedInPart({ m, h, rented, credit, use }) {
    const { one, invoice } = await rented();
    const { id, words: read } = await credit(invoice, '60.00', 'ask');
    strict_1.default.match(read, /Only a credit of all of a line can say/u);
    strict_1.default.equal(await use(id, invoice, '60.00'), 'succeeded');
    strict_1.default.equal(await m.balance(proof2_hire_parts_js_1.INVOICE, invoice), '210.00');
    await h.billed(one, ['270.00']);
}
/** The credit is voided: before and after the days are billed again. */
async function creditVoided({ w, h, rented, credit, voidCredit }) {
    const { one, invoice } = await rented();
    const first = await credit(invoice, '270.00', 'bill');
    strict_1.default.equal(await voidCredit(first.id), 'done');
    await h.billed(one, ['270.00']);
    strict_1.default.equal((await w.charges(one.id))[0].invoice, invoice);
    const second = await credit(invoice, '270.00', 'bill');
    await h.billed(one, ['270.00']);
    strict_1.default.match(await voidCredit(second.id), /creditVoidBilledAgain/u);
    const again = await (w.clock('2027-06-06T20:00'), one.issue('2027-06-06'));
    strict_1.default.match(await voidCredit(second.id), /is billed on issued .+, so it would be billed twice/u);
    strict_1.default.equal(await w.voided(proof2_hire_parts_js_1.INVOICE, again), 'succeeded');
    strict_1.default.equal(await voidCredit(second.id), 'done');
    await h.billed(one, ['270.00']);
    strict_1.default.deepEqual((await w.charges(one.id)).map((c) => c.invoice), [invoice]);
}
/** Generate and the void of the credit at the same moment. */
async function atOnce({ rented, credit, voidCredit }) {
    for (let k = 0; k < 4; k += 1) {
        const { one, invoice } = await rented();
        const { id } = await credit(invoice, '270.00', 'bill');
        await Promise.allSettled([one.generate(), voidCredit(id)]);
        strict_1.default.deepEqual(await one.amounts(), ['270.00'], 'the days stand twice');
    }
    // And two people press Generate at once.
    const { one, invoice } = await rented();
    await credit(invoice, '270.00', 'bill');
    await Promise.allSettled([one.generate(), one.generate()]);
    strict_1.default.deepEqual(await one.amounts(), ['270.00'], 'the days stand twice');
}
/** A payment on the credited invoice stays the customer's. */
async function paidBefore({ m, w, h, rented, credit, use }) {
    const { one, invoice } = await rented();
    const payment = await m.paid(m.alder, '270', '2027-06-04');
    strict_1.default.equal(await m.use('custom_payment_uses', 'custom_hire_payments', payment, invoice, '270'), 'succeeded');
    const { id } = await credit(invoice, '270.00', 'bill');
    strict_1.default.equal(await m.balance(proof2_hire_parts_js_1.INVOICE, invoice), '0.00');
    await h.billed(one, ['270.00']);
    const again = await (w.clock('2027-06-06T20:00'), one.issue('2027-06-06'));
    strict_1.default.equal(await use(id, again, '270.00'), 'succeeded');
    strict_1.default.equal(await m.balance(proof2_hire_parts_js_1.INVOICE, again), '0.00');
    strict_1.default.equal(await m.balance(proof2_hire_parts_js_1.CREDIT, id), '0.00');
}
/** Two credits voided one after the other: the second is refused, or the same
 * three days would stand on two invoices, 540.00 for 270.00. */
async function twoCredits({ w, h, rented, credit, voidCredit }) {
    const { one, invoice } = await rented();
    const first = await credit(invoice, '270.00', 'bill');
    await h.billed(one, ['270.00']);
    await w.clock('2027-06-06T20:00');
    const again = await one.issue('2027-06-06');
    await w.clock('2027-06-07T20:00');
    const second = await credit(again, '270.00', 'bill', '2027-06-07');
    strict_1.default.deepEqual(await one.amounts(), []);
    strict_1.default.equal(await voidCredit(first.id), 'done');
    strict_1.default.match(await voidCredit(second.id), /is billed on issued .+, so it would be billed twice/u, 'the same days stand on two invoices');
    strict_1.default.deepEqual(await one.amounts(), ['270.00']);
}
