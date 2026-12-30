"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.hourlyPrice = hourlyPrice;
exports.freeOfCharge = freeOfCharge;
exports.agreedPrice = agreedPrice;
exports.oneClock = oneClock;
exports.typedAndClocked = typedAndClocked;
exports.lots = lots;
exports.broken = broken;
exports.lineGone = lineGone;
exports.average = average;
exports.bought = bought;
exports.oldestFirst = oldestFirst;
exports.stillToCome = stillToCome;
exports.tax = tax;
exports.dueDay = dueDay;
exports.voiding = voiding;
exports.visit = visit;
exports.typedFirst = typedFirst;
/**
 * PROOF-2, SCENARIOS-REPAIR.md: hours, their price, corrections after the
 * bill, and parts of a job that holds nothing, each with the scenario's own
 * figures and its undo, over `proof2-repair-hours-steps.ts`.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const proof2_repair_hours_steps_js_1 = require("./proof2-repair-hours-steps.js");
const proof2_repair_shop_js_1 = require("./proof2-repair-shop.js");
const proof2_repair_stock_steps_js_1 = require("./proof2-repair-stock-steps.js");
const proof_jobs_js_1 = require("./proof-jobs.js");
const proof_names_js_1 = require("./proof-names.js");
const COSTS = `${proof_jobs_js_1.JOB}_job_invoice_from_jobs_other_costs_generate`;
const complete = (w, id) => w.move(proof_jobs_js_1.JOB, id, 'complete');
const amounts = async (w, invoice) => (await w.linesOf(`${proof_jobs_js_1.BILL}_lines`, invoice))
    .map(({ values }) => String(values[(0, proof_names_js_1.field)(`${proof_jobs_js_1.BILL}_lines_amount`)]))
    .sort();
const costs = async (w, id) => {
    const page = await w.recordPage(proof_jobs_js_1.JOB, id);
    return {
        parts: /Currency Revenue Parts Other cost Cost CAD [\d,.]+ ([\d,.]+)/u.exec(page)?.[1] ?? '0.00',
        labour: /Labour \(not posted\) CAD ([\d,.]+)/u.exec(page)?.[1] ?? '0.00',
    };
};
/** What the accounts gained since, by code. */
const since = async (w) => {
    const before = await w.ledger();
    return async () => Object.fromEntries(Object.entries(await w.ledger())
        .map(([code, net]) => [
        code,
        (Number(net) - Number(before[code] ?? 0)).toFixed(2),
    ])
        .filter(([, net]) => Number(net) !== 0));
};
const setRate = async (w, party, rate) => w.press('party_update', {
    ...(await w.onRecord('party', party)),
    patch: { [(0, proof_names_js_1.field)('custom_party_own_hourly_rate')]: rate },
});
/** The two buttons of a job; its draft and what it comes to. */
const billed = async (w, id) => {
    const { draft } = await w.bill(id);
    strict_1.default.ok(draft, 'nothing was drafted');
    return { draft, total: await w.totalOf(proof_jobs_js_1.BILL, draft) };
};
/** S9 */
async function hourlyPrice(w) {
    const birch = await w.party('Birch S9');
    await setRate(w, birch, '71');
    const oak = await w.party('Oak S9');
    const list = await w.create(proof2_repair_hours_steps_js_1.LIST, { name: 'General', hourly_price: '64' });
    const job = async (of, values = {}) => {
        const { id } = await w.job('S9', [], {
            of,
            links: { price_list: list },
            values: { ...values },
        });
        await w.clocked(id, 90);
        return id;
    };
    const total = async (id) => (await billed(w, id)).total;
    strict_1.default.equal(await total(await job(birch)), '106.50');
    strict_1.default.equal(await total(await job(oak)), '96.00');
    strict_1.default.equal(await total(await job(birch, { typed_rate: '80' })), '120.00');
    // Dearer after the job was made and before it is billed: the job's price.
    const earlier = await job(birch);
    await setRate(w, birch, '75');
    const first = await billed(w, earlier);
    strict_1.default.equal(first.total, '106.50');
    // Undo: the draft away, and the hour and a half can be billed again.
    for (const { recordId } of await w.linesOf(`${proof_jobs_js_1.BILL}_lines`, first.draft))
        strict_1.default.equal(await w.archive(`${proof_jobs_js_1.BILL}_lines`, recordId), 'succeeded');
    strict_1.default.equal(await w.archive(proof_jobs_js_1.BILL, first.draft), 'succeeded');
    strict_1.default.equal((await billed(w, earlier)).total, '106.50');
}
/** A job of 3 filters and two hours, taken and clocked, and completed. */
async function pump(w, name, price = '18') {
    const filter = await w.item(`Filter ${name}`);
    await w.buy(filter, '20', '7.5');
    const { id } = await w.job(name, [{ item: filter, needed: '3', price }], {
        values: { typed_rate: '64' },
    });
    await w.take(id);
    await w.clocked(id, 120);
    await complete(w, id);
    strict_1.default.equal(await w.shelf(filter), '17 / 127.50');
    strict_1.default.deepEqual(await costs(w, id), { parts: '22.50', labour: '60.00' });
    return id;
}
/** S12 on a job without a mark: it is free only as long as nobody bills it. */
async function freeOfCharge(w) {
    const gained = await since(w);
    const id = await pump(w, 'S12');
    strict_1.default.equal((await gained())['1100'], undefined, 'something is owed');
    // Undo: it is billed after all.
    strict_1.default.equal((await billed(w, id)).total, '182.00');
    // Priced at 0.00, the part is left out of a bill and named.
    const none = await pump(w, 'S12 at nothing', '0');
    strict_1.default.match(await w.said(w.button(none, w.TAKEN)), /Part on S12 at nothing is 0\.00 and was not billed\. Nothing new to bill/u);
}
/**
 * S13: the agreed price is a line of the other costs, billed by itself. The
 * buttons for the real work stay beside it: what they bill is returned, 0.00
 * expected, and what the customer owes then, 150.00 expected.
 */
