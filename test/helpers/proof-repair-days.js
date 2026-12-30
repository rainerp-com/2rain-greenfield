"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.cancelling = exports.finishing = exports.threeCharges = exports.depositShares = exports.oneDraft = exports.thirds = exports.averages = exports.twoPress = exports.paidInvoice = exports.payRates = exports.hoseForgotten = exports.hoseBack = exports.chargeOnce = exports.visitUnbilled = exports.draftGrows = exports.newPrice = exports.newLine = exports.reopenedJob = exports.unpriced = void 0;
/**
 * PROOF-1, SCENARIOS-REPAIR.md: each scenario with its amounts, stock and
 * undo, one job each in one workshop. Amounts owed and stock are compared
 * with what they were before the scenario, so the order does not matter.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const proof_repair_js_1 = require("./proof-repair.js");
const three_in_one_js_1 = require("./three-in-one.js");
const by = (after, before) => (Number(after) - Number(before)).toFixed(2);
/** Pieces and value an item gained or lost since. */
async function shelfSince(day, item) {
    const [pieces, value] = (await day.shelf(item)).split(' / ');
    return async () => {
        const [now, worth] = (await day.shelf(item)).split(' / ');
        return `${String(Number(now) - Number(pieces))} / ${by(worth, value)}`;
    };
}
async function owedSince(day) {
    const before = await day.owed();
    return async () => by(await day.owed(), before);
}
/** S1 steps 1 to 3: 3 filters and 2:00, completed, billed and issued. */
async function billedOnce(shop, day, name) {
    const { o } = shop;
    const job = await day.job(name, [(0, proof_repair_js_1.FILTER)('3')]);
    const slip = await day.take(job);
    await day.clocked(job, 120);
    strict_1.default.deepEqual(await day.costs(job), { parts: '22.50', labour: '60.00' });
    await o.visit(job);
    await (0, three_in_one_js_1.move)(o, 'Complete');
    await day.bill(job);
    const invoice = await day.issue(job);
    strict_1.default.equal(invoice.total, '182.00');
    return { job, slip, invoice };
}
const reopened = async ({ o }, job) => {
    await o.visit(job);
    await (0, three_in_one_js_1.move)(o, 'Reopen');
};
const completed = async ({ o }, job) => {
    await o.visit(job);
    await (0, three_in_one_js_1.move)(o, 'Complete');
};
const raise = async ({ o }, day, job, needed, price) => day.edit(job, async () => {
    await o.fill('Line 1 needed', needed);
    await o.fill('Line 1 price', price);
    await o.fill('Line 1 charge', (Number(needed) * Number(price)).toFixed(2));
});
/** Runs first: this company has no price and no cost of an hour yet. */
const unpriced = async (shop, day) => {
    const { o } = shop;
    const job = await day.job('Unpriced', [(0, proof_repair_js_1.FILTER)('1')]);
    await day.clocked(job, 60, 6);
    await o.visit(job);
    // S25: an hour without a cost is told, never counted as 0.00.
    strict_1.default.match(await o.text(), /1 (?:time )?entr(?:y|ies)[^.]*no (?:pay )?rate/iu);
    await completed(shop, job);
    const said = await day.refusedBill(job, 'Bill time');
    strict_1.default.match(said, /Pilot owner|Ana Tech/u);
    strict_1.default.equal((await day.invoiced(job)).drafts, 0);
    await (0, proof_repair_js_1.sellHours)(o, '64');
    await day.bill(job);
    strict_1.default.equal((await day.invoiced(job)).draft, '64.00');
    // Undo: the draft away, and the hour can be billed again.
    await day.removeDraft(job);
    strict_1.default.equal((await day.invoiced(job)).drafts, 0);
    await day.bill(job);
    strict_1.default.equal((await day.invoiced(job)).draft, '64.00');
    await day.removeDraft(job);
    await (0, proof_repair_js_1.payHours)(o, job, '30');
    strict_1.default.equal((await day.costs(job)).labour, '30.00');
};
exports.unpriced = unpriced;
const reopenedJob = async (shop, day) => {
    const { o } = shop;
    const shelf = await shelfSince(day, 'Oil filter');
    const owed = await owedSince(day);
    const { job } = await billedOnce(shop, day, 'Pump');
    strict_1.default.equal(await shelf(), '-3 / -22.50');
    strict_1.default.equal(await owed(), '182.00');
    // 3: nothing more to bill.
    strict_1.default.match(await day.bill(job), /Nothing new to bill/u);
    strict_1.default.equal((await day.invoiced(job)).drafts, 0);
    // Variation d: opened again and completed with nothing added.
    await reopened(shop, job);
    await completed(shop, job);
    await day.bill(job);
    strict_1.default.equal((await day.invoiced(job)).drafts, 0);
    // 4 and 5: raised, taken, half an hour.
    await reopened(shop, job);
    await raise(shop, day, job, '5', '18.00');
    const slip = await day.take(job);
    await day.clocked(job, 30);
    strict_1.default.equal(await shelf(), '-5 / -37.50');
    strict_1.default.deepEqual(await day.costs(job), { parts: '37.50', labour: '75.00' });
    await completed(shop, job);
    await day.bill(job);
    const second = await day.issue(job);
    strict_1.default.equal(second.total, '68.00');
    strict_1.default.equal(await owed(), '250.00');
    // 6
    await day.bill(job);
    strict_1.default.deepEqual(await day.invoiced(job), {
        issued: '250.00',
        draft: '0.00',
        papers: 2,
        drafts: 0,
    });
    // Undo.
    await o.visit(second.address);
    await (0, three_in_one_js_1.move)(o, 'Void');
    strict_1.default.equal(await owed(), '182.00');
    await day.bill(job);
    strict_1.default.equal((await day.invoiced(job)).draft, '68.00');
    await day.putBack(slip, 'Oil filter', ['2', '2'], 'No, they are no longer owed');
    strict_1.default.equal(await shelf(), '-3 / -22.50');
    await day.bill(job);
    strict_1.default.equal((await day.invoiced(job)).draft, '32.00');
    await day.removeDraft(job);
};
exports.reopenedJob = reopenedJob;
const newLine = async (shop, day) => {
    const { o } = shop;
    const { job } = await billedOnce(shop, day, 'Pump a');
    await reopened(shop, job);
    await day.edit(job, async () => {
        await o.press('Add line');
        await day.fillLine(2, (0, proof_repair_js_1.FILTER)('2'));
    });
    await day.take(job);
    await day.clocked(job, 30);
    await completed(shop, job);
    await day.bill(job);
    strict_1.default.equal((await day.issue(job)).total, '68.00');
};
exports.newLine = newLine;
const newPrice = async (shop, day) => {
    const { job } = await billedOnce(shop, day, 'Pump b');
    await reopened(shop, job);
    await raise(shop, day, job, '5', '20.00');
    await day.take(job);
    await day.clocked(job, 30);
    await completed(shop, job);
    await day.bill(job);
    strict_1.default.equal((await day.issue(job)).total, '72.00');
    strict_1.default.equal((await day.invoiced(job)).issued, '254.00');
};
exports.newPrice = newPrice;
const draftGrows = async (shop, day) => {
    const job = await day.job('Pump e', [(0, proof_repair_js_1.FILTER)('3')]);
    await day.take(job);
    await day.clocked(job, 120);
    await completed(shop, job);
    await day.bill(job);
    strict_1.default.equal((await day.invoiced(job)).draft, '182.00');
    await reopened(shop, job);
    await raise(shop, day, job, '5', '18.00');
    await day.take(job);
    await day.clocked(job, 30);
    await completed(shop, job);
    await day.bill(job);
    strict_1.default.deepEqual(await day.invoiced(job), {
        issued: '0.00',
        draft: '250.00',
        papers: 0,
        drafts: 1,
    });
    strict_1.default.equal((await day.issue(job)).total, '250.00');
};
exports.draftGrows = draftGrows;
const VISIT = (charge) => ({
    words: 'Visit',
    needed: '1',
    price: charge,
    charge,
    product: 'Site visit',
});
/**
 * S1 f cannot be set up on a job that bills what was taken: a line that takes
 * no stock is never billed by a button there. It is said in words.
 */
