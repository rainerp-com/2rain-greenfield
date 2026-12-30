"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.fiveOnOne = fiveOnOne;
exports.owedAndHeld = owedAndHeld;
exports.notOurs = notOurs;
exports.anotherShop = anotherShop;
exports.cheaperShop = cheaperShop;
exports.changedCost = changedCost;
exports.roundedOnce = roundedOnce;
exports.finishing = finishing;
exports.atOnce = atOnce;
exports.cancelBilled = cancelBilled;
exports.asksForAPart = asksForAPart;
exports.draftBill = draftBill;
exports.southfield = southfield;
/**
 * PROOF-2, SCENARIOS-REPAIR.md: parts that are held, ordered and taken for a
 * job, other costs, and finishing, each with the scenario's own figures and
 * its undo, over `proof2-repair-stock-steps.ts`.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const proof2_repair_stock_steps_js_1 = require("./proof2-repair-stock-steps.js");
const proof_jobs_js_1 = require("./proof-jobs.js");
const proof_names_js_1 = require("./proof-names.js");
const COSTS = `${proof_jobs_js_1.JOB}_job_invoice_from_jobs_other_costs_generate`;
const WORKS = `${proof_jobs_js_1.JOB}_job_invoice_from_jobs_outside_work_generate`;
/** How many are held for a line. */
const held = async (w, line) => (await w.all('reservation'))
    .filter(({ values }) => values[(0, proof_names_js_1.field)('reservation_held_for_line')] === line &&
    String(values[(0, proof_names_js_1.field)('reservation_state')]).endsWith('_active'))
    .reduce((sum, { values }) => sum + Number(values[(0, proof_names_js_1.field)('reservation_quantity')]), 0);
const complete = (w, id) => w.move(proof_jobs_js_1.JOB, id, 'complete');
const lines = async (w, invoice) => (await w.linesOf(`${proof_jobs_js_1.BILL}_lines`, invoice))
    .map(({ values }) => String(values[(0, proof_names_js_1.field)(`${proof_jobs_js_1.BILL}_lines_amount`)]))
    .sort();
/** "Parts", "Other cost" and "Cost" of the job's own page. */
const margin = async (w, id) => /Currency Revenue Parts Other cost Cost CAD [\d,.]+ ([\d,.]+) ([\d,.]+) ([\d,.]+)/u
    .exec(await w.recordPage(proof_jobs_js_1.JOB, id))
    ?.slice(1) ?? ['0.00', '0.00', '0.00'];