async function agreedPrice(w) {
    const id = await pump(w, 'S13');
    const gained = await since(w);
    // The list is written while the job is open.
    await w.move(proof_jobs_js_1.JOB, id, 'reopen');
    await w.create(proof2_repair_stock_steps_js_1.COST, { line_number: '1', cost: 'Agreed price', paid: '0', sold_at: '150' }, { parent: id });
    await complete(w, id);
    const first = (await w.button(id, COSTS)).documentId;
    strict_1.default.deepEqual(await amounts(w, first), ['150.00']);
    strict_1.default.equal(await w.issue(proof_jobs_js_1.BILL, first), '150.00');
    strict_1.default.deepEqual(await costs(w, id), { parts: '22.50', labour: '60.00' });
    await w.move(proof_jobs_js_1.JOB, id, 'reopen');
    await w.clocked(id, 30);
    await complete(w, id);
    strict_1.default.match(await w.said(w.button(id, COSTS)), /Nothing new to bill/u);
    const { draft: beside } = await w.bill(id);
    const more = beside ? await w.issue(proof_jobs_js_1.BILL, beside) : '0.00';
    const owed = (await gained())['1100'];
    if (beside)
        strict_1.default.equal(await w.voided(proof_jobs_js_1.BILL, beside), 'done');
    // Undo: void, no agreed price, and the real work is billed: 182.00 and the
    // half hour more, 32.00.
    strict_1.default.equal(await w.voided(proof_jobs_js_1.BILL, first), 'done');
    const [line] = await w.linesOf(proof2_repair_stock_steps_js_1.COST, id);
    await w.move(proof_jobs_js_1.JOB, id, 'reopen');
    strict_1.default.equal(await w.archive(proof2_repair_stock_steps_js_1.COST, line.recordId), 'succeeded');
    await complete(w, id);
    strict_1.default.equal((await billed(w, id)).total, '214.00');
    return { more, owed };
}
/** S21 */
async function oneClock(w) {
    const one = await w.job('S21 one', []);
    const two = await w.job('S21 two', []);
    const entry = await w.clockIn(one.id);
    strict_1.default.match(await w.said(w.clockIn(two.id)), /timeClock\.alreadyClockedIn/u);
    await w.clockOut(one.id, entry, 5);
    const both = await Promise.all([
        w.said(w.clockIn(two.id)),
        w.said(w.clockIn(two.id)),
    ]);
    strict_1.default.deepEqual(both.map((said) => said === 'done').sort(), [false, true]);
    strict_1.default.equal(await w.stopClock(two.id), 1);
}
/** S23 */
async function typedAndClocked(w) {
    const { id } = await w.job('S23', []);
    await w.clocked(id, 70);
    const together = () => w.value(proof_jobs_js_1.JOB, id, 'hours_in_all');
    await w.edit(proof_jobs_js_1.JOB, id, { typed_hours: '1.25' });
    strict_1.default.equal(await w.value(proof_jobs_js_1.JOB, id, 'clocked_hours'), '1.1667');
    strict_1.default.equal(await together(), '2.4167');
    await w.edit(proof_jobs_js_1.JOB, id, { typed_hours: null });
    strict_1.default.equal(await together(), '1.1667');
}
/** S28 */
async function lots(w) {
    await w.followNumbers();
    const oil = await w.item('Oil', {
        tracking: `${proof_names_js_1.N}option.item_tracking_batch`,
    });
    const drill = await w.item('Drill', {
        tracking: `${proof_names_js_1.N}option.item_tracking_unit`,
    });
    const put = async (item, count, cost, number) => (await w.order([{ item, count, cost }])).receive([count], [number]);
    await put(oil, '12', '1', 'L7');
    await put(oil, '5', '1', 'L8');
    await put(drill, '1', '40', 'D1');
    await put(drill, '1', '40', 'D2');
    const j = await w.job('S28', [{ item: oil, needed: '3' }]);
    strict_1.default.match(await w.said(w.take(j.id)), /is followed by lot or serial number\. Choose which numbers to take\./u);
    const of = (lineId, quantity, trackingNumber) => ({
        quantities: [{ lineId, quantity, trackingNumber }],
    });
    await w.take(j.id, of(j.lines[0], '3', 'L7'));
    strict_1.default.deepEqual(await w.numbers(oil), { L7: '9', L8: '5' });
    const a = await w.job('S28 a', [{ item: drill, needed: '1' }]);
    const b = await w.job('S28 b', [{ item: drill, needed: '1' }]);
    const slip = await w.take(a.id, of(a.lines[0], '1', 'D1'));
    strict_1.default.equal(await w.shelf(drill), '1 / 40.00');
    strict_1.default.equal((await costs(w, a.id)).parts, '40.00');
    strict_1.default.match(await w.said(w.take(b.id, of(b.lines[0], '1', 'D1'))), /number D1 is not on hand/u);
    await w.putBack(slip, ['1']);
    strict_1.default.deepEqual(await w.numbers(drill), { D1: '1', D2: '1' });
}
/** S30 */
async function broken(w) {
    const hose = await w.item('Hose S30');
    const bin = await w.place('BROKEN', {
        status: `${proof_names_js_1.N}option.location_status_damaged`,
    });
    await w.buy(hose, '10', '4');
    const { id, lines: [line], } = await w.job('S30', [{ item: hose, needed: '3' }]);
    const first = await w.take(id);
    await w.buy(hose, '7', '6');
    strict_1.default.equal(await w.shelf(hose), '14 / 70.00');
    await w.edit(proof_jobs_js_1.PART_LINE, line, { needed: '5' });
    const second = await w.take(id);
    strict_1.default.equal(await w.shelf(hose), '12 / 60.00');
    strict_1.default.equal((await costs(w, id)).parts, '22.00');
    await w.putBack(second, ['2']);
    strict_1.default.equal(await w.shelf(hose), '14 / 70.00');
    strict_1.default.equal((await costs(w, id)).parts, '12.00');
    await w.edit(proof_jobs_js_1.PART_LINE, line, { needed: '3' });
    // One of the first three comes back broken, to a place nothing is taken from.
    strict_1.default.match(await w.said(w.putBack(first, ['1'], false, w.main)), /Stock in this place is offered again/u);
    await w.putBack(first, ['1'], false, bin);
    strict_1.default.equal(await w.shelf(hose), '15 / 74.00');
    strict_1.default.equal(await w.at(hose, w.main), 14);
    strict_1.default.equal(await w.at(hose, bin), 1);
    strict_1.default.equal((await costs(w, id)).parts, '8.00');
    // Undo: two more leave at the average of that moment, 74.00 / 15 with the
    // broken one in it: 9.87, not 10.00.
    await w.edit(proof_jobs_js_1.PART_LINE, line, { needed: '5' });
    await w.take(id);
    strict_1.default.equal(await w.at(hose, w.main), 12);
    strict_1.default.equal(await w.shelf(hose), '13 / 64.13');
}
/** S30: a line whose parts are out is lowered and removed only once they are
 * back; the words name how many are out and the slip. */