const visitUnbilled = async (shop, day) => {
    const job = await day.job('Pump f', [VISIT('90.00')]);
    await completed(shop, job);
    strict_1.default.match(await day.bill(job), /Visit on Pump f, 90\.00, does not come from stock and is not billed by this button\./u);
    strict_1.default.equal((await day.invoiced(job)).drafts, 0);
};
exports.visitUnbilled = visitUnbilled;
const chargeOnce = async (shop, day) => {
    const { o, page } = shop;
    const charge = await day.charge('Travel', '85.00');
    const first = await day.collect('Charges');
    strict_1.default.deepEqual(first.lines, ['— Travel 85.00 CAD']);
    await o.press('Issue');
    await o.press('Confirm Issue');
    const nothing = async (name) => {
        const again = await day.collect(name);
        strict_1.default.match(again.said, /Nothing new to collect for this customer and period\./u);
        strict_1.default.deepEqual(again.lines, []);
    };
    await nothing('Charges again');
    // BILLED-CHARGE-1 (batch 264): while its invoice is issued, the charge keeps
    // what it was billed for and is not archived.
    await o.visit(charge);
    await o.press('Edit');
    await o.fill('Amount', '95.00');
    strict_1.default.match(await o.pressRefused('Save'), KEPT);
    await o.visit(charge);
    await nothing('After the refused edit');
    await o.visit(charge);
    await o.press('Archive');
    strict_1.default.match(await o.pressRefused('Confirm Archive'), /This record cannot be archived: it is on issued .*Void that invoice first/u);
    await o.visit(charge);
    await nothing('After the refused archive');
    // The invoice voided, it can be archived and restored, and is billed once.
    await o.visit(first.address);
    await (0, three_in_one_js_1.move)(o, 'Void');
    await o.visit(charge);
    await o.press('Archive');
    await o.press('Confirm Archive');
    await o.sidebar('Charges');
    await o.press('Show archived');
    await o.open('Travel');
    await o.press('Restore');
    if (await page.getByRole('button', { name: 'Confirm Restore' }).count())
        await o.press('Confirm Restore');
    strict_1.default.deepEqual((await day.collect('After the void')).lines, [
        '— Travel 85.00 CAD',
    ]);
    await o.press('Issue');
    await o.press('Confirm Issue');
    await nothing('After the restore');
};
exports.chargeOnce = chargeOnce;
/** What a charge on an issued invoice answers to another amount. */
const KEPT = /“Amount” cannot change: it is on issued .*Void that invoice first, or leave the record as it is and credit the invoice\./u;
/** S2's job: 5 hoses at 4.00 sold at 11.00, and three hours: 247.00. */
async function tractor(shop, day, name) {
    const job = await day.job(name, [
        {
            words: 'Hose',
            needed: '5',
            price: '11.00',
            charge: '55.00',
            product: 'Rubber hose',
        },
    ]);
    const slip = await day.take(job);
    await day.clocked(job, 180);
    await completed(shop, job);
    await day.bill(job);
    const invoice = await day.issue(job);
    strict_1.default.equal(invoice.total, '247.00');
    strict_1.default.deepEqual(await day.costs(job), { parts: '20.00', labour: '90.00' });
    return { job, slip, invoice };
}
const hoseBack = async (shop, day) => {
    const { o } = shop;
    const shelf = await shelfSince(day, 'Rubber hose');
    const owed = await owedSince(day);
    const { job, slip } = await tractor(shop, day, 'Tractor a');
    await day.putBack(slip, 'Rubber hose', ['5', '1'], 'No, they are no longer owed');
    strict_1.default.equal(await shelf(), '-4 / -16.00');
    const credit = await day.credit(job);
    strict_1.default.equal(credit.total, '11.00');
    strict_1.default.equal(await owed(), '236.00');
    strict_1.default.equal((await day.costs(job)).parts, '16.00');
    strict_1.default.equal(await day.creditAgain(job), 0);
    // Undo: the credit away, 247.00 again. It is used on its invoice, so it is
    // released first, and the refusal says so (HIRE-RIGHT-1).
    await o.visit(credit.address);
    await o.pressVoid('Entered by mistake');
    strict_1.default.match(await o.pressRefused('Confirm Void'), /CAD 11\.00 of it is applied to other records, so it cannot be voided\. Release that first: open “Show applied amounts” here and press Release, then void it\. Nothing was changed\./u);
    await o.visit(credit.address);
    await o.press('Show applied amounts');
    await o.press('Release');
    await o.press('Confirm release of an applied amount');
    await o.visit(credit.address);
    await (0, three_in_one_js_1.move)(o, 'Void');
    strict_1.default.equal(await owed(), '247.00');
};
exports.hoseBack = hoseBack;
const hoseForgotten = async (shop, day) => {
    const { o } = shop;
    const shelf = await shelfSince(day, 'Rubber hose');
    const owed = await owedSince(day);
    const { job } = await tractor(shop, day, 'Tractor b');
    await reopened(shop, job);
    await raise(shop, day, job, '6', '11.00');
    await day.take(job);
    await completed(shop, job);
    await day.bill(job);
    const second = await day.issue(job);
    strict_1.default.equal(second.total, '11.00');
    strict_1.default.equal(await owed(), '258.00');
    strict_1.default.equal(await shelf(), '-6 / -24.00');
    strict_1.default.equal((await day.costs(job)).parts, '24.00');
    await o.visit(second.address);
    await (0, three_in_one_js_1.move)(o, 'Void');
    strict_1.default.equal(await owed(), '247.00');
    await day.bill(job);
    strict_1.default.equal((await day.invoiced(job)).draft, '11.00');
    await day.removeDraft(job);
};
exports.hoseForgotten = hoseForgotten;
/** Runs second: a person's entries only ever run forward in time. */
const payRates = async (shop, day) => {
    const { o } = shop;
    const job = await day.job('Two rates', [(0, proof_repair_js_1.FILTER)('1')]);
    await (0, proof_repair_js_1.payHours)(o, job, '33', (0, three_in_one_js_1.daysAgo)(4).slice(0, 10));
    await (0, proof_repair_js_1.payHours)(o, job, '30', (0, three_in_one_js_1.daysAgo)(3).slice(0, 10));
    await day.clocked(job, 120, 5);
    await day.clocked(job, 60, 4);
    strict_1.default.equal((await day.costs(job)).labour, '93.00');
    await completed(shop, job);
    await day.bill(job);
    strict_1.default.equal((await day.invoiced(job)).draft, '192.00');
    await day.removeDraft(job);
};
exports.payRates = payRates;
/** S2 f: a paid invoice is not voided; the credit of S2 a is the way out. */
const paidInvoice = async (shop, day) => {
    const { o } = shop;
    const owed = await owedSince(day);
    const { job, slip, invoice } = await tractor(shop, day, 'Tractor f');
    await (0, three_in_one_js_1.money)(o, 'Job payments', {
        name: 'Payment f',
        customer: 'Customer A',
        amount: '247.00',
    });
    await (0, three_in_one_js_1.move)(o, 'Issue');
    await (0, three_in_one_js_1.applyTo)(o, `${invoice.number} · CAD 247.00`, '247.00');
    strict_1.default.equal(await owed(), '0.00');
    await o.visit(invoice.address);
    await o.pressVoid('Entered by mistake');
    strict_1.default.match(await o.pressRefused('Confirm Void'), /A payment or credit of CAD 247\.00 is applied to it, so it cannot be voided\. Release that first: open the payment or credit, “Show applied amounts”, and press Release\. Then void this one\. Nothing was changed\./u);
    await o.home();
    strict_1.default.equal(await owed(), '0.00');
    await day.putBack(slip, 'Rubber hose', ['5', '1'], 'No, they are no longer owed');
    strict_1.default.equal((await day.credit(job)).total, '11.00');
    strict_1.default.equal(await owed(), '-11.00');
};
exports.paidInvoice = paidInvoice;
/** S1 c: two windows press Bill at the same moment. */
const twoPress = async (shop, day) => {
    const { o } = shop;
    const { job } = await billedOnce(shop, day, 'Pump c');
    await reopened(shop, job);
    await raise(shop, day, job, '5', '18.00');
    await day.take(job);
    await day.clocked(job, 30);
    await completed(shop, job);
    await day.billTogether(job);
    await o.home();
    strict_1.default.deepEqual(await day.invoiced(job), {
        issued: '182.00',
        draft: '68.00',
        papers: 1,
        drafts: 1,
    });
    await day.removeDraft(job);
};
exports.twoPress = twoPress;
/** S30, S31: what comes back comes back at what it left at. */
const averages = async (shop, day) => {
    const { o } = shop;
    const line = (needed) => ({
        words: 'Hose',
        needed,
        price: '11.00',
        charge: '11.00',
        product: 'Garden hose',
    });
    const at = () => day.shelf('Garden hose');
    const job = await day.job('Averages', [line('3')]);
    await day.take(job);
    strict_1.default.equal(await at(), '7 / 28.00');
    await day.buyNow('Garden hose', '7', '6');
    strict_1.default.equal(await at(), '14 / 70.00');
    await day.edit(job, () => o.fill('Line 1 needed', '5'));
    const last = await day.take(job);
    strict_1.default.equal(await at(), '12 / 60.00');
    strict_1.default.equal((await day.costs(job)).parts, '22.00');
    await day.putBack(last, 'Garden hose', ['2', '2'], 'No, they are no longer owed');
    strict_1.default.equal(await at(), '14 / 70.00');
    strict_1.default.equal((await day.costs(job)).parts, '12.00');
};
exports.averages = averages;
const thirds = async (shop, day) => {
    const { o } = shop;
    const at = () => day.shelf('Short hose');
    const line = (needed) => ({
        words: 'Short',
        needed,
        price: '9.00',
        charge: '9.00',
        product: 'Short hose',
    });
    const job = await day.job('Thirds', [line('1')]);
    const one = await day.take(job);
    strict_1.default.equal((await day.costs(job)).parts, '3.33');
    strict_1.default.equal(await at(), '2 / 6.67');
    await day.edit(job, () => o.fill('Line 1 needed', '3'));
    const two = await day.take(job);
    strict_1.default.equal(await at(), '0 / 0.00');
    strict_1.default.equal((await day.costs(job)).parts, '10.00');
    for (const [slip, count] of [
        [two, '2'],
        [one, '1'],
    ])
        await day.putBack(slip, 'Short hose', [count, count], 'No, they are no longer owed');
    strict_1.default.equal(await at(), '3 / 10.00');
};
exports.thirds = thirds;
/** S37: an open job is billed; a separate charge joins the same draft. */
const oneDraft = async (shop, day) => {
    const job = await day.job('Month end', [(0, proof_repair_js_1.FILTER)('3')]);
    await day.take(job);
    await day.clocked(job, 120);
    await day.bill(job);
    strict_1.default.equal((await day.invoiced(job)).draft, '182.00');
    await day.charge('Hire of a mixer', '95.00');
    await day.collectOnto(job);
    strict_1.default.equal((await day.issue(job)).total, '277.00');
    await day.bill(job);
    strict_1.default.equal((await day.invoiced(job)).drafts, 0);
    strict_1.default.deepEqual((await day.collect('Nothing left')).lines, []);
};
exports.oneDraft = oneDraft;
/**
 * SCENARIOS-MAKE 1 and SCENARIOS-HIRE S35, by hand: a deposit of 2,500.00 on a
 * job of 10,000.00 is used in step with each bill. No button works out a
 * section's share, so a person types it; and each use ends the hold on the
 * whole deposit, so what is left is held again.
 */
