"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.costOn = exports.onOrder = exports.things = exports.OFFICE = exports.FLOOR = void 0;
exports.quoteToOrder = quoteToOrder;
exports.whatIsNeeded = whatIsNeeded;
exports.askAndApprove = askAndApprove;
exports.inTwoParts = inTwoParts;
exports.receivedLineTyped = receivedLineTyped;
exports.freightAndPay = freightAndPay;
exports.material = material;
/**
 * TASKS-MAKING: tasks 11, 12, 13, 16, 22 and 25 of the forty: from a quote to
 * the material on the work order. Each task is done with the text's own
 * amounts, taken back, and done once more, so that the next one can start.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const proof_names_js_1 = require("./proof-names.js");
const tasks_making_shop_js_1 = require("./tasks-making-shop.js");
const tasks_making_world_js_1 = require("./tasks-making-world.js");
exports.FLOOR = 'Shop floor';
exports.OFFICE = 'Office';
/** The goods and the people the tasks name. */
const things = async (s) => ({
    bar: await s.item('Steel bar'),
    kit: await s.item('Hinge kit'),
    frame: await s.item('Frame', {
        tracking: 'northstar.app:option.item_tracking_unit',
    }),
    delmar: await s.party('Delmar Gates'),
    steel: await s.party('Steel supplier'),
    carrier: await s.party('Carrier'),
});
exports.things = things;
/** 11: 4 frames at 310.00, quoted, and ordered by one press. */
async function quoteToOrder(s, of) {
    await s.day(3);
    await s.works(exports.FLOOR);
    const omar = s.other;
    const before = await s.books();
    const quote = await omar.create(tasks_making_shop_js_1.QUOTE, { name: 'Delmar Gates, 4 frames', currency: 'CAD' }, { customer: of.delmar, location: s.place });
    await omar.create(`${tasks_making_shop_js_1.QUOTE}_lines`, {
        line_number: '1',
        description: 'Frame',
        ordered: '4',
        unit_price: '310',
    }, { parent: quote, product: of.frame });
    const make = async () => omar.press(`${tasks_making_shop_js_1.QUOTE}_sales_orders_generate`, await omar.onRecord(tasks_making_shop_js_1.QUOTE, quote));
    const older = new Set((await s.all(tasks_making_shop_js_1.SALE)).map(({ recordId }) => recordId));
    const orders = async () => (await s.all(tasks_making_shop_js_1.SALE)).filter(({ recordId }) => !older.has(recordId));
    await make();
    const check = async (id) => {
        // It names the customer and the quote.
        strict_1.default.match(await omar.page(tasks_making_shop_js_1.SALE, id), /Customer Delmar Gates .*Quote Delmar Gates, 4 frames /u);
        const lines = await s.lines(tasks_making_shop_js_1.SALE, id);
        strict_1.default.deepEqual(lines.map((one) => ['ordered', 'unit_price', 'amount'].map((name) => Number(one.values[(0, proof_names_js_1.field)(`${tasks_making_shop_js_1.SALE}_lines_${name}`)]).toFixed(2))), [['4.00', '310.00', '1240.00']]);
    };
    const [first, ...more] = await orders();
    strict_1.default.equal(more.length, 0);
    await check(first.recordId);
    // A second press makes no second order.
    strict_1.default.match(await (0, tasks_making_world_js_1.said)(make()), /this record already raised one/u);
    strict_1.default.equal((await orders()).length, 1);
    // Undo: the order is cancelled, and the quote can be ordered again, once.
    // Only an open one can be cancelled.
    await omar.move(tasks_making_shop_js_1.SALE, first.recordId, 'open');
    await omar.move(tasks_making_shop_js_1.SALE, first.recordId, 'cancel');
    await make();
    const again = (await orders()).filter(({ recordId }) => recordId !== first.recordId);
    strict_1.default.equal(again.length, 1);
    await check(again[0].recordId);
    strict_1.default.match(await (0, tasks_making_world_js_1.said)(make()), /this record already raised one/u);
    strict_1.default.deepEqual(await s.books(), before, 'an entry was made');
    await omar.move(tasks_making_shop_js_1.SALE, again[0].recordId, 'open');
    return again[0].recordId;
}
/** 12: what 5 frames need, by their parts list. */
async function whatIsNeeded(s, of) {
    await s.day(4);
    await s.works(exports.FLOOR);
    const omar = s.other;
    const before = await s.books();
    const list = await omar.create(tasks_making_shop_js_1.LIST, { name: 'Frame', makes: '1' }, { makes_item: of.frame });
    for (const [n, item, qty, description] of [
        ['1', of.bar, '4', 'Steel bar'],
        ['2', of.kit, '1', 'Hinge kit'],
    ])
        await omar.create(`${tasks_making_shop_js_1.LIST}_lines`, { line_number: n, description, qty }, { parent: list, item });
    const create = () => omar.create(tasks_making_shop_js_1.WORK, { name: 'Five frames', how_many: '5' }, { location: s.place, makes: of.frame, list });
    let work = await create();
    const read = async () => {
        const page = await omar.page(tasks_making_shop_js_1.WORK, work);
        const missing = (name) => new RegExp(`${name}: (\\d+) EA still to order\\.`, 'u').exec(page)?.[1] ??
            '0';
        return [missing('Steel bar'), missing('Hinge kit')];
    };
    const needed = async () => (await s.lines(tasks_making_shop_js_1.WORK, work))
        .map(({ values }) => Number(values[(0, proof_names_js_1.field)(`${tasks_making_shop_js_1.PART}_needed`)]))
        .sort((a, b) => b - a);
    await omar.fill(tasks_making_shop_js_1.WORK, 'list', work);
    strict_1.default.deepEqual(await needed(), [20, 5]);
    strict_1.default.deepEqual([await s.shelf(of.bar), await s.shelf(of.kit)], ['0 / 0.00', '0 / 0.00']);
    strict_1.default.deepEqual(await read(), ['20', '5']);
    // Undo: 4 instead of 5. The button fills an empty list only, so the two
    // lines are taken off first.
    await omar.edit(tasks_making_shop_js_1.WORK, work, { how_many: '4' });
    const refill = async () => {
        for (const { recordId } of await s.lines(tasks_making_shop_js_1.WORK, work))
            await omar.press(`${tasks_making_shop_js_1.PART}_archive`, await omar.onRecord(tasks_making_shop_js_1.PART, recordId));
        await omar.fill(tasks_making_shop_js_1.WORK, 'list', work);
    };
    await refill();
    strict_1.default.deepEqual(await needed(), [16, 4]);
    strict_1.default.deepEqual(await read(), ['16', '4']);
    // Cancelled, nothing is needed. Only an open one can be cancelled.
    await omar.move(tasks_making_shop_js_1.WORK, work, 'open');
    await omar.move(tasks_making_shop_js_1.WORK, work, 'cancel');
    const cancelled = {
        toOrder: await read(),
        /** What the store's own list still promises of the bars. */
        committed: (await s.stockRow(of.bar)).Committed,
    };
    // Once more, for the days that follow: opened, it waits for its parts.
    const again = await create();
    await omar.fill(tasks_making_shop_js_1.WORK, 'list', again);
    await omar.move(tasks_making_shop_js_1.WORK, again, 'open');
    work = again;
    strict_1.default.deepEqual(await needed(), [20, 5]);
    strict_1.default.deepEqual(await read(), ['20', '5']);
    strict_1.default.deepEqual(await s.books(), before, 'an entry was made');
    return { work, cancelled };
}
/** 13: asked by one person, answered by another. */
async function askAndApprove(s, of) {
    await s.day(4);
    await s.works(exports.FLOOR);
    const omar = s.other;
    const before = await s.books();
    const request = await omar.create(tasks_making_shop_js_1.REQUEST, {
        name: 'Bars and kits',
        currency: 'CAD',
    });
    const lines = [];
    for (const [n, product, quantity, unit_price, description] of [
        ['1', of.bar, '20', '14', 'Steel bar'],
        ['2', of.kit, '6', '22', 'Hinge kit'],
    ])
        lines.push(await omar.create(`${tasks_making_shop_js_1.REQUEST}_lines`, { line_number: n, description, quantity, unit_price }, { parent: request, product }));
    const total = async () => Number(await s.value(tasks_making_shop_js_1.REQUEST, request, 'total'));
    // Without a yes the press is refused, and the asker is offered no yes.
    strict_1.default.match(await (0, tasks_making_world_js_1.said)(omar.move(tasks_making_shop_js_1.REQUEST, request, 'agree')), /MODULE_MOVE_APPROVAL_REQUIRED/u);
    const first = await omar.ask(tasks_making_shop_js_1.REQUEST, request, 'agree');
    strict_1.default.doesNotMatch(await omar.page(tasks_making_shop_js_1.REQUEST, request), /\bApprove\b/u);
    strict_1.default.equal((await omar.waiting()).filter(({ approvalId }) => approvalId === first)
        .length, 0);
    strict_1.default.notEqual(await omar.answer(first, true, 'Mine').catch(String), 'decided');
    strict_1.default.equal(await s.state(tasks_making_shop_js_1.REQUEST, request), 'draft');
    strict_1.default.ok((await s.nora.waiting()).some(({ approvalId }) => approvalId === first));
    // Undo: refused with a reason; Omar changes it and asks again.
    strict_1.default.equal(await s.nora.answer(first, false, 'Four bars short'), 'decided');
    strict_1.default.match(await omar.page(tasks_making_shop_js_1.REQUEST, request), /Four bars short/u);
    await omar.edit(`${tasks_making_shop_js_1.REQUEST}_lines`, lines[0], { quantity: '24' });
    strict_1.default.equal(await total(), 468);
    strict_1.default.deepEqual((await s.lines(tasks_making_shop_js_1.REQUEST, request)).map(({ values }) => Number(values[(0, proof_names_js_1.field)(`${tasks_making_shop_js_1.REQUEST}_lines_amount`)]).toFixed(2)), ['336.00', '132.00']);
    strict_1.default.match(await (0, tasks_making_world_js_1.said)(omar.move(tasks_making_shop_js_1.REQUEST, request, 'agree')), /MODULE_MOVE_APPROVAL_REQUIRED/u);
    const second = await omar.ask(tasks_making_shop_js_1.REQUEST, request, 'agree');
    strict_1.default.equal(await s.nora.answer(second, true, 'Needed'), 'decided');
    await omar.move(tasks_making_shop_js_1.REQUEST, request, 'agree');
    strict_1.default.equal(await s.state(tasks_making_shop_js_1.REQUEST, request), 'agreed');
    strict_1.default.deepEqual(await s.books(), before, 'an entry was made');
    strict_1.default.equal(await s.shelf(of.bar), '0 / 0.00');
    return request;
}
/** 16: ordered on day 7, 16 and 6 that day, 8 more on day 9. */
async function inTwoParts(s, of) {
    await s.day(7);
    await s.works(exports.FLOOR);
    const omar = s.other;
    const goods = [
        [of.bar, '24', '14', '336', 'Steel bar'],
        [of.kit, '6', '22', '132', 'Hinge kit'],
    ];
    const order = await omar.create(tasks_making_shop_js_1.ORDER, { name: 'Bars and kits', currency: 'CAD' }, { supplier: of.steel, location: s.place });
    const lines = [];
    for (const [k, [product, ordered, unit_price, amount, description]] of [
        ...goods.entries(),
    ])
        lines.push(await omar.create(`${tasks_making_shop_js_1.ORDER}_lines`, {
            line_number: String(k + 1),
            description,
            ordered,
            unit: 'EA',
            unit_price,
            amount,
        }, { parent: order, product }));
    await omar.move(tasks_making_shop_js_1.ORDER, order, 'open');
    const receive = async (name, counts) => {
        const receipt = await omar.create(tasks_making_shop_js_1.RECEIPT, { name, currency: 'CAD', received_at: s.moment() }, { purchase_order: order, location: s.place });
        const made = [];
        for (const [k, received] of counts.entries())
            if (received)
                made.push(await omar.create(`${tasks_making_shop_js_1.RECEIPT}_lines`, {
                    line_number: String(k + 1),
                    description: goods[k][4],
                    received,
                    unit: 'EA',
                    unit_cost: goods[k][2],
                }, {
                    parent: receipt,
                    product: goods[k][0],
                    origin: lines[k],
                    stock_location: s.place,
                }));
        await omar.move(tasks_making_shop_js_1.RECEIPT, receipt, 'mark_ready');
        await omar.post(`${tasks_making_shop_js_1.RECEIPT}_action_receive_stock`, receipt);
        return { receipt, made };
    };
    const stands = async () => ({
        bars: await s.shelf(of.bar),
        kits: await s.shelf(of.kit),
        books: await s.books(),
        coming: await (0, exports.onOrder)(s, of.bar),
    });
    const one = await receive('First arrival', ['16', '6']);
    const day7 = await stands();
    await s.day(9);
    const two = await receive('Second arrival', ['8', null]);
    const day9 = await stands();
    // Undo: the second arrival goes back to the supplier.
    const back = await omar.create(tasks_making_shop_js_1.SENT_BACK, { name: 'Second arrival, back', sent_back_at: s.moment() }, { arrival: two.receipt });
    await omar.create(`${tasks_making_shop_js_1.SENT_BACK}_lines`, { line_number: '1', description: 'Steel bar', quantity: '8', unit: 'EA' }, { parent: back, arrival_line: two.made[0], order_line: lines[0] });
    await omar.move(tasks_making_shop_js_1.SENT_BACK, back, 'mark_ready');
    await omar.post(`${tasks_making_shop_js_1.SENT_BACK}_action_move_goods`, back);
    const undone = await stands();
    const three = await receive('Second arrival again', ['8', null]);
    const again = await stands();
    return {
        order,
        lines: lines,
        first: one.receipt,
        second: three.receipt,
        arrived: [
            { id: one.made[0], of: 0 },
            { id: one.made[1], of: 1 },
            { id: three.made[0], of: 0 },
        ],
        seen: { day7, day9, undone, again },
    };
}
/** 16: what Omar is told when he types what arrived in another unit than the
 * item's, and in the right one (ROLE-LINE-1). */
