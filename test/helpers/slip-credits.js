"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.slipCreditInitial = void 0;
exports.slipCredits = slipCredits;
/**
 * RETURN-CREDIT-1: orders of 10 at 5.00 billed by slip, the first bill for 7
 * and the second for the rest, and what is done with them in a test.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const return_credit_world_js_1 = require("./return-credit-world.js");
const staff_held_money_js_1 = require("./staff-held-money.js");
const slipCreditInitial = (paid = false, last = []) => (0, return_credit_world_js_1.returnCreditInitial)({
    columns: [
        { label: 'Charge', format: 'money' },
        { label: 'Unit price', format: 'money' },
    ],
    invoice: {
        label: 'Customer bill',
        amountLabel: 'Charge',
        priceLabel: 'Unit price',
        prefix: 'CB',
    },
}, false, [], paid, last);
exports.slipCreditInitial = slipCreditInitial;
async function slipCredits(w, sku) {
    const { b } = w;
    const kit = await w.item(sku, '500');
    const uses = new Map();
    const used = async () => (await b.applied(staff_held_money_js_1.CREDIT_LINE)).map((u) => u.id);
    /** Issued, and what of the invoice it was used on is remembered. */
    const issued = async (id) => {
        const before = await used();
        const { number } = await b.issue(staff_held_money_js_1.CREDIT, id);
        uses.set(id, (await used()).find((one) => !before.includes(one)));
        return { id, number: number };
    };
    const voided = async ({ id }) => {
        await w.release(id, (await used()).filter((one) => one !== uses.get(id)));
        await w.voided(staff_held_money_js_1.CREDIT, id);
    };
    const given = async (bill, amount, quantity = null) => {
        const id = await w.credit(bill, [[bill.lines[0], amount]]);
        if (quantity !== null)
            await w.changeCredit(id, { quantity, amount });
        return issued(id);
    };
    /** 10 ordered at 5.00: 7 (`start`) on slip 1 and CB-1, 3 (`rest`) on slip 2
     * and CB-2. */
    const sold = async (name, rest = '3', start = '7') => {
        const order = await w.order(name, [
            kit,
            '10',
            { charge: '50', unit_price: '5' },
        ]);
        const line = order.lines[0];
        const take = (quantity) => w.ship(order.id, { quantities: [{ lineId: line, quantity }] });
        const slips = [await take(start)];
        const bills = [await w.billed(order.id)];
        slips.push(await take(rest));
        bills.push(await w.billed(order.id));
        const [first, second] = await Promise.all(bills.map(async (bill) => ({
            ...bill,
            number: (await b.header(staff_held_money_js_1.BILL, bill.id)).number,
        })));
        return {
            id: order.id,
            take,
            first: first,
            second: second,
            back: (slip, quantity) => w.back(order.id, slips[slip], [[line, quantity]]),
            owed: async () => [
                (await b.header(staff_held_money_js_1.BILL, first.id)).balance,
                (await b.header(staff_held_money_js_1.BILL, second.id)).balance,
            ],
        };
    };
    const page = async (order) => {
        const [offer] = await w.offers({
            entityId: `northstar.app:entity.${staff_held_money_js_1.ORDER}`,
            recordId: order.id,
        });
        strict_1.default.ok(offer, 'the page says nothing');
        return offer.notes.join('\n');
    };
    const summary = async (order) => {
        const shown = await w.preview(order.id);
        strict_1.default.equal(shown?.kind, 'preview', JSON.stringify(shown));
        return shown.summary;
    };
    /** The open drafts for the bills of this order, of no other. */
    const draftsOf = async (order) => (await w.credits()).filter((c) => c.state === 'draft' &&
        [order.first.id, order.second.id].includes(c.invoice));
    /** The one draft the button makes, checked, reviewed and issued. */
    const credited = async (order, bill, quantity, amount, review) => {
        await w.done(w.draftCredit(order.id));
        const drafts = await draftsOf(order);
        strict_1.default.deepEqual(drafts.map((c) => [
            c.invoice,
            ...c.lines.map((l) => [l.quantity, l.amount]),
        ]), [[bill.id, [quantity, amount]]]);
        const shown = (await w.review(drafts[0].id)).review.summary;
        if (review !== undefined)
            strict_1.default.ok(shown.includes(review), `the review of a draft that is too low does not say so: ${shown}`);
        else
            strict_1.default.doesNotMatch(shown, /cannot be credited on/u);
        return issued(drafts[0].id);
    };
    const press = async (order) => {
        let said = '';
        await strict_1.default.rejects(w.billed(order.id, false), (error) => {
            said = error.message;
            return true;
        });
        return said;
    };
    return {
        issued,
        voided,
        given,
        sold,
        page,
        summary,
        credited,
        draftsOf,
        press,
        used,
        uses,
    };
}