const depositShares = async (shop, day) => {
    const { o, page } = shop;
    await day.job('Gate', [VISIT('10000.00')]);
    const owed = await owedSince(day);
    const income = await day.held('revenue');
    const before = await day.held('other_current_liability');
    const left = async () => by(await day.held('other_current_liability'), before);
    await (0, three_in_one_js_1.money)(o, 'Job payments', {
        name: 'Deposit',
        customer: 'Customer A',
        amount: '2500.00',
    });
    const { number: receipt } = await (0, three_in_one_js_1.issue)(o);
    const payment = o.address();
    const hold = async (name, amount) => {
        await (0, three_in_one_js_1.money)(o, 'Deposits held', {
            name,
            customer: 'Customer A',
            amount,
            heldFor: 'Gate',
        });
        await (0, three_in_one_js_1.issueFrom)(o, page, `Deposit · ${receipt}`);
    };
    await hold('Hold 0', '2500.00');
    strict_1.default.deepEqual([await owed(), await left()], ['0.00', '2500.00']);
    for (const [words, billed, used, owes, held] of [
        ['North 40', '3200.00', '800.00', '2400.00', '1700.00'],
        ['North 100', '4800.00', '1200.00', '3600.00', '500.00'],
        ['South 100', '2000.00', '500.00', '1500.00', '0.00'],
        ['Extra', '700.00', '0.00', '700.00', '0.00'],
    ]) {
        const invoice = await day.typed(words, billed);
        const since = await owedSince(day);
        if (used !== '0.00') {
            await o.visit(payment);
            await o.press('Show held amounts');
            await o.fill('Apply it to', `${words} · ${invoice.number} · CAD ${billed}`);
            await o.fill('Amount to apply (CAD)', used);
            await o.press('Review held money');
            await o.press('Confirm use of held money');
            if (held !== '0.00')
                await hold(`Hold after ${words}`, held);
        }
        strict_1.default.equal(by(await since(), '0'), `-${used}`.replace('-0.00', '0.00'));
        strict_1.default.equal(await left(), held, words);
        await o.visit(invoice.address);
        strict_1.default.match(await o.text(), new RegExp(`Balance ${grouped(owes)} CAD`, 'u'));
    }
    strict_1.default.equal(by(await day.held('revenue'), income), '10700.00');
};
exports.depositShares = depositShares;
const grouped = (amount) => amount.replace(/\B(?=(\d{3})+\.)/gu, ',');
/** SCENARIOS-MAKE 33: charges reach one invoice, once. */
const threeCharges = async (shop, day) => {
    const { o } = shop;
    const owed = await owedSince(day);
    const first = await day.charge('Section one', '2400.00');
    await day.charge('Section two', '1500.00');
    const draft = await day.collect('Sections');
    // Two charges of one day stand in the order of their record IDs.
    strict_1.default.deepEqual([...draft.lines].sort(), [
        '— Section one 2,400.00 CAD',
        '— Section two 1,500.00 CAD',
    ]);
    await day.charge('Section three', '700.00');
    const press = async () => {
        await o.visit(draft.address);
        await o.press('Collect charges');
        await o.press('Review Collect charges');
        await o.press('Confirm Collect charges');
        await o.visit(draft.address);
        return (await o.tables()).flatMap(({ columns, rows }) => columns.includes('Amount') ? rows : []).length;
    };
    strict_1.default.deepEqual([await press(), await press()], [3, 3]);
    await o.press('Issue');
    await o.press('Confirm Issue');
    strict_1.default.equal(await owed(), '4600.00');
    // BILLED-CHARGE-1 (batch 264): the charge on an issued invoice keeps its amount.
    await o.visit(first);
    await o.press('Edit');
    await o.fill('Amount', '2500.00');
    strict_1.default.match(await o.pressRefused('Save'), KEPT);
    await o.visit(first);
    strict_1.default.match(await o.text(), /Amount 2400 /u);
    strict_1.default.equal(await owed(), '4600.00');
    await o.visit(draft.address);
    await (0, three_in_one_js_1.move)(o, 'Void');
    strict_1.default.equal(await owed(), '0.00');
    const again = await day.collect('Sections again');
    strict_1.default.equal(again.lines.length, 3);
    strict_1.default.deepEqual((await day.collect('Once more')).lines, []);
};
exports.threeCharges = threeCharges;
/** S34 with the owner's two rules: nobody clocked in, every part taken. */
const finishing = async (shop, day) => {
    const { o, page } = shop;
    const job = await day.job('Finish', [(0, proof_repair_js_1.FILTER)('2')]);
    await day.take(job);
    await day.edit(job, () => o.fill('Line 1 needed', '3'));
    /** A move the page must refuse; what it says. */
    const refusedMove = async (label) => {
        await o.visit(job);
        await o.press(label);
        return o.pressRefused('Confirm ' + label);
    };
    await day.clockIn(job);
    strict_1.default.match(await refusedMove('Complete'), CLOCKED_IN);
    await day.clockOut(job);
    // One filter is still owed: that does not stop Complete, but Close.
    await completed(shop, job);
    strict_1.default.match(await refusedMove('Close completed'), PART_OWED);
    await reopened(shop, job);
    await day.take(job);
    await completed(shop, job);
    await o.visit(job);
    await (0, three_in_one_js_1.move)(o, 'Close completed');
    await o.visit(job);
    for (const label of ['Edit', 'Reopen'])
        strict_1.default.equal(await page.getByRole('link', { name: label, exact: true }).count(), 0, label);
};
exports.finishing = finishing;
const CLOCKED_IN = /still clocked in/u;
const PART_OWED = /has 1 not taken from stock/u;
/** S36, S37: a cancelled job with parts taken, as the program does it today. */
const cancelling = async (shop, day) => {
    const { o } = shop;
    const job = await day.job('Cancelled', [(0, proof_repair_js_1.FILTER)('3')]);
    const slip = await day.take(job);
    await o.visit(job);
    await o.press('Cancel');
    // The review says it before the press, and the press is refused.
    strict_1.default.match(await o.text(), /still has parts from stock: line 1 \(P-1\) 3 EA, CAD 54\.00\. Put them back first\./u);
    strict_1.default.match(await o.pressRefused('Confirm Cancel'), /Put them back first/u);
    await day.putBack(slip, 'Oil filter', ['3', '3'], 'No, they are no longer owed');
    await o.visit(job);
    await o.press('Cancel');
    strict_1.default.doesNotMatch(await o.text(), /still has parts from stock|not possible now/u);
    await o.press('Confirm Cancel');
    strict_1.default.match(await o.text(), /Cancel complete\./u);
    const said = await day.refusedBill(job, 'Bill what was taken');
    strict_1.default.match(said, /Cancelled/u);
    strict_1.default.equal((await day.invoiced(job)).drafts, 0);
};
exports.cancelling = cancelling;
