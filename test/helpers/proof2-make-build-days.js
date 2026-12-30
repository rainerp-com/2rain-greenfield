"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.cartsWithoutLabour = cartsWithoutLabour;
exports.cartSold = cartSold;
exports.thirds = thirds;
exports.unitRecords = unitRecords;
exports.costAndMargin = costAndMargin;
exports.neverInvoices = neverInvoices;
exports.outsideWork = outsideWork;
exports.missingParts = missingParts;
exports.whoWaits = whoWaits;
exports.kitParts = kitParts;
exports.cancelling = cancelling;
exports.hoursOfTasks = hoursOfTasks;
/**
 * PROOF-2, SCENARIOS-MAKE.md: the scenarios of the workshop: what is built
 * goes into stock and into the fleet, hours belong to a task, parts are
 * ordered, held, taken and put back, and what a work order cost. Every
 * expected figure is the scenario's own; where the program gives another one,
 * the function returns it and its test says so.
 */
const time_totals_js_1 = require("../../packages/canonical-model/src/time-totals.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const proof2_make_build_js_1 = require("./proof2-make-build.js");
const proof2_make_world_js_1 = require("./proof2-make-world.js");
const proof_names_js_1 = require("./proof-names.js");
const unit_stock_world_js_1 = require("./unit-stock-world.js");
const NONE = '0 / 0.00';
/** The live records of units, by their number. */
const fleetOf = async (w) => new Map((await w.world.list(`${proof_names_js_1.N}query.${proof2_make_build_js_1.CART}_list`)).map((unit) => [
    String(unit.values[`${proof_names_js_1.N}field.${proof2_make_build_js_1.CART}_name`]),
    unit.recordId,
]));
const list = async (w, type) => (await w.world.list(`${proof_names_js_1.N}query.${type}_list`)).length;
/** The page of a work order from its money on. */
const moneyOf = async (w, job) => {
    const page = await w.page(proof2_make_build_js_1.JOB, job);
    return page.slice(page.indexOf('Profit and loss'));
};
/** An amount agreed on a work order, billed to 100 % and issued. */
const billed = async (w, job, agreed) => {
    const price = await w.create(proof2_make_build_js_1.PRICE, { line_number: '1', section: 'All', agreed }, { parent: job });
    const bill = (await w.press(`${proof2_make_build_js_1.JOB}_customer_invoices_generate`, {
        ...(await w.onRecord(proof2_make_build_js_1.JOB, job)),
        shares: [{ lineId: price, upTo: '100' }],
    })).capabilityResult;
    await w.edit(proof2_make_build_js_1.TYPES.invoice, bill.documentId, { document_date: (0, proof2_make_world_js_1.day)() });
    await w.posted(`${proof2_make_build_js_1.TYPES.invoice}_action_issue`, bill.documentId);
    return bill.documentId;
};
/** 2: two carts of 420.00, 131.00 and 102.00, and 6.5 hours at 38.00. */
async function twoCarts(w) {
    const frame = await w.item('FRAME');
    const axle = await w.item('AXLE');
    const cart = await w.item('CART', {
        tracking: `${proof_names_js_1.N}option.item_tracking_unit`,
    });
    await (await w.buy([
        [frame, '10', '140'],
        [axle, '10', '65.5'],
    ])).receive();
    const net = await w.since();
    const job = await w.job('Two carts', [
        [frame, '3'],
        [axle, '2'],
    ], { how_many: '2' }, { makes: cart, rents_out_at: await w.outPlace() });
    const slip = await w.take(job.id);
    await w.payRate(job.id, '38', (0, proof2_make_world_js_1.day)(40));
    await w.clocked(proof2_make_build_js_1.JOB, job.id, 390);
    await w.outside(job.id, '102');
    strict_1.default.deepEqual([await w.shelf(frame), await w.shelf(axle)], ['7 / 980.00', '8 / 524.00']);
    return { frame, axle, cart, job, slip, net };
}
/** The cost without labour, over both carts; then everything back. */
async function cartsWithoutLabour(w, 
/** What the accounts gained while the carts are built. */
whileBuilding) {
    const { frame, axle, cart, job, slip, net } = await twoCarts(w);
    // The parts and the coating stand on the work order until it is finished.
    const building = await net();
    whileBuilding(building);
    strict_1.default.match(await moneyOf(w, job.id), /0 of 2 finished and in stock\. CAD 653\.00 of cost stands on this record/u);
    // 41: a number is asked for, and each piece has its own.
    strict_1.default.match(await (0, proof2_make_world_js_1.refused)(w.finish(job.id, cart, [['1']])), /goes into stock with its own number/u);
    strict_1.default.match(await (0, proof2_make_world_js_1.refused)(w.finish(job.id, cart, [
        ['1', 'CART-01'],
        ['1', 'cart-01'],
    ])), /Number cart-01 is here twice/iu);
    strict_1.default.equal(await w.shelf(cart), NONE);
    const first = await w.finish(job.id, cart, [['1', 'CART-01']]);
    strict_1.default.equal(await w.shelf(cart), '1 / 326.50', 'one cart does not carry half of the cost');
    strict_1.default.notEqual(await (0, proof2_make_world_js_1.refused)(w.finish(job.id, cart, [['1', 'CART-01']])), 'done', 'a number was used twice');
    const second = await w.finish(job.id, cart, [['1', 'CART-02']]);
    strict_1.default.equal(await w.shelf(cart), '2 / 653.00');
    strict_1.default.deepEqual(await net(), { '1200': '102.00', '2000': '-102.00' });
    // A second press makes nothing.
    strict_1.default.match(await (0, proof2_make_world_js_1.refused)(w.finish(job.id, cart, [['1', 'CART-03']])), /All 2 of this record are already finished/u);
    strict_1.default.equal(await w.shelf(cart), '2 / 653.00');
    // Out on hire, the finish is not undone; back again, it is.
    const units = await (0, unit_stock_world_js_1.unitStockWorld)(w.world, w.pool, {
        role: 'equipment',
        values: {},
    });
    // 41: the finish made the record of each cart, and no other.
    const fleet = await fleetOf(w);
    strict_1.default.deepEqual([...fleet.keys()].sort(), ['CART-01', 'CART-02']);
    const unit = fleet.get('CART-01');
    const visit = await units.confirmedVisit(unit);
    const gone = await visit.handOver();
    strict_1.default.match(await (0, proof2_make_world_js_1.refused)(w.takeOut(first, ['1'])), /were moved to another place after these were finished/u, 'the finish of a cart that is out on hire was undone');
    strict_1.default.equal(await w.shelf(cart), '2 / 653.00');
    await visit.giveBack(gone.revision);
    const held = await w.shelf(cart);
    for (const one of [second, first])
        await w.takeOut(one, ['1']);
    strict_1.default.equal(await w.shelf(cart), NONE);
    strict_1.default.equal((await fleetOf(w)).size, 0, 'a record stayed without its cart');
    strict_1.default.deepEqual(await net(), building);
    await w.putBack(slip, ['3', '2']);
    strict_1.default.deepEqual([await w.shelf(frame), await w.shelf(axle)], ['10 / 1400.00', '10 / 655.00']);
    strict_1.default.deepEqual(await net(), { '2000': '-102.00', '6000': '102.00' });
    /** What the stock says of both carts once one is in the fleet. */
    return held;
}
/** One of the two sold for 700.00: what its sale cost. */
async function cartSold(w) {
    const { cart, job, net } = await twoCarts(w);
    await w.finish(job.id, cart, [['1', 'CART-11']]);
    const second = await w.finish(job.id, cart, [['1', 'CART-12']]);
    const before = await net();
    await w.sell(cart, '700', 'CART-12');
    const after = await net();
    strict_1.default.equal(after['4000'], '-700.00');
    strict_1.default.equal(await w.shelf(cart), '1 / 326.50');
    // What is sold is not taken out of stock again, and it is named.
    strict_1.default.match(await (0, proof2_make_world_js_1.refused)(w.takeOut(second, ['1'])), /CART-12 stays in stock\. Stock of this item left after these goods were finished/u);
    strict_1.default.ok((await fleetOf(w)).has('CART-12'));
    return { before: before['5000'] ?? '0.00', cost: after['5000'] };
}
/** 2: 1,000.00 over three units. */
async function thirds(w) {
    const bar = await w.item('BAR');
    const wheel = await w.item('WHEEL');
    await (await w.buy([[bar, '1', '1000']])).receive();
    const job = await w.job('Three wheels', [[bar, '1']], { how_many: '3' }, { makes: wheel });
    await w.take(job.id);
    const values = [];
    let before = 0;
    for (let k = 0; k < 3; k += 1) {
        await w.finish(job.id, wheel, [['1']]);
        const now = Number((await w.shelf(wheel)).split(' / ')[1]);
        strict_1.default.ok(now - before < 334, 'one of three units carries all of the cost');
        values.push((now - before).toFixed(2));
        before = now;
    }
    strict_1.default.equal(before, 1000);
    return values.sort().reverse();
}
/** 41: each finished unit is a record, made once, and archived it stays so. */
async function unitRecords(w) {
    const { cart, job } = await twoCarts(w);
    const before = await fleetOf(w);
    const made = async () => [...(await fleetOf(w)).keys()].filter((name) => !before.has(name)).sort();
    strict_1.default.match(await (0, proof2_make_world_js_1.refused)(w.finish(job.id, cart, [['1']])), /goes into stock with its own number/u);
    strict_1.default.deepEqual(await made(), []);
    await w.finish(job.id, cart, [['1', 'SN-1']]);
    const second = await w.finish(job.id, cart, [['1', 'SN-2']]);
    const both = await made();
    strict_1.default.notEqual(await (0, proof2_make_world_js_1.refused)(w.finishAgain(second)), 'done');
    strict_1.default.notEqual(await (0, proof2_make_world_js_1.refused)(w.finish(job.id, cart, [['1', 'SN-1']])), 'done');
    strict_1.default.deepEqual(await made(), both);
    // Undo: SN-2 is archived before use. SN-1 stays; pressing makes no SN-2.
    await w.archive(proof2_make_build_js_1.CART, (await fleetOf(w)).get('SN-2'));
    strict_1.default.notEqual(await (0, proof2_make_world_js_1.refused)(w.finishAgain(second)), 'done');
    return { both, after: await made() };
}
/** 26 and 28: 4 clamps at 7.25, 2.25 hours at 38.00, 98.00 outside, 600.00. */
async function costAndMargin(w) {
    const clamp = await w.item('CLAMP');
    await (await w.buy([[clamp, '10', '7.25']])).receive();
    const net = await w.since();
    const job = await w.job('Section', [[clamp, '4']]);
    const slip = await w.take(job.id);
    strict_1.default.deepEqual(await net(), { '1200': '-29.00', '5000': '29.00' });
    await w.clocked(proof2_make_build_js_1.JOB, job.id, 135);
    await w.payRate(job.id, '38', (0, proof2_make_world_js_1.day)(40));
    await w.outside(job.id, '98');
    await billed(w, job.id, '600');
    const one = (figures) => new RegExp(`Currency Billed Posted cost Labour \\(not posted\\) All cost Margin CAD ${figures.replaceAll('.', '\\.')} `, 'u');
    const whole = one('600.00 127.00 85.50 212.50 387.50');
    const page = await moneyOf(w, job.id);
    strict_1.default.match(page, whole);
    strict_1.default.equal(page.match(/Margin (?:CAD|after)|less cost/gu)?.length, 1, 'more than one margin stands on the page');
    // Another rate from tomorrow changes nothing.
    await w.payRate(job.id, '40', (0, proof2_make_world_js_1.day)(-1));
    strict_1.default.match(await moneyOf(w, job.id), whole);
    // Undo: one clamp back, then all of them.
    await w.putBack(slip, ['1']);
    strict_1.default.equal((await net())['5000'], '21.75');
    await w.putBack(slip, ['3']);
    strict_1.default.equal((await net())['5000'], undefined);
    strict_1.default.match(await moneyOf(w, job.id), one('600.00 98.00 85.50 183.50 416.50'));
    return / 212\.50 ([\d,.]+\d) /u.exec(page)?.[1];
}
/** 36: a work order of 130.00 in parts is closed: nothing is billed by it. */
async function neverInvoices(w) {
    const part = await w.item('KIT');
    await (await w.buy([[part, '1', '130']])).receive();
    const job = await w.job('W-1', [[part, '1']]);
    const net = await w.since();
    await w.take(job.id);
    await w.clocked(proof2_make_build_js_1.JOB, job.id, 300);
    const invoices = await list(w, proof2_make_build_js_1.TYPES.invoice);
    await w.move(proof2_make_build_js_1.JOB, job.id, 'close');
    strict_1.default.equal(await list(w, proof2_make_build_js_1.TYPES.invoice), invoices);
    const cost = { '1200': '-130.00', '5000': '130.00' };
    strict_1.default.deepEqual(await net(), cost);
    const open = await w.job('Section of W-1', []);
    const invoice = await billed(w, open.id, '600');
    strict_1.default.deepEqual(await net(), {
        ...cost,
        '1100': '600.00',
        '4000': '-600.00',
    });
    // Undo: the invoice void, the cost stays.
    strict_1.default.equal(await w.tried(`${proof2_make_build_js_1.TYPES.invoice}_action_void`, await w.onRecord(proof2_make_build_js_1.TYPES.invoice, invoice, {})), 'succeeded');
    strict_1.default.deepEqual(await net(), cost);
}
/** 27: outside work ordered at 102.00 and billed at 98.00. */
async function outsideWork(w) {
    const coating = await w.item('COATING', {
        inventory_policy: `${proof_names_js_1.N}option.item_inventory_policy_non_stocked`,
    });
    const job = await w.job('Coated', [[coating, '1']], {}, {}, false);
    await w.buy([[coating, '1', '102']], { forLine: job.lines[0] });
    const ordered = await w.page(proof2_make_build_js_1.JOB, job.id);
    const net = await w.since();
    const bill = await w.outside(job.id, '98');
    strict_1.default.match(await moneyOf(w, job.id), /Cost CAD 0\.00 0\.00 98\.00 98\.00 /u);
    strict_1.default.deepEqual(await net(), { '2000': '-98.00', '6000': '98.00' });
    // Undo: the bill void, nothing of it is left on the work order.
    strict_1.default.equal(await w.tried(`${proof2_make_build_js_1.OUTSIDE}_action_void`, await w.onRecord(proof2_make_build_js_1.OUTSIDE, bill, {})), 'succeeded');
    strict_1.default.deepEqual(await net(), {});
    strict_1.default.match(await moneyOf(w, job.id), /Cost CAD 0\.00 0\.00 0\.00 0\.00 /u);
    return ordered;
}
/** 23: a missing part is ordered and kept for the work order. */
async function missingParts(w) {
    const valve = await w.item('VALVE');
    await (await w.buy([[valve, '2', '10']])).receive();
    const job = await w.job('Valves', [[valve, '5']], {}, {}, false);
    const page = () => w.page(proof2_make_build_js_1.JOB, job.id);
    strict_1.default.match(await page(), /Sample VALVE: 3 EA still to order\./u);
    // The 2 on the shelf are held at once, and the page says what is short.
    await w.move(proof2_make_build_js_1.JOB, job.id, 'open');
    const opened = await page();
    const order = await w.buy([[valve, '3', '12']], { forLine: job.lines[0] });
    strict_1.default.match(await page(), /Line 1 · Sample VALVE Order 3 EA — 0 EA/u);
    await order.receive();
    strict_1.default.match(await page(), /5 EA here and held for this record\. Nobody else can take it\./u);
    const other = await w.job('Other', [[valve, '1']]);
    strict_1.default.match(await w.page(proof2_make_build_js_1.JOB, other.id), /Sample VALVE: 1 EA still to order\./u);
    const net = await w.since();
    const slip = await w.take(job.id);
    strict_1.default.equal((await net())['5000'], '56.00');
    strict_1.default.equal(await w.shelf(valve), NONE);
    await w.putBack(slip, ['5']);
    strict_1.default.deepEqual(await net(), {});
    strict_1.default.equal(await w.shelf(valve), '5 / 56.00');
    return opened;
}
/** 24: six that name nobody, and two work orders that wait for four each. */
async function whoWaits(w) {
    const seal = await w.item('SEAL');
    const [k, l] = [
        await w.job('K', [[seal, '4']], {}, {}, false),
        await w.job('L', [[seal, '4']], {}, {}, false),
    ];
    await (await w.buy([[seal, '6', '1']])).receive();
    const here = async (id) => /(\d+) EA here and held for this record/u.exec(await w.page(proof2_make_build_js_1.JOB, id))?.[1] ?? '0';
    const held = [await here(k.id), await here(l.id)];
    // Whoever presses Open first gets them, here the younger one; the other
    // opens too and holds the 2 that are left.
    await w.move(proof2_make_build_js_1.JOB, l.id, 'open');
    await w.move(proof2_make_build_js_1.JOB, k.id, 'open');
    strict_1.default.deepEqual([await here(l.id), await here(k.id)], ['4', '2']);
    // Undo: what the cancelled one lets go serves the one that still waits.
    await w.edit(proof2_make_build_js_1.JOB, l.id, { reason: 'Later' });
    await w.move(proof2_make_build_js_1.JOB, l.id, 'cancel');
    strict_1.default.deepEqual([await here(l.id), await here(k.id)], ['0', '4']);
    return held;
}
/** 25: parts and materials, each needed once; and what is not stock. */
async function kitParts(w) {
    const [latch, bolt, tube] = [
        await w.item('LATCH'),
        await w.item('BOLT'),
        await w.item('TUBE'),
    ];
    const service = await w.item('SERVICE', {
        inventory_policy: `${proof_names_js_1.N}option.item_inventory_policy_non_stocked`,
    });
    await (await w.buy([
        [latch, '2', '3'],
        [bolt, '8', '1'],
        [tube, '30', '3.2'],
    ])).receive();
    const job = await w.job('Kit', [
        [latch, '2'],
        [bolt, '8'],
        [tube, '30'],
    ]);
    const page = await w.page(proof2_make_build_js_1.JOB, job.id);
    for (const [name, count] of [
        ['LATCH', '2'],
        ['BOLT', '8'],
        ['TUBE', '30'],
    ]) {
        strict_1.default.match(page, new RegExp(`Sample ${name} EA ${count} 0 0 ${count}`, 'u'));
        strict_1.default.equal(page.match(new RegExp(`· Sample ${name} EA`, 'gu'))?.length, 1);
    }
    // Undo: cancelled, nothing is held, and stock is as it was.
    await w.edit(proof2_make_build_js_1.JOB, job.id, { reason: 'Not wanted' });
    await w.move(proof2_make_build_js_1.JOB, job.id, 'cancel');
    strict_1.default.deepEqual([await w.shelf(latch), await w.shelf(bolt), await w.shelf(tube)], ['2 / 6.00', '8 / 8.00', '30 / 96.00']);
    await w.job('Free again', [[tube, '30']]);
    return (0, proof2_make_world_js_1.refused)(w.job('Bought in', [[service, '1']]));
}
/** 38: what stops a work order from being cancelled. */
async function cancelling(w) {
    const part = await w.item('PIN');
    await (await w.buy([[part, '1', '5']])).receive();
    const job = await w.job('Stop', [[part, '1']]);
    strict_1.default.match(await (0, proof2_make_world_js_1.refused)(w.move(proof2_make_build_js_1.JOB, job.id, 'cancel')), /“Reason” on Stop is empty/u);
    await w.edit(proof2_make_build_js_1.JOB, job.id, { reason: 'Drawing withdrawn' });
    const entry = await w.clockIn(proof2_make_build_js_1.JOB, job.id);
    strict_1.default.match(await (0, proof2_make_world_js_1.refused)(w.move(proof2_make_build_js_1.JOB, job.id, 'cancel')), /clocked in/u);
    await w.clockOut(proof2_make_build_js_1.JOB, job.id, entry, 30);
    const slip = await w.take(job.id);
    strict_1.default.match(await (0, proof2_make_world_js_1.refused)(w.move(proof2_make_build_js_1.JOB, job.id, 'cancel')), /still has parts from stock/u);
    await w.putBack(slip, ['1']);
    await w.move(proof2_make_build_js_1.JOB, job.id, 'cancel');
    strict_1.default.equal(await w.state(proof2_make_build_js_1.JOB, job.id), 'cancelled');
}
/** 22 and 12: hours belong to a task, and to its section. */
async function hoursOfTasks(w) {
    const section = (name) => w.create(proof2_make_build_js_1.SECTION, { name });
    const [p, q] = [await section('P'), await section('Q')];
    const job = await w.job('W-12', []);
    let n = 0;
    const task = (name, of, planned) => w.create(proof2_make_build_js_1.TASK, {
        line_number: String((n += 1)),
        task: name,
        ...(planned && { planned }),
    }, { parent: job.id, of_section: of });
    const weld = await task('Weld', p, '2');
    const grind = await task('Grind', p);
    const paint = await task('Paint', q, '2');
    const hours = async (type, id, onPage = false) => {
        const record = await w.world.read(type, id);
        const { values } = onPage ? (0, time_totals_js_1.withRunningClocks)(record) : record;
        const key = Object.keys(values).find((one) => /_hours(?:_so_far)?$/u.test(one));
        return Number(values[key] ?? 0).toFixed(2);
    };
    await w.clocked(proof2_make_build_js_1.TASK, weld, 90);
    await w.clocked(proof2_make_build_js_1.TASK, grind, 45);
    strict_1.default.equal(await hours(proof2_make_build_js_1.SECTION, p), '2.25');
    // One clock at a time.
    const running = await w.clockIn(proof2_make_build_js_1.TASK, weld);
    strict_1.default.match(await (0, proof2_make_world_js_1.refused)(w.press(`${proof2_make_build_js_1.TASK}_clock_in`, { recordId: grind })), /timeClock\.alreadyClockedIn/u);
    await w.runsOn(30);
    const withRunning = {
        shown: await hours(proof2_make_build_js_1.SECTION, p, true),
        ended: await hours(proof2_make_build_js_1.SECTION, p),
    };
    await w.clockOut(proof2_make_build_js_1.TASK, weld, running, 30);
    strict_1.default.equal(await hours(proof2_make_build_js_1.SECTION, p), '2.75');
    // 12: another section on the same work order.
    await w.clocked(proof2_make_build_js_1.TASK, grind, 15);
    await w.clocked(proof2_make_build_js_1.TASK, paint, 120);
    strict_1.default.deepEqual([
        await hours(proof2_make_build_js_1.JOB, job.id),
        await hours(proof2_make_build_js_1.SECTION, p),
        await hours(proof2_make_build_js_1.SECTION, q),
    ], ['5.00', '3.00', '2.00']);
    return withRunning;
}
void proof2_make_build_js_1.PART;