async function lineGone(w) {
    const hose = await w.item('Hose S30 b');
    await w.buy(hose, '10', '4');
    const { id, lines } = await w.job('S30 b', [{ item: hose, needed: '5' }]);
    const slip = await w.take(id);
    const out = /5 EA taken from stock and not put back, so this line cannot be (lowered to 1|removed)\./u;
    strict_1.default.match(await w.said(w.edit(proof_jobs_js_1.PART_LINE, lines[0], { needed: '1' })), out);
    strict_1.default.match(await w.archive(proof_jobs_js_1.PART_LINE, lines[0]), out);
    // They stay the job's cost until they come back by slip.
    strict_1.default.equal((await costs(w, id)).parts, '20.00');
    await w.putBack(slip, ['5']);
    strict_1.default.equal(await w.shelf(hose), '10 / 40.00');
    strict_1.default.equal((await costs(w, id)).parts, '0.00');
    strict_1.default.equal(await w.archive(proof_jobs_js_1.PART_LINE, lines[0]), 'succeeded');
}
/** S31, first case */
async function average(w) {
    const hose = await w.item('Hose S31');
    await w.buy(hose, '8', '4');
    await w.buy(hose, '4', '7');
    strict_1.default.equal(await w.shelf(hose), '12 / 60.00');
    const { id } = await w.job('S31', [{ item: hose, needed: '3' }]);
    const slip = await w.take(id);
    strict_1.default.equal(await w.shelf(hose), '9 / 45.00');
    strict_1.default.equal((await costs(w, id)).parts, '15.00');
    await w.putBack(slip, ['3']);
    strict_1.default.equal(await w.shelf(hose), '12 / 60.00');
}
/** How many are held for a line. */
const held = async (w, line) => (await w.all('reservation'))
    .filter(({ values }) => values[(0, proof_names_js_1.field)('reservation_held_for_line')] === line &&
    String(values[(0, proof_names_js_1.field)('reservation_state')]).endsWith('_active'))
    .reduce((sum, { values }) => sum + Number(values[(0, proof_names_js_1.field)('reservation_quantity')]), 0);