async function receivedLineTyped(s, of) {
    await s.day(7);
    await s.works(exports.FLOOR);
    const omar = s.other;
    const order = await omar.create(tasks_making_shop_js_1.ORDER, { name: 'Two bars', currency: 'CAD' }, { supplier: of.steel, location: s.place });
    const line = await omar.create(`${tasks_making_shop_js_1.ORDER}_lines`, {
        line_number: '1',
        description: 'Steel bar',
        ordered: '2',
        unit: 'EA',
        unit_price: '14',
        amount: '28',
    }, { parent: order, product: of.bar });
    await omar.move(tasks_making_shop_js_1.ORDER, order, 'open');
    const receipt = await omar.create(tasks_making_shop_js_1.RECEIPT, { name: 'Two bars', currency: 'CAD', received_at: s.moment() }, { purchase_order: order, location: s.place });
    const typed = (unit) => (0, tasks_making_world_js_1.said)(omar.create(`${tasks_making_shop_js_1.RECEIPT}_lines`, {
        line_number: '1',
        description: 'Steel bar',
        received: '2',
        unit,
        unit_cost: '14',
    }, {
        parent: receipt,
        product: of.bar,
        origin: line,
        stock_location: s.place,
    }));
    const told = [await typed('BOX'), await typed('EA')];
    // Nothing of it is wanted: the order is cancelled, nothing came.
    await omar.move(tasks_making_shop_js_1.ORDER, order, 'cancel');
    return told;
}
/** What "Stock by item" says is still to come of an item. */
const onOrder = async (s, item) => (await s.stockRow(item))['On order'];
exports.onOrder = onOrder;
/** The received lines a bill names: 16 bars, 6 kits, 8 bars. */
const BILLED = [
    ['16', '14', '224', 'Steel bar'],
    ['6', '22', '132', 'Hinge kit'],
    ['8', '14', '112', 'Steel bar'],
];
/** 22: the goods and the carriage, billed, matched, paid, and in the goods. */
async function freightAndPay(s, of, bought) {
    await s.day(10);
    await s.works(exports.OFFICE);
    const priya = s.other;
    const stands = async () => ({
        bars: await s.shelf(of.bar),
        kits: await s.shelf(of.kit),
        books: await s.books(),
    });
    const movements = async () => (await s.pool.query('SELECT movement_id::text AS id FROM platform.inventory_movement_facts WHERE source_record_id=ANY($1::uuid[]) ORDER BY recorded_at,movement_id', [[bought.first, bought.second]])).rows.map(({ id }) => id);
    const before = await stands();
    const once = async () => {
        const bill = await priya.create(tasks_making_shop_js_1.BILL, { name: 'Bars and kits', currency: 'CAD', document_date: s.date() }, { supplier: of.steel });
        for (const [k, [billed, price, amount, description]] of BILLED.entries())
            await priya.create(`${tasks_making_shop_js_1.BILL}_lines`, {
                line_number: String(k + 1),
                description,
                billed,
                unit: 'EA',
                price,
                amount,
            }, {
                parent: bill,
                request: bought.lines[bought.arrived[k].of],
                delivery: bought.arrived[k].id,
                product: [of.bar, of.kit][bought.arrived[k].of],
            });
        await priya.post(`${tasks_making_shop_js_1.BILL}_action_issue`, bill);
        const billed = await stands();
        const freight = await priya.create(tasks_making_shop_js_1.OTHER, { name: 'Carriage', currency: 'CAD', document_date: s.date() }, { supplier: of.carrier });
        await priya.create(`${tasks_making_shop_js_1.OTHER}_lines`, { line_number: '1', item: 'Carriage', amount: '23.4' }, { parent: freight });
        await priya.post(`${tasks_making_shop_js_1.OTHER}_action_issue`, freight);
        const carried = await stands();
        // "Add cost to stock", by value; the review shows every cent first.
        const args = {
            amount: '23.40',
            split: 'value',
            receipts: (await movements()).join(','),
        };
        const [review] = await s.scoped(`SELECT north_star_internal.stock_cost_plan((SELECT release_id FROM platform.active_release_pointers LIMIT 1),$1,$2,$3,$4) AS plan`, [s.company, (0, proof_names_js_1.entity)(tasks_making_shop_js_1.OTHER), freight, JSON.stringify(args)]);
        await priya.press((0, tasks_making_world_js_1.local)(tasks_making_shop_js_1.ADD_COST), await priya.onRecord(tasks_making_shop_js_1.OTHER, freight, {
            ...args,
            digest: review.plan.digest,
        }));
        const [standing] = await s.scoped('SELECT addition_id::text AS id FROM platform.stock_cost_additions WHERE source_record_id=$1 AND undoes IS NULL AND north_star_internal.stock_cost_standing(company_id,addition_id)', [freight]);
        const inStock = await stands();
        const paid = [];
        for (const [type, supplier, document, amount] of [
            [tasks_making_shop_js_1.PAYMENT, of.steel, bill, '468'],
            [tasks_making_shop_js_1.OTHER_PAYMENT, of.carrier, freight, '23.4'],
        ]) {
            const payment = await priya.create(type, {
                name: 'Paid',
                currency: 'CAD',
                document_date: s.date(),
                amount,
            }, { supplier });
            await priya.post(`${type}_action_issue`, payment);
            await priya.pay(type, payment, document, Number(amount).toFixed(2));
            paid.push(payment);
        }
        return {
            bill,
            freight,
            paid,
            billed,
            carried,
            shares: review.plan.lines
                .map(({ share }) => (0, tasks_making_world_js_1.cents)(share))
                .sort((a, b) => Number(a) - Number(b)),
            // The one its undo form offers.
            addition: standing.id,
            inStock,
            after: await stands(),
        };
    };
    const first = await once();
    // Undo: the added cost off the goods, then the payments, then the bills.
    const [undo] = await s.scoped('SELECT north_star_internal.stock_cost_undo_plan($1,$2,$3,$4) AS plan', [s.company, (0, proof_names_js_1.entity)(tasks_making_shop_js_1.OTHER), first.freight, first.addition]);
    await priya.press((0, tasks_making_world_js_1.local)(tasks_making_shop_js_1.UNDO_COST), await priya.onRecord(tasks_making_shop_js_1.OTHER, first.freight, {
        addition: first.addition,
        digest: undo.plan.digest,
    }));
    const costOff = await stands();
    for (const [k, type] of [tasks_making_shop_js_1.PAYMENT, tasks_making_shop_js_1.OTHER_PAYMENT].entries()) {
        await priya.unpay(type, first.paid[k]);
        await priya.voided(type, first.paid[k]);
    }
    await priya.voided(tasks_making_shop_js_1.OTHER, first.freight);
    await priya.voided(tasks_making_shop_js_1.BILL, first.bill);
    const undone = await stands();
    const again = await once();
    const seen = ({ shares, billed, carried, inStock, after }) => ({
        shares,
        billed,
        carried,
        inStock,
        after,
    });
    return { before, first: seen(first), costOff, undone, again: seen(again) };
}
const STOCK = (0, index_js_1.deriveLineStockIds)((0, proof_names_js_1.entity)(tasks_making_shop_js_1.PART));
/** 25: 20 bars and 5 kits for the 5 frames, put back, and taken again. */
async function material(s, of, work) {
    await s.day(12);
    await s.works(exports.FLOOR);
    const omar = s.other;
    const stands = async () => ({
        bars: await s.shelf(of.bar),
        kits: await s.shelf(of.kit),
        books: await s.books(),
        cost: await (0, exports.costOn)(s, work),
    });
    const take = async () => {
        const slip = (await omar.press((0, tasks_making_world_js_1.local)(STOCK.takeOperationId), { recordId: work })).readBack.recordId;
        await omar.post((0, tasks_making_world_js_1.local)(STOCK.issueOperationId), slip);
        return slip;
    };
    const before = await stands();
    const slip = await take();
    const taken = await stands();
    const lines = await s.lines(`${tasks_making_shop_js_1.PART}_stock_slip`, slip);
    const back = await omar.press((0, tasks_making_world_js_1.local)(STOCK.putBackOperationId), {
        recordId: slip,
        quantities: lines.map(({ recordId, values }) => ({
            lineId: recordId,
            quantity: String(Number(values[(0, proof_names_js_1.field)(`${tasks_making_shop_js_1.PART}_stock_slip_lines_quantity`)])),
        })),
        sendAgain: true,
    });
    await omar.post((0, tasks_making_world_js_1.local)(STOCK.returnOperationId), back.readBack.recordId);
    const undone = await stands();
    await take();
    return { before, taken, undone, again: await stands() };
}
/** What stands on a work order in the books, by its own page of the owner. */
const costOn = async (s, work) => {
    const page = await s.nora.page(tasks_making_shop_js_1.WORK, work);
    return (/CAD ([\d,.]+) of cost stands on this record/u.exec(page)?.[1] ??
        (/No attributed journal lines|No cost stands on this record/u.test(page)
            ? '0.00'
            : page.slice(-1500)));
};
exports.costOn = costOn;