const soldAt = async (w, list, line) => {
    const { values } = await w.world.read(list, line);
    const value = values[(0, proof_names_js_1.field)(`${list}_sold_at`)];
    return value === null || value === undefined
        ? null
        : Number(value).toFixed(2);
};
const noteOf = async (w, line) => String((await w.world.read(proof2_repair_stock_steps_js_1.WORK, line)).values[(0, proof_names_js_1.field)(`${proof2_repair_stock_steps_js_1.WORK}_sold_at_comes_from`)]);
/** S14 */
async function fiveOnOne(w) {
    const filter = await w.item('Filter S14');
    await w.buy(filter, '20', '7.5');
    const { id } = await w.job('S14', [
        { item: filter, needed: '3', price: '18' },
    ]);
    await w.setRates(id, '64', '30');
    await w.take(id);
    await w.clocked(id, 120);
    // Nobody types a price but the 0.00 of what is not billed.
    const prices = [];
    for (const [k, [list, what, paid, sold]] of [
        [proof2_repair_stock_steps_js_1.COST, 'Travel', '31.2'],
        [proof2_repair_stock_steps_js_1.COST, 'Freight', '22'],
        [proof2_repair_stock_steps_js_1.COST, 'Not billed', '10', '0'],
        [proof2_repair_stock_steps_js_1.WORK, 'Grinding', '120'],
    ].entries()) {
        const line = await w.create(list, {
            line_number: String(k + 1),
            [list === proof2_repair_stock_steps_js_1.COST ? 'cost' : 'work']: what,
            paid,
            ...(sold !== undefined && { sold_at: sold }),
        }, { parent: id });
        prices.push(await soldAt(w, list, line));
    }
    strict_1.default.deepEqual(prices, ['40.56', '28.60', '0.00', '144.00']);
    await complete(w, id);
    const FIVE = ['128.00', '144.00', '28.60', '40.56', '54.00'];
    const press = async () => {
        const { draft } = await w.bill(id);
        const costs = await w.button(id, COSTS);
        strict_1.default.equal(costs.documentId, draft, 'one draft');
        strict_1.default.match(costs.notes.join(' '), /Not billed on S14 is 0\.00 and was not billed\./u);
        const work = await w.button(id, WORKS);
        strict_1.default.equal(work.documentId, draft, 'one draft');
        strict_1.default.deepEqual(await lines(w, draft), FIVE);
        strict_1.default.equal(await w.totalOf(proof_jobs_js_1.BILL, draft), '395.16');
        return draft;
    };
    const owed = Number(await w.owed());
    const first = await press();
    await w.issue(proof_jobs_js_1.BILL, first);
    strict_1.default.equal((Number(await w.owed()) - owed).toFixed(2), '395.16');
    strict_1.default.equal((await w.bill(id)).draft, null, 'billed twice');
    for (const button of [COSTS, WORKS])
        strict_1.default.match(await w.said(w.button(id, button)), /Nothing new to bill/u);
    // Undo: void, and all five can be billed again, once.
    strict_1.default.equal(await w.voided(proof_jobs_js_1.BILL, first), 'done');
    strict_1.default.equal((Number(await w.owed()) - owed).toFixed(2), '0.00');
    await press();
}
/** S27 */
async function owedAndHeld(w) {
    const hose = await w.item('Hose S27');
    await w.buy(hose, '10', '4');
    const a = await w.job('S27 A', [{ item: hose, needed: '6' }]);
    const line = a.lines[0];
    strict_1.default.equal(await held(w, line), 6);
    const b = await w.job('S27 B', [{ item: hose, needed: '6' }], {
        open: false,
    });
    // Not 4 of 6 held: B is not opened, and told what is free.
    strict_1.default.match(await w.said(w.move(proof_jobs_js_1.JOB, b.id, 'open')), /Only 4 of \S+ is free at this location; line 1 needs 6\. Nothing was held\./u);
    strict_1.default.equal(await held(w, b.lines[0]), 0);
    // Lowered while it holds: refused; back in Draft it lets go and is lowered.
    strict_1.default.match(await w.said(w.edit(proof_jobs_js_1.PART_LINE, line, { needed: '4' })), /Parts are held for this record\. Release the hold before changing the lines\./u);
    await w.move(proof_jobs_js_1.JOB, a.id, 'back_to_draft');
    strict_1.default.equal(await held(w, line), 0);
    await w.edit(proof_jobs_js_1.PART_LINE, line, { needed: '4' });
    await w.move(proof_jobs_js_1.JOB, a.id, 'open');
    strict_1.default.equal(await held(w, line), 4);
    // 5 of the 4 owed: refused, by the press that asks for it.
    strict_1.default.match(await w.said(w.slip(a.id, { quantities: [{ lineId: line, quantity: '5' }] })), /Line 1: only 4 is left to take, not 5\./u);
    const slip = await w.take(a.id);
    strict_1.default.equal(await w.shelf(hose), '6 / 24.00');
    strict_1.default.equal(await held(w, line), 0);
    // 7 with 6 on the shelf: never below zero.
    await w.edit(proof_jobs_js_1.PART_LINE, b.lines[0], { needed: '7' });
    strict_1.default.match(await w.said(w.move(proof_jobs_js_1.JOB, b.id, 'open')), /Only 6 of/u);
    strict_1.default.equal(await w.shelf(hose), '6 / 24.00');
    await w.putBack(slip, ['4']);
    strict_1.default.equal(await w.shelf(hose), '10 / 40.00');
    // Two lines of one part: 2 held for the first, none free for the second.
    const tight = await w.item('Hose S27 c');
    await w.buy(tight, '2', '4');
    const c = await w.job('S27 C', [
        { item: tight, needed: '2' },
        { item: tight, needed: '2' },
    ], { open: false });
    // So whether C's own hold may serve the second line does not come up.
    strict_1.default.match(await w.said(w.move(proof_jobs_js_1.JOB, c.id, 'open')), /Only 0 of \S+ is free at this location; line 2 needs 2\./u);
}
/** S29 */
async function notOurs(w) {
    const belt = await w.item('Their belt', {
        inventory_policy: `${proof_names_js_1.N}option.item_inventory_policy_non_stocked`,
    });
    const { id } = await w.job('S29', [{ item: belt, needed: '1', price: '0' }]);
    strict_1.default.match(await w.said(w.take(id)), /Nothing on this record is left to take from stock\./u);
    strict_1.default.deepEqual(await margin(w, id), ['0.00', '0.00', '0.00']);
    const before = await w.shelf(belt);
    const bill = await w.outside(id, '30');
    strict_1.default.deepEqual(await margin(w, id), ['0.00', '30.00', '30.00']);
    strict_1.default.equal(await w.shelf(belt), before);
    strict_1.default.equal(await w.voided(proof2_repair_stock_steps_js_1.OUTSIDE, bill), 'done');
    strict_1.default.deepEqual(await margin(w, id), ['0.00', '0.00', '0.00']);
}
/** S33: grinding ordered at 120.00 for a job; it is on the job at once. */
async function orderedOut(w, name) {
    const { id } = await w.job(name, []);
    const work = await w.item('Grinding', {
        inventory_policy: `${proof_names_js_1.N}option.item_inventory_policy_non_stocked`,
    });
    const order = await w.order([
        { item: work, count: '1', cost: '120', forJob: id },
    ]);
    const [ordered] = order.lines;
    const line = await w.create(proof2_repair_stock_steps_js_1.WORK, { line_number: '1', work: 'Grinding' }, { parent: id, ordered_as: ordered });
    strict_1.default.equal(await soldAt(w, proof2_repair_stock_steps_js_1.WORK, line), '144.00');
    return { id, ordered, line };
}
/** Posted, ordered and not billed, and both together, on the job's page. */
const together = async (w, id) => /Posted and ordered together CAD (\S+) (\S+) (\S+)/u
    .exec(await w.recordPage(proof_jobs_js_1.JOB, id))
    ?.slice(1) ?? null;