/** S32 */
async function bought(w) {
    const part = await w.item('Part S32');
    const a = await w.job('S32', [{ item: part, needed: '3' }]);
    const line = a.lines[0];
    const order = (forLine, item = part) => w.order([{ item, count: '5', cost: '7.5', forLine }]);
    await (await order(line)).receive();
    strict_1.default.equal(await held(w, line), 3);
    strict_1.default.equal(await w.shelf(part), '5 / 37.50');
    const slip = await w.take(a.id);
    strict_1.default.equal(await held(w, line), 0);
    strict_1.default.equal(await w.shelf(part), '2 / 15.00');
    strict_1.default.equal((await costs(w, a.id)).parts, '22.50');
    // Undo, but for the return to the supplier, which this company did not add.
    await w.putBack(slip, ['3'], true);
    strict_1.default.equal(await w.shelf(part), '5 / 37.50');
    strict_1.default.equal((await costs(w, a.id)).parts, '0.00');
    // Cancelled before the goods came: all of them are free.
    const other = await w.item('Part S32 b');
    const b = await w.job('S32 b', [{ item: other, needed: '3' }]);
    const late = await order(b.lines[0], other);
    await w.move(proof_jobs_js_1.JOB, b.id, 'cancel');
    await late.receive();
    strict_1.default.equal(await w.shelf(other), '5 / 37.50');
    strict_1.default.equal(await held(w, b.lines[0]), 0);
}
/** S32, target: goods that name no job go to who waits longest. */
async function oldestFirst(w) {
    const part = await w.item('Part S32 c');
    const [a, b] = [
        await w.job('S32 older', [{ item: part, needed: '2' }]),
        await w.job('S32 later', [{ item: part, needed: '2' }]),
    ];
    await w.buy(part, '3', '1');
    strict_1.default.deepEqual([await held(w, a.lines[0]), await held(w, b.lines[0])], [0, 0]);
}
/** S35 */
async function stillToCome(w) {
    const part = await w.item('Part S35');
    const { id, lines } = await w.job('S35', [{ item: part, needed: '5' }]);
    const line = lines[0];
    const order = await w.order([
        { item: part, count: '5', cost: '1', forLine: line },
    ]);
    await order.receive(['3']);
    strict_1.default.equal(await held(w, line), 3);
    await w.take(id, { quantities: [{ lineId: line, quantity: '1' }] });
    strict_1.default.equal(await held(w, line), 2);
    await w.move(proof_jobs_js_1.JOB, id, 'close');
    strict_1.default.equal(await held(w, line), 0);
    strict_1.default.equal(await w.shelf(part), '2 / 2.00');
    // Nobody chose to take the 2 still to come off the order, so they stay, and
    // it says so. The question before the yes: `taken-line-clicks`.
    strict_1.default.match(await w.recordPage(proof2_repair_stock_steps_js_1.ORDER, order.id), /No longer needed there: the record is Closed\. What arrives is free stock\./u);
}
/** S15, and what a taxed invoice does to the books. */
async function tax(w) {
    await w.registerTax();
    for (const [code, taxed, total] of [
        ['GST', '1.01', '21.11'],
        ['ZERO', '0.00', '20.10'],
    ]) {
        const id = await w.create(proof2_repair_stock_steps_js_1.TAXED, { name: `S15 ${code}`, currency: 'CAD', document_date: (0, proof2_repair_shop_js_1.day)() }, { customer: w.customer });
        for (const n of ['1', '2'])
            await w.create(`${proof2_repair_stock_steps_js_1.TAXED}_lines`, { line_number: n, item: 'Work', amount: '10.05', tax_code: code }, { parent: id });
        const gained = await since(w);
        await w.post(`${proof2_repair_stock_steps_js_1.TAXED}_action_issue`, id);
        strict_1.default.deepEqual([await w.value(proof2_repair_stock_steps_js_1.TAXED, id, 'tax'), await w.value(proof2_repair_stock_steps_js_1.TAXED, id, 'total')], [taxed, total]);
        strict_1.default.deepEqual(await gained(), {
            '1100': total,
            ...(taxed !== '0.00' && { '2100': `-${taxed}` }),
            '4000': '-20.10',
        });
        strict_1.default.equal(await w.voided(proof2_repair_stock_steps_js_1.TAXED, id), 'done');
        strict_1.default.deepEqual(await gained(), {});
    }
}
/** S37 */
async function dueDay(w) {
    const id = await w.create(proof_jobs_js_1.BILL, { name: 'S37', currency: 'CAD', document_date: '2027-01-05' }, { customer: w.customer });
    strict_1.default.equal(await w.value(proof_jobs_js_1.BILL, id, 'due_on'), '2027-01-19');
}
/** S38 */
async function voiding(w) {
    const { id } = await w.job('S38', []);
    await w.create(proof2_repair_stock_steps_js_1.COST, { line_number: '1', cost: 'Work', paid: '0', sold_at: '182' }, { parent: id });
    const bill = (await w.button(id, COSTS)).documentId;
    const gained = await since(w);
    strict_1.default.equal(await w.issue(proof_jobs_js_1.BILL, bill), '182.00');
    const [line] = await w.linesOf(`${proof_jobs_js_1.BILL}_lines`, bill);
    strict_1.default.match(await w.said(w.edit(`${proof_jobs_js_1.BILL}_lines`, line.recordId, { amount: '1' })), /“Amount” was issued and cannot change\./u);
    // A step of another press gives no answer: the work is billed again. The page
    // asks (`money-asks-void`); its other answer keeps the work from a bill.
    strict_1.default.equal(await w.voided(proof_jobs_js_1.BILL, bill), 'done');
    strict_1.default.deepEqual(await gained(), {});
    const again = (await w.button(id, COSTS)).documentId;
    strict_1.default.deepEqual(await amounts(w, again), ['182.00']);
    strict_1.default.equal(await w.issue(proof_jobs_js_1.BILL, again), '182.00');
    strict_1.default.equal(await w.voided(proof_jobs_js_1.BILL, again, { reason: 'A gift', again: 'notBilled' }), 'done');
    strict_1.default.deepEqual(await gained(), {});
    strict_1.default.match(await w.said(w.button(id, COSTS)), /Nothing new to bill/u);
}
/** S1 f: the visit is an entry of the other costs, billed whole and once. */
async function visit(w) {
    const { id } = await w.job('S1 f', []);
    const entry = (n, cost, sold) => w.create(proof2_repair_stock_steps_js_1.COST, { line_number: n, cost, paid: '0', sold_at: sold }, { parent: id });
    const site = await entry('1', 'Site visit', '90');
    const first = (await w.button(id, COSTS)).documentId;
    strict_1.default.equal(await w.issue(proof_jobs_js_1.BILL, first), '90.00');
    strict_1.default.match(await w.said(w.edit(proof2_repair_stock_steps_js_1.COST, site, { sold_at: '110' })), /“Sold at” cannot change: it is on issued job invoice \S+\. Void that invoice first/u);
    strict_1.default.match(await w.said(w.button(id, COSTS)), /Nothing new to bill/u);
    await entry('2', 'Site visit, the rest', '20');
    const second = (await w.button(id, COSTS)).documentId;
    strict_1.default.deepEqual(await amounts(w, second), ['20.00']);
    strict_1.default.match(await w.said(w.button(id, COSTS)), /Nothing new to bill/u);
}
/** S1 h: an invoice typed for the same work is named by its number. */
async function typedFirst(w) {
    const id = await pump(w, 'S1 h');
    const typed = await w.create(proof_jobs_js_1.BILL, { name: 'Pump S1 h', currency: 'CAD' }, { customer: w.customer });
    await w.create(`${proof_jobs_js_1.BILL}_lines`, { line_number: '1', item: 'Pump', amount: '182' }, { parent: typed });
    await w.issue(proof_jobs_js_1.BILL, typed);
    const number = String(await w.value(proof_jobs_js_1.BILL, typed, 'number'));
    const { notes } = await w.button(id, w.TAKEN);
    strict_1.default.match(notes.join(' '), new RegExp(`Check .*${number}.*typed by hand.* of the same customer before you issue the new draft`, 'u'));
}