/** What the job cost so far beside its plan. */
const compared = async (w, id) => /Total CAD CAD \S+ CAD (\S+)/u.exec(await w.recordPage(proof_jobs_js_1.JOB, id))?.[1] ?? null;
/** S33 */
async function anotherShop(w) {
    const { id, ordered, line } = await orderedOut(w, 'S33');
    strict_1.default.deepEqual(await together(w, id), ['0.00', '120.00', '120.00']);
    // Ordered, in no margin and in no comparison with the plan; and it is said.
    strict_1.default.deepEqual(await margin(w, id), ['0.00', '0.00', '0.00']);
    strict_1.default.match(await w.recordPage(proof_jobs_js_1.JOB, id), /What is ordered is not posted and is in no margin on this page\./u);
    strict_1.default.equal(await compared(w, id), null);
    const first = (await w.button(id, WORKS)).documentId;
    strict_1.default.equal(await w.issue(proof_jobs_js_1.BILL, first), '144.00');
    const bill = await w.outside(id, '135', ordered);
    // Never 255.00.
    strict_1.default.deepEqual(await together(w, id), ['135.00', '0.00', '135.00']);
    strict_1.default.deepEqual(await margin(w, id), ['0.00', '135.00', '135.00']);
    strict_1.default.equal(await compared(w, id), '135.00');
    strict_1.default.match(await w.recordPage(proof_jobs_js_1.JOB, id), /ordered 120\.00, billed 135\.00 CAD, 15\.00 more\./u);
    // What the customer was told and billed did not move by itself, and nobody
    // changed the line: it says nothing.
    strict_1.default.equal(await noteOf(w, line), 'Paid 120.00 plus 20 %');
    strict_1.default.equal(await soldAt(w, proof2_repair_stock_steps_js_1.WORK, line), '144.00');
    strict_1.default.equal(await w.totalOf(proof_jobs_js_1.BILL, first), '144.00');
    strict_1.default.match(await w.said(w.button(id, WORKS)), /Nothing new to bill/u);
    // A person decides about the difference; it is billed once.
    await w.create(proof2_repair_stock_steps_js_1.WORK, { line_number: '2', work: 'Grinding, the rest', paid: '15', sold_at: '18' }, { parent: id });
    const second = (await w.button(id, WORKS)).documentId;
    strict_1.default.equal(await w.issue(proof_jobs_js_1.BILL, second), '18.00');
    strict_1.default.match(await w.said(w.button(id, WORKS)), /Nothing new to bill/u);
    strict_1.default.equal(await w.voided(proof2_repair_stock_steps_js_1.OUTSIDE, bill), 'done');
    strict_1.default.deepEqual(await together(w, id), ['0.00', '120.00', '120.00']);
    strict_1.default.equal((await margin(w, id))[2], '0.00');
}
/** S33: billed at 110.00, cheaper than the 120.00 ordered. The bill names no
 * quantity, so the other 10.00 is still to come (ORDERED-PARTS-1). */
async function cheaperShop(w) {
    const { id, ordered, line } = await orderedOut(w, 'S33 cheaper');
    await w.outside(id, '110', ordered);
    strict_1.default.deepEqual(await together(w, id), ['110.00', '10.00', '120.00']);
    strict_1.default.match(await w.recordPage(proof_jobs_js_1.JOB, id), /ordered 120\.00, billed 110\.00 CAD\. The other 10\.00 still counts as ordered\./u);
    // Not billed to the customer yet: the cost is put right, the price stays,
    // and the line says what it would be.
    await w.edit(proof2_repair_stock_steps_js_1.WORK, line, { paid: '110' });
    strict_1.default.equal(await soldAt(w, proof2_repair_stock_steps_js_1.WORK, line), '144.00');
    strict_1.default.match(await noteOf(w, line), /Since then: Paid 110\.00 plus 20 %, which makes 132\.00, 12\.00 less than here/u);
    const first = (await w.button(id, WORKS)).documentId;
    strict_1.default.equal(await w.issue(proof_jobs_js_1.BILL, first), '144.00');
    // Nothing is credited by itself.
    strict_1.default.match(await w.said(w.button(id, WORKS)), /Nothing new to bill/u);
    strict_1.default.equal(await w.totalOf(proof_jobs_js_1.BILL, first), '144.00');
}
/** MARKUP-1: a cost that changes while its line stands on a bill. */
async function changedCost(w) {
    const { id } = await w.job('Changed cost', []);
    const line = await w.create(proof2_repair_stock_steps_js_1.WORK, { line_number: '1', work: 'Grinding', paid: '120' }, { parent: id });
    const press = async () => (await w.button(id, WORKS)).documentId;
    const draft = await press();
    strict_1.default.equal(await w.totalOf(proof_jobs_js_1.BILL, draft), '144.00');
    // On a draft: the price stays until a person empties it, up and down; it is
    // worked out again then, and never comes off the bill.
    for (const [paid, said, price] of [
        [
            '135',
            /makes 162\.00, 18\.00 more than here\. Empty this field/u,
            '162.00',
        ],
        [
            '110',
            /makes 132\.00, 30\.00 less than here\. Empty this field/u,
            '132.00',
        ],
    ]) {
        const before = await soldAt(w, proof2_repair_stock_steps_js_1.WORK, line);
        await w.edit(proof2_repair_stock_steps_js_1.WORK, line, { paid });
        strict_1.default.equal(await soldAt(w, proof2_repair_stock_steps_js_1.WORK, line), before);
        strict_1.default.match(await noteOf(w, line), said);
        await w.edit(proof2_repair_stock_steps_js_1.WORK, line, { sold_at: null });
        strict_1.default.equal(await soldAt(w, proof2_repair_stock_steps_js_1.WORK, line), price, 'it came off the bill');
        strict_1.default.equal(await press(), draft);
        strict_1.default.equal(await w.totalOf(proof_jobs_js_1.BILL, draft), price);
    }
    strict_1.default.equal(await w.issue(proof_jobs_js_1.BILL, draft), '132.00');
    // Issued: nobody can take it, so nobody is told to.
    for (const [paid, said] of [
        [
            '135',
            /It is on an issued bill, so it stays at 132\.00\. Now it would be 162\.00, 30\.00 more: put the difference on a line of its own/u,
        ],
        [
            '100',
            /It is on an issued bill, so it stays at 132\.00\. Now it would be 120\.00, 12\.00 less: give the difference back with a credit/u,
        ],
    ]) {
        await w.edit(proof2_repair_stock_steps_js_1.WORK, line, { paid });
        strict_1.default.match(await noteOf(w, line), said);
        strict_1.default.match(await w.said(w.edit(proof2_repair_stock_steps_js_1.WORK, line, { sold_at: null })), /issued/u);
        strict_1.default.equal(await soldAt(w, proof2_repair_stock_steps_js_1.WORK, line), '132.00');
        strict_1.default.equal(await w.totalOf(proof_jobs_js_1.BILL, draft), '132.00');
    }
}
/** MARKUP-1 (R8): the bill and the books take the price as it was rounded. */
async function roundedOnce(w) {
    const { id } = await w.job('Rounded once', []);
    const line = await w.create(proof2_repair_stock_steps_js_1.WORK, { line_number: '1', work: 'Hole', paid: '0.34' }, { parent: id });
    // 0.408: 0.41, and never worked out again from the cost.
    strict_1.default.equal(await soldAt(w, proof2_repair_stock_steps_js_1.WORK, line), '0.41');
    const owed = Number(await w.owed());
    const bill = (await w.button(id, WORKS)).documentId;
    strict_1.default.deepEqual(await lines(w, bill), ['0.41']);
    strict_1.default.equal(await w.issue(proof_jobs_js_1.BILL, bill), '0.41');
    strict_1.default.equal((Number(await w.owed()) - owed).toFixed(2), '0.41');
}
/** S34 */
async function finishing(w) {
    const filter = await w.item('Filter S34');
    await w.buy(filter, '20', '7.5');
    const { id, lines: parts } = await w.job('S34', [
        { item: filter, needed: '3', price: '18' },
    ]);
    await w.take(id, { quantities: [{ lineId: parts[0], quantity: '2' }] });
    const task = (name) => w.create(proof2_repair_stock_steps_js_1.TASK, { name }, { job: id });
    const [drain, weld] = [await task('Drain'), await task('Weld')];
    const run = await w.create(proof2_repair_stock_steps_js_1.CHECK, { line_number: '1', question: 'Test run' }, { parent: id });
    const refused = async (action, why) => strict_1.default.match(await w.said(w.move(proof_jobs_js_1.JOB, id, action)), why);
    await w.move(proof2_repair_stock_steps_js_1.TASK, drain, 'finish');
    await refused('complete', /Job tasks Weld is Open/u);
    await w.move(proof2_repair_stock_steps_js_1.TASK, weld, 'finish');
    const entry = await w.clockIn(id);
    await refused('complete', /Someone is still clocked in on S34/u);
    await w.clockOut(id, entry, 5);
    await refused('complete', /line 1 \(Test run\) has no Answer/u);
    await w.edit(proof2_repair_stock_steps_js_1.CHECK, run, { answer: `${proof_names_js_1.N}option.${proof2_repair_stock_steps_js_1.CHECK}_answer_good` });
    await complete(w, id);
    await refused('close_completed', /has 1 not taken from stock/u);
    await refused('close_anyway', /“Reason” on S34 is empty/u);
    await w.edit(proof_jobs_js_1.JOB, id, { reason: 'enough' });
    const running = await w.clockIn(id);
    await refused('close_anyway', /Someone is still clocked in on S34/u);
    await w.clockOut(id, running, 5);
    // Reopen asks for a reason too.
    await w.edit(proof_jobs_js_1.JOB, id, { reason: null });
    await refused('reopen', /“Reason” on S34 is empty/u);
    await w.edit(proof_jobs_js_1.JOB, id, { reason: 'enough' });
    await w.move(proof_jobs_js_1.JOB, id, 'close_anyway');
    strict_1.default.equal(await w.state(proof_jobs_js_1.JOB, id), 'closed_early');
    strict_1.default.match(await w.said(w.edit(proof_jobs_js_1.JOB, id, { reason: 'no' })), /MODULE_OPERATION_PRECONDITION_REFUSED/u);
    await w.move(proof_jobs_js_1.JOB, id, 'open_again');
    strict_1.default.equal(await w.state(proof_jobs_js_1.JOB, id), 'open');
    strict_1.default.equal(await w.shelf(filter), '18 / 135.00');
}
/** S34: Complete and a new task at one moment; exactly one goes through. */
async function atOnce(w) {
    for (let round = 0; round < 3; round += 1) {
        const { id } = await w.job(`S34 at once ${String(round)}`, []);
        const both = await Promise.all([
            w.said(complete(w, id)),
            w.said(w.create(proof2_repair_stock_steps_js_1.TASK, { name: 'Late' }, { job: id })),
        ]);
        strict_1.default.equal(both.filter((one) => one === 'done').length, 1, both.join(' | '));
    }
}
/** S36: a job on an issued invoice is not cancelled. */
async function cancelBilled(w) {
    const { id } = await w.job('S36', []);
    await w.create(proof2_repair_stock_steps_js_1.COST, { line_number: '1', cost: 'Look', paid: '0', sold_at: '50' }, { parent: id });
    const bill = (await w.button(id, COSTS)).documentId;
    await w.issue(proof_jobs_js_1.BILL, bill);
    strict_1.default.match(await w.said(w.move(proof_jobs_js_1.JOB, id, 'cancel')), /“Cancel” cannot go ahead: issued job invoice JI-\d+ stands on this record/u);
    strict_1.default.equal(await w.state(proof_jobs_js_1.BILL, bill), 'open', 'issued, and not void');
    // Void, and it is cancelled.
    strict_1.default.equal(await w.voided(proof_jobs_js_1.BILL, bill), 'done');
    strict_1.default.equal(await w.said(w.move(proof_jobs_js_1.JOB, id, 'cancel')), 'done');
    strict_1.default.match(await w.said(w.button(id, COSTS)), /Cancelled/u);
    // A new job with nothing on it can be archived.
    const empty = await w.job('S36 empty', [], { open: false });
    strict_1.default.equal(await w.archive(proof_jobs_js_1.JOB, empty.id), 'succeeded');
}
/** S26: a part added to an open job is held at once. */
async function asksForAPart(w) {
    const filter = await w.item('Filter S26');
    await w.buy(filter, '20', '7.5');
    const { id } = await w.job('S26', []);
    const line = await w.line(id, 1, { item: filter, needed: '2' });
    strict_1.default.equal(await held(w, line), 2);
    // And a part nobody has in the catalogue cannot be asked for.
    strict_1.default.match(await w.said(w.create(proof_jobs_js_1.PART_LINE, {
        line_number: '2',
        description: 'bracket, about 20 cm',
        needed: '1',
        price: '0',
        charge: '0',
    }, { parent: id })), /MODULE_REQUIRED_RELATION_MISSING/u);
    // Undo: she removes the line.
    strict_1.default.equal(await w.archive(proof_jobs_js_1.PART_LINE, line), 'succeeded');
    strict_1.default.equal(await held(w, line), 0);
    strict_1.default.equal(await w.shelf(filter), '20 / 150.00');
}
/** S37: a Draft job is not billed. */
async function draftBill(w) {
    const { id } = await w.job('S37', [], { open: false });
    await w.create(proof2_repair_stock_steps_js_1.COST, { line_number: '1', cost: 'Look', paid: '0', sold_at: '50' }, { parent: id });
    strict_1.default.match(await w.said(w.button(id, COSTS)), /Draft/u);
    strict_1.default.match(await w.said(w.button(id, w.TAKEN)), /Nothing new to bill/u);
}
/**
 * S41: what the other company has, before and after all of this. It holds no
 * stock: the demo's host records stock for its first company only
 * (`INVENTORY_POSTING_CONFIGURATION_UNDECLARED` for another one).
 */
async function southfield(w) {
    const filter = await w.item('Filter of Southfield');
    const { id } = await w.job('Southfield', [{ item: filter, needed: '3', price: '18' }], { open: false });
    await w.clocked(id, 30);
    const bill = await w.create(proof_jobs_js_1.BILL, { name: 'Southfield', currency: 'CAD' }, { customer: w.customer });
    await w.create(`${proof_jobs_js_1.BILL}_lines`, { line_number: '1', item: 'Work', amount: '100' }, { parent: bill });
    await w.issue(proof_jobs_js_1.BILL, bill);
    return async () => ({
        shelf: await w.shelf(filter),
        books: await w.ledger(),
        jobs: await w.all(proof_jobs_js_1.JOB),
        invoices: await w.all(proof_jobs_js_1.BILL),
        held: (await w.all('reservation')).length,
        page: await w.recordPage(proof_jobs_js_1.JOB, id),
    });
}
